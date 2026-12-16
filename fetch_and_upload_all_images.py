import argparse
import concurrent.futures
import csv
import io
import os
import random
import re
import shutil
import subprocess
import sys
import time
from urllib.parse import urlparse

import pandas as pd
import requests
from PIL import Image

try:
    from ddgs import DDGS
    from ddgs.exceptions import DDGSException
except ImportError:
    try:
        from duckduckgo_search import DDGS
        from duckduckgo_search.exceptions import DuckDuckGoSearchException as DDGSException
    except ImportError:
        DDGS = None
        DDGSException = Exception

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

CSV_PATH = (
    "vivaprom_products_v3.csv"
    if os.path.exists("vivaprom_products_v3.csv")
    else os.path.join("articles", "vivaprom_products_v3.csv")
)
OUT_DIR = "product_images"
UNIV_DIR = "universal_images"
LOG_PATH = os.path.join(OUT_DIR, "fetch_v3_log.csv")
UPLOADED_LOG = os.path.join(OUT_DIR, "r2_uploaded.txt")
R2_BUCKET = "vivaprom-images"

BLOCKED_DOMAINS = {
    "shutterstock.com", "istockphoto.com", "gettyimages.com", "alamy.com",
    "depositphotos.com", "123rf.com", "dreamstime.com", "vecteezy.com",
    "freepik.com", "pinterest.com", "pinimg.com", "tiktok.com",
    "facebook.com", "instagram.com", "youtube.com", "ytimg.com",
    "aliexpress.com", "temu.com", "clipartkey.com", "pngtree.com",
    "cleanpng.com", "kissclipart.com", "kindpng.com",
    "ftcdn.net", "stock.adobe.com", "bigstockphoto.com", "bigstock.com",
    "canstockphoto.com", "vectorstock.com", "pixtastock.com", "agefotostock.com",
    "megapixl.com", "colourbox.com", "yayimages.com", "stockfresh.com",
    "pngegg.com", "pngwing.com", "pngitem.com", "nicepng.com", "favpng.com",
    "pngmart.com", "stickpng.com", "rawpixel.com", "lovepik.com", "pikbest.com",
    "pngall.com", "hiclipart.com", "klipartz.com", "toppng.com", "imgbin.com",
    "pngfind.com", "seekpng.com", "vhv.rs", "subpng.com",
}

DEPRIORITIZED_DOMAINS = {
    "susercontent.com",
    "lazcdn.com",
    "slatic.net",
    "daraz.pk",
    "daraz.com",
    "daraz.lk",
    "daraz.com.bd",
    "daraz.com.np",
}

