import pytest

from app.utils import filename
from app.utils.hkdf import derive_key
from app.utils.mime import EXTENSIONS, sniff


def test_derives_the_rfc_5869_key() -> None:
    """Test case 1, whose first 32 bytes are the one block this makes."""
    key = derive_key(bytes([0x0B] * 22), bytes(range(0xF0, 0xFA)), salt=bytes(range(0x0D)))

    assert key.hex() == "3cb25f25faacd57a90434f64d0362f2a2d2d0a90cf1a5a4c5db02d56ecc4c5bf"


def test_derives_the_rfc_5869_key_without_salt_or_info() -> None:
    """Test case 3."""
    assert derive_key(bytes([0x0B] * 22), b"").hex() == "8da4e775a563c18f715f802a063c5a31b8a11f5c5ee1879ec3454e5f3c738d2d"


@pytest.mark.parametrize(
    ("given", "kept"),
    [
        ("cat.png", "cat.png"),
        ("../../etc/passwd", "passwd"),
        ("C:\\Users\\ada\\cat.png", "cat.png"),
        ("ca\x00t\r\n.png", "cat.png"),
        ("\u202egnp.exe", "gnp.exe"),
        ("  cät 猫.png ", "cät 猫.png"),
        ("..", "file"),
        ("folder/", "file"),
        ("\ud800", "file"),
    ],
)
def test_cleans_a_filename(given: str, kept: str) -> None:
    assert filename.clean(given, 255) == kept


def test_cuts_a_long_filename_and_keeps_its_extension() -> None:
    cut = filename.clean("a" * 300 + ".png", 255)

    assert (len(cut), cut[-5:]) == (255, "a.png")
    assert len(filename.clean("a" * 300, 255)) == 255


@pytest.mark.parametrize(
    ("name", "found"), [("a.PNG", "png"), ("a.tar.gz", "gz"), ("a", None), (".env", None), ("a.p/g", None), ("a.ü", None)]
)
def test_takes_only_an_extension_safe_in_a_url(name: str, found: str | None) -> None:
    assert filename.extension(name) == found


def iso(brand: bytes) -> bytes:
    return b"\x00\x00\x00\x18ftyp" + brand + bytes(16)


SIGNATURES = [
    (b"\x89PNG\r\n\x1a\n" + bytes(8), "image/png"),
    (b"\xff\xd8\xff\xe0\x00\x10JFIF", "image/jpeg"),
    (b"\xff\xd8\xff\xe1\x00\x10Exif", "image/jpeg"),
    (b"GIF89a" + bytes(8), "image/gif"),
    (b"RIFF\x24\x00\x00\x00WEBPVP8 ", "image/webp"),
    (iso(b"avif"), "image/avif"),
    (iso(b"isom"), "video/mp4"),
    (iso(b"mp42"), "video/mp4"),
    # What ffmpeg writes for a fragmented file.
    (iso(b"iso5"), "video/mp4"),
    (b"\x1aE\xdf\xa3\x9fB\x86\x81\x01B\xf7\x81\x01B\xf2\x81\x04B\xf3\x81\x08B\x82\x84webm", "video/webm"),
    (b"ID3\x04" + bytes(8), "audio/mpeg"),
    (b"\xff\xfb\x90\x64" + bytes(8), "audio/mpeg"),
    (iso(b"M4A "), "audio/mp4"),
    (b"OggS\x00\x02" + bytes(20) + b"\x01\x1e\x01vorbis", "audio/ogg"),
    (b"OggS\x00\x02" + bytes(20) + b"\x01\x13OpusHead", "audio/ogg"),
    (b"RIFF\x24\x00\x00\x00WAVEfmt ", "audio/wav"),
    (b"%PDF-1.7\n", "application/pdf"),
]


@pytest.mark.parametrize(("head", "mime"), SIGNATURES)
def test_names_the_types_that_are_shown(head: bytes, mime: str) -> None:
    assert sniff(head) == mime


def test_every_type_shown_has_a_signature_here() -> None:
    assert {mime for _, mime in SIGNATURES} == set(EXTENSIONS)


@pytest.mark.parametrize(
    "head",
    [
        b"",
        b"plain words",
        b"<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>",
        b"<!DOCTYPE html><html></html>",
        b"PK\x03\x04" + bytes(20),
        # Matroska, quicktime and heic sit in the same containers as webm and mp4.
        b"\x1aE\xdf\xa3\xa3B\x82\x88matroska",
        iso(b"qt  "),
        iso(b"heic"),
        b"RIFF\x24\x00\x00\x00AVI LIST",
        b"OggS\x00\x02" + bytes(20) + b"\x01\x2a\x80theora",
        # UTF-16 text and AAC, both of which start close to an mp3 frame.
        b"\xff\xfeh\x00i\x00",
        b"\xff\xf1\x50\x80",
    ],
)
def test_leaves_everything_else_unnamed(head: bytes) -> None:
    assert sniff(head) is None
