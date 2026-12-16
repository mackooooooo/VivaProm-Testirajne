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

export function extractSearchTokens(query: string): Array<{ raw: string; latin: string }> {
  const tokens = String(query || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 5);
  return tokens.map((tok) => ({
    raw: tok.toLowerCase(),
    latin: toSimpleLatin(tok),
  }));
}
