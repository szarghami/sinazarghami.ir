/**
 * Build-time prerender for sinazarghami.ir
 *
 * The site is a client-rendered React SPA. Googlebot can execute JavaScript,
 * but it is slow and unreliable, and the raw HTML used to contain nothing but a
 * loading spinner: no heading, no text, no crawlable links. That is why the
 * official site never surfaced for its own brand queries while third-party
 * directories did.
 *
 * This script runs right after `vite build` and writes a real, fully static
 * HTML document for every public route into `dist/`. Each page ships:
 *   - a unique <title>, meta description, canonical and social tags
 *   - a semantic <h1> and the page's actual Persian content
 *   - crawlable <a href> internal links
 *   - page-appropriate JSON-LD structured data
 *
 * The React app still mounts on top of #root and takes over the page, so the
 * static markup is a progressive-enhancement shell rather than a duplicate.
 */

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const SITE = 'https://sinazarghami.ir';

const data = JSON.parse(readFileSync(join(ROOT, 'public', 'site-data.json'), 'utf8'));
const template = readFileSync(join(DIST, 'index.html'), 'utf8');

const profile = data.profile || {};
const aboutBio = data.aboutBio || {};
const navLabels = data.navLabels || {};
const articles = data.articles || [];
const expeditions = data.expeditions || [];
const equipment = data.equipment || [];
const photos = data.photos || [];
const software = data.software || [];
const resume = data.resume || [];
const books = data.books || [];
const homeCategoryCards = data.homeCategoryCards || [];

/* ----------------------------------------------------------------------- */
/* helpers                                                                  */
/* ----------------------------------------------------------------------- */

const esc = (value) =>
  String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

// آدرس هم‌دامنه‌ی آروان برای وقتی که فایل مستقیم (۴۰۳ یا قطعی) باز نشود.
function arvanFallback(url) {
  if (!url) return '';
  const match =
    /^https?:\/\/[^/]*arvanstorage\.ir\/[^/]+\/(.+)$/i.exec(url) ||
    /^https?:\/\/[^/]+\/(?:[^/]+\/)?(media\/.+)$/i.exec(url);
  return match ? `/media/arvan/${match[1].split(/[?#]/)[0]}` : '';
}

/**
 * یک تگ <img> واقعی می‌سازد تا تصویر حتی بدون اجرای React هم دیده شود.
 * data-arvan-fallback به اسکریپت درون index.html اجازه می‌دهد در صورت خطا
 * همان فایل را از مسیر هم‌دامنه‌ی سایت بارگذاری کند.
 */
function img(url, alt, opts = {}) {
  if (!url) return '';
  const fallback = arvanFallback(url);
  const loading = opts.eager
    ? 'loading="eager" fetchpriority="high"'
    : 'loading="lazy"';
  const cls = opts.cls ? ` class="${esc(opts.cls)}"` : '';
  const fallbackAttr = fallback ? ` data-arvan-fallback="${esc(fallback)}"` : '';
  return `<img src="${esc(url)}" alt="${esc(alt)}"${fallbackAttr} ${loading} decoding="async"${cls} />`;
}

// Cloudflare Pages serves `dist/<route>/index.html` at `/<route>/` (and 308s
// `/<route>` to it), so every internal link, canonical and sitemap entry must
// use the trailing-slash form to match what the server actually returns.
const href = (path) => (path === '/' ? '/' : `/${String(path).replace(/^\/+|\/+$/g, '')}/`);

/** Jalali (Persian calendar) date string such as ۱۴۰۳/۱۱/۱۵ -> ISO 8601. */
function jalaliToIso(value) {
  const digits = String(value || '').replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
  const match = digits.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})/);
  if (!match) return undefined;
  const [jy, jm, jd] = match.slice(1).map(Number);
  // Standard Jalali -> Gregorian conversion.
  let gy = jy > 979 ? 1600 : 621;
  const jy2 = jy - (jy > 979 ? 979 : 0) + (jy > 979 ? 0 : 0);
  let days =
    365 * jy2 +
    Math.floor(jy2 / 33) * 8 +
    Math.floor(((jy2 % 33) + 3) / 4) +
    78 +
    jd +
    (jm < 7 ? (jm - 1) * 31 : (jm - 7) * 30 + 186);
  gy += 400 * Math.floor(days / 146097);
  days %= 146097;
  if (days > 36524) {
    gy += 100 * Math.floor(--days / 36524);
    days %= 36524;
    if (days >= 365) days++;
  }
  gy += 4 * Math.floor(days / 1461);
  days %= 1461;
  if (days > 365) {
    gy += Math.floor((days - 1) / 365);
    days = (days - 1) % 365;
  }
  let gd = days + 1;
  const leap = (gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0;
  const monthDays = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let gm = 0;
  while (gm < 12 && gd > monthDays[gm]) {
    gd -= monthDays[gm];
    gm++;
  }
  const iso = `${gy}-${String(gm + 1).padStart(2, '0')}-${String(gd).padStart(2, '0')}`;
  return `${iso}T00:00:00+03:30`;
}