KNOWN_BRANDS = {
    "INGCO": ["ИНГКО", "ИНГО", "ИНКО", "INGCO"],
    "MAKITA": ["МАКИТА", "MAKITA"],
    "BOSCH": ["БОШ", "BOSCH"],
    "RAIDER": ["РАИДЕР", "RAIDER"],
    "BEOROL": ["БЕОРОЛ", "BEOROL"],
    "TOPEX": ["ТОПЕХ", "ТОПЕКС", "TOPEX", "TOPEH"],
    "TOP MASTER": ["ТОП МАСТЕР", "TOP MASTER"],
    "VERTO": ["ВЕРТО", "VERTO"],
    "WADFOW": ["WADFOW", "WADFON", "ВАДФОВ", "ВАДФОН", "ЊАДФОН"],
    "DELI": ["ДЕЛИ", "DELI"],
    "PESTAN": ["ПЕШТАН", "PESTAN", "PEŠTAN"],
    "ALING": ["АЛИНГ", "ALING"],
    "MODUS": ["МОДУС", "MODUS"],
    "COMMEL": ["КОМЕЛ", "COMMEL", "KOMEL"],
    "ELID": ["ЕЛИД", "ELID"],
    "ROSAN": ["РОСАН", "ROSAN"],
    "BEKAMENT": ["БЕКАМЕНТ", "BEKAMENT"],
    "CERESIT": ["ЦЕРЕЗИТ", "ЦЕРЕСИТ", "CERESIT"],
    "KNAUF": ["КНАУФ", "KNAUF"],
    "BRAMAC": ["БРАМАК", "BRAMAC", "BRAMAK"],
    "SCHULLER": ["ШУЛЕР", "SCHULLER"],
    "HARDI": ["ХАРДИ", "HARDI"],
    "PALISAD": ["ПАЛИСАД", "PALISAD"],
    "KONTI": ["КОНТИ", "KONTI"],
    "MODEKO": ["МОДЕКО", "MODEKO"],
    "LAMBARIO": ["ЛАМБАРИО", "LAMBARIO"],
    "TOTAL": ["ТОТАЛ", "TOTAL"],
    "UNIOR": ["УНИОР", "UNIOR"],
    "STANLEY": ["СТЕНЛИ", "STANLEY"],
    "GROSS": ["ГРОС", "GROSS"],
    "MATRIX": ["МАТРИКС", "МАТРИХ", "MATRIX"],
    "SPARTA": ["СПАРТА", "SPARTA"],
    "DENZEL": ["ДЕНЗЕЛ", "DENZEL"],
    "SIBRTECH": ["СИБРТЕХ", "SIBRTECH"],
    "EINHELL": ["ЕИНХЕЛ", "EINHELL"],
    "VILLAGER": ["ВИЛАЏЕР", "VILLAGER"],
    "METABO": ["МЕТАБО", "METABO"],
    "DEWALT": ["ДЕВАЛТ", "DEWALT"],
    "WURTH": ["ВУРТ", "WURTH"],
    "JUB": ["ЈУБ", "JUB"],
    "VITEX": ["ВИТЕКС", "VITEX"],
    "SOUDAL": ["СОУДАЛ", "СУДАЛ", "SOUDAL"],
    "TKK": ["ТКК", "TKK"],
    "GEBERIT": ["ГЕБЕРИТ", "GEBERIT"],
    "GROHE": ["ГРОЕ", "GROHE"],
    "KRONOTEX": ["КРОНОТЕКС", "КРОНТЕКС", "KRONOTEX"],
    "CALEFFI": ["КАЛЕФИ", "CALEFFI"],
    "HERZ": ["ХЕРЦ", "HERZ"],
    "V-TAC": ["ВИТАК", "В-ТАК", "VTAC", "V-TAC"],
    "PHILIPS": ["ФИЛИПС", "PHILIPS"],
    "OSRAM": ["ОСРАМ", "OSRAM"],
    "YATO": ["ЈАТО", "YATO"],
    "AKFIX": ["АКФИКС", "AKFIX"],
    "MAXIMA": ["МАКСИМА", "MAXIMA"],
    "BISON": ["БИСОН", "BISON"],
    "BAUKIT": ["БАУКИТ", "BAUKIT"],
    "ISOMAT": ["ИСОМАТ", "ISOMAT"],
    "KARCHER": ["КЕРХЕР", "КАРХЕР", "KARCHER", "KÄRCHER"],
    "GARDENA": ["ГАРДЕНА", "GARDENA"],
    "STIHL": ["ШТИЛ", "STIHL"],
    "HUSQVARNA": ["ХУСКВАРНА", "HUSQVARNA"],
    "SCHNEIDER": ["ШНАЈДЕР", "SCHNEIDER"],
    "LEGRAND": ["ЛЕГРАНД", "LEGRAND"],
    "TESY": ["ТЕСИ", "TESY"],
    "ELMARK": ["ЕЛМАРК", "ELMARK"],
    "WD-40": ["ВД-40", "WD-40", "WD40"],
    "KNIPEX": ["КНИПЕКС", "KNIPEX"],
    "FISCHER": ["ФИШЕР", "FISCHER"],
}

CYR_TO_LAT = {
    "А": "A", "Б": "B", "В": "V", "Г": "G", "Д": "D", "Ѓ": "GJ", "Е": "E",
    "Ж": "Z", "З": "Z", "Ѕ": "DZ", "И": "I", "Ј": "J", "К": "K", "Л": "L",
    "Љ": "LJ", "М": "M", "Н": "N", "Њ": "NJ", "О": "O", "П": "P", "Р": "R",
    "С": "S", "Т": "T", "Ќ": "KJ", "У": "U", "Ф": "F", "Х": "H", "Ц": "C",
    "Ч": "C", "Џ": "DZ", "Ш": "S",
}

NOISE_TOKENS = {
    "ЗА", "СО", "НА", "ВО", "ОД", "И", "К", "Т", "М", "Е", "ТФ", "ЕТ", "ТМ",
    "МП", "КОМ", "БР", "ПАР", "СЕТ", "КЛ", "ZA", "SO", "NA", "VO", "OD",
    "BEZ", "BES", "BAT", "BATERIJA",
}

