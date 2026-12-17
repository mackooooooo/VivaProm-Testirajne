#!/usr/bin/env python3
"""
Builds compact static catalog & category shards in public/data/ from the local D1 database.

Why:
  Cloudflare D1 Free Tier allows 5,000,000 row reads/day. Scanning 14,997 rows on every
  storefront browse/search/category request exhausts 5M reads in ~166 requests.
  Serving the immutable base catalog from Cloudflare Pages Static Assets (unlimited free
  bandwidth & 0 D1 row reads) and overlaying live admin edits from the tiny D1
  `product_overrides` + `product_images` tables reduces D1 reads by >99.9% while keeping
  the entire storefront online 24/7 even if D1 free-tier read quota is reached.
"""

import glob
import gzip
import hashlib
import json
import os
import sqlite3
import sys

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

OUT_DIR = os.path.join("public", "data")

MAIN_CATEGORY_ORDER = [
    "Наши производи",
    "Алати и машини",
    "Градина и двор",
    "Водовод, канализација и црева",
    "Шрафовска стока и оков",
    "Електроматеријали и осветлување",
    "Бои, лепаци и молерски прибор",
    "Градежни материјали, метали и подови",
    "Бања, санитарија и греење",
    "ХТЗ опрема и скали",
    "Домаќинство и организација",
]


def find_local_d1_sqlite() -> str:
    candidates = glob.glob(
        os.path.join(".wrangler", "state", "v3", "d1", "miniflare-D1DatabaseObject", "*.sqlite")
    )
    if not candidates:
        raise FileNotFoundError("Local D1 SQLite database not found under .wrangler/state/v3/d1/")
    return max(candidates, key=os.path.getsize)


def price_shard_key(sifra: str) -> str:
    # Deterministic 16-way shard (0..9, a..f) via simple FNV-1a / sha1 prefix
    # Using simple char-code sum mod 16 so JS in Workers computes the exact same bucket in 3 lines!
    h = 0
    for ch in sifra:
        h = (h * 31 + ord(ch)) & 0xFFFFFFFF
    return format(h % 16, "x")


