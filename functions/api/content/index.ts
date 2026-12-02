import { json, type Env } from '../_shared/runtime';
import { readLiveContent } from '../_shared/contentStore';

interface Context {
  request: Request;
  env: Env;
}

export async function onRequestGet({ env }: Context): Promise<Response> {
  const live = await readLiveContent(env);
  if (!live) {
    return json({ success: false, error: 'Content is not available.' }, 503);
  }
  return json(
    {
      success: true,
      version: live.version,
      updatedAt: live.updatedAt,
      content: live.content,
      commitSha: live.commitSha || null,
    },
    200,
    { 'Cache-Control': 'no-store' },
  );
}