function paragraphs(text) {
  return String(text || '')
    .split('\n\n')
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      if (block.startsWith('### ')) return `<h3>${esc(block.slice(4))}</h3>`;
      if (block.startsWith('## ')) return `<h2>${esc(block.slice(3))}</h2>`;
      return `<p>${esc(block)}</p>`;
    })
    .join('\n');
}

const NAV = [
  ['/', 'صفحه اصلی', 'home'],
  ['/portfolio', 'نمونه‌کارها', 'portfolio'],
  ['/trips', 'سفر و تورها', 'trips'],
  ['/gear', 'تجهیزات', 'gear'],
  ['/articles', 'مقالات', 'articles'],
  ['/resume', 'رزومه', 'resume'],
  ['/about', 'درباره من', 'about'],
];

function navHtml(active) {
  const links = NAV.map(
    ([path, label, key]) =>
      `<a href="${href(path)}"${key === active ? ' aria-current="page"' : ''}>${esc(label)}</a>`,
  ).join('');
  return `<header class="ssr-nav">
  <a class="ssr-brand" href="/">${esc(profile.nameFa || 'سینا ضرغامی')}</a>
  <nav>${links}<a class="ssr-cta" href="${href('/order')}">ثبت پروژه</a></nav>
</header>`;
}

function footerHtml() {
  const links = NAV.map(([path, label]) => `<a href="${href(path)}">${esc(label)}</a>`).join('');
  return `<footer class="ssr-footer">
  <p><strong>${esc(profile.nameFa || 'سینا ضرغامی')}</strong> — ${esc(profile.taglineFa || '')}</p>
  <nav>${links}</nav>
  <p class="ssr-contact">
    <a href="tel:${esc(profile.phone || '')}">${esc(profile.phone || '')}</a> ·
    <a href="mailto:${esc(profile.email || '')}">${esc(profile.email || '')}</a> ·
    <a href="${esc(profile.instagram || 'https://www.instagram.com/sina.zarghami')}" rel="noopener">اینستاگرام</a> ·
    <a href="${esc(profile.telegram || 'https://t.me/sina_zarghami')}" rel="noopener">تلگرام</a>
  </p>
</footer>`;
}

const STYLE = `<style>
  .ssr-shell{max-width:1080px;margin:0 auto;padding:0 20px;font-family:Vazirmatn,system-ui,sans-serif;color:#1c1917;line-height:1.9}
  .ssr-nav{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;padding:18px 0;border-bottom:1px solid #e7e5e4}
  .ssr-nav nav{display:flex;flex-wrap:wrap;gap:16px;font-size:14px}
  .ssr-nav a{color:#44403c;text-decoration:none}
  .ssr-nav a:hover{color:#b45309}
  .ssr-brand{font-weight:800;font-size:18px;color:#1c1917}
  .ssr-cta{background:#d97706;color:#fff !important;padding:6px 12px;border-radius:8px;font-weight:700}
  main.ssr-main{padding:32px 0 48px}
  h1{font-size:30px;line-height:1.35;margin:0 0 12px}
  h2{font-size:20px;margin:28px 0 10px}
  h3{font-size:16px;margin:20px 0 8px}
  p{margin:0 0 12px;color:#3f3f46}
  .ssr-lead{font-size:17px;color:#292524}
  .ssr-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:16px;margin:16px 0}
  .ssr-card{border:1px solid #e7e5e4;border-radius:12px;padding:14px 16px;background:#fff}
  .ssr-card img{display:block;width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:8px;margin-bottom:10px;background:#f5f5f4}
  .ssr-card h3{margin-top:0}
  .ssr-hero{margin:0 0 20px}
  .ssr-hero img{display:block;width:100%;max-height:460px;object-fit:cover;border-radius:16px;background:#f5f5f4}
  .ssr-card a{color:#b45309;text-decoration:none;font-weight:700}
  .ssr-list{padding-inline-start:18px}
  .ssr-list li{margin-bottom:8px;color:#3f3f46}
  .ssr-list li img{display:block;max-width:180px;border-radius:8px;margin-bottom:6px;background:#f5f5f4}
  .ssr-footer{border-top:1px solid #e7e5e4;padding:24px 0 40px;font-size:13px;color:#57534e}
  .ssr-footer nav{display:flex;flex-wrap:wrap;gap:14px;margin:10px 0}
  .ssr-footer a{color:#57534e;text-decoration:none}
  .ssr-footer a:hover{color:#b45309}
  .ssr-contact{font-family:monospace;direction:ltr;text-align:start}
</style>`;

