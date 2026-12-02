import { json, requireAdmin, type Env } from '../_shared/runtime';
import {
  MAX_CONTENT_BYTES,
  publishContent,
  readLiveContent,
} from '../_shared/contentStore';
import { prepareEnglishFields } from '../_shared/translateContent';
import { translateLatestContent } from '../_shared/translationJob';

interface Context {
  request: Request;
  env: Env;
  waitUntil?: (promise: Promise<unknown>) => void;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function gunzip(bytes: Uint8Array): Promise<string> {
  const view = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const stream = new Response(view).body;
  if (!stream) throw new Error('Empty gzip body.');
  return new Response(stream.pipeThrough(new DecompressionStream('gzip'))).text();
}

async function readBody(request: Request): Promise<unknown | null> {
  const encoding = (request.headers.get('Content-Encoding') || '').toLowerCase();
  if (encoding.includes('gzip')) {
    if (!request.body) return null;
    const text = await new Response(
      request.body.pipeThrough(new DecompressionStream('gzip')),
    ).text();
    return JSON.parse(text);
  }

  const contentType = (request.headers.get('Content-Type') || '').toLowerCase();
  if (!contentType.includes('application/json')) return null;
  const body = (await request.json()) as { gzipBase64?: unknown } | unknown;
  if (body && typeof body === 'object' && typeof (body as { gzipBase64?: unknown }).gzipBase64 === 'string') {
    const text = await gunzip(base64ToBytes((body as { gzipBase64: string }).gzipBase64));
    return JSON.parse(text);
  }
  return body;
}

export async function onRequestPost({ request, env, waitUntil }: Context): Promise<Response> {
  const session = await requireAdmin(request, env);
  if (!session) return json({ success: false, error: 'Unauthorized.' }, 401);

  let body: unknown;
  try {
    body = await readBody(request);
  } catch {
    return json({ success: false, error: 'بدنه‌ی محتوا معتبر نیست.' }, 400);
  }
  const content = asRecord(body);
  if (!content) return json({ success: false, error: 'ساختار محتوا معتبر نیست.' }, 400);

  const size = new TextEncoder().encode(JSON.stringify(content)).byteLength;
  if (size > MAX_CONTENT_BYTES) {
    return json({ success: false, error: 'حجم محتوا بیش از حد مجاز است.' }, 413);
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
      ...result,
      translation: { translated: 0, failed: 0, pending },
    });
  } catch (error) {
    return json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'انتشار محتوا ناموفق بود.',
      },
      503,
    );
  }
}
