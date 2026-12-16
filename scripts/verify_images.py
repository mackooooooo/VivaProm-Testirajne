#!/usr/bin/env python3
"""
Rigorous product image verification & sanitization pipeline for ВИВА ПРОМ (Viva Prom).

Audits all 14,997 catalog SKUs / 11,038 grouped articles across:
  1. Hard non-hardware / fashion / carpet / furniture / stock / news domain & URL blocklist
  2. Strict category-semantic verification (e.g. electrical modular frames must NEVER show dresses,
     carpets, fabrics, poster frames, or winter gardens)
  3. Low-confidence unbranded crawl sanitization (replaces unverified score<=4 non-hardware-domain
     hits with clean, visually verified subcategory studio images from universal_images/)
  4. Re-sync of any products that previously received one of the 14 refreshed universal_images
  5. Pillow + NumPy visual audit (corrupted, tiny, blank, portrait-fashion skin-tone anomalies)
  6. Generates SQL batches to populate `image_status` ('verified' | 'universal' | 'missing') in D1
     so /admin highlights items with universal/missing images for staff review.
"""

import argparse
import csv
import os
import re
import shutil
import sys
from collections import Counter
from urllib.parse import urlparse

import numpy as np
import pandas as pd
from PIL import Image

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

CSV_PATH = (
    "vivaprom_products_v3.csv"
    if os.path.exists("vivaprom_products_v3.csv")
    else os.path.join("articles", "vivaprom_products_v3.csv")
)
OUT_DIR = "product_images"
UNIV_DIR = "universal_images"
LOG_V1 = os.path.join(OUT_DIR, "fetch_log.csv")
LOG_V3 = os.path.join(OUT_DIR, "fetch_v3_log.csv")
REPORT_PATH = os.path.join(OUT_DIR, "verify_images_report.csv")
SQL_OUT_DIR = os.path.join("scripts", "sql-batches")

REFRESHED_UNIVERSAL_SLUGS = {
    "univ_fasonka_baterija",
    "univ_fugmasa",
    "univ_gradina_pribor",
    "univ_kruna",
    "univ_makazi_treva",
    "univ_racka_vrata",
    "univ_pop_nitni",
    "univ_pgp_kabel",
    "univ_polikolor",
    "univ_kompresor",
    "univ_domakinstvo",
    "univ_brusilka",
    "univ_cetka_cistenje",
    "univ_vinkla_plocka",
}

# Verified hardware / DIY / electrical / plumbing / construction / industrial retailers
TRUSTED_HARDWARE_DOMAINS = {
    "spx.mk", "combo.mk", "okov.rs", "okov.me", "uradi-sam.rs", "beorol.rs",
    "beorol.mk", "beorol.ba", "wobyhaus.co.rs", "elektrostar.rs", "elektropromet.mk",
    "elektroplaneta.com", "imre.mk", "najpovoljnijialati.rs", "tehnoprometst.rs",
    "crafter.rs", "baukit.mk", "masterhaus.bg", "kekomotors.com.mk", "eshop.wurth.rs",
    "eshop.wurth.com.mk", "cdn.mayurshop.rs", "poljoseme.com", "slike.gradim.rs",
    "zeka.ba", "pevex.hr", "keeptank.rs", "termo-metal.hr", "superalati.rs",
    "alatzase.com", "protools.mk", "el-te.com", "centrumshop.ba", "ealati.hr",
    "masineialati.ba", "diplon.net", "merkur-static.si", "ikarus.mk", "tehnokova.rs",
    "cdn.vseinstrumenti.ru", "riga.mk", "ddpremium.mk", "ikoma.hr", "helisasrafovi.com",
    "wattko.com.hr", "keramika-kupatila.rs", "komelshop.rs", "cdn.mathaus.ro",
    "termolider.co.rs", "krov.rs", "dshome.bg", "rasveta.rs", "image.schrackcdn.com",
    "ingcostores.com", "toolsmart.pk", "alati.ba", "barmil-house.com", "img.ep-cdn.com",
    "img.superprostor.com", "ilmio.rs", "lumen.rs", "strefavac.pl", "inline.uz",
    "delovizabelutehniku.com", "energosistem.com.mk", "komsija.shop", "unicoshop.rs",
    "zprofilprodaja.hr", "arkor.hr", "forled.sk", "europanel.bg",
    "api-shop.himtexcompany.com", "damdoo.rs", "jotechshop.com", "snickstore.rs",
    "agropharmrs.com", "superstrela.com", "medaplast.ro", "keramikastil.com",
    "xenonlight.rs", "novasumadija.rs", "aqualand.rs", "odigledolokomotive.rs",
    "pennyshop.ba", "simns.rs", "dimtrade.rs", "supromax.rs", "risticcompany.rs",
    "matejic.rs", "euroimpex.rs", "velog.rs", "planapromet.rs", "top-alati.hr",
    "supplymaster.store", "jonimpex.rs", "spektrashop.rs", "bolago-m.rs",
    "kojo-komerc.com", "kvatex.co.rs", "srmagroup.com", "novostep.rs",
    "merkatorang.com.mk", "flashkrusevac.rs", "comet.hr", "mirandre.com",
    "rumik.bg", "pero.ba", "ucpartizan.com", "epodex.com", "caduceus.ru",
    "cdn.27.ua", "leroymerlin.pl", "leroymerlin.ru", "obi.de", "hornbach.de",
    "bauhaus.hr", "bauhaus.info", "castorama.pl", "dedeman.ro", "praktiker.bg",
    "mr-bricolage.bg",
}

