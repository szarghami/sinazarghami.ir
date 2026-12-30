import { json, requireAdmin, type Env } from '../_shared/runtime';

interface Context { request: Request; env: Env }
interface VehicleRepairEntry {
  id: string;
  date: string;
  odometer: string;
  category: 'PM' | 'Corrective' | 'Upgrade';
  system: string;
  operation: string;
  brand: string;
  partNumber: string;
  country: string;
  serialNumber: string;
  adhesive: string;
  lubricant: string;
  supplier: string;
  invoice: string;
  price: string;
  nextService: string;
  notes: string;
}

const STORAGE_KEY = 'admin:vehicle-repair-log:v1';
const TEXT_FIELDS = ['id', 'date', 'odometer', 'system', 'operation', 'brand', 'partNumber', 'country', 'serialNumber', 'adhesive', 'lubricant', 'supplier', 'invoice', 'price', 'nextService', 'notes'] as const;
const MAX_ENTRIES = 500;
const MAX_TEXT_LENGTH = 2000;

function isEntry(value: unknown): value is VehicleRepairEntry {
  if (!value || typeof value !== 'object') return false;
  const entry = value as Record<string, unknown>;
  if (!['PM', 'Corrective', 'Upgrade'].includes(String(entry.category))) return false;
  return TEXT_FIELDS.every((field) => typeof entry[field] === 'string' && (entry[field] as string).length <= MAX_TEXT_LENGTH);
}

export async function onRequestGet({ request, env }: Context): Promise<Response> {
  if (!await requireAdmin(request, env)) return json({ success: false, error: 'Unauthorized' }, 401);
  if (!env.ADMIN_KV) return json({ success: false, error: 'ذخیره‌سازی ابری ADMIN_KV روی سرور فعال نیست.' }, 503);
  try {
    const raw = await env.ADMIN_KV.get(STORAGE_KEY);
    const entries: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(entries) || entries.some((entry) => !isEntry(entry))) throw new Error('Stored vehicle log is invalid.');
    return json({ success: true, entries });
  } catch {
    return json({ success: false, error: 'خواندن دفترچه تعمیرات از فضای ابری ناموفق بود.' }, 500);
  }
}

export async function onRequestPost({ request, env }: Context): Promise<Response> {
  if (!await requireAdmin(request, env)) return json({ success: false, error: 'Unauthorized' }, 401);
  if (!env.ADMIN_KV) return json({ success: false, error: 'ذخیره‌سازی ابری ADMIN_KV روی سرور فعال نیست.' }, 503);
  let body: { entries?: unknown };
  try { body = await request.json() as typeof body; } catch { return json({ success: false, error: 'Invalid JSON' }, 400); }
  if (!Array.isArray(body.entries) || body.entries.length > MAX_ENTRIES || body.entries.some((entry) => !isEntry(entry))) {
    return json({ success: false, error: 'اطلاعات دفترچه معتبر نیست یا تعداد سوابق از حد مجاز بیشتر است.' }, 400);
  }
  try {
    await env.ADMIN_KV.put(STORAGE_KEY, JSON.stringify(body.entries));
    return json({ success: true });
  } catch {
    return json({ success: false, error: 'ذخیره دفترچه در فضای ابری ناموفق بود.' }, 500);
  }
}
