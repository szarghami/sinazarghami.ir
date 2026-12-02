import { json, requireAdmin, type Env } from '../_shared/runtime';
import { getContentStatus } from '../_shared/contentStore';

interface Context {
  request: Request;
  env: Env;
}

export async function onRequestGet({ request, env }: Context): Promise<Response> {
  const session = await requireAdmin(request, env);
  if (!session) return json({ success: false, error: 'Unauthorized.' }, 401);
  const status = await getContentStatus(env);
  return json({ success: true, ...status });
}
