/**
 * Lightweight deterministic fallback generator for `opis_mk` when an admin adds a new
 * product via POST /api/admin/products and leaves `opis_mk` blank.
 */
export function generateAutoDescription(params: {
  naziv_mk: string;
  kategorija: string;
  podkategorija: string;
  pod_podkategorija: string;
  varijanta_vrednost?: string;
}): string {
  const cleanName = params.naziv_mk
    .replace(/["„“]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  const dim = (params.varijanta_vrednost || '').trim();
  const dimSuffix =
    dim && !cleanName.toUpperCase().includes(dim.toUpperCase())
      ? ` Димензија: ${dim}.`
      : '';

  if (params.kategorija === 'Наши производи') {
    return `${cleanName} — бетонски производ од сопствено производство на ВИВА ПРОМ (${params.pod_podkategorija.toLowerCase()}), отпорен на надворешни услови.${dimSuffix}`;
  }

  const groupLabel = (params.pod_podkategorija || params.podkategorija || params.kategorija)
    .trim()
    .toLowerCase();

  return `${cleanName} — артикл од категоријата ${groupLabel}, наменет за домашна и професионална употреба.${dimSuffix}`;
}
