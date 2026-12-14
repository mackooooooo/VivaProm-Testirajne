"""Bulk-upload converted WebP images from product_images/ to Cloudflare R2 (vivaprom-images).

Usage (fast parallel S3 API - recommended for thousands of images):
  $env:R2_ACCOUNT_ID = "aa7e51966475fba0a7042b52210dcd69"
  $env:R2_ACCESS_KEY_ID = "<your_r2_access_key_id>"
  $env:R2_SECRET_ACCESS_KEY = "<your_r2_secret_access_key>"
  python scripts/upload_r2_images.py

Alternative (via Wrangler CLI if logged into `npx wrangler login`):
  python scripts/upload_r2_images.py --use-wrangler
"""

import argparse
import csv
import os
import subprocess
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

DEFAULT_ACCOUNT_ID = "aa7e51966475fba0a7042b52210dcd69"
DEFAULT_BUCKET = "vivaprom-images"
DEFAULT_DIR = "product_images"
UPLOAD_LOG_NAME = "r2_upload_log.csv"
CACHE_CONTROL = "public, max-age=31536000, immutable"


def load_dotenv_file(path: str):
    if not os.path.exists(path):
        return
    with open(path, "r", encoding="utf-8") as f:
        for raw_line in f:
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = val


def load_uploaded(log_path: str) -> dict[str, int]:
    if not os.path.exists(log_path):
        return {}
    uploaded: dict[str, int] = {}
    with open(log_path, "r", encoding="utf-8-sig", newline="") as f:
        for row in csv.DictReader(f):
            if row.get("status") == "uploaded":
                try:
                    uploaded[row["key"]] = int(row.get("size", "0"))
                except ValueError:
                    uploaded[row["key"]] = 0
    return uploaded


def append_upload_log(log_path: str, lock: threading.Lock, row: dict):
    fields = ["key", "size", "status", "method", "reason", "timestamp"]
    with lock:
        exists = os.path.exists(log_path)
        with open(log_path, "a", encoding="utf-8-sig", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=fields)
            if not exists:
                writer.writeheader()
            writer.writerow(row)


def upload_one_s3(client, bucket: str, key: str, filepath: str) -> tuple[bool, str]:
    try:
        with open(filepath, "rb") as f:
            client.put_object(
                Bucket=bucket,
                Key=key,
                Body=f,
                ContentType="image/webp",
                CacheControl=CACHE_CONTROL,
            )
        return True, "OK"
    except Exception as e:
        return False, str(e)[:200]


def upload_one_wrangler(bucket: str, key: str, filepath: str, local: bool) -> tuple[bool, str]:
    wrangler_js = os.path.join("node_modules", "wrangler", "bin", "wrangler.js")
    if os.path.exists(wrangler_js):
        cmd = [
            "node",
            wrangler_js,
            "r2",
            "object",
            "put",
            f"{bucket}/{key}",
            "--file",
            filepath,
            "--content-type",
            "image/webp",
            "--cache-control",
            CACHE_CONTROL,
            "--local" if local else "--remote",
        ]
    else:
        npx_bin = "npx.cmd" if os.name == "nt" else "npx"
        cmd = [
            npx_bin,
            "wrangler",
            "r2",
            "object",
            "put",
            f"{bucket}/{key}",
            "--file",
            filepath,
            "--content-type",
            "image/webp",
            "--cache-control",
            CACHE_CONTROL,
            "--local" if local else "--remote",
        ]
    try:
        env = os.environ.copy()
        env["WRANGLER_HIDE_BANNER"] = "true"
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=60, env=env)
        if proc.returncode == 0:
            return True, "OK"
        raw_err = (proc.stderr or proc.stdout or f"exit {proc.returncode}").strip()
        # Surface the actual [ERROR] line when present instead of warning headers
        err_lines = [ln.strip() for ln in raw_err.splitlines() if "ERROR" in ln.upper()]
        err = " | ".join(err_lines) if err_lines else raw_err[-240:]
        return False, err[:240]
    except Exception as e:
        return False, str(e)[:200]


