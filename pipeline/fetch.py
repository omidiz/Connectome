"""Download the source files listed in sources.yaml and verify them."""
from __future__ import annotations

import hashlib
import shutil
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
CONFIG = yaml.safe_load((Path(__file__).parent / "sources.yaml").read_text())
SETTINGS = CONFIG["settings"]


def sha256(path: Path) -> str:
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def fetch(entry: dict) -> str:
    dest = RAW / entry["path"]
    expected = entry["sha256"]
    if dest.exists() and (expected is None or sha256(dest) == expected):
        return f"have  {entry['path']}"
    dest.parent.mkdir(parents=True, exist_ok=True)
    part = dest.with_name(dest.name + ".part")
    with urllib.request.urlopen(urllib.parse.quote(entry["url"], safe=":/%,"), timeout=120) as r, part.open("wb") as f:
        shutil.copyfileobj(r, f, 1 << 20)
    if expected and (got := sha256(part)) != expected:
        part.unlink()
        raise RuntimeError(f"{entry['path']}: sha256 is {got}, expected {expected}")
    part.replace(dest)
    return f"saved {entry['path']}"


def main() -> None:
    with ThreadPoolExecutor(4) as pool:
        for line in pool.map(fetch, CONFIG["files"]):
            print(line)


if __name__ == "__main__":
    main()