/* ----------------------------------------------------------------------- */
/* page rendering                                                           */
/* ----------------------------------------------------------------------- */

function page({ route, title, description, body, jsonLd, robots }) {
  const canonical = `${SITE}${href(route)}`;
  const ogImage = `${SITE}${photos[0]?.imageUrl || '/favicon.svg'}`;
  let html = template;

  html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(title)}</title>`);
  html = html.replace(
    /<meta name="description" content="[\s\S]*?"\s*\/>/,
    `<meta name="description" content="${esc(description)}" />`,
  );
  html = html.replace(
    /<link rel="canonical" href="[^"]*"\s*\/>/,
    `<link rel="canonical" href="${canonical}" />`,
  );
  html = html.replace(/<meta property="og:title" content="[^"]*"\s*\/>/, `<meta property="og:title" content="${esc(title)}" />`);
  html = html.replace(/<meta property="og:description" content="[^"]*"\s*\/>/, `<meta property="og:description" content="${esc(description)}" />`);
  html = html.replace(/<meta property="og:url" content="[^"]*"\s*\/>/, `<meta property="og:url" content="${canonical}" />`);
  html = html.replace(/<meta name="twitter:title" content="[^"]*"\s*\/>/, `<meta name="twitter:title" content="${esc(title)}" />`);
  html = html.replace(/<meta name="twitter:description" content="[^"]*"\s*\/>/, `<meta name="twitter:description" content="${esc(description)}" />`);

  const extra = [
    `<meta name="robots" content="${robots || 'index,follow,max-image-preview:large,max-snippet:-1'}" />`,
    `<meta property="og:image" content="${esc(ogImage)}" />`,
    `<meta name="twitter:image" content="${esc(ogImage)}" />`,
    `<meta name="theme-color" content="#d97706" />`,
    jsonLd ? `<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>` : '',
  ]
    .filter(Boolean)
    .join('\n    ');

  html = html.replace('</head>', `    ${extra}\n    ${STYLE}\n  </head>`);

  const shell = `<div class="ssr-shell">
