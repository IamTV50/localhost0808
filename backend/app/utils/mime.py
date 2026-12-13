"""Names the few types a share is served inline as, from a file's first bytes. Anything else is None and only ever downloads, so a miss is safe and a false match is not."""

HEAD_BYTES = 512

EXTENSIONS = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/gif": "gif",
    "image/webp": "webp",
    "image/avif": "avif",
    "video/mp4": "mp4",
    "video/webm": "webm",
    "audio/mpeg": "mp3",
    "audio/mp4": "m4a",
    "audio/ogg": "ogg",
    "audio/wav": "wav",
    "application/pdf": "pdf",
}

_PREFIXES = (
    (b"\x89PNG\r\n\x1a\n", "image/png"),
    (b"\xff\xd8\xff", "image/jpeg"),
    (b"GIF87a", "image/gif"),
    (b"GIF89a", "image/gif"),
    (b"%PDF-", "application/pdf"),
    (b"ID3", "audio/mpeg"),
)

# The major brand of an ISO media file. quicktime and heic share the container and are left out: browsers do not reliably play either.
_BRANDS = {
    b"avif": "image/avif",
    b"avis": "image/avif",
    b"M4A ": "audio/mp4",
    b"M4B ": "audio/mp4",
    b"isom": "video/mp4",
    b"iso2": "video/mp4",
    b"iso3": "video/mp4",
    b"iso4": "video/mp4",
    b"iso5": "video/mp4",
    b"iso6": "video/mp4",
    b"mp41": "video/mp4",
    b"mp42": "video/mp4",
    b"avc1": "video/mp4",
    b"dash": "video/mp4",
    b"MSNV": "video/mp4",
    b"M4V ": "video/mp4",
}

_OGG_AUDIO = (b"\x01vorbis", b"OpusHead", b"\x7fFLAC", b"Speex   ")


def _is_mp3_frame(head: bytes) -> bool:
    """A frame header with no ID3 tag in front: eleven sync bits, layer three, and neither of the reserved bitrate and sample rate values."""
    return len(head) > 2 and head[0] == 0xFF and head[1] & 0xE6 == 0xE2 and head[2] & 0xF0 != 0xF0 and head[2] & 0x0C != 0x0C


def sniff(content: bytes) -> str | None:
    head = content[:HEAD_BYTES]

    for prefix, mime in _PREFIXES:
        if head.startswith(prefix):
            return mime

    if head[4:8] == b"ftyp":
        return _BRANDS.get(head[8:12])

    if head.startswith(b"RIFF"):
        return {b"WEBP": "image/webp", b"WAVE": "audio/wav"}.get(head[8:12])

    # EBML is matroska's container too; the doctype element is what says webm.
    if head.startswith(b"\x1aE\xdf\xa3"):
        return "video/webm" if b"\x42\x82\x84webm" in head else None

    if head.startswith(b"OggS"):
        return "audio/ogg" if any(codec in head for codec in _OGG_AUDIO) else None

    return "audio/mpeg" if _is_mp3_frame(head) else None
