// =====================================================================
// پنل جامع استودیو اختصاصی سینا ضرغامی (Private Creator Studio)
// این کامپوننت مرکز کنترل کامل وب‌سایت است و به سینا امکان می‌دهد:
// ۱. عکس‌ها و آلبوم‌ها را به صورت دسته‌ای با فرمت فشرده WebP بارگذاری و در مخزن گیت‌هاب ذخیره کند
// ۲. عناوین و توضیحات فارسی را با هوش مصنوعی جمینای (Gemini AI) به زبان انگلیسی فاخر گالری‌ها ترجمه کند
// ۳. تمام پلتفرم‌ها، ابزارها، سفرها، کتاب‌ها، رزومه و متن‌ها را ویرایش (Edit)، حذف (Delete) و جابجا (Reorder) کند
// ۴. اطلاعات و رمز عبور را بین لپ‌تاپ و گوشی به صورت یکپارچه همگام نماید
// =====================================================================

import React, { useState, useRef, useEffect } from 'react';
import { AiProviderSettings } from './AiProviderSettings';
import { PHOTO_CATEGORIES } from '../data/photoCategories';
import {
  SiteContent,
  PhotoItem,
  Language,
  ProfileContent,
  SoftwareItem,
  ExpeditionItem,
  ResumeEntry,
  BookItem,
  StatItem,
  AiPhotoSuggestion,
  ArticleItem,
  CategoryItem,
  DefinedTechnique,
  AboutPageContent,
  NavLabelsItem,
  PostVideo,
  VideoSource,
} from '../types';
import {
  checkAdminPasscode,
  updateAdminPasscode,
  exportSiteContentToJson,
  compressMultipleImagesToWebP,
  CompressedImageResult,
  isSessionAuthenticated,
  setSessionAuthenticated,
  verifySession,
  saveSiteContent,
  saveDraft,
  clearDraft,
  getDraft,
  getPublishSnapshot,
  clearPublishSnapshot,
  rememberPublish,
} from '../utils/storage';
import { getPostCoverUrl, getReliableImageUrl, smartUploadImage } from '../utils/media';
import { uploadFileToArvan } from '../utils/arvanUpload';
import { detectVideoProvider, VIDEO_PROVIDER_LABELS } from '../utils/videoEmbed';
import {
  getChunkSize,
  getTransportMode,
  probeConnection,
  publishSiteContent,
  TRANSPORT_MODE_LABELS,
  type ChannelProbe,
  type ProbeStep,
} from '../utils/transport';
import { sendTelegramNotification } from '../utils/telegram';
import { VoiceDictationButton } from './VoiceDictationButton';
import { ToastHost, useToasts } from './ToastHost';

/** سقف ایمن برای عکسی که به Gemini می‌رود (خود سرویس حداکثر ۵ مگابایت قبول می‌کند). */
const AI_MAX_BYTES = 4 * 1024 * 1024;

/**
 * نسخه‌ی کوچک‌تر یک data URL می‌سازد. اگر مرورگر نتواند تصویر را باز کند،
 * همان ورودی برگردانده می‌شود تا جریان تحلیل متوقف نشود.
 */
