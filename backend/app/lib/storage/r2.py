"""Cloudflare R2 through its S3 api. Every object is encrypted with a key the caller passes in on each call (SSE-C), which R2 uses and does not keep."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any, NamedTuple

from aiobotocore.config import AioConfig
from aiobotocore.session import get_session
from aiohttp import ClientError as TransportError
from botocore.exceptions import BotoCoreError, ClientError

from app.config import get_settings

CHUNK_BYTES = 64 * 1024
# Every file being streamed out holds one connection for as long as its reader takes.
MAX_CONNECTIONS = 50

MISSING_CODES = {"404", "NoSuchKey", "NoSuchUpload", "NotFound"}


class StorageError(Exception):
    """R2 refused, failed or could not be reached."""


class ObjectMissing(StorageError):
    """The object, or the multipart upload, is not there."""


class Part(NamedTuple):
    number: int
    etag: str
    size: int


class Download:
    """An open object. Holds one of the client's connections until it is read to the end or closed, so whoever opened it closes it."""

    def __init__(self, body: Any) -> None:
        self._body = body

    def __aiter__(self) -> AsyncIterator[bytes]:
        return self._body.iter_chunks(CHUNK_BYTES)

    def close(self) -> None:
        self._body.close()


_client: Any = None


@asynccontextmanager
async def connection() -> AsyncIterator[None]:
    """Holds the one client the process uses. Opening it makes no request, so an unreachable R2 does not stop the app from starting."""
    global _client

    settings = get_settings()
    config = AioConfig(
        max_pool_connections=MAX_CONNECTIONS,
        connect_timeout=5,
        retries={"mode": "standard", "max_attempts": 3},
        # botocore now adds CRC32 trailers by default, which R2 does not take on every call; TLS already covers the wire.
        request_checksum_calculation="when_required",
        response_checksum_validation="when_required",
    )

    async with get_session().create_client(
        "s3",
        region_name="auto",
        endpoint_url=f"https://{settings.r2_account_id}.r2.cloudflarestorage.com",
        aws_access_key_id=settings.r2_access_key_id,
        aws_secret_access_key=settings.r2_secret_access_key,
        config=config,
    ) as client:
        _client = client

        try:
            yield
        finally:
            _client = None


def _sse(secret: bytes) -> dict[str, Any]:
    # botocore encodes the key and adds its MD5 itself.
    return {"SSECustomerAlgorithm": "AES256", "SSECustomerKey": secret}


async def _call(operation: str, key: str, **params: Any) -> dict[str, Any]:
    if _client is None:
        raise StorageError("storage is not connected")

    try:
        return await getattr(_client, operation)(Bucket=get_settings().r2_bucket, Key=key, **params)
    except ClientError as exc:
        if exc.response.get("Error", {}).get("Code") in MISSING_CODES:
            raise ObjectMissing(f"{operation} {key}") from exc

        raise StorageError(f"{operation} {key}: {exc}") from exc
    except (BotoCoreError, TransportError, TimeoutError) as exc:
        raise StorageError(f"{operation} {key}: {exc}") from exc


async def create_upload(key: str, secret: bytes) -> str:
    return (await _call("create_multipart_upload", key, **_sse(secret)))["UploadId"]


async def upload_part(key: str, upload_id: str, number: int, body: bytes, secret: bytes) -> None:
    await _call("upload_part", key, UploadId=upload_id, PartNumber=number, Body=body, **_sse(secret))


async def list_parts(key: str, upload_id: str) -> list[Part]:
    """The first thousand, R2's page size, which is far past what an upload here can hold."""
    found = await _call("list_parts", key, UploadId=upload_id)

    return [Part(part["PartNumber"], part["ETag"], part["Size"]) for part in found.get("Parts", [])]


async def complete_upload(key: str, upload_id: str, parts: list[Part]) -> None:
    listed = [{"PartNumber": part.number, "ETag": part.etag} for part in parts]

    await _call("complete_multipart_upload", key, UploadId=upload_id, MultipartUpload={"Parts": listed})


async def abort_upload(key: str, upload_id: str) -> None:
    """An upload already finished or aborted counts as aborted."""
    try:
        await _call("abort_multipart_upload", key, UploadId=upload_id)
    except ObjectMissing:
        return


async def size(key: str, secret: bytes) -> int:
    return (await _call("head_object", key, **_sse(secret)))["ContentLength"]


async def read(key: str, secret: bytes) -> Download:
    """Opened before it returns, so a missing object raises here and not halfway through an answer."""
    return Download((await _call("get_object", key, **_sse(secret)))["Body"])


async def delete(key: str) -> None:
    """R2 answers the same whether or not the object was there."""
    await _call("delete_object", key)
