"""Resumable small-batch uploader for Cloudflare Pages static assets.

Uploads product images in small (~2.5 MB / ~60 files) batches to Cloudflare's
content-addressed `/pages/assets/upload` endpoint so slow/flaky upstream links
never hit Wrangler's 40 MB bucket timeout. Once uploaded, running
`wrangler pages deploy` publishes the deployment in seconds with 0 missing files.
"""

import argparse
import base64
import mimetypes
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed

import blake3
import requests

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

API_BASE = "https://api.cloudflare.com/client/v4"
SKIP_FILES = {"_headers", "_redirects", "_routes.json"}


def hash_pages_asset(filepath: str) -> tuple[str, str]:
    with open(filepath, "rb") as f:
        raw = f.read()
    b64 = base64.b64encode(raw).decode("ascii")
    ext = os.path.splitext(filepath)[1].lstrip(".").lower()
    digest = blake3.blake3((b64 + ext).encode("utf-8")).hexdigest()[:32]
    return digest, b64


def guess_content_type(filename: str) -> str:
    lower = filename.lower()
    if lower.endswith(".webp"):
        return "image/webp"
    if lower.endswith(".html"):
        return "text/html; charset=utf-8"
    ct, _ = mimetypes.guess_type(filename)
    return ct or "application/octet-stream"


def check_missing(jwt: str, hashes: list[str]) -> set[str]:
    missing: set[str] = set()
    # Check in chunks of 5000 hashes
    headers = {"Authorization": f"Bearer {jwt}", "Content-Type": "application/json"}
    for i in range(0, len(hashes), 5000):
        chunk = hashes[i : i + 5000]
        resp = requests.post(
            f"{API_BASE}/pages/assets/check-missing",
            headers=headers,
            json={"hashes": chunk},
            timeout=60,
        )
        data = resp.json()
        if not resp.ok or not data.get("success"):
            raise RuntimeError(f"check-missing failed ({resp.status_code}): {str(data)[:300]}")
        missing.update(data.get("result") or [])
    return missing


def upload_batch(jwt: str, batch: list[tuple[str, str, str]]) -> int:
    """batch items: (hash_key, filepath, content_type)."""
    payload = []
    for key, fpath, ctype in batch:
        with open(fpath, "rb") as f:
            b64 = base64.b64encode(f.read()).decode("ascii")
        payload.append(
            {
                "key": key,
                "value": b64,
                "metadata": {"contentType": ctype},
                "base64": True,
            }
        )

    headers = {"Authorization": f"Bearer {jwt}", "Content-Type": "application/json"}
    last_err = ""
    for attempt in range(5):
        try:
            resp = requests.post(
                f"{API_BASE}/pages/assets/upload",
                headers=headers,
                json=payload,
                timeout=120,
            )
            data = resp.json()
            if resp.ok and data.get("success"):
                return len(batch)
            last_err = f"HTTP {resp.status_code}: {str(data)[:250]}"
            # Stop immediately on expired JWT (code 8000013)
            if "8000013" in last_err or resp.status_code == 401:
                raise RuntimeError(f"JWT_EXPIRED: {last_err}")
        except RuntimeError:
            raise
        except Exception as e:
            last_err = str(e)[:250]
        time.sleep(min(2 ** attempt, 16))
    raise RuntimeError(f"Batch upload failed after retries: {last_err}")


def upsert_hashes(jwt: str, hashes: list[str]):
    headers = {"Authorization": f"Bearer {jwt}", "Content-Type": "application/json"}
    for i in range(0, len(hashes), 5000):
        chunk = hashes[i : i + 5000]
        resp = requests.post(
            f"{API_BASE}/pages/assets/upsert-hashes",
            headers=headers,
            json={"hashes": chunk},
            timeout=60,
        )
        data = resp.json()
        if not resp.ok or not data.get("success"):
            raise RuntimeError(f"upsert-hashes failed ({resp.status_code}): {str(data)[:300]}")


def main():
    parser = argparse.ArgumentParser(description="Small-batch Cloudflare Pages asset uploader")
    parser.add_argument("--dir", required=True, help="Directory of static assets to upload")
    parser.add_argument("--max-batch-mb", type=float, default=2.5, help="Max raw MB per upload request (default 2.5)")
    parser.add_argument("--max-batch-files", type=int, default=60, help="Max files per upload request (default 60)")
    parser.add_argument("--workers", type=int, default=2, help="Concurrent upload workers (default 2)")
    args = parser.parse_args()

    jwt = os.environ.get("PAGES_UPLOAD_JWT", "").strip()
    if not jwt:
        print("ERROR: PAGES_UPLOAD_JWT env var is required.", flush=True)
        sys.exit(1)

    t0 = time.time()
    # Map hash -> (filepath, content_type, size_bytes)
    by_hash: dict[str, tuple[str, str, int]] = {}
    all_files = sorted(os.listdir(args.dir))
    for fname in all_files:
        if fname in SKIP_FILES:
            continue
        fpath = os.path.join(args.dir, fname)
        if not os.path.isfile(fpath):
            continue
        fsize = os.path.getsize(fpath)
        h, _ = hash_pages_asset(fpath)
        by_hash[h] = (fpath, guess_content_type(fname), fsize)

    all_hashes = list(by_hash.keys())
    print(f"Hashed {len(all_hashes)} unique assets in {time.time() - t0:.1f}s. Checking missing...", flush=True)

    missing_set = check_missing(jwt, all_hashes)
    already = len(all_hashes) - len(missing_set)
    print(f"Already in Cloudflare: {already} | Missing to upload: {len(missing_set)}", flush=True)

    if missing_set:
        max_bytes = int(args.max_batch_mb * 1024 * 1024)
        batches: list[list[tuple[str, str, str]]] = []
        cur_batch: list[tuple[str, str, str]] = []
        cur_bytes = 0
        for h in sorted(missing_set):
            fpath, ctype, fsize = by_hash[h]
            if cur_batch and (cur_bytes + fsize > max_bytes or len(cur_batch) >= args.max_batch_files):
                batches.append(cur_batch)
                cur_batch = []
                cur_bytes = 0
            cur_batch.append((h, fpath, ctype))
            cur_bytes += fsize
        if cur_batch:
            batches.append(cur_batch)

        print(
            f"Uploading {len(missing_set)} files in {len(batches)} small batches "
            f"(<= {args.max_batch_mb} MB / {args.max_batch_files} files, {args.workers} workers)...",
            flush=True,
        )

        uploaded = 0
        up_start = time.time()
        with ThreadPoolExecutor(max_workers=args.workers) as pool:
            futs = [pool.submit(upload_batch, jwt, b) for b in batches]
            for idx, fut in enumerate(as_completed(futs), 1):
                n = fut.result()
                uploaded += n
                elapsed = max(0.1, time.time() - up_start)
                rate = uploaded / elapsed
                eta_s = int((len(missing_set) - uploaded) / max(0.1, rate))
                if idx % 5 == 0 or idx == len(batches) or idx == 1:
                    print(
                        f"Batch {idx}/{len(batches)} | Uploaded {uploaded}/{len(missing_set)} "
                        f"({rate:.1f} files/s, ETA ~{eta_s}s)",
                        flush=True,
                    )

    print("Upserting all asset hashes...", flush=True)
    upsert_hashes(jwt, all_hashes)
    print(f"SUCCESS: All {len(all_hashes)} assets uploaded and upserted in {time.time() - t0:.1f}s!", flush=True)


if __name__ == "__main__":
    main()