${navHtml(route === '/' ? 'home' : route.replace(/^\//, '').split('/')[0])}
<main class="ssr-main">
${body}
</main>
${footerHtml()}
</div>`;

  html = replaceRoot(html, shell);
  return html;
}

/** Replace the inner HTML of <div id="root"> using a balanced-tag scan. */
function replaceRoot(html, inner) {
  const openTag = '<div id="root">';
  const start = html.indexOf(openTag);
  if (start === -1) throw new Error('Could not find <div id="root"> in built index.html');
  const contentStart = start + openTag.length;
  let depth = 1;
  let index = contentStart;
  const token = /<\/?div\b/gi;
  token.lastIndex = contentStart;
  let match;
  while ((match = token.exec(html))) {
    if (match[0].startsWith('</')) {
      depth--;
      if (depth === 0) {
        return html.slice(0, contentStart) + inner + html.slice(match.index);
      }
    } else {
      depth++;
    }
  }
  throw new Error('Unbalanced <div id="root"> in built index.html');
}

function write(route, html) {
  const dir = route === '/' ? DIST : join(DIST, route.replace(/^\//, ''));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.html'), html, 'utf8');
}

/* ----------------------------------------------------------------------- */
/* routes                                                                   */
/* ----------------------------------------------------------------------- */

const personLd = {
  '@context': 'https://schema.org',
  '@type': 'Person',
  '@id': `${SITE}/#person`,
  name: 'Sina Zarghami',
  alternateName: ['سینا ضرغامی', 'Sina Zarghami'],
  url: SITE,
  image: `${SITE}${photos[0]?.imageUrl || '/favicon.svg'}`,
  jobTitle: ['عکاس', 'فیلمبردار', 'راهنمای سفر', 'توسعه‌دهنده نرم‌افزار', 'مدرس'],
  description: profile.aboutFa,
  knowsAbout: ['عکاسی منظره', 'عکاسی صنعتی', 'فیلمبرداری تبلیغاتی', 'عکاسی نجومی', 'توسعه وب', 'اکوتوریسم'],
  address: { '@type': 'PostalAddress', addressLocality: 'تهران', addressCountry: 'IR' },
  telephone: profile.phone,
  email: profile.email,
  sameAs: [profile.instagram, profile.telegram, profile.linkedin, profile.github, profile.youtube].filter(Boolean),
};

const websiteLd = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  '@id': `${SITE}/#website`,
  url: SITE,
  name: 'سینا ضرغامی | Sina Zarghami',
  inLanguage: 'fa-IR',
  publisher: { '@id': `${SITE}/#person` },
};

/* --- home --------------------------------------------------------------- */
{
  const cards = homeCategoryCards
    .map(
      (c) => `<div class="ssr-card"><h3>${esc(c.titleFa)}</h3><p>${esc(c.subtitleFa || '')}</p><a href="${href(c.targetPath || '/')}">مشاهده</a></div>`,
    )
    .join('');
  const heroPhoto = photos.find((p) => p.featured) || photos[0];
  const hero = heroPhoto
    ? `<figure class="ssr-hero">${img(heroPhoto.imageUrl, heroPhoto.titleFa || 'نمونه‌کار سینا ضرغامی', { eager: true })}</figure>`
    : '';
  const photoGrid = photos
    .slice(0, 6)
    .map(
      (p) => `<a class="ssr-card" href="${href('/portfolio')}">${img(p.imageUrl, p.titleFa || 'نمونه‌کار')}<h3>${esc(p.titleFa)}</h3><p>${esc(p.locationFa || '')}</p></a>`,
    )
    .join('');
  const latestArticles = articles
    .slice(0, 5)
    .map((a) => `<li><a href="${href(`/articles/${a.slug}`)}">${esc(a.titleFa)}</a> — ${esc(a.excerptFa || '')}</li>`)
    .join('');
  const trips = expeditions
    .map((e) => `<li><strong>${esc(e.titleFa)}</strong> — ${esc(e.locationFa || '')}</li>`)
    .join('');
  const tools = software.map((s) => `<li><strong>${esc(s.title)}</strong> — ${esc(s.taglineFa || '')}</li>`).join('');

  const body = `
<h1>سینا ضرغامی؛ عکاس، فیلمبردار، راهنمای سفر و توسعه‌دهنده نرم‌افزار</h1>
${hero}
<p class="ssr-lead">${esc(profile.aboutFa)}</p>
<p>${esc(profile.taglineFa)} — ${esc(profile.locationFa || 'تهران و سراسر ایران')}.</p>
${photoGrid ? `<h2>نمونه‌کارهای منتخب</h2>\n<div class="ssr-grid">${photoGrid}</div>` : ''}
<h2>دسته‌بندی‌های اصلی</h2>
<div class="ssr-grid">${cards}</div>
<h2>آخرین مقالات و آموزش‌ها</h2>
<ul class="ssr-list">${latestArticles}</ul>
<h2>سفرها و مسترکلاس‌ها</h2>
<ul class="ssr-list">${trips}</ul>
<h2>پروژه‌های نرم‌افزاری</h2>
<ul class="ssr-list">${tools}</ul>
<p><a href="${href('/order')}">درخواست استعلام پروژه عکاسی یا فیلمبرداری</a></p>`;

  write(
    '/',
    page({
      route: '/',
      title: 'سینا ضرغامی | عکاس، فیلمبردار، راهنمای سفر و توسعه‌دهنده',
      description:
        'سایت رسمی سینا ضرغامی؛ عکاس منظره و صنعتی، فیلمبردار تبلیغاتی، راهنمای تور و توسعه‌دهنده نرم‌افزار در تهران. نمونه‌کارها، سفرنامه‌ها، تجهیزات و آموزش‌های تخصصی.',
      body,
      jsonLd: { '@context': 'https://schema.org', '@graph': [personLd, websiteLd] },
    }),
  );
}

/* --- portfolio ---------------------------------------------------------- */
{
  const items = photos
    .map(
      (p) => `<article class="ssr-card">
  ${img(p.imageUrl, p.titleFa || 'نمونه‌کار')}
  <h3>${esc(p.titleFa)}</h3>
  <p>${esc(p.descriptionFa || '')}</p>
  <p>${esc(p.locationFa || '')} ${p.year ? `· ${esc(p.year)}` : ''}</p>
</article>`,
    )
    .join('');
  const body = `
<h1>نمونه‌کارهای عکاسی و فیلمبرداری سینا ضرغامی</h1>
<p class="ssr-lead">مجموعه‌ای از پروژه‌های عکاسی منظره، هوایی و صنعتی، فیلمبرداری تبلیغاتی و مستندسازی که توسط سینا ضرغامی در سراسر ایران اجرا شده است.</p>
<div class="ssr-grid">${items}</div>
<p><a href="${href('/order')}">استعلام پروژه عکاسی یا فیلمبرداری</a> · <a href="${href('/articles')}">مطالعه آموزش‌های تخصصی</a></p>`;
  write(
    '/portfolio',
    page({
      route: '/portfolio',
      title: 'نمونه‌کارهای عکاسی و فیلمبرداری | سینا ضرغامی',
      description:
        'نمونه‌کارهای عکاسی منظره، هوایی و صنعتی و فیلمبرداری تبلیغاتی سینا ضرغامی؛ پروژه‌های اجراشده در کویر لوت، زاگرس، جزایر خلیج فارس و استودیو صنعتی.',
      body,
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: 'نمونه‌کارهای سینا ضرغامی',
        about: { '@id': `${SITE}/#person` },
      },
    }),
  );
}

