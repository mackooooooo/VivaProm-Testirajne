import { jsonResponse, type Env } from './_shared/types';

/**
 * Legacy endpoint retained as a zero-D1 stub so stale browser tabs or crawlers
 * never trigger D1 reads after migrating to the 20-shard R2/KV catalog store.
 */
export const onRequestGet: PagesFunction<Env> = async () => {
  return jsonResponse(
    {
      ok: true,
      migratedToShards: true,
      defaultActive: true,
      overrides: [],
      images: {},
      imageStatuses: {},
    },
    200,
    { 'Cache-Control': 'public, max-age=300' }
  );
};
