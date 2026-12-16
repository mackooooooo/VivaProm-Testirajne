const CYR_TO_LAT_SIMPLE: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  ѓ: 'gj',
  е: 'e',
  ж: 'z',
  з: 'z',
  ѕ: 'dz',
  и: 'i',
  ј: 'j',
  к: 'k',
  л: 'l',
  љ: 'lj',
  м: 'm',
  н: 'n',
  њ: 'nj',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  ќ: 'kj',
  у: 'u',
  ф: 'f',
  х: 'h',
  ц: 'c',
  ч: 'c',
  џ: 'dz',
  ш: 's',
  // Serbian/Croatian/Bulgarian extras
  ђ: 'dj',
  ћ: 'c',
  й: 'j',
  щ: 'st',
  ъ: 'a',
  ь: '',
  ю: 'ju',
  я: 'ja',
  č: 'c',
  ć: 'c',
  š: 's',
  ž: 'z',
  đ: 'dj',
};

const CYR_TO_LAT_DIGRAPH: Record<string, string> = {
  ...CYR_TO_LAT_SIMPLE,
  ж: 'zh',
  ч: 'ch',
  ш: 'sh',
  č: 'ch',
  š: 'sh',
  ž: 'zh',
};

export function toSimpleLatin(input: string): string {
  const lower = String(input || '').toLowerCase();
  let out = '';
  for (const ch of lower) {
    out += CYR_TO_LAT_SIMPLE[ch] ?? ch;
  }
  return out
    .replace(/sh/g, 's')
    .replace(/ch/g, 'c')
    .replace(/zh/g, 'z')
    .replace(/\s+/g, ' ')
    .trim();
}

export function toDigraphLatin(input: string): string {
  const lower = String(input || '').toLowerCase();
  let out = '';
  for (const ch of lower) {
    out += CYR_TO_LAT_DIGRAPH[ch] ?? ch;
  }
  return out.replace(/\s+/g, ' ').trim();
}

/**
 * Builds a normalized bidirectional (Cyrillic + ASCII-Latin + digraph-Latin) search string.
 */
export function buildSearchText(parts: Array<string | null | undefined>): string {
  const raw = parts
    .map((p) => String(p || '').trim())
    .filter(Boolean)
    .join(' ');
  if (!raw) return '';
  const lower = raw.toLowerCase().replace(/\s+/g, ' ').trim();
  const simpleLat = toSimpleLatin(lower);
  const digraphLat = toDigraphLatin(lower);
  const unique = new Set([lower, simpleLat, digraphLat]);
  return Array.from(unique).join(' | ');
}

export interface SearchToken {
  raw: string;
  latin: string;
  stem: string;
}

/**
 * Light Macedonian Latin stemmer so singular/plural queries match each other
 * (e.g. "ramka"/"ramki" -> "ramk", "cevka"/"cevki" -> "cevk", "srafovi" -> "sraf", "burgija"/"burgii" -> "burgi").
 * Never stems SKUs/numbers or short words (< 5 chars).
 */
export function normalizeLatinStem(latin: string): string {
  if (!latin || latin.length < 5 || /\d/.test(latin)) {
    return latin;
  }
  if (latin.length >= 7 && (latin.endsWith('ovi') || latin.endsWith('evi'))) {
    return latin.slice(0, -3);
  }
  if (latin.length >= 6 && (latin.endsWith('ija') || latin.endsWith('iia'))) {
    return latin.slice(0, -2);
  }
  if (latin.length >= 6 && latin.endsWith('ii')) {
    return latin.slice(0, -1);
  }
  if (
    latin.length >= 5 &&
    (latin.endsWith('a') ||
      latin.endsWith('i') ||
      latin.endsWith('o') ||
      latin.endsWith('e'))
  ) {
    return latin.slice(0, -1);
  }
  return latin;
}

export function extractSearchTokens(query: string): SearchToken[] {
  const tokens = String(query || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 6);
  return tokens.map((tok) => {
    const raw = tok.toLowerCase();
    const latin = toSimpleLatin(tok);
    const stem = normalizeLatinStem(latin);
    return { raw, latin, stem };
  });
}