DIMENSION_RE = re.compile(
    r"^\d+([.,]\d+)?[X\*]\d+([.,]\d+)?([X\*]\d+([.,]\d+)?)?(MM|CM|DM|M|G|GR|KG|ML|L)?$"
)
MEASUREMENT_UNIT_RE = re.compile(
    r"^\d+([.,/]\d+)?(MM|CM|DM|KM|M|KG|GR|G|ML|CL|DL|L|W|KW|V|VA|VAT|WAT|AH|MA|MAH|"
    r"BAR|RPM|LM|LUM|HZ|DB|LED|PCS|KOM|PAR|SET|BAT|A|J|NM|S|C|H|MIN|INCH|COL|"
    r"FULL|BAZA|TIP|KL|BR|MAX|PRO|ECO|PLUS|MINI|STD|IP\d+|GB|MB|TB|K|T)$"
)
NON_SKU_PREFIX_RE = re.compile(
    r"^(RAL-?\d+|IP\d{2}|SDS\+?|LED\d*|PVC\d*|ABS\d*|MDF\d*|OSB\d*|SIVA\d+|BELA\d+|"
    r"CRNA\d+|ZOLTA\d+|ZELENA\d+|SINA\d+|CRVENA\d+|KAFENA\d+|VP-?TEMP.*)$"
)
NAZIV_FCODE_SHAPE_RE = re.compile(
    r"^(?:[A-Z]{2,8}-?\d{2,}[A-Z0-9\-\.]*|\d{2,4}[A-Z]{1,3}\d{2,}[A-Z0-9\-]*)$"
)

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept": "image/webp,image/apng,image/*,*/*;q=0.8",
}


def cyr_to_lat(text: str) -> str:
    return "".join(CYR_TO_LAT.get(ch, ch) for ch in text.upper())


ALL_BRAND_TOKENS: set[str] = set()
BRAND_ALIAS_LOOKUP: dict[str, set[str]] = {}
for _canon, _aliases in KNOWN_BRANDS.items():
    _forms = {_canon.upper(), cyr_to_lat(_canon)}
    for _al in _aliases:
        _forms.add(_al.upper())
        _forms.add(cyr_to_lat(_al))
    BRAND_ALIAS_LOOKUP[_canon] = {f for f in _forms if len(f) >= 2}
    ALL_BRAND_TOKENS.update(BRAND_ALIAS_LOOKUP[_canon])


def detect_brand(text: str) -> str:
    up = text.upper()
    for canonical, aliases in KNOWN_BRANDS.items():
        for alias in aliases:
            if re.search(rf"(?<![A-ZА-ШЃЅЈЉЊЌЏ0-9]){re.escape(alias)}(?![A-ZА-ШЃЅЈЉЊЌЏ0-9])", up):
                return canonical
    return ""


def is_non_factory_token(tok: str) -> bool:
    t = tok.strip().upper().strip(".-")
    if len(t) < 4 or len(t) > 20:
        return True
    if not (re.search(r"[A-Z]", t) and re.search(r"\d", t)):
        return True
    if t in ALL_BRAND_TOKENS:
        return True
    if DIMENSION_RE.fullmatch(t):
        return True
    if MEASUREMENT_UNIT_RE.fullmatch(t):
        return True
    if NON_SKU_PREFIX_RE.fullmatch(t):
        return True
    if re.fullmatch(r"\d+([.,]\d+)?[A-Z]{1,2}", t):
        return True
    return False


def extract_factory_code(sifra: str, naziv: str) -> str:
    s = sifra.strip().upper()
    if (
        len(s) >= 5
        and re.fullmatch(r"[A-Z0-9][A-Z0-9\-\.]{4,19}", s)
        and not is_non_factory_token(s)
    ):
        return s

    for tok in re.findall(
        r"(?<![A-Za-zА-ШЃЅЈЉЊЌЏ0-9])[A-Z0-9][A-Z0-9\-\.]{3,19}(?![A-Za-zА-ШЃЅЈЉЊЌЏ0-9])",
        naziv.upper(),
    ):
        tok_clean = tok.strip(".-")
        if is_non_factory_token(tok_clean):
            continue
        if len(tok_clean) < 5 and "-" not in tok_clean:
            continue
        if NAZIV_FCODE_SHAPE_RE.fullmatch(tok_clean):
            return tok_clean
    return ""


def clean_keywords(text: str) -> list[str]:
    lat = cyr_to_lat(text)
    return [t for t in re.findall(r"[A-Z0-9]{2,}", lat) if t not in NOISE_TOKENS and not re.fullmatch(r"\d+", t)]


