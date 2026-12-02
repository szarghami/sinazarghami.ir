import {
  getGitHubFile,
  isValidContent,
  putGitHubFile,
  type Env,
} from './runtime.ts';

export const CONTENT_PATH = 'public/site-data.json';
export const CONTENT_KEY = 'content:live';
export const CONTENT_PENDING_KEY = 'content:sync-pending';
export const MAX_CONTENT_BYTES = 1_500_000;

export interface LiveContent {
  version: string;
  updatedAt: string;
  content: Record<string, unknown>;
  commitSha?: string;
  githubSyncedAt?: string;
}

export interface PublishResult {
  version: string;
  updatedAt: string;
  content: Record<string, unknown>;
  commitSha?: string;
  githubSync: 'done' | 'pending';
  warning?: string;
}

function newVersion(): string {
  return `${new Date().toISOString()}-${crypto.randomUUID().slice(0, 8)}`;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export async function readLiveContent(env: Env): Promise<LiveContent | null> {
  if (env.ADMIN_KV) {
    try {
      const raw = await env.ADMIN_KV.get(CONTENT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<LiveContent>;
        const content = asRecord(parsed.content);
        if (content && isValidContent(content)) {
          return {
            version: typeof parsed.version === 'string' ? parsed.version : 'kv',
            updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date(0).toISOString(),
            content,
            commitSha: typeof parsed.commitSha === 'string' ? parsed.commitSha : undefined,
            githubSyncedAt:
              typeof parsed.githubSyncedAt === 'string' ? parsed.githubSyncedAt : undefined,
          };
        }
      }
    } catch {
      // Fall through to GitHub/static content.
    }
  }

  try {
    const file = await getGitHubFile(env, CONTENT_PATH);
    if (!file) return null;
    const content = asRecord(JSON.parse(file.content));
    if (!content || !isValidContent(content)) return null;
    return {
      version: `github-${file.sha.slice(0, 12)}`,
      updatedAt: new Date().toISOString(),
      content,
      commitSha: file.sha,
      githubSyncedAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export async function writeLiveContent(
  env: Env,
  content: Record<string, unknown>,
  commitSha?: string,
): Promise<LiveContent | null> {
  if (!env.ADMIN_KV) return null;
  const record: LiveContent = {
    version: newVersion(),
    updatedAt: new Date().toISOString(),
    content,
    ...(commitSha ? { commitSha, githubSyncedAt: new Date().toISOString() } : {}),
  };
  await env.ADMIN_KV.put(CONTENT_KEY, JSON.stringify(record));
  return record;
}

async function syncOnce(env: Env, content: Record<string, unknown>): Promise<string> {
  const file = await getGitHubFile(env, CONTENT_PATH);
  return putGitHubFile(
    env,
    CONTENT_PATH,
    `${JSON.stringify(content)}\n`,
    'content: publish from admin studio',
    file?.sha,
  );
}

export async function syncContentToGitHub(
  env: Env,
  content: Record<string, unknown>,
  version: string,
): Promise<{ commitSha: string; error?: string }> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 400 * attempt));
    try {
      const commitSha = await syncOnce(env, content);
      if (env.ADMIN_KV) {
        const raw = await env.ADMIN_KV.get(CONTENT_KEY);
        const parsed = raw ? (JSON.parse(raw) as LiveContent) : null;
        if (parsed && parsed.version === version) {
          await env.ADMIN_KV.put(
            CONTENT_KEY,
            JSON.stringify({
              ...parsed,
              commitSha,
              githubSyncedAt: new Date().toISOString(),
            } satisfies LiveContent),
          );
        }
        await env.ADMIN_KV.delete(CONTENT_PENDING_KEY);
      }
      return { commitSha };
    } catch (error) {
      lastError = error;
    }
  }
  const message =
    lastError instanceof Error ? lastError.message : 'همگام‌سازی گیت‌هاب ناموفق بود.';
  if (env.ADMIN_KV) {
    await env.ADMIN_KV.put(
      CONTENT_PENDING_KEY,
      JSON.stringify({ version, error: message, at: new Date().toISOString() }),
    );
  }
  return { commitSha: '', error: message };
}

export async function publishContent(
  env: Env,
  content: Record<string, unknown>,
  waitUntil?: (promise: Promise<unknown>) => void,
): Promise<PublishResult> {
  if (!isValidContent(content)) throw new Error('ساختار محتوا معتبر نیست.');
  const serialized = JSON.stringify(content);
  if (new TextEncoder().encode(serialized).byteLength > MAX_CONTENT_BYTES) {
    throw new Error('حجم محتوا بیش از حد مجاز است.');
  }

  const live = await writeLiveContent(env, content);
  if (!live) {
    // KV is required for instant publishing; keep the old GitHub-only path as a
    // last resort so a misconfigured deployment still accepts content.
    const commitSha = await syncOnce(env, content);
    return {
      version: `github-${commitSha.slice(0, 12)}`,
      updatedAt: new Date().toISOString(),
      content,
      commitSha,
      githubSync: 'done',
    };
  }

  const sync = syncContentToGitHub(env, content, live.version);
  if (waitUntil) {
    waitUntil(sync);
    return {
      version: live.version,
      updatedAt: live.updatedAt,
      content,
      githubSync: 'pending',
    };
  }

  const result = await sync;
  return {
    version: live.version,
    updatedAt: live.updatedAt,
    content,
    ...(result.commitSha ? { commitSha: result.commitSha } : {}),
    githubSync: result.error ? 'pending' : 'done',
    ...(result.error ? { warning: result.error } : {}),
  };
}

export async function getContentStatus(env: Env): Promise<{
  live: LiveContent | null;
  pending: unknown;
}> {
  const live = await readLiveContent(env);
  let pending: unknown = null;
  if (env.ADMIN_KV) {
    try {
      const raw = await env.ADMIN_KV.get(CONTENT_PENDING_KEY);
      pending = raw ? JSON.parse(raw) : null;
    } catch {
      pending = null;
    }
  }
  return { live, pending };
}
