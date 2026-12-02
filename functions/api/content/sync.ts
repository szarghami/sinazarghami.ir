import { json, requireAdmin, type Env } from '../_shared/runtime';
import {
  getContentStatus,
  syncContentToGitHub,
} from '../_shared/contentStore';

interface Context {
  request: Request;
  env: Env;
}

export async function onRequestPost({ request, env }: Context): Promise<Response> {
  const session = await requireAdmin(request, env);
  if (!session) return json({ success: false, error: 'Unauthorized.' }, 401);

  const status = await getContentStatus(env);
  if (!status.live) {
    return json({ success: false, error: 'نسخه‌ی زنده‌ای برای همگام‌سازی وجود ندارد.' }, 404);
  }

  const result = await syncContentToGitHub(
    env,
    status.live.content,
    status.live.version,
  );
  if (result.error) {
    return json({ success: false, error: result.error }, 503);
  }
  return json({ success: true, commitSha: result.commitSha });
}