def build_exact_query(sifra: str, naziv_mk: str, brand: str, fcode: str) -> str:
    if brand and fcode:
        return f"{brand} {fcode}"
    clean_name = re.sub(r'["\'()]+', " ", naziv_mk)
    clean_name = re.sub(r"\b(Е\.Т\.?|Т\.М\.?|Т\.Ф\.?|\.К)\b", " ", clean_name, flags=re.I)
    clean_name = re.sub(r"(\d+)\s*(?:ВАТ|VAT)\b", r"\1W", clean_name, flags=re.I)
    if brand:
        for alias in sorted(KNOWN_BRANDS.get(brand, []), key=len, reverse=True):
            clean_name = re.sub(
                rf"(?<![A-Za-zА-ШЃЅЈЉЊЌЏ0-9]){re.escape(alias)}(?![A-Za-zА-ШЃЅЈЉЊЌЏ0-9])",
                " ",
                clean_name,
                flags=re.I,
            )
    clean_name = re.sub(r"\s+", " ", clean_name).strip()
    lat_name = cyr_to_lat(clean_name).strip()
    if brand:
        return f"{brand} {lat_name}".strip()
    return lat_name


def host_matches(url: str, domain_set: set[str]) -> bool:
    try:
        host = urlparse(url).netloc.lower()
        return any(host == d or host.endswith("." + d) for d in domain_set)
    except Exception:
        return False


def is_blocked(url: str) -> bool:
    try:
        low = url.lower()
        if any(bad in low for bad in ("watermark", "bigstock", "shutterstock", "istockphoto", "adobe-stock", "gettyimages", "dreamstime", "depositphotos", "123rf")):
            return True
        host = urlparse(url).netloc.lower()
        if not host:
            return True
        return any(host == d or host.endswith("." + d) for d in BLOCKED_DOMAINS)
    except Exception:
        return True


def has_brand_match(brand: str, raw_title: str, haystack: str) -> bool:
    if not brand:
        return False
    brand_tokens = [b for b in brand.split() if len(b) >= 2]
    if brand_tokens and all(bt in haystack for bt in brand_tokens):
        return True
    raw_up = raw_title.upper()
    for alias in BRAND_ALIAS_LOOKUP.get(brand, set()):
        if len(alias) >= 3 and (alias in raw_up or alias in haystack):
            return True
    return False


def score_exact(item: dict, brand: str, fcode: str, keywords: list[str]) -> int:
    raw_title = str(item.get("title", ""))
    title = cyr_to_lat(raw_title)
    url = str(item.get("url", "")).upper()
    img_url = str(item.get("image", "")).upper()
    hay = f"{title} {url} {img_url}"

    score = 0
    has_code = bool(fcode and fcode in hay)
    has_brand = bool(brand and has_brand_match(brand, raw_title, hay))

    if has_code:
        score += 6
        if fcode in img_url or fcode in url:
            score += 3
    if has_brand:
        score += 4

    brand_alias_set = BRAND_ALIAS_LOOKUP.get(brand, set()) if brand else set()
    kw_hits = sum(1 for kw in keywords[:8] if len(kw) >= 3 and kw not in brand_alias_set and kw in hay)
    score += min(kw_hits, 4) * 2

    is_noisy = host_matches(item.get("image", ""), DEPRIORITIZED_DOMAINS) or host_matches(
        item.get("url", ""), DEPRIORITIZED_DOMAINS
    )
    if is_noisy:
        score -= 3

    if fcode and has_code:
        if brand and not has_brand:
            if not (len(fcode) >= 7 and kw_hits >= 1):
                return 0
        return max(score, 1) if score >= 5 else 0
    if brand:
        if has_brand and kw_hits >= 2:
            return max(score, 1) if score >= 6 else 0
        if has_brand and kw_hits >= 1 and not is_noisy and score >= 6:
            return score
        return 0
    return score if (kw_hits >= 2 and not is_noisy) else 0


