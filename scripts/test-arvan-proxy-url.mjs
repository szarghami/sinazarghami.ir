/**
 * تست تبدیل آدرس عمومی آروان به مسیر هم‌دامنه‌ی سایت (/media/arvan/...).
 * این مسیر فالبک است تا حتی وقتی فایل مستقیم آروان باز نمی‌شود، تصویر
 * از دامنه‌ی خود سایت با امضای سرور بارگذاری شود.
 */

import { arvanProxyUrl } from '../src/utils/arvanUrl.ts';

let failures = 0;
function check(name, actual, expected) {
  if (actual === expected) {
    console.log(`ok   ${name}`);
    return;
  }
  failures += 1;
  console.error(`FAIL ${name}\n  expected: ${expected}\n  actual:   ${actual}`);
}

check(
  'public arvan url',
  arvanProxyUrl('https://s3.ir-thr-at1.arvanstorage.ir/sinazarghamimedia/media/2026/01/a.webp'),
  '/media/arvan/media/2026/01/a.webp',
);

check(
  'arvan subdomain url',
  arvanProxyUrl('https://bucket.s3.ir-thr-at1.arvanstorage.ir/sinazarghamimedia/media/x/y.jpg'),
  '/media/arvan/media/x/y.jpg',
);

check(
  'query string stripped',
  arvanProxyUrl('https://s3.ir-thr-at1.arvanstorage.ir/b/media/a.webp?v=2#x'),
  '/media/arvan/media/a.webp',
);

check(
  'already proxied kept as-is',
  arvanProxyUrl('/media/arvan/media/a.webp'),
  '/media/arvan/media/a.webp',
);

check(
  'legacy site path kept as-is',
  arvanProxyUrl('/media/legacy/a.webp'),
  '/media/legacy/a.webp',
);

check(
  'foreign url untouched',
  arvanProxyUrl('https://example.com/a.jpg'),
  'https://example.com/a.jpg',
);

check('empty url', arvanProxyUrl(''), '');
check('undefined url', arvanProxyUrl(undefined), '');
check('whitespace trimmed', arvanProxyUrl('  https://example.com/a.jpg  '), 'https://example.com/a.jpg');

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log('\nAll Arvan proxy URL checks passed.');
