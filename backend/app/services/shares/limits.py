"""Every limit of file sharing, and nothing else. Imports nothing from the app, so `dto/` can read it too."""

from datetime import timedelta

MAX_FILE_BYTES = 500 * 1024**2
# Under Cloudflare Free's 100 MB request cap, and R2 wants every part but the last the same size. Changing it breaks uploads in progress.
PART_SIZE_BYTES = 32 * 1024**2
# R2's free 10 GB is per account and each deployment only counts its own database, so together these stay under it. Past it is billed, not refused.
STORAGE_CAP_BYTES = {"production": 9_000_000_000, "development": 500_000_000}

EXPIRY_DEFAULT_HOURS = 24
EXPIRY_PRESETS_HOURS = (24, 48)
EXPIRY_MAX_HOURS = 72

# How long a preview url can start a request; a stream already running is not cut off.
PREVIEW_TOKEN_TTL = timedelta(minutes=5)

MAX_FILENAME_LENGTH = 255

PENDING_UPLOAD_TTL = timedelta(hours=3)
# Long on purpose: each sweep wakes Neon, and reads check the expiry themselves, so this only decides how long dead bytes stay stored.
CLEANUP_SWEEP_INTERVAL = timedelta(hours=24)
