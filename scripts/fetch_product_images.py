import argparse
import csv
import io
import os
import random
import re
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
    from duckduckgo_search import DDGS
    from duckduckgo_search.exceptions import DuckDuckGoSearchException as DDGSException

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

CSV_PATH = (
    "vivaprom_products_v2.csv"
    if os.path.exists("vivaprom_products_v2.csv")
    else os.path.join("articles", "vivaprom_products_v2.csv")
)
OUT_DIR = "product_images"
LOG_PATH = os.path.join(OUT_DIR, "fetch_log.csv")

BLOCKED_DOMAINS = {
    "shutterstock.com", "istockphoto.com", "gettyimages.com", "alamy.com",
    "depositphotos.com", "123rf.com", "dreamstime.com", "vecteezy.com",
    "freepik.com", "pinterest.com", "pinimg.com", "tiktok.com",
    "facebook.com", "instagram.com", "youtube.com", "ytimg.com",
    "aliexpress.com", "temu.com",
}

# Marketplace CDNs often wrap images in seller frames/banners or bundle sibling SKUs;
# penalize them so clean brand/retailer photos always win when available.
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

# Patterns that look alphanumeric but are measurements, dimensions, or color codes — NOT factory SKUs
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
    # Pure digit-letter-digit short dimensions like 20V, 12V, 4.0A, 1.4W, 5.5J
    if re.fullmatch(r"\d+([.,]\d+)?[A-Z]{1,2}", t):
        return True
    return False


def extract_factory_code(sifra: str, naziv: str) -> str:
    # 1. Check sifra itself (preserve dots like MG1301.1BMC, 6621.A, 612I.000)
    s = sifra.strip().upper()
    if (
        len(s) >= 5
        and re.fullmatch(r"[A-Z0-9][A-Z0-9\-\.]{4,19}", s)
        and not is_non_factory_token(s)
    ):
        return s

    # 2. Scan individual Latin-only tokens inside naziv (never across spaces!)
    for tok in re.findall(r"(?<![A-Za-zА-ШЃЅЈЉЊЌЏ0-9])[A-Z0-9][A-Z0-9\-\.]{3,19}(?![A-Za-zА-ШЃЅЈЉЊЌЏ0-9])", naziv.upper()):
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
    tokens = re.findall(r"[A-Z0-9]{2,}", lat)
    cleaned = []
    for t in tokens:
        if t in NOISE_TOKENS:
            continue
        if re.fullmatch(r"\d+", t):
            continue
        cleaned.append(t)
    return cleaned


def build_query(sifra: str, naziv_mk: str, brand: str, factory_code: str) -> str:
    if brand and factory_code:
        return f"{brand} {factory_code}"

    clean_name = re.sub(r'["\'()]+', " ", naziv_mk)
    clean_name = re.sub(r"\b(Е\.Т\.?|Т\.М\.?|Т\.Ф\.?|\.К)\b", " ", clean_name, flags=re.I)
    # Normalize Macedonian power unit "130VAT" -> "130W"
    clean_name = re.sub(r"(\d+)\s*(?:ВАТ|VAT)\b", r"\1W", clean_name, flags=re.I)

    # Remove duplicate brand aliases from the name before prepending canonical brand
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
        host = urlparse(url).netloc.lower()
        if not host:
            return True
        return any(host == d or host.endswith("." + d) for d in BLOCKED_DOMAINS)
    except Exception:
        return True


def has_brand_match(brand: str, raw_title: str, haystack: str) -> bool:
    if not brand:
        return False
    # Check canonical brand tokens first
    brand_tokens = [b for b in brand.split() if len(b) >= 2]
    if brand_tokens and all(bt in haystack for bt in brand_tokens):
        return True
    # Also check Cyrillic and transliterated aliases (e.g. ИНГКО / INGKO, БОШ / BOS, ШУЛЕР / SULER)
    raw_up = raw_title.upper()
    for alias in BRAND_ALIAS_LOOKUP.get(brand, set()):
        if len(alias) >= 3 and (alias in raw_up or alias in haystack):
            return True
    return False


def has_conflicting_sibling_code(factory_code: str, title_up: str, img_url_up: str) -> bool:
    """Detect multi-SKU marketplace listings like 'CRHLI202482 / CRHLI202682' where image URL doesn't confirm our exact SKU."""
    if not factory_code or len(factory_code) < 6 or factory_code in img_url_up:
        return False
    prefix = re.match(r"^[A-Z]{2,6}", factory_code)
    if not prefix:
        return False
    pfx = prefix.group(0)
    if len(pfx) < 3:
        return False
    found_codes = set(re.findall(rf"\b{re.escape(pfx)}\d{{3,}}[A-Z0-9]*\b", title_up))
    other_codes = {c for c in found_codes if c != factory_code}
    return len(other_codes) > 0


