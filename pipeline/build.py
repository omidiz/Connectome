"""Build all site data: python -m pipeline.build"""
from __future__ import annotations

import shutil
from concurrent.futures import ProcessPoolExecutor

from . import fetch, flywire, malecns, outlines, worm
from .pack import OUT


def check_limits() -> None:
    """Fail before Cloudflare Pages would (free plan: 20,000 files, 25 MiB each)."""
    files = [p for p in OUT.rglob("*") if p.is_file()]
    big = [p for p in files if p.stat().st_size > 24 * 2**20]
    if big or len(files) > 19_000:
        raise RuntimeError(f"over the free hosting limits: {len(files)} files, too large: {big}")
    print(f"{len(files)} files, {sum(p.stat().st_size for p in files) / 2**20:.1f} MiB")


def main() -> None:
    fetch.main()
    shutil.rmtree(OUT, ignore_errors=True)
    with ProcessPoolExecutor(3) as pool:
        for job in [pool.submit(m.build) for m in (malecns, worm, flywire, outlines)]:
            job.result()
    check_limits()


if __name__ == "__main__":
    main()
