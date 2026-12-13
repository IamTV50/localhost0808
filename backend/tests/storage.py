"""R2 as the tests see it: in memory, and like the real one it hands an object back only for the key it was stored with."""

from collections.abc import AsyncGenerator, AsyncIterator
from contextlib import asynccontextmanager

from app.lib.storage import ObjectMissing, Part, StorageError

OPERATIONS = ("abort_upload", "complete_upload", "connection", "create_upload", "delete", "list_parts", "read", "size", "upload_part")


class FakeDownload:
    def __init__(self, body: bytes) -> None:
        self.body = body
        self.closed = False

    async def __aiter__(self) -> AsyncGenerator[bytes]:
        for start in range(0, len(self.body), 8):
            yield self.body[start : start + 8]

    def close(self) -> None:
        self.closed = True


class FakeStorage:
    def __init__(self) -> None:
        self.downloads: list[FakeDownload] = []
        self.uploads: dict[str, dict[int, bytes]] = {}
        self.objects: dict[str, bytes] = {}
        self.secrets: dict[str, bytes] = {}
        # Keys whose every call fails, the way an unreachable R2 would.
        self.broken: set[str] = set()

    def put(self, key: str, body: bytes, secret: bytes) -> None:
        self.objects[key] = body
        self.secrets[key] = secret

    def _check(self, key: str, secret: bytes | None = None) -> None:
        if key in self.broken or "*" in self.broken:
            raise StorageError(f"{key} is broken")

        if secret is not None and key in self.secrets and self.secrets[key] != secret:
            raise StorageError("the key does not open the object")

    @asynccontextmanager
    async def connection(self) -> AsyncIterator[None]:
        yield

    async def create_upload(self, key: str, secret: bytes) -> str:
        self._check(key)
        self.secrets[key] = secret
        self.uploads[key] = {}

        return f"upload-of-{key}"

    async def upload_part(self, key: str, upload_id: str, number: int, body: bytes, secret: bytes) -> None:
        self._check(key, secret)

        if key not in self.uploads:
            raise ObjectMissing(key)

        self.uploads[key][number] = body

    async def list_parts(self, key: str, upload_id: str) -> list[Part]:
        self._check(key)

        if key not in self.uploads:
            raise ObjectMissing(key)

        return [Part(number, f"etag-{number}", len(body)) for number, body in sorted(self.uploads[key].items())]

    async def complete_upload(self, key: str, upload_id: str, parts: list[Part]) -> None:
        self._check(key)
        stored = self.uploads.pop(key)
        self.objects[key] = b"".join(stored[part.number] for part in parts)

    async def abort_upload(self, key: str, upload_id: str) -> None:
        self._check(key)
        self.uploads.pop(key, None)

    async def size(self, key: str, secret: bytes) -> int:
        self._check(key, secret)

        if key not in self.objects:
            raise ObjectMissing(key)

        return len(self.objects[key])

    async def read(self, key: str, secret: bytes) -> "FakeDownload":
        self._check(key, secret)

        if key not in self.objects:
            raise ObjectMissing(key)

        self.downloads.append(FakeDownload(self.objects[key]))

        return self.downloads[-1]

    async def delete(self, key: str) -> None:
        self._check(key)
        self.objects.pop(key, None)