def download_webp(img_url: str, dest_path: str) -> tuple[bool, str]:
    try:
        resp = requests.get(img_url, headers=HEADERS, timeout=14)
        if resp.status_code != 200:
            return False, f"HTTP {resp.status_code}"
        ctype = resp.headers.get("Content-Type", "").lower()
        if any(bad in ctype for bad in ("svg", "html", "text", "json")):
            return False, f"Bad type: {ctype}"
        raw = resp.content
        if len(raw) < 4000 or len(raw) > 12_000_000:
            return False, f"Size {len(raw)}"
        img = Image.open(io.BytesIO(raw))
        img.load()
        w, h = img.size
        if min(w, h) < 220:
            return False, f"Small {w}x{h}"
        ratio = w / float(h)
        if ratio < 0.35 or ratio > 2.8:
            return False, f"Ratio {w}x{h}"
        if img.mode == "P":
            img = img.convert("RGBA")
        elif img.mode not in ("RGB", "RGBA"):
            img = img.convert("RGB")
        img.thumbnail((800, 800), Image.Resampling.LANCZOS)
        img.save(dest_path, format="WEBP", quality=82, method=4)
        return True, f"OK {w}x{h}"
    except Exception as e:
        return False, str(e)[:100]


def ddg_search_images(query: str, max_results: int = 8) -> list[dict]:
    if DDGS is None:
        raise RuntimeError("Install ddgs: pip install ddgs")
    with DDGS(timeout=15) as ddgs:
        return list(ddgs.images(query, max_results=max_results))


def fetch_universal_pool(df: pd.DataFrame, delay: float, only_slugs: set[str] | None = None):
    os.makedirs(UNIV_DIR, exist_ok=True)
    pairs = df[df["universal_slug"] != ""][["universal_slug", "universal_query"]].drop_duplicates(subset=["universal_slug"])
    if only_slugs:
        pairs = pairs[pairs["universal_slug"].isin(only_slugs)]
    print(f"\n=== PHASE 1: BUILDING UNIVERSAL PRODUCT-TYPE IMAGE POOL ({len(pairs)} types) ===", flush=True)
    backoff = delay
    ready = 0
    for _, row in pairs.iterrows():
        slug = row["universal_slug"].strip()
        query = row["universal_query"].strip()
        dest = os.path.join(UNIV_DIR, f"{slug}.webp")
        if (not only_slugs) and os.path.exists(dest) and os.path.getsize(dest) > 2000:
            ready += 1
            continue
        saved = False
        for attempt in range(3):
            try:
                cands = ddg_search_images(query, max_results=12)
                backoff = delay
                # Prefer clean non-marketplace domains first
                ordered = sorted(
                    [c for c in cands if c.get("image") and not is_blocked(c.get("image", "")) and not is_blocked(c.get("url", ""))],
                    key=lambda c: 1 if host_matches(c.get("image", ""), DEPRIORITIZED_DOMAINS) else 0,
                )
                for c in ordered:
                    url = c.get("image", "")
                    ok, msg = download_webp(url, dest)
                    if ok:
                        ready += 1
                        saved = True
                        print(f"  [UNIV {ready}/{len(pairs)}] {slug}.webp ({msg})", flush=True)
                        break
                if saved:
                    break
            except DDGSException as e:
                if "No results found" in str(e):
                    break
                print(f"  [UNIV RETRY] {slug}: {str(e)[:80]} (sleep {backoff:.1f}s)", flush=True)
                time.sleep(backoff)
                backoff = min(backoff * 2, 45.0)
            except Exception as e:
                print(f"  [UNIV RETRY] {slug}: {str(e)[:80]} (sleep {backoff:.1f}s)", flush=True)
                time.sleep(backoff)
                backoff = min(backoff * 2, 45.0)
        if not saved:
            print(f"  [UNIV MISS] {slug} <- {query}", flush=True)
        time.sleep(delay + random.uniform(0.2, 0.7))
    print(f"Universal pool ready: {ready}/{len(pairs)} types cached in {UNIV_DIR}/", flush=True)


def load_uploaded_set() -> set[str]:
    if not os.path.exists(UPLOADED_LOG):
        return set()
    with open(UPLOADED_LOG, "r", encoding="utf-8") as f:
        return {line.strip() for line in f if line.strip()}


def mark_uploaded(keys: list[str]):
    with open(UPLOADED_LOG, "a", encoding="utf-8") as f:
        for k in keys:
            f.write(k + "\n")