/* --- trips -------------------------------------------------------------- */
{
  const items = expeditions
    .map(
      (e) => `<article class="ssr-card">
  ${img(e.coverImage, e.titleFa || 'سفر')}
  <h3>${esc(e.titleFa)}</h3>
  <p>${esc(e.descriptionFa || '')}</p>
  <p>${esc(e.locationFa || '')}${e.durationFa ? ` · ${esc(e.durationFa)}` : ''}${e.seasonFa ? ` · ${esc(e.seasonFa)}` : ''}</p>
</article>`,
    )
    .join('');
  const body = `
<h1>سفرها، تورها و مسترکلاس‌های عکاسی سینا ضرغامی</h1>
<p class="ssr-lead">سفرهای اکتشافی و کارگاه‌های میدانی عکاسی در بکرترین اقلیم‌های ایران؛ از کویر لوت و ریگ یلان تا جزایر هرمز و قشم و رشته‌کوه البرز.</p>
<div class="ssr-grid">${items}</div>
<p><a href="${href('/order')}">رزرو یا استعلام سفر و تور عکاسی</a></p>`;
  write(
    '/trips',
    page({
      route: '/trips',
      title: 'سفرنامه‌ها، تورها و مسترکلاس عکاسی | سینا ضرغامی',
      description:
        'تورهای عکاسی و سفرهای اکتشافی سینا ضرغامی در کویر لوت، جزایر هرمز و قشم و البرز؛ همراه با مسترکلاس عکاسی نجومی و منظره.',
      body,
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: 'سفرها و تورهای عکاسی',
        itemListElement: expeditions.map((e, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name: e.titleFa,
        })),
      },
    }),
  );
}

/* --- gear --------------------------------------------------------------- */
{
  const groups = new Map();
  for (const item of equipment) {
    const label = item.categoryLabelFa || item.category || 'سایر';
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(item);
  }
  const sections = [...groups.entries()]
    .map(
      ([label, items]) => `<h2>${esc(label)}</h2>
<ul class="ssr-list">${items
        .map((i) => `<li><strong>${esc(i.name)}</strong>${i.specs ? ` — ${esc(i.specs)}` : ''}</li>`)
        .join('')}</ul>`,
    )
    .join('');
  const body = `
<h1>تجهیزات و جعبه‌ابزار تولید سینا ضرغامی</h1>
<p class="ssr-lead">فهرست کامل دوربین‌ها، لنزها، سیستم‌های نورپردازی، تجهیزات صدا و حرکت که در پروژه‌های عکاسی و فیلمبرداری استفاده می‌شوند.</p>
${sections}`;
  write(
    '/gear',
    page({
      route: '/gear',
      title: 'تجهیزات عکاسی و فیلمبرداری | سینا ضرغامی',
      description:
        'دوربین‌ها، لنزها، نورپردازی و تجهیزات صدا و حرکت مورد استفاده در پروژه‌های عکاسی و فیلمبرداری سینا ضرغامی.',
      body,
    }),
  );
}

