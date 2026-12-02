// =====================================================================
// ابزارهای ذخیره‌سازی، فشرده‌سازی دسته‌ای، احراز هویت و همگام‌سازی ابری
// وب‌سایت رسمی سینا ضرغامی (sinazarghami.ir)
// =====================================================================

import { SiteContent } from '../types';
import { initialSiteContent } from '../data/initialData';

const STORAGE_KEY = 'sina_portfolio_site_data_v5';
const CONTENT_CACHE_KEY = 'sina_site_server_cache_v1';
const DRAFT_KEY = 'sina_site_draft_v1';
const VERSION_KEY = 'sina_site_version_v1';
const SESSION_AUTH_KEY = 'sina_admin_session_auth_v5';
const PUBLISH_SNAPSHOT_KEY = 'sina_publish_snapshot_v1';

export interface PublishSnapshot {
  content: SiteContent;
  /** null یعنی انتشار هنوز با موفقیت انجام نشده است. */
  publishedAt: number | null;
}

/**
 * پس از هر تغییر، نسخه‌ی موردنظر در مرورگر نگه داشته می‌شود تا اگر انتشار
 * شکست بخورد یا ساخت مجدد Cloudflare Pages چند دقیقه طول بکشد، نسخه‌ی قدیمی
 * سرور روی تغییرات کاربر نوشته نشود.
 */
export function rememberPublish(content: SiteContent, published: boolean): void {
  try {
    const snapshot: PublishSnapshot = {
      content,
      publishedAt: published ? Date.now() : null,
    };
    localStorage.setItem(PUBLISH_SNAPSHOT_KEY, JSON.stringify(snapshot));
  } catch {
    // Storage can be unavailable in private browsing.
  }
}

export function getPublishSnapshot(): PublishSnapshot | null {
  try {
    const raw = localStorage.getItem(PUBLISH_SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PublishSnapshot;
    return parsed && parsed.content ? parsed : null;
  } catch {
    return null;
  }
}

export function clearPublishSnapshot(): void {
  try {
    localStorage.removeItem(PUBLISH_SNAPSHOT_KEY);
  } catch {
    // Storage can be unavailable in private browsing.
  }
}

/** پیش‌نویس منتشرنشده فقط برای پنل مدیریت است و هرگز جای محتوای سرور را نمی‌گیرد. */
export function saveDraft(content: SiteContent): void {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(content));
  } catch {
    // Storage can be unavailable in private browsing.
  }
}

export function getDraft(): SiteContent | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SiteContent>;
    return parsed && parsed.profile ? mergeWithDefaults(parsed) : null;
  } catch {
    return null;
  }
}

export function clearDraft(): void {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    // Storage can be unavailable in private browsing.
  }
}

export function getCachedServerVersion(): string | null {
  try {
    return localStorage.getItem(VERSION_KEY);
  } catch {
    return null;
  }
}

/**
 * هر فیلدی که در نسخه‌ی ذخیره‌شده نبود با مقدار اولیه پر می‌شود تا افزودن
 * فیلد تازه به مدل داده، سایت را با مقدار undefined نشکند.
 */
function mergeWithDefaults(parsed: Partial<SiteContent>): SiteContent {
  return {
    profile: { ...initialSiteContent.profile, ...(parsed.profile || {}) },
    photos: parsed.photos || initialSiteContent.photos,
    expeditions: parsed.expeditions || initialSiteContent.expeditions,
    software: parsed.software || initialSiteContent.software,
    resume: parsed.resume || initialSiteContent.resume,
    books: parsed.books || initialSiteContent.books,
    equipment: parsed.equipment || initialSiteContent.equipment,
    commercialCategories: parsed.commercialCategories || initialSiteContent.commercialCategories,
    travelCategories: parsed.travelCategories || initialSiteContent.travelCategories,
    tripCategories: parsed.tripCategories || initialSiteContent.tripCategories,
    gearCategories: parsed.gearCategories || initialSiteContent.gearCategories,
    definedTechniques: parsed.definedTechniques || initialSiteContent.definedTechniques,
    homeCategoryCards: parsed.homeCategoryCards || initialSiteContent.homeCategoryCards,
    articles: parsed.articles || initialSiteContent.articles,
    navLabels: parsed.navLabels || initialSiteContent.navLabels,
    aboutBio: parsed.aboutBio || initialSiteContent.aboutBio,
    aboutPage: parsed.aboutPage || initialSiteContent.aboutPage,
    homeShowcaseConfig: parsed.homeShowcaseConfig || initialSiteContent.homeShowcaseConfig,
  };
}

