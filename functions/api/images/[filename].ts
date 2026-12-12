import { errorResponse, type Env } from '../_shared/types';

export const onRequestGet: PagesFunction<Env> = async (context) => {
  try {
    const rawName = String(context.params.filename || '').trim();
    if (!rawName || !/^[a-zA-Z0-9._-]+$/.test(rawName) || rawName.includes('..')) {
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
    headers.set('Cache-Control', 'public, max-age=31536000, immutable');
    headers.set('ETag', obj.httpEtag);

    return new Response(obj.body, { status: 200, headers });
  } catch (err) {
    console.error('GET /api/images/[filename] error:', err);
    return new Response('Not found', { status: 404 });
  }
};