TRUSTED_DOMAIN_STEMS = (
    "alat", "elektr", "vodovod", "keramik", "sraf", "okov", "gradim", "gradez",
    "termo", "hidro", "rasvet", "sanitar", "baterij", "cevk", "gvoz", "zeljez",
    "zelez", "tool", "hardwar", "plumb", "bolt", "screw", "agro", "poljo",
    "brav", "htz", "zastit", "kabl", "pump", "stovarist", "majstor", "bau",
    "wurth", "beorol", "ingco", "makita", "bosch", "raider", "knauf", "ceresit",
    "bekament", "pestan", "aling", "rosan", "geberit", "grohe", "stihl",
    "husqvarna", "gardena", "karcher", "einhell", "villager", "metabo",
    "dewalt", "stanley", "unior", "topex", "wadfow", "yato", "soudal", "jub",
    "vitex", "isomat", "schneider", "legrand", "elmark", "lambario", "commel",
    "bramac", "fischer", "knipex", "tesy",
)

# Domains known to serve fashion, carpets, furniture, toys, news, PDFs, stock, or non-hardware
HARD_BLOCKED_DOMAINS = {
    "emporium.hu", "cdn.dsmcdn.com", "static.ticimax.cloud", "pozamanterijaglamur.rs",
    "shop.volga.rs", "marija.si", "cdn.tf.rs", "cdn.kme.si", "rojal.org",
    "imgv2-1-f.scribdassets.com", "scribdassets.com", "rtf-bikeparts.de",
    "lekolar.no", "s3.emmezeta.hr", "emmezeta.hr", "upload.wikimedia.org",
    "wikimedia.org", "wikipedia.org", "shutterstock.com", "istockphoto.com",
    "gettyimages.com", "alamy.com", "depositphotos.com", "123rf.com",
    "dreamstime.com", "vecteezy.com", "freepik.com", "pinterest.com",
    "pinimg.com", "ftcdn.net", "stock.adobe.com", "bigstockphoto.com",
    "pngtree.com", "pngegg.com", "pngwing.com", "cleanpng.com", "klipartz.com",
    "toppng.com", "aliexpress.com", "temu.com", "shein.com", "zara.com",
    "hm.com", "mango.com", "bershka.com", "pullandbear.com", "reserved.com",
    "factcool.com", "fashionandfriends.com", "buzzsneakers.com", "sportvision.rs",
    "djaksport.com", "n-sport.net", "planetasport.rs", "jysk.rs", "jysk.mk",
    "ikea.com", "formaideale.rs", "vitorogpromet.rs", "telegraf.rs", "kurir.rs",
    "blic.rs", "informer.rs", "novosti.rs", "b92.net", "24sata.hr", "index.hr",
    "jutarnji.hr", "vecernji.hr", "klix.ba", "avaz.ba", "mkd.mk", "faktor.mk",
    "slobodenpecat.mk", "kurir.mk", "vecer.mk", "kanal5.com.mk", "sitel.com.mk",
}