/**
 * دریافت اطلاعات سایت با اولویت سرور اختصاصی جهت هماهنگی کامل بین لپ‌تاپ و گوشی
 */
export async function fetchRemoteSiteData(): Promise<SiteContent | null> {
  const timeoutFetch = async (url: string): Promise<Response> => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    try {
      return await fetch(url, {
        cache: 'no-store',
        credentials: 'same-origin',
        signal: controller.signal,
      });
    } finally {
      window.clearTimeout(timeout);
    }
  };

  // نسخه‌ی زنده‌ی KV اولویت دارد؛ این مسیر بدون انتظار برای بیلد کلادفلر
  // محتوای تازه را برمی‌گرداند.
  try {
    const res = await timeoutFetch(`/api/content?t=${Date.now()}`);
    if (res.ok) {
      const payload = (await res.json()) as {
        success?: boolean;
        version?: string;
        content?: Partial<SiteContent>;
      };
      if (payload.success && payload.content?.profile) {
        localStorage.setItem(CONTENT_CACHE_KEY, JSON.stringify(payload.content));
        if (payload.version) localStorage.setItem(VERSION_KEY, payload.version);
        return mergeWithDefaults(payload.content);
      }
    }
  } catch {
    // Fall back to the static file below.
  }

  try {
    const res = await timeoutFetch(`/site-data.json?t=${Date.now()}`);
    if (res.ok) {
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new Error('پاسخ site-data.json از نوع JSON نیست.');
      }
      const data = (await res.json()) as Partial<SiteContent>;
      if (data && data.profile) {
        localStorage.setItem(CONTENT_CACHE_KEY, JSON.stringify(data));
        return mergeWithDefaults(data);
      }
    }
  } catch {
    // Continue with local cache.
  }

  return null;
}

/**
 * همگام‌سازی رمز عبور از سرور به منظور یکسان بودن در گوشی و لپ‌تاپ
 */
export async function syncPasscodeFromServer(): Promise<string> {
  // رمز عبور هرگز از API دریافت یا در مرورگر ذخیره نمی‌شود.
  return '';
}

/**
 * تابع بارگذاری اطلاعات سایت
 */
export function loadSiteContent(): SiteContent {
  try {
    const raw =
      localStorage.getItem(CONTENT_CACHE_KEY) || localStorage.getItem(STORAGE_KEY);
    if (!raw) return initialSiteContent;
    const parsed = JSON.parse(raw);
    return mergeWithDefaults(parsed);
  } catch (err) {
    console.warn('خطا در خواندن اطلاعات محلی:', err);
    return initialSiteContent;
  }
}

/**
 * تابع ذخیره اطلاعات در حافظه محلی و ارسال به سرور جهت همگام‌سازی تمام دستگاه‌ها
 */
export function saveSiteContent(content: SiteContent): void {
  try {
    localStorage.setItem(CONTENT_CACHE_KEY, JSON.stringify(content));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(content));
  } catch (err) {
    console.error('خطا در ذخیره محلی:', err);
  }
}

/**
 * بازنشانی اطلاعات سایت به مقادیر اولیه
 */
export function resetSiteContent(): SiteContent {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (err) {
    console.error(err);
  }
  return initialSiteContent;
}

/**
 * بررسی احراز هویت در سشن فعلی مرورگر
 */
export function isSessionAuthenticated(): boolean {
  try {
    return sessionStorage.getItem(SESSION_AUTH_KEY) === 'true';
  } catch {
    return false;
  }
}

/**
 * ثبت ورود موفق در سشن
 */
export function setSessionAuthenticated(auth: boolean): void {
  verifyCacheAt = 0;
  try {
    if (auth) {
      sessionStorage.setItem(SESSION_AUTH_KEY, 'true');
    } else {
      sessionStorage.removeItem(SESSION_AUTH_KEY);
    }
  } catch {
    // Storage can be unavailable in private browsing.
  }
}

let verifyInFlight: Promise<boolean> | null = null;
let verifyCacheAt = 0;
let verifyCacheValue = false;

