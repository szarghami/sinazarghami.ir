import React from 'react';
import { HomeCategoryCard, Language } from '../types';
import { ArrowUpLeft, ArrowUpRight } from 'lucide-react';
import { getReliableImageUrl } from '../utils/media';

interface HomeCategoryCardsProps { cards?: HomeCategoryCard[]; language: Language; onNavigate: (path: string) => void; }

export const HomeCategoryCards: React.FC<HomeCategoryCardsProps> = ({ cards = [], language, onNavigate }) => {
  const isFa = language === 'fa';
  if (!cards.length) return null;
  return <section className="editorial-services border-b border-[var(--site-line)]" id="services">
    <div className="mx-auto max-w-[1440px] px-5 py-20 sm:px-8 lg:px-12 lg:py-28">
      <div className="mb-12 grid gap-5 lg:grid-cols-[0.8fr_1.2fr] lg:items-end"><div className="editorial-eyebrow"><span className="editorial-dot" />{isFa ? 'برای همکاری' : 'Ways to work together'}</div><div><h2 className="editorial-section-title">{isFa ? 'چه چیزی می‌سازیم؟' : 'A practice across disciplines.'}</h2><p className="mt-4 max-w-2xl text-base leading-8 text-stone-600">{isFa ? 'از روایت تصویری و تولید محتوای برند تا سفرهای اکتشافی و ساخت ابزارهای دیجیتال.' : 'Visual stories, brand films, field expeditions and digital products shaped by the same curiosity.'}</p></div></div>
      <div className="grid gap-x-10 gap-y-0 md:grid-cols-2">{cards.map((card, index) => <a key={card.id} href={card.targetPath} onClick={(event) => { event.preventDefault(); onNavigate(card.targetPath); }} className="editorial-service-row group"><div className="editorial-service-row__index">0{index + 1}</div><div className="editorial-service-row__media">{card.coverUrl && <img src={getReliableImageUrl(card.coverUrl)} alt={isFa ? card.titleFa : card.titleEn} loading="lazy" decoding="async" />}</div><div className="flex min-w-0 flex-1 items-center justify-between gap-4 py-5"><div><div className="mb-1 text-[11px] uppercase tracking-[0.2em] text-[var(--site-accent)]">{isFa ? card.badgeFa : card.badgeEn}</div><h3 className="text-lg font-semibold text-stone-900 sm:text-xl">{isFa ? card.titleFa : card.titleEn}</h3><p className="mt-1 text-sm leading-7 text-stone-500">{isFa ? card.subtitleFa : card.subtitleEn}</p></div>{isFa ? <ArrowUpLeft className="h-5 w-5 shrink-0 text-stone-400 transition-transform group-hover:-translate-x-1 group-hover:-translate-y-1" /> : <ArrowUpRight className="h-5 w-5 shrink-0 text-stone-400 transition-transform group-hover:translate-x-1 group-hover:-translate-y-1" />}</div></a>)}</div>
    </div>
  </section>;
};