def main():
    load_dotenv_file(".dev.vars")
    load_dotenv_file(".env")

    parser = argparse.ArgumentParser(
        description="Resumable bulk uploader for Viva Prom WebP images to Cloudflare R2."
    )
    parser.add_argument("--dir", default=DEFAULT_DIR, help="Directory with .webp images (default: product_images)")
    parser.add_argument("--bucket", default=DEFAULT_BUCKET, help="Cloudflare R2 bucket name (default: vivaprom-images)")
    parser.add_argument("--account-id", default=os.environ.get("R2_ACCOUNT_ID", DEFAULT_ACCOUNT_ID))
    parser.add_argument("--workers", type=int, default=10, help="Concurrent upload threads for S3 mode (default: 10)")
    parser.add_argument("--limit", type=int, default=0, help="Max images to upload in this run (0 = all)")
    parser.add_argument("--force", action="store_true", help="Re-upload files already listed in r2_upload_log.csv")
    parser.add_argument("--use-wrangler", action="store_true", help="Upload via Wrangler CLI instead of S3 API")
    parser.add_argument("--local", action="store_true", help="With --use-wrangler, upload to local R2 emulator")
    parser.add_argument("--dry-run", action="store_true", help="Show how many files would upload without uploading")
    args = parser.parse_args()

    if not os.path.isdir(args.dir):
        print(f"ERROR: Directory '{args.dir}' does not exist.")
        sys.exit(1)

    log_path = os.path.join(args.dir, UPLOAD_LOG_NAME)
    already_uploaded = {} if args.force else load_uploaded(log_path)

    webp_files = sorted(
        f for f in os.listdir(args.dir) if f.lower().endswith(".webp") and os.path.isfile(os.path.join(args.dir, f))
    )
    pending: list[tuple[str, str, int]] = []
    for fname in webp_files:
        fpath = os.path.join(args.dir, fname)
        fsize = os.path.getsize(fpath)
        if not args.force and already_uploaded.get(fname) == fsize:
            continue
        pending.append((fname, fpath, fsize))

    already_count = len(webp_files) - len(pending)
    total_pending = len(pending)
    if args.limit > 0:
        pending = pending[: args.limit]

    limit_note = f" (capped to {len(pending)} by --limit)" if args.limit > 0 and total_pending > len(pending) else ""
    print(
        f"Found {len(webp_files)} total .webp files in {args.dir}/ "
        f"({already_count} already uploaded, {total_pending} pending{limit_note}).",
        flush=True,
    )

    if args.dry_run or not pending:
        return

    log_lock = threading.Lock()
    uploaded_ok = 0
    failed = 0
    start = time.time()

    if args.use_wrangler:
        method = "wrangler-local" if args.local else "wrangler-remote"
        workers = min(args.workers, 4)
        print(f"Uploading {len(pending)} files to R2 bucket '{args.bucket}' via {method} ({workers} workers)...")
        with ThreadPoolExecutor(max_workers=workers) as pool:
            futs = {
                pool.submit(upload_one_wrangler, args.bucket, key, fpath, args.local): (key, fsize)
                for key, fpath, fsize in pending
            }
            for fut in as_completed(futs):
                key, fsize = futs[fut]
                ok, msg = fut.result()
                ts = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
                if ok:
                    uploaded_ok += 1
                    append_upload_log(log_path, log_lock, {
                        "key": key, "size": fsize, "status": "uploaded",
                        "method": method, "reason": "OK", "timestamp": ts,
                    })
                else:
                    failed += 1
                    print(f"[ERR] {key}: {msg}")
                    append_upload_log(log_path, log_lock, {
                        "key": key, "size": fsize, "status": "failed",
                        "method": method, "reason": msg, "timestamp": ts,
                    })
                done_count = uploaded_ok + failed
                if done_count % 25 == 0 or done_count == len(pending):
                    elapsed = max(0.1, time.time() - start)
                    print(f"Progress: {done_count}/{len(pending)} ({uploaded_ok} ok, {failed} err, {done_count/elapsed:.1f} files/s)")
    else:
        access_key = os.environ.get("R2_ACCESS_KEY_ID", "").strip()
        secret_key = os.environ.get("R2_SECRET_ACCESS_KEY", "").strip()
        if not access_key or not secret_key:
            print(
                "ERROR: Missing R2_ACCESS_KEY_ID or R2_SECRET_ACCESS_KEY.\n"
                "Create an R2 API Token in Cloudflare Dashboard -> R2 -> Manage R2 API Tokens,\n"
                "then add R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY to .dev.vars (or env vars),\n"
                "OR run with --use-wrangler."
            )
            sys.exit(1)

        try:
            import boto3
            from botocore.config import Config
        except ImportError:
            print("ERROR: boto3 is not installed. Run: pip install boto3")
            sys.exit(1)

        endpoint = f"https://{args.account_id}.r2.cloudflarestorage.com"
        s3 = boto3.client(
            "s3",
            endpoint_url=endpoint,
            aws_access_key_id=access_key,
            aws_secret_access_key=secret_key,
            region_name="auto",
            config=Config(max_pool_connections=max(args.workers * 2, 20), retries={"max_attempts": 3}),
        )

        print(f"Uploading {len(pending)} files to R2 bucket '{args.bucket}' at {endpoint} ({args.workers} threads)...")
        with ThreadPoolExecutor(max_workers=args.workers) as pool:
            futs = {
                pool.submit(upload_one_s3, s3, args.bucket, key, fpath): (key, fsize)
                for key, fpath, fsize in pending
            }
            for fut in as_completed(futs):
                key, fsize = futs[fut]
                ok, msg = fut.result()
                ts = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
                if ok:
                    uploaded_ok += 1
                    append_upload_log(log_path, log_lock, {
                        "key": key, "size": fsize, "status": "uploaded",
                        "method": "r2-s3", "reason": "OK", "timestamp": ts,
                    })
                else:
                    failed += 1
                    print(f"[ERR] {key}: {msg}")
                    append_upload_log(log_path, log_lock, {
                        "key": key, "size": fsize, "status": "failed",
                        "method": "r2-s3", "reason": msg, "timestamp": ts,
                    })
                done_count = uploaded_ok + failed
                if done_count % 50 == 0 or done_count == len(pending):
                    elapsed = max(0.1, time.time() - start)
                    print(f"Progress: {done_count}/{len(pending)} ({uploaded_ok} ok, {failed} err, {done_count/elapsed:.1f} files/s)")

    elapsed = time.time() - start
    print(f"\nDone in {elapsed:.1f}s: {uploaded_ok} uploaded, {failed} failed.")


if __name__ == "__main__":
    main()