/**
 * بررسی نشست فعلی روی سرور.
 * درخواست‌های هم‌زمان ادغام می‌شوند و نتیجه ۳۰ ثانیه معتبر می‌ماند تا باز و بسته
 * کردن پنل یا رفرش‌های پشت‌سرهم، `/api/auth/verify` را چند بار صدا نزند.
 */
export function verifySession(): Promise<boolean> {
  if (verifyInFlight) return verifyInFlight;
  if (verifyCacheAt && Date.now() - verifyCacheAt < 30_000) {
    return Promise.resolve(verifyCacheValue);
  }
  verifyInFlight = fetch('/api/auth/verify', {
    credentials: 'same-origin',
    cache: 'no-store',
  })
    .then(async (response) => {
      const data = (await response.json().catch(() => ({}))) as { authenticated?: boolean };
      const authenticated = response.ok && data.authenticated === true;
      setSessionAuthenticated(authenticated);
      verifyCacheValue = authenticated;
      verifyCacheAt = Date.now();
      return authenticated;
    })
    .catch(() => false)
    .finally(() => {
      verifyInFlight = null;
    });
  return verifyInFlight;
}

/**
 * بررسی رمز عبور ورودی
 */
export interface AuthCheckResult {
  ok: boolean;
  error?: string;
}

function encodeBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let index = 0; index < bytes.length; index += 1) {
    binary += String.fromCharCode(bytes[index]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function postPasscode(passcode: string, mode: 'json' | 'text'): Promise<Response> {
  const payload = JSON.stringify({ passcode });
  return fetch('/api/auth/verify', {
    method: 'POST',
    headers: { 'Content-Type': mode === 'json' ? 'application/json' : 'text/plain' },
    credentials: 'same-origin',
    cache: 'no-store',
    body: mode === 'json' ? payload : encodeBase64Url(payload),
  });
}

export async function checkAdminPasscode(pin: string): Promise<AuthCheckResult> {
  if (!pin?.trim()) return { ok: false, error: 'رمز عبور را وارد کنید.' };
  const clean = pin.trim();
  try {
    let res: Response | null = null;
    try {
      res = await postPasscode(clean, 'json');
    } catch {
      res = null;
    }
    // اگر POST معمولی توسط شبکه انداخته شد، با بدنه‌ی متنی دوباره تلاش کن.
    if (!res || res.status === 400) {
      res = await postPasscode(clean, 'text');
    }
    const data = await res.json().catch(() => ({}));
    const authenticated = res.ok && data.authenticated === true;
    if (authenticated) {
      setSessionAuthenticated(true);
      return { ok: true };
    }
    if (res.status === 503) {
      return {
        ok: false,
        error: data.error || 'سرور ورود تنظیم نشده است. مقدار ADMIN_SESSION_SECRET را در Cloudflare بررسی کنید.',
      };
    }
    if (res.status === 404) {
      return {
        ok: false,
        error: 'مسیر ورود روی سرور پیدا نشد. نسخه‌ی جدید سایت باید deploy شود.',
      };
    }
    if (res.status === 401) {
      return { ok: false, error: data.error || 'رمز عبور نادرست است.' };
    }
    return { ok: false, error: data.error || `خطای سرور (${res.status}).` };
  } catch {
    return { ok: false, error: 'ارتباط با سرور برقرار نشد. اتصال اینترنت را بررسی کنید.' };
  }
}

/**
 * دریافت رمز فعلی جهت ارسال به تلگرام در صورت فراموشی
 */
export function getCurrentPasscode(): string {
  return '';
}

/**
 * تغییر رمز عبور و ذخیره همزمان در سرور، لوکال‌استوریج و ارسال به تلگرام شخصی سینا ضرغامی
 */
export async function updateAdminPasscode(newPin: string): Promise<boolean> {
  const cleanPin = newPin.trim();
  if (cleanPin.length < 8 || cleanPin.length > 128) return false;
  try {
    const res = await fetch('/api/passcode', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ passcode: cleanPin }),
    });
    return res.ok;
  } catch (err) {
    console.warn('عدم امکان ذخیره رمز در سرور:', err);
    return false;
  }
}

/**
 * درخواست بازیابی و ارسال رمز به تلگرام در صورت فراموشی
 */
export async function requestPasswordRecoveryToTelegram(): Promise<boolean> {
  // Stored credentials cannot be retrieved or sent back to a messaging service.
  return false;
}

