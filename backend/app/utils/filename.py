import unicodedata

FALLBACK = "file"


def clean(name: str, limit: int) -> str:
    """The base name alone, without control or direction-changing characters, cut to `limit` with its extension kept."""
    base = name.replace("\\", "/").rsplit("/", 1)[-1]
    # Cc is control characters; Cf holds the right-to-left overrides that make `gpj.exe` read as `exe.jpg`; Cs cannot be encoded at all.
    base = "".join(character for character in base if unicodedata.category(character) not in ("Cc", "Cf", "Cs")).strip()

    if not base.strip("."):
        return FALLBACK

    if len(base) <= limit:
        return base

    stem, dot, extension = base.rpartition(".")

    if not stem or len(extension) > 16:
        return base[:limit]

    return stem[: limit - len(extension) - 1] + dot + extension


def extension(name: str) -> str | None:
    """Lowercase and without the dot, or None when there is nothing safe to put in a url."""
    stem, _, found = name.rpartition(".")

    if not stem or len(found) > 10 or not (found.isascii() and found.isalnum()):
        return None

    return found.lower()
