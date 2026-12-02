/**
 * تست لایه‌ی ذخیره‌سازی محتوا: KV منبع زنده، گیت‌هاب پشتیبان.
 * هدف: انتشار همیشه در KV بنشیند، حتی اگر نوشتن گیت‌هاب شکست بخورد،
 * و بعداً با sync دوباره به گیت‌هاب برسد.
 */

import {
  CONTENT_KEY,
  CONTENT_PENDING_KEY,
  getContentStatus,
  publishContent,
  readLiveContent,
  syncContentToGitHub,
} from '../functions/api/_shared/contentStore.ts';

let failures = 0;
function check(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) {
    console.log(`ok   ${name}`);
    return;
  }
  failures += 1;
  console.error(`FAIL ${name}\n  expected: ${JSON.stringify(expected)}\n  actual:   ${JSON.stringify(actual)}`);
}

class MockKV {
  constructor() {
    this.store = new Map();
  }
  async get(key) {
    return this.store.has(key) ? this.store.get(key) : null;
  }
  async put(key, value) {
    this.store.set(key, value);
  }
  async delete(key) {
    this.store.delete(key);
  }
  async list({ prefix = '' } = {}) {
    return { keys: [...this.store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) };
  }
}

const content = {
  profile: { nameFa: 'سینا' },
  photos: [{ id: 'p1', imageUrl: '/media/legacy/a.webp' }],
};

/** کنترل رفتار GitHub از طریق fetch جعلی. */
let githubMode = 'ok'; // 'ok' | 'fail' | 'missing'
let writeFail = false;
let putCalls = 0;

globalThis.fetch = async (url, init = {}) => {
  const method = init.method || 'GET';
  if (method === 'GET') {
    if (githubMode === 'missing') return new Response('not found', { status: 404 });
    if (githubMode === 'fail') return new Response('boom', { status: 500 });
    const body = JSON.stringify(content);
    return new Response(
      JSON.stringify({ content: Buffer.from(body).toString('base64'), sha: 'abc123def456' }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }
  if (method === 'PUT') {
    putCalls += 1;
    if (writeFail) return new Response('nope', { status: 422 });
    return new Response(JSON.stringify({ commit: { sha: 'commit-sha-1' } }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  return new Response('unexpected', { status: 500 });
};

const env = { ADMIN_KV: new MockKV(), GITHUB_TOKEN: 'token', GITHUB_REPO: 'o/r' };

// 1) بدون KV و بدون فایل گیت‌هاب → null
githubMode = 'missing';
check('empty KV + missing GitHub → null', await readLiveContent(env), null);

// 2) KV خالی، گیت‌هاب موجود → خواندن از گیت‌هاب
githubMode = 'ok';
const fromGithub = await readLiveContent(env);
check('reads from GitHub when KV empty', fromGithub?.content?.photos?.length, 1);
check('GitHub version tagged', fromGithub?.version?.startsWith('github-'), true);

// 3) انتشار موفق → KV نوشته می‌شود و گیت‌هاب done
githubMode = 'ok';
putCalls = 0;
const published = await publishContent(env, content);
check('publish returns a version', typeof published.version === 'string', true);
check('publish githubSync done', published.githubSync, 'done');
check('publish wrote KV', Boolean(env.ADMIN_KV.store.get(CONTENT_KEY)), true);
check('publish called GitHub once', putCalls, 1);

// 4) KV اکنون منبع زنده است
const live = await readLiveContent(env);
check('KV is preferred source', live?.version, published.version);

// 5) شکست گیت‌هاب → KV نوشته می‌شود، pending ثبت می‌شود
githubMode = 'ok';
writeFail = true;
putCalls = 0;
const failed = await publishContent(env, content);
check('publish survives GitHub failure', failed.githubSync, 'pending');
check('publish warning present', typeof failed.warning, 'string');
check('GitHub retried 3 times', putCalls, 3);
const pending = JSON.parse(env.ADMIN_KV.store.get(CONTENT_PENDING_KEY));
check('pending records version', pending.version, failed.version);

// 6) sync دوباره پس از رفع خطا موفق می‌شود و pending پاک می‌شود
githubMode = 'ok';
writeFail = false;
const synced = await syncContentToGitHub(env, content, failed.version);
check('sync succeeds', synced.commitSha, 'commit-sha-1');
check('pending cleared after sync', env.ADMIN_KV.store.has(CONTENT_PENDING_KEY), false);

// 7) وضعیت محتوا
const status = await getContentStatus(env);
check('status has live content', Boolean(status.live), true);
check('status pending null', status.pending, null);

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log('\nAll content-store checks passed.');