/**
 * دریافت توکن ذخیره‌شده گیت‌هاب جهت انتشار خودکار
 */
export function getSavedGitHubToken(): string {
  return '';
}

export function saveGitHubToken(_token: string): void {
  // Privileged GitHub credentials must be configured as server-side Cloudflare Secrets.
}

/**
 * خروجی گرفتن از تمام اطلاعات سایت در قالب فایل JSON
 */
export function exportSiteContentToJson(content: SiteContent): void {
  const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(content, null, 2));
  const downloadAnchor = document.createElement('a');
  downloadAnchor.setAttribute('href', dataStr);
  downloadAnchor.setAttribute('download', `sinazarghami_backup_${new Date().toISOString().slice(0, 10)}.json`);
  document.body.appendChild(downloadAnchor);
  downloadAnchor.click();
  downloadAnchor.remove();
}

/**
 * تبدیل هوشمند لینک‌های گوگل درایو به پیش‌نمایش پرسرعت
 */
export function parseGoogleDriveLink(rawUrl: string): { isDrive: boolean; embedUrl: string; fileId?: string } {
  if (!rawUrl) return { isDrive: false, embedUrl: rawUrl };
  const trimmed = rawUrl.trim();

  const fileDMatch = trimmed.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (fileDMatch && fileDMatch[1]) {
    const fileId = fileDMatch[1];
    return {
      isDrive: true,
      fileId,
      embedUrl: `https://drive.google.com/thumbnail?id=${fileId}&sz=w1600`,
    };
  }

  const idMatch = trimmed.match(/drive\.google\.com\/(?:open|uc)\?id=([a-zA-Z0-9_-]+)/);
  if (idMatch && idMatch[1]) {
    const fileId = idMatch[1];
    return {
      isDrive: true,
      fileId,
      embedUrl: `https://drive.google.com/thumbnail?id=${fileId}&sz=w1600`,
    };
  }

  return { isDrive: false, embedUrl: trimmed };
}

export interface CompressedImageResult {
  name: string;
  dataUrl: string;
  originalSize: number;
  compressedSize: number;
  reductionPercent: number;
}

/**
 * فشرده‌سازی یک عکس منفرد با فرمت WebP
 */
export function compressImageToWebP(
  file: File,
  maxDimension = 1400,
  quality = 0.70
): Promise<CompressedImageResult> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let width = img.width;
        let height = img.height;

        if (width > maxDimension || height > maxDimension) {
          if (width > height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('محیط Canvas در دسترس نیست'));
          return;
        }

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, width, height);

        const dataUrl = canvas.toDataURL('image/webp', quality);
        const compressedSize = Math.round((dataUrl.length * 3) / 4);
        const originalSize = file.size;
        const reductionPercent = Math.max(0, Math.round(((originalSize - compressedSize) / originalSize) * 100));

        resolve({
          name: file.name,
          dataUrl,
          originalSize,
          compressedSize,
          reductionPercent,
        });
      };
      img.onerror = (err) => reject(err);
      img.src = e.target?.result as string;
    };
    reader.onerror = (err) => reject(err);
    reader.readAsDataURL(file);
  });
}

/**
 * فشرده‌سازی همزمان گروهی از عکس‌ها (Batch Multi-Image Compression)
 */
export async function compressMultipleImagesToWebP(
  files: File[],
  maxDimension = 1400,
  quality = 0.70
): Promise<{
  results: CompressedImageResult[];
  totalOriginalKB: number;
  totalCompressedKB: number;
  overallReductionPercent: number;
}> {
  const promises = files.map((f) => compressImageToWebP(f, maxDimension, quality));
  const results = await Promise.all(promises);

  const totalOrigBytes = results.reduce((sum, r) => sum + r.originalSize, 0);
  const totalCompBytes = results.reduce((sum, r) => sum + r.compressedSize, 0);

  const totalOriginalKB = Math.round(totalOrigBytes / 1024);
  const totalCompressedKB = Math.round(totalCompBytes / 1024);
  const overallReductionPercent = Math.max(0, Math.round(((totalOrigBytes - totalCompBytes) / totalOrigBytes) * 100));

  return {
    results,
    totalOriginalKB,
    totalCompressedKB,
    overallReductionPercent,
  };
}