/* --- articles index ----------------------------------------------------- */
{
  const items = articles
    .map(
      (a) => `<article class="ssr-card">
  ${img(a.coverImage || a.coverUrl, a.titleFa || 'مقاله')}
  <h3><a href="${href(`/articles/${a.slug}`)}">${esc(a.titleFa)}</a></h3>
  <p>${esc(a.excerptFa || '')}</p>
  <p>${esc(a.categoryFa || '')}${a.publishedAt ? ` · ${esc(a.publishedAt)}` : ''}</p>
</article>`,
    )
    .join('');
  const body = `
<h1>مقالات و آموزش‌های عکاسی و فیلمبرداری</h1>
<p class="ssr-lead">یادداشت‌های فنی و تجربه‌های میدانی سینا ضرغامی درباره رینگ معکوس و هایپرمکرو، عکاسی نجومی کویر لوت و نورپردازی صنعتی.</p>
<div class="ssr-grid">${items}</div>`;
  write(
    '/articles',
    page({
      route: '/articles',
      title: 'مقالات و آموزش عکاسی و فیلمبرداری | سینا ضرغامی',
      description:
        'آموزش‌ها و یادداشت‌های تخصصی عکاسی هایپرمکرو، عکاسی نجومی و نورپردازی صنعتی به قلم سینا ضرغامی.',
      body,
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'Blog',
        name: 'مقالات سینا ضرغامی',
        inLanguage: 'fa-IR',
      },
    }),
  );
}

/* --- individual articles ------------------------------------------------ */
for (const article of articles) {
  const route = `/articles/${article.slug}`;
  const title = article.titleFa;
  const summary = article.excerptFa || article.summaryFa || '';
  const iso = jalaliToIso(article.publishedAt);
  const body = `
<article>
<h1>${esc(title)}</h1>
${img(article.coverImage || article.coverUrl, title, { eager: true })}
<p class="ssr-lead">${esc(summary)}</p>
<p><a href="${href('/articles')}">بازگشت به فهرست مقالات</a>${article.categoryFa ? ` · ${esc(article.categoryFa)}` : ''}${article.publishedAt ? ` · ${esc(article.publishedAt)}` : ''}</p>
${paragraphs(article.contentFa)}
<p><a href="${href('/order')}">درخواست اجرای پروژه با این استاندارد</a></p>
</article>`;
  write(
    route,
    page({
      route,
      title: `${title} | سینا ضرغامی`,
      description: summary.slice(0, 300),
      body,
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'BlogPosting',
        headline: title,
        description: summary,
        inLanguage: 'fa-IR',
        ...(iso ? { datePublished: iso, dateModified: iso } : {}),
        author: { '@type': 'Person', name: 'سینا ضرغامی', url: SITE },
        publisher: { '@id': `${SITE}/#person` },
        mainEntityOfPage: { '@type': 'WebPage', '@id': `${SITE}${href(route)}` },
      },
    }),
  );
}

/* --- resume ------------------------------------------------------------- */
{
  const works = resume
    .map(
      (r) => `<li><strong>${esc(r.titleFa)}</strong> — ${esc(r.organizationFa || '')}${r.period ? ` (${esc(r.period)})` : ''}<br />${esc(r.descriptionFa || '')}</li>`,
    )
    .join('');
  const bookItems = books
    .map((b) => `<li>${img(b.coverImage, b.titleFa || 'کتاب')}<strong>${esc(b.titleFa)}</strong> — ${esc(b.subtitleFa || '')} ${b.statusFa ? `(${esc(b.statusFa)})` : ''}</li>`)
    .join('');
  const body = `
<h1>رزومه، افتخارات و کتاب‌های سینا ضرغامی</h1>
<p class="ssr-lead">سابقه تدریس، پروژه‌های اجراشده و کتاب‌های منتشرشده در حوزه عکاسی، فیلمبرداری و تولید محتوای تصویری.</p>
<h2>سوابق حرفه‌ای</h2>
<ul class="ssr-list">${works}</ul>
<h2>کتاب‌ها</h2>
<ul class="ssr-list">${bookItems}</ul>`;
  write(
    '/resume',
    page({
      route: '/resume',
      title: 'رزومه، افتخارات و کتاب‌ها | سینا ضرغامی',
      description:
        'رزومه حرفه‌ای سینا ضرغامی؛ تدریس عکاسی و فیلمبرداری در مجتمع فنی تهران، پروژه‌های صنعتی و کتاب عکاسی هایپرمکرو حشرات.',
      body,
    }),
  );
}