# Non-hardware URL path/filename keywords that indicate false-positive matches
NON_HARDWARE_URL_KEYWORDS = (
    "dywan", "chodnik", "tepih", "carpet", "kilim", "rug-", "_rug", "/rug",
    "sukienk", "haljin", "fustan", "dress", "spodnie", "pantalon", "kosulj",
    "bluz", "majic", "patik", "sandal", "stikl", "cipele", "torb", "tasn",
    "fashion", "butik", "boutique", "odjeca", "odeca", "obleka-za-zen",
    "nakit", "minjdus", "ogrlic", "prsten", "narukvic", "jewelry", "jewellery",
    "parfem", "perfume", "kozmetik", "cosmetic", "smink", "makeup",
    "vencanic", "wedding", "bridal", "frizur", "manikir",
    "pozamanterij", "tkanin", "tekstil", "posteljin", "zaves", "cebe-", "jastuk",
    "metraza", "rojal-plava", "teget-rojal",
    "ramka-plakatowa", "plakat", "fotoram", "photo-frame", "picture-frame",
    "ram-za-slik", "okvir-za-slik", "obraz-", "slika-na-platn",
    "zimski-vrtovi", "steklene-stene",
    "shutterstock", "watermark", "istockphoto", "gettyimages", "dreamstime",
    "depositphotos", "123rf", "bigstock", "adobe-stock", "alamy",
    "scribd", "bikeparts", "bicikl", "bicycle",
    "namestaj", "fotelj", "garnitur", "trosed", "dvosed", "krevet", "dusek",
    "igrack", "beba-", "decij", "kolica-za-bebe",
    "recept", "hrana", "torta", "kolac", "restoran", "kafic", "pica-", "pizza",
    "hello-kitty", "poodle", "anime", "manga", "wallpaper",
)

# General classifieds / mixed marketplaces requiring stricter verification
MIXED_MARKETPLACE_DOMAINS = {
    "images.kupujemprodajem.com", "kupujemprodajem.com",
    "www.njuskalo.hr", "njuskalo.hr",
    "media.pazar3.mk", "pazar3.mk",
    "www.bolha.com", "bolha.com",
    "static.kupindoslike.com", "kupindoslike.com",
    "a.allegroimg.com", "allegro.pl",
    "img.halooglasi.com", "halooglasi.com",
    "s9.pik.ba", "olx.ba", "olx.bg",
    "i.ebayimg.com", "ebay.com",
    "m.media-amazon.com", "amazon.com",
    "d4n0y8dshd77z.cloudfront.net",
    "static.wixstatic.com",
    "http2.mlstatic.com",
    "cdn.shopify.com",
    "cdn11.bigcommerce.com",
    "ecsmedia.pl",
    "5.imimg.com",
    "c.cdnmp.net",
    "s.cdnmpro.com",
}

# Electrical categories where non-hardware confusion ("рамка", "бордо", "ројал", "статус", "емпориум") is high
STRICT_ELECTRICAL_PODS = {
    "Штекери, прекидачи и приклучоци",
    "Осигурачи, табли, дозни и електроприбор",
    "Кабли, продолжни кабли и канали",
    "Осветлување и сијалици",
}

# Categories where human skin tones might legitimately appear (work gloves/boots/clothing, wood/brass tones)
SKIN_EXEMPT_PODS = {
    "ХТЗ и заштитна опрема",
    "Дрвена граѓа и плочи",
    "Подови, плочки и лајсни",
    "Четки, ваљаци и молерски прибор",
    "Градинарски рачен алат",
    "Чекани, секири и пајсери",
    "Метали и профили",
    "Вентили",
    "Фитинг и спојки",
    "Брави, рачки, држачи и оков",
}

