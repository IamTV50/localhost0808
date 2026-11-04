"""Writes the api's OpenAPI spec to `backend/openapi.json` - `uv run python -m app.openapi`. The frontend generates its types from that file."""

import json
from pathlib import Path

from app.main import app

SPEC_PATH = Path(__file__).resolve().parent.parent / "openapi.json"


def main() -> None:
    spec = json.dumps(app.openapi(), indent="\t", sort_keys=True, ensure_ascii=False)
    SPEC_PATH.write_text(spec + "\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
