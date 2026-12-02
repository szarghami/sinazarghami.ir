/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { lazy, Suspense, useState, useEffect, useCallback } from 'react';
import { Language, PhotoItem, SiteContent } from './types';
import {
  loadSiteContent,
  saveDraft,
  fetchRemoteSiteData,
} from './utils/storage';
import { Navbar } from './components/Navbar';
import { Hero } from './components/Hero';
import { HomeCategoryCards } from './components/HomeCategoryCards';
import { HomeFeaturedWorks } from './components/HomeFeaturedWorks';
import { SoftwareShowcase } from './components/SoftwareShowcase';
import { Footer } from './components/Footer';

// صفحات غیر از صفحه‌ی اصلی فقط هنگام باز شدن مسیرشان دانلود می‌شوند تا حجم بارگذاری
// اولیه کم بماند. روی شبکه‌ی ایران هر پاسخ بزرگ‌تر از حدود ۶۰ کیلوبایت قطع می‌شود،
// پس کوچک نگه داشتن تک‌تک فایل‌ها برای بالا آمدن سایت حیاتی است.
const PhotographyGallery = lazy(() =>
  import('./components/PhotographyGallery').then((module) => ({ default: module.PhotographyGallery })),
);
const GearLockerSection = lazy(() =>
  import('./components/GearLockerSection').then((module) => ({ default: module.GearLockerSection })),
);
const ExpeditionsSection = lazy(() =>
  import('./components/ExpeditionsSection').then((module) => ({ default: module.ExpeditionsSection })),
);
const ProductionServices = lazy(() =>
  import('./components/ProductionServices').then((module) => ({ default: module.ProductionServices })),
);
const ResumeBooksSection = lazy(() =>
  import('./components/ResumeBooksSection').then((module) => ({ default: module.ResumeBooksSection })),
);
const ArticlesSection = lazy(() =>
  import('./components/ArticlesSection').then((module) => ({ default: module.ArticlesSection })),
);
const AboutPage = lazy(() =>
  import('./components/AboutPage').then((module) => ({ default: module.AboutPage })),
);
const DynamicFilterArchive = lazy(() =>
  import('./components/DynamicFilterArchive').then((module) => ({ default: module.DynamicFilterArchive })),
);
const NotFoundPage = lazy(() =>
  import('./components/NotFoundPage').then((module) => ({ default: module.NotFoundPage })),
);
const PrintShopModal = lazy(() =>
  import('./components/PrintShopModal').then((module) => ({ default: module.PrintShopModal })),
);
const SeoDocumentationModal = lazy(() =>
  import('./components/SeoDocumentationModal').then((module) => ({ default: module.SeoDocumentationModal })),
);

// پنل مدیریت فقط وقتی باز می‌شود دانلود می‌شود تا حجم بارگذاری اولیه‌ی سایت کم بماند.
const AdminStudioModal = lazy(() =>
  import('./components/AdminStudioModal').then((module) => ({ default: module.AdminStudioModal })),
);

const KNOWN_PATHS = new Set([
  '/',
  '/portfolio',
  '/trips',
  '/gear',
  '/articles',
  '/resume',
  '/about',
  '/order',
  '/filter',
  '/studio',
]);

const LEGACY_REDIRECTS: Record<string, string> = {
  '/expeditions': '/trips',
  '/commercial': '/portfolio',
  '/prints': '/portfolio',
  '/works': '/portfolio',
};