def upload_batch_to_r2(filenames: list[str], workers: int = 8):
    if not filenames:
        return
    already = load_uploaded_set()
    pending = [fn for fn in filenames if fn not in already and os.path.exists(os.path.join(OUT_DIR, fn))]
    if not pending:
        return

    acct = os.environ.get("R2_ACCOUNT_ID", "").strip()
    ak = os.environ.get("R2_ACCESS_KEY_ID", "").strip()
    sk = os.environ.get("R2_SECRET_ACCESS_KEY", "").strip()
    if acct and ak and sk:
        try:
            import boto3
            s3 = boto3.client(
                "s3",
                endpoint_url=f"https://{acct}.r2.cloudflarestorage.com",
                aws_access_key_id=ak,
                aws_secret_access_key=sk,
                region_name="auto",
            )
            def _s3_put(fn: str) -> str | None:
                path = os.path.join(OUT_DIR, fn)
                try:
                    with open(path, "rb") as fp:
                        s3.put_object(
                            Bucket=R2_BUCKET,
                            Key=fn,
                            Body=fp.read(),
                            ContentType="image/webp",
                            CacheControl="public, max-age=604800",
                        )
                    return fn
                except Exception as exc:
                    print(f"  [R2 S3 ERR] {fn}: {exc}", flush=True)
                    return None
            print(f"  Uploading {len(pending)} images to R2 via S3 API ({workers} workers)...", flush=True)
            ok_keys = []
            with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as ex:
                for res in ex.map(_s3_put, pending):
                    if res:
                        ok_keys.append(res)
            mark_uploaded(ok_keys)
            print(f"  Uploaded {len(ok_keys)}/{len(pending)} images to R2 ({R2_BUCKET}).", flush=True)
            return
        except ImportError:
            pass

    npx_bin = "npx.cmd" if os.name == "nt" else "npx"
    wrangler_js = os.path.join("node_modules", "wrangler", "bin", "wrangler.js")
    def _wrangler_put(fn: str) -> str | None:
        path = os.path.join(OUT_DIR, fn)
        if os.path.exists(wrangler_js):
            cmd = ["node", wrangler_js, "r2", "object", "put", f"{R2_BUCKET}/{fn}", "--file", path, "--remote", "--content-type", "image/webp"]
        else:
            cmd = [npx_bin, "wrangler", "r2", "object", "put", f"{R2_BUCKET}/{fn}", "--file", path, "--remote", "--content-type", "image/webp"]
        try:
            env = os.environ.copy()
            env["WRANGLER_HIDE_BANNER"] = "true"
            p = subprocess.run(cmd, capture_output=True, text=True, timeout=45, env=env)
            if p.returncode == 0:
                return fn
            return None
        except Exception:
            return None

    print(f"  Uploading {len(pending)} images to R2 via wrangler ({min(workers, 6)} workers)...", flush=True)
    ok_keys = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=min(workers, 6)) as ex:
        for res in ex.map(_wrangler_put, pending):
            if res:
                ok_keys.append(res)
    mark_uploaded(ok_keys)
    print(f"  Uploaded {len(ok_keys)}/{len(pending)} images to R2 ({R2_BUCKET}).", flush=True)