function shrinkDataUrl(dataUrl: string, maxDimension: number, quality: number): Promise<string> {
  return new Promise((resolve) => {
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
        resolve(dataUrl);
        return;
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL('image/webp', quality));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

interface ServerChecks {
  sessionSecret: boolean;
  initialPasscode: boolean;
  passcodeChanged: boolean;
  kv: { bound: boolean; ok: boolean | null; error?: string };
  github: {
    configured: boolean;
    repo: string;
    branch: string;
    read?: boolean;
    canPush?: boolean | null;
    error?: string;
    writeError?: string;
  };
  gemini: boolean;
  telegram: boolean;
  arvan?: {
    configured: boolean;
    bucket?: string;
    readable?: boolean | null;
    status?: number;
    error?: string;
  };
}
import {
  Lock,
  Upload,
  Plus,
  Trash2,
  Download,
  X,
  KeyRound,
  Type,
  CloudUpload,
  Sliders,
  Sparkles,
  Images,
  Send,
  Code2,
  Compass,
  Briefcase,
  ExternalLink,
  Github,
  Wand2,
  Edit3,
  Check,
  BookOpen,
  ArrowUp,
  ArrowDown,
  RefreshCw,
  Eye,
  Globe,
  Phone,
  Mail,
  Camera,
  CheckCircle2,
  Star,
  Tag,
  Layers,
  FileText,
  Bookmark,
  Pin,
  ListFilter,
  SlidersHorizontal,
  PlusCircle,
  UserCheck,
  Play,
  Film,
  Link2,
  Loader2,
  Wrench,
} from 'lucide-react';

interface AdminStudioModalProps {
  content: SiteContent;
  onUpdateContent: (content: SiteContent) => void;
  language: Language;
  onClose: () => void;
}

export const AdminStudioModal: React.FC<AdminStudioModalProps> = ({
  content,
  onUpdateContent,
  language,
  onClose,
}) => {
  const isFa = language === 'fa';
  const { toast, notify, notifyError, dismiss } = useToasts();

  // وضعیت احراز هویت سشن فعلی کاربر
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => isSessionAuthenticated());
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState(false);
  const [pinErrorMessage, setPinErrorMessage] = useState<string | null>(null);
  const [newPin, setNewPin] = useState('');

  useEffect(() => {
    let cancelled = false;
    void verifySession().then((authenticated) => {
      if (cancelled) return;
      setIsAuthenticated(authenticated);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // تب فعال در پنل استودیو
  const [activeTab, setActiveTab] = useState<
    | 'upload_studio'
    | 'categories_techniques'
    | 'articles'
    | 'about_and_home'
    | 'software'
    | 'expeditions'
    | 'books'
    | 'resume'
    | 'texts'
    | 'vehicle_log'
    | 'publish'
    | 'security'
  >('upload_studio');

  type VehicleRepairEntry = {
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
  };
  const VEHICLE_LOG_KEY = 'sina_private_vehicle_repair_log_v1';
  const emptyVehicleEntry: Omit<VehicleRepairEntry, 'id'> = {
    date: new Date().toISOString().slice(0, 10), odometer: '', category: 'PM', system: 'پیشرانه', operation: '',
    brand: '', partNumber: '', country: '', serialNumber: '', adhesive: '', lubricant: '', supplier: '',
    invoice: '', price: '', nextService: '', notes: '',
  };
  const [vehicleEntries, setVehicleEntries] = useState<VehicleRepairEntry[]>(() => {
    try {
      const raw = window.localStorage.getItem(VEHICLE_LOG_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch { return []; }
  });
  const [vehicleEntry, setVehicleEntry] = useState<Omit<VehicleRepairEntry, 'id'>>(emptyVehicleEntry);
  const [vehicleLogMessage, setVehicleLogMessage] = useState('');
  const VEHICLE_LOG_MIGRATED_KEY = `${VEHICLE_LOG_KEY}:cloud-migrated`;
  const saveVehicleEntries = async (entries: VehicleRepairEntry[]) => {
    setVehicleEntries(entries);
    try {
      window.localStorage.setItem(VEHICLE_LOG_KEY, JSON.stringify(entries));
    } catch {
      // The cloud copy remains the source of truth if the browser cache is unavailable.
    }
    setVehicleLogMessage(isFa ? 'در حال ذخیره در فضای ابری…' : 'Saving to cloud…');
    try {
      const response = await fetch('/api/admin/vehicle-log', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entries }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || 'Cloud save failed.');
      try { window.localStorage.setItem(VEHICLE_LOG_MIGRATED_KEY, 'true'); } catch { /* Cloud copy is already saved. */ }
      setVehicleLogMessage('');
    } catch (error) {
      setVehicleLogMessage(error instanceof Error ? error.message : (isFa ? 'ذخیره در فضای ابری ناموفق بود؛ نسخه محلی حفظ شد.' : 'Cloud save failed; local copy was kept.'));
    }
  };

  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch('/api/admin/vehicle-log', { credentials: 'same-origin' });
        const result = await response.json();
        if (!response.ok || !result.success || !Array.isArray(result.entries)) throw new Error(result.error || 'Cloud load failed.');
        if (cancelled) return;
        const cloudEntries = result.entries as VehicleRepairEntry[];
        let localEntries: VehicleRepairEntry[] = [];
        let migrationComplete = false;
        try {
          const raw = window.localStorage.getItem(VEHICLE_LOG_KEY);
          const parsed: unknown = raw ? JSON.parse(raw) : [];
          if (Array.isArray(parsed)) localEntries = parsed.filter((entry): entry is VehicleRepairEntry => entry && typeof entry.id === 'string');
          migrationComplete = window.localStorage.getItem(VEHICLE_LOG_MIGRATED_KEY) === 'true';
        } catch { /* Continue with the cloud records when local storage cannot be read. */ }

        const merged = migrationComplete ? cloudEntries : [...new Map([...cloudEntries, ...localEntries].map((entry) => [entry.id, entry])).values()];
        setVehicleEntries(merged);
        try { window.localStorage.setItem(VEHICLE_LOG_KEY, JSON.stringify(merged)); } catch { /* Cloud data stays available. */ }
        const needsMigration = !migrationComplete && localEntries.some((entry) => !cloudEntries.some((cloudEntry) => cloudEntry.id === entry.id));
        if (needsMigration) {
          const saveResponse = await fetch('/api/admin/vehicle-log', {
            method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ entries: merged }),
          });
          const saveResult = await saveResponse.json();
          if (!saveResponse.ok || !saveResult.success) throw new Error(saveResult.error || 'Cloud migration failed.');
        }
        try { window.localStorage.setItem(VEHICLE_LOG_MIGRATED_KEY, 'true'); } catch { /* Avoid blocking the cloud log. */ }
        setVehicleLogMessage('');
      } catch (error) {
        if (!cancelled) setVehicleLogMessage(error instanceof Error ? error.message : (isFa ? 'دریافت دفترچه از فضای ابری ناموفق بود.' : 'Could not load the cloud log.'));
      }
    })();
    return () => { cancelled = true; };
  }, [isAuthenticated]);

  // استیت فرم پروفایل، متن‌ها و اطلاعات تماس
  const [profileForm, setProfileForm] = useState<ProfileContent>(content.profile);

  // استیت‌های آپلود و فشرده‌سازی عکس
  const [rawFiles, setRawFiles] = useState<File[]>([]);
  const [compressedResults, setCompressedResults] = useState<CompressedImageResult[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [uploadMsg, setUploadMsg] = useState<string | null>(null);
  const [compressQuality, setCompressQuality] = useState<number>(0.68);
  const [compressMaxDim, setCompressMaxDim] = useState<number>(1400);
  const [overallStats, setOverallStats] = useState<{ origKB: number; compKB: number; percent: number } | null>(null);

  // استیت‌های هوش مصنوعی جمینای برای تحلیل عکس
  const [isAiSuggesting, setIsAiSuggesting] = useState<boolean>(false);
  const [aiSuggestError, setAiSuggestError] = useState<string | null>(null);
  const [aiTitleOptions, setAiTitleOptions] = useState<string[]>([]);
  const [instantPublishSuccess, setInstantPublishSuccess] = useState<boolean>(false);

  // فرم افزودن یا ویرایش عکس / آلبوم
  const [editingPhotoId, setEditingPhotoId] = useState<string | null>(null);
  const [photoTitleFa, setPhotoTitleFa] = useState('');
  const [photoTitleEn, setPhotoTitleEn] = useState('');
  const [photoCategory, setPhotoCategory] = useState<'landscape' | 'aerial' | 'architecture' | 'documentary' | 'portrait'>('landscape');
  const [photoLocationFa, setPhotoLocationFa] = useState('');
  const [photoLocationEn, setPhotoLocationEn] = useState('');
  const [photoYear, setPhotoYear] = useState('1403');
  const [photoDescFa, setPhotoDescFa] = useState('');
  const [photoDescEn, setPhotoDescEn] = useState('');
  const [photoPriceToman, setPhotoPriceToman] = useState<number>(2800000);
  const [photoPriceUsd, setPhotoPriceUsd] = useState<number>(45);
  const [photoPrintAvail, setPhotoPrintAvail] = useState<boolean>(true);
  const [photoImageUrl, setPhotoImageUrl] = useState<string>('');
  // آدرسی که عکس در مخزن گرفته است تا دوباره بارگذاری نشود.
  const [uploadedMainUrl, setUploadedMainUrl] = useState<string>('');

  // ویدیوهای همین پست: هر ویدیو می‌تواند چند منبع (یوتیوب، آپارات، آروان) داشته باشد
  const [photoVideos, setPhotoVideos] = useState<PostVideo[]>([]);
  const [videoUrlInput, setVideoUrlInput] = useState<string>('');
  const [videoTitleInput, setVideoTitleInput] = useState<string>('');
  const [videoSourceTarget, setVideoSourceTarget] = useState<string | null>(null);
  const [videoUploadProgress, setVideoUploadProgress] = useState<number | null>(null);
  const videoFileInputRef = useRef<HTMLInputElement>(null);

  // فیلدهای تکمیلی داینامیک CMS برای اثر
  const [photoShowOnHome, setPhotoShowOnHome] = useState<boolean>(false);
  const [photoShowOnFacet, setPhotoShowOnFacet] = useState(false);
  const [photoPortfolioScope, setPhotoPortfolioScope] = useState<'commercial' | 'travel'>('commercial');
  const [photoCommercialCategory, setPhotoCommercialCategory] = useState<string>('');
  const [photoSubcategory, setPhotoSubcategory] = useState('');
  const [photoNatureTags, setPhotoNatureTags] = useState<string[]>([]);
  const [photoClientName, setPhotoClientName] = useState<string>('');
  const [photoClientInfo, setPhotoClientInfo] = useState<string>('');
  const [photoGearIds, setPhotoGearIds] = useState<string[]>([]);
  const [photoTechniques, setPhotoTechniques] = useState<string[]>([]);
  const [quickNewTechInput, setQuickNewTechInput] = useState<string>('');

  // استیت‌های دسته‌بندی‌های نمونه‌کار (commercialCategories)
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [catId, setCatId] = useState('');
  const [catTitleFa, setCatTitleFa] = useState('');
  const [catTitleEn, setCatTitleEn] = useState('');
  const [catDescFa, setCatDescFa] = useState('');
  const [catDescEn, setCatDescEn] = useState('');
  const [catIcon, setCatIcon] = useState('Camera');

  // استیت‌های بانک تکنیک‌ها (definedTechniques)
  const [editingTechId, setEditingTechId] = useState<string | null>(null);
  const [techId, setTechId] = useState('');
  const [techNameFa, setTechNameFa] = useState('');
  const [techNameEn, setTechNameEn] = useState('');
  const [techDescFa, setTechDescFa] = useState('');
  const [techDescEn, setTechDescEn] = useState('');

  // استیت‌های مقالات سئو (articles)
  const [editingArticleId, setEditingArticleId] = useState<string | null>(null);
  const [artTitleFa, setArtTitleFa] = useState('');
  const [artTitleEn, setArtTitleEn] = useState('');
  const [artSlug, setArtSlug] = useState('');
  const [artExcerptFa, setArtExcerptFa] = useState('');
  const [artExcerptEn, setArtExcerptEn] = useState('');
  const [artContentFa, setArtContentFa] = useState('');
  const [artContentEn, setArtContentEn] = useState('');
  const [artCategoryFa, setArtCategoryFa] = useState('آموزش عکاسی');
  const [artCategoryEn, setArtCategoryEn] = useState('Photography Tutorial');
  const [artCoverUrl, setArtCoverUrl] = useState('');
  const [artReadTime, setArtReadTime] = useState<number>(6);
  const [artTags, setArtTags] = useState('');
  const [artSeoKeywords, setArtSeoKeywords] = useState('');
  const [artIsPublished, setArtIsPublished] = useState<boolean>(true);
  const [artFeatured, setArtFeatured] = useState<boolean>(false);

  // استیت‌های صفحه درباره من (aboutPage)
  const [aboutPageForm, setAboutPageForm] = useState<AboutPageContent>(() => {
    return (
      content.aboutPage || {
        heroBioFa: '',
        heroBioEn: '',
        detailedBioFa: '',
        detailedBioEn: '',
        avatarUrl: '',
        philosophyFa: '',
        philosophyEn: '',
        contactEmail: content.profile.email || '',
        contactPhone: content.profile.phone || '',
        locationFa: content.profile.locationFa || '',
        locationEn: content.profile.locationEn || '',
        telegramUrl: content.profile.telegram || '',
        instagramUrl: content.profile.instagram || '',
        youtubeUrl: content.profile.youtube || '',
        aparatUrl: '',
        educationFa: [],
        educationEn: [],
        specialtiesFa: [],
        specialtiesEn: [],
        stats: [],
      }
    );
  });
  const [aboutEduFaText, setAboutEduFaText] = useState(() => (content.aboutPage?.educationFa || []).join('\n'));
  const [aboutSpecFaText, setAboutSpecFaText] = useState(() => (content.aboutPage?.specialtiesFa || []).join('، '));

  // استیت‌های ویترین صفحه اصلی (homeShowcaseConfig)
  const [homeShowcaseForm, setHomeShowcaseForm] = useState(() => {
    return (
      content.homeShowcaseConfig || {
        titleFa: 'ویترین پروژه‌ها و آثار شاخص',
        titleEn: 'Featured Works & Portfolio Showcase',
        subtitleFa: 'منتخبی از پروژه‌های صنعتی، معماری، مستند و آثار فاین‌آرت',
        subtitleEn: 'Selected industrial, architectural, and documentary works',
        maxHomePhotos: 8,
        maxHomeTrips: 4,
      }
    );
  });

  // استیت‌های عناوین منو (navLabels)
  const [navLabelsForm, setNavLabelsForm] = useState<NavLabelsItem>(() => {
    const n = (content.navLabels as NavLabelsItem) || {};
    return {
      homeFa: n.homeFa || 'صفحه اصلی',
      homeEn: n.homeEn || 'Home',
      portfolioFa: n.portfolioFa || 'نمونه‌کارها',
      portfolioEn: n.portfolioEn || 'Portfolio',
      tripsFa: n.tripsFa || 'سفر و تورها',
      tripsEn: n.tripsEn || 'Trips & Tours',
      gearFa: n.gearFa || 'تجهیزات',
      gearEn: n.gearEn || 'Gear',
      articlesFa: n.articlesFa || 'مقالات',
      articlesEn: n.articlesEn || 'Articles',
      resumeFa: n.resumeFa || 'رزومه',
      resumeEn: n.resumeEn || 'Resume',
      aboutFa: n.aboutFa || 'درباره من',
      aboutEn: n.aboutEn || 'About',
      orderFa: n.orderFa || 'ثبت سفارش پروژه',
      orderEn: n.orderEn || 'Hire Me',
    };
  });

  // استیت فرم نرم‌افزار (افزودن و ویرایش)
  const [editingSoftId, setEditingSoftId] = useState<string | null>(null);
  const [softTitle, setSoftTitle] = useState('');
  const [softCoverImage, setSoftCoverImage] = useState('');
  const [softTaglineFa, setSoftTaglineFa] = useState('');
  const [softTaglineEn, setSoftTaglineEn] = useState('');
  const [softDescFa, setSoftDescFa] = useState('');
  const [softDescEn, setSoftDescEn] = useState('');
  const [softTech, setSoftTech] = useState('React, TypeScript, Tailwind');
  const [softCategory, setSoftCategory] = useState<'web-app' | 'tool' | 'creative-tech'>('web-app');
  const [softLiveUrl, setSoftLiveUrl] = useState('');
  const [softGithubUrl, setSoftGithubUrl] = useState('');

  // استیت فرم سفر و تور (افزودن و ویرایش)
  const [editingExpId, setEditingExpId] = useState<string | null>(null);
  const [expTitleFa, setExpTitleFa] = useState('');
  const [expTitleEn, setExpTitleEn] = useState('');
  const [expLocationFa, setExpLocationFa] = useState('');
  const [expLocationEn, setExpLocationEn] = useState('');
  const [expDurationFa, setExpDurationFa] = useState('۴ روز و ۳ شب');
  const [expDurationEn, setExpDurationEn] = useState('4 Days & 3 Nights');
  const [expSeasonFa, setExpSeasonFa] = useState('پاییز و زمستان');
  const [expSeasonEn, setExpSeasonEn] = useState('Autumn & Winter');
  const [expDifficultyFa, setExpDifficultyFa] = useState('متوسط');
  const [expDifficultyEn, setExpDifficultyEn] = useState('Moderate');
  const [expDescFa, setExpDescFa] = useState('');
  const [expDescEn, setExpDescEn] = useState('');
  const [expImage, setExpImage] = useState('');
  const [expBookingOpen, setExpBookingOpen] = useState(true);

  // استیت فرم کتاب‌ها و مونوگراف‌ها (افزودن و ویرایش)
  const [editingBookId, setEditingBookId] = useState<string | null>(null);
  const [bookTitleFa, setBookTitleFa] = useState('');
  const [bookTitleEn, setBookTitleEn] = useState('');
  const [bookSubtitleFa, setBookSubtitleFa] = useState('');
  const [bookSubtitleEn, setBookSubtitleEn] = useState('');
  const [bookStatusFa, setBookStatusFa] = useState('در دست نگارش');
  const [bookStatusEn, setBookStatusEn] = useState('In Progress');
  const [bookCoverImage, setBookCoverImage] = useState('');
  const [bookDescFa, setBookDescFa] = useState('');
  const [bookDescEn, setBookDescEn] = useState('');
  const [bookPublisherFa, setBookPublisherFa] = useState('انتشارات مستقل');
  const [bookPublisherEn, setBookPublisherEn] = useState('Independent Press');
  const [bookReleaseYear, setBookReleaseYear] = useState('۱۴۰۴');
  const [bookPages, setBookPages] = useState('۲۲۰ صفحه گلاسه');

  // استیت فرم رزومه (افزودن و ویرایش)
  const [editingResId, setEditingResId] = useState<string | null>(null);
  const [resPeriod, setResPeriod] = useState('۱۴۰۳');
  const [resTitleFa, setResTitleFa] = useState('');
  const [resTitleEn, setResTitleEn] = useState('');
  const [resOrgFa, setResOrgFa] = useState('');
  const [resOrgEn, setResOrgEn] = useState('');
  const [resDescFa, setResDescFa] = useState('');
  const [resDescEn, setResDescEn] = useState('');
  const [resType, setResType] = useState<'experience' | 'education' | 'exhibition' | 'award' | 'publication'>('experience');

  // استیت‌های انتشار ابری و پشتیبان‌گیری
  const [isPublishing, setIsPublishing] = useState(false);
  const [publishStatus, setPublishStatus] = useState<{ success: boolean; msg: string } | null>(null);
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [recoveryMsg, setRecoveryMsg] = useState<string | null>(null);
  const [arvanFilesBusy, setArvanFilesBusy] = useState(false);
  const [arvanFilesMsg, setArvanFilesMsg] = useState<string | null>(null);
  const [telegramTestStatus, setTelegramTestStatus] = useState<string | null>(null);
  const [isProbing, setIsProbing] = useState(false);
  const [probeSteps, setProbeSteps] = useState<ProbeStep[] | null>(null);
  const [probeColo, setProbeColo] = useState<string | null>(null);
  const [activeChunkSize, setActiveChunkSize] = useState<number>(() => getChunkSize());
  const [activeMode, setActiveMode] = useState(() => getTransportMode());
  const [probeChannels, setProbeChannels] = useState<ChannelProbe[] | null>(null);
  const [serverChecks, setServerChecks] = useState<ServerChecks | null>(null);
  const [arvanAclMsg, setArvanAclMsg] = useState<string | null>(null);
  const [arvanAclBusy, setArvanAclBusy] = useState(false);
  const publishQueueRef = useRef<SiteContent | null>(null);
  const publishingRef = useRef(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const backupInputRef = useRef<HTMLInputElement>(null);

  // بازفشرده‌سازی در صورت تغییر اسلایدرهای کیفیت یا حداکثر اندازه
  useEffect(() => {
    if (rawFiles.length > 0) {
      processSelectedFiles(rawFiles);
    }
  }, [compressQuality, compressMaxDim]);

  /**
   * تابع فشرده‌سازی خودکار و سریع عکس‌ها به فرمت مدرن WebP با Canvas
   */
  const processSelectedFiles = async (files: File[]) => {
    try {
      setIsProcessing(true);
      setUploadedMainUrl('');
      setCompressedResults([]);
      const res = await compressMultipleImagesToWebP(files, compressMaxDim, compressQuality);
      setCompressedResults(res.results);
      setOverallStats({
        origKB: res.totalOriginalKB,
        compKB: res.totalCompressedKB,
        percent: res.overallReductionPercent,
      });
    } catch (err) {
      console.error('خطا در فشرده‌سازی:', err);
    } finally {
      setIsProcessing(false);
    }
  };

  /**
   * دریافت فایل‌ها از دیالوگ یا درگ‌اند‌دراپ
   */
  const handleFilesChosen = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setRawFiles(files);
    processSelectedFiles(files);
  };

  /**
   * بررسی رمز ورود
   */
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const result = await checkAdminPasscode(pinInput);
    if (result.ok) {
      setIsAuthenticated(true);
      setSessionAuthenticated(true);
      setPinError(false);
      setPinErrorMessage(null);
    } else {
      setPinError(true);
      setPinErrorMessage(result.error || null);
    }
  };

  /**
   * خروج از پنل مدیریت
   */
  const handleLogout = () => {
    fetch('/api/auth/verify', { method: 'DELETE', credentials: 'same-origin' }).catch(() => {});
    setIsAuthenticated(false);
    setSessionAuthenticated(false);
    setPinInput('');
  };

  /**
   * یک دکمه برای همه‌چیز: عکس تحلیل می‌شود و عنوان، توضیح، مکان، دسته،
   * دوربین، لنز و تگ‌ها به‌صورت فارسی و انگلیسی در فرم پر می‌شوند.
   * ترجمه‌ی دستی فیلدها لازم نیست؛ سرور هنگام انتشار کمبودها را خودکار
   * ترجمه می‌کند.
   */
  /**
   * فایل‌هایی که قبل از فعال شدن دسترسی عمومی آپلود شده‌اند را یک‌جا اصلاح می‌کند
   * تا مرورگر بتواند آن‌ها را مستقیم از آروان بارگذاری کند.
   */
  const handleFixArvanAcl = async () => {
    setArvanAclBusy(true);
    setArvanAclMsg(isFa ? 'در حال اصلاح دسترسی فایل‌ها...' : 'Fixing file permissions...');
    try {
      const response = await fetch('/api/upload/arvan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ action: 'acl-scan' }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        success?: boolean;
        total?: number;
        fixed?: number;
        failed?: string[];
        error?: string;
      };
      if (!response.ok || !data.success) {
        throw new Error(data.error || 'اصلاح دسترسی ناموفق بود.');
      }
      setArvanAclMsg(
        isFa
          ? `${data.fixed ?? 0} فایل از ${data.total ?? 0} فایل عمومی شد.`
          : `${data.fixed ?? 0} of ${data.total ?? 0} files made public.`,
      );
    } catch (error) {
      setArvanAclMsg(error instanceof Error ? error.message : 'اصلاح دسترسی ناموفق بود.');
    } finally {
      setArvanAclBusy(false);
    }
  };

  /**
   * محتوایی که فقط در همین مرورگر مانده (پیش‌نویس جدید یا اسنپ‌شات قدیمی)
   * را پیدا می‌کند و پس از تأیید کاربر به نسخه‌ی زنده منتشر می‌کند.
   */
  const handleRecoverLocalDraft = async () => {
    setRecoveryBusy(true);
    setRecoveryMsg(null);
    try {
      const candidates: SiteContent[] = [];
      const draft = getDraft();
      if (draft) candidates.push(draft);
      const snapshot = getPublishSnapshot();
      if (snapshot?.content) candidates.push(snapshot.content);
      try {
        const raw = window.localStorage.getItem('sina_portfolio_site_data_v5');
        if (raw) {
          const parsed = JSON.parse(raw) as SiteContent;
          if (parsed?.profile) candidates.push(parsed);
        }
      } catch {
        // Ignore a corrupt legacy value.
      }
      if (candidates.length === 0) {
        setRecoveryMsg(isFa ? 'پیش‌نویس محلی پیدا نشد.' : 'No local draft found.');
        return;
      }
      const score = (item: SiteContent) =>
        (item.photos?.length || 0) * 10 +
        (item.expeditions?.length || 0) +
        (item.articles?.length || 0);
      const best = candidates.sort((a, b) => score(b) - score(a))[0];
      setRecoveryMsg(
        isFa
          ? `نسخه‌ی محلی با ${best.photos?.length || 0} عکس، ${best.expeditions?.length || 0} سفر و ${best.articles?.length || 0} مقاله پیدا شد؛ در حال انتشار...`
          : 'Local draft found; publishing...',
      );
      await persistContent(best);
      setRecoveryMsg(
        isFa
          ? 'نسخه‌ی محلی با موفقیت به نسخه‌ی زنده منتقل شد.'
          : 'Local draft published.',
      );
    } catch (error) {
      setRecoveryMsg(
        error instanceof Error ? error.message : isFa ? 'بازیابی ناموفق بود.' : 'Recovery failed.',
      );
    } finally {
      setRecoveryBusy(false);
    }
  };

  const handleListArvanFiles = async () => {
    setArvanFilesBusy(true);
    setArvanFilesMsg(null);
    try {
      const response = await fetch('/api/upload/arvan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ action: 'list-all' }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        success?: boolean;
        total?: number;
        keys?: string[];
        error?: string;
      };
      if (!response.ok || !data.success) {
        throw new Error(data.error || 'فهرست فایل‌های آروان دریافت نشد.');
      }
      setArvanFilesMsg(
        isFa
          ? `${data.total ?? data.keys?.length ?? 0} فایل در آروان پیدا شد. جدیدترین‌ها: ${
              (data.keys || []).slice(-5).join('، ') || '—'
            }`
          : `${data.total ?? 0} Arvan files found.`,
      );
    } catch (error) {
      setArvanFilesMsg(error instanceof Error ? error.message : 'دریافت فهرست ناموفق بود.');
    } finally {
      setArvanFilesBusy(false);
    }
  };

  const handleAiSuggestPhoto = async (mode: 'all' | 'title' | 'description' = 'all') => {
    if (isProcessing) {
      notify(isFa ? 'کمی صبر کن تا فشرده‌سازی عکس تمام شود.' : 'Wait for photo compression to finish.');
      return;
    }
    let currentImage =
      compressedResults.length > 0 ? compressedResults[0].dataUrl : photoImageUrl;

    if (!currentImage) {
      notify(isFa ? 'اول یک عکس انتخاب یا آپلود کن.' : 'Pick or upload a photo first.');
      return;
    }

    try {
      setIsAiSuggesting(true);
      setAiSuggestError(null);

      // ترتیب کار عمداً این است: اول فشرده‌سازی، بعد ارسال به جمینای.
      // بدنه‌ی درخواست هوش مصنوعی باید کوچک بماند؛ روی این شبکه هر درخواست
      // سنگین قطع می‌شود. پس نسخه‌ی فشرده در مخزن ذخیره می‌شود و بعد فقط
      // آدرسش به جمینای می‌رود.
      if (currentImage.startsWith('data:')) {
        const approxBytes = Math.floor((currentImage.length * 3) / 4);
        if (approxBytes > AI_MAX_BYTES) {
          setUploadMsg(isFa ? 'در حال فشرده‌سازی بیشتر عکس...' : 'Compressing photo...');
          currentImage = await shrinkDataUrl(currentImage, 1024, 0.6);
        }
        setUploadMsg(
          isFa ? 'در حال بارگذاری عکس برای تحلیل هوش مصنوعی...' : 'Uploading photo for AI analysis...',
        );
        const upload = await smartUploadImage(currentImage, `ai_${Date.now()}`);
        if (!upload.success || !upload.publicUrl) {
          throw new Error(upload.error || 'بارگذاری عکس برای تحلیل ناموفق بود.');
        }
        currentImage = upload.publicUrl;
        setPhotoImageUrl(upload.publicUrl);
        setUploadedMainUrl(upload.publicUrl);
      }

      const galleryUrls: string[] = compressedResults.length === 0
        ? content.photos.find((photo) => photo.id === editingPhotoId)?.galleryImages?.slice(0, 4) || []
        : [];
      for (const [index, image] of compressedResults.slice(1, 5).entries()) {
        setUploadMsg(isFa ? `در حال بارگذاری عکس ${index + 2} از آلبوم...` : `Uploading gallery photo ${index + 2}...`);
        const compactImage = await shrinkDataUrl(image.dataUrl, 800, 0.55);
        const upload = await smartUploadImage(compactImage, `ai_${Date.now()}_${index + 2}`);
        if (!upload.success || !upload.publicUrl) {
          throw new Error(upload.error || (isFa ? `بارگذاری عکس ${index + 2} ناموفق بود.` : `Could not upload gallery photo ${index + 2}.`));
        }
        galleryUrls.push(upload.publicUrl);
      }

      setUploadMsg(isFa ? 'در حال ارسال عکس‌های بارگذاری‌شده برای تحلیل...' : 'Sending uploaded photos for analysis...');
      const res = await fetch('/api/gemini/suggest-photo-details', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          imageUrl: currentImage,
          titleHint: photoTitleFa || undefined,
          descriptionHint: photoDescFa || undefined,
          categoryHint: `${photoPortfolioScope === 'travel' ? 'سفر و روایت شخصی' : 'نمونه‌کار حرفه‌ای'} / ${PHOTO_CATEGORIES.find((category) => category.id === photoCommercialCategory)?.titleFa || content.commercialCategories?.find((category) => category.id === photoCommercialCategory)?.titleFa || photoCommercialCategory} / ${photoSubcategory}`,
          mode,
          galleryUrls,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !data.suggestion) {
        throw new Error(data.error || 'تحلیل عکس انجام نشد.');
      }

      const suggestion = data.suggestion as AiPhotoSuggestion;
      if (mode === 'title') setAiTitleOptions(suggestion.titleOptions?.length ? suggestion.titleOptions : suggestion.titleFa ? [suggestion.titleFa] : []);
      if (suggestion.titleFa && mode === 'all') setPhotoTitleFa(suggestion.titleFa);
      if (mode === 'all' && suggestion.titleEn) setPhotoTitleEn(suggestion.titleEn);
      if (suggestion.category && mode === 'all') setPhotoCategory(suggestion.category);
      if (mode === 'all' && suggestion.locationFa) setPhotoLocationFa(suggestion.locationFa);
      if (mode === 'all' && suggestion.locationEn) setPhotoLocationEn(suggestion.locationEn);
      if (suggestion.descriptionFa && mode !== 'title') setPhotoDescFa(suggestion.descriptionFa);
      if (mode === 'all' && suggestion.descriptionEn) setPhotoDescEn(suggestion.descriptionEn);
      if (mode === 'all' && (suggestion.camera || suggestion.lens)) {
        const equipment = content.equipment || [];
        const suggestedGearIds = equipment
          .filter((item) => {
            const suggestedName = item.category === 'cameras' ? suggestion.camera : item.category === 'lenses' ? suggestion.lens : '';
            return Boolean(suggestedName && item.name.trim().toLocaleLowerCase() === suggestedName.trim().toLocaleLowerCase());
          })
          .map((item) => item.id);
        if (suggestedGearIds.length > 0) {
          setPhotoGearIds((current) => Array.from(new Set([...current, ...suggestedGearIds])));
        }
      }
      if (suggestion.suggestedPriceToman) setPhotoPriceToman(suggestion.suggestedPriceToman);
      if (suggestion.suggestedPriceUsd) setPhotoPriceUsd(suggestion.suggestedPriceUsd);

      notify(
        isFa
          ? 'فیلدها با پیشنهاد هوش مصنوعی پر شدند؛ هر جا لازم بود خودت اصلاح کن.'
          : 'Fields filled by AI. Edit anything you like.',
        'success',
      );
    } catch (err: any) {
      const message = err?.message || 'تحلیل عکس انجام نشد.';
      setAiSuggestError(message);
      notifyError(message);
    } finally {
      setIsAiSuggesting(false);
      setUploadMsg(null);
    }
  };

  // =========================================================================
  // ۱. مدیریت گالری و آثار عکاسی (Photography & Albums)
  // =========================================================================

  /**
   * آماده‌سازی فرم برای ویرایش یک عکس موجود
   */
  /**
   * آماده‌سازی فرم برای ویرایش یک عکس موجود
   */
  const handleStartEditPhoto = (photo: PhotoItem) => {
    setEditingPhotoId(photo.id);
    setPhotoTitleFa(photo.titleFa);
    setPhotoTitleEn(photo.titleEn);
    setPhotoCategory(photo.category);
    setPhotoLocationFa(photo.locationFa);
    setPhotoLocationEn(photo.locationEn);
    setPhotoYear(photo.year);
    setPhotoDescFa(photo.descriptionFa);
    setPhotoDescEn(photo.descriptionEn);
    setPhotoPriceToman(photo.printPriceToman);
    setPhotoPriceUsd(photo.printPriceUsd);
    setPhotoPrintAvail(photo.printAvailable);
    setPhotoImageUrl(photo.imageUrl);
    setUploadedMainUrl('');
    setPhotoVideos(photo.videos || []);
    setVideoUrlInput('');
    setVideoTitleInput('');
    setVideoSourceTarget(null);
    // فیلدهای تکمیلی داینامیک CMS
    const homeChoice = content.homeSlides?.find((item) => item.collection === 'photos' && item.id === photo.id);
    setPhotoShowOnHome(homeChoice?.general ?? photo.showOnHome ?? false);
    setPhotoShowOnFacet(homeChoice?.facet ?? photo.showOnHome ?? false);
    setPhotoPortfolioScope(photo.portfolioScope || 'commercial');
    setPhotoCommercialCategory(photo.commercialCategory || '');
    setPhotoSubcategory(photo.photoSubcategory || '');
    setPhotoNatureTags(photo.natureTags || []);
    setPhotoClientName(photo.clientName || '');
    setPhotoClientInfo(photo.clientInfo || '');
    const equipment = content.equipment || [];
    const existingGearIds = (photo.gearIds || []).map(
      (gearId) => equipment.find((item) => item.id === gearId || item.name === gearId)?.id || gearId,
    );
    const normalizedCamera = photo.camera?.trim().toLocaleLowerCase();
    const normalizedLens = photo.lens?.trim().toLocaleLowerCase();
    const legacyGearIds = equipment
      .filter((item) =>
        (item.category === 'cameras' && normalizedCamera && item.name.trim().toLocaleLowerCase() === normalizedCamera) ||
        (item.category === 'lenses' && normalizedLens && item.name.trim().toLocaleLowerCase() === normalizedLens),
      )
      .map((item) => item.id);
    setPhotoGearIds(existingGearIds.length > 0 ? existingGearIds : legacyGearIds);
    setPhotoTechniques(photo.techniques || []);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  /**
   * انصراف از ویرایش عکس
   */
  const handleCancelEditPhoto = () => {
    setEditingPhotoId(null);
    setPhotoTitleFa('');
    setAiTitleOptions([]);
    setPhotoTitleEn('');
    setPhotoLocationFa('');
    setPhotoLocationEn('');
    setPhotoDescFa('');
    setPhotoDescEn('');
    setPhotoImageUrl('');
    setUploadedMainUrl('');
    setPhotoVideos([]);
    setVideoUrlInput('');
    setVideoTitleInput('');
    setVideoSourceTarget(null);
    setPhotoShowOnHome(false);
    setPhotoShowOnFacet(false);
    setPhotoPortfolioScope('commercial');
    setPhotoCommercialCategory('');
    setPhotoSubcategory('');
    setPhotoNatureTags([]);
    setPhotoClientName('');
    setPhotoClientInfo('');
    setPhotoGearIds([]);
    setPhotoTechniques([]);
    setQuickNewTechInput('');
    setRawFiles([]);
    setCompressedResults([]);
    setOverallStats(null);
  };

  /**
   * ثبت عکس جدید یا به‌روزرسانی عکس در حال ویرایش
   */
  const handleAddVideo = () => {
    const url = videoUrlInput.trim();
    if (!/^https?:\/\//i.test(url)) {
      notifyError(
        isFa
          ? 'لینک ویدیو باید با http یا https شروع شود.'
          : 'Video link must start with http or https.',
      );
      return;
    }

    const source: VideoSource = {
      id: `src-${Date.now()}`,
      provider: detectVideoProvider(url),
      url,
    };

    if (videoSourceTarget) {
      const target = photoVideos.find((video) => video.id === videoSourceTarget);
      if (!target) {
        setVideoSourceTarget(null);
        return;
      }
      const existingSources = target.sources?.length
        ? target.sources
        : [
            {
              id: `src-${target.id}`,
              provider: detectVideoProvider(target.url),
              url: target.url,
            } satisfies VideoSource,
          ];
      if (existingSources.some((item) => item.url === url)) {
        notifyError(isFa ? 'این منبع قبلاً برای همین ویدیو ثبت شده است.' : 'Source already added.');
        return;
      }
      setPhotoVideos(
        photoVideos.map((video) =>
          video.id === videoSourceTarget
            ? { ...video, sources: [...existingSources, source] }
            : video,
        ),
      );
      setVideoSourceTarget(null);
    } else {
      if (photoVideos.some((video) => video.url === url)) {
        notifyError(isFa ? 'این ویدیو قبلاً اضافه شده است.' : 'This video is already added.');
        return;
      }
      setPhotoVideos([
        ...photoVideos,
        {
          id: `video-${Date.now()}`,
          url,
          sources: [source],
          titleFa: videoTitleInput.trim() || undefined,
        },
      ]);
    }

    setVideoUrlInput('');
    setVideoTitleInput('');
  };

  const handleRemoveVideo = (id: string) => {
    setPhotoVideos(photoVideos.filter((video) => video.id !== id));
    if (videoSourceTarget === id) setVideoSourceTarget(null);
  };

  const handleRemoveVideoSource = (videoId: string, sourceId: string) => {
    setPhotoVideos(
      photoVideos.map((video) => {
        if (video.id !== videoId || !video.sources) return video;
        const sources = video.sources.filter((source) => source.id !== sourceId);
        if (sources.length === 0) return video;
        return { ...video, sources, url: sources[0].url };
      }),
    );
  };

  const handleVideoFileChosen = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setVideoUploadProgress(0);
    try {
      const uploaded = await uploadFileToArvan(file, {
        filename: file.name,
        mimeType: file.type || 'video/mp4',
        kind: 'video',
        fingerprint: `${file.name}|${file.size}|${file.lastModified}`,
        onProgress: (loaded, total) => {
          setVideoUploadProgress(total > 0 ? Math.round((loaded / total) * 100) : 0);
        },
      });
      const source: VideoSource = {
        id: `src-${Date.now()}`,
        provider: 'arvan',
        url: uploaded.publicUrl,
      };
      setPhotoVideos((previous) => [
        ...previous,
        {
          id: `video-${Date.now()}`,
          url: uploaded.publicUrl,
          sources: [source],
          arvanKey: uploaded.key,
          titleFa: videoTitleInput.trim() || file.name,
        },
      ]);
      notify(
        uploaded.resumed
          ? (isFa ? 'آپلود قبلی ادامه یافت و ویدیو ثبت شد.' : 'Resumed upload finished.')
          : (isFa ? 'ویدیو در آروان ذخیره شد.' : 'Video saved to Arvan.'),
      );
    } catch (error) {
      notifyError(
        isFa
          ? `آپلود ویدیو ناموفق بود: ${
              error instanceof Error ? error.message : 'خطای ناشناخته'
            }`
          : 'Video upload failed.',
      );
    } finally {
      setVideoUploadProgress(null);
    }
  };

  const handleSavePhoto = async (e: React.FormEvent) => {
    e.preventDefault();

    try {
      setIsProcessing(true);
      let mainImageUrl = photoImageUrl;
      let additionalImages: string[] = [];

      // تصاویر جدید فقط پس از ذخیره موفق در آروان (یا گیت‌هاب) به محتوا اضافه می‌شوند.
      if (compressedResults.length > 0) {
        setUploadMsg('در حال بارگذاری تصاویر در فضای ابری آروان...');
        if (uploadedMainUrl && uploadedMainUrl === photoImageUrl) {
          // عکس اصلی قبلاً (مثلاً هنگام تحلیل هوش مصنوعی) بارگذاری شده است.
          mainImageUrl = uploadedMainUrl;
        } else {
          const mainUpload = await smartUploadImage(
            compressedResults[0].dataUrl,
            `photo_${Date.now()}`,
            (loaded, total) => {
              if (total > 0) {
                setUploadMsg(`آپلود تصویر اصلی: ${Math.round((loaded / total) * 100)}%`);
              }
            },
          );
          if (!mainUpload.success || !mainUpload.publicUrl) throw new Error(mainUpload.error || 'بارگذاری تصویر اصلی ناموفق بود.');
          mainImageUrl = mainUpload.publicUrl;
          if (mainUpload.warning) notify(mainUpload.warning);
        }

        for (let i = 1; i < compressedResults.length; i++) {
          const subUpload = await smartUploadImage(
            compressedResults[i].dataUrl,
            `sub_${Date.now()}_${i}`,
            (loaded, total) => {
              if (total > 0) {
                setUploadMsg(
                  `آپلود تصویر ${i + 1} از ${compressedResults.length}: ${Math.round(
                    (loaded / total) * 100,
                  )}%`,
                );
              }
            },
          );
          if (!subUpload.success || !subUpload.publicUrl) throw new Error(subUpload.error || `بارگذاری تصویر ${i + 1} ناموفق بود.`);
          additionalImages.push(subUpload.publicUrl);
        }
      }

      if (!mainImageUrl && photoVideos.length === 0) {
        notify(
          isFa
            ? 'لطفاً یک تصویر بارگذاری کنید یا حداقل یک لینک ویدیو اضافه کنید.'
            : 'Please add an image or at least one video link.',
        );
        return;
      }

      const isAlbum = additionalImages.length > 0;

      if (editingPhotoId) {
        // به‌روزرسانی اثر موجود
        const updatedPhotos = content.photos.map((p) => {
          if (p.id === editingPhotoId) {
            return {
              ...p,
              titleFa: photoTitleFa || p.titleFa,
              titleEn: photoTitleFa !== p.titleFa ? '' : p.titleEn,
              category: photoCategory,
              locationFa: photoLocationFa || p.locationFa,
              locationEn: photoLocationFa !== p.locationFa ? '' : p.locationEn,
              year: photoYear,
              camera: (content.equipment || []).filter((item) => photoGearIds.includes(item.id) && item.category === 'cameras').map((item) => item.name).join(', ') || p.camera,
              lens: (content.equipment || []).filter((item) => photoGearIds.includes(item.id) && item.category === 'lenses').map((item) => item.name).join(', ') || p.lens,
              imageUrl: mainImageUrl,
              galleryImages: additionalImages.length > 0 ? additionalImages : p.galleryImages,
              isAlbum: additionalImages.length > 0 ? true : p.isAlbum,
              videos: photoVideos.length > 0 ? photoVideos : undefined,
              isVideo: photoVideos.length > 0,
              descriptionFa: photoDescFa,
              descriptionEn: photoDescFa !== p.descriptionFa ? '' : p.descriptionEn,
              printAvailable: photoPrintAvail,
              printPriceToman: photoPriceToman,
              printPriceUsd: photoPriceUsd,
              showOnHome: photoShowOnHome,
              portfolioScope: photoPortfolioScope,
              commercialCategory: photoCommercialCategory,
              photoSubcategory,
              natureTags: photoCommercialCategory === 'nature' ? photoNatureTags : [],
              clientName: photoClientName,
              clientInfo: photoClientInfo,
              gearIds: photoGearIds,
              techniques: photoTechniques,
            };
          }
          return p;
        });

        const homeSlides = [...(content.homeSlides || []).filter((item) => item.collection !== 'photos' || item.id !== editingPhotoId), { collection: 'photos' as const, id: editingPhotoId, general: photoShowOnHome, facet: photoShowOnFacet }];
        void persistContent({ ...content, photos: updatedPhotos, homeSlides });
        notify(isFa ? 'اثر با موفقیت ویرایش شد!' : 'Photo updated.');
      } else {
        // ایجاد اثر یا آلبوم جدید
        const newPhoto: PhotoItem = {
          id: `photo-${Date.now()}`,
          titleFa: photoTitleFa || (isAlbum ? 'آلبوم عکس‌های تازه' : 'اثر عکاسی برگزیده'),
          titleEn: '',
          category: photoCategory,
          locationFa: photoLocationFa || 'ایران',
          locationEn: '',
          year: photoYear || '1403',
          imageUrl: mainImageUrl,
          galleryImages: additionalImages,
          isAlbum: isAlbum,
          videos: photoVideos.length > 0 ? photoVideos : undefined,
          isVideo: photoVideos.length > 0,
          camera: (content.equipment || []).filter((item) => photoGearIds.includes(item.id) && item.category === 'cameras').map((item) => item.name).join(', '),
          lens: (content.equipment || []).filter((item) => photoGearIds.includes(item.id) && item.category === 'lenses').map((item) => item.name).join(', '),
          exif: {
            focalLength: '35mm',
            aperture: 'f/4.0',
            shutter: '1/250s',
            iso: '100',
          },
          descriptionFa: photoDescFa || (isAlbum ? `مجموعه شامل ${compressedResults.length} تصویر اختصاصی` : 'ثبت‌شده توسط سینا ضرغامی'),
          descriptionEn: '',
          printAvailable: photoPrintAvail,
          printPriceToman: photoPriceToman,
          printPriceUsd: photoPriceUsd,
          showOnHome: photoShowOnHome,
          portfolioScope: photoPortfolioScope,
          commercialCategory: photoCommercialCategory,
          photoSubcategory,
          natureTags: photoCommercialCategory === 'nature' ? photoNatureTags : [],
          clientName: photoClientName,
          clientInfo: photoClientInfo,
          gearIds: photoGearIds,
          techniques: photoTechniques,
        };

        const homeSlides = [...(content.homeSlides || []), { collection: 'photos' as const, id: newPhoto.id, general: photoShowOnHome, facet: photoShowOnFacet }];
        void persistContent({ ...content, photos: [newPhoto, ...content.photos], homeSlides });
        notify(isFa ? (isAlbum ? `آلبوم با ${1 + additionalImages.length} عکس منتشر شد!` : 'اثر در گالری ثبت گردید!') : 'Published!');
      }

      handleCancelEditPhoto();
    } catch (err: any) {
      notify(`خطا: ${err.message}`);
    } finally {
      setIsProcessing(false);
      setUploadMsg(null);
    }
  };

  /**
   * ستاره‌دار کردن یا لغو ستاره برای نمایش در ویترین صفحه اصلی با ۱ کلیک
   */
  const handleTogglePhotoShowOnHome = (id: string) => {
    const existing = content.homeSlides?.find((item) => item.collection === 'photos' && item.id === id);
    const current = content.photos.find((photo) => photo.id === id);
    const general = !(existing?.general ?? current?.showOnHome ?? false);
    const updatedPhotos = content.photos.map((p) => {
      if (p.id === id) {
        return { ...p, showOnHome: general };
      }
      return p;
    });
    const homeSlides = [...(content.homeSlides || []).filter((item) => item.collection !== 'photos' || item.id !== id), { collection: 'photos' as const, id, general, facet: existing?.facet ?? current?.showOnHome ?? false }];
    void persistContent({ ...content, photos: updatedPhotos, homeSlides });
  };

  /**
   * افزودن سریع تکنیک جدید به بانک تکنیک‌ها و انتساب خودکار به فرم جاری
   */
  const handleQuickAddTechnique = () => {
    if (!quickNewTechInput.trim()) return;
    const name = quickNewTechInput.trim();
    const id = `tech-${Date.now()}`;
    const newTech: DefinedTechnique = {
      id,
      nameFa: name,
      nameEn: name,
      descriptionFa: `تکنیک اختصاصی ${name}`,
    };
    const currentList = content.definedTechniques || [];
    void persistContent({
      ...content,
      definedTechniques: [...currentList, newTech],
    });
    if (!photoTechniques.includes(name)) {
      setPhotoTechniques([...photoTechniques, name]);
    }
    setQuickNewTechInput('');
  };

  /**
   * حذف قطعی یک عکس از سایت
   */
  const handleDeletePhoto = (id: string) => {
    if (confirm(isFa ? 'آیا از حذف این اثر از گالری اطمینان دارید؟' : 'Delete photo?')) {
      void persistContent({
        ...content,
        photos: content.photos.filter((p) => p.id !== id),
      });
      if (editingPhotoId === id) handleCancelEditPhoto();
    }
  };

  /**
   * جابجایی اولویت نمایش اثر در صفحه
   */
  const handleMovePhoto = (index: number, direction: 'up' | 'down') => {
    const newPhotos = [...content.photos];
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= newPhotos.length) return;
    const temp = newPhotos[index];
    newPhotos[index] = newPhotos[targetIdx];
    newPhotos[targetIdx] = temp;
    void persistContent({ ...content, photos: newPhotos });
  };

  // =========================================================================
  // ۲. مدیریت پلتفرم‌ها و ابزارهای ساخته‌شده (Software & Web Platforms)
  // =========================================================================

  /**
   * شروع ویرایش نرم‌افزار موجود
   */
  const handleStartEditSoftware = (soft: SoftwareItem) => {
    setEditingSoftId(soft.id);
    setSoftTitle(soft.title);
    setSoftCoverImage(soft.coverImage || '');
    setSoftTaglineFa(soft.taglineFa);
    setSoftTaglineEn(soft.taglineEn);
    setSoftDescFa(soft.descriptionFa);
    setSoftDescEn(soft.descriptionEn);
    setSoftTech(soft.techStack.join(', '));
    setSoftCategory(soft.category);
    setSoftLiveUrl(soft.liveUrl || '');
    setSoftGithubUrl(soft.githubUrl || '');
  };

  const handleCancelEditSoftware = () => {
    setEditingSoftId(null);
    setSoftTitle('');
    setSoftCoverImage('');
    setSoftTaglineFa('');
    setSoftTaglineEn('');
    setSoftDescFa('');
    setSoftDescEn('');
    setSoftLiveUrl('');
    setSoftGithubUrl('');
  };

  /**
   * ثبت یا ذخیره ویرایش نرم‌افزار
   */
  const handleSaveSoftware = (e: React.FormEvent) => {
    e.preventDefault();
    if (!softTitle.trim()) return;

    const techArray = softTech.split(',').map((t) => t.trim()).filter(Boolean);

    if (editingSoftId) {
      const updatedList = content.software.map((s) => {
        if (s.id === editingSoftId) {
          return {
            ...s,
            title: softTitle,
            coverImage: softCoverImage.trim() || undefined,
            taglineFa: softTaglineFa,
            taglineEn: softTaglineEn || softTaglineFa,
            descriptionFa: softDescFa,
            descriptionEn: softDescEn || softDescFa,
            techStack: techArray,
            category: softCategory,
            liveUrl: softLiveUrl.trim() || undefined,
            githubUrl: softGithubUrl.trim() || undefined,
          };
        }
        return s;
      });

      void persistContent({ ...content, software: updatedList });
      notify(isFa ? 'پروژه نرم‌افزاری ویرایش شد!' : 'Software updated.');
    } else {
      const newSoft: SoftwareItem = {
        id: `soft-${Date.now()}`,
        title: softTitle,
        coverImage: softCoverImage.trim() || undefined,
        taglineFa: softTaglineFa || 'پلتفرم نرم‌افزاری اختصاصی',
        taglineEn: softTaglineEn || 'Specialized Software Platform',
        descriptionFa: softDescFa || 'توسعه‌یافته توسط سینا ضرغامی با فناوری‌های روز.',
        descriptionEn: softDescEn || 'Crafted with modern engineering principles.',
        techStack: techArray.length > 0 ? techArray : ['React', 'TypeScript'],
        year: new Date().getFullYear().toString(),
        liveUrl: softLiveUrl.trim() || undefined,
        githubUrl: softGithubUrl.trim() || undefined,
        category: softCategory,
      };

      void persistContent({ ...content, software: [newSoft, ...content.software] });
      notify(isFa ? 'پروژه نرم‌افزاری جدید اضافه گردید!' : 'Software created.');
    }

    handleCancelEditSoftware();
  };

  /**
   * حذف پروژه نرم‌افزاری
   */
  const handleDeleteSoftware = (id: string) => {
    if (confirm(isFa ? 'آیا این پروژه نرم‌افزاری حذف شود؟' : 'Delete software?')) {
      void persistContent({
        ...content,
        software: content.software.filter((s) => s.id !== id),
      });
      if (editingSoftId === id) handleCancelEditSoftware();
    }
  };

  const handleMoveSoftware = (index: number, direction: 'up' | 'down') => {
    const list = [...content.software];
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= list.length) return;
    const temp = list[index];
    list[index] = list[targetIdx];
    list[targetIdx] = temp;
    void persistContent({ ...content, software: list });
  };

  // =========================================================================
  // ۳. مدیریت سفرها و تورها (Expeditions & Tours)
  // =========================================================================

  const handleStartEditExpedition = (exp: ExpeditionItem) => {
    setEditingExpId(exp.id);
    setExpTitleFa(exp.titleFa);
    setExpTitleEn(exp.titleEn);
    setExpLocationFa(exp.locationFa);
    setExpLocationEn(exp.locationEn);
    setExpDurationFa(exp.durationFa);
    setExpDurationEn(exp.durationEn);
    setExpSeasonFa(exp.seasonFa);
    setExpSeasonEn(exp.seasonEn);
    setExpDifficultyFa(exp.difficultyFa);
    setExpDifficultyEn(exp.difficultyEn);
    setExpDescFa(exp.descriptionFa);
    setExpDescEn(exp.descriptionEn);
    setExpImage(exp.coverImage);
    setExpBookingOpen(exp.bookingOpen);
  };

  const handleCancelEditExpedition = () => {
    setEditingExpId(null);
    setExpTitleFa('');
    setExpTitleEn('');
    setExpLocationFa('');
    setExpLocationEn('');
    setExpDescFa('');
    setExpDescEn('');
    setExpImage('');
  };

  const handleSaveExpedition = (e: React.FormEvent) => {
    e.preventDefault();
    if (!expTitleFa.trim()) return;

    if (editingExpId) {
      const updatedList = content.expeditions.map((ex) => {
        if (ex.id === editingExpId) {
          return {
            ...ex,
            titleFa: expTitleFa,
            titleEn: expTitleEn || expTitleFa,
            locationFa: expLocationFa,
            locationEn: expLocationEn || expLocationFa,
            durationFa: expDurationFa,
            durationEn: expDurationEn || expDurationFa,
            seasonFa: expSeasonFa,
            seasonEn: expSeasonEn || expSeasonFa,
            difficultyFa: expDifficultyFa,
            difficultyEn: expDifficultyEn,
            coverImage: expImage || ex.coverImage,
            descriptionFa: expDescFa,
            descriptionEn: expDescEn || expDescFa,
            bookingOpen: expBookingOpen,
          };
        }
        return ex;
      });

      void persistContent({ ...content, expeditions: updatedList });
      notify(isFa ? 'مشخصات سفر ویرایش شد!' : 'Expedition updated.');
    } else {
      const newExp: ExpeditionItem = {
        id: `exp-${Date.now()}`,
        titleFa: expTitleFa,
        titleEn: expTitleEn || expTitleFa,
        locationFa: expLocationFa || 'ایران',
        locationEn: expLocationEn || 'Iran',
        durationFa: expDurationFa,
        durationEn: expDurationEn || expDurationFa,
        seasonFa: expSeasonFa,
        seasonEn: expSeasonEn || expSeasonFa,
        coverImage: expImage || '',
        descriptionFa: expDescFa || 'سفر اکتشافی و مسترکلاس میدانی عکاسی به سرپرستی سینا ضرغامی.',
        descriptionEn: expDescEn || 'Field photography expedition led by Sina Zarghami.',
        highlightsFa: ['پیمایش تخصصی با خودروهای آفرود مجهز', 'ورکشاپ عکاسی شب و رصد آسمان تاریک'],
        highlightsEn: ['4x4 Overland Exploration', 'Dark Sky Astrophotography Masterclass'],
        bookingOpen: expBookingOpen,
        difficultyFa: expDifficultyFa,
        difficultyEn: expDifficultyEn,
      };

      void persistContent({ ...content, expeditions: [newExp, ...content.expeditions] });
      notify(isFa ? 'سفر جدید با موفقیت اضافه شد!' : 'Expedition added.');
    }

    handleCancelEditExpedition();
  };

  const handleDeleteExpedition = (id: string) => {
    if (confirm(isFa ? 'آیا این سفر از لیست حذف شود؟' : 'Delete expedition?')) {
      void persistContent({
        ...content,
        expeditions: content.expeditions.filter((e) => e.id !== id),
      });
      if (editingExpId === id) handleCancelEditExpedition();
    }
  };

  const handleMoveExpedition = (index: number, direction: 'up' | 'down') => {
    const list = [...content.expeditions];
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= list.length) return;
    const temp = list[index];
    list[index] = list[targetIdx];
    list[targetIdx] = temp;
    void persistContent({ ...content, expeditions: list });
  };

  // =========================================================================
  // ۴. مدیریت کتاب‌ها و انتشارات (Books & Publications)
  // =========================================================================

  const handleStartEditBook = (book: BookItem) => {
    setEditingBookId(book.id);
    setBookTitleFa(book.titleFa);
    setBookTitleEn(book.titleEn);
    setBookSubtitleFa(book.subtitleFa);
    setBookSubtitleEn(book.subtitleEn);
    setBookStatusFa(book.statusFa);
    setBookStatusEn(book.statusEn);
    setBookCoverImage(book.coverImage);
    setBookDescFa(book.descriptionFa);
    setBookDescEn(book.descriptionEn);
    setBookPublisherFa(book.publisherFa);
    setBookPublisherEn(book.publisherEn);
    setBookReleaseYear(book.releaseYear);
    setBookPages(book.pages);
  };

  const handleCancelEditBook = () => {
    setEditingBookId(null);
    setBookTitleFa('');
    setBookTitleEn('');
    setBookSubtitleFa('');
    setBookSubtitleEn('');
    setBookDescFa('');
    setBookDescEn('');
    setBookCoverImage('');
  };

  const handleSaveBook = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookTitleFa.trim()) return;

    if (editingBookId) {
      const updatedList = (content.books || []).map((b) => {
        if (b.id === editingBookId) {
          return {
            ...b,
            titleFa: bookTitleFa,
            titleEn: bookTitleEn || bookTitleFa,
            subtitleFa: bookSubtitleFa,
            subtitleEn: bookSubtitleEn || bookSubtitleFa,
            statusFa: bookStatusFa,
            statusEn: bookStatusEn,
            coverImage: bookCoverImage || b.coverImage,
            descriptionFa: bookDescFa,
            descriptionEn: bookDescEn || bookDescFa,
            publisherFa: bookPublisherFa,
            publisherEn: bookPublisherEn,
            releaseYear: bookReleaseYear,
            pages: bookPages,
          };
        }
        return b;
      });

      void persistContent({ ...content, books: updatedList });
      notify(isFa ? 'اطلاعات کتاب با موفقیت ویرایش شد!' : 'Book updated.');
    } else {
      const newBook: BookItem = {
        id: `book-${Date.now()}`,
        titleFa: bookTitleFa,
        titleEn: bookTitleEn || bookTitleFa,
        subtitleFa: bookSubtitleFa || 'مونوگراف عکاسی و کاوش‌های بصری',
        subtitleEn: bookSubtitleEn || 'Photographic Monograph & Visual Essay',
        statusFa: bookStatusFa,
        statusEn: bookStatusEn,
        coverImage: bookCoverImage || '',
        descriptionFa: bookDescFa || 'کتاب فاین‌آرت و مستندنگاری زیست‌بوم‌های بکر ایران.',
        descriptionEn: bookDescEn || 'Fine art monograph capturing Iran untouched wilderness.',
        pages: bookPages,
        publisherFa: bookPublisherFa,
        publisherEn: bookPublisherEn,
        releaseYear: bookReleaseYear,
      };

      void persistContent({ ...content, books: [...(content.books || []), newBook] });
      notify(isFa ? 'کتاب جدید ثبت گردید!' : 'Book created.');
    }

    handleCancelEditBook();
  };

  const handleDeleteBook = (id: string) => {
    if (confirm(isFa ? 'آیا این کتاب از لیست حذف شود؟' : 'Delete book?')) {
      void persistContent({
        ...content,
        books: (content.books || []).filter((b) => b.id !== id),
      });
      if (editingBookId === id) handleCancelEditBook();
    }
  };

  // =========================================================================
  // ۵. مدیریت رزومه و سوابق (Resume & Career History)
  // =========================================================================

  const handleStartEditResume = (entry: ResumeEntry) => {
    setEditingResId(entry.id);
    setResPeriod(entry.period);
    setResTitleFa(entry.titleFa);
    setResTitleEn(entry.titleEn);
    setResOrgFa(entry.organizationFa);
    setResOrgEn(entry.organizationEn);
    setResDescFa(entry.descriptionFa);
    setResDescEn(entry.descriptionEn);
    setResType(entry.type);
  };

  const handleCancelEditResume = () => {
    setEditingResId(null);
    setResTitleFa('');
    setResTitleEn('');
    setResOrgFa('');
    setResOrgEn('');
    setResDescFa('');
    setResDescEn('');
  };

  const handleSaveResume = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resTitleFa.trim()) return;

    if (editingResId) {
      const updatedList = content.resume.map((r) => {
        if (r.id === editingResId) {
          return {
            ...r,
            period: resPeriod,
            titleFa: resTitleFa,
            titleEn: resTitleEn || resTitleFa,
            organizationFa: resOrgFa,
            organizationEn: resOrgEn || resOrgFa,
            descriptionFa: resDescFa,
            descriptionEn: resDescEn,
            type: resType,
          };
        }
        return r;
      });

      void persistContent({ ...content, resume: updatedList });
      notify(isFa ? 'مورد رزومه ویرایش شد!' : 'Resume updated.');
    } else {
      const newRes: ResumeEntry = {
        id: `res-${Date.now()}`,
        period: resPeriod,
        titleFa: resTitleFa,
        titleEn: resTitleEn || resTitleFa,
        organizationFa: resOrgFa || 'فعالیت مستقل',
        organizationEn: resOrgEn || 'Independent',
        descriptionFa: resDescFa,
        descriptionEn: resDescEn,
        type: resType,
      };

      void persistContent({ ...content, resume: [newRes, ...content.resume] });
      notify(isFa ? 'سابقه جدید با موفقیت اضافه شد!' : 'Resume entry added.');
    }

    handleCancelEditResume();
  };

  const handleDeleteResume = (id: string) => {
    if (confirm(isFa ? 'آیا این مورد از رزومه حذف شود؟' : 'Delete item?')) {
      void persistContent({
        ...content,
        resume: content.resume.filter((r) => r.id !== id),
      });
      if (editingResId === id) handleCancelEditResume();
    }
  };

  // =========================================================================
  // ۶-الف. مدیریت دسته‌بندی‌های نمونه‌کارهای تخصصی (Commercial Categories)
  // =========================================================================

  const handleStartEditCategory = (cat: CategoryItem) => {
    setEditingCatId(cat.id);
    setCatId(cat.id);
    setCatTitleFa(cat.titleFa || cat.nameFa || '');
    setCatTitleEn(cat.titleEn || cat.nameEn || '');
    setCatDescFa(cat.descriptionFa || '');
    setCatDescEn(cat.descriptionEn || '');
    setCatIcon(cat.iconName || 'Camera');
  };

  const handleCancelEditCategory = () => {
    setEditingCatId(null);
    setCatId('');
    setCatTitleFa('');
    setCatTitleEn('');
    setCatDescFa('');
    setCatDescEn('');
    setCatIcon('Camera');
  };

  const handleSaveCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!catTitleFa.trim()) return;
    const finalId = catId.trim() || `comm-${Date.now()}`;
    const currentList = content.commercialCategories || [];

    if (editingCatId && editingCatId !== 'new') {
      const updated = currentList.map((c) => {
        if (c.id === editingCatId) {
          return {
            ...c,
            id: finalId,
            titleFa: catTitleFa,
            titleEn: catTitleEn || catTitleFa,
            nameFa: catTitleFa,
            nameEn: catTitleEn || catTitleFa,
            descriptionFa: catDescFa,
            descriptionEn: catDescEn,
            iconName: catIcon,
          };
        }
        return c;
      });
      void persistContent({ ...content, commercialCategories: updated });
      notify(isFa ? 'دسته‌بندی با موفقیت ویرایش شد!' : 'Category updated.');
    } else {
      const newCat: CategoryItem = {
        id: finalId,
        titleFa: catTitleFa,
        titleEn: catTitleEn || catTitleFa,
        nameFa: catTitleFa,
        nameEn: catTitleEn || catTitleFa,
        descriptionFa: catDescFa,
        descriptionEn: catDescEn,
        iconName: catIcon,
        order: currentList.length + 1,
      };
      void persistContent({ ...content, commercialCategories: [...currentList, newCat] });
      notify(isFa ? 'دسته‌بندی جدید با موفقیت اضافه شد!' : 'Category added.');
    }
    handleCancelEditCategory();
  };

  const handleDeleteCategory = (id: string) => {
    const used = content.photos.filter((photo) => photo.commercialCategory === id).length;
    if (used > 0) {
      notifyError(
        isFa
          ? `${used} عکس در این دسته‌بندی قرار دارد. اول دسته‌بندی آن‌ها را عوض کن، بعد این دسته را حذف کن.`
          : `${used} photo(s) still use this category. Reassign them first.`,
      );
      return;
    }
    if (confirm(isFa ? 'آیا از حذف این دسته‌بندی اطمینان دارید؟' : 'Delete category?')) {
      const currentList = content.commercialCategories || [];
      void persistContent({
        ...content,
        commercialCategories: currentList.filter((c) => c.id !== id),
      });
      if (editingCatId === id) handleCancelEditCategory();
    }
  };

  const handleMoveCategory = (index: number, direction: 'up' | 'down') => {
    const list = [...(content.commercialCategories || [])];
    const target = direction === 'up' ? index - 1 : index + 1;
    if (target < 0 || target >= list.length) return;
    const temp = list[index];
    list[index] = list[target];
    list[target] = temp;
    void persistContent({ ...content, commercialCategories: list });
  };

  // =========================================================================
  // ۶-ب. مدیریت بانک تکنیک‌های عکاسی و تصویربرداری (Defined Techniques)
  // =========================================================================

  const handleStartEditTechnique = (t: DefinedTechnique) => {
    setEditingTechId(t.id);
    setTechId(t.id);
    setTechNameFa(t.nameFa);
    setTechNameEn(t.nameEn);
    setTechDescFa(t.descriptionFa || '');
    setTechDescEn(t.descriptionEn || '');
  };

  const handleCancelEditTechnique = () => {
    setEditingTechId(null);
    setTechId('');
    setTechNameFa('');
    setTechNameEn('');
    setTechDescFa('');
    setTechDescEn('');
  };

  const handleSaveTechnique = (e: React.FormEvent) => {
    e.preventDefault();
    if (!techNameFa.trim()) return;
    const finalId = techId.trim() || `tech-${Date.now()}`;
    const currentList = content.definedTechniques || [];

    if (editingTechId) {
      const updated = currentList.map((t) => {
        if (t.id === editingTechId) {
          return {
            ...t,
            id: finalId,
            nameFa: techNameFa,
            nameEn: techNameEn || techNameFa,
            descriptionFa: techDescFa,
            descriptionEn: techDescEn,
          };
        }
        return t;
      });
      void persistContent({ ...content, definedTechniques: updated });
      notify(isFa ? 'تکنیک با موفقیت ویرایش شد!' : 'Technique updated.');
    } else {
      const newTech: DefinedTechnique = {
        id: finalId,
        nameFa: techNameFa,
        nameEn: techNameEn || techNameFa,
        descriptionFa: techDescFa,
        descriptionEn: techDescEn,
      };
      void persistContent({ ...content, definedTechniques: [...currentList, newTech] });
      notify(isFa ? 'تکنیک جدید با موفقیت اضافه شد!' : 'Technique added.');
    }
    handleCancelEditTechnique();
  };

  const handleDeleteTechnique = (id: string) => {
    if (confirm(isFa ? 'آیا این تکنیک حذف شود؟' : 'Delete technique?')) {
      const currentList = content.definedTechniques || [];
      void persistContent({
        ...content,
        definedTechniques: currentList.filter((t) => t.id !== id),
      });
      if (editingTechId === id) handleCancelEditTechnique();
    }
  };

  const handleMoveTechnique = (index: number, direction: 'up' | 'down') => {
    const list = [...(content.definedTechniques || [])];
    const target = direction === 'up' ? index - 1 : index + 1;
    if (target < 0 || target >= list.length) return;
    const temp = list[index];
    list[index] = list[target];
    list[target] = temp;
    void persistContent({ ...content, definedTechniques: list });
  };

  // =========================================================================
  // ۶-ج. مدیریت مقالات سئو و بلاگ (SEO Articles & Editorial)
  // =========================================================================

  const handleStartEditArticle = (art: ArticleItem) => {
    setEditingArticleId(art.id);
    setArtTitleFa(art.titleFa);
    setArtTitleEn(art.titleEn);
    setArtSlug(art.slug);
    setArtExcerptFa(art.summaryFa || art.excerptFa || '');
    setArtExcerptEn(art.summaryEn || art.excerptEn || '');
    setArtContentFa(art.contentFa);
    setArtContentEn(art.contentEn || '');
    setArtCategoryFa(art.categoryFa || art.category || 'آموزش عکاسی');
    setArtCategoryEn(art.categoryEn || 'Tutorial');
    setArtCoverUrl(art.coverImage || art.coverUrl || '');
    setArtReadTime(art.readTimeMinutes || art.readingTimeMinutes || 6);
    setArtTags((art.tags || []).join(', '));
    setArtSeoKeywords((art.seoKeywords || []).join(', '));
    setArtIsPublished(art.isPublished !== false);
    setArtFeatured(art.featured || false);
  };

  const handleCancelEditArticle = () => {
    setEditingArticleId(null);
    setArtTitleFa('');
    setArtTitleEn('');
    setArtSlug('');
    setArtExcerptFa('');
    setArtExcerptEn('');
    setArtContentFa('');
    setArtContentEn('');
    setArtCoverUrl('');
    setArtTags('');
    setArtSeoKeywords('');
    setArtIsPublished(true);
    setArtFeatured(false);
  };

  const handleSaveArticle = (e: React.FormEvent) => {
    e.preventDefault();
    if (!artTitleFa.trim()) return;

    const tagsArray = artTags.split(/[,،]/).map((t) => t.trim()).filter(Boolean);
    const keywordsArray = artSeoKeywords.split(/[,،]/).map((k) => k.trim()).filter(Boolean);
    const generatedSlug =
      artSlug.trim() ||
      artTitleEn
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '') ||
      `article-${Date.now()}`;
    const currentArticles = content.articles || [];

    if (editingArticleId) {
      const updated = currentArticles.map((a) => {
        if (a.id === editingArticleId) {
          return {
            ...a,
            titleFa: artTitleFa,
            titleEn: artTitleEn || artTitleFa,
            slug: generatedSlug,
            summaryFa: artExcerptFa,
            summaryEn: artExcerptEn || artExcerptFa,
            excerptFa: artExcerptFa,
            excerptEn: artExcerptEn || artExcerptFa,
            contentFa: artContentFa,
            contentEn: artContentEn || artContentFa,
            category: artCategoryFa,
            categoryFa: artCategoryFa,
            categoryEn: artCategoryEn,
            coverImage: artCoverUrl || a.coverImage,
            coverUrl: artCoverUrl || a.coverUrl,
            readTimeMinutes: Number(artReadTime) || 5,
            readingTimeMinutes: Number(artReadTime) || 5,
            tags: tagsArray.length > 0 ? tagsArray : a.tags,
            seoKeywords: keywordsArray,
            isPublished: artIsPublished,
            featured: artFeatured,
          };
        }
        return a;
      });
      void persistContent({ ...content, articles: updated });
      notify(isFa ? 'مقاله با موفقیت ویرایش شد!' : 'Article updated.');
    } else {
      const newArticle: ArticleItem = {
        id: `art-${Date.now()}`,
        slug: generatedSlug,
        titleFa: artTitleFa,
        titleEn: artTitleEn || artTitleFa,
        summaryFa: artExcerptFa,
        summaryEn: artExcerptEn || artExcerptFa,
        excerptFa: artExcerptFa,
        excerptEn: artExcerptEn || artExcerptFa,
        contentFa: artContentFa,
        contentEn: artContentEn || artContentFa,
        category: artCategoryFa,
        categoryFa: artCategoryFa,
        categoryEn: artCategoryEn,
        coverImage: artCoverUrl || '',
        coverUrl: artCoverUrl || '',
        publishedAt: new Date().toISOString().split('T')[0],
        readTimeMinutes: Number(artReadTime) || 6,
        readingTimeMinutes: Number(artReadTime) || 6,
        tags: tagsArray.length > 0 ? tagsArray : ['عکاسی', 'آموزش'],
        author: 'سینا ضرغامی',
        isPublished: artIsPublished,
        seoKeywords: keywordsArray,
        featured: artFeatured,
      };
      void persistContent({ ...content, articles: [newArticle, ...currentArticles] });
      notify(isFa ? 'مقاله جدید با موفقیت منتشر شد!' : 'Article published.');
    }
    handleCancelEditArticle();
  };

  const handleDeleteArticle = (id: string) => {
    if (confirm(isFa ? 'آیا از حذف این مقاله اطمینان دارید؟' : 'Delete article?')) {
      const currentList = content.articles || [];
      void persistContent({
        ...content,
        articles: currentList.filter((a) => a.id !== id),
      });
      if (editingArticleId === id) handleCancelEditArticle();
    }
  };

  const handleMoveArticle = (index: number, direction: 'up' | 'down') => {
    const list = [...(content.articles || [])];
    const target = direction === 'up' ? index - 1 : index + 1;
    if (target < 0 || target >= list.length) return;
    const temp = list[index];
    list[index] = list[target];
    list[target] = temp;
    void persistContent({ ...content, articles: list });
  };

  // =========================================================================
  // ۶-د. ذخیره تنظیمات صفحه درباره من، ویترین صفحه اصلی و منوهای داینامیک
  // =========================================================================

  const handleSaveAboutAndLayout = (e: React.FormEvent) => {
    e.preventDefault();
    const eduList = aboutEduFaText.split('\n').map((l) => l.trim()).filter(Boolean);
    const specList = aboutSpecFaText.split(/[,،]/).map((s) => s.trim()).filter(Boolean);

    const updatedAbout: AboutPageContent = {
      ...aboutPageForm,
      educationFa: eduList,
      specialtiesFa: specList,
    };

    void persistContent({
      ...content,
      aboutPage: updatedAbout,
      homeShowcaseConfig: homeShowcaseForm,
      navLabels: navLabelsForm,
    });
    notify(isFa ? 'تنظیمات صفحه درباره من، ویترین صفحه اصلی و منوها با موفقیت ذخیره شد!' : 'About & Layout settings saved!');
  };

  // =========================================================================
  // ۷. ذخیره متن‌ها، مشخصات و ۴ آمار کلیدی هیرو
  // =========================================================================

  const handleSaveTextsAndProfile = (e: React.FormEvent) => {
    e.preventDefault();
    void persistContent({ ...content, profile: profileForm });
    notify(isFa ? 'متن‌ها، راه‌های ارتباطی و آمارهای کلیدی ذخیره شدند!' : 'Saved successfully!');
  };

  // ویرایش هر یک از شاخص‌های آماری
  const handleUpdateStat = (index: number, field: keyof StatItem, value: string) => {
    const updatedStats = [...profileForm.stats];
    updatedStats[index] = { ...updatedStats[index], [field]: value };
    setProfileForm({ ...profileForm, stats: updatedStats });
  };

  // =========================================================================
  // ۷. انتشار سراسری و پشتیبان‌گیری
  // =========================================================================

  /**
   * تنها مسیر ذخیره و انتشار: تغییر در مرورگر ذخیره می‌شود و سپس تکه‌تکه روی
   * مخزن گیت‌هاب منتشر می‌شود. اگر چند تغییر پشت سر هم بیاید، فقط آخرین نسخه
   * منتشر می‌شود تا صف درخواست‌ها روی هم انبار نشود.
   */
  const persistContent = async (next: SiteContent) => {
    onUpdateContent(next);
    saveDraft(next);
    rememberPublish(next, false);
    publishQueueRef.current = next;
    if (publishingRef.current) return;
    publishingRef.current = true;
    setIsPublishing(true);
    setPublishStatus(null);
    try {
      while (publishQueueRef.current) {
        const payload = publishQueueRef.current;
        publishQueueRef.current = null;
        const result = await publishSiteContent(payload);
        if (!result.success) {
          throw new Error(result.error || 'ثبت محتوا ناموفق بود.');
        }
        if (result.content) {
          onUpdateContent(result.content as SiteContent);
          saveSiteContent(result.content as SiteContent);
          clearDraft();
          clearPublishSnapshot();
        }
        rememberPublish((result.content as SiteContent) || payload, true);
        const translation = result.translation;
        const translationNote = translation?.translated
          ? `\n${translation.translated} فیلد انگلیسی هم خودکار ترجمه شد.`
          : translation?.failed
          ? `\n${translation.failed} فیلد انگلیسی ترجمه نشد.`
          : translation?.pending
          ? `\n${translation.pending} فیلد در صف ترجمه خودکار قرار دارد.`
          : '';
        setPublishStatus({
          success: true,
          msg: isFa
            ? `ذخیره و منتشر شد${result.version ? ` (نسخه ${result.version.slice(0, 19)})` : ''}. ${
                result.githubSync === 'pending'
                  ? 'نسخه‌ی زنده فوری فعال شد؛ همگام‌سازی گیت‌هاب در پس‌زمینه انجام می‌شود.'
                  : 'گیت‌هاب هم به‌روز شد.'
              }${translationNote}`
            : 'Saved and published.',
        });
        notify(isFa ? 'ذخیره و منتشر شد.' : 'Saved and published.', 'success');
      }
      setInstantPublishSuccess(true);
      setTimeout(() => setInstantPublishSuccess(false), 8000);
    } catch (err: any) {
      const message = err?.message || 'خطای نامشخص';
      setPublishStatus({
        success: false,
        msg: isFa ? `ذخیره شد ولی انتشار انجام نشد: ${message}` : `Publish failed: ${message}`,
      });
      notifyError(
        isFa
          ? `تغییر در مرورگر ذخیره شد ولی انتشار انجام نشد: ${message}`
          : `Saved locally but publishing failed: ${message}`,
      );
    } finally {
      publishingRef.current = false;
      setIsPublishing(false);
      const queued = publishQueueRef.current;
      if (queued) {
        publishQueueRef.current = null;
        void persistContent(queued);
      }
    }
  };

  /**
   * سنجش شبکه: معلوم می‌کند این اتصال تا چه حجمی را بدون قطع شدن عبور می‌دهد
   */
  const handleProbeConnection = async () => {
    try {
      setIsProbing(true);
      setProbeSteps(null);
      setProbeChannels(null);
      setServerChecks(null);
      fetch('/api/health?deep=1', { credentials: 'same-origin' })
        .then((response) => (response.ok ? response.json() : null))
        .then((data) => {
          if (data?.checks) setServerChecks(data.checks as ServerChecks);
        })
        .catch(() => setServerChecks(null));
      const result = await probeConnection();
      setProbeSteps(result.steps);
      setProbeChannels(result.channels);
      setProbeColo(result.colo);
      setActiveChunkSize(getChunkSize());
      setActiveMode(getTransportMode());
      const largest = [...result.steps].reverse().find((step) => step.ok);
      if (largest) {
        notify(
          isFa
            ? `کانال سالم: ${TRANSPORT_MODE_LABELS[getTransportMode()]} — بزرگ‌ترین اندازه سالم: ${Math.round(
                largest.bytes / 1024,
              )} کیلوبایت`
            : `Largest healthy payload: ${Math.round(largest.bytes / 1024)} KB`,
          'success',
        );
      } else {
        notifyError(
          isFa
            ? 'هیچ اندازه‌ای عبور نکرد؛ اتصال شبکه را بررسی کنید.'
            : 'No payload size passed. Check your connection.',
        );
      }
    } catch {
      notifyError(isFa ? 'تست اتصال انجام نشد.' : 'Connection test failed.');
    } finally {
      setIsProbing(false);
    }
  };

  /**
   * تست سلامت اتصال ربات تلگرام سینا ضرغامی
   */
  const handleTestTelegram = async () => {
    setTelegramTestStatus(isFa ? 'در حال ارسال پیام تست به تلگرام شما...' : 'Sending test message...');
    const ok = await sendTelegramNotification(
      `🔔 <b>تست موفق اتصال تلگرام sinazarghami.ir</b>\nسینا جان، ربات هوشمند شما به وب‌سایت متصل است و کلیه سفارشات چاپ، درخواست‌های سفر و پیام‌های امنیتی را به این چت ارسال می‌کند.`
    );
    if (ok) {
      setTelegramTestStatus(isFa ? 'پیام تست به تلگرام @sina_zarghami فرستاده شد!' : 'Message sent!');
    } else {
      setTelegramTestStatus(isFa ? 'خطا در ارسال پیام تلگرام. لطفاً اتصال اینترنت را بررسی کنید.' : 'Failed to send.');
    }
    setTimeout(() => setTelegramTestStatus(null), 7000);
  };

  /**
   * بارگذاری فایل پشتیبان JSON
   */
  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const parsed = JSON.parse(ev.target?.result as string);
        if (parsed && parsed.profile && parsed.photos) {
          void persistContent(parsed);
          setProfileForm(parsed.profile);
          notify(isFa ? 'فایل پشتیبان با موفقیت بازیابی شد!' : 'Backup restored!');
        } else {
          notify(isFa ? 'ساختار فایل پشتیبان معتبر نیست.' : 'Invalid file.');
        }
      } catch {
        notify(isFa ? 'خطا در خواندن فایل JSON.' : 'Error parsing file.');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="fixed inset-0 z-50 bg-stone-950/85 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 md:p-6 overflow-y-auto">
      <div className="relative w-full max-w-5xl bg-white rounded-2xl shadow-2xl border border-stone-200 overflow-hidden my-auto max-h-[96vh] flex flex-col">
        {/* نوار بالایی سربرگ */}
        <div className="px-5 py-3.5 border-b border-stone-200 flex items-center justify-between bg-stone-900 text-white shrink-0">
          <div className="flex items-center gap-2.5">
            <Lock className="w-4 h-4 text-amber-400" />
            <div>
              <h3 className="text-sm sm:text-base font-bold">
                {isFa ? 'استودیو اختصاصی سینا ضرغامی' : 'Sina Zarghami Creator Studio'}
              </h3>
              <p className="text-[11px] text-stone-400">
                {isFa
                  ? 'مدیریت و ویرایش کامل: عکس‌ها، پروژه‌ها، سفرها، کتاب‌ها، ترجمه با Gemini و ذخیره ابری'
                  : 'Full Content Management, AI Translator & Cloud Storage'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {isAuthenticated && (
              <>
                {isPublishing && (
                  <span className="px-3 py-1.5 text-xs font-bold bg-emerald-600/20 text-emerald-300 rounded-lg flex items-center gap-1.5">
                    <CloudUpload className="w-3.5 h-3.5 animate-pulse" />
                    <span>{isFa ? 'در حال انتشار...' : 'Publishing...'}</span>
                  </span>
                )}
                <button
                  onClick={handleLogout}
                  className="px-2.5 py-1.5 text-xs text-stone-400 hover:text-white bg-stone-800 rounded-md cursor-pointer transition-colors"
                >
                  {isFa ? 'خروج' : 'Logout'}
                </button>
              </>
            )}
            <button
              onClick={onClose}
              className="p-1.5 text-stone-400 hover:text-white rounded-md cursor-pointer transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* ================================================================ */}
        {/* وضعیت قبل از احراز هویت (قفل امنیتی ورود) */}
        {/* ================================================================ */}
        {!isAuthenticated ? (
          <div className="p-8 sm:p-12 text-center space-y-6 max-w-md mx-auto my-auto">
            <div className="w-16 h-16 bg-amber-50 text-amber-800 rounded-2xl flex items-center justify-center mx-auto border border-amber-200 shadow-sm">
              <KeyRound className="w-8 h-8" />
            </div>

            <div className="space-y-2">
              <h4 className="text-xl font-bold text-stone-900">
                {isFa ? 'ورود به پنل استودیو سینا ضرغامی' : 'Studio Access'}
              </h4>
              <p className="text-xs text-stone-500 leading-relaxed">
                {isFa
                  ? 'جهت مدیریت آثار، ترجمه هوشمند، تغییر پست‌ها و تنظیمات، رمز عبور اختصاصی خود را وارد نمایید:'
                  : 'Enter your studio password to unlock:'}
              </p>
            </div>

            <form onSubmit={handleLogin} className="space-y-3">
              <input
                type="password"
                placeholder={isFa ? 'رمز عبور' : 'Password'}
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                className={`w-full px-4 py-2.5 text-center text-sm font-mono tracking-wider border rounded-lg focus:outline-none focus:ring-2 ${
                  pinError
                    ? 'border-red-500 focus:ring-red-300'
                    : 'border-stone-300 focus:ring-amber-600'
                }`}
              />

              {pinError && (
                <p className="text-xs text-red-600 font-medium">
                  {isFa ? (pinErrorMessage || 'رمز عبور واردشده صحیح نیست.') : (pinErrorMessage || 'Incorrect password.')}
                </p>
              )}

              <button
                type="submit"
                className="w-full py-2.5 bg-stone-900 hover:bg-stone-800 text-white text-sm font-bold rounded-lg transition-colors cursor-pointer shadow-sm"
              >
                {isFa ? 'ورود به پنل' : 'Unlock Studio'}
              </button>
            </form>

            <p className="pt-2 text-[11px] text-stone-500">
              {isFa ? 'رمز عبور به دلایل امنیتی قابل بازیابی نیست؛ در صورت فراموشی، رمز جدید را از تنظیمات امن Cloudflare تعیین کنید.' : 'For security, passwords cannot be recovered. If forgotten, set a new one through the secured Cloudflare configuration.'}
            </p>
          </div>
        ) : (
          /* ================================================================ */
          /* بعد از احراز هویت: پنل با تب‌های مختلف */
          /* ================================================================ */
          <div className="flex-1 overflow-y-auto flex flex-col">
            {/* نوار ناوبری تب‌ها */}
            <div className="flex items-center gap-1 px-4 sm:px-6 pt-3 border-b border-stone-200 bg-stone-50 text-xs font-medium text-stone-600 overflow-x-auto shrink-0">
              <button
                onClick={() => setActiveTab('upload_studio')}
                className={`pb-3 px-3 border-b-2 transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                  activeTab === 'upload_studio'
                    ? 'border-amber-700 text-stone-950 font-bold'
                    : 'border-transparent hover:text-stone-950'
                }`}
              >
                <Images className="w-3.5 h-3.5" />
                <span>{isFa ? 'گالری و آثار' : 'Photos & Cloud'}</span>
                <span className="text-[10px] bg-stone-200 text-stone-700 px-1.5 py-0.2 rounded-full font-mono">
                  {content.photos.length}
                </span>
              </button>

              <button
                onClick={() => setActiveTab('categories_techniques')}
                className={`pb-3 px-3 border-b-2 transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                  activeTab === 'categories_techniques'
                    ? 'border-amber-700 text-stone-950 font-bold'
                    : 'border-transparent hover:text-stone-950'
                }`}
              >
                <Layers className="w-3.5 h-3.5 text-amber-700" />
                <span>{isFa ? 'دسته‌بندی‌ها و تکنیک‌ها' : 'Categories & Techniques'}</span>
                <span className="text-[10px] bg-amber-100 text-amber-800 px-1.5 py-0.2 rounded-full font-mono">
                  {(content.commercialCategories || []).length + (content.definedTechniques || []).length}
                </span>
              </button>

              <button
                onClick={() => setActiveTab('articles')}
                className={`pb-3 px-3 border-b-2 transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                  activeTab === 'articles'
                    ? 'border-amber-700 text-stone-950 font-bold'
                    : 'border-transparent hover:text-stone-950'
                }`}
              >
                <FileText className="w-3.5 h-3.5 text-blue-700" />
                <span>{isFa ? 'مقالات سئو و وبلاگ' : 'SEO Articles'}</span>
                <span className="text-[10px] bg-blue-100 text-blue-800 px-1.5 py-0.2 rounded-full font-mono">
                  {(content.articles || []).length}
                </span>
              </button>

              <button
                onClick={() => setActiveTab('about_and_home')}
                className={`pb-3 px-3 border-b-2 transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                  activeTab === 'about_and_home'
                    ? 'border-amber-700 text-stone-950 font-bold'
                    : 'border-transparent hover:text-stone-950'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-700" />
                <span>{isFa ? 'درباره من، چیدمان و منو' : 'About & Layout'}</span>
              </button>

              <button
                onClick={() => setActiveTab('software')}
                className={`pb-3 px-3 border-b-2 transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                  activeTab === 'software'
                    ? 'border-amber-700 text-stone-950 font-bold'
                    : 'border-transparent hover:text-stone-950'
                }`}
              >
                <Code2 className="w-3.5 h-3.5" />
                <span>{isFa ? 'پلتفرم‌ها و ابزارها' : 'Software Projects'}</span>
                <span className="text-[10px] bg-stone-200 text-stone-700 px-1.5 py-0.2 rounded-full font-mono">
                  {content.software.length}
                </span>
              </button>

              <button
                onClick={() => setActiveTab('expeditions')}
                className={`pb-3 px-3 border-b-2 transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                  activeTab === 'expeditions'
                    ? 'border-amber-700 text-stone-950 font-bold'
                    : 'border-transparent hover:text-stone-950'
                }`}
              >
                <Compass className="w-3.5 h-3.5" />
                <span>{isFa ? 'سفرها و تورها' : 'Expeditions'}</span>
                <span className="text-[10px] bg-stone-200 text-stone-700 px-1.5 py-0.2 rounded-full font-mono">
                  {content.expeditions.length}
                </span>
              </button>

              <button
                onClick={() => setActiveTab('books')}
                className={`pb-3 px-3 border-b-2 transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                  activeTab === 'books'
                    ? 'border-amber-700 text-stone-950 font-bold'
                    : 'border-transparent hover:text-stone-950'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>{isFa ? 'کتاب‌ها و مونوگراف‌ها' : 'Books'}</span>
                <span className="text-[10px] bg-stone-200 text-stone-700 px-1.5 py-0.2 rounded-full font-mono">
                  {(content.books || []).length}
                </span>
              </button>

              <button
                onClick={() => setActiveTab('resume')}
                className={`pb-3 px-3 border-b-2 transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                  activeTab === 'resume'
                    ? 'border-amber-700 text-stone-950 font-bold'
                    : 'border-transparent hover:text-stone-950'
                }`}
              >
                <Briefcase className="w-3.5 h-3.5" />
                <span>{isFa ? 'رزومه و سوابق' : 'Resume'}</span>
              </button>

              <button
                onClick={() => setActiveTab('texts')}
                className={`pb-3 px-3 border-b-2 transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                  activeTab === 'texts'
                    ? 'border-amber-700 text-stone-950 font-bold'
                    : 'border-transparent hover:text-stone-950'
                }`}
              >
                <Type className="w-3.5 h-3.5" />
                <span>{isFa ? 'متن‌ها، آمارها و تماس' : 'Brand & Texts'}</span>
              </button>

              <button
                onClick={() => setActiveTab('vehicle_log')}
                className={`pb-3 px-3 border-b-2 transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                  activeTab === 'vehicle_log' ? 'border-amber-700 text-stone-950 font-bold' : 'border-transparent hover:text-stone-950'
                }`}
              >
                <Wrench className="w-3.5 h-3.5 text-amber-700" />
                <span>{isFa ? 'دفترچه تعمیرات خودرو' : 'Vehicle Repair Log'}</span>
                <span className="text-[10px] bg-amber-100 text-amber-800 px-1.5 py-0.2 rounded-full font-mono">{vehicleEntries.length}</span>
              </button>

              <button
                onClick={() => setActiveTab('publish')}
                className={`pb-3 px-3 border-b-2 transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                  activeTab === 'publish'
                    ? 'border-amber-700 text-stone-950 font-bold'
                    : 'border-transparent hover:text-stone-950'
                }`}
              >
                <CloudUpload className="w-3.5 h-3.5 text-emerald-700" />
                <span>{isFa ? 'انتشار و پشتیبان' : 'Publish & Sync'}</span>
              </button>

              <button
                onClick={() => setActiveTab('security')}
                className={`pb-3 px-3 border-b-2 transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                  activeTab === 'security'
                    ? 'border-amber-700 text-stone-950 font-bold'
                    : 'border-transparent hover:text-stone-950'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>{isFa ? 'امنیت و تلگرام' : 'Security'}</span>
              </button>
            </div>

            {/* ============================================================== */}
            {/* تب ۱: آپلود، فشرده‌سازی کنار هم، ترجمه با هوش مصنوعی و گالری */}
            {/* ============================================================== */}
            {activeTab === 'upload_studio' && (
              <div className="p-4 sm:p-6 space-y-8">
                {/* بخش دو ستونه: آپلود دسته‌ای در چپ، تنظیمات فشرده‌سازی همزمان در راست */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  {/* ستون اول: بارگذاری فایل‌ها */}
                  <div className="lg:col-span-7 bg-stone-50 p-5 rounded-2xl border border-stone-200 space-y-4">
                    <div className="flex items-center justify-between">
                      <h4 className="text-sm font-bold text-stone-900 flex items-center gap-2">
                        <Images className="w-4 h-4 text-amber-700" />
                        <span>{isFa ? 'انتخاب عکس یا مجموعه عکس (آلبوم چندعکسی)' : 'Upload Photo(s)'}</span>
                      </h4>
                      <span className="text-xs text-emerald-800">
                        {isFa ? 'ذخیره امن در فضای ابری آروان' : 'Saved to Arvan Cloud Storage'}
                      </span>
                    </div>

                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      accept="image/*"
                      onChange={handleFilesChosen}
                      className="hidden"
                    />

                    <div
                      onClick={() => fileInputRef.current?.click()}
                      className="p-6 bg-white rounded-xl border-2 border-dashed border-stone-300 hover:border-amber-700 transition-colors text-center cursor-pointer space-y-2 group"
                    >
                      <Upload className="w-8 h-8 text-stone-400 group-hover:text-amber-700 mx-auto transition-colors" />
                      <div className="text-xs font-bold text-stone-800">
                        {isFa ? 'کلیک کنید یا فایل‌ها را بکشید (تک عکس یا انتخاب همزمان چند عکس)' : 'Click or drop photos here'}
                      </div>
                      <p className="text-[11px] text-stone-400">
                        {isFa
                          ? 'تبدیل خودکار به WebP و آپلود مستقیم در آروان (با جایگزین گیت‌هاب)'
                          : 'Auto WebP & direct Arvan upload (GitHub fallback)'}
                      </p>
                    </div>

                    {/* جایگزین دستی: اگر آروان و گیت‌هاب هر دو در دسترس نبودند */}
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-bold text-stone-700">
                        {isFa ? 'لینک تصویر (جایگزین دستی)' : 'Image URL (manual fallback)'}
                      </label>
                      <input
                        type="url"
                        dir="ltr"
                        value={photoImageUrl}
                        onChange={(event) => {
                          setPhotoImageUrl(event.target.value);
                          setUploadedMainUrl('');
                        }}
                        placeholder="https://raw.githubusercontent.com/..."
                        className="w-full px-3 py-2 bg-white border border-stone-300 rounded-lg text-xs font-mono focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                      />
                      <p className="text-[10px] text-stone-500">
                        {isFa
                          ? 'اگر آپلود خودکار نشد، لینک مستقیم تصویر (raw گیت‌هاب یا هر لینک عمومی) را اینجا بگذار.'
                          : 'Paste a direct public image URL if automatic upload fails.'}
                      </p>
                    </div>

                    {/* پیش‌نمایش بندانگشتی عکس‌های انتخاب‌شده */}
                    {compressedResults.length > 0 && (
                      <div className="space-y-2 pt-2">
                        <div className="flex items-center justify-between text-xs font-bold text-stone-700">
                          <span>{isFa ? `پیش‌نمایش خروجی فشرده‌شده (${compressedResults.length} تصویر):` : 'Compressed Previews:'}</span>
                          <button
                            type="button"
                            onClick={() => {
                              setRawFiles([]);
                              setCompressedResults([]);
                              setOverallStats(null);
                            }}
                            className="text-[11px] text-red-600 hover:underline cursor-pointer"
                          >
                            {isFa ? 'پاکسازی' : 'Clear'}
                          </button>
                        </div>
                        <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 max-h-36 overflow-y-auto p-1 bg-white rounded-lg border border-stone-200">
                          {compressedResults.map((item, idx) => (
                            <div key={idx} className="relative aspect-square rounded-md overflow-hidden bg-stone-100 group border border-stone-200">
                              <img src={item.dataUrl} alt="" className="w-full h-full object-cover" />
                              <div className="absolute inset-0 bg-stone-950/60 opacity-0 group-hover:opacity-100 flex items-center justify-center text-[10px] text-white font-mono transition-opacity">
                                -{item.reductionPercent}%
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* ستون دوم: تنظیمات زنده فشرده‌سازی در همان لحظه */}
                  <div className="lg:col-span-5 bg-stone-50 p-5 rounded-2xl border border-stone-200 space-y-4">
                    <h4 className="text-sm font-bold text-stone-900 flex items-center gap-2">
                      <Sliders className="w-4 h-4 text-amber-700" />
                      <span>{isFa ? 'تنظیمات حجم و فرمت (WebP)' : 'WebP Compression'}</span>
                    </h4>

                    <div className="space-y-3 text-xs">
                      <div>
                        <div className="flex justify-between font-medium text-stone-700 mb-1">
                          <span>{isFa ? 'کیفیت تصویر خروجی:' : 'Quality:'}</span>
                          <span className="font-mono text-amber-800">{Math.round(compressQuality * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min="0.30"
                          max="0.95"
                          step="0.05"
                          value={compressQuality}
                          onChange={(e) => setCompressQuality(parseFloat(e.target.value))}
                          className="w-full accent-amber-700"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between font-medium text-stone-700 mb-1">
                          <span>{isFa ? 'حداکثر ابعاد (طول/عرض):' : 'Max Dimension:'}</span>
                          <span className="font-mono text-amber-800">{compressMaxDim}px</span>
                        </div>
                        <input
                          type="range"
                          min="800"
                          max="2800"
                          step="200"
                          value={compressMaxDim}
                          onChange={(e) => setCompressMaxDim(parseInt(e.target.value))}
                          className="w-full accent-amber-700"
                        />
                      </div>

                      {overallStats && (
                        <div className="p-3 bg-white rounded-xl border border-stone-200 space-y-1 text-[11px] text-stone-600">
                          <div className="flex justify-between">
                            <span>{isFa ? 'حجم اولیه کل:' : 'Original Total:'}</span>
                            <span className="font-mono">{overallStats.origKB.toLocaleString()} KB</span>
                          </div>
                          <div className="flex justify-between font-bold text-emerald-700">
                            <span>{isFa ? 'حجم بهینه خروجی:' : 'Compressed Total:'}</span>
                            <span className="font-mono">{overallStats.compKB.toLocaleString()} KB</span>
                          </div>
                          <div className="flex justify-between text-amber-800 font-bold">
                            <span>{isFa ? 'میزان کاهش حجم:' : 'Saved:'}</span>
                            <span>{overallStats.percent}% فشرده‌تر</span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* ویدیوهای همین پست: چند منبع برای هر ویدیو + آپلود مستقیم در آروان */}
                <div className="p-5 bg-stone-50 rounded-2xl border border-stone-200 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <h4 className="text-sm font-bold text-stone-900 flex items-center gap-2">
                      <Film className="w-4 h-4 text-amber-700" />
                      <span>{isFa ? 'ویدیوهای همین پست' : 'Videos in this post'}</span>
                    </h4>
                    <span className="text-[11px] text-stone-500">
                      {isFa
                        ? 'هر ویدیو می‌تواند چند منبع داشته باشد: یوتیوب، آپارات، آروان، MP4 یا HLS'
                        : 'Each video can have multiple sources: YouTube, Aparat, Arvan, MP4 or HLS'}
                    </span>
                  </div>

                  <input
                    ref={videoFileInputRef}
                    type="file"
                    accept="video/*"
                    onChange={handleVideoFileChosen}
                    className="hidden"
                  />

                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <button
                      type="button"
                      onClick={() => videoFileInputRef.current?.click()}
                      disabled={videoUploadProgress !== null}
                      className="px-3 py-2 bg-amber-700 hover:bg-amber-600 disabled:opacity-60 text-white text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      {videoUploadProgress !== null ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CloudUpload className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {isFa ? 'آپلود فایل ویدیو در آروان' : 'Upload video file to Arvan'}
                      </span>
                    </button>
                    <span className="text-[10px] text-stone-500">
                      {isFa
                        ? 'آپلود چندتکه‌ای است؛ اگر اینترنت قطع شد دوباره همان فایل را انتخاب کن تا از همان‌جا ادامه دهد.'
                        : 'Multipart upload; reselect the same file to resume after a drop.'}
                    </span>
                  </div>

                  {videoUploadProgress !== null && (
                    <div className="space-y-1">
                      <div className="h-1.5 bg-stone-200 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-amber-600 transition-all"
                          style={{ width: `${videoUploadProgress}%` }}
                        />
                      </div>
                      <p className="text-[10px] text-stone-500 font-mono">
                        {isFa ? 'آپلود ویدیو' : 'Uploading'}: {videoUploadProgress}%
                      </p>
                    </div>
                  )}

                  {videoSourceTarget && (
                    <div className="flex items-center justify-between gap-2 p-2 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-900">
                      <span>
                        {isFa
                          ? 'منبع جدید برای ویدیوی انتخاب‌شده اضافه می‌شود.'
                          : 'The next link is added to the selected video.'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setVideoSourceTarget(null)}
                        className="text-amber-800 hover:underline cursor-pointer"
                      >
                        {isFa ? 'انصراف' : 'Cancel'}
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <input
                      type="url"
                      dir="ltr"
                      value={videoUrlInput}
                      onChange={(e) => setVideoUrlInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddVideo();
                        }
                      }}
                      placeholder="https://www.youtube.com/watch?v=..."
                      className="sm:col-span-7 px-3 py-2 bg-white border border-stone-300 rounded-lg text-xs font-mono focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                    />
                    <input
                      type="text"
                      value={videoTitleInput}
                      onChange={(e) => setVideoTitleInput(e.target.value)}
                      placeholder={isFa ? 'عنوان ویدیو (اختیاری)' : 'Video title (optional)'}
                      className="sm:col-span-3 px-3 py-2 bg-white border border-stone-300 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                    />
                    <button
                      type="button"
                      onClick={handleAddVideo}
                      className="sm:col-span-2 px-3 py-2 bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>
                        {videoSourceTarget
                          ? (isFa ? 'افزودن منبع' : 'Add source')
                          : (isFa ? 'افزودن ویدیو' : 'Add video')}
                      </span>
                    </button>
                  </div>

                  {photoVideos.length > 0 && (
                    <ul className="space-y-2">
                      {photoVideos.map((video, index) => (
                        <li
                          key={video.id}
                          className="bg-white border border-stone-200 rounded-lg px-3 py-2 space-y-2"
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="w-6 h-6 rounded-md bg-stone-900 text-white flex items-center justify-center shrink-0">
                              <Play className="w-3 h-3 fill-current" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-bold text-stone-800 truncate">
                                {video.titleFa || (isFa ? `ویدیو ${index + 1}` : `Video ${index + 1}`)}
                              </div>
                              <div
                                className="text-[10px] text-stone-500 truncate font-mono"
                                dir="ltr"
                                title={video.url}
                              >
                                {video.url}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setVideoSourceTarget(video.id)}
                              className="px-2 py-1 text-[10px] font-bold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-md cursor-pointer transition-colors"
                            >
                              {isFa ? 'افزودن منبع' : 'Add source'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveVideo(video.id)}
                              className="p-1.5 text-red-600 hover:bg-red-50 rounded-md cursor-pointer transition-colors"
                              title={isFa ? 'حذف ویدیو' : 'Remove video'}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <label className="block text-xs text-stone-600">آدرس عکس کاور ویدیو (اختیاری)
                            <input type="url" dir="ltr" value={video.poster || ''} onChange={(event) => setPhotoVideos((current) => current.map((item) => item.id === video.id ? { ...item, poster: event.target.value } : item))} className="mt-1 w-full px-2 py-1 border border-stone-200 rounded-lg" />
                          </label>
                          <div className="flex flex-wrap gap-1.5">
                            {(video.sources?.length
                              ? video.sources
                              : [
                                  {
                                    id: `${video.id}-primary`,
                                    provider: detectVideoProvider(video.url),
                                    url: video.url,
                                  },
                                ]
                            ).map((source) => (
                              <span
                                key={source.id}
                                className="inline-flex items-center gap-1 bg-stone-100 border border-stone-200 rounded-md px-1.5 py-0.5 text-[10px] text-stone-600"
                              >
                                <span className="font-bold">
                                  {VIDEO_PROVIDER_LABELS[source.provider]?.[isFa ? 'fa' : 'en'] ||
                                    source.provider}
                                </span>
                                <span className="max-w-[160px] truncate font-mono" dir="ltr">
                                  {source.url}
                                </span>
                                {video.sources && video.sources.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveVideoSource(video.id, source.id)}
                                    className="text-red-600 hover:text-red-700 cursor-pointer"
                                    title={isFa ? 'حذف منبع' : 'Remove source'}
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                )}
                              </span>
                            ))}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}

                  {photoVideos.length === 0 && (
                    <p className="text-[11px] text-stone-500 flex items-center gap-1.5">
                      <Link2 className="w-3.5 h-3.5 text-stone-400" />
                      <span>
                        {isFa
                          ? 'اگر پست فقط ویدیو دارد، نیازی به بارگذاری عکس نیست.'
                          : 'A video-only post does not need an image.'}
                      </span>
                    </p>
                  )}
                </div>

                {/* دکمه واحد هوش مصنوعی: تحلیل عکس و پر کردن همه فیلدها */}
                <div className="p-4 bg-white rounded-xl border border-stone-200 space-y-2">
                      <div>
                        <label className="block font-bold text-stone-700 mb-1">
                          {isFa ? 'دسته‌بندی نمونه‌کار:' : 'Portfolio Category:'}
                        </label>
                        <select
                          value={photoCommercialCategory}
                          onChange={(e) => { const value = e.target.value; setPhotoCommercialCategory(value); setPhotoSubcategory(''); setPhotoPortfolioScope(value === 'travel' ? 'travel' : 'commercial'); setPhotoCategory(value === 'portrait' ? 'portrait' : value === 'architecture' ? 'architecture' : value === 'nature' || value === 'travel' ? 'landscape' : 'documentary'); }}
                          className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white"
                        >
                          <option value="">
                            {isFa ? '-- بدون دسته (فقط در آرشیو دیده می‌شود) --' : '-- No category --'}
                          </option>
                          {PHOTO_CATEGORIES.map((cat) => (
                            <option key={cat.id} value={cat.id}>
                              {isFa ? cat.titleFa : cat.titleEn}
                            </option>
                          ))}
                          {(content.commercialCategories || []).filter((cat) => !PHOTO_CATEGORIES.some((item) => item.id === cat.id)).map((cat) => (
                            <option key={cat.id} value={cat.id}>{isFa ? cat.titleFa || cat.nameFa : cat.titleEn || cat.nameEn}</option>
                          ))}
                        </select>
                        {photoCommercialCategory !== 'nature' && PHOTO_CATEGORIES.find((category) => category.id === photoCommercialCategory) && (
                          <select value={photoSubcategory} onChange={(e) => setPhotoSubcategory(e.target.value)} className="w-full mt-2 px-3 py-2 border border-stone-300 rounded-lg bg-white">
                            <option value="">{isFa ? 'عمومی، بدون زیرشاخه' : 'General, no subcategory'}</option>
                            {PHOTO_CATEGORIES.find((category) => category.id === photoCommercialCategory)?.children.map((child) => <option key={child} value={child}>{child}</option>)}
                          </select>
                        )}
                        {photoCommercialCategory === 'nature' && <div className="flex flex-wrap gap-2 mt-2">{PHOTO_CATEGORIES.find((category) => category.id === 'nature')?.children.map((tag) => <label key={tag} className="px-2 py-1 rounded-lg bg-white border"><input type="checkbox" checked={photoNatureTags.includes(tag)} onChange={(event) => setPhotoNatureTags((current) => event.target.checked ? [...current, tag] : current.filter((item) => item !== tag))} /> {tag}</label>)}</div>}
                        <p className="text-[10px] text-stone-500 mt-1 leading-relaxed">
                          {isFa
                            ? 'همین دسته، چیپ فیلتر صفحه نمونه‌کار را می‌سازد. دسته‌ها را در تب «دسته‌بندی‌ها و تکنیک‌ها» مدیریت کن.'
                            : 'This drives the portfolio filter chips. Manage categories in the Categories tab.'}
                        </p>
                      </div>
                </div>

                <div className="p-4 bg-gradient-to-r from-amber-50 via-stone-50 to-indigo-50/60 rounded-2xl border border-amber-200/90 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-amber-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                        <Sparkles className="w-5 h-5" />
                      </div>
                      <div>
                        <h5 className="text-xs font-bold text-stone-900">
                          {isFa ? 'تحلیل عکس و پر کردن همه فیلدها' : 'Analyze Photo & Fill All Fields'}
                        </h5>
                        <p className="text-[11px] text-stone-500">
                          {isFa
                            ? 'عنوان، توضیح، مکان، دسته، دوربین و لنز یک‌جا و به هر دو زبان پر می‌شوند؛ ترجمه‌ی دستی لازم نیست.'
                            : 'Fills title, story, location, category, camera and lens in both languages at once.'}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleAiSuggestPhoto('all')}
                      disabled={isAiSuggesting || isProcessing || (compressedResults.length === 0 && !photoImageUrl)}
                      className="px-4 py-2 bg-gradient-to-r from-amber-700 to-amber-600 hover:from-amber-600 hover:to-amber-500 text-white text-xs font-bold rounded-xl transition-all shadow-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      {isAiSuggesting ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          <span>{isFa ? 'در حال تحلیل عکس...' : 'Analyzing...'}</span>
                        </>
                      ) : (
                        <>
                          <Wand2 className="w-3.5 h-3.5" />
                          <span>{isFa ? 'تحلیل عکس و پر کردن فرم' : 'Analyze & Fill'}</span>
                        </>
                      )}
                    </button>
                  </div>

                  {aiSuggestError && (
                    <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
                      {aiSuggestError}
                    </div>
                  )}
                </div>

                {/* فرم مشخصات اثر / آلبوم (همراه با دکمه‌های ترجمه Gemini AI) */}
                <form onSubmit={handleSavePhoto} className="p-5 bg-white rounded-2xl border border-stone-200 space-y-4 text-xs">
                  <div className="flex items-center justify-between border-b border-stone-200 pb-3">
                    <div className="font-bold text-stone-900 text-sm flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-amber-700" />
                      <span>{editingPhotoId ? (isFa ? 'ویرایش اثر انتخابی' : 'Edit Photo') : (isFa ? 'مشخصات و ترجمه هنری اثر' : 'Photo Details & AI Translation')}</span>
                    </div>
                    {editingPhotoId && (
                      <button
                        type="button"
                        onClick={handleCancelEditPhoto}
                        className="text-stone-500 hover:text-stone-800 underline text-xs cursor-pointer"
                      >
                        {isFa ? 'انصراف از ویرایش' : 'Cancel Edit'}
                      </button>
                    )}
                  </div>

                  {/* فیلد عنوان فارسی و ترجمه هوشمند انگلیسی */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-bold text-stone-700">{isFa ? 'عنوان اثر به فارسی:' : 'Persian Title:'}</label>
                        <button type="button" disabled={isAiSuggesting || isProcessing || (compressedResults.length === 0 && !photoImageUrl)} onClick={() => handleAiSuggestPhoto('title')} className="text-amber-700 font-bold">پیشنهاد عنوان ✨</button>

                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={photoTitleFa}
                          onChange={(e) => setPhotoTitleFa(e.target.value)}
                          placeholder="مثال: سکوت افق‌ها در غروب شهداد"
                          className="flex-1 px-3 py-2 border border-stone-300 rounded-lg bg-stone-50 focus:bg-white"
                        />
                        <VoiceDictationButton
                          onTranscript={(t) => setPhotoTitleFa((prev) => (prev ? prev + ' ' + t : t))}
                          title={isFa ? 'دیکته صوتی عنوان' : 'Dictate title'}
                        />
                      </div>
                      {aiTitleOptions.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{aiTitleOptions.map((title) => <button key={title} type="button" onClick={() => { setPhotoTitleFa(title); setAiTitleOptions([]); }} className="px-2 py-1 border border-amber-300 rounded-lg text-amber-800">{title}</button>)}</div>}
                    </div>


                  </div>

                  {/* موقعیت مکانی و دسته‌بندی */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-bold text-stone-700">{isFa ? 'موقعیت مکانی (فارسی):' : 'Location (FA):'}</label>

                      </div>
                      <input
                        type="text"
                        value={photoLocationFa}
                        onChange={(e) => setPhotoLocationFa(e.target.value)}
                        placeholder="مثال: کویر لوت، کرمان"
                        className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-stone-50 focus:bg-white"
                      />
                    </div>


                  </div>

                  {/* مشخصات دوربین و لنز */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block font-bold text-stone-700 mb-1">{isFa ? 'سال ثبت:' : 'Year:'}</label>
                      <input
                        type="text"
                        value={photoYear}
                        onChange={(e) => setPhotoYear(e.target.value)}
                        className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white"
                      />
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {['1403', '1402', '1401', '2024'].map((yr) => (
                          <button
                            key={yr}
                            type="button"
                            onClick={() => setPhotoYear(yr)}
                            className="px-2 py-0.5 text-[10px] bg-stone-100 hover:bg-amber-100 text-stone-700 rounded border border-stone-200 cursor-pointer"
                          >
                            {yr}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* توضیحات فارسی و انگلیسی با هوش مصنوعی */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <div className="flex items-center gap-2">
                          <label className="font-bold text-stone-700">{isFa ? 'روایت و توضیح فارسی اثر:' : 'Persian Description:'}</label>
                          <button type="button" disabled={isAiSuggesting || isProcessing || (compressedResults.length === 0 && !photoImageUrl)} onClick={() => handleAiSuggestPhoto('description')} className="text-amber-700 font-bold">پیشنهاد توضیح ✨</button>
                          <VoiceDictationButton
                            onTranscript={(t) => setPhotoDescFa((prev) => (prev ? prev + ' ' + t : t))}
                            title={isFa ? 'دیکته صوتی توضیحات' : 'Dictate description'}
                          />
                        </div>

                      </div>
                      <textarea
                        rows={2}
                        value={photoDescFa}
                        onChange={(e) => setPhotoDescFa(e.target.value)}
                        placeholder="داستان، حس‌وحال فضا و تکنیک عکاسی..."
                        className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-stone-50 focus:bg-white resize-none"
                      />
                    </div>


                  </div>

                  {/* تفکیک داینامیک CMS: محل نمایش، دسته‌بندی تجاری و کارفرما */}
                  <div className="p-4 bg-amber-50/50 rounded-xl border border-amber-200/80 space-y-3.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-stone-900 flex items-center gap-1.5">
                        <Bookmark className="w-3.5 h-3.5 text-amber-700" />
                        <span>{isFa ? 'تنظیمات نوع اثر و محل نمایش (Dynamic CMS)' : 'Portfolio Scope & Showcase'}</span>
                      </span>
                      <span className="text-[11px] text-amber-800">
                        {isFa ? 'تفکیک هوشمند نمونه‌کار تخصصی از عکس‌های سفر' : 'Commercial vs Travel'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-bold text-stone-700 mb-1.5">{isFa ? 'محل نمایش اثر:' : 'Scope:'}</label>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setPhotoPortfolioScope('commercial')}
                            className={`py-2 px-3 rounded-lg text-xs font-bold border transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                              photoPortfolioScope === 'commercial'
                                ? 'bg-amber-700 text-white border-amber-700 shadow-xs'
                                : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-50'
                            }`}
                          >
                            <Briefcase className="w-3.5 h-3.5" />
                            <span>{isFa ? 'نمونه‌کار تخصصی' : 'Commercial'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setPhotoPortfolioScope('travel')}
                            className={`py-2 px-3 rounded-lg text-xs font-bold border transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                              photoPortfolioScope === 'travel'
                                ? 'bg-amber-700 text-white border-amber-700 shadow-xs'
                                : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-50'
                            }`}
                          >
                            <Compass className="w-3.5 h-3.5" />
                            <span>{isFa ? 'گالری و سفر' : 'Travel & Tour'}</span>
                          </button>
                        </div>
                      </div>

                      {/* نمایش در صفحه اصلی */}
                      <div className="p-2.5 bg-white rounded-lg border border-stone-200 space-y-2">
                        <label className="flex items-center gap-2 cursor-pointer font-bold text-stone-900">
                          <input
                            type="checkbox"
                            checked={photoShowOnHome}
                            onChange={(e) => setPhotoShowOnHome(e.target.checked)}
                            className="rounded text-amber-700 w-4 h-4 cursor-pointer"
                          />
                          <span className="flex items-center gap-1">
                            <Star className={`w-3.5 h-3.5 ${photoShowOnHome ? 'text-amber-500 fill-amber-500' : 'text-stone-400'}`} />
                            <span>{isFa ? 'نمایش در پست‌های برگزیده صفحه اصلی' : 'Show on Homepage'}</span>
                          </span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer font-bold text-stone-900">
                          <input type="checkbox" checked={photoShowOnFacet} onChange={(event) => setPhotoShowOnFacet(event.target.checked)} className="rounded text-amber-700 w-4 h-4" />
                          <span>نمایش در اسلاید حوزه فعالیت</span>
                        </label>
                      </div>
                    </div>

                    <div className="space-y-3 pt-2 border-t border-amber-200/60">


                      {photoPortfolioScope === 'commercial' && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block font-bold text-stone-700 mb-1">
                              {isFa ? 'نام کارفرما یا شرکت سفارش‌دهنده:' : 'Client / Company Name:'}
                            </label>
                            <input
                              type="text"
                              value={photoClientName}
                              onChange={(e) => setPhotoClientName(e.target.value)}
                              placeholder="مثال: مپنا، کاله، شرکت نفت، ایران‌خودرو"
                              className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white"
                            />
                          </div>
                          <div>
                            <label className="block font-bold text-stone-700 mb-1">
                              {isFa ? 'شرح خلاصه پروژه برای کارفرما:' : 'Client Project Brief:'}
                            </label>
                            <input
                              type="text"
                              value={photoClientInfo}
                              onChange={(e) => setPhotoClientInfo(e.target.value)}
                              placeholder="مثال: عکاسی صنعتی از خط تولید توربین و تهیه کتابچه گزارش سالانه"
                              className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* اتصال به تجهیزات و تکنیک‌های عکاسی با تگ‌های چندانتخابی (Chips) */}
                  <div className="p-4 bg-stone-50 rounded-xl border border-stone-200 space-y-3">
                    <div className="font-bold text-stone-900 flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        <Tag className="w-3.5 h-3.5 text-amber-700" />
                        <span>{isFa ? 'اتصال به تجهیزات و تکنیک‌های به‌کاررفته:' : 'Gear & Techniques Tagging:'}</span>
                      </span>
                      <span className="text-[11px] text-stone-500 font-normal">
                        {isFa ? 'جهت نمایش خودکار در صفحات فیلتر (/filter)' : 'Used for dynamic filter page'}
                      </span>
                    </div>

                    {/* انتخابگر تجهیزات استفاده‌شده */}
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-bold text-stone-700">{isFa ? 'تجهیزات به‌کاررفته:' : 'Associated Gear:'}</label>
                      <div className="flex flex-wrap gap-1.5">
                        {(content.equipment || []).map((eq) => {
                          const isSelected = photoGearIds.includes(eq.id) || photoGearIds.includes(eq.name);
                          return (
                            <button
                              key={eq.id}
                              type="button"
                              onClick={() => {
                                if (isSelected) {
                                  setPhotoGearIds(photoGearIds.filter((id) => id !== eq.id && id !== eq.name));
                                } else {
                                  setPhotoGearIds([...photoGearIds, eq.id]);
                                }
                              }}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-stone-900 text-white border-stone-900 shadow-2xs'
                                  : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-100'
                              }`}
                            >
                              {eq.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* انتخابگر تکنیک‌های عکاسی + فیلد افزودن سریع */}
                    <div className="space-y-2 pt-2 border-t border-stone-200/80">
                      <div className="flex items-center justify-between">
                        <label className="block text-[11px] font-bold text-stone-700">{isFa ? 'تکنیک‌های عکاسی و تصویربرداری:' : 'Techniques Used:'}</label>
                        <span className="text-[10px] text-stone-400">{isFa ? 'برای افزودن روی چیپ کلیک کنید' : 'Click chip to toggle'}</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {(content.definedTechniques || []).map((tech) => {
                          const isSelected = photoTechniques.includes(tech.nameFa) || photoTechniques.includes(tech.id);
                          return (
                            <button
                              key={tech.id}
                              type="button"
                              onClick={() => {
                                if (isSelected) {
                                  setPhotoTechniques(photoTechniques.filter((t) => t !== tech.nameFa && t !== tech.id));
                                } else {
                                  setPhotoTechniques([...photoTechniques, tech.nameFa]);
                                }
                              }}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-amber-800 text-white border-amber-800 shadow-2xs'
                                  : 'bg-white text-stone-700 border-stone-300 hover:bg-amber-50/60'
                              }`}
                            >
                              {isFa ? tech.nameFa : tech.nameEn}
                            </button>
                          );
                        })}
                      </div>

                      {/* فیلد افزودن سریع تکنیک جدید در همان فرم */}
                      <div className="flex items-center gap-2 pt-1">
                        <input
                          type="text"
                          value={quickNewTechInput}
                          onChange={(e) => setQuickNewTechInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleQuickAddTechnique();
                            }
                          }}
                          placeholder={isFa ? 'افزودن سریع تکنیک جدید (مثلاً: لانگ اکسپوژر در شب)...' : 'Quick add new technique...'}
                          className="flex-1 px-3 py-1.5 border border-stone-300 rounded-lg bg-white text-xs"
                        />
                        <button
                          type="button"
                          onClick={handleQuickAddTechnique}
                          disabled={!quickNewTechInput.trim()}
                          className="px-3 py-1.5 bg-stone-800 hover:bg-stone-900 text-white rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>{isFa ? 'افزودن تکنیک' : 'Add'}</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* قیمت چاپ و فروش نسخه اصل */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-3 bg-stone-50 rounded-xl border border-stone-200 items-center">
                    <label className="flex items-center gap-2 cursor-pointer font-bold text-stone-800">
                      <input
                        type="checkbox"
                        checked={photoPrintAvail}
                        onChange={(e) => setPhotoPrintAvail(e.target.checked)}
                        className="rounded text-amber-700"
                      />
                      <span>{isFa ? 'قابل سفارش برای چاپ نسخه فاین‌آرت' : 'Available for Print Sale'}</span>
                    </label>

                    <div>
                      <label className="block text-[11px] text-stone-600 mb-0.5">{isFa ? 'قیمت چاپ نسخه پایه (تومان):' : 'Price (Toman):'}</label>
                      <input
                        type="number"
                        value={photoPriceToman}
                        onChange={(e) => setPhotoPriceToman(parseInt(e.target.value) || 0)}
                        className="w-full px-3 py-1.5 border border-stone-300 rounded-md bg-white font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] text-stone-600 mb-0.5">{isFa ? 'قیمت بین‌المللی (دلار):' : 'Price (USD):'}</label>
                      <input
                        type="number"
                        value={photoPriceUsd}
                        onChange={(e) => setPhotoPriceUsd(parseInt(e.target.value) || 0)}
                        className="w-full px-3 py-1.5 border border-stone-300 rounded-md bg-white font-mono"
                      />
                    </div>
                  </div>

                  {uploadMsg && (
                    <div className="p-2.5 bg-amber-50 text-amber-900 rounded-lg text-xs font-mono border border-amber-200">
                      {uploadMsg}
                    </div>
                  )}

                  <div className="flex gap-2 pt-2">
                    <button
                      type="submit"
                      disabled={isProcessing}
                      className="flex-1 py-3 bg-amber-700 hover:bg-amber-800 disabled:bg-stone-400 text-white font-bold rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-2 shadow-sm"
                    >
                      <Check className="w-4 h-4" />
                      <span>
                        {editingPhotoId
                          ? (isFa ? 'ذخیره و انتشار' : 'Update Photo')
                          : (isFa
                              ? compressedResults.length > 1
                                ? `ثبت و انتشار آلبوم گالری (${compressedResults.length} عکس)`
                                : 'ثبت و انتشار اثر در گالری'
                              : 'Publish to Gallery')}
                      </span>
                    </button>
                    {editingPhotoId && (
                      <button
                        type="button"
                        onClick={handleCancelEditPhoto}
                        className="px-4 py-3 bg-stone-200 hover:bg-stone-300 text-stone-800 font-bold rounded-xl cursor-pointer"
                      >
                        {isFa ? 'انصراف' : 'Cancel'}
                      </button>
                    )}
                  </div>
                </form>

                {/* فهرست تمام عکس‌ها و آلبوم‌های موجود با قابلیت ستاره سریع صفحه اصلی، ویرایش، حذف و جابجایی */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs font-bold text-stone-800">
                    <span>{isFa ? `فهرست آثار و آلبوم‌های گالری (${content.photos.length} اثر فعال):` : 'Active Gallery Items:'}</span>
                    <span className="text-stone-400 font-normal">
                      {isFa ? 'ستاره ⭐ = نمایش برگزیده در صفحه اصلی | فلش‌ها = تغییر اولویت نمایش' : 'Star = Home Showcase | Arrows = Reorder'}
                    </span>
                  </div>

                  <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                    {content.photos.map((p, idx) => (
                      <div
                        key={p.id}
                        className={`p-3 bg-stone-50 hover:bg-stone-100/80 rounded-xl border transition-colors flex items-center justify-between gap-3 text-xs ${
                          editingPhotoId === p.id ? 'border-amber-600 bg-amber-50/40 ring-1 ring-amber-500' : 'border-stone-200'
                        }`}
                      >
                        <div className="flex items-center gap-3 overflow-hidden">
                          {/* دکمه ستاره سریع برای انتخاب یا حذف از صفحه اصلی با ۱ کلیک */}
                          <button
                            type="button"
                            onClick={() => handleTogglePhotoShowOnHome(p.id)}
                            title={p.showOnHome ? (isFa ? 'حذف از ویترین صفحه اصلی' : 'Remove from Home') : (isFa ? 'افزودن به ویترین صفحه اصلی' : 'Pin to Home')}
                            className={`p-1.5 rounded-lg border transition-all cursor-pointer shrink-0 ${
                              p.showOnHome
                                ? 'bg-amber-100 text-amber-800 border-amber-300 hover:bg-amber-200'
                                : 'bg-white text-stone-300 border-stone-200 hover:text-stone-500 hover:border-stone-300'
                            }`}
                          >
                            <Star className={`w-4 h-4 ${p.showOnHome ? 'fill-amber-500 text-amber-600' : ''}`} />
                          </button>

                          <img
                            src={getReliableImageUrl(getPostCoverUrl(p))}
                            alt=""
                            className="w-14 h-11 object-cover rounded-md bg-stone-200 shrink-0 border border-stone-300"
                            referrerPolicy="no-referrer"
                          />
                          <div className="truncate">
                            <div className="font-bold text-stone-900 flex items-center gap-1.5 truncate">
                              <span className="truncate">{isFa ? p.titleFa : p.titleEn}</span>
                              {p.isAlbum && (
                                <span className="text-[10px] bg-amber-100 text-amber-900 px-1.5 py-0.2 rounded font-mono shrink-0">
                                  آلبوم
                                </span>
                              )}
                              {p.portfolioScope === 'travel' ? (
                                <span className="text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.2 rounded font-bold shrink-0">
                                  سفر
                                </span>
                              ) : (
                                <span className="text-[10px] bg-indigo-100 text-indigo-800 px-1.5 py-0.2 rounded font-bold shrink-0">
                                  تخصصی
                                </span>
                              )}
                              {p.showOnHome && (
                                <span className="text-[10px] bg-amber-100 text-amber-800 px-1.5 py-0.2 rounded font-mono shrink-0">
                                  ⭐ اصلی
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-stone-500 font-mono truncate flex items-center gap-2">
                              <span>{p.category} · {p.locationFa} ({p.year})</span>
                              {p.clientName && (
                                <span className="text-amber-800 font-sans font-bold">· کارفرما: {p.clientName}</span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {/* دکمه‌های جابجایی ترتیب */}
                          <button
                            onClick={() => handleMovePhoto(idx, 'up')}
                            disabled={idx === 0}
                            title={isFa ? 'انتقال به بالا' : 'Move Up'}
                            className="p-1.5 text-stone-500 hover:text-stone-900 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleMovePhoto(idx, 'down')}
                            disabled={idx === content.photos.length - 1}
                            title={isFa ? 'انتقال به پایین' : 'Move Down'}
                            className="p-1.5 text-stone-500 hover:text-stone-900 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>

                          {/* دکمه ویرایش */}
                          <button
                            onClick={() => handleStartEditPhoto(p)}
                            className="px-2.5 py-1 text-xs bg-white hover:bg-stone-200 border border-stone-300 text-stone-800 rounded-md flex items-center gap-1 cursor-pointer font-medium"
                          >
                            <Edit3 className="w-3.5 h-3.5 text-amber-700" />
                            <span>{isFa ? 'ویرایش' : 'Edit'}</span>
                          </button>

                          {/* دکمه حذف */}
                          <button
                            onClick={() => handleDeletePhoto(p.id)}
                            className="p-1.5 text-red-600 hover:bg-red-50 rounded-md cursor-pointer transition-colors"
                            title={isFa ? 'حذف اثر' : 'Delete'}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* ============================================================== */}
            {/* تب: مدیریت دسته‌بندی‌های نمونه‌کار و بانک تکنیک‌ها */}
            {/* ============================================================== */}
            {activeTab === 'categories_techniques' && (
              <div className="p-4 sm:p-6 space-y-8">
                {/* بخش اول: دسته‌بندی‌های نمونه‌کار تخصصی (Commercial Categories) */}
                <div className="bg-stone-50 p-5 rounded-2xl border border-stone-200 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-200 pb-3">
                    <div>
                      <h4 className="text-sm font-bold text-stone-900 flex items-center gap-2">
                        <Layers className="w-4 h-4 text-amber-700" />
                        <span>{isFa ? 'دسته‌بندی‌های نمونه‌کار تخصصی و تجاری' : 'Commercial Categories'}</span>
                        <span className="text-[11px] bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full font-mono">
                          {(content.commercialCategories || []).length}
                        </span>
                      </h4>
                      <p className="text-[11px] text-stone-500 mt-0.5">
                        {isFa
                          ? 'دسته‌بندی‌های فیلتر نمونه‌کارها در صفحه /portfolio بدون نیاز به کدنویسی (صنعتی، همایشی، تیزر، معماری...)'
                          : 'Dynamic portfolio filter categories displayed on /portfolio'}
                      </p>
                    </div>

                    {!editingCatId && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCatId('new');
                          setCatId(`comm-${Date.now()}`);
                          setCatTitleFa('');
                          setCatTitleEn('');
                          setCatDescFa('');
                          setCatDescEn('');
                          setCatIcon('Camera');
                        }}
                        className="px-3.5 py-1.5 bg-amber-700 hover:bg-amber-800 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{isFa ? 'ذخیره و انتشار جدید' : 'Add Category'}</span>
                      </button>
                    )}
                  </div>

                  {/* فرم افزودن یا ویرایش دسته‌بندی */}
                  {editingCatId && (
                    <form onSubmit={handleSaveCategory} className="p-4 bg-white rounded-xl border border-amber-300 space-y-3 animate-fade-in text-xs shadow-xs">
                      <div className="flex items-center justify-between border-b border-stone-100 pb-2">
                        <span className="font-bold text-stone-900 flex items-center gap-1.5">
                          <Edit3 className="w-3.5 h-3.5 text-amber-700" />
                          <span>{editingCatId === 'new' ? (isFa ? 'ذخیره و انتشار تجاری جدید' : 'New Commercial Category') : (isFa ? 'ویرایش دسته‌بندی' : 'Edit Category')}</span>
                        </span>
                        <button
                          type="button"
                          onClick={handleCancelEditCategory}
                          className="text-stone-400 hover:text-stone-700 text-xs cursor-pointer"
                        >
                          {isFa ? 'انصراف' : 'Cancel'}
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block font-bold text-stone-700 mb-1">{isFa ? 'شناسه انگلیسی یکتا (ID/Slug):' : 'Slug / ID:'}</label>
                          <input
                            type="text"
                            required
                            value={catId}
                            onChange={(e) => setCatId(e.target.value)}
                            placeholder="e.g. industrial, conference, aerial"
                            className="w-full px-3 py-1.5 border border-stone-300 rounded-lg bg-stone-50 font-mono text-xs"
                          />
                        </div>

                        <div>
                          <label className="block font-bold text-stone-700 mb-1">{isFa ? 'نام فارسی دسته‌بندی:' : 'Title (FA):'}</label>
                          <input
                            type="text"
                            required
                            value={catTitleFa}
                            onChange={(e) => setCatTitleFa(e.target.value)}
                            placeholder="مثال: عکاسی صنعتی و کارخانجات"
                            className="w-full px-3 py-1.5 border border-stone-300 rounded-lg bg-white text-xs"
                          />
                        </div>


                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block font-bold text-stone-700 mb-1">{isFa ? 'توضیحات فارسی مختصر:' : 'Description (FA):'}</label>
                          <input
                            type="text"
                            value={catDescFa}
                            onChange={(e) => setCatDescFa(e.target.value)}
                            placeholder="توضیح کوتاه که در بالای صفحه نمونه‌کارها نمایش داده می‌شود"
                            className="w-full px-3 py-1.5 border border-stone-300 rounded-lg bg-white text-xs"
                          />
                        </div>

                        <div>
                          <label className="block font-bold text-stone-700 mb-1">{isFa ? 'نام آیکون نمایشی:' : 'Icon Name:'}</label>
                          <input
                            type="text"
                            value={catIcon}
                            onChange={(e) => setCatIcon(e.target.value)}
                            placeholder="Camera, Factory, Building, Compass, Video"
                            className="w-full px-3 py-1.5 border border-stone-300 rounded-lg bg-white text-xs font-mono"
                          />
                        </div>
                      </div>

                      <div className="flex gap-2 pt-1">
                        <button
                          type="submit"
                          className="flex-1 py-2 bg-amber-700 hover:bg-amber-800 text-white font-bold rounded-lg cursor-pointer transition-colors shadow-2xs"
                        >
                          {editingCatId === 'new' ? (isFa ? 'ذخیره و انتشار' : 'Save Category') : (isFa ? 'ذخیره تغییرات' : 'Update Category')}
                        </button>
                        <button
                          type="button"
                          onClick={handleCancelEditCategory}
                          className="px-4 py-2 bg-stone-200 hover:bg-stone-300 text-stone-700 font-bold rounded-lg cursor-pointer"
                        >
                          {isFa ? 'انصراف' : 'Cancel'}
                        </button>
                      </div>
                    </form>
                  )}

                  {/* فهرست دسته‌بندی‌های تجاری همراه با جابجایی ترتیب، ویرایش و حذف */}
                  <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                    {(content.commercialCategories || []).map((cat, idx) => (
                      <div
                        key={cat.id}
                        className={`p-3 bg-white rounded-xl border transition-colors flex items-center justify-between gap-3 text-xs ${
                          editingCatId === cat.id ? 'border-amber-600 bg-amber-50/40 ring-1 ring-amber-500' : 'border-stone-200 hover:border-stone-300'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 truncate">
                          <span className="w-6 h-6 rounded-md bg-amber-50 text-amber-800 font-mono text-[11px] font-bold flex items-center justify-center shrink-0 border border-amber-200">
                            {idx + 1}
                          </span>
                          <div className="truncate">
                            <div className="font-bold text-stone-900 flex items-center gap-2">
                              <span>{isFa ? cat.titleFa || cat.nameFa : cat.titleEn || cat.nameEn}</span>
                              <span className="text-[10px] text-stone-400 font-mono">({cat.id})</span>
                            </div>
                            {cat.descriptionFa && (
                              <p className="text-[11px] text-stone-500 truncate mt-0.5">{cat.descriptionFa}</p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {/* دکمه‌های جابجایی ترتیب */}
                          <button
                            type="button"
                            onClick={() => handleMoveCategory(idx, 'up')}
                            disabled={idx === 0}
                            title={isFa ? 'انتقال به بالا' : 'Move Up'}
                            className="p-1 text-stone-500 hover:text-stone-900 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveCategory(idx, 'down')}
                            disabled={idx === (content.commercialCategories || []).length - 1}
                            title={isFa ? 'انتقال به پایین' : 'Move Down'}
                            className="p-1 text-stone-500 hover:text-stone-900 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>

                          {/* دکمه ویرایش */}
                          <button
                            type="button"
                            onClick={() => handleStartEditCategory(cat)}
                            className="px-2 py-1 text-xs bg-stone-100 hover:bg-stone-200 border border-stone-200 text-stone-800 rounded-md flex items-center gap-1 cursor-pointer font-medium"
                          >
                            <Edit3 className="w-3 h-3 text-amber-700" />
                            <span>{isFa ? 'ویرایش' : 'Edit'}</span>
                          </button>

                          {/* دکمه حذف */}
                          <button
                            type="button"
                            onClick={() => handleDeleteCategory(cat.id)}
                            className="p-1 text-red-600 hover:bg-red-50 rounded-md cursor-pointer transition-colors"
                            title={isFa ? 'حذف دسته‌بندی' : 'Delete'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* بخش دوم: مدیریت بانک تکنیک‌ها (Defined Techniques) */}
                <div className="bg-stone-50 p-5 rounded-2xl border border-stone-200 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-200 pb-3">
                    <div>
                      <h4 className="text-sm font-bold text-stone-900 flex items-center gap-2">
                        <Tag className="w-4 h-4 text-amber-700" />
                        <span>{isFa ? 'بانک تکنیک‌های عکاسی و تصویربرداری' : 'Techniques Locker'}</span>
                        <span className="text-[11px] bg-stone-200 text-stone-800 px-2 py-0.5 rounded-full font-mono">
                          {(content.definedTechniques || []).length}
                        </span>
                      </h4>
                      <p className="text-[11px] text-stone-500 mt-0.5">
                        {isFa
                          ? 'تکنیک‌های قابل انتساب به عکس‌ها که کاربران با کلیک روی آن‌ها آثار مرتبط را در /filter می‌بینند.'
                          : 'Techniques associated with photos for dynamic filtering on /filter'}
                      </p>
                    </div>

                    {!editingTechId && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingTechId('new');
                          setTechId(`tech-${Date.now()}`);
                          setTechNameFa('');
                          setTechNameEn('');
                          setTechDescFa('');
                          setTechDescEn('');
                        }}
                        className="px-3.5 py-1.5 bg-stone-900 hover:bg-stone-800 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{isFa ? 'افزودن تکنیک جدید' : 'Add Technique'}</span>
                      </button>
                    )}
                  </div>

                  {/* فرم افزودن یا ویرایش تکنیک */}
                  {editingTechId && (
                    <form onSubmit={handleSaveTechnique} className="p-4 bg-white rounded-xl border border-stone-300 space-y-3 animate-fade-in text-xs shadow-xs">
                      <div className="flex items-center justify-between border-b border-stone-100 pb-2">
                        <span className="font-bold text-stone-900 flex items-center gap-1.5">
                          <Edit3 className="w-3.5 h-3.5 text-amber-700" />
                          <span>{editingTechId === 'new' ? (isFa ? 'افزودن تکنیک جدید' : 'New Technique') : (isFa ? 'ویرایش تکنیک' : 'Edit Technique')}</span>
                        </span>
                        <button
                          type="button"
                          onClick={handleCancelEditTechnique}
                          className="text-stone-400 hover:text-stone-700 text-xs cursor-pointer"
                        >
                          {isFa ? 'انصراف' : 'Cancel'}
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block font-bold text-stone-700 mb-1">{isFa ? 'شناسه انگلیسی (ID/Slug):' : 'ID / Slug:'}</label>
                          <input
                            type="text"
                            required
                            value={techId}
                            onChange={(e) => setTechId(e.target.value)}
                            placeholder="e.g. long-exposure, timelapes"
                            className="w-full px-3 py-1.5 border border-stone-300 rounded-lg bg-stone-50 font-mono text-xs"
                          />
                        </div>

                        <div>
                          <label className="block font-bold text-stone-700 mb-1">{isFa ? 'نام فارسی تکنیک:' : 'Technique Name (FA):'}</label>
                          <input
                            type="text"
                            required
                            value={techNameFa}
                            onChange={(e) => setTechNameFa(e.target.value)}
                            placeholder="مثال: نوردهی طولانی با فیلتر ND1000"
                            className="w-full px-3 py-1.5 border border-stone-300 rounded-lg bg-white text-xs"
                          />
                        </div>


                      </div>

                      <div>
                        <label className="block font-bold text-stone-700 mb-1">{isFa ? 'توضیحات کاربردی تکنیک:' : 'Description:'}</label>
                        <input
                          type="text"
                          value={techDescFa}
                          onChange={(e) => setTechDescFa(e.target.value)}
                          placeholder="توضیح فنی مختصر درباره نحوه اجرا، تنظیمات دیافراگم یا کاربرد این تکنیک"
                          className="w-full px-3 py-1.5 border border-stone-300 rounded-lg bg-white text-xs"
                        />
                      </div>

                      <div className="flex gap-2 pt-1">
                        <button
                          type="submit"
                          className="flex-1 py-2 bg-stone-900 hover:bg-stone-800 text-white font-bold rounded-lg cursor-pointer transition-colors shadow-2xs"
                        >
                          {editingTechId === 'new' ? (isFa ? 'ذخیره و انتشار' : 'Save Technique') : (isFa ? 'ذخیره تغییرات' : 'Update Technique')}
                        </button>
                        <button
                          type="button"
                          onClick={handleCancelEditTechnique}
                          className="px-4 py-2 bg-stone-200 hover:bg-stone-300 text-stone-700 font-bold rounded-lg cursor-pointer"
                        >
                          {isFa ? 'انصراف' : 'Cancel'}
                        </button>
                      </div>
                    </form>
                  )}

                  {/* فهرست تکنیک‌ها */}
                  <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                    {(content.definedTechniques || []).map((t, idx) => (
                      <div
                        key={t.id}
                        className={`p-3 bg-white rounded-xl border transition-colors flex items-center justify-between gap-3 text-xs ${
                          editingTechId === t.id ? 'border-amber-600 bg-amber-50/40 ring-1 ring-amber-500' : 'border-stone-200 hover:border-stone-300'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 truncate">
                          <span className="w-6 h-6 rounded-md bg-stone-100 text-stone-700 font-mono text-[11px] font-bold flex items-center justify-center shrink-0 border border-stone-200">
                            {idx + 1}
                          </span>
                          <div className="truncate">
                            <div className="font-bold text-stone-900 flex items-center gap-2">
                              <span>{isFa ? t.nameFa : t.nameEn}</span>
                              <span className="text-[10px] text-stone-400 font-mono">({t.id})</span>
                            </div>
                            {t.descriptionFa && (
                              <p className="text-[11px] text-stone-500 truncate mt-0.5">{t.descriptionFa}</p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {/* دکمه‌های جابجایی ترتیب */}
                          <button
                            type="button"
                            onClick={() => handleMoveTechnique(idx, 'up')}
                            disabled={idx === 0}
                            title={isFa ? 'انتقال به بالا' : 'Move Up'}
                            className="p-1 text-stone-500 hover:text-stone-900 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveTechnique(idx, 'down')}
                            disabled={idx === (content.definedTechniques || []).length - 1}
                            title={isFa ? 'انتقال به پایین' : 'Move Down'}
                            className="p-1 text-stone-500 hover:text-stone-900 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>

                          {/* دکمه ویرایش */}
                          <button
                            type="button"
                            onClick={() => handleStartEditTechnique(t)}
                            className="px-2 py-1 text-xs bg-stone-100 hover:bg-stone-200 border border-stone-200 text-stone-800 rounded-md flex items-center gap-1 cursor-pointer font-medium"
                          >
                            <Edit3 className="w-3 h-3 text-amber-700" />
                            <span>{isFa ? 'ویرایش' : 'Edit'}</span>
                          </button>

                          {/* دکمه حذف */}
                          <button
                            type="button"
                            onClick={() => handleDeleteTechnique(t.id)}
                            className="p-1 text-red-600 hover:bg-red-50 rounded-md cursor-pointer transition-colors"
                            title={isFa ? 'حذف تکنیک' : 'Delete'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* ============================================================== */}
            {/* تب: مدیریت مقالات سئو و وبلاگ آموزشی */}
            {/* ============================================================== */}
            {activeTab === 'articles' && (
              <div className="p-4 sm:p-6 space-y-6">
                <div className="p-5 bg-stone-50 rounded-2xl border border-stone-200 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-200 pb-3">
                    <div>
                      <h4 className="text-sm font-bold text-stone-900 flex items-center gap-2">
                        <FileText className="w-4 h-4 text-blue-700" />
                        <span>{isFa ? 'مدیریت و انتشار مقالات سئو و وبلاگ' : 'Articles & SEO Editorial CMS'}</span>
                        <span className="text-[11px] bg-blue-100 text-blue-800 px-2 py-0.5 rounded-full font-mono">
                          {(content.articles || []).length}
                        </span>
                      </h4>
                      <p className="text-[11px] text-stone-500 mt-0.5">
                        {isFa
                          ? 'تولید و ویرایش مقالات فنی عکاسی، راهنماهای سفر، مستندسازی و تکنیک‌ها با کلمات کلیدی سئو'
                          : 'Create, edit, and publish rich articles with SEO keywords and tags'}
                      </p>
                    </div>

                    {!editingArticleId && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingArticleId('new');
                          setArtTitleFa('');
                          setArtTitleEn('');
                          setArtSlug(`article-${Date.now()}`);
                          setArtExcerptFa('');
                          setArtExcerptEn('');
                          setArtContentFa('');
                          setArtContentEn('');
                          setArtCategoryFa('آموزش عکاسی');
                          setArtCategoryEn('Tutorial');
                          setArtCoverUrl('');
                          setArtReadTime(6);
                          setArtTags('عکاسی، آموزش، تکنیک');
                          setArtSeoKeywords('آموزش عکاسی, سینا ضرغامی, تکنیک عکاسی');
                          setArtIsPublished(true);
                          setArtFeatured(false);
                        }}
                        className="px-3.5 py-1.5 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{isFa ? 'افزودن مقاله جدید' : 'New Article'}</span>
                      </button>
                    )}
                  </div>

                  {/* فرم افزودن یا ویرایش مقاله */}
                  {editingArticleId && (
                    <form onSubmit={handleSaveArticle} className="p-5 bg-white rounded-xl border border-blue-300 space-y-4 animate-fade-in text-xs shadow-xs">
                      <div className="flex items-center justify-between border-b border-stone-200 pb-2.5">
                        <span className="font-bold text-stone-900 flex items-center gap-1.5">
                          <Edit3 className="w-4 h-4 text-blue-700" />
                          <span>{editingArticleId === 'new' ? (isFa ? 'نوشتن مقاله جدید' : 'Write New Article') : (isFa ? 'ویرایش مقاله' : 'Edit Article')}</span>
                        </span>
                        <button
                          type="button"
                          onClick={handleCancelEditArticle}
                          className="text-stone-500 hover:text-stone-800 text-xs cursor-pointer"
                        >
                          {isFa ? 'انصراف' : 'Cancel'}
                        </button>
                      </div>

                      {/* عنوان فارسی و انگلیسی به همراه دکمه ترجمه Gemini */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="font-bold text-stone-700">{isFa ? 'عنوان مقاله (فارسی):' : 'Title (FA):'}</label>

                          </div>
                          <input
                            type="text"
                            required
                            value={artTitleFa}
                            onChange={(e) => setArtTitleFa(e.target.value)}
                            placeholder="مثال: هنر دیدن در کویر: راهنمای عکاسی در تپه‌های شنی لوت"
                            className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-stone-50 focus:bg-white text-xs font-bold"
                          />
                        </div>


                      </div>

                      {/* نامک اسلاگ، دسته‌بندی و زمان مطالعه */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block font-bold text-stone-700 mb-1">{isFa ? 'اسلاگ آدرس (Slug / URL):' : 'Slug / URL:'}</label>
                          <input
                            type="text"
                            value={artSlug}
                            onChange={(e) => setArtSlug(e.target.value)}
                            placeholder="desert-photography-guide"
                            className="w-full px-3 py-1.5 border border-stone-300 rounded-lg bg-white text-xs font-mono"
                          />
                        </div>

                        <div>
                          <label className="block font-bold text-stone-700 mb-1">{isFa ? 'دسته‌بندی مقاله:' : 'Category:'}</label>
                          <input
                            type="text"
                            value={artCategoryFa}
                            onChange={(e) => setArtCategoryFa(e.target.value)}
                            placeholder="آموزش عکاسی، راهنمای سفر، تجهیزات"
                            className="w-full px-3 py-1.5 border border-stone-300 rounded-lg bg-white text-xs"
                          />
                        </div>

                        <div>
                          <label className="block font-bold text-stone-700 mb-1">{isFa ? 'زمان تخمینی مطالعه (دقیقه):' : 'Read Time (min):'}</label>
                          <input
                            type="number"
                            value={artReadTime}
                            onChange={(e) => setArtReadTime(parseInt(e.target.value) || 5)}
                            className="w-full px-3 py-1.5 border border-stone-300 rounded-lg bg-white text-xs font-mono"
                          />
                        </div>
                      </div>

                      {/* آدرس عکس کاور */}
                      <div>
                        <label className="block font-bold text-stone-700 mb-1">{isFa ? 'آدرس تصویر کاور (URL):' : 'Cover Image URL:'}</label>
                        <input
                          type="url"
                          value={artCoverUrl}
                          onChange={(e) => setArtCoverUrl(e.target.value)}
                          placeholder="/media/..."
                          className="w-full px-3 py-1.5 border border-stone-300 rounded-lg bg-white text-xs font-mono"
                        />
                      </div>

                      {/* خلاصه فارسی و انگلیسی */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="font-bold text-stone-700">{isFa ? 'خلاصه مقاله (فارسی):' : 'Excerpt / Summary (FA):'}</label>

                          </div>
                          <textarea
                            rows={2}
                            value={artExcerptFa}
                            onChange={(e) => setArtExcerptFa(e.target.value)}
                            placeholder="خلاصه ۲ تا ۳ جمله‌ای مقاله برای پیش‌نمایش در کارت‌ها و نتایج جستجوی گوگل..."
                            className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white text-xs resize-none"
                          />
                        </div>


                      </div>

                      {/* متن کامل مقاله */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="font-bold text-stone-700">{isFa ? 'متن کامل مقاله (فارسی):' : 'Full Content (FA):'}</label>
                            <VoiceDictationButton
                              onTranscript={(t) => setArtContentFa((prev) => (prev ? prev + '\n' + t : t))}
                              title={isFa ? 'دیکته صوتی متن مقاله' : 'Dictate article'}
                            />
                          </div>
                          <textarea
                            rows={6}
                            value={artContentFa}
                            onChange={(e) => setArtContentFa(e.target.value)}
                            placeholder="متن کامل مقاله آموزشی، بخش‌ها، راهکارها و تجربیات..."
                            className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white text-xs leading-relaxed"
                          />
                        </div>


                      </div>

                      {/* برچسب‌ها و کلمات کلیدی سئو */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-stone-50 rounded-xl border border-stone-200">
                        <div>
                          <label className="block font-bold text-stone-700 mb-1">{isFa ? 'تگ‌ها (با ویرگول جدا کنید):' : 'Tags (comma separated):'}</label>
                          <input
                            type="text"
                            value={artTags}
                            onChange={(e) => setArtTags(e.target.value)}
                            placeholder="عکاسی طبیعت، کویر لوت، نورپردازی"
                            className="w-full px-3 py-1.5 border border-stone-300 rounded-lg bg-white text-xs"
                          />
                        </div>

                        <div>
                          <label className="block font-bold text-stone-700 mb-1">{isFa ? 'کلمات کلیدی سئو (SEO Keywords):' : 'SEO Keywords:'}</label>
                          <input
                            type="text"
                            value={artSeoKeywords}
                            onChange={(e) => setArtSeoKeywords(e.target.value)}
                            placeholder="عکاسی کویر, تنظیم دیافراگم در نور شدید, سینا ضرغامی"
                            className="w-full px-3 py-1.5 border border-stone-300 rounded-lg bg-white text-xs"
                          />
                        </div>
                      </div>

                      {/* وضعیت انتشار */}
                      <div className="flex items-center gap-4 pt-1">
                        <label className="flex items-center gap-2 cursor-pointer font-bold text-stone-800">
                          <input
                            type="checkbox"
                            checked={artIsPublished}
                            onChange={(e) => setArtIsPublished(e.target.checked)}
                            className="rounded text-blue-700 w-4 h-4 cursor-pointer"
                          />
                          <span>{isFa ? 'منتشر شده (نمایش عمومی در سایت)' : 'Published'}</span>
                        </label>

                        <label className="flex items-center gap-2 cursor-pointer font-bold text-stone-800">
                          <input
                            type="checkbox"
                            checked={artFeatured}
                            onChange={(e) => setArtFeatured(e.target.checked)}
                            className="rounded text-amber-700 w-4 h-4 cursor-pointer"
                          />
                          <span>{isFa ? 'مقاله ویژه (Featured Article)' : 'Featured Article'}</span>
                        </label>
                      </div>

                      <div className="flex gap-2 pt-2">
                        <button
                          type="submit"
                          className="flex-1 py-2.5 bg-blue-700 hover:bg-blue-800 text-white font-bold rounded-xl cursor-pointer transition-colors shadow-xs"
                        >
                          {editingArticleId === 'new' ? (isFa ? 'ذخیره و انتشار' : 'Publish Article') : (isFa ? 'ذخیره تغییرات مقاله' : 'Update Article')}
                        </button>
                        <button
                          type="button"
                          onClick={handleCancelEditArticle}
                          className="px-4 py-2.5 bg-stone-200 hover:bg-stone-300 text-stone-700 font-bold rounded-xl cursor-pointer"
                        >
                          {isFa ? 'انصراف' : 'Cancel'}
                        </button>
                      </div>
                    </form>
                  )}

                  {/* فهرست مقالات ثبت‌شده با امکان ویرایش، حذف و جابجایی */}
                  <div className="space-y-3">
                    <div className="text-xs font-bold text-stone-800 flex justify-between">
                      <span>{isFa ? `فهرست مقالات منتشرشده (${(content.articles || []).length} مقاله):` : 'Articles List:'}</span>
                      <span className="text-stone-400 font-normal">{isFa ? 'جابجایی ترتیب اولویت نمایش با فلش‌ها' : 'Reorder using arrows'}</span>
                    </div>

                    <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                      {(content.articles || []).map((art, idx) => (
                        <div
                          key={art.id}
                          className={`p-3 bg-white rounded-xl border transition-colors flex items-center justify-between gap-3 text-xs ${
                            editingArticleId === art.id ? 'border-blue-600 bg-blue-50/40 ring-1 ring-blue-500' : 'border-stone-200 hover:border-stone-300'
                          }`}
                        >
                          <div className="flex items-center gap-3 truncate">
                            <img
                              src={getReliableImageUrl(art.coverImage || art.coverUrl)}
                              alt=""
                              className="w-12 h-10 object-cover rounded-md bg-stone-200 shrink-0 border border-stone-300"
                              referrerPolicy="no-referrer"
                            />
                            <div className="truncate">
                              <div className="font-bold text-stone-900 flex items-center gap-2 truncate">
                                <span className="truncate">{isFa ? art.titleFa : art.titleEn}</span>
                                {art.isPublished === false ? (
                                  <span className="text-[10px] bg-stone-200 text-stone-700 px-1.5 py-0.2 rounded font-mono shrink-0">
                                    پیش‌نویس
                                  </span>
                                ) : (
                                  <span className="text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.2 rounded font-mono shrink-0">
                                    منتشر شده
                                  </span>
                                )}
                                {art.featured && (
                                  <span className="text-[10px] bg-amber-100 text-amber-800 px-1.5 py-0.2 rounded font-mono shrink-0">
                                    ⭐ ویژه
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-stone-500 font-mono truncate mt-0.5">
                                {art.categoryFa || art.category} · {art.readTimeMinutes || 5} {isFa ? 'دقیقه' : 'min'} · slug: /{art.slug}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {/* دکمه‌های جابجایی ترتیب */}
                            <button
                              type="button"
                              onClick={() => handleMoveArticle(idx, 'up')}
                              disabled={idx === 0}
                              title={isFa ? 'انتقال به بالا' : 'Move Up'}
                              className="p-1.5 text-stone-500 hover:text-stone-900 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveArticle(idx, 'down')}
                              disabled={idx === (content.articles || []).length - 1}
                              title={isFa ? 'انتقال به پایین' : 'Move Down'}
                              className="p-1.5 text-stone-500 hover:text-stone-900 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>

                            {/* دکمه ویرایش */}
                            <button
                              type="button"
                              onClick={() => handleStartEditArticle(art)}
                              className="px-2.5 py-1 text-xs bg-stone-100 hover:bg-stone-200 border border-stone-200 text-stone-800 rounded-md flex items-center gap-1 cursor-pointer font-medium"
                            >
                              <Edit3 className="w-3.5 h-3.5 text-blue-700" />
                              <span>{isFa ? 'ویرایش' : 'Edit'}</span>
                            </button>

                            {/* دکمه حذف */}
                            <button
                              type="button"
                              onClick={() => handleDeleteArticle(art.id)}
                              className="p-1.5 text-red-600 hover:bg-red-50 rounded-md cursor-pointer transition-colors"
                              title={isFa ? 'حذف مقاله' : 'Delete'}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ============================================================== */}
            {/* تب: مدیریت صفحه درباره من، ویترین صفحه اصلی و منوهای ناوبری */}
            {/* ============================================================== */}
            {activeTab === 'about_and_home' && (
              <form onSubmit={handleSaveAboutAndLayout} className="p-4 sm:p-6 space-y-6 text-xs">
                {/* بخش اول: محتوای کامل صفحه درباره من (aboutPage) */}
                <div className="bg-stone-50 p-5 rounded-2xl border border-stone-200 space-y-4">
                  <div className="border-b border-stone-200 pb-2.5">
                    <h4 className="text-sm font-bold text-stone-900 flex items-center gap-2">
                      <UserCheck className="w-4 h-4 text-emerald-700" />
                      <span>{isFa ? 'مدیریت محتوای صفحه درباره من (/about)' : 'About Me Page Content'}</span>
                    </h4>
                    <p className="text-[11px] text-stone-500 mt-0.5">
                      {isFa
                        ? 'بیوگرافی، فلسفه بصری، تحصیلات، افتخارات و راه‌های ارتباطی در صفحه اختصاصی درباره من'
                        : 'Biography, visual philosophy, education, achievements, and social links'}
                    </p>
                  </div>

                  {/* بیوگرافی هیرو فارسی و انگلیسی */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-stone-700 mb-1">{isFa ? 'بیوگرافی کوتاه هیرو (فارسی):' : 'Hero Bio (FA):'}</label>
                      <textarea
                        rows={3}
                        value={aboutPageForm.heroBioFa}
                        onChange={(e) => setAboutPageForm({ ...aboutPageForm, heroBioFa: e.target.value })}
                        className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white"
                      />
                    </div>

                  </div>

                  {/* بیوگرافی جامع و تفصیلی */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-stone-700 mb-1">{isFa ? 'روایت تفصیلی زندگی و مسیر هنری (فارسی):' : 'Detailed Narrative (FA):'}</label>
                      <textarea
                        rows={5}
                        value={aboutPageForm.detailedBioFa}
                        onChange={(e) => setAboutPageForm({ ...aboutPageForm, detailedBioFa: e.target.value })}
                        className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white leading-relaxed"
                      />
                    </div>

                  </div>

                  {/* فلسفه بصری */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-stone-700 mb-1">{isFa ? 'مانیفست و فلسفه بصری (فارسی):' : 'Visual Philosophy (FA):'}</label>
                      <textarea
                        rows={3}
                        value={aboutPageForm.philosophyFa || ''}
                        onChange={(e) => setAboutPageForm({ ...aboutPageForm, philosophyFa: e.target.value })}
                        className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white"
                      />
                    </div>

                  </div>

                  {/* تحصیلات و مهارت‌ها */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-stone-700 mb-1">{isFa ? 'تحصیلات و مدارک (هر خط یک مورد):' : 'Education (one per line):'}</label>
                      <textarea
                        rows={3}
                        value={aboutEduFaText}
                        onChange={(e) => setAboutEduFaText(e.target.value)}
                        placeholder="کارشناسی مهندسی نرم‌افزار&#10;دوره بین‌المللی مستندسازی حیات‌وحش"
                        className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-stone-700 mb-1">{isFa ? 'تخصص‌های کلیدی (با ویرگول جدا کنید):' : 'Specialties (comma-separated):'}</label>
                      <textarea
                        rows={3}
                        value={aboutSpecFaText}
                        onChange={(e) => setAboutSpecFaText(e.target.value)}
                        placeholder="عکاسی نجومی, تصویربرداری هوایی با پهپاد, کالر گریدینگ سینمایی"
                        className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white"
                      />
                    </div>
                  </div>

                  {/* تصاویر آواتار و شبکه‌های اجتماعی اختصاصی */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-bold text-stone-700 mb-1">{isFa ? 'عکس پرتره آواتار (URL):' : 'Avatar Photo URL:'}</label>
                      <input
                        type="url"
                        value={aboutPageForm.avatarUrl}
                        onChange={(e) => setAboutPageForm({ ...aboutPageForm, avatarUrl: e.target.value })}
                        className="w-full px-3 py-1.5 border border-stone-300 rounded-lg bg-white font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-stone-700 mb-1">{isFa ? 'کانال آپارات (Aparat URL):' : 'Aparat URL:'}</label>
                      <input
                        type="url"
                        value={aboutPageForm.aparatUrl || ''}
                        onChange={(e) => setAboutPageForm({ ...aboutPageForm, aparatUrl: e.target.value })}
                        placeholder="https://www.aparat.com/sinazarghami"
                        className="w-full px-3 py-1.5 border border-stone-300 rounded-lg bg-white font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-stone-700 mb-1">{isFa ? 'کانال یوتیوب (YouTube URL):' : 'YouTube URL:'}</label>
                      <input
                        type="url"
                        value={aboutPageForm.youtubeUrl || ''}
                        onChange={(e) => setAboutPageForm({ ...aboutPageForm, youtubeUrl: e.target.value })}
                        placeholder="https://www.youtube.com/@sina.zarghami"
                        className="w-full px-3 py-1.5 border border-stone-300 rounded-lg bg-white font-mono text-xs"
                      />
                    </div>
                  </div>
                </div>

                {/* بخش دوم: تنظیمات ویترین صفحه اصلی (homeShowcaseConfig) */}
                <AiProviderSettings />
                <div className="bg-stone-50 p-5 rounded-2xl border border-stone-200 space-y-4">
                  <h4 className="text-sm font-bold">انتخاب محتوا برای اسلاید صفحه اصلی و حوزه فعالیت</h4>
                  <p className="text-xs text-stone-500">برای هر اثر، نمایش در اسلاید همه و اسلاید حوزه مربوط را جداگانه انتخاب کنید.</p>
                  {([
                    { key: 'photos' as const, label: 'عکس‌ها', items: content.photos.map((item) => ({ id: item.id, title: item.titleFa, legacy: !!item.showOnHome })) },
                    { key: 'expeditions' as const, label: 'سفرها', items: content.expeditions.map((item) => ({ id: item.id, title: item.titleFa, legacy: false })) },
                    { key: 'articles' as const, label: 'مقالات منتشرشده', items: (content.articles || []).filter((item) => item.isPublished).map((item) => ({ id: item.id, title: item.titleFa, legacy: false })) },
                    { key: 'books' as const, label: 'کتاب‌ها', items: content.books.map((item) => ({ id: item.id, title: item.titleFa, legacy: false })) },
                    { key: 'software' as const, label: 'پروژه‌های نرم‌افزاری', items: content.software.map((item) => ({ id: item.id, title: item.title, legacy: false })) },
                  ]).map((group) => group.items.length > 0 && <div key={group.key} className="space-y-2">
                    <h5 className="font-bold text-xs">{group.label}</h5>
                    {group.items.map((item) => {
                      const selection = content.homeSlides?.find((entry) => entry.collection === group.key && entry.id === item.id);
                      const update = (field: 'general' | 'facet', checked: boolean) => {
                        const entries = (content.homeSlides || []).filter((entry) => !(entry.collection === group.key && entry.id === item.id));
                        entries.push({ collection: group.key, id: item.id, general: selection?.general ?? item.legacy, facet: selection?.facet ?? item.legacy, [field]: checked });
                        const photos = group.key === 'photos' && field === 'general'
                          ? content.photos.map((photo) => photo.id === item.id ? { ...photo, showOnHome: checked } : photo)
                          : content.photos;
                        void persistContent({ ...content, photos, homeSlides: entries });
                      };
                      return <div key={item.id} className="flex flex-wrap items-center gap-3 p-2 rounded-lg bg-white text-xs">
                        <span className="flex-1 min-w-32">{item.title}</span>
                        <label><input type="checkbox" checked={selection?.general ?? item.legacy} onChange={(event) => update('general', event.target.checked)} /> اسلاید همه</label>
                        <label><input type="checkbox" checked={selection?.facet ?? item.legacy} onChange={(event) => update('facet', event.target.checked)} /> اسلاید حوزه</label>
                      </div>;
                    })}
                  </div>)}
                </div>
                <div className="bg-stone-50 p-5 rounded-2xl border border-stone-200 space-y-4">
                  <div className="border-b border-stone-200 pb-2.5">
                    <h4 className="text-sm font-bold text-stone-900 flex items-center gap-2">
                      <Sliders className="w-4 h-4 text-amber-700" />
                      <span>{isFa ? 'تنظیمات ویترین و کارت‌های صفحه اصلی (Home Showcase)' : 'Home Showcase Configuration'}</span>
                    </h4>
                    <p className="text-[11px] text-stone-500 mt-0.5">
                      {isFa ? 'عناوین و سرتیترهای بخش نمونه‌کارها و سفرهای برگزیده در صفحه اصلی' : 'Headlines & display limits on home page'}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-stone-700 mb-1">{isFa ? 'تیتر بخش آثار منتخب (فارسی):' : 'Showcase Title (FA):'}</label>
                      <input
                        type="text"
                        value={homeShowcaseForm.titleFa}
                        onChange={(e) => setHomeShowcaseForm({ ...homeShowcaseForm, titleFa: e.target.value })}
                        className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white"
                      />
                    </div>

                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-stone-700 mb-1">{isFa ? 'زیرعنوان بخش آثار منتخب (فارسی):' : 'Showcase Subtitle (FA):'}</label>
                      <input
                        type="text"
                        value={homeShowcaseForm.subtitleFa}
                        onChange={(e) => setHomeShowcaseForm({ ...homeShowcaseForm, subtitleFa: e.target.value })}
                        className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white"
                      />
                    </div>

                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-stone-700 mb-1">{isFa ? 'حداکثر عکس‌های برگزیده در صفحه اصلی:' : 'Max Home Photos:'}</label>
                      <input
                        type="number"
                        value={homeShowcaseForm.maxHomePhotos || 8}
                        onChange={(e) => setHomeShowcaseForm({ ...homeShowcaseForm, maxHomePhotos: parseInt(e.target.value) || 8 })}
                        className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-stone-700 mb-1">{isFa ? 'حداکثر سفرهای برگزیده در صفحه اصلی:' : 'Max Home Trips:'}</label>
                      <input
                        type="number"
                        value={homeShowcaseForm.maxHomeTrips || 4}
                        onChange={(e) => setHomeShowcaseForm({ ...homeShowcaseForm, maxHomeTrips: parseInt(e.target.value) || 4 })}
                        className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white font-mono"
                      />
                    </div>
                  </div>
                </div>

                {/* بخش سوم: عناوین منوی اصلی وب‌سایت (navLabels) */}
                <div className="bg-stone-50 p-5 rounded-2xl border border-stone-200 space-y-4">
                  <div className="border-b border-stone-200 pb-2.5">
                    <h4 className="text-sm font-bold text-stone-900 flex items-center gap-2">
                      <Type className="w-4 h-4 text-indigo-700" />
                      <span>{isFa ? 'عناوین داینامیک منوی اصلی وب‌سایت (Navigation Labels)' : 'Menu & Navigation Labels'}</span>
                    </h4>
                    <p className="text-[11px] text-stone-500 mt-0.5">
                      {isFa ? 'امکان تغییر کامل نام منوها به فارسی و انگلیسی بدون نیاز به دست زدن به کدها' : 'Customize navbar menu labels in FA and EN'}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {/* Home */}
                    <div className="p-3 bg-white rounded-lg border border-stone-200 space-y-1.5">
                      <span className="font-bold text-stone-800 text-[11px]">۱. صفحه اصلی (/)</span>
                      <input
                        type="text"
                        value={navLabelsForm.homeFa || ''}
                        onChange={(e) => setNavLabelsForm({ ...navLabelsForm, homeFa: e.target.value })}
                        placeholder="فارسی: صفحه اصلی"
                        className="w-full px-2 py-1 border border-stone-300 rounded text-xs"
                      />

                    </div>

                    {/* Portfolio */}
                    <div className="p-3 bg-white rounded-lg border border-stone-200 space-y-1.5">
                      <span className="font-bold text-stone-800 text-[11px]">۲. نمونه‌کارها (/portfolio)</span>
                      <input
                        type="text"
                        value={navLabelsForm.portfolioFa || ''}
                        onChange={(e) => setNavLabelsForm({ ...navLabelsForm, portfolioFa: e.target.value })}
                        placeholder="فارسی: نمونه‌کارها"
                        className="w-full px-2 py-1 border border-stone-300 rounded text-xs"
                      />

                    </div>

                    {/* Trips */}
                    <div className="p-3 bg-white rounded-lg border border-stone-200 space-y-1.5">
                      <span className="font-bold text-stone-800 text-[11px]">۳. سفر و تورها (/trips)</span>
                      <input
                        type="text"
                        value={navLabelsForm.tripsFa || ''}
                        onChange={(e) => setNavLabelsForm({ ...navLabelsForm, tripsFa: e.target.value })}
                        placeholder="فارسی: سفر و تورها"
                        className="w-full px-2 py-1 border border-stone-300 rounded text-xs"
                      />

                    </div>

                    {/* Gear */}
                    <div className="p-3 bg-white rounded-lg border border-stone-200 space-y-1.5">
                      <span className="font-bold text-stone-800 text-[11px]">۴. تجهیزات (/gear)</span>
                      <input
                        type="text"
                        value={navLabelsForm.gearFa || ''}
                        onChange={(e) => setNavLabelsForm({ ...navLabelsForm, gearFa: e.target.value })}
                        placeholder="فارسی: تجهیزات"
                        className="w-full px-2 py-1 border border-stone-300 rounded text-xs"
                      />

                    </div>

                    {/* Articles */}
                    <div className="p-3 bg-white rounded-lg border border-stone-200 space-y-1.5">
                      <span className="font-bold text-stone-800 text-[11px]">۵. مقالات (/articles)</span>
                      <input
                        type="text"
                        value={navLabelsForm.articlesFa || ''}
                        onChange={(e) => setNavLabelsForm({ ...navLabelsForm, articlesFa: e.target.value })}
                        placeholder="فارسی: مقالات"
                        className="w-full px-2 py-1 border border-stone-300 rounded text-xs"
                      />

                    </div>

                    {/* Resume */}
                    <div className="p-3 bg-white rounded-lg border border-stone-200 space-y-1.5">
                      <span className="font-bold text-stone-800 text-[11px]">۶. رزومه (/resume)</span>
                      <input
                        type="text"
                        value={navLabelsForm.resumeFa || ''}
                        onChange={(e) => setNavLabelsForm({ ...navLabelsForm, resumeFa: e.target.value })}
                        placeholder="فارسی: رزومه"
                        className="w-full px-2 py-1 border border-stone-300 rounded text-xs"
                      />

                    </div>

                    {/* About */}
                    <div className="p-3 bg-white rounded-lg border border-stone-200 space-y-1.5">
                      <span className="font-bold text-stone-800 text-[11px]">۷. درباره من (/about)</span>
                      <input
                        type="text"
                        value={navLabelsForm.aboutFa || ''}
                        onChange={(e) => setNavLabelsForm({ ...navLabelsForm, aboutFa: e.target.value })}
                        placeholder="فارسی: درباره من"
                        className="w-full px-2 py-1 border border-stone-300 rounded text-xs"
                      />

                    </div>

                    {/* Order CTA */}
                    <div className="p-3 bg-amber-50 rounded-lg border border-amber-300 space-y-1.5">
                      <span className="font-bold text-amber-900 text-[11px]">۸. دکمه سفارش پروژه</span>
                      <input
                        type="text"
                        value={navLabelsForm.orderFa || ''}
                        onChange={(e) => setNavLabelsForm({ ...navLabelsForm, orderFa: e.target.value })}
                        placeholder="فارسی: ثبت سفارش پروژه"
                        className="w-full px-2 py-1 border border-amber-300 rounded text-xs"
                      />

                    </div>
                  </div>
                </div>

                {/* دکمه ذخیره سراسری تنظیمات درباره من و چیدمان */}
                <div className="pt-2">
                  <button
                    type="submit"
                    className="w-full py-3 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-2 shadow-sm text-sm"
                  >
                    <Check className="w-4 h-4" />
                    <span>{isFa ? 'ذخیره و انتشار تنظیمات' : 'Save About, Showcase & Menu Settings'}</span>
                  </button>
                </div>
              </form>
            )}

            {/* ============================================================== */}
            {/* تب ۲: مدیریت پلتفرم‌ها، ابزارها و وب‌سایت‌های ساخته‌شده */}
            {/* ============================================================== */}
            {activeTab === 'software' && (
              <div className="p-4 sm:p-6 space-y-6">
                <div className="p-5 bg-stone-50 rounded-2xl border border-stone-200 space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-bold text-stone-900 flex items-center gap-2">
                      <Code2 className="w-4 h-4 text-amber-700" />
                      <span>{editingSoftId ? (isFa ? 'ویرایش پروژه نرم‌افزاری' : 'Edit Software') : (isFa ? 'افزودن پلتفرم، ابزار یا وب‌سایت جدید' : 'Add New Project')}</span>
                    </h4>
                    {editingSoftId && (
                      <button
                        onClick={handleCancelEditSoftware}
                        className="text-stone-500 hover:text-stone-800 text-xs underline cursor-pointer"
                      >
                        {isFa ? 'انصراف' : 'Cancel'}
                      </button>
                    )}
                  </div>

                  <form onSubmit={handleSaveSoftware} className="space-y-3 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block font-bold text-stone-700 mb-1">{isFa ? 'نام پلتفرم / ابزار:' : 'Title:'}</label>
                        <input
                          type="text"
                          required
                          value={softTitle}
                          onChange={(e) => setSoftTitle(e.target.value)}
                          placeholder="مثال: FrameFlow Pro"
                          className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="font-bold text-stone-700">{isFa ? 'شعار کوتاه فارسی:' : 'Tagline (FA):'}</label>

                        </div>
                        <input
                          type="text"
                          value={softTaglineFa}
                          onChange={(e) => setSoftTaglineFa(e.target.value)}
                          placeholder="دستیار هوشمند مدیریت راش‌های سینمایی"
                          className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white"
                        />
                      </div>


                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="font-bold text-stone-700">{isFa ? 'توضیحات فارسی پروژه:' : 'Description (FA):'}</label>

                        </div>
                        <textarea
                          rows={2}
                          value={softDescFa}
                          onChange={(e) => setSoftDescFa(e.target.value)}
                          placeholder="کارکرد، اهداف، ارزش افزوده و معماری سیستم..."
                          className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white resize-none"
                        />
                      </div>


                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                      <div>
                        <label className="block font-bold text-stone-700 mb-1">آدرس عکس کاور پروژه برای اسلایدر:</label>
                        <input type="url" value={softCoverImage} onChange={(event) => setSoftCoverImage(event.target.value)} className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white" />
                      </div>
                      <div>
                        <label className="block font-bold text-stone-700 mb-1">{isFa ? 'فناوری‌ها (با کاما جدا کنید):' : 'Tech Stack:'}</label>
                        <input
                          type="text"
                          value={softTech}
                          onChange={(e) => setSoftTech(e.target.value)}
                          placeholder="React, TypeScript, Tailwind"
                          className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white"
                        />
                      </div>

                      <div>
                        <label className="block font-bold text-stone-700 mb-1">{isFa ? 'نوع محصول:' : 'Category:'}</label>
                        <select
                          value={softCategory}
                          onChange={(e) => setSoftCategory(e.target.value as any)}
                          className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white"
                        >
                          <option value="web-app">{isFa ? 'وب‌اپلیکیشن (Web App)' : 'Web App'}</option>
                          <option value="tool">{isFa ? 'ابزار تخصصی (Tool)' : 'Tool'}</option>
                          <option value="creative-tech">{isFa ? 'فناوری خلاق (Creative Tech)' : 'Creative Tech'}</option>
                        </select>
                      </div>

                      <div>
                        <label className="block font-bold text-stone-700 mb-1">{isFa ? 'آدرس زنده پروژه (URL):' : 'Live URL:'}</label>
                        <input
                          type="url"
                          value={softLiveUrl}
                          onChange={(e) => setSoftLiveUrl(e.target.value)}
                          placeholder="https://..."
                          className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white"
                        />
                      </div>

                      <div>
                        <label className="block font-bold text-stone-700 mb-1">{isFa ? 'لینک مخزن گیت‌هاب:' : 'GitHub URL:'}</label>
                        <input
                          type="url"
                          value={softGithubUrl}
                          onChange={(e) => setSoftGithubUrl(e.target.value)}
                          placeholder="https://github.com/..."
                          className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white"
                        />
                      </div>
                    </div>

                    <div className="flex gap-2 pt-1">
                      <button
                        type="submit"
                        className="flex-1 py-2.5 bg-stone-900 hover:bg-stone-800 text-white font-bold rounded-xl cursor-pointer transition-colors"
                      >
                        {editingSoftId ? (isFa ? 'ذخیره و انتشار' : 'Update Project') : (isFa ? 'ثبت و انتشار پروژه در سایت' : 'Add Project')}
                      </button>
                      {editingSoftId && (
                        <button
                          type="button"
                          onClick={handleCancelEditSoftware}
                          className="px-4 py-2.5 bg-stone-200 hover:bg-stone-300 text-stone-800 font-bold rounded-xl cursor-pointer"
                        >
                          {isFa ? 'انصراف' : 'Cancel'}
                        </button>
                      )}
                    </div>
                  </form>
                </div>

                {/* فهرست پروژه‌ها با امکان ویرایش، حذف و جابجایی */}
                <div className="space-y-3">
                  <div className="text-xs font-bold text-stone-800 flex justify-between">
                    <span>{isFa ? `پروژه‌های نرم‌افزاری فعال (${content.software.length} مورد):` : 'Active Projects:'}</span>
                    <span className="text-stone-400 font-normal">{isFa ? 'امکان حذف کامل، ویرایش یا تغییر اولویت' : 'Full edit/delete control'}</span>
                  </div>

                  <div className="space-y-2 max-h-72 overflow-y-auto">
                    {content.software.map((s, idx) => (
                      <div
                        key={s.id}
                        className={`p-3 bg-stone-50 hover:bg-stone-100/80 rounded-xl border transition-colors flex items-center justify-between text-xs ${
                          editingSoftId === s.id ? 'border-amber-600 bg-amber-50/40 ring-1 ring-amber-500' : 'border-stone-200'
                        }`}
                      >
                        <div className="truncate pr-2">
                          <div className="font-bold text-stone-900 flex items-center gap-2">
                            <span>{s.title}</span>
                            <span className="text-[10px] bg-stone-200 text-stone-700 px-1.5 py-0.5 rounded font-mono">
                              {s.category}
                            </span>
                          </div>
                          <div className="text-[11px] text-stone-500 truncate">{s.taglineFa}</div>
                          <div className="text-[10px] text-stone-400 font-mono mt-0.5">
                            {s.techStack.join(' · ')}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            onClick={() => handleMoveSoftware(idx, 'up')}
                            disabled={idx === 0}
                            className="p-1.5 text-stone-500 hover:text-stone-900 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleMoveSoftware(idx, 'down')}
                            disabled={idx === content.software.length - 1}
                            className="p-1.5 text-stone-500 hover:text-stone-900 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>

                          <button
                            onClick={() => handleStartEditSoftware(s)}
                            className="px-2.5 py-1 text-xs bg-white hover:bg-stone-200 border border-stone-300 text-stone-800 rounded-md flex items-center gap-1 cursor-pointer font-medium"
                          >
                            <Edit3 className="w-3.5 h-3.5 text-amber-700" />
                            <span>{isFa ? 'ویرایش' : 'Edit'}</span>
                          </button>

                          <button
                            onClick={() => handleDeleteSoftware(s.id)}
                            className="p-1.5 text-red-600 hover:bg-red-50 rounded-md cursor-pointer transition-colors"
                            title={isFa ? 'حذف این پروژه' : 'Delete'}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* ============================================================== */}
            {/* تب ۳: مدیریت سفرها و تورها (Expeditions) */}
            {/* ============================================================== */}
            {activeTab === 'expeditions' && (
              <div className="p-4 sm:p-6 space-y-6">
                <div className="p-5 bg-stone-50 rounded-2xl border border-stone-200 space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-bold text-stone-900 flex items-center gap-2">
                      <Compass className="w-4 h-4 text-amber-700" />
                      <span>{editingExpId ? (isFa ? 'ویرایش سفر انتخابی' : 'Edit Expedition') : (isFa ? 'افزودن تور یا سفر اکتشافی جدید' : 'Add New Expedition')}</span>
                    </h4>
                    {editingExpId && (
                      <button
                        onClick={handleCancelEditExpedition}
                        className="text-stone-500 hover:text-stone-800 text-xs underline cursor-pointer"
                      >
                        {isFa ? 'انصراف' : 'Cancel'}
                      </button>
                    )}
                  </div>

                  <form onSubmit={handleSaveExpedition} className="space-y-3 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="font-bold text-stone-700">{isFa ? 'عنوان سفر (فارسی):' : 'Title (FA):'}</label>

                        </div>
                        <input
                          type="text"
                          required
                          value={expTitleFa}
                          onChange={(e) => setExpTitleFa(e.target.value)}
                          placeholder="مثال: پیمایش عمیق ریگ یلان و کویر لوت"
                          className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white"
                        />
                      </div>


                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                      <div>
                        <label className="block font-bold text-stone-700 mb-1">{isFa ? 'مقصد (فارسی):' : 'Location (FA):'}</label>
                        <input
                          type="text"
                          value={expLocationFa}
                          onChange={(e) => setExpLocationFa(e.target.value)}
                          placeholder="مثال: شهداد و ریگ یلان"
                          className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white"
                        />
                      </div>

                      <div>
                        <label className="block font-bold text-stone-700 mb-1">{isFa ? 'مدت زمان:' : 'Duration:'}</label>
                        <input
                          type="text"
                          value={expDurationFa}
                          onChange={(e) => setExpDurationFa(e.target.value)}
                          placeholder="۴ روز و ۳ شب"
                          className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white"
                        />
                      </div>

                      <div>
                        <label className="block font-bold text-stone-700 mb-1">{isFa ? 'فصل مناسب:' : 'Season:'}</label>
                        <input
                          type="text"
                          value={expSeasonFa}
                          onChange={(e) => setExpSeasonFa(e.target.value)}
                          placeholder="پاییز و زمستان"
                          className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white"
                        />
                      </div>

                      <div>
                        <label className="block font-bold text-stone-700 mb-1">{isFa ? 'درجه سختی:' : 'Difficulty:'}</label>
                        <select
                          value={expDifficultyFa}
                          onChange={(e) => setExpDifficultyFa(e.target.value)}
                          className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white"
                        >
                          <option value="آسان">{isFa ? 'آسان (Easy)' : 'Easy'}</option>
                          <option value="متوسط">{isFa ? 'متوسط (Moderate)' : 'Moderate'}</option>
                          <option value="سخت و اکتشافی">{isFa ? 'سخت و ماجراجویانه (Challenging)' : 'Challenging'}</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block font-bold text-stone-700 mb-1">{isFa ? 'آدرس کاور تصویر سفر (URL یا لینک درایو):' : 'Cover Image URL:'}</label>
                      <input
                        type="url"
                        value={expImage}
                        onChange={(e) => setExpImage(e.target.value)}
                        placeholder="https://..."
                        className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="font-bold text-stone-700">{isFa ? 'شرح برنامه و مسترکلاس (فارسی):' : 'Description (FA):'}</label>

                        </div>
                        <textarea
                          rows={2}
                          value={expDescFa}
                          onChange={(e) => setExpDescFa(e.target.value)}
                          className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white resize-none"
                        />
                      </div>


                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <label className="flex items-center gap-2 cursor-pointer font-bold text-stone-800">
                        <input
                          type="checkbox"
                          checked={expBookingOpen}
                          onChange={(e) => setExpBookingOpen(e.target.checked)}
                          className="rounded text-amber-700"
                        />
                        <span>{isFa ? 'ثبت‌نام این سفر باز است' : 'Booking Open'}</span>
                      </label>

                      <div className="flex gap-2">
                        {editingExpId && (
                          <button
                            type="button"
                            onClick={handleCancelEditExpedition}
                            className="px-4 py-2 bg-stone-200 hover:bg-stone-300 text-stone-800 font-bold rounded-lg cursor-pointer"
                          >
                            {isFa ? 'انصراف' : 'Cancel'}
                          </button>
                        )}
                        <button
                          type="submit"
                          className="px-5 py-2 bg-stone-900 hover:bg-stone-800 text-white font-bold rounded-lg cursor-pointer transition-colors"
                        >
                          {editingExpId ? (isFa ? 'ذخیره و انتشار' : 'Update Expedition') : (isFa ? 'ثبت و انتشار سفر' : 'Add Expedition')}
                        </button>
                      </div>
                    </div>
                  </form>
                </div>

                <div className="space-y-3">
                  <div className="text-xs font-bold text-stone-800 flex justify-between">
                    <span>{isFa ? `سفرهای فعال (${content.expeditions.length} تور):` : 'Active Expeditions:'}</span>
                    <span className="text-stone-400 font-normal">{isFa ? 'امکان ویرایش و حذف کامل' : 'Full edit/delete control'}</span>
                  </div>

                  <div className="space-y-2 max-h-72 overflow-y-auto">
                    {content.expeditions.map((ex, idx) => (
                      <div
                        key={ex.id}
                        className={`p-3 bg-stone-50 hover:bg-stone-100/80 rounded-xl border transition-colors flex items-center justify-between text-xs ${
                          editingExpId === ex.id ? 'border-amber-600 bg-amber-50/40 ring-1 ring-amber-500' : 'border-stone-200'
                        }`}
                      >
                        <div className="flex items-center gap-3 truncate">
                          <img
                            src={getReliableImageUrl(ex.coverImage)}
                            alt=""
                            className="w-12 h-10 object-cover rounded-md bg-stone-200 shrink-0 border border-stone-300"
                            referrerPolicy="no-referrer"
                          />
                          <div className="truncate">
                            <div className="font-bold text-stone-900 flex items-center gap-2">
                              <span>{ex.titleFa}</span>
                              {ex.bookingOpen ? (
                                <span className="text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.2 rounded font-mono">
                                  ثبت‌نام فعال
                                </span>
                              ) : (
                                <span className="text-[10px] bg-stone-200 text-stone-600 px-1.5 py-0.2 rounded font-mono">
                                  تکمیل ظرفیت
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-stone-500 truncate">
                              {ex.locationFa} · {ex.durationFa} · {ex.seasonFa}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            onClick={() => handleMoveExpedition(idx, 'up')}
                            disabled={idx === 0}
                            className="p-1.5 text-stone-500 hover:text-stone-900 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleMoveExpedition(idx, 'down')}
                            disabled={idx === content.expeditions.length - 1}
                            className="p-1.5 text-stone-500 hover:text-stone-900 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>

                          <button
                            onClick={() => handleStartEditExpedition(ex)}
                            className="px-2.5 py-1 text-xs bg-white hover:bg-stone-200 border border-stone-300 text-stone-800 rounded-md flex items-center gap-1 cursor-pointer font-medium"
                          >
                            <Edit3 className="w-3.5 h-3.5 text-amber-700" />
                            <span>{isFa ? 'ویرایش' : 'Edit'}</span>
                          </button>

                          <button
                            onClick={() => handleDeleteExpedition(ex.id)}
                            className="p-1.5 text-red-600 hover:bg-red-50 rounded-md cursor-pointer transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* ============================================================== */}
            {/* تب ۴: مدیریت کتاب‌ها و مونوگراف‌ها (Books & Monographs) */}
            {/* ============================================================== */}
            {activeTab === 'books' && (
              <div className="p-4 sm:p-6 space-y-6">
                <div className="p-5 bg-stone-50 rounded-2xl border border-stone-200 space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-bold text-stone-900 flex items-center gap-2">
                      <BookOpen className="w-4 h-4 text-amber-700" />
                      <span>{editingBookId ? (isFa ? 'ویرایش مشخصات کتاب' : 'Edit Book') : (isFa ? 'افزودن کتاب یا مونوگراف جدید' : 'Add New Book')}</span>
                    </h4>
                    {editingBookId && (
                      <button
                        onClick={handleCancelEditBook}
                        className="text-stone-500 hover:text-stone-800 text-xs underline cursor-pointer"
                      >
                        {isFa ? 'انصراف' : 'Cancel'}
                      </button>
                    )}
                  </div>

                  <form onSubmit={handleSaveBook} className="space-y-3 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="font-bold text-stone-700">{isFa ? 'نام کتاب (فارسی):' : 'Book Title (FA):'}</label>

                        </div>
                        <input
                          type="text"
                          required
                          value={bookTitleFa}
                          onChange={(e) => setBookTitleFa(e.target.value)}
                          placeholder="مثال: سکوت افق‌ها"
                          className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white"
                        />
                      </div>


                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block font-bold text-stone-700 mb-1">{isFa ? 'زیرعنوان:' : 'Subtitle:'}</label>
                        <input
                          type="text"
                          value={bookSubtitleFa}
                          onChange={(e) => setBookSubtitleFa(e.target.value)}
                          placeholder="مونوگراف عکاسی چشم‌اندازهای بکر ایران"
                          className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white"
                        />
                      </div>

                      <div>
                        <label className="block font-bold text-stone-700 mb-1">{isFa ? 'وضعیت نشر:' : 'Status:'}</label>
                        <input
                          type="text"
                          value={bookStatusFa}
                          onChange={(e) => setBookStatusFa(e.target.value)}
                          placeholder="در دست نگارش / چاپ اول پاییز ۱۴۰۴"
                          className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white"
                        />
                      </div>

                      <div>
                        <label className="block font-bold text-stone-700 mb-1">{isFa ? 'تعداد صفحات و قطع:' : 'Pages & Format:'}</label>
                        <input
                          type="text"
                          value={bookPages}
                          onChange={(e) => setBookPages(e.target.value)}
                          placeholder="۲۲۰ صفحه گلاسه با جلد پارچه‌ای"
                          className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block font-bold text-stone-700 mb-1">{isFa ? 'تصویر جلد کتاب (URL):' : 'Cover Image URL:'}</label>
                      <input
                        type="url"
                        value={bookCoverImage}
                        onChange={(e) => setBookCoverImage(e.target.value)}
                        placeholder="https://..."
                        className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-bold text-stone-700">{isFa ? 'توضیحات و یادداشت مؤلف:' : 'Author Note:'}</label>

                      </div>
                      <textarea
                        rows={2}
                        value={bookDescFa}
                        onChange={(e) => setBookDescFa(e.target.value)}
                        className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white resize-none"
                      />
                    </div>

                    <div className="flex gap-2 pt-1">
                      <button
                        type="submit"
                        className="flex-1 py-2.5 bg-stone-900 hover:bg-stone-800 text-white font-bold rounded-xl cursor-pointer transition-colors"
                      >
                        {editingBookId ? (isFa ? 'ذخیره و انتشار' : 'Update Book') : (isFa ? 'ثبت کتاب جدید' : 'Add Book')}
                      </button>
                      {editingBookId && (
                        <button
                          type="button"
                          onClick={handleCancelEditBook}
                          className="px-4 py-2.5 bg-stone-200 hover:bg-stone-300 text-stone-800 font-bold rounded-xl cursor-pointer"
                        >
                          {isFa ? 'انصراف' : 'Cancel'}
                        </button>
                      )}
                    </div>
                  </form>
                </div>

                <div className="space-y-3">
                  <div className="text-xs font-bold text-stone-800 flex justify-between">
                    <span>{isFa ? `کتاب‌ها و مونوگراف‌های ثبت‌شده (${(content.books || []).length} عنوان):` : 'Books List:'}</span>
                  </div>

                  <div className="space-y-2 max-h-72 overflow-y-auto">
                    {(content.books || []).map((b) => (
                      <div
                        key={b.id}
                        className={`p-3 bg-stone-50 hover:bg-stone-100/80 rounded-xl border transition-colors flex items-center justify-between text-xs ${
                          editingBookId === b.id ? 'border-amber-600 bg-amber-50/40 ring-1 ring-amber-500' : 'border-stone-200'
                        }`}
                      >
                        <div className="flex items-center gap-3 truncate">
                          <img
                            src={getReliableImageUrl(b.coverImage)}
                            alt=""
                            className="w-10 h-12 object-cover rounded bg-stone-200 shrink-0 border border-stone-300"
                            referrerPolicy="no-referrer"
                          />
                          <div className="truncate">
                            <div className="font-bold text-stone-900">{b.titleFa}</div>
                            <div className="text-[11px] text-stone-500 truncate">{b.subtitleFa} · {b.statusFa}</div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            onClick={() => handleStartEditBook(b)}
                            className="px-2.5 py-1 text-xs bg-white hover:bg-stone-200 border border-stone-300 text-stone-800 rounded-md flex items-center gap-1 cursor-pointer font-medium"
                          >
                            <Edit3 className="w-3.5 h-3.5 text-amber-700" />
                            <span>{isFa ? 'ویرایش' : 'Edit'}</span>
                          </button>

                          <button
                            onClick={() => handleDeleteBook(b.id)}
                            className="p-1.5 text-red-600 hover:bg-red-50 rounded-md cursor-pointer transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* ============================================================== */}
            {/* تب ۵: مدیریت رزومه و سوابق (Resume & Timeline) */}
            {/* ============================================================== */}
            {activeTab === 'resume' && (
              <div className="p-4 sm:p-6 space-y-6">
                <div className="p-5 bg-stone-50 rounded-2xl border border-stone-200 space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-bold text-stone-900 flex items-center gap-2">
                      <Briefcase className="w-4 h-4 text-amber-700" />
                      <span>{editingResId ? (isFa ? 'ویرایش ردیف رزومه' : 'Edit Resume Item') : (isFa ? 'افزودن سابقه کاری، نمایشگاه یا مدرک' : 'Add Resume Item')}</span>
                    </h4>
                    {editingResId && (
                      <button
                        onClick={handleCancelEditResume}
                        className="text-stone-500 hover:text-stone-800 text-xs underline cursor-pointer"
                      >
                        {isFa ? 'انصراف' : 'Cancel'}
                      </button>
                    )}
                  </div>

                  <form onSubmit={handleSaveResume} className="space-y-3 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block font-bold text-stone-700 mb-1">{isFa ? 'بازه زمانی (مثلاً: ۱۴۰۰ - اکنون):' : 'Period:'}</label>
                        <input
                          type="text"
                          value={resPeriod}
                          onChange={(e) => setResPeriod(e.target.value)}
                          className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="font-bold text-stone-700">{isFa ? 'عنوان سمت / دستاورد:' : 'Title:'}</label>

                        </div>
                        <input
                          type="text"
                          required
                          value={resTitleFa}
                          onChange={(e) => setResTitleFa(e.target.value)}
                          placeholder="مثال: لیدر ارشد و مستندساز میدانی"
                          className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white"
                        />
                      </div>

                      <div>
                        <label className="block font-bold text-stone-700 mb-1">{isFa ? 'سازمان / گالری:' : 'Organization:'}</label>
                        <input
                          type="text"
                          value={resOrgFa}
                          onChange={(e) => setResOrgFa(e.target.value)}
                          placeholder="استودیو سینا ضرغامی"
                          className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-bold text-stone-700 mb-1">{isFa ? 'دسته سابقه:' : 'Type:'}</label>
                        <select
                          value={resType}
                          onChange={(e) => setResType(e.target.value as any)}
                          className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white"
                        >
                          <option value="experience">{isFa ? 'سوابق کاری (Experience)' : 'Experience'}</option>
                          <option value="exhibition">{isFa ? 'نمایشگاه و فستیوال (Exhibition)' : 'Exhibition'}</option>
                          <option value="education">{isFa ? 'آموزش و تدریس (Education)' : 'Education'}</option>
                          <option value="award">{isFa ? 'جوایز و افتخارات (Award)' : 'Award'}</option>
                        </select>
                      </div>


                    </div>

                    <div>
                      <label className="block font-bold text-stone-700 mb-1">{isFa ? 'توضیحات سابقه:' : 'Description:'}</label>
                      <textarea
                        rows={2}
                        value={resDescFa}
                        onChange={(e) => setResDescFa(e.target.value)}
                        className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white resize-none"
                      />
                    </div>

                    <div className="flex gap-2 pt-1">
                      <button
                        type="submit"
                        className="flex-1 py-2.5 bg-stone-900 hover:bg-stone-800 text-white font-bold rounded-xl cursor-pointer transition-colors"
                      >
                        {editingResId ? (isFa ? 'ذخیره و انتشار' : 'Update Resume') : (isFa ? 'افزودن به رزومه' : 'Add to Resume')}
                      </button>
                      {editingResId && (
                        <button
                          type="button"
                          onClick={handleCancelEditResume}
                          className="px-4 py-2.5 bg-stone-200 hover:bg-stone-300 text-stone-800 font-bold rounded-xl cursor-pointer"
                        >
                          {isFa ? 'انصراف' : 'Cancel'}
                        </button>
                      )}
                    </div>
                  </form>
                </div>

                <div className="space-y-3">
                  <div className="text-xs font-bold text-stone-800 flex justify-between">
                    <span>{isFa ? `موارد ثبت‌شده رزومه (${content.resume.length}):` : 'Resume Entries:'}</span>
                  </div>

                  <div className="space-y-2 max-h-72 overflow-y-auto">
                    {content.resume.map((r) => (
                      <div
                        key={r.id}
                        className={`p-3 bg-stone-50 hover:bg-stone-100/80 rounded-xl border transition-colors flex items-center justify-between text-xs ${
                          editingResId === r.id ? 'border-amber-600 bg-amber-50/40 ring-1 ring-amber-500' : 'border-stone-200'
                        }`}
                      >
                        <div className="truncate pr-2">
                          <div className="font-bold text-stone-900">{r.titleFa}</div>
                          <div className="text-[11px] text-stone-500 truncate">{r.organizationFa} · {r.period} ({r.type})</div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            onClick={() => handleStartEditResume(r)}
                            className="px-2.5 py-1 text-xs bg-white hover:bg-stone-200 border border-stone-300 text-stone-800 rounded-md flex items-center gap-1 cursor-pointer font-medium"
                          >
                            <Edit3 className="w-3.5 h-3.5 text-amber-700" />
                            <span>{isFa ? 'ویرایش' : 'Edit'}</span>
                          </button>

                          <button
                            onClick={() => handleDeleteResume(r.id)}
                            className="p-1.5 text-red-600 hover:bg-red-50 rounded-md cursor-pointer transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* ============================================================== */}
            {/* تب ۶: ویرایش متن‌ها، تیترهای هیرو، آمارها و راه‌های ارتباطی */}
            {/* ============================================================== */}
            {activeTab === 'texts' && (
              <form onSubmit={handleSaveTextsAndProfile} className="p-4 sm:p-6 space-y-6">
                <div className="space-y-5 text-xs">
                  {/* تیتر کوچک بالای صفحه (Kicker) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-bold text-stone-800">{isFa ? 'نشانگر بالای تیتر (فارسی):' : 'Hero Kicker (FA):'}</label>

                      </div>
                      <input
                        type="text"
                        value={profileForm.heroKickerFa}
                        onChange={(e) => setProfileForm({ ...profileForm, heroKickerFa: e.target.value })}
                        className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white"
                      />
                    </div>

                  </div>

                  {/* ۳ بخش تیتر بزرگ اصلی */}
                  <div className="p-4 bg-stone-50 rounded-xl border border-stone-200 space-y-3">
                    <div className="font-bold text-stone-900 text-xs">{isFa ? 'تیتر اصلی و بزرگ هیرو (در ۳ بخش ترکیبی):' : 'Hero Big Headline:'}</div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block font-bold text-stone-700 mb-1">{isFa ? 'شروع تیتر (مثال: روایت اصیل چشم‌اندازهای ایران،)' : 'Part 1:'}</label>
                        <input
                          type="text"
                          value={profileForm.heroHeadlineMainFa}
                          onChange={(e) => setProfileForm({ ...profileForm, heroHeadlineMainFa: e.target.value })}
                          className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-amber-800 mb-1">{isFa ? 'بخش رنگی تیتر (مثال: هنر دیدن، کاوش در طبیعت)' : 'Highlight:'}</label>
                        <input
                          type="text"
                          value={profileForm.heroHeadlineHighlightFa}
                          onChange={(e) => setProfileForm({ ...profileForm, heroHeadlineHighlightFa: e.target.value })}
                          className="w-full px-3 py-2 border border-amber-300 bg-amber-50/60 rounded-lg font-bold"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-stone-700 mb-1">{isFa ? 'پایان تیتر (مثال: و خلق فناوری.)' : 'Part 3:'}</label>
                        <input
                          type="text"
                          value={profileForm.heroHeadlineEndFa}
                          onChange={(e) => setProfileForm({ ...profileForm, heroHeadlineEndFa: e.target.value })}
                          className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white"
                        />
                      </div>
                    </div>
                  </div>

                  {/* درباره من (بیوگرافی) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <div className="flex items-center gap-2">
                          <label className="font-bold text-stone-800">{isFa ? 'متن معرفی درباره من (فارسی):' : 'About Bio (FA):'}</label>
                          <VoiceDictationButton
                            onTranscript={(t) => setProfileForm((prev) => ({ ...prev, aboutFa: (prev.aboutFa ? prev.aboutFa + ' ' + t : t) }))}
                            title={isFa ? 'دیکته صوتی بیوگرافی' : 'Dictate bio'}
                          />
                        </div>

                      </div>
                      <textarea
                        rows={3}
                        value={profileForm.aboutFa}
                        onChange={(e) => setProfileForm({ ...profileForm, aboutFa: e.target.value })}
                        className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white resize-none"
                      />
                    </div>

                  </div>

                  {/* اطلاعات تماس و شبکه‌های اجتماعی */}
                  <div className="p-4 bg-stone-50 rounded-xl border border-stone-200 space-y-3">
                    <div className="font-bold text-stone-900 text-xs">{isFa ? 'اطلاعات تماس و لینک‌های اجتماعی سینا ضرغامی:' : 'Contact & Social Links:'}</div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block font-medium text-stone-700 mb-1">{isFa ? 'ایمیل:' : 'Email:'}</label>
                        <input
                          type="email"
                          value={profileForm.email}
                          onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
                          className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-stone-700 mb-1">{isFa ? 'تلگرام (لینک یا آیدی):' : 'Telegram:'}</label>
                        <input
                          type="text"
                          value={profileForm.telegram}
                          onChange={(e) => setProfileForm({ ...profileForm, telegram: e.target.value })}
                          className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-stone-700 mb-1">{isFa ? 'اینستاگرام:' : 'Instagram:'}</label>
                        <input
                          type="text"
                          value={profileForm.instagram}
                          onChange={(e) => setProfileForm({ ...profileForm, instagram: e.target.value })}
                          className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white font-mono"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block font-medium text-stone-700 mb-1">{isFa ? 'گیت‌هاب:' : 'GitHub:'}</label>
                        <input
                          type="text"
                          value={profileForm.github}
                          onChange={(e) => setProfileForm({ ...profileForm, github: e.target.value })}
                          className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-stone-700 mb-1">{isFa ? 'لینکدین:' : 'LinkedIn:'}</label>
                        <input
                          type="text"
                          value={profileForm.linkedin}
                          onChange={(e) => setProfileForm({ ...profileForm, linkedin: e.target.value })}
                          className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-stone-700 mb-1">{isFa ? 'یوتیوب:' : 'YouTube:'}</label>
                        <input
                          type="text"
                          value={profileForm.youtube || ''}
                          onChange={(e) => setProfileForm({ ...profileForm, youtube: e.target.value })}
                          className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white font-mono"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <div>
                        <label className="block font-medium text-amber-900 font-bold mb-1">{isFa ? 'شماره تماس مستقیم و واتساپ:' : 'Direct Phone & WhatsApp:'}</label>
                        <input
                          type="text"
                          value={profileForm.phone || '09127193767'}
                          onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                          placeholder="09127193767"
                          className="w-full px-3 py-2 border border-amber-300 bg-amber-50/40 rounded-lg font-mono font-bold text-stone-900"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-stone-700 mb-1">{isFa ? 'موقعیت مکانی پیش‌فرض:' : 'Location:'}</label>
                        <input
                          type="text"
                          value={profileForm.locationFa || 'تهران و سراسر ایران'}
                          onChange={(e) => setProfileForm({ ...profileForm, locationFa: e.target.value })}
                          className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white"
                        />
                      </div>
                    </div>
                  </div>

                  {/* ۴ شاخص آماری کلیدی هیرو (KPI Cards) */}
                  <div className="p-4 bg-stone-50 rounded-xl border border-stone-200 space-y-3">
                    <div className="font-bold text-stone-900 text-xs">{isFa ? '۴ شاخص آماری کلیدی پایین بخش هیرو:' : '4 KPI Strip Numbers & Labels:'}</div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      {profileForm.stats.map((stat, sIdx) => (
                        <div key={sIdx} className="p-3 bg-white rounded-lg border border-stone-200 space-y-2">
                          <span className="text-[10px] font-bold text-amber-800">شاخص {sIdx + 1}</span>
                          <input
                            type="text"
                            value={stat.numberFa}
                            onChange={(e) => handleUpdateStat(sIdx, 'numberFa', e.target.value)}
                            placeholder="مثال: ۱۲+ سال"
                            className="w-full px-2.5 py-1.5 border border-stone-300 rounded text-xs font-bold text-stone-900"
                          />
                          <input
                            type="text"
                            value={stat.labelFa}
                            onChange={(e) => handleUpdateStat(sIdx, 'labelFa', e.target.value)}
                            placeholder="عنوان شاخص"
                            className="w-full px-2.5 py-1.5 border border-stone-300 rounded text-[11px] text-stone-600"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full py-3 bg-stone-900 hover:bg-stone-800 text-white font-bold rounded-xl cursor-pointer transition-colors shadow-sm"
                >
                  {isFa ? 'ذخیره و انتشار متون و آمار' : 'Save Texts & Profile'}
                </button>
              </form>
            )}

            {/* ============================================================== */}
            {/* تب ۷: انتشار سراسری، همگام‌سازی ابری و فایل پشتیبان */}
            {/* ============================================================== */}
            {activeTab === 'publish' && (
              <div className="p-4 sm:p-6 space-y-6 max-w-xl mx-auto">
                <div className="space-y-2">
                  <h4 className="text-base font-bold text-stone-900">
                    {isFa ? 'وضعیت انتشار و پشتیبان‌گیری' : 'Publish Status & Backup'}
                  </h4>
                  <p className="text-xs text-stone-600 leading-relaxed">
                    {isFa
                      ? 'هر تغییر را با دکمه «ذخیره و انتشار» همان بخش ثبت کن؛ نسخه‌ی زنده فوری در کلادفلر فعال می‌شود و گیت‌هاب به‌عنوان نسخه‌ی پشتیبان همگام می‌شود. این صفحه وضعیت آخرین انتشار، بازیابی پیش‌نویس محلی، فایل‌های آروان و تست اتصال را نشان می‌دهد.'
                      : 'Each section saves and publishes with its own button. This page shows status, backups and connection tests.'}
                  </p>
                </div>

                  {publishStatus && (
                    <div
                      className={`p-4 rounded-xl text-xs font-medium border ${
                        publishStatus.success
                          ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                          : 'bg-red-50 text-red-900 border-red-300'
                      }`}
                    >
                      {publishStatus.msg}
                    </div>
                  )}

                <div className="p-4 bg-amber-50 rounded-xl border border-amber-200 space-y-3 text-xs">
                  <div className="font-bold text-amber-950">
                    {isFa ? 'بازیابی محتوایی که فقط در این مرورگر مانده' : 'Recover local draft'}
                  </div>
                  <p className="text-[11px] text-amber-900 leading-relaxed">
                    {isFa
                      ? 'اگر قبلاً عکس یا متن اضافه کرده‌ای و در گوشی دیده نمی‌شود، احتمالاً نسخه در حافظه‌ی همین مرورگر مانده است. قبل از پاک‌کردن داده‌های مرورگر، این دکمه را بزن.'
                      : 'Recover content that never reached the server before clearing browser data.'}
                  </p>
                  <button
                    type="button"
                    onClick={handleRecoverLocalDraft}
                    disabled={recoveryBusy || isPublishing}
                    className="w-full py-2.5 bg-amber-700 hover:bg-amber-800 disabled:opacity-50 text-white font-bold rounded-lg cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    {recoveryBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                    <span>{isFa ? 'بازیابی و انتشار پیش‌نویس محلی' : 'Recover and publish local draft'}</span>
                  </button>
                  {recoveryMsg && <p className="text-[11px] text-amber-950">{recoveryMsg}</p>}
                  <button
                    type="button"
                    onClick={handleListArvanFiles}
                    disabled={arvanFilesBusy}
                    className="w-full py-2 bg-white hover:bg-amber-100 disabled:opacity-50 border border-amber-300 text-amber-950 font-bold rounded-lg cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    {arvanFilesBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CloudUpload className="w-4 h-4" />}
                    <span>{isFa ? 'فهرست فایل‌های ذخیره‌شده در آروان' : 'List files stored in Arvan'}</span>
                  </button>
                  {arvanFilesMsg && <p className="text-[11px] text-amber-950 break-all">{arvanFilesMsg}</p>}
                </div>

                {/* بخش دانلود و بازیابی فایل پشتیبان (Backup / Restore) */}
                <div className="p-4 bg-stone-50 rounded-xl border border-stone-200 space-y-3 text-xs">
                  <div className="font-bold text-stone-900 flex items-center gap-1.5">
                    <Download className="w-4 h-4 text-amber-700" />
                    <span>{isFa ? 'فایل پشتیبان کامل سایت (Backup):' : 'Backup & Restore:'}</span>
                  </div>
                  <p className="text-[11px] text-stone-500 leading-relaxed">
                    {isFa
                      ? 'می‌توانید در هر زمان یک نسخه پشتیبان آفلاین از تمام متون، لینک‌ها و آثار دانلود کنید یا در صورت نیاز فایل پشتیبان قبلی را بازیابی نمایید.'
                      : 'Download or restore complete JSON backup.'}
                  </p>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => exportSiteContentToJson(content)}
                      className="flex-1 py-2 bg-white hover:bg-stone-100 border border-stone-300 text-stone-800 font-bold rounded-lg cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{isFa ? 'دانلود نسخه پشتیبان (JSON)' : 'Download Backup'}</span>
                    </button>

                    <input
                      ref={backupInputRef}
                      type="file"
                      accept=".json"
                      onChange={handleImportBackup}
                      className="hidden"
                    />

                    <button
                      type="button"
                      onClick={() => backupInputRef.current?.click()}
                      className="flex-1 py-2 bg-white hover:bg-stone-100 border border-stone-300 text-stone-800 font-bold rounded-lg cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{isFa ? 'بازیابی از فایل (Restore)' : 'Restore Backup'}</span>
                    </button>
                  </div>
                </div>

                {/* وضعیت اتصال، مخزن و تست شبکه */}
                <div className="p-4 bg-stone-50 rounded-xl border border-stone-200 text-xs space-y-3.5 text-stone-700">
                  <div className="flex items-center justify-between">
                    <div className="font-bold flex items-center gap-2 text-stone-900">
                      <Github className="w-4 h-4 text-stone-900" />
                      <span>
                        {isFa ? 'مخزن گیت‌هاب (szarghami/sinazarghami.ir)' : 'GitHub Repository'}
                      </span>
                    </div>
                    <a
                      href="https://github.com/szarghami/sinazarghami.ir"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] text-amber-800 hover:underline flex items-center gap-1"
                    >
                      <span>{isFa ? 'مشاهده در گیت‌هاب' : 'View on GitHub'}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>

                  <p className="text-[11px] text-stone-600 leading-relaxed">
                    {isFa
                      ? 'اعتبارنامه گیت‌هاب فقط در Cloudflare به‌صورت Secret تنظیم می‌شود. ارسال‌ها به‌صورت تکه‌های کوچک انجام می‌شود تا شبکه‌های ناپایدار وسط کار اتصال را قطع نکنند.'
                      : 'GitHub credentials live in Cloudflare Secrets. Writes are sent in small chunks so unstable networks cannot drop the connection mid-transfer.'}
                  </p>

                  <div className="pt-3 border-t border-stone-200 space-y-2">
                    <div className="font-bold text-stone-900 flex items-center gap-1.5">
                      <RefreshCw className="w-3.5 h-3.5 text-amber-700" />
                      <span>{isFa ? 'تست اتصال و اندازه مجاز ارسال' : 'Connection Test'}</span>
                    </div>
                    <p className="text-[11px] text-stone-600 leading-relaxed">
                      {isFa
                        ? 'اگر انتشار یا آپلود شکست خورد، این تست را بزن. نتیجه نشان می‌دهد شبکه‌ات تا چه حجمی را عبور می‌دهد.'
                        : 'Run this if publishing fails. It reports the largest payload your network allows.'}
                    </p>
                    <button
                      type="button"
                      onClick={handleProbeConnection}
                      disabled={isProbing}
                      className="px-4 py-2 bg-white hover:bg-stone-100 disabled:bg-stone-200 border border-stone-300 text-stone-800 font-bold rounded-lg cursor-pointer flex items-center gap-1.5 transition-colors"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isProbing ? 'animate-spin' : ''}`} />
                      <span>{isProbing ? (isFa ? 'در حال تست...' : 'Testing...') : (isFa ? 'اجرای تست اتصال' : 'Run Test')}</span>
                    </button>

                    {probeChannels && (
                      <div className="rounded-lg border border-stone-200 bg-white divide-y divide-stone-100 overflow-hidden">
                        {probeChannels.map((channel) => (
                          <div
                            key={channel.mode}
                            className="flex items-center justify-between px-3 py-1.5 gap-2"
                          >
                            <span className="text-[11px] text-stone-600">
                              {TRANSPORT_MODE_LABELS[channel.mode]}
                            </span>
                            {channel.ok ? (
                              <span className="text-[11px] font-bold text-emerald-700">
                                سالم ({channel.elapsedMs}ms)
                              </span>
                            ) : (
                              <span className="text-[11px] font-bold text-red-600">
                                {channel.status === 0 ? 'قطع شد' : `خطا ${channel.status}`}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {probeSteps && probeSteps.length > 0 && (
                      <div className="rounded-lg border border-stone-200 bg-white divide-y divide-stone-100 overflow-hidden">
                        {probeSteps.map((step) => (
                          <div key={step.bytes} className="flex items-center justify-between px-3 py-1.5">
                            <span className="font-mono text-[11px] text-stone-600">
                              {Math.round(step.bytes / 1024)} KB
                            </span>
                            <span
                              className={`text-[11px] font-bold ${
                                step.ok ? 'text-emerald-700' : 'text-red-600'
                              }`}
                            >
                              {step.ok
                                ? `سالم (${step.elapsedMs}ms)`
                                : step.status === 0
                                ? 'قطع شد'
                                : `خطا ${step.status}`}
                            </span>
                          </div>
                        ))}
                        <div className="px-3 py-2 bg-stone-50 text-[11px] text-stone-600">
                          {isFa ? 'کولو:' : 'Colo:'}{' '}
                          <span className="font-mono">{probeColo || '-'}</span>
                          {' · '}
                          {isFa ? 'کانال:' : 'Channel:'}{' '}
                          <span className="font-mono">{TRANSPORT_MODE_LABELS[activeMode]}</span>
                          {' · '}
                          {isFa ? 'اندازه تکه فعلی:' : 'Chunk:'}{' '}
                          <span className="font-mono">{Math.round(activeChunkSize / 1024)} KB</span>
                        </div>
                      </div>
                    )}

                    {serverChecks && (
                      <div className="rounded-lg border border-stone-200 bg-white divide-y divide-stone-100 overflow-hidden">
                        <div className="px-3 py-2 bg-stone-50 text-[11px] font-bold text-stone-700">
                          {isFa ? 'وضعیت تنظیمات سرور' : 'Server configuration'}
                        </div>
                        {[
                          {
                            label: isFa ? 'کلید امنیتی نشست (ADMIN_SESSION_SECRET)' : 'Session secret',
                            value: serverChecks.sessionSecret,
                          },
                          {
                            label: isFa ? 'رمز اولیه (ADMIN_INITIAL_PASSCODE)' : 'Initial passcode',
                            value: serverChecks.initialPasscode,
                          },
                          {
                            label: isFa ? 'فضای ذخیره‌سازی (KV)' : 'KV storage',
                            value: serverChecks.kv.bound && serverChecks.kv.ok !== false,
                          },
                          {
                            label: isFa
                              ? 'توکن گیت‌هاب و اجازه‌ی نوشتن'
                              : 'GitHub token & write access',
                            value:
                              serverChecks.github.configured &&
                              serverChecks.github.read !== false &&
                              serverChecks.github.canPush !== false,
                          },
                          {
                            label: isFa ? 'کلید هوش مصنوعی (Gemini)' : 'Gemini key',
                            value: serverChecks.gemini,
                          },
                          {
                            label: isFa ? 'ربات تلگرام' : 'Telegram bot',
                            value: serverChecks.telegram,
                          },
                          {
                            label: isFa ? 'فضای ابری آروان' : 'Arvan object storage',
                            value:
                              Boolean(serverChecks.arvan?.configured) &&
                              serverChecks.arvan?.readable !== false,
                          },
                        ].map((row) => (
                          <div key={row.label} className="flex items-center justify-between px-3 py-1.5 gap-2">
                            <span className="text-[11px] text-stone-600">{row.label}</span>
                            {row.value ? (
                              <span className="text-[11px] font-bold text-emerald-700 flex items-center gap-1">
                                <Check className="w-3 h-3" />
                                {isFa ? 'تنظیم شده' : 'OK'}
                              </span>
                            ) : (
                              <span className="text-[11px] font-bold text-red-600 flex items-center gap-1">
                                <X className="w-3 h-3" />
                                {isFa ? 'تنظیم نشده' : 'Missing'}
                              </span>
                            )}
                          </div>
                        ))}
                        {serverChecks.passcodeChanged && (
                          <div className="px-3 py-2 text-[11px] text-amber-800 bg-amber-50">
                            {isFa
                              ? 'رمز ورود قبلاً تغییر کرده است؛ رمز اولیه دیگر کار نمی‌کند و باید رمز جدید را بزنی.'
                              : 'Passcode was changed before; the initial passcode no longer works.'}
                          </div>
                        )}
                        {!serverChecks.kv.bound && (
                          <div className="px-3 py-2 text-[11px] text-red-700 bg-red-50">
                            {isFa
                              ? 'KV وصل نیست: در Cloudflare، بخش Pages ← Settings ← Bindings یک KV با نام متغیر ADMIN_KV اضافه کن.'
                              : 'KV not bound: add a KV binding named ADMIN_KV.'}
                          </div>
                        )}
                        {serverChecks.github.canPush === false && (
                          <div className="px-3 py-2 text-[11px] text-red-700 bg-red-50">
                            {isFa
                              ? 'توکن گیت‌هاب فقط خواندنی است یا دسترسی Contents:write ندارد. انتشار زنده از KV کار می‌کند ولی نسخه‌ی پشتیبان گیت‌هاب به‌روز نمی‌شود.'
                              : 'GitHub token cannot push. Live KV publishing still works, but the backup commit will stay pending.'}
                          </div>
                        )}
                        {serverChecks.github.writeError && (
                          <div className="px-3 py-2 text-[11px] text-red-700 bg-red-50 break-all">
                            {serverChecks.github.writeError}
                          </div>
                        )}
                        {serverChecks.arvan?.configured && serverChecks.arvan.readable === false && (
                          <div className="px-3 py-2 text-[11px] text-amber-800 bg-amber-50">
                            {isFa
                              ? `خواندن مستقیم آروان ناموفق است${serverChecks.arvan.status ? ` (${serverChecks.arvan.status})` : ''}؛ نمایش تصاویر از مسیر پروکسی سایت انجام می‌شود.`
                              : 'Direct Arvan reads failed; images will use the site proxy.'}
                          </div>
                        )}
                        {serverChecks.arvan?.configured && (
                          <div className="px-3 py-2 space-y-2">
                            <p className="text-[11px] text-stone-500">
                              {isFa
                                ? 'اگر عکسی در سایت بالا نمی‌آید، این دکمه دسترسی عمومی فایل‌های قبلی را اصلاح می‌کند.'
                                : 'If an image is missing on the site, this fixes public access for older files.'}
                            </p>
                            <button
                              type="button"
                              onClick={handleFixArvanAcl}
                              disabled={arvanAclBusy}
                              className="w-full px-3 py-2 rounded-lg bg-stone-900 text-white text-[11px] font-bold hover:bg-stone-800 disabled:opacity-50 transition-colors"
                            >
                              {arvanAclBusy
                                ? isFa
                                  ? 'در حال اصلاح...'
                                  : 'Fixing...'
                                : isFa
                                  ? 'اصلاح دسترسی فایل‌های آروان'
                                  : 'Fix Arvan file permissions'}
                            </button>
                            {arvanAclMsg && (
                              <p className="text-[11px] text-stone-600">{arvanAclMsg}</p>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* ============================================================== */}
            {/* تب ۸: امنیت، رمز ورود و اتصال تلگرام */}
            {/* ============================================================== */}
            {activeTab === 'security' && (
              <div className="p-4 sm:p-8 space-y-6 max-w-md mx-auto">
                <div className="space-y-2">
                  <h4 className="text-base font-bold text-stone-900">
                    {isFa ? 'تغییر رمز عبور استودیو' : 'Change Password'}
                  </h4>
                  <p className="text-xs text-stone-600 leading-relaxed">
                    {isFa
                      ? 'رمز جدید حداقل ۸ نویسه‌ای انتخاب کنید. رمز در مرورگر ذخیره یا از سرور بازیابی نمی‌شود.'
                      : 'Choose a password with at least 8 characters. It is never stored in browser storage or retrievable from the server.'}
                  </p>
                </div>

                <div className="space-y-3">
                  <input
                    type="password"
                    placeholder={isFa ? 'رمز عبور جدید (حداقل ۸ نویسه)' : 'New password (8+ characters)'}
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value)}
                    className="w-full px-4 py-2.5 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-600 font-mono"
                  />
                  <button
                    onClick={async () => {
                      if (newPin.trim().length >= 8) {
                        const updated = await updateAdminPasscode(newPin.trim());
                        if (!updated) {
                          notify(isFa ? 'ذخیره رمز ناموفق بود؛ ورود مدیر یا اتصال سرور را بررسی کنید.' : 'Password update failed. Check your admin session and server connection.');
                          return;
                        }
                        notify(isFa ? 'رمز جدید به‌صورت امن ذخیره شد.' : 'Password updated securely.');
                        setNewPin('');
                      } else {
                        notify(isFa ? 'رمز باید حداقل ۸ نویسه باشد.' : 'Password must be at least 8 characters.');
                      }
                    }}
                    className="w-full py-2.5 bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold rounded-lg cursor-pointer transition-colors"
                  >
                    {isFa ? 'ذخیره امن رمز جدید' : 'Save new password securely'}
                  </button>
                </div>

                {/* تست اتصال ربات تلگرام */}
                <div className="pt-4 border-t border-stone-200 space-y-3">
                  <div className="text-xs font-bold text-stone-900 flex items-center gap-1.5">
                    <Send className="w-3.5 h-3.5 text-sky-600" />
                    <span>{isFa ? 'وضعیت ربات تلگرام شخصی سینا ضرغامی:' : 'Telegram Bot Integration:'}</span>
                  </div>
                  <div className="text-[11px] text-stone-500 space-y-1">
                    <div>ربات: <code className="bg-stone-100 px-1 py-0.5 rounded font-mono">@ai_Agent_for_sina_bot</code></div>
                    <div>چت آیدی: <code className="bg-stone-100 px-1 py-0.5 rounded font-mono">86050350 (@sina_zarghami)</code></div>
                  </div>

                  <button
                    type="button"
                    onClick={handleTestTelegram}
                    className="w-full py-2 bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200 text-xs font-medium rounded-lg cursor-pointer transition-colors flex items-center justify-center gap-1.5"
                  >
                    <Send className="w-3 h-3 text-sky-600" />
                    <span>{isFa ? 'ارسال پیام تست به تلگرام من' : 'Send Test Notification'}</span>
                  </button>

                  {telegramTestStatus && (
                    <div className="p-2.5 bg-sky-50 text-sky-900 rounded-lg text-xs font-medium border border-sky-200">
                      {telegramTestStatus}
                    </div>
                  )}
                </div>
              </div>
            )}
{activeTab === 'vehicle_log' && (
              <div className="p-4 sm:p-6 space-y-6 max-w-5xl mx-auto w-full">
                <div>
                  <h3 className="text-lg font-bold text-stone-900">{isFa ? 'دفترچه تعمیرات خودروی شخصی' : 'Personal vehicle maintenance log'}</h3>
                  <p className="text-xs text-stone-500 mt-1">{isFa ? 'اطلاعات فقط در حافظه محلی همین مرورگر ذخیره می‌شود و در سایت منتشر نمی‌شود.' : 'Records stay in this browser’s local storage and are not published to the website.'}</p>
                </div>
                <form className="bg-stone-50 border border-stone-200 rounded-2xl p-4 sm:p-5 space-y-4" onSubmit={(event) => {
                  event.preventDefault();
                  if (!vehicleEntry.date || !vehicleEntry.odometer || !vehicleEntry.operation.trim()) return;
                  saveVehicleEntries([{ ...vehicleEntry, id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}` }, ...vehicleEntries]);
                  setVehicleEntry({ ...emptyVehicleEntry, date: new Date().toISOString().slice(0, 10) });
                }}>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    <label className="text-xs text-stone-700 space-y-1"><span>{isFa ? 'تاریخ دقیق' : 'Date'} *</span><input required type="date" value={vehicleEntry.date} onChange={e => setVehicleEntry({ ...vehicleEntry, date: e.target.value })} className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm" /></label>
                    <label className="text-xs text-stone-700 space-y-1"><span>{isFa ? 'کارکرد کیلومترشمار' : 'Odometer (km)'} *</span><input required inputMode="numeric" value={vehicleEntry.odometer} onChange={e => setVehicleEntry({ ...vehicleEntry, odometer: e.target.value })} className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm" /></label>
                    <label className="text-xs text-stone-700 space-y-1"><span>{isFa ? 'دسته‌بندی' : 'Category'}</span><select value={vehicleEntry.category} onChange={e => setVehicleEntry({ ...vehicleEntry, category: e.target.value as VehicleRepairEntry['category'] })} className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"><option value="PM">{isFa ? 'پیشگیرانه (PM)' : 'Preventive (PM)'}</option><option value="Corrective">{isFa ? 'خرابی / تعمیر غیرمنتظره' : 'Corrective'}</option><option value="Upgrade">{isFa ? 'ارتقا' : 'Upgrade'}</option></select></label>
                    <label className="text-xs text-stone-700 space-y-1"><span>{isFa ? 'سیستم درگیر' : 'System'}</span><select value={vehicleEntry.system} onChange={e => setVehicleEntry({ ...vehicleEntry, system: e.target.value })} className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm">{['پیشرانه', 'تعلیق', 'ترمز', 'انتقال قدرت', 'برق و الکترونیک', 'خنک‌کاری', 'بدنه', 'تهویه', 'سایر'].map(x => <option key={x} value={x}>{isFa ? x : ({ 'پیشرانه': 'Engine', 'تعلیق': 'Suspension', 'ترمز': 'Brakes', 'انتقال قدرت': 'Drivetrain', 'برق و الکترونیک': 'Electrical & electronics', 'خنک‌کاری': 'Cooling', 'بدنه': 'Body', 'تهویه': 'Air conditioning', 'سایر': 'Other' } as Record<string, string>)[x]}</option>)}</select></label>
                    <label className="text-xs text-stone-700 space-y-1 sm:col-span-2"><span>{isFa ? 'شرح عملیات' : 'Work performed'} *</span><input required value={vehicleEntry.operation} onChange={e => setVehicleEntry({ ...vehicleEntry, operation: e.target.value })} placeholder={isFa ? 'مثلاً تعویض لنت جلو' : 'e.g. front brake pad replacement'} className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm" /></label>
                    {([
                      ['brand', isFa ? 'برند قطعه' : 'Part brand'], ['partNumber', isFa ? 'پارت‌نامبر دقیق (OEM)' : 'OEM part number'], ['country', isFa ? 'کشور سازنده' : 'Country of manufacture'], ['serialNumber', isFa ? 'شماره سریال' : 'Serial number'], ['adhesive', isFa ? 'نوع چسب / گریس مصرفی' : 'Adhesive / grease used'], ['lubricant', isFa ? 'مشخصات دقیق روانکار' : 'Lubricant specification'], ['supplier', isFa ? 'فروشگاه / تأمین‌کننده' : 'Supplier'], ['invoice', isFa ? 'شماره فاکتور' : 'Invoice number'], ['price', isFa ? 'قیمت قطعه' : 'Part price'], ['nextService', isFa ? 'موعد یا کیلومتر سرویس بعدی' : 'Next service date / km'],
                    ] as const).map(([key, label]) => <label key={key} className="text-xs text-stone-700 space-y-1"><span>{label}</span><input value={vehicleEntry[key]} onChange={e => setVehicleEntry({ ...vehicleEntry, [key]: e.target.value })} className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm" /></label>)}
                    <label className="text-xs text-stone-700 space-y-1 sm:col-span-2 lg:col-span-3"><span>{isFa ? 'یادداشت فنی کارگاهی' : 'Workshop notes'}</span><textarea rows={2} value={vehicleEntry.notes} onChange={e => setVehicleEntry({ ...vehicleEntry, notes: e.target.value })} className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm resize-y" /></label>
                  </div>
                  <div className="flex items-center gap-3"><button type="submit" className="px-4 py-2 bg-stone-900 hover:bg-stone-800 text-white text-sm font-semibold rounded-lg">{isFa ? 'ثبت در دفترچه' : 'Save record'}</button>{vehicleLogMessage && <span role="status" className="text-xs text-red-700">{vehicleLogMessage}</span>}</div>
                </form>
                <div className="space-y-3">
                  {vehicleEntries.length === 0 && <p className="text-sm text-stone-500 text-center py-8">{isFa ? 'هنوز سابقه‌ای ثبت نشده است.' : 'No records yet.'}</p>}
                  {vehicleEntries.map(entry => <article key={entry.id} className="border border-stone-200 rounded-xl p-4 bg-white">
                    <div className="flex justify-between items-start gap-3"><div><h4 className="font-bold text-stone-900">{entry.operation}</h4><p className="text-xs text-stone-500 mt-1">{entry.date} · {entry.odometer} {isFa ? 'کیلومتر' : 'km'} · {entry.system} · {isFa ? ({ PM: 'پیشگیرانه', Corrective: 'تعمیر غیرمنتظره', Upgrade: 'ارتقا' } as const)[entry.category] : entry.category}</p></div><button type="button" onClick={() => saveVehicleEntries(vehicleEntries.filter(item => item.id !== entry.id))} aria-label={isFa ? 'حذف سابقه' : 'Delete record'} className="p-2 text-red-700 hover:bg-red-50 rounded-lg"><Trash2 className="w-4 h-4" /></button></div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 mt-3 text-xs text-stone-600">{([['brand', isFa ? 'برند' : 'Brand'], ['partNumber', isFa ? 'پارت‌نامبر' : 'Part no.'], ['country', isFa ? 'کشور سازنده' : 'Origin'], ['serialNumber', isFa ? 'سریال' : 'Serial'], ['adhesive', isFa ? 'چسب/گریس' : 'Adhesive/grease'], ['lubricant', isFa ? 'روانکار' : 'Lubricant'], ['supplier', isFa ? 'تأمین‌کننده' : 'Supplier'], ['invoice', isFa ? 'فاکتور' : 'Invoice'], ['price', isFa ? 'قیمت' : 'Price'], ['nextService', isFa ? 'سرویس بعدی' : 'Next service'], ['notes', isFa ? 'یادداشت' : 'Notes']] as const).filter(([key]) => entry[key]).map(([key, label]) => <p key={key}><span className="font-semibold">{label}:</span> {entry[key]}</p>)}</div>
                  </article>)}
                </div>
              </div>
            )}          </div>
        )}
      </div>
      <ToastHost toast={toast} onDismiss={dismiss} />
    </div>
  );
};