# Safe subcategory fallback universal slug if a row's own universal_slug is missing
POD_FALLBACK_SLUG = {
    "Штекери, прекидачи и приклучоци": "univ_steker",
    "Осигурачи, табли, дозни и електроприбор": "univ_osigurac",
    "Кабли, продолжни кабли и канали": "univ_pgp_kabel",
    "Осветлување и сијалици": "univ_sijalica",
    "Шрафови, завртки, типли и шајки": "univ_masinski_zavrtki",
    "Брави, рачки, држачи и оков": "univ_brava",
    "Тркала, ланци, сајли и јажиња": "univ_lanec",
    "Фитинг и спојки": "univ_koleno",
    "Вентили": "univ_ventil_kugla",
    "Цевки": "univ_cevka_pvc",
    "Црева": "univ_crevo_gradina",
    "Пумпи и хидрофори": "univ_potopna_pumpa",
    "Батерии, славини и чешми": "univ_baterija_kujna",
    "Сифони, бојлери и филтри за вода": "univ_sifon",
    "Санитарија и бања": "univ_wc_solja",
    "Греење и вентилација": "univ_grealka",
    "Бои, лакови и спрејови": "univ_polikolor",
    "Лепаци, силикони, пурпени и траки": "univ_silikon",
    "Четки, ваљаци и молерски прибор": "univ_cetka_boja",
    "Електрични и акумулаторски алати": "univ_bormasina",
    "Бургии, круни и битови": "univ_burgija_metal",
    "Дискови, брусни плочи и шмиргла": "univ_brusna_ploca",
    "Клучеви, гедори и насадки": "univ_kombiniran_kluc",
    "Клешти": "univ_kombinirki",
    "Шрафцигери и фазомери": "univ_srafciger",
    "Длета, стеги и рачен алат": "univ_set_alat",
    "Мерни и ѕидарски алати": "univ_metro_libela",
    "Чекани, секири и пајсери": "univ_cekan",
    "Макази и ножици": "univ_makazi_lim",
    "Пиштоли и апликатори": "univ_pistol_silikon",
    "Рачни пили и гер кутии": "univ_racna_pila",
    "Циркулари, убодни и сабјести пили": "univ_cirkular",
    "Моторни пили (Моторки) и ланци": "univ_motorka",
    "Заварување и лемење": "univ_zavaruvanje",
    "Тримери и делови за тримери": "univ_trimer",
    "Косилки и градинарски машини": "univ_kosilka",
    "Градинарски рачен алат": "univ_gradina_pribor",
    "Наводнување и двор": "univ_prskalka",
    "Мрежи и фолии": "univ_mreza_senka",
    "Градежни материјали и суви смеши": "univ_cement",
    "Изолација, гипс-картон и кров": "univ_stiropor",
    "Метали и профили": "univ_profil_metal",
    "Дрвена граѓа и плочи": "univ_drvena_graga",
    "Подови, плочки и лајсни": "univ_laminat",
    "ХТЗ и заштитна опрема": "univ_rakavici",
    "Скали и мердевини": "univ_skala",
    "Кутии, организација и домаќинство": "univ_domakinstvo",
    "Останато": "univ_set_alat",
}

PODPOD_FALLBACK_OVERRIDE = {
    "Модуларни рамки": "univ_ramka",
    "Прекидачи, тастери, димери и индикатори": "univ_prekidac",
    "Штекери, шуко и приклучници": "univ_steker",
}


def normalize_host(url: str) -> str:
    try:
        host = urlparse(url).netloc.lower()
        return host[4:] if host.startswith("www.") else host
    except Exception:
        return ""


def is_trusted_hardware_host(url: str) -> bool:
    host = normalize_host(url)
    if not host:
        return False
    for d in TRUSTED_HARDWARE_DOMAINS:
        clean_d = d[4:] if d.startswith("www.") else d
        if host == clean_d or host.endswith("." + clean_d):
            return True
    if any(stem in host for stem in TRUSTED_DOMAIN_STEMS):
        # Make sure it isn't blocked
        if not is_hard_blocked_url(url)[0]:
            return True
    return False


def is_mixed_marketplace(url: str) -> bool:
    host = normalize_host(url)
    for d in MIXED_MARKETPLACE_DOMAINS:
        clean_d = d[4:] if d.startswith("www.") else d
        if host == clean_d or host.endswith("." + clean_d):
            return True
    return False


def is_hard_blocked_url(url: str) -> tuple[bool, str]:
    if not url or not url.startswith("http"):
        return False, ""
    host = normalize_host(url)
    for d in HARD_BLOCKED_DOMAINS:
        clean_d = d[4:] if d.startswith("www.") else d
        if host == clean_d or host.endswith("." + clean_d):
            return True, f"blocked_domain:{clean_d}"
    low = url.lower()
    for kw in NON_HARDWARE_URL_KEYWORDS:
        if kw in low:
            return True, f"blocked_url_kw:{kw}"
    return False, ""