def main():
    db_path = find_local_d1_sqlite()
    print(f"Reading catalog from {db_path}")
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row

    rows = conn.execute(
        """
        SELECT id, parent_sku, parent_naziv, ima_varijanti, broj_varijanti,
               varijanta_tip, varijanta_vrednost, sifra, slika_kod, image_filename,
               naziv_mk, prodcenad, kategorija, podkategorija, pod_podkategorija,
               aktiven, opis_mk, image_status, data_flag
        FROM products
        WHERE aktiven = 1
        ORDER BY id ASC
        """
    ).fetchall()

    all_rows = conn.execute(
        """
        SELECT id, parent_sku, parent_naziv, ima_varijanti, broj_varijanti,
               varijanta_tip, varijanta_vrednost, sifra, slika_kod, image_filename,
               naziv_mk, prodcenad, kategorija, podkategorija, pod_podkategorija,
               aktiven, opis_mk, image_status, data_flag
        FROM products
        ORDER BY id ASC
        """
    ).fetchall()
    conn.close()

    os.makedirs(OUT_DIR, exist_ok=True)

    # 1. Build categories.json (exact shape of GET /api/categories)
    # Track unique parent_sku counts per (kat, pod, podpod)
    tree: dict[str, dict[str, dict[str, dict[str, set[str] | int]]]] = {}
    all_parent_skus: set[str] = set()
    for r in rows:
        k = r["kategorija"]
        p = r["podkategorija"]
        pp = r["pod_podkategorija"]
        ps = r["parent_sku"]
        all_parent_skus.add(ps)
        p_map = tree.setdefault(k, {})
        pp_map = p_map.setdefault(p, {})
        leaf = pp_map.setdefault(pp, {"parents": set(), "skus": 0})
        leaf["parents"].add(ps)
        leaf["skus"] += 1

    categories_out = []
    ordered_mains = [k for k in MAIN_CATEGORY_ORDER if k in tree] + [
        k for k in sorted(tree.keys()) if k not in MAIN_CATEGORY_ORDER
    ]
    for main_name in ordered_mains:
        p_map = tree[main_name]
        sub_nodes = []
        main_parents: set[str] = set()
        main_skus = 0
        for sub_name, pp_map in p_map.items():
            subsub_nodes = []
            sub_parents: set[str] = set()
            sub_skus = 0
            for pp_name, leaf in pp_map.items():
                art_cnt = len(leaf["parents"])
                sku_cnt = int(leaf["skus"])
                sub_parents.update(leaf["parents"])
                sub_skus += sku_cnt
                subsub_nodes.append(
                    {
                        "name": pp_name,
                        "article_count": art_cnt,
                        "sku_count": sku_cnt,
                        "count": art_cnt,
                    }
                )
            subsub_nodes.sort(key=lambda x: (-x["article_count"], x["name"]))
            main_parents.update(sub_parents)
            main_skus += sub_skus
            sub_nodes.append(
                {
                    "name": sub_name,
                    "article_count": len(sub_parents),
                    "sku_count": sub_skus,
                    "count": len(sub_parents),
                    "children": subsub_nodes,
                }
            )
        sub_nodes.sort(key=lambda x: (-x["article_count"], x["name"]))
        categories_out.append(
            {
                "name": main_name,
                "article_count": len(main_parents),
                "sku_count": main_skus,
                "count": len(main_parents),
                "children": sub_nodes,
            }
        )

    categories_payload = {
        "total_parent_articles": len(all_parent_skus),
        "total_skus": len(rows),
        "total_products": len(all_parent_skus),
        "categories": categories_out,
    }
    cat_json_path = os.path.join(OUT_DIR, "categories.json")
    with open(cat_json_path, "w", encoding="utf-8") as f:
        json.dump(categories_payload, f, ensure_ascii=False, separators=(",", ":"))

    # 2. Build compact grouped catalog.json (all active grouped articles + all variants)
    pods = sorted({r["podkategorija"] for r in rows})
    podpods = sorted({r["pod_podkategorija"] for r in rows})
    pod_idx = {v: i for i, v in enumerate(pods)}
    pp_idx = {v: i for i, v in enumerate(podpods)}

    groups: dict[str, list] = {}
    price_shards: dict[str, dict[str, list]] = {format(i, "x"): {} for i in range(16)}

    for r in rows:
        ps = r["parent_sku"]
        k_idx = (
            MAIN_CATEGORY_ORDER.index(r["kategorija"])
            if r["kategorija"] in MAIN_CATEGORY_ORDER
            else len(MAIN_CATEGORY_ORDER) - 1
        )
        g = groups.get(ps)
        if g is None:
            # Tuple: [parent_sku, parent_naziv, varijanta_tip, k_idx, pod_idx, pp_idx, variants[]]
            g = [
                ps,
                r["parent_naziv"],
                r["varijanta_tip"] or "",
                k_idx,
                pod_idx[r["podkategorija"]],
                pp_idx[r["pod_podkategorija"]],
                [],
            ]
            groups[ps] = g

        nm = "" if r["naziv_mk"] == g[1] else r["naziv_mk"]
        sk = "" if r["slika_kod"] == r["sifra"] else r["slika_kod"]
        # Variant tuple: [id, sifra, slika_kod_or_empty, varijanta_vrednost, naziv_mk_or_empty, prodcenad]
        g[6].append(
            [
                int(r["id"]),
                r["sifra"],
                sk,
                r["varijanta_vrednost"] or "",
                nm,
                float(r["prodcenad"] or 0),
            ]
        )

        # Store compact authoritative price record in 16-way shard for zero-D1 order verification fallback
        shard_k = price_shard_key(r["sifra"])
        price_shards[shard_k][r["sifra"]] = [
            float(r["prodcenad"] or 0),
            r["naziv_mk"],
            r["varijanta_vrednost"] or "",
        ]

    # Sort items by MAIN_CATEGORY_ORDER then primary id ASC (matches SQL default order)
    items_list = sorted(groups.values(), key=lambda g: (g[3], g[6][0][0]))

    catalog_payload = {
        "v": 1,
        "k": MAIN_CATEGORY_ORDER,
        "p": pods,
        "pp": podpods,
        "items": items_list,
    }
    catalog_path = os.path.join(OUT_DIR, "catalog.json")
    catalog_bytes = json.dumps(catalog_payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    with open(catalog_path, "wb") as f:
        f.write(catalog_bytes)

    # 3. Write 16-way tiny price shards (prices-0.json .. prices-f.json, ~45 KB each)
    price_total = 0
    for sk, pmap in price_shards.items():
        p = os.path.join(OUT_DIR, f"prices-{sk}.json")
        b = json.dumps(pmap, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        with open(p, "wb") as f:
            f.write(b)
        price_total += len(b)

    # 4. Also write tiny pre-rendered first-page snapshot for /api/products fallback
    default_store = [g for g in items_list if g[3] != 0][:24]
    default_own = [g for g in items_list if g[3] == 0][:24]
    fallback_pages = {
        "k": MAIN_CATEGORY_ORDER,
        "p": pods,
        "pp": podpods,
        "totalAll": len(items_list),
        "totalStore": sum(1 for g in items_list if g[3] != 0),
        "totalOwn": sum(1 for g in items_list if g[3] == 0),
        "all": items_list[:24],
        "store": default_store,
        "own": default_own,
    }
    with open(os.path.join(OUT_DIR, "fallback-pages.json"), "w", encoding="utf-8") as f:
        json.dump(fallback_pages, f, ensure_ascii=False, separators=(",", ":"))

    # 5. Build compact admin-catalog.json (ALL 14,997 SKUs incl. inactive, flags, image_status, opis_mk)
    #    Eliminates 15k-30k D1 full-table scans on every /admin browse, search, filter, and stats refresh.
    admin_pods = sorted({r["podkategorija"] for r in all_rows})
    admin_podpods = sorted({r["pod_podkategorija"] for r in all_rows})
    admin_pod_idx = {v: i for i, v in enumerate(admin_pods)}
    admin_pp_idx = {v: i for i, v in enumerate(admin_podpods)}

    img_statuses = ["verified", "uncertain", "universal", "missing"]
    img_status_idx = {v: i for i, v in enumerate(img_statuses)}

    flag_values = [""] + sorted({(r["data_flag"] or "").strip() for r in all_rows if (r["data_flag"] or "").strip()})
    flag_idx = {v: i for i, v in enumerate(flag_values)}

    admin_rows_out = []
    for r in all_rows:
        k_idx = (
            MAIN_CATEGORY_ORDER.index(r["kategorija"])
            if r["kategorija"] in MAIN_CATEGORY_ORDER
            else len(MAIN_CATEGORY_ORDER) - 1
        )
        ps = r["parent_sku"]
        pn = "" if r["parent_naziv"] == r["naziv_mk"] else r["parent_naziv"]
        sk = "" if r["slika_kod"] == r["sifra"] else r["slika_kod"]
        st = img_status_idx.get((r["image_status"] or "uncertain").strip(), 1)
        fl = flag_idx.get((r["data_flag"] or "").strip(), 0)
        # Tuple: [id, parent_sku, parent_naziv_or_empty, sifra, slika_kod_or_empty, naziv_mk,
        #         prodcenad, kIdx, pIdx, ppIdx, aktiven, flagIdx, statusIdx,
        #         varijanta_tip, varijanta_vrednost, opis_mk]
        admin_rows_out.append([
            int(r["id"]),
            ps,
            pn,
            r["sifra"],
            sk,
            r["naziv_mk"],
            float(r["prodcenad"] or 0),
            k_idx,
            admin_pod_idx[r["podkategorija"]],
            admin_pp_idx[r["pod_podkategorija"]],
            1 if int(r["aktiven"] or 0) == 1 else 0,
            fl,
            st,
            r["varijanta_tip"] or "",
            r["varijanta_vrednost"] or "",
            r["opis_mk"] or "",
        ])

    admin_payload = {
        "v": 1,
        "k": MAIN_CATEGORY_ORDER,
        "p": admin_pods,
        "pp": admin_podpods,
        "st": img_statuses,
        "fl": flag_values,
        "rows": admin_rows_out,
    }
    admin_cat_path = os.path.join(OUT_DIR, "admin-catalog.json")
    admin_bytes = json.dumps(admin_payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    with open(admin_cat_path, "wb") as f:
        f.write(admin_bytes)

    gz_cat = len(gzip.compress(catalog_bytes, compresslevel=9))
    gz_admin = len(gzip.compress(admin_bytes, compresslevel=9))
    print(f"Built {OUT_DIR}:")
    print(f"  categories.json     : {os.path.getsize(cat_json_path)/1024:.1f} KB")
    print(f"  catalog.json        : {len(catalog_bytes)/1024:.1f} KB (gzipped {gz_cat/1024:.1f} KB, {len(items_list)} articles)")
    print(f"  admin-catalog.json  : {len(admin_bytes)/1024:.1f} KB (gzipped {gz_admin/1024:.1f} KB, {len(admin_rows_out)} total SKUs)")
    print(f"  prices-0..f.json    : {price_total/1024:.1f} KB total across 16 shards (~{price_total/16/1024:.1f} KB each)")
    print(f"  fallback-pages.json : {os.path.getsize(os.path.join(OUT_DIR, 'fallback-pages.json'))/1024:.1f} KB")


if __name__ == "__main__":
    main()