def append_log(row_dict: dict):
    exists = os.path.exists(LOG_PATH)
    fields = ["slika_kod", "sifra", "parent_sku", "naziv_mk", "mode", "status", "query", "source_url", "reason"]
    with open(LOG_PATH, "a", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        if not exists:
            w.writeheader()
        w.writerow(row_dict)


def main():
    parser = argparse.ArgumentParser(description="2-tier Exact + Universal Viva Prom image fetcher & R2 uploader.")
    parser.add_argument("--csv", type=str, default=CSV_PATH, help="Path to vivaprom_products_v3.csv")
    parser.add_argument("--all-skus", action="store_true", help="Assign images for all 14,997 rows (default: 1 per parent_sku)")
    parser.add_argument("--include-own", action="store_true", help="Include Наши производи concrete products (default: skip)")
    parser.add_argument("--no-upload", action="store_true", help="Download/copy locally without uploading to R2")
    parser.add_argument("--upload-only", action="store_true", help="Only upload existing product_images/*.webp to R2")
    parser.add_argument("--universal-only", action="store_true", help="Only build the universal_images/ pool (Phase 1) and exit")
    parser.add_argument("--refetch-slugs", type=str, default="", help="Comma-separated universal_slugs to force re-fetch")
    parser.add_argument("--skip-exact-fallback", action="store_true", help="Skip unmatched branded items instead of assigning universal type image")
    parser.add_argument("--use-prev-log", action="store_true", help="Skip re-searching unbranded items already marked 'No confident exact match' in fetch_log.csv and assign their universal fallback directly")
    parser.add_argument("--delay", type=float, default=1.8, help="Base delay between web searches (seconds)")
    parser.add_argument("--upload-every", type=int, default=150, help="Upload to R2 every N new images")
    parser.add_argument("--workers", type=int, default=8, help="Concurrent R2 upload threads")
    args = parser.parse_args()

    os.makedirs(OUT_DIR, exist_ok=True)
    if args.upload_only:
        all_webp = [f for f in os.listdir(OUT_DIR) if f.endswith(".webp")]
        upload_batch_to_r2(all_webp, workers=args.workers)
        return

    if not os.path.exists(args.csv):
        raise FileNotFoundError(f"Run categorize_vivaprom_v3.py first to create {args.csv}")

    df = pd.read_csv(args.csv, dtype=str).fillna("")
    if not args.include_own:
        df = df[df["kategorija"] != "Наши производи"]
    if not args.all_skus:
        df = df.drop_duplicates(subset=["parent_sku"], keep="first")

    only_slugs = {s.strip() for s in args.refetch_slugs.split(",") if s.strip()} if args.refetch_slugs else None

    # Phase 1: Build ~202 universal product-type studio images (~5-10 min once, cached forever)
    fetch_universal_pool(df, delay=args.delay, only_slugs=only_slugs)
    if args.universal_only or only_slugs:
        return

    # Phase 2A: INSTANTLY populate all universal products (screws, pipes, fittings, hoses, cables, etc.)
    univ_rows = df[df["is_universal"] == "1"]
    exact_rows = df[df["is_universal"] != "1"].copy()

    print(f"\n=== PHASE 2A: COPYING UNIVERSAL IMAGES FOR {len(univ_rows)} UNIVERSAL ARTICLES ===", flush=True)
    new_files = []
    copied = 0
    for _, row in univ_rows.iterrows():
        slika_kod = row["slika_kod"].strip()
        dest = os.path.join(OUT_DIR, f"{slika_kod}.webp")
        if os.path.exists(dest) and os.path.getsize(dest) > 1000:
            continue
        slug = row["universal_slug"].strip()
        src = os.path.join(UNIV_DIR, f"{slug}.webp")
        if slug and os.path.exists(src):
            shutil.copy2(src, dest)
            copied += 1
            new_files.append(f"{slika_kod}.webp")
            append_log({
                "slika_kod": slika_kod, "sifra": row["sifra"], "parent_sku": row["parent_sku"],
                "naziv_mk": row["parent_naziv"], "mode": "universal", "status": "copied",
                "query": row["universal_query"], "source_url": src, "reason": "Universal type match",
            })
    print(f"Copied {copied} universal product images in seconds!", flush=True)
    if not args.no_upload and new_files:
        upload_batch_to_r2(new_files, workers=args.workers)
        new_files.clear()

    # Phase 2B: Search exact product images for all remaining specific/branded articles
    exact_rows["_brand"] = exact_rows.apply(lambda r: detect_brand(f"{r['parent_naziv']} {r['naziv_mk']}"), axis=1)
    exact_rows["_fcode"] = exact_rows.apply(lambda r: extract_factory_code(r["sifra"], r["naziv_mk"]), axis=1)
    exact_rows["_prio"] = exact_rows.apply(lambda r: (2 if r["_fcode"] else 0) + (1 if r["_brand"] else 0), axis=1)
    exact_rows = exact_rows.sort_values(by="_prio", ascending=False).reset_index(drop=True)

    missing_exact_count = sum(
        1 for _, r in exact_rows.iterrows()
        if not (os.path.exists(os.path.join(OUT_DIR, f"{r['slika_kod'].strip()}.webp")) and os.path.getsize(os.path.join(OUT_DIR, f"{r['slika_kod'].strip()}.webp")) > 1000)
    )
    print(f"\n=== PHASE 2B: EXACT WEB SEARCH FOR {missing_exact_count} REMAINING SPECIFIC ARTICLES ===", flush=True)
    backoff = args.delay
    exact_ok = fallback_ok = skipped = checked = 0

    prev_no_match: set[str] = set()
    prev_log_path = os.path.join(OUT_DIR, "fetch_log.csv")
    if args.use_prev_log and os.path.exists(prev_log_path):
        with open(prev_log_path, "r", encoding="utf-8-sig", newline="") as pf:
            for pr in csv.DictReader(pf):
                if pr.get("status") == "skipped" and pr.get("reason") == "No confident exact match":
                    prev_no_match.add(pr.get("slika_kod", "").strip())

    for _, row in exact_rows.iterrows():
        slika_kod = row["slika_kod"].strip()
        dest = os.path.join(OUT_DIR, f"{slika_kod}.webp")
        if os.path.exists(dest) and os.path.getsize(dest) > 1000:
            continue

        sifra = row["sifra"].strip()
        naziv = row["parent_naziv"].strip() or row["naziv_mk"].strip()
        brand = row["_brand"]
        fcode = row["_fcode"]

        if args.use_prev_log and (not brand) and (not fcode) and (slika_kod in prev_no_match):
            slug = row["universal_slug"].strip()
            src = os.path.join(UNIV_DIR, f"{slug}.webp")
            if (not args.skip_exact_fallback) and slug and os.path.exists(src):
                shutil.copy2(src, dest)
                fallback_ok += 1
                new_files.append(f"{slika_kod}.webp")
                append_log({
                    "slika_kod": slika_kod, "sifra": sifra, "parent_sku": row["parent_sku"],
                    "naziv_mk": naziv, "mode": "universal_fallback", "status": "copied",
                    "query": row["universal_query"], "source_url": src, "reason": "Prev exact no-match -> type image",
                })
            else:
                skipped += 1
            continue

        query = build_exact_query(sifra, naziv, brand, fcode)
        keywords = clean_keywords(naziv)
        checked += 1

        results = []
        for _ in range(2):
            try:
                results = ddg_search_images(query, max_results=8)
                backoff = args.delay
                break
            except DDGSException as e:
                if "No results found" in str(e):
                    results = []
                    backoff = args.delay
                    break
                print(f"  [RATE] {sifra}: {str(e)[:70]} -> sleep {backoff:.1f}s", flush=True)
                time.sleep(backoff)
                backoff = min(backoff * 2, 45.0)
            except Exception as e:
                print(f"  [RATE] {sifra}: {str(e)[:70]} -> sleep {backoff:.1f}s", flush=True)
                time.sleep(backoff)
                backoff = min(backoff * 2, 45.0)

        ranked = []
        for c in results:
            u = c.get("image", "")
            if not u or is_blocked(u) or is_blocked(c.get("url", "")):
                continue
            sc = score_exact(c, brand, fcode, keywords)
            if sc > 0:
                ranked.append((sc, c))
        ranked.sort(key=lambda x: -x[0])

        saved = False
        used_url = ""
        for sc, cand in ranked[:3]:
            ok, msg = download_webp(cand["image"], dest)
            if ok:
                saved = True
                used_url = cand["image"]
                exact_ok += 1
                new_files.append(f"{slika_kod}.webp")
                print(f"  [EXACT {exact_ok}/{checked}] {slika_kod}.webp <- {query}", flush=True)
                append_log({
                    "slika_kod": slika_kod, "sifra": sifra, "parent_sku": row["parent_sku"],
                    "naziv_mk": naziv, "mode": "exact", "status": "downloaded",
                    "query": query, "source_url": used_url, "reason": msg,
                })
                break

        if not saved:
            slug = row["universal_slug"].strip()
            src = os.path.join(UNIV_DIR, f"{slug}.webp")
            if (not args.skip_exact_fallback) and slug and os.path.exists(src):
                shutil.copy2(src, dest)
                fallback_ok += 1
                new_files.append(f"{slika_kod}.webp")
                print(f"  [FALLBACK {fallback_ok}/{checked}] {slika_kod}.webp -> {slug}.webp", flush=True)
                append_log({
                    "slika_kod": slika_kod, "sifra": sifra, "parent_sku": row["parent_sku"],
                    "naziv_mk": naziv, "mode": "universal_fallback", "status": "copied",
                    "query": query, "source_url": src, "reason": "No exact match -> type image",
                })
            else:
                skipped += 1
                append_log({
                    "slika_kod": slika_kod, "sifra": sifra, "parent_sku": row["parent_sku"],
                    "naziv_mk": naziv, "mode": "exact", "status": "skipped",
                    "query": query, "source_url": "", "reason": "No confident match",
                })

        if not args.no_upload and len(new_files) >= args.upload_every:
            upload_batch_to_r2(new_files, workers=args.workers)
            new_files.clear()

        time.sleep(args.delay + random.uniform(0.2, 0.8))

    if not args.no_upload:
        all_webp = [f for f in os.listdir(OUT_DIR) if f.endswith(".webp")]
        upload_batch_to_r2(all_webp, workers=args.workers)

    print(
        f"\nCOMPLETE: exact={exact_ok}, universal_copied={copied}, exact_fallback={fallback_ok}, skipped={skipped}",
        flush=True,
    )


if __name__ == "__main__":
    main()
