import { errorResponse, type Env } from '../_shared/types';

// Explicitly reject any public access attempt to /api/orders/:id (orders are admin-only)
export const onRequest: PagesFunction<Env> = async () => {
  return errorResponse('Пристапот до нарачките е дозволен само преку администраторски панел.', 401);
};
