import { dataUrlToParts } from './transport';
import { uploadFileToArvan } from './arvanUpload';
import { arvanProxyUrl } from './arvanUrl';
import { videoThumbnail } from './videoEmbed';
import type { PhotoItem } from '../types';

export interface UploadResult {
  success: boolean;
  publicUrl?: string;
  error?: string;
  provider?: 'arvan' | 'github';
  warning?: string;
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new Blob([bytes], { type: mimeType });
}

/**
 * تصویر را مستقیم در فضای ابری آروان ذخیره می‌کند. مسیر جایگزین قدیمی، هر
 * تکه‌ی تصویر را جداگانه در KV می‌نوشت و می‌توانست سهمیه‌ی روزانه را تمام کند؛
 * بنابراین خطای آروان باید به‌صورت خطای واضح به پنل برگردد.
 */
export async function smartUploadImage(
  dataUrl: string,
  customName?: string,
  onProgress?: (loaded: number, total: number) => void,
): Promise<UploadResult> {
  const filename = customName || 'image';
  const parts = dataUrlToParts(dataUrl);

  if (parts) {
    try {
      const uploaded = await uploadFileToArvan(base64ToBlob(parts.base64, parts.mimeType), {
        filename,
        mimeType: parts.mimeType,
        kind: 'image',
        onProgress,
      });
      return {
        success: true,
        publicUrl: uploaded.publicUrl,
        provider: 'arvan',
        warning: uploaded.warning,
      };
    } catch (arvanError) {
      return {
        success: false,
        error: arvanError instanceof Error ? arvanError.message : 'آپلود در آروان ناموفق بود.',
      };
    }
  }

  return { success: false, error: 'فرمت تصویر باید JPEG، PNG یا WebP باشد.' };
}

export function getReliableImageUrl(url?: string): string {
  return arvanProxyUrl(url);
}

/** آدرس فالبک هم‌دامنه برای تصاویر آروان که مستقیم باز نمی‌شوند. */
export function getImageFallbackUrl(url?: string): string {
  return arvanProxyUrl(url);
}

/**
 * تصویر کاور یک پست. اگر پست عکس نداشته باشد، تصویر بندانگشتی اولین ویدیو
 * (مثلاً کاور یوتیوب) استفاده می‌شود.
 */
export function getPostCoverUrl(photo: Pick<PhotoItem, 'imageUrl' | 'videos'>): string {
  if (photo.imageUrl) return photo.imageUrl;
  const firstVideo = photo.videos?.find((video) => video.url);
  return firstVideo ? firstVideo.poster || videoThumbnail(firstVideo.url) || '' : '';
}
