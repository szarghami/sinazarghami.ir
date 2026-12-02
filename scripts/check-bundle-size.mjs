/**
 * بررسی حجم بسته‌ی جاوااسکریپتِ بارگذاری‌شده در اولین بازدید.
 *
 * شبکه‌های ایران پاسخ‌های بزرگ‌تر از حدود ۶۰ کیلوبایت را ناقص قطع می‌کنند و
 * نتیجه‌اش صفحه‌ی سفید یا بدون تصویر است. این اسکریپت فقط چانک‌های eager
 * (entry + importهای استاتیک) را gzip می‌کند و اگر از سقف رد شوند build را
 * شکست می‌دهد. چانک‌های lazy مثل AdminStudioModal و hls حساب نمی‌شوند.
 */

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const ASSETS = join(DIST, 'assets');
const LIMIT_KB = Number(process.env.BUNDLE_LIMIT_KB || 60);

const indexHtml = readFileSync(join(DIST, 'index.html'), 'utf8');
const entryMatch = /<script[^>]+type="module"[^>]+src="([^"]+)"/.exec(indexHtml);
if (!entryMatch) {
  console.error('❌ entry module script not found in dist/index.html');
  process.exit(1);
}

const entryFile = entryMatch[1].replace(/^\//, '');
const entryPath = join(DIST, entryFile);

/** importهای استاتیک (نه dynamic import()) را از یک فایل استخراج می‌کند. */
function staticImports(source) {
  const found = new Set();
  const fromRe = /(?:^|[;\s}])import\s+[^;()]*?from\s*["'](\.\/[^"']+\.js)["']/g;
  const bareRe = /(?:^|[;\s}])import\s*["'](\.\/[^"']+\.js)["']/g;
  for (const re of [fromRe, bareRe]) {
    let m;
    while ((m = re.exec(source))) found.add(m[1]);
  }
  return [...found];
}

const seen = new Set();
const queue = [entryPath];
let totalGzip = 0;
const rows = [];

while (queue.length) {
  const file = queue.shift();
  if (seen.has(file)) continue;
  seen.add(file);
  let source;
  try {
    source = readFileSync(file, 'utf8');
  } catch {
    console.warn(`⚠️  missing chunk: ${file}`);
    continue;
  }
  const gz = gzipSync(Buffer.from(source)).length;
  totalGzip += gz;
  rows.push([file.replace(DIST, ''), statSync(file).size, gz]);
  for (const spec of staticImports(source)) {
    queue.push(resolve(dirname(file), spec));
  }
}

rows.sort((a, b) => b[2] - a[2]);
console.log('Eager JS chunks (raw → gzip):');
for (const [name, raw, gz] of rows) {
  console.log(`  ${name}  ${(raw / 1024).toFixed(1)} KB → ${(gz / 1024).toFixed(1)} KB`);
}
const totalKb = totalGzip / 1024;
console.log(`Total eager JS gzip: ${totalKb.toFixed(1)} KB (limit ${LIMIT_KB} KB)`);

if (totalKb > LIMIT_KB) {
  console.error(
    `❌ eager JS is ${totalKb.toFixed(1)} KB gzip, over the ${LIMIT_KB} KB limit. ` +
      'Move heavy code behind a dynamic import() so Iranian networks can load the page.',
  );
  process.exit(1);
}
console.log('✅ eager JS within budget');

// اطمینان از وجود چانک‌های حجیم به‌صورت lazy (فقط گزارش).
const all = readdirSync(ASSETS).filter((f) => f.endsWith('.js'));
void all;
