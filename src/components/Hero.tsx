import React, { useEffect, useState } from 'react';
import { Language, PhotoItem, SiteContent } from '../types';
import { ArrowLeft, ArrowRight, Camera, ChevronLeft, ChevronRight, Compass, Code2, GraduationCap, Maximize2, Phone, Sparkles } from 'lucide-react';
import { getPostCoverUrl, getReliableImageUrl } from '../utils/media';
import { PhotoLightbox } from './PhotoLightbox';

interface HeroProps {
  content: SiteContent;
  language: Language;
  onOpenPrints: () => void;
  onOpenExpeditions: () => void;
  onNavigate?: (path: string) => void;
  onSelectPrint?: (photo: PhotoItem) => void;
}

export const Hero: React.FC<HeroProps> = ({ content, language, onOpenPrints, onOpenExpeditions, onNavigate, onSelectPrint }) => {
  const isFa = language === 'fa';
  const { profile } = content;
  const [activeFacet, setActiveFacet] = useState<'all' | 'photo' | 'expeditions' | 'code' | 'educator'>('all');
  const [slideIndex, setSlideIndex] = useState(0);
  const [lightboxPhoto, setLightboxPhoto] = useState<PhotoItem | null>(null);
  const configuredPhotos = content.homeSlides?.filter((item) => item.collection === 'photos') ?? [];
  const selectedPhotos = content.photos.filter((photo) => {
    const selection = configuredPhotos.find((item) => item.id === photo.id);
    return selection ? selection.general : Boolean(photo.showOnHome || photo.featured);
  });
  const heroPhotos = selectedPhotos.length ? selectedPhotos : content.photos.filter((photo) => photo.featured);
  const slides = heroPhotos.map((item) => ({ id: item.id, image: getPostCoverUrl(item), titleFa: item.titleFa, titleEn: item.titleEn, photo: item }));
  const currentSlide = slides[slideIndex % Math.max(slides.length, 1)];

  useEffect(() => {
    if (slides.length < 2 || lightboxPhoto || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(() => setSlideIndex((index) => (index + 1) % slides.length), 4500);
    return () => window.clearInterval(timer);
  }, [slides.length, lightboxPhoto]);

  const facets = [
    { id: 'all', labelFa: 'همه', labelEn: 'Overview' },
    { id: 'photo', labelFa: 'عکاسی و فیلم', labelEn: 'Photo & Film', icon: Camera },
    { id: 'expeditions', labelFa: 'اکتشاف و تور', labelEn: 'Expeditions', icon: Compass },
    { id: 'code', labelFa: 'توسعه نرم‌افزار', labelEn: 'Software', icon: Code2 },
    { id: 'educator', labelFa: 'آموزش و تألیف', labelEn: 'Education', icon: GraduationCap },
  ];

  return <section className="home-hero hero-bleed">
    <div className="hero-bleed__media">
      {currentSlide ? <img src={getReliableImageUrl(currentSlide.image)} alt={isFa ? currentSlide.titleFa : currentSlide.titleEn} width={1800} height={1100} loading="eager" fetchPriority="high" decoding="async" referrerPolicy="no-referrer" onError={(event) => { event.currentTarget.style.display = 'none'; }} /> : <div className="h-full bg-stone-900" />}
      <div className="hero-bleed__scrim" />
      <div className="hero-bleed__copy mx-auto max-w-[1440px] px-5 sm:px-8 lg:px-12">
        <div className="max-w-[42rem] text-right text-white">
          <div className="editorial-eyebrow editorial-eyebrow--light"><span className="editorial-dot" />{isFa ? profile.heroKickerFa : profile.heroKickerEn}</div>
          <h1 className="hero-bleed__title mt-5">{isFa ? profile.nameFa : profile.nameEn}</h1>
          <p className="hero-bleed__role">{isFa ? profile.taglineFa : profile.taglineEn}</p>
          <div className="hero-bleed__rule" />
          <p className="hero-bleed__intro max-w-xl text-base leading-8 sm:text-lg">{isFa ? profile.heroHeadlineMainFa : profile.heroHeadlineMainEn} {isFa ? profile.heroHeadlineHighlightFa : profile.heroHeadlineHighlightEn}.</p>
          <div className="mt-7 flex flex-wrap items-center justify-end gap-3">
            <a href="#featured-works" className="editorial-button editorial-button--accent">{isFa ? 'مشاهده نمونه‌کارها' : 'Explore selected work'}<ArrowLeft className="h-4 w-4" /></a>
            <button type="button" onClick={onOpenExpeditions} className="hero-bleed__link"><Compass className="h-4 w-4" />{isFa ? 'اکسپدیشن‌ها و سفرها' : 'Expeditions & stories'}</button>
          </div>
        </div>
      </div>
      {currentSlide && <button type="button" onClick={() => setLightboxPhoto(currentSlide.photo)} className="absolute bottom-5 left-5 z-20 inline-flex items-center gap-2 text-xs text-white/75 sm:left-8 lg:left-12" aria-label={isFa ? 'مشاهده جزئیات اثر' : 'View work details'}><Maximize2 className="h-3.5 w-3.5" />{isFa ? 'اثر منتخب' : 'Selected work'}</button>}
      {slides.length > 1 && <div className="absolute bottom-5 right-5 z-20 flex gap-2 sm:right-8 lg:right-12">{slides.map((slide, index) => <button key={slide.id} type="button" onClick={() => setSlideIndex(index)} className={`h-1.5 rounded-full transition-all ${index === slideIndex ? 'w-8 bg-white' : 'w-1.5 bg-white/50'}`} aria-label={isFa ? `اسلاید ${index + 1}` : `Slide ${index + 1}`} />)}</div>}
    </div>
    <div className="hero-bleed__controls mx-auto max-w-[1440px] px-5 sm:px-8 lg:px-12">
      <div className="hero-bleed__stats">{(profile.stats || []).map((stat, index) => <div key={index} className="hero-stat"><strong>{isFa ? stat.numberFa : stat.numberEn}</strong><span>{isFa ? stat.labelFa : stat.labelEn}</span></div>)}</div>
      <div className="hero-bleed__facets">{facets.map((facet) => { const Icon = facet.icon; return <button key={facet.id} type="button" onClick={() => setActiveFacet(facet.id as typeof activeFacet)} className={`editorial-filter ${activeFacet === facet.id ? 'is-active' : ''}`}>{Icon && <Icon className="h-3.5 w-3.5" />}{isFa ? facet.labelFa : facet.labelEn}</button>; })}<a href={`tel:${profile.phone}`} className="ms-auto inline-flex items-center gap-2 text-xs font-semibold text-stone-700"><Phone className="h-3.5 w-3.5 text-[var(--site-accent)]" />{profile.phone}</a><button type="button" onClick={onOpenPrints} className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-700"><Sparkles className="h-3.5 w-3.5 text-[var(--site-accent)]" />{isFa ? 'چاپ هنری' : 'Fine-art prints'}</button></div>
    </div>
    {lightboxPhoto && <PhotoLightbox photo={lightboxPhoto} language={language} equipment={content.equipment} definedTechniques={content.definedTechniques} onClose={() => setLightboxPhoto(null)} onSelectPrint={onSelectPrint} onNavigate={onNavigate} />}
  </section>;
};