def visual_pixel_check(img_path: str, podkategorija: str, is_trusted: bool) -> tuple[bool, str]:
    """Returns (is_ok, fail_reason). Fast Pillow + NumPy geometry/corruption/portrait-fashion audit."""
    try:
        with Image.open(img_path) as im:
            im.load()
            w, h = im.size
            if min(w, h) < 160:
                return False, f"visual_too_small:{w}x{h}"
            ratio = h / float(w)
            if ratio > 2.4 or ratio < 0.35:
                return False, f"visual_extreme_ratio:{w}x{h}"

            rgb = im.convert("RGB")
            rgb.thumbnail((160, 160), Image.Resampling.BILINEAR)
            arr = np.asarray(rgb, dtype=np.float32)
            std = float(arr.std())
            if std < 6.0:
                return False, f"visual_blank_or_solid:std={std:.1f}"

            # Portrait fashion/model detector (tall aspect + skin-tone concentration in center)
            if podkategorija not in SKIN_EXEMPT_PODS:
                hh, ww, _ = arr.shape
                center = arr[int(hh * 0.12) : int(hh * 0.88), int(ww * 0.18) : int(ww * 0.82)]
                r, g, b = center[:, :, 0], center[:, :, 1], center[:, :, 2]
                cb = 128.0 - 0.168736 * r - 0.331264 * g + 0.5 * b
                cr = 128.0 + 0.5 * r - 0.418688 * g - 0.081312 * b
                skin_ratio = float(((cb >= 77) & (cb <= 127) & (cr >= 133) & (cr <= 173)).mean())

                if ratio >= 1.28 and skin_ratio >= 0.14 and not is_trusted:
                    return False, f"visual_portrait_skin:ratio={ratio:.2f},skin={skin_ratio:.2f}"
                if ratio >= 1.45 and not is_trusted:
                    return False, f"visual_tall_portrait_untrusted:{w}x{h}"
        return True, ""
    except Exception as e:
        return False, f"visual_corrupt:{str(e)[:60]}"


def resolve_universal_slug(row: pd.Series) -> str:
    podpod = row.get("pod_podkategorija", "").strip()
    if podpod in PODPOD_FALLBACK_OVERRIDE:
        cand = PODPOD_FALLBACK_OVERRIDE[podpod]
        if os.path.exists(os.path.join(UNIV_DIR, f"{cand}.webp")):
            return cand
    slug = row.get("universal_slug", "").strip()
    if slug and os.path.exists(os.path.join(UNIV_DIR, f"{slug}.webp")):
        return slug
    pod = row.get("podkategorija", "").strip()
    fb = POD_FALLBACK_SLUG.get(pod, "")
    if fb and os.path.exists(os.path.join(UNIV_DIR, f"{fb}.webp")):
        return fb
    return ""


def sql_escape(val: str) -> str:
    return val.replace("'", "''")


