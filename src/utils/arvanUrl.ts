/**
 * آدرس عمومی آبجکت‌های آروان را به مسیر هم‌دامنه‌ی سایت تبدیل می‌کند.
 *
 * صندوقچه‌ی آروان به‌صورت پیش‌فرض خواندن عمومی آبجکت‌ها را نمی‌دهد، پس
 * مرورگر با ۴۰۳ روبه‌رو می‌شود. مسیر `/media/arvan/...` همان فایل را با
 * امضای سمت سرور برمی‌گرداند.
 */
const ARVAN_OBJECT_PATTERN =
  /^https?:\/\/(?:[^/]*\.)?arvanstorage\.ir\/[^/]+\/(.+)$/i;
const ARVAN_PROXY_PATH_PATTERN = /^https?:\/\/[^/]+(\/media\/arvan\/[^?#]+)/i;
const ARVAN_MEDIA_PATH_PATTERN = /^https?:\/\/[^/]+\/(?:[^/]+\/)?(media\/.+)$/i;

export function arvanProxyUrl(url?: string): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (trimmed.startsWith('/media/arvan/')) return trimmed;
  const proxyPath = ARVAN_PROXY_PATH_PATTERN.exec(trimmed);
  if (proxyPath) return proxyPath[1];
  const match = ARVAN_OBJECT_PATTERN.exec(trimmed) || ARVAN_MEDIA_PATH_PATTERN.exec(trimmed);
  if (!match) return trimmed;
  const key = match[1].split(/[?#]/)[0];
  return key ? `/media/arvan/${key}` : trimmed;
}