export default function App() {
  const [language, setLanguage] = useState<Language>('fa');
  const [content, setContent] = useState<SiteContent>(() => loadSiteContent());

  // سیستم مسیریابی چندصفحه‌ای واقعی مبتنی بر History API
  const [currentPath, setCurrentPath] = useState<string>(() => {
    const path = window.location.pathname + window.location.search;
    return path && path !== '' ? path : '/';
  });

  // Modal states
  const [selectedPrintPhoto, setSelectedPrintPhoto] = useState<PhotoItem | null>(null);
  const [isAdminOpen, setIsAdminOpen] = useState(false);
  const [isSeoOpen, setIsSeoOpen] = useState(false);

  // مدیریت رویداد popstate مرورگر جهت ناوبری Back و Forward
  useEffect(() => {
    const handlePopState = () => {
      setCurrentPath(window.location.pathname + window.location.search || '/');
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // تابع انتقال به صفحه جدید با اسکرول به بالا
  const navigateTo = (path: string) => {
    window.history.pushState({}, '', path);
    setCurrentPath(path);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // مسیرهای قدیمی و میان‌بر #admin
  useEffect(() => {
    const pathOnly = window.location.pathname.replace(/\/+$/, '') || '/';
    const redirect = LEGACY_REDIRECTS[pathOnly];
    if (redirect) {
      window.history.replaceState({}, '', redirect);
      setCurrentPath(redirect);
      return;
    }
    // آدرس‌های قدیمی مقاله با پارامتر ?slug= به مسیر تمیز /articles/<slug> هدایت می‌شوند.
    if (pathOnly === '/articles') {
      const legacySlug = new URLSearchParams(window.location.search).get('slug');
      if (legacySlug) {
        const clean = `/articles/${encodeURIComponent(legacySlug)}`;
        window.history.replaceState({}, '', clean);
        setCurrentPath(clean);
        return;
      }
    }
    if (window.location.hash === '#admin') {
      setIsAdminOpen(true);
    }
  }, []);

  // صفحه اختصاصی پنل مدیریت
  useEffect(() => {
    if (currentPath.split('?')[0] === '/studio') setIsAdminOpen(true);
  }, [currentPath]);

  // دریافت اطلاعات هماهنگ‌شده از سرور؛ بعد از اولین رنگ‌آمیزی اجرا می‌شود تا با
  // بارگذاری تصویر شاخص و اسکریپت‌ها رقابت نکند. داده‌ی اولیه از قبل رندر شده است.
  useEffect(() => {
    let cancelled = false;
    const refresh = () => {
      void fetchRemoteSiteData().then((remoteData) => {
        if (!cancelled && remoteData) setContent(remoteData);
      });
    };
    const hasIdle = typeof window.requestIdleCallback === 'function';
    const handle = hasIdle ? window.requestIdleCallback(refresh, { timeout: 2500 }) : window.setTimeout(refresh, 1200);
    let lastRefresh = Date.now();
    const refreshOnFocus = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastRefresh < 30_000) return;
      lastRefresh = Date.now();
      refresh();
    };
    window.addEventListener('focus', refreshOnFocus);
    document.addEventListener('visibilitychange', refreshOnFocus);
    return () => {
      cancelled = true;
      if (hasIdle) window.cancelIdleCallback(handle);
      else window.clearTimeout(handle);
      window.removeEventListener('focus', refreshOnFocus);
      document.removeEventListener('visibilitychange', refreshOnFocus);
    };
  }, []);

  // بروزرسانی تایتل تب مرورگر و صفات lang / dir
  useEffect(() => {
    const isFa = language === 'fa';
    document.documentElement.lang = isFa ? 'fa' : 'en';
    document.documentElement.dir = isFa ? 'rtl' : 'ltr';

    const pathOnly = currentPath.split('?')[0].replace(/\/+$/, '') || '/';
    const articleMatch = pathOnly.match(/^\/articles\/([^/]+)\/?$/);
    const articleSlug = articleMatch ? decodeURIComponent(articleMatch[1]) : '';
    const article = articleSlug
      ? (content.articles || []).find((item) => item.slug === articleSlug || item.id === articleSlug)
      : undefined;

    const pageTitlesFa: Record<string, string> = {
      '/': 'سینا ضرغامی | عکاس، فیلمبردار و توسعه‌دهنده',
      '/portfolio': 'نمونه‌کارهای تخصصی | سینا ضرغامی',
      '/trips': 'سفرنامه‌ها و تورها | سینا ضرغامی',
      '/gear': 'تجهیزات و ابزارهای استودیو | سینا ضرغامی',
      '/articles': 'مقالات و آموزش‌های تخصصی | سینا ضرغامی',
      '/resume': 'رزومه، افتخارات و کتاب‌ها | سینا ضرغامی',
      '/about': 'درباره من | سینا ضرغامی',
      '/order': 'ثبت سفارش و استعلام پروژه | سینا ضرغامی',
      '/filter': 'آرشیو تکنیک‌ها و تجهیزات | سینا ضرغامی',
    };

    const pageTitlesEn: Record<string, string> = {
      '/': 'Sina Zarghami | Photographer, Filmmaker & Software Creator',
      '/portfolio': 'Commercial Portfolio | Sina Zarghami',
      '/trips': 'Expeditions & Tours | Sina Zarghami',
      '/gear': 'Gear Locker & Production Arsenal | Sina Zarghami',
      '/articles': 'Articles & Masterclasses | Sina Zarghami',
      '/resume': 'Resume & Books | Sina Zarghami',
      '/about': 'About Me | Sina Zarghami',
      '/order': 'Inquire & Order Project | Sina Zarghami',
      '/filter': 'Technique & Gear Archive | Sina Zarghami',
    };

    document.title = article
      ? `${isFa ? article.titleFa : article.titleEn} | ${isFa ? 'سینا ضرغامی' : 'Sina Zarghami'}`
      : (isFa ? pageTitlesFa[pathOnly] : pageTitlesEn[pathOnly]) || (isFa ? 'سینا ضرغامی' : 'Sina Zarghami');

    const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (canonical) {
      const known = Boolean(pageTitlesFa[pathOnly]) || Boolean(article);
      if (known) {
        const target = article
          ? `/articles/${article.slug}/`
          : pathOnly === '/'
            ? '/'
            : `${pathOnly}/`;
        canonical.href = new URL(target, 'https://sinazarghami.ir').href;
      }
    }

    // صفحاتی که نباید ایندکس شوند: آرشیو داینامیک، پنل مدیریت و مسیر ناشناخته.
    const shouldNoindex = pathOnly === '/filter' || pathOnly === '/studio' || (!pageTitlesFa[pathOnly] && !article);
    let robots = document.head.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (shouldNoindex) {
      if (!robots) {
        robots = document.createElement('meta');
        robots.name = 'robots';
        document.head.appendChild(robots);
      }
      robots.content = 'noindex,follow';
    } else if (robots) {
      robots.content = 'index,follow,max-image-preview:large,max-snippet:-1';
    }
  }, [language, currentPath, content]);

  const handleToggleLanguage = () => {
    setLanguage((prev) => (prev === 'fa' ? 'en' : 'fa'));
  };

  const handleUpdateContent = (newContent: SiteContent) => {
    setContent(newContent);
    saveDraft(newContent);
  };

  const openFirstPrintPhoto = () => {
    if (content.photos.length > 0) {
      setSelectedPrintPhoto(content.photos[0]);
    }
  };

  // پارس کردن مسیر فعلی و کوئری‌ها
  const pathOnly = currentPath.split('?')[0].replace(/\/+$/, '') || '/';
  const searchParams = new URLSearchParams(currentPath.includes('?') ? currentPath.split('?')[1] : '');

  // استخراج پارامترهای صفحه فیلتر (/filter?type=gear&val=...)
  const filterType = (searchParams.get('type') as 'gear' | 'technique') || 'gear';
  const filterVal = searchParams.get('val') || '';

  // استخراج اسلاگ مقالات از مسیر تمیز (/articles/<slug>) با پشتیبانی از پارامتر قدیمی ?slug=
  const articlePathMatch = pathOnly.match(/^\/articles\/([^/]+)\/?$/);
  const articleSlug = articlePathMatch
    ? decodeURIComponent(articlePathMatch[1])
    : searchParams.get('slug') || undefined;
  const isArticlesRoute = pathOnly === '/articles' || Boolean(articlePathMatch);

  return (
    <div className="min-h-screen flex flex-col bg-[#FCFCFD] text-[#121316]">
      <a className="skip-link" href="#main-content">
        {language === 'fa' ? 'رفتن به محتوای اصلی' : 'Skip to main content'}
      </a>
      {/* 3-Zone Clean Header با منوی داینامیک */}
      <Navbar
        currentPath={currentPath}
        onNavigate={navigateTo}
        navLabels={content.navLabels}
        language={language}
        onToggleLanguage={handleToggleLanguage}
        onOpenAdmin={() => setIsAdminOpen(true)}
        onOpenContact={() => navigateTo('/order')}
      />

      {/* Main Experience Router */}
      <main id="main-content" className="flex-1">
        <Suspense
          fallback={
            <div className="py-24 text-center text-sm text-stone-500">
              {language === 'fa' ? 'در حال بارگذاری…' : 'Loading…'}
            </div>
          }
        >
        {/* ۱. صفحه اصلی (Home Page: /) */}
        {pathOnly === '/' && (
          <>
            <Hero
              content={content}
              language={language}
              onOpenPrints={openFirstPrintPhoto}
              onOpenExpeditions={() => navigateTo('/trips')}
              onNavigate={navigateTo}
              onSelectPrint={(photo) => setSelectedPrintPhoto(photo)}
            />

            {/* کارت‌های ناوبری دسته‌بندی‌های اصلی */}
            <HomeCategoryCards
              cards={content.homeCategoryCards}
              language={language}
              onNavigate={navigateTo}
            />

            {/* شاهکارهای برگزیده صفحه اصلی */}
            <HomeFeaturedWorks
              photos={content.photos}
              language={language}
              onSelectPrint={(photo) => setSelectedPrintPhoto(photo)}
              onNavigate={navigateTo}
            />

            {/* پروژه‌های نرم‌افزاری برگزیده */}
            <SoftwareShowcase
              software={content.software}
              language={language}
            />
          </>
        )}

        {/* ۲. صفحه نمونه‌کارهای تخصصی و تجاری (/portfolio) */}
        {pathOnly === '/portfolio' && (
          <PhotographyGallery
            photos={content.photos}
            language={language}
            onSelectPrint={(photo) => setSelectedPrintPhoto(photo)}
            onNavigate={navigateTo}
            commercialCategories={content.commercialCategories}
            definedTechniques={content.definedTechniques || []}
            equipment={content.equipment || []}
            isPortfolioPage={true}
          />
        )}

        {/* ۳. صفحه سفر، سفرنامه‌ها و تورها (/trips) */}
        {pathOnly === '/trips' && (
          <ExpeditionsSection
            expeditions={content.expeditions}
            photos={content.photos}
            language={language}
            onNavigate={navigateTo}
            onSelectPrint={(photo) => setSelectedPrintPhoto(photo)}
          />
        )}

        {/* ۴. صفحه تجهیزات و جعبه‌ابزار تولید (/gear) */}
        {pathOnly === '/gear' && (
          <GearLockerSection
            equipment={content.equipment || []}
            language={language}
            onNavigate={navigateTo}
          />
        )}

        {/* ۵. صفحه مقالات و آموزش‌های تخصصی سئومحور (/articles) */}
        {isArticlesRoute && (
          <ArticlesSection
            articles={content.articles || []}
            language={language}
            onNavigate={navigateTo}
            slug={articleSlug}
            equipment={content.equipment || []}
            techniques={content.definedTechniques || []}
          />
        )}

        {/* ۶. صفحه رزومه، افتخارات و کتاب‌ها (/resume) */}
        {pathOnly === '/resume' && (
          <ResumeBooksSection
            resume={content.resume}
            books={content.books}
            language={language}
          />
        )}

        {/* ۷. صفحه جامع درباره من (/about) */}
        {pathOnly === '/about' && (
          <AboutPage
            aboutBio={content.aboutBio}
            profile={content.profile}
            language={language}
            onNavigate={navigateTo}
          />
        )}

        {/* ۸. صفحه ثبت سفارش و استعلام پروژه‌ها (/order) */}
        {pathOnly === '/order' && (
          <ProductionServices
            language={language}
          />
        )}

        {/* ۹. صفحه داینامیک آرشیو تکنیک و تجهیزات (/filter) */}
        {pathOnly === '/filter' && (
          <DynamicFilterArchive
            type={filterType}
            val={filterVal}
            photos={content.photos}
            articles={content.articles || []}
            equipment={content.equipment || []}
            techniques={content.definedTechniques || []}
            language={language}
            onNavigate={navigateTo}
            onSelectPrint={(photo) => setSelectedPrintPhoto(photo)}
          />
        )}

        {/* ۱۰. صفحه اختصاصی پنل مدیریت (/studio) */}
        {pathOnly === '/studio' && (
          <section className="py-24 text-center px-6">
            <p className="text-sm text-stone-600">
              {language === 'fa'
                ? 'پنل مدیریت در حال باز شدن است. اگر پنجره را بستید، دوباره از منو وارد شوید.'
                : 'Opening the admin studio. If you closed it, open it again from the menu.'}
            </p>
          </section>
        )}

        {/* ۱۱. مسیر ناشناخته */}
        {!KNOWN_PATHS.has(pathOnly) && !articlePathMatch && (
          <NotFoundPage language={language} onNavigate={navigateTo} />
        )}
        </Suspense>
      </main>

      {/* Minimal Dynamic Footer */}
      <Footer
        language={language}
        onOpenAdmin={() => setIsAdminOpen(true)}
        onOpenSeo={() => setIsSeoOpen(true)}
        onNavigate={navigateTo}
        aboutBio={content.aboutBio}
        navLabels={content.navLabels}
      />

      {/* Modals */}
      {selectedPrintPhoto && (
        <Suspense fallback={null}>
          <PrintShopModal
            photo={selectedPrintPhoto}
            language={language}
            onClose={() => setSelectedPrintPhoto(null)}
          />
        </Suspense>
      )}

      {isAdminOpen && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-[100] bg-stone-950/70 flex items-center justify-center">
              <div className="bg-white rounded-xl px-5 py-4 text-sm font-bold text-stone-800 shadow-xl">
                {language === 'fa' ? 'در حال باز کردن پنل…' : 'Opening studio…'}
              </div>
            </div>
          }
        >
          <AdminStudioModal
            content={content}
            onUpdateContent={handleUpdateContent}
            language={language}
            onClose={() => {
              setIsAdminOpen(false);
              if (pathOnly === '/studio') navigateTo('/');
            }}
          />
        </Suspense>
      )}

      {isSeoOpen && (
        <Suspense fallback={null}>
          <SeoDocumentationModal
            language={language}
            onClose={() => setIsSeoOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