def score_candidate(item: dict, brand: str, factory_code: str, keywords: list[str]) -> int:
    raw_title = str(item.get("title", ""))
    title = cyr_to_lat(raw_title)
    url = str(item.get("url", "")).upper()
    img_url = str(item.get("image", "")).upper()
    haystack = f"{title} {url} {img_url}"

    score = 0
    has_code = False
    has_brand = False

    if factory_code and factory_code in haystack:
        score += 6
        has_code = True
        if factory_code in img_url or factory_code in url:
            score += 3  # Strong signal: URL/filename itself matches exact factory code

    if brand and has_brand_match(brand, raw_title, haystack):
        score += 4
        has_brand = True

    brand_alias_set = BRAND_ALIAS_LOOKUP.get(brand, set()) if brand else set()
    kw_hits = 0
    for kw in keywords[:8]:
        if len(kw) < 3 or kw in brand_alias_set:
            continue
        if kw in haystack:
            kw_hits += 1
    score += min(kw_hits, 4) * 2

    # Penalize multi-SKU sibling listings (e.g. CRHLI202482 / CRHLI202682) where image doesn't verify exact code
    if has_code and has_conflicting_sibling_code(factory_code, title, img_url):
        score -= 5

    # Deprioritize noisy marketplace CDNs so clean brand/retailer photos rank above promo frames
    is_noisy_cdn = host_matches(item.get("image", ""), DEPRIORITIZED_DOMAINS) or host_matches(
        item.get("url", ""), DEPRIORITIZED_DOMAINS
    )
    if is_noisy_cdn:
        score -= 3

    # Strict acceptance thresholds so mismatched products get skipped
    if factory_code and has_code:
        if brand and not has_brand:
            # When brand is known, require brand confirmation (or long 7+ char SKU + keyword hit)
            if not (len(factory_code) >= 7 and kw_hits >= 1):
                return 0
        if has_conflicting_sibling_code(factory_code, title, img_url) and is_noisy_cdn:
            return 0
        return max(score, 1) if score >= 5 else 0

    if brand:
        if has_brand and kw_hits >= 2:
            return max(score, 1) if score >= 6 else 0
        if has_brand and kw_hits >= 1 and not is_noisy_cdn and score >= 6:
            return score
        return 0

    # Unbranded items must match at least 2 meaningful product keywords and not come from noisy promo frames
    if kw_hits >= 2 and not is_noisy_cdn:
        return score
    return 0


def download_and_convert_webp(img_url: str, dest_path: str) -> tuple[bool, str]:
    try:
        resp = requests.get(img_url, headers=HEADERS, timeout=12, stream=True)
        if resp.status_code != 200:
            return False, f"HTTP {resp.status_code}"
        ctype = resp.headers.get("Content-Type", "").lower()
        if "svg" in ctype or "html" in ctype or "text" in ctype:
            return False, f"Invalid content-type: {ctype}"

        raw = resp.content
        if len(raw) < 4000 or len(raw) > 12_000_000:
            return False, f"Invalid byte size: {len(raw)}"

        img = Image.open(io.BytesIO(raw))
        img.load()
        w, h = img.size
        if min(w, h) < 250:
            return False, f"Too small ({w}x{h})"
        ratio = w / float(h)
        if ratio < 0.4 or ratio > 2.5:
            return False, f"Bad aspect ratio ({w}x{h})"

        if img.mode == "P":
            img = img.convert("RGBA")
        elif img.mode not in ("RGB", "RGBA"):
            img = img.convert("RGB")
        img.thumbnail((800, 800), Image.Resampling.LANCZOS)
        img.save(dest_path, format="WEBP", quality=82, method=4)
        return True, f"OK ({w}x{h})"
    except Exception as e:
        return False, str(e)[:120]


def search_images_with_retry(query: str, max_results: int, backoff: float) -> tuple[list[dict] | None, float, str]:
    """Run DDGS image search with 1 retry on transient network/header errors.
    Returns (results_or_None, next_backoff, err_msg).
    - [] means genuine 'no results found'
    - None means transient network/rate error (caller should skip without logging)
    """
    last_err = ""
    for attempt in range(2):
        try:
            with DDGS(timeout=15) as ddgs:
                results = list(ddgs.images(query, max_results=max_results))
            return results, backoff, ""
        except DDGSException as e:
            msg = str(e)
            if "No results found" in msg:
                return [], backoff, ""
            last_err = msg
        except Exception as e:
            last_err = str(e)

        if attempt == 0:
            sleep_s = min(backoff, 10.0)
            time.sleep(sleep_s)
    return None, min(backoff * 1.8, 45.0), last_err


def load_processed(retry_skipped: bool) -> set[str]:
    if not os.path.exists(LOG_PATH):
        return set()
    done = set()
    with open(LOG_PATH, "r", encoding="utf-8-sig", newline="") as f:
        for row in csv.DictReader(f):
            if row["status"] == "downloaded" or (not retry_skipped and row["status"] == "skipped"):
                done.add(row["slika_kod"])
    return done


def append_log(row_dict: dict):
    exists = os.path.exists(LOG_PATH)
    fields = ["slika_kod", "sifra", "parent_sku", "naziv_mk", "status", "score", "query", "source_url", "reason"]
    with open(LOG_PATH, "a", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fields)
        if not exists:
            writer.writeheader()
        writer.writerow(row_dict)


