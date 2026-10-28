import asyncio

from pwdlib import PasswordHash

_hasher = PasswordHash.recommended()
# Off the event loop so a hash cannot stall every other request, but at most two at once: each holds 64 MiB (argon2's defaults) on a 2 GB box.
_slots = asyncio.Semaphore(2)


async def hash_password(raw: str) -> str:
    async with _slots:
        return await asyncio.to_thread(_hasher.hash, raw)


async def verify_password(raw: str, hashed: str) -> bool:
    async with _slots:
        return await asyncio.to_thread(_hasher.verify, raw, hashed)
