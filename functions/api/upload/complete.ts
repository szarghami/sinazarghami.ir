import {
  isValidContent,
  json,
  putGitHubBinary,
  requireAdmin,
  type Env,
} from '../_shared/runtime';
import { publishContent, readLiveContent } from '../_shared/contentStore';
import { readRequestJson } from '../_shared/request';
import {
  MAX_CHUNKS,
  MAX_UPLOAD_BYTES,
  decodeBase64,
  deleteChunks,
  isUploadId,
  readChunks,
} from '../_shared/uploads';
import { prepareEnglishFields } from '../_shared/translateContent';
import { translateLatestContent } from '../_shared/translationJob';

interface Context {
  request: Request;
  env: Env;
  waitUntil?: (promise: Promise<unknown>) => void;
}

interface CompleteBody {
  uploadId?: string;
  total?: number;
  kind?: string;
  contentEncoding?: string;
  mimeType?: string;
  filename?: string;
}

const MAX_CONTENT_BYTES = 1_500_000;
const MIME_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

async function gunzip(bytes: Uint8Array): Promise<string> {
  const view = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const stream = new Response(view).body;
  if (!stream) throw new Error('Empty gzip body.');
  return new Response(stream.pipeThrough(new DecompressionStream('gzip'))).text();
}

async function handle(request: Request, env: Env, waitUntil?: (promise: Promise<unknown>) => void): Promise<Response> {
  const session = await requireAdmin(request, env);
  if (!session) return json({ success: false, error: 'Unauthorized.' }, 401);
  if (!env.ADMIN_KV) {
    return json({ success: false, error: 'ADMIN_KV در Cloudflare تنظیم نشده است.' }, 503);
  }

  const body = await readRequestJson<CompleteBody>(request);
  if (!body) return json({ success: false, error: 'Invalid JSON body.' }, 400);

  if (!isUploadId(body.uploadId)) {
    return json({ success: false, error: 'شناسه آپلود نامعتبر است.' }, 400);
  }
  const total = Number(body.total);
  if (!Number.isInteger(total) || total < 1 || total > MAX_CHUNKS) {
    return json({ success: false, error: 'تعداد تکه‌ها نامعتبر است.' }, 400);
  }

  const chunks = await readChunks(env, body.uploadId, total);
  if (!chunks) {
    return json(
      { success: false, error: 'همه تکه‌ها دریافت نشد؛ لطفاً دوباره تلاش کنید.' },
      409,
    );
  }

  let bytes: Uint8Array;
  try {
    bytes = decodeBase64(chunks.join(''));
  } catch {
    return json({ success: false, error: 'داده ارسالی معتبر نیست.' }, 400);
  }

  if (body.kind === 'content') {
    if (bytes.byteLength > MAX_CONTENT_BYTES) {
      return json({ success: false, error: 'حجم محتوا بیش از حد مجاز است.' }, 413);
    }
    let content: unknown;
    try {
      const text = body.contentEncoding === 'gzip'
        ? await gunzip(bytes)
        : new TextDecoder().decode(bytes);
      content = JSON.parse(text);
    } catch {
      return json({ success: false, error: 'ساختار محتوا معتبر نیست.' }, 400);
    }
    if (!isValidContent(content)) {
      return json({ success: false, error: 'ساختار محتوا معتبر نیست.' }, 400);
    }
    try {
      const previous = await readLiveContent(env);
      const pending = prepareEnglishFields(content as Record<string, unknown>, previous?.content || null);
      const translation = { translated: 0, failed: 0, pending };
      const result = await publishContent(
        env,
        content as Record<string, unknown>,
        waitUntil,
      );
      // تکته‌ها فقط بعد از ثبت موفق پاک می‌شوند؛ وگرنه خطای موقت (مثلاً 503 گیت‌هاب)
      // کل آپلود را از بین می‌برد و باید همه‌ی تکته‌ها از نو فرستاده شوند.
      await deleteChunks(env, body.uploadId, total);
      if (pending && waitUntil) waitUntil(translateLatestContent(env).catch(() => undefined));
      return json({
        success: true,
        content,
        commitSha: result.commitSha || null,
        version: result.version,
        githubSync: result.githubSync,
        ...(result.warning ? { warning: result.warning } : {}),
        translation,
      });
    } catch (error) {
      return json(
        {
          success: false,
          error: error instanceof Error ? error.message : 'ثبت در گیت‌هاب ناموفق بود.',
        },
        503,
      );
    }
  }

  if (body.kind === 'media') {
    if (bytes.byteLength > MAX_UPLOAD_BYTES) {
      return json({ success: false, error: 'حجم تصویر بیش از حد مجاز است.' }, 413);
    }
    const mimeType = (body.mimeType || '').toLowerCase();
    const extension = MIME_EXTENSIONS[mimeType];
    if (!extension) {
      return json({ success: false, error: 'فرمت تصویر باید JPEG، PNG یا WebP باشد.' }, 400);
    }
    const now = new Date();
    const folder = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    const safeName =
      (body.filename || 'image')
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48) || 'image';
    const path = `public/media/${folder}/${safeName}-${crypto.randomUUID()}.${extension}`;
    try {
      await putGitHubBinary(env, path, bytes, `media: add ${safeName}`);
      await deleteChunks(env, body.uploadId, total);
      return json({ success: true, publicUrl: `/${path.replace(/^public\//, '')}`, path });
    } catch (error) {
      return json(
        {
          success: false,
          error: error instanceof Error ? error.message : 'بارگذاری تصویر ناموفق بود.',
        },
        503,
      );
    }
  }

  return json({ success: false, error: 'نوع آپلود نامعتبر است.' }, 400);
}

export async function onRequestPost({ request, env, waitUntil }: Context): Promise<Response> {
  return handle(request, env, waitUntil);
}

export async function onRequestGet({ request, env, waitUntil }: Context): Promise<Response> {
  return handle(request, env, waitUntil);
}
