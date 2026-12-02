import { json, requireAdmin, type Env } from './_shared/runtime';
import { publishContent, readLiveContent } from './_shared/contentStore';
import { prepareEnglishFields } from './_shared/translateContent';
import { translateLatestContent } from './_shared/translationJob';

interface Context {
  request: Request;
  env: Env;
  waitUntil?: (promise: Promise<unknown>) => void;
}

export async function onRequestGet({ request, env }: Context): Promise<Response> {
  const session = await requireAdmin(request, env);
  if (!session) return json({ success: false, error: 'Unauthorized.' }, 401);

  try {
    const live = await readLiveContent(env);
    if (!live) return json({ success: false, error: 'site-data.json not found.' }, 404);
    return json({
      success: true,
      content: live.content,
      sha: live.commitSha || null,
      version: live.version,
    });
  } catch (error) {
    return json(
      { success: false, error: error instanceof Error ? error.message : 'Content read failed.' },
      503,
    );
  }
}

export async function onRequestPost({ request, env, waitUntil }: Context): Promise<Response> {
  const session = await requireAdmin(request, env);
  if (!session) return json({ success: false, error: 'Unauthorized.' }, 401);

  let content: Record<string, unknown>;
  try {
    content = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ success: false, error: 'Invalid JSON body.' }, 400);
  }

  try {
    const previous = await readLiveContent(env);
    const pending = prepareEnglishFields(content, previous?.content || null);
    const result = await publishContent(env, content, waitUntil);
    if (pending && waitUntil) {
      waitUntil(translateLatestContent(env).catch(() => undefined));
    }
    return json({
      success: true,
      content: result.content,
      commitSha: result.commitSha || null,
      version: result.version,
      githubSync: result.githubSync,
      ...(result.warning ? { warning: result.warning } : {}),
      translation: { translated: 0, failed: 0, pending },
    });
  } catch (error) {
    return json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Content publish failed.',
      },
      503,
    );
  }
}
