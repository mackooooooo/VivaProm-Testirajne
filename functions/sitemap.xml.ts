import {
  readCatalogJson,
  type CatalogMeta,
} from './api/_r2Catalog';
import { SECURITY_RESPONSE_HEADERS } from './api/_security';
import type { Env } from './api/_shared/types';

function xmlEscape(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const origin = (
    context.env.SITE_URL || new URL(context.request.url).origin
  ).replace(/\/+$/, '');

  const urls: Array<{ loc: string; priority: string }> = [
    { loc: `${origin}/`, priority: '1.0' },
    { loc: `${origin}/prodavnica`, priority: '0.9' },
    { loc: `${origin}/nashi-proizvodi`, priority: '0.9' },
  ];

  try {
    const metaRes = await readCatalogJson<CatalogMeta>(
      context.env,
      'catalog_meta.json'
    );
    const categories = metaRes?.data?.categories ?? [];
    for (const main of categories) {
      if (main.article_count <= 0) continue;
      if (main.name === 'Наши производи') {
        for (const sub of main.children) {
          if (sub.article_count <= 0) continue;
          urls.push({
            loc: `${origin}/nashi-proizvodi?podkategorija=${encodeURIComponent(sub.name)}`,
            priority: '0.8',
          });
        }
      } else {
        urls.push({
          loc: `${origin}/prodavnica?kategorija=${encodeURIComponent(main.name)}`,
          priority: '0.8',
        });
        for (const sub of main.children) {
          if (sub.article_count <= 0) continue;
          urls.push({
            loc: `${origin}/prodavnica?kategorija=${encodeURIComponent(main.name)}&podkategorija=${encodeURIComponent(sub.name)}`,
            priority: '0.7',
          });
        }
      }
    }
  } catch {
    // Emit base sitemap cleanly if catalog_meta is not yet seeded
  }

  const today = new Date().toISOString().slice(0, 10);
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map(
      (u) =>
        `  <url><loc>${xmlEscape(u.loc)}</loc><lastmod>${today}</lastmod><priority>${u.priority}</priority></url>`
    ),
    '</urlset>',
  ].join('\n');

  return new Response(xml, {
    status: 200,
    headers: {
      ...SECURITY_RESPONSE_HEADERS,
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=300, s-maxage=600',
    },
  });
};
