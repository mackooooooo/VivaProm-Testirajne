import { errorResponse, type Env } from '../_shared/types';

export const onRequestGet: PagesFunction<Env> = async (context) => {
  try {
    if (!context.env.IMAGES) {
      return new Response('Not found', { status: 404 });
    }

    const rawName = String(context.params.filename || '').trim();
    if (!rawName || !/^[A-Za-z0-9_.-]+$/.test(rawName) || rawName.includes('..')) {
      return errorResponse('Невалидно име на слика.', 400);
    }

    const obj = await context.env.IMAGES.get(rawName);
    if (!obj) {
      return new Response('Not found', { status: 404 });
    }

    const headers = new Headers();
    obj.writeHttpMetadata(headers);
    if (!headers.has('Content-Type')) {
      headers.set('Content-Type', 'image/webp');
    }
    headers.set('Cache-Control', 'public, max-age=3600, must-revalidate');
    headers.set('ETag', obj.httpEtag);

    return new Response(obj.body, { status: 200, headers });
  } catch (err) {
    console.error('GET /api/images/[filename] error:', err);
    return new Response('Not found', { status: 404 });
  }
};