def main():
    parser = argparse.ArgumentParser(description="Fetch verified Viva Prom product images by sifra/slika_kod.")
    parser.add_argument("--csv", type=str, default=CSV_PATH, help="Path to vivaprom_products_v2.csv")
    parser.add_argument("--limit", type=int, default=0, help="Max products to process in this run (0 = all)")
    parser.add_argument("--all-skus", action="store_true", help="Process all 14,997 rows instead of 1 per parent_sku")
    parser.add_argument("--include-own", action="store_true", help="Also search Наши производи (disabled by default)")
    parser.add_argument("--brands-only", action="store_true", help="Only process items with a recognized brand/model")
    parser.add_argument("--category", type=str, default="", help="Filter by kategorija or podkategorija")
    parser.add_argument("--retry-skipped", action="store_true", help="Retry items previously logged as skipped")
    parser.add_argument("--delay", type=float, default=2.2, help="Base delay in seconds between web searches")
    args = parser.parse_args()

    os.makedirs(OUT_DIR, exist_ok=True)
    df = pd.read_csv(args.csv, dtype=str).fillna("")

    if not args.include_own:
        df = df[df["kategorija"] != "Наши производи"]
    if args.category:
        df = df[(df["kategorija"] == args.category) | (df["podkategorija"] == args.category)]
    if not args.all_skus:
        df = df.drop_duplicates(subset=["parent_sku"], keep="first")

    # Prioritize branded items + factory codes first for highest exact-match accuracy
    df["_brand"] = df.apply(lambda r: detect_brand(f"{r['parent_naziv']} {r['naziv_mk']}"), axis=1)
    df["_fcode"] = df.apply(lambda r: extract_factory_code(r["sifra"], r["naziv_mk"]), axis=1)
    df["_prio"] = df.apply(lambda r: (2 if r["_fcode"] else 0) + (1 if r["_brand"] else 0), axis=1)
    if args.brands_only:
        df = df[df["_prio"] > 0]
    df = df.sort_values(by="_prio", ascending=False).reset_index(drop=True)

    done = load_processed(args.retry_skipped)
    processed = downloaded = skipped = errors = 0
    backoff = args.delay

    print(
        f"Loaded {len(df)} candidate products ({len(done)} already logged). Saving to: {OUT_DIR}/",
        flush=True,
    )

    for _, row in df.iterrows():
        if args.limit and processed >= args.limit:
            break

        slika_kod = row["slika_kod"].strip()
        sifra = row["sifra"].strip()
        parent_sku = row["parent_sku"].strip()
        naziv = row["parent_naziv"].strip() or row["naziv_mk"].strip()
        dest_file = os.path.join(OUT_DIR, f"{slika_kod}.webp")

        if slika_kod in done or os.path.exists(dest_file):
            continue

        brand = row["_brand"]
        fcode = row["_fcode"]
        query = build_query(sifra, naziv, brand, fcode)
        keywords = clean_keywords(naziv)

        results, next_backoff, err = search_images_with_retry(query, max_results=10, backoff=backoff)
        if results is None:
            errors += 1
            backoff = next_backoff
            print(f"[RATE/ERR #{errors}] {sifra} | {err[:90]} -> backing off {backoff:.1f}s", flush=True)
            time.sleep(backoff)
            continue

        backoff = args.delay
        processed += 1

        ranked = []
        for cand in results:
            img_url = cand.get("image", "")
            page_url = cand.get("url", "")
            if not img_url or is_blocked(img_url) or is_blocked(page_url):
                continue
            sc = score_candidate(cand, brand, fcode, keywords)
            if sc > 0:
                ranked.append((sc, cand))
        ranked.sort(key=lambda x: -x[0])

        saved = False
        used_url = ""
        best_score = 0
        fail_reason = "No confident exact match"

        for sc, cand in ranked[:4]:
            ok, msg = download_and_convert_webp(cand["image"], dest_file)
            if ok:
                saved = True
                used_url = cand["image"]
                best_score = sc
                fail_reason = msg
                break
            fail_reason = msg

        if saved:
            downloaded += 1
            print(
                f"[OK {downloaded}/{processed}] {slika_kod}.webp (sifra={sifra}, score={best_score}) <- {query}",
                flush=True,
            )
            append_log({
                "slika_kod": slika_kod, "sifra": sifra, "parent_sku": parent_sku,
                "naziv_mk": naziv, "status": "downloaded", "score": best_score,
                "query": query, "source_url": used_url, "reason": fail_reason,
            })
        else:
            skipped += 1
            print(
                f"[SKIP {skipped}/{processed}] {sifra} ({naziv[:40]}) -> {fail_reason}",
                flush=True,
            )
            append_log({
                "slika_kod": slika_kod, "sifra": sifra, "parent_sku": parent_sku,
                "naziv_mk": naziv, "status": "skipped", "score": 0,
                "query": query, "source_url": "", "reason": fail_reason,
            })

        time.sleep(args.delay + random.uniform(0.3, 1.1))

    print(
        f"\nBatch finished: {downloaded} downloaded, {skipped} skipped, {errors} transient errors, {processed} total checked.",
        flush=True,
    )


if __name__ == "__main__":
    main()
