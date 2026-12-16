#!/usr/bin/env python3
"""
Generates deterministic SQL migration for Viva Prom's 10 Main Hardware Categories
+ strictly isolated 'Наши производи' (all 53 exact v3 subcategories preserved 100%).
Also enriches `search_text` with the new category name (Cyrillic + Latin).
"""

import os
import sys

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

CYR_TO_LAT = {
    "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "ѓ": "gj", "е": "e",
    "ж": "z", "з": "z", "ѕ": "dz", "и": "i", "ј": "j", "к": "k", "л": "l",
    "љ": "lj", "м": "m", "н": "n", "њ": "nj", "о": "o", "п": "p", "р": "r",
    "с": "s", "т": "t", "ќ": "kj", "у": "u", "ф": "f", "х": "h", "ц": "c",
    "ч": "c", "џ": "dz", "ш": "s",
}

CYR_TO_DIGRAPH = {**CYR_TO_LAT, "ж": "zh", "ч": "ch", "ш": "sh"}


def to_lat(s: str, table: dict[str, str]) -> str:
    return "".join(table.get(ch, ch) for ch in s.lower())


CATEGORY_MAP: dict[str, list[str]] = {
    "Наши производи": [
        "Бетонски столбови",
        "Бетонски блокови",
        "Бекатон и ивичници",
        "Бетонски стопи",
        "Бетонска галантерија",
    ],
    "Алати и машини": [
        "Електрични и акумулаторски алати",
        "Длета, стеги и рачен алат",
        "Мерни и ѕидарски алати",
        "Дискови, брусни плочи и шмиргла",
        "Бургии, круни и битови",
        "Клучеви, гедори и насадки",
        "Клешти",
        "Шрафцигери и фазомери",
        "Пиштоли и апликатори",
        "Макази и ножици",
        "Чекани, секири и пајсери",
        "Рачни пили и гер кутии",
        "Заварување и лемење",
        "Циркулари, убодни и сабјести пили",
        "Моторни пили (Моторки) и ланци",
    ],
    "Градина и двор": [
        "Градинарски рачен алат",
        "Наводнување и двор",
        "Мрежи и фолии",
        "Тримери и делови за тримери",
        "Косилки и градинарски машини",
    ],
    "Водовод, канализација и црева": [
        "Фитинг и спојки",
        "Вентили",
        "Црева",
        "Цевки",
        "Пумпи и хидрофори",
    ],
    "Шрафовска стока и оков": [
        "Брави, рачки, држачи и оков",
        "Шрафови, завртки, типли и шајки",
        "Тркала, ланци, сајли и јажиња",
    ],
    "Електроматеријали и осветлување": [
        "Штекери, прекидачи и приклучоци",
        "Осигурачи, табли, дозни и електроприбор",
        "Кабли, продолжни кабли и канали",
        "Осветлување и сијалици",
    ],
    "Бои, лепаци и молерски прибор": [
        "Бои, лакови и спрејови",
        "Лепаци, силикони, пурпени и траки",
        "Четки, ваљаци и молерски прибор",
    ],
    "Градежни материјали, метали и подови": [
        "Изолација, гипс-картон и кров",
        "Подови, плочки и лајсни",
        "Градежни материјали и суви смеши",
        "Метали и профили",
        "Дрвена граѓа и плочи",
    ],
    "Бања, санитарија и греење": [
        "Батерии, славини и чешми",
        "Сифони, бојлери и филтри за вода",
        "Греење и вентилација",
        "Санитарија и бања",
    ],
    "ХТЗ опрема и скали": [
        "ХТЗ и заштитна опрема",
        "Скали и мердевини",
    ],
    "Домаќинство и организација": [
        "Кутии, организација и домаќинство",
        "Останато",
    ],
}


def sql_esc(s: str) -> str:
    return s.replace("'", "''")


def main():
    all_pods = [p for pods in CATEGORY_MAP.values() for p in pods]
    assert len(all_pods) == 53, f"Expected 53 subcategories, got {len(all_pods)}"
    assert len(set(all_pods)) == 53, "Duplicate subcategory detected!"

    os.makedirs("scripts/sql-batches", exist_ok=True)
    out_path = "scripts/sql-batches/migrate_10_categories.sql"
    lines: list[str] = []

    for main_cat, pods in CATEGORY_MAP.items():
        pod_list = ", ".join(f"'{sql_esc(p)}'" for p in pods)
        search_suffix = f" {main_cat.lower()} {to_lat(main_cat, CYR_TO_LAT)} {to_lat(main_cat, CYR_TO_DIGRAPH)}"
        lines.append(
            f"UPDATE products SET kategorija = '{sql_esc(main_cat)}', "
            f"search_text = CASE WHEN INSTR(search_text, '{sql_esc(main_cat.lower())}') = 0 "
            f"THEN search_text || '{sql_esc(search_suffix)}' ELSE search_text END "
            f"WHERE podkategorija IN ({pod_list});"
        )

    with open(out_path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    print(f"Wrote {len(lines)} SQL statements covering all 53 subcategories to {out_path}")


if __name__ == "__main__":
    main()