/* --- about -------------------------------------------------------------- */
{
  const specialties = (aboutBio.specialtiesFa || [])
    .map((s) => `<li>${esc(s)}</li>`)
    .join('');
  const body = `
<h1>درباره سینا ضرغامی</h1>
<p class="ssr-lead">${esc(aboutBio.headlineFa || '')}</p>
${paragraphs(aboutBio.storyFa)}
${aboutBio.philosophyFa ? `<h2>فلسفه کاری</h2>${paragraphs(aboutBio.philosophyFa)}` : ''}
${specialties ? `<h2>تخصص‌ها</h2><ul class="ssr-list">${specialties}</ul>` : ''}
<p><a href="${href('/portfolio')}">مشاهده نمونه‌کارها</a> · <a href="${href('/order')}">تماس و استعلام پروژه</a></p>`;
  write(
    '/about',
    page({
      route: '/about',
      title: 'درباره سینا ضرغامی | عکاس، فیلمبردار و مدرس',
      description:
        'درباره سینا ضرغامی؛ بیش از یک دهه عکاسی و فیلمبرداری در اقلیم‌های ایران، تدریس هنر دیدن و توسعه نرم‌افزار.',
      body,
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'AboutPage',
        mainEntity: { '@id': `${SITE}/#person` },
      },
    }),
  );
}

/* --- order -------------------------------------------------------------- */
{
  const body = `
<h1>ثبت سفارش و استعلام پروژه عکاسی و فیلمبرداری</h1>
<p class="ssr-lead">برای سفارش عکاسی صنعتی و محصول، فیلمبرداری تبلیغاتی، تیزر و پوشش رویداد، یا رزرو تور و مسترکلاس عکاسی با استودیو سینا ضرغامی تماس بگیرید.</p>
<h2>راه‌های ارتباط مستقیم</h2>
<ul class="ssr-list">
  <li>تلفن: <a href="tel:${esc(profile.phone || '')}">${esc(profile.phone || '')}</a></li>
  <li>ایمیل: <a href="mailto:${esc(profile.email || '')}">${esc(profile.email || '')}</a></li>
  <li>تلگرام: <a href="${esc(profile.telegram || 'https://t.me/sina_zarghami')}" rel="noopener">@sina_zarghami</a></li>
  <li>اینستاگرام: <a href="${esc(profile.instagram || 'https://www.instagram.com/sina.zarghami')}" rel="noopener">@sina.zarghami</a></li>
</ul>
<p>${esc(profile.locationFa || 'تهران و سراسر ایران')}</p>`;
  write(
    '/order',
    page({
      route: '/order',
      title: 'ثبت سفارش و استعلام پروژه | سینا ضرغامی',
      description:
        'سفارش عکاسی صنعتی و محصول، فیلمبرداری تبلیغاتی و تیزر، پوشش رویداد و رزرو تور عکاسی از استودیو سینا ضرغامی در تهران.',
      body,
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'ContactPage',
        mainEntity: { '@id': `${SITE}/#person` },
      },
    }),
  );
}

/* ----------------------------------------------------------------------- */
/* sitemap                                                                  */
/* ----------------------------------------------------------------------- */

{
  const today = new Date().toISOString().slice(0, 10);
  const urls = [
    ['/', '1.0'],
    ['/portfolio', '0.9'],
    ['/trips', '0.8'],
    ['/articles', '0.8'],
    ['/gear', '0.7'],
    ['/about', '0.7'],
    ['/resume', '0.6'],
    ['/order', '0.6'],
    ...articles.map((a) => [`/articles/${a.slug}`, '0.7']),
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    ([path, priority]) =>
      `  <url><loc>${SITE}${href(path)}</loc><lastmod>${today}</lastmod><priority>${priority}</priority></url>`,
  )
  .join('\n')}
</urlset>
`;
  writeFileSync(join(DIST, 'sitemap.xml'), xml, 'utf8');
}

console.log(`Prerendered ${1 + 7 + articles.length} routes + sitemap into dist/`);