def main():
    parser = argparse.ArgumentParser(description="Verify and sanitize Viva Prom product images.")
    parser.add_argument("--apply", action="store_true", help="Apply replacements to product_images/ and write SQL batches")
    parser.add_argument("--sql-only", action="store_true", help="Write 4-tier image_status SQL using existing sanitized files & verify_images_report.csv without modifying files")
    args = parser.parse_args()

    df = pd.read_csv(CSV_PATH, dtype=str).fillna("")
    print(f"Loaded {len(df)} catalog rows ({df['parent_sku'].nunique()} parent articles) from {CSV_PATH}")

    # Load prior remediation actions when running --sql-only so previously visual-replaced items remain 'universal'/'missing'
    prior_remediated: dict[str, str] = {}
    if args.sql_only and os.path.exists(REPORT_PATH):
        with open(REPORT_PATH, "r", encoding="utf-8-sig", newline="") as f:
            for r in csv.DictReader(f):
                kod = r.get("slika_kod", "").strip()
                act = r.get("action", "").strip()
                if kod and act:
                    prior_remediated[kod] = act
        print(f"Loaded {len(prior_remediated)} prior remediation records from {REPORT_PATH}")

    # Load crawl provenance from v1 and v3 logs
    provenance: dict[str, dict] = {}
    if os.path.exists(LOG_V1):
        with open(LOG_V1, "r", encoding="utf-8-sig", newline="") as f:
            for r in csv.DictReader(f):
                if r.get("status") == "downloaded":
                    kod = r.get("slika_kod", "").strip()
                    try:
                        sc = int(r.get("score", "0") or 0)
                    except ValueError:
                        sc = 0
                    provenance[kod] = {
                        "mode": "exact_v1",
                        "score": sc,
                        "query": r.get("query", ""),
                        "source_url": r.get("source_url", ""),
                    }
    if os.path.exists(LOG_V3):
        with open(LOG_V3, "r", encoding="utf-8-sig", newline="") as f:
            for r in csv.DictReader(f):
                kod = r.get("slika_kod", "").strip()
                mode = r.get("mode", "").strip()
                st = r.get("status", "").strip()
                if st in ("downloaded", "copied"):
                    provenance[kod] = {
                        "mode": mode,
                        "score": 6 if mode == "exact" else 0,
                        "query": r.get("query", ""),
                        "source_url": r.get("source_url", ""),
                    }

    # Audit per unique primary parent_sku first (and any individual slika_kod with an image on disk)
    # Build lookup of parent_sku -> first row (which owns default/primary image)
    parents = df.drop_duplicates(subset=["parent_sku"], keep="first").copy()

    stats = Counter()
    reason_counts = Counter()
    report_rows = []
    # Track image_status per slika_kod for D1 update
    slika_status: dict[str, str] = {}
    replaced_files: list[str] = []

    for _, row in parents.iterrows():
        kod = row["slika_kod"].strip()
        sifra = row["sifra"].strip()
        naziv = row["naziv_mk"].strip()
        kat = row["kategorija"].strip()
        pod = row["podkategorija"].strip()
        podpod = row["pod_podkategorija"].strip()
        is_univ = row.get("is_universal", "") == "1"
        img_path = os.path.join(OUT_DIR, f"{kod}.webp")
        has_file = os.path.exists(img_path) and os.path.getsize(img_path) > 500

        # Own concrete production MUST NEVER carry random web-crawled images
        if kat == "Наши производи":
            if has_file and kod in provenance and str(provenance[kod].get("source_url", "")).startswith("http"):
                if args.apply:
                    os.remove(img_path)
                stats["removed_own_crawled"] += 1
                slika_status[kod] = "missing"
            else:
                slika_status[kod] = "verified" if has_file else "missing"
                stats["own_production_" + slika_status[kod]] += 1
            continue

        # If running --sql-only and this item was already remediated to universal/removed, honor that status
        if args.sql_only and kod in prior_remediated:
            prior_act = prior_remediated[kod]
            if prior_act == "removed_bad" or not has_file:
                slika_status[kod] = "missing"
                stats["prior_remediated_missing"] += 1
            else:
                slika_status[kod] = "universal"
                stats["prior_remediated_universal"] += 1
            continue

        prov = provenance.get(kod, {})
        mode = prov.get("mode", "unknown")
        score = int(prov.get("score", 0) or 0)
        src_url = prov.get("source_url", "")
        univ_slug = resolve_universal_slug(row)
        univ_src = os.path.join(UNIV_DIR, f"{univ_slug}.webp") if univ_slug else ""

        # Case 1: Image already came from universal_images/
        if mode in ("universal", "universal_fallback"):
            if args.sql_only:
                slika_status[kod] = "universal" if has_file else "missing"
                stats["kept_universal"] += 1
                continue
            old_slug = os.path.basename(src_url).replace(".webp", "") if src_url else ""
            needs_refresh = (old_slug in REFRESHED_UNIVERSAL_SLUGS) or (not has_file) or (
                podpod in PODPOD_FALLBACK_OVERRIDE and old_slug != PODPOD_FALLBACK_OVERRIDE[podpod]
            )
            if needs_refresh and univ_src and os.path.exists(univ_src):
                if args.apply:
                    shutil.copy2(univ_src, img_path)
                replaced_files.append(f"{kod}.webp")
                stats["refreshed_universal"] += 1
                reason_counts["refreshed_fixed_universal_pool"] += 1
                slika_status[kod] = "universal"
                report_rows.append({
                    "slika_kod": kod, "sifra": sifra, "naziv_mk": naziv,
                    "podkategorija": pod, "pod_podkategorija": podpod,
                    "action": "refreshed_universal", "reason": f"refreshed:{old_slug}->{univ_slug}",
                    "old_source_url": src_url, "new_source": univ_src,
                })
            else:
                stats["kept_universal"] += 1
                slika_status[kod] = "universal" if has_file else "missing"
            continue

        # Case 2: Missing file on disk -> assign verified universal fallback if available
        if not has_file:
            if univ_src and os.path.exists(univ_src):
                if args.apply:
                    shutil.copy2(univ_src, img_path)
                replaced_files.append(f"{kod}.webp")
                stats["filled_missing_with_universal"] += 1
                slika_status[kod] = "universal"
                report_rows.append({
                    "slika_kod": kod, "sifra": sifra, "naziv_mk": naziv,
                    "podkategorija": pod, "pod_podkategorija": podpod,
                    "action": "filled_universal", "reason": "missing_file",
                    "old_source_url": "", "new_source": univ_src,
                })
            else:
                stats["missing_no_fallback"] += 1
                slika_status[kod] = "missing"
            continue

        # Case 3: Exact web-crawled image -> run strict verification gates!
        fail_reason = ""
        is_trusted = is_trusted_hardware_host(src_url)
        is_mixed = is_mixed_marketplace(src_url)

        # Gate 1: Hard blocklist (fashion, carpets, rugs, news, PDFs, stock, furniture, toys, etc.)
        blocked, block_why = is_hard_blocked_url(src_url)
        if blocked:
            fail_reason = block_why

        # Gate 2: Electrical Modular Frames & Switches strict rule (prevent РАМКА БОРДО / РОЈАЛ / СТАТУС / ЕМПОРИУМ mismatches)
        if not fail_reason and podpod == "Модуларни рамки":
            if not is_trusted:
                fail_reason = f"strict_modular_frame_untrusted_host:{normalize_host(src_url)}"
        elif not fail_reason and pod in STRICT_ELECTRICAL_PODS:
            if score < 8 and not is_trusted:
                fail_reason = f"strict_electrical_low_score_untrusted:score={score},host={normalize_host(src_url)}"

        # Gate 3: Universal hardware types (screws, pipes, fittings, valves, cables, discs, drills, etc.)
        # If low-score unbranded crawl from non-trusted host or mixed classifieds -> prefer spotless universal studio photo
        if not fail_reason and is_univ:
            if score < 8 and (not is_trusted or is_mixed):
                fail_reason = f"universal_type_untrusted_crawl:score={score},host={normalize_host(src_url)}"

        # Gate 4: Any other category with bare score <= 4 (no brand, no factory code) from non-hardware host
        if not fail_reason and score <= 4 and not is_trusted:
            fail_reason = f"unbranded_score4_non_hardware_host:{normalize_host(src_url)}"

        # Gate 5: Visual Pillow + NumPy check (corrupt, blank, portrait-fashion skin tone)
        if not fail_reason and not args.sql_only:
            vis_ok, vis_why = visual_pixel_check(img_path, pod, is_trusted)
            if not vis_ok:
                fail_reason = vis_why

        if fail_reason:
            reason_bucket = fail_reason.split(":")[0]
            reason_counts[reason_bucket] += 1
            if univ_src and os.path.exists(univ_src):
                if args.apply:
                    shutil.copy2(univ_src, img_path)
                replaced_files.append(f"{kod}.webp")
                stats["replaced_bad_with_universal"] += 1
                slika_status[kod] = "universal"
                report_rows.append({
                    "slika_kod": kod, "sifra": sifra, "naziv_mk": naziv,
                    "podkategorija": pod, "pod_podkategorija": podpod,
                    "action": "replaced_with_universal", "reason": fail_reason,
                    "old_source_url": src_url, "new_source": univ_src,
                })
            else:
                if args.apply and os.path.exists(img_path):
                    os.remove(img_path)
                stats["removed_bad_no_fallback"] += 1
                slika_status[kod] = "missing"
                report_rows.append({
                    "slika_kod": kod, "sifra": sifra, "naziv_mk": naziv,
                    "podkategorija": pod, "pod_podkategorija": podpod,
                    "action": "removed_bad", "reason": fail_reason,
                    "old_source_url": src_url, "new_source": "",
                })
        else:
            # Strict 100%-confident bar: exact factory model code / high-confidence match (score >= 10)
            # from non-marketplace host. Everything else is flagged 'uncertain' for staff review.
            if score >= 10 and not is_mixed:
                stats["kept_verified_exact"] += 1
                slika_status[kod] = "verified"
            else:
                stats["kept_uncertain_exact"] += 1
                slika_status[kod] = "uncertain"

    print("\n=== VERIFICATION SUMMARY ===")
    for k, v in sorted(stats.items()):
        print(f"  {k:34s}: {v}")
    print("\n=== FAILURE REASONS CAUGHT ===")
    for k, v in reason_counts.most_common():
        print(f"  {k:40s}: {v}")

    # Write detailed CSV report (preserve existing report during --sql-only)
    if not args.sql_only:
        with open(REPORT_PATH, "w", encoding="utf-8-sig", newline="") as f:
            fields = [
                "slika_kod", "sifra", "naziv_mk", "podkategorija", "pod_podkategorija",
                "action", "reason", "old_source_url", "new_source",
            ]
            w = csv.DictWriter(f, fieldnames=fields)
            w.writeheader()
            w.writerows(report_rows)
        print(f"\nWrote detailed report ({len(report_rows)} remediations) to {REPORT_PATH}")

    # Verify specific known problem items (РАМКА БОРДО / РОЈАЛ / ЕМПОРИУМ / СТАТУС)
    print("\n=== SPOT CHECK: РАМКА (БОРДО / РОЈАЛ / ЕМПОРИУМ / СТАТУС) ===")
    spot = df[df["naziv_mk"].str.contains(r"РАМКА.*(?:БОРДО|РОЈАЛ|ЕМПОРИУМ|СТАТУС)", case=False, na=False)]
    spot_map = {r["slika_kod"]: r for r in report_rows}
    for _, sr in spot.drop_duplicates(subset=["parent_sku"]).iterrows():
        sk = sr["slika_kod"].strip()
        rep = spot_map.get(sk)
        st = slika_status.get(sk, "?")
        if rep:
            print(f"  [FIXED -> {st:9s}] {sk:12s} | {sr['naziv_mk']:30s} | {rep['reason']} -> {os.path.basename(rep['new_source'])}")
        else:
            print(f"  [KEPT  -> {st:9s}] {sk:12s} | {sr['naziv_mk']:30s} | {provenance.get(sk, {}).get('source_url', '')[:70]}")

    if args.apply or args.sql_only:
        # Propagate parent image_status to all sibling variants sharing parent_sku for D1 SQL update
        os.makedirs(SQL_OUT_DIR, exist_ok=True)
        parent_status: dict[str, str] = {}
        for _, row in parents.iterrows():
            parent_status[row["parent_sku"].strip()] = slika_status.get(row["slika_kod"].strip(), "missing")

        by_status: dict[str, list[str]] = {
            "verified": [],
            "uncertain": [],
            "universal": [],
            "missing": [],
        }
        for psku, st in parent_status.items():
            by_status.setdefault(st, []).append(psku)

        sql_path = os.path.join(SQL_OUT_DIR, "update_image_status.sql")
        lines = ["UPDATE products SET image_status = 'verified';"]
        for st in ("uncertain", "universal", "missing"):
            skus = by_status.get(st, [])
            for i in range(0, len(skus), 200):
                chunk = ", ".join(f"'{sql_escape(s)}'" for s in skus[i : i + 200])
                lines.append(f"UPDATE products SET image_status = '{st}' WHERE parent_sku IN ({chunk});")
        # Any product (or sibling variant sharing its parent_sku) with an admin-uploaded photo is 100% verified
        lines.append(
            "UPDATE products SET image_status = 'verified' WHERE slika_kod IN (SELECT slika_kod FROM product_images) OR parent_sku IN (SELECT parent_sku FROM products WHERE slika_kod IN (SELECT slika_kod FROM product_images));"
        )
        with open(sql_path, "w", encoding="utf-8") as sf:
            sf.write("\n".join(lines) + "\n")
        print(f"Wrote D1 image_status update SQL to {sql_path} ({len(lines)} statements)")
        print(f"  verified parents : {len(by_status['verified'])}")
        print(f"  uncertain parents: {len(by_status['uncertain'])}")
        print(f"  universal parents: {len(by_status['universal'])}")
        print(f"  missing parents  : {len(by_status['missing'])}")
        print(f"Total product_images/*.webp files updated/replaced: {len(replaced_files)}")


if __name__ == "__main__":
    main()
