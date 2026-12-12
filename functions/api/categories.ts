import {
  errorResponse,
  jsonResponse,
  MAIN_CATEGORY_ORDER,
  type Env,
} from './_shared/types';

interface CategoryCountRow {
  kategorija: string;
  podkategorija: string;
  pod_podkategorija: string;
  count: number;
}

interface SubSubNode {
  name: string;
  count: number;
}

interface SubNode {
  name: string;
  count: number;
  children: SubSubNode[];
}

interface MainNode {
  name: string;
  count: number;
  children: SubNode[];
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  try {
    const query = `
      SELECT kategorija, podkategorija, pod_podkategorija, COUNT(*) AS count
      FROM products
      WHERE aktiven = 1
      GROUP BY kategorija, podkategorija, pod_podkategorija
    `;
    const result = await context.env.DB.prepare(query).all<CategoryCountRow>();
    const rows = result.results ?? [];

    const mainMap = new Map<
      string,
      { count: number; subs: Map<string, { count: number; subSubs: SubSubNode[] }> }
    >();

    let totalProducts = 0;

    for (const row of rows) {
      const cnt = Number(row.count) || 0;
      totalProducts += cnt;

      let mainEntry = mainMap.get(row.kategorija);
      if (!mainEntry) {
        mainEntry = { count: 0, subs: new Map() };
        mainMap.set(row.kategorija, mainEntry);
      }
      mainEntry.count += cnt;

      let subEntry = mainEntry.subs.get(row.podkategorija);
      if (!subEntry) {
        subEntry = { count: 0, subSubs: [] };
        mainEntry.subs.set(row.podkategorija, subEntry);
      }
      subEntry.count += cnt;
      subEntry.subSubs.push({ name: row.pod_podkategorija, count: cnt });
    }

    const orderIndex = (name: string): number => {
      const idx = (MAIN_CATEGORY_ORDER as readonly string[]).indexOf(name);
      return idx === -1 ? 999 : idx;
    };

    const categories: MainNode[] = Array.from(mainMap.entries())
      .sort((a, b) => {
        const diff = orderIndex(a[0]) - orderIndex(b[0]);
        if (diff !== 0) return diff;
        return b[1].count - a[1].count;
      })
      .map(([name, mainEntry]) => ({
        name,
        count: mainEntry.count,
        children: Array.from(mainEntry.subs.entries())
          .sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0], 'mk'))
          .map(([subName, subEntry]) => ({
            name: subName,
            count: subEntry.count,
            children: subEntry.subSubs.sort(
              (a, b) => b.count - a.count || a.name.localeCompare(b.name, 'mk')
            ),
          })),
      }));

    return jsonResponse(
      {
        total_products: totalProducts,
        categories,
      },
      200,
      {
        'Cache-Control': 'public, s-maxage=600',
      }
    );
  } catch (err) {
    console.error('GET /api/categories error:', err);
    return errorResponse('Грешка при вчитување на категориите.', 500);
  }
};
