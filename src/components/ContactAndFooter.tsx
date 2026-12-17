import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Hammer,
  ImagePlus,
  Loader2,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Send,
  Trash2,
} from 'lucide-react';
import { BUSINESS_CONFIG } from '../config/business';
import { submitQuote, VIBER_PHONE } from '../services/api';
import {
  buildGmailComposeUrl,
  buildMailtoUrl,
  buildWhatsAppUrl,
  formatQuoteEmailContent,
  type OrderDispatchResult,
} from '../services/orderEmailService';
import {
  compressImageToWebp,
  validateQuoteForm,
  type ValidationErrors,
} from '../utils/storeLogic';
import { SectionEyebrow, SquareDot } from './SectionUI';

interface ContactAndFooterProps {
  quoteNameInputRef: React.RefObject<HTMLInputElement | null>;
  prefillMaterialsRequest?: { text: string; nonce: number } | null;
  onNavigateHome?: () => void;
  onNavigateStore?: () => void;
  onNavigateOwnProduction?: () => void;
  onNavigateCategories?: () => void;
  onNavigateAdmin?: () => void;
}

interface QuoteSubmissionState extends OrderDispatchResult {
  hasPhoto: boolean;
  photoUrl: string;
  viberUrl: string;
}

const MAX_RAW_PHOTO_BYTES = 12 * 1024 * 1024; // 12 MB pre-compression limit

function formatFileSizeKb(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ContactAndFooter({
  quoteNameInputRef,
  prefillMaterialsRequest,
  onNavigateHome,
  onNavigateStore,
  onNavigateOwnProduction,
  onNavigateCategories,
  onNavigateAdmin,
}: ContactAndFooterProps) {
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [deliveryPlace, setDeliveryPlace] = useState('');
  const [materialsList, setMaterialsList] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [errors, setErrors] = useState<
    ValidationErrors<'fullName' | 'phone' | 'email' | 'materialsList'>
  >({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [quoteResult, setQuoteResult] = useState<QuoteSubmissionState | null>(null);
  const [copied, setCopied] = useState(false);

  // Materials list photo upload state
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const [photoBlob, setPhotoBlob] = useState<Blob | null>(null);
  const [photoFileName, setPhotoFileName] = useState('');
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState('');
  const [photoPreparing, setPhotoPreparing] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [isDraggingPhoto, setIsDraggingPhoto] = useState(false);

  useEffect(() => {
    return () => {
      if (photoPreviewUrl) {
        URL.revokeObjectURL(photoPreviewUrl);
      }
    };
  }, [photoPreviewUrl]);

  useEffect(() => {
    if (!prefillMaterialsRequest?.text) return;
    setQuoteResult(null);
    setSubmitError(null);
    setMaterialsList(prefillMaterialsRequest.text);
    setErrors((prev) => ({ ...prev, materialsList: undefined }));
  }, [prefillMaterialsRequest]);

  const clearSelectedPhoto = () => {
    if (photoPreviewUrl) {
      URL.revokeObjectURL(photoPreviewUrl);
    }
    setPhotoBlob(null);
    setPhotoFileName('');
    setPhotoPreviewUrl('');
    setPhotoError(null);
    if (photoInputRef.current) {
      photoInputRef.current.value = '';
    }
  };

  const processSelectedPhoto = async (file: File) => {
    setPhotoError(null);
    setSubmitError(null);

    const isImageMime = file.type.startsWith('image/');
    const isImageExt = /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name);
    if (!isImageMime && !isImageExt) {
      setPhotoError('Дозволени се само фотографии (JPG, PNG, WebP).');
      return;
    }

    if (file.size > MAX_RAW_PHOTO_BYTES) {
      setPhotoError('Фотографијата е преголема. Изберете слика до 12 MB.');
      return;
    }

    setPhotoPreparing(true);
    try {
      let preparedBlob: Blob = file;
      let preparedName = file.name || 'lista-materijali.webp';
      try {
        // Higher resolution (1400px) so handwritten material lists remain crisp and legible
        const webp = await compressImageToWebp(file, 1400, 0.85);
        preparedBlob = webp;
        const baseName = file.name.replace(/\.[^.]+$/, '') || 'lista-materijali';
        preparedName = `${baseName}.webp`;
      } catch {
        // Fallback to raw image if browser cannot Canvas-encode WebP
        if (file.size > 4.5 * 1024 * 1024) {
          throw new Error(
            'Не можеше да се оптимизира фотографијата. Обидете се со JPG или PNG до 4 MB.'
          );
        }
      }

      const nextPreviewUrl = URL.createObjectURL(preparedBlob);
      setPhotoPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return nextPreviewUrl;
      });
      setPhotoBlob(preparedBlob);
      setPhotoFileName(preparedName);
      setErrors((prev) => {
        if (!prev.materialsList) return prev;
        const copy = { ...prev };
        delete copy.materialsList;
        return copy;
      });
    } catch (err) {
      setPhotoError(
        err instanceof Error
          ? err.message
          : 'Грешка при обработка на фотографијата. Обидете се повторно.'
      );
    } finally {
      setPhotoPreparing(false);
      if (photoInputRef.current) {
        photoInputRef.current.value = '';
      }
    }
  };

  const handlePhotoInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void processSelectedPhoto(file);
    }
  };

  const handlePhotoDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingPhoto(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processSelectedPhoto(file);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    const hasPhoto = Boolean(photoBlob);
    const nextErrors = validateQuoteForm({
      fullName,
      phone,
      email,
      deliveryPlace,
      materialsList,
      hasPhoto,
    });
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      const apiRes = await submitQuote({
        customer_name: fullName,
        phone,
        email,
        delivery_place: deliveryPlace,
        materials_list: materialsList,
        website_url: honeypot,
        photo: photoBlob,
        photoFileName: photoFileName || 'lista-materijali.webp',
      });

      const now = new Date();
      const recipientEmail = BUSINESS_CONFIG.orderEmail;
      const { subject, body } = formatQuoteEmailContent(
        apiRes.reference,
        {
          fullName,
          phone,
          email,
          deliveryPlace,
          materialsList,
          hasPhoto: apiRes.hasPhoto,
        },
        now
      );

      const viberNum = VIBER_PHONE.replace(/^\+/, '');
      const viberUrl = `viber://chat?number=${encodeURIComponent(viberNum)}&text=${encodeURIComponent(body)}`;

      setQuoteResult({
        reference: apiRes.reference,
        recipientEmail,
        subject,
        plainTextSummary: body,
        gmailComposeUrl: buildGmailComposeUrl(recipientEmail, subject, body),
        mailtoUrl: buildMailtoUrl(recipientEmail, subject, body),
        whatsappUrl: buildWhatsAppUrl(body),
        viberUrl,
        dispatchedViaServer: true,
        timestampIso: now.toISOString(),
        hasPhoto: apiRes.hasPhoto,
        photoUrl: apiRes.photoUrl,
      });

      setFullName('');
      setPhone('');
      setEmail('');
      setDeliveryPlace('');
      setMaterialsList('');
      clearSelectedPhoto();
      setErrors({});
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Настана грешка при испраќање на барањето. Обидете се повторно.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyQuote = async () => {
    if (!quoteResult) return;
    try {
      await navigator.clipboard.writeText(quoteResult.plainTextSummary);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Ignore clipboard restriction
    }
  };

  return (
    <>
      <section
        id="kontakt"
        aria-labelledby="contact-heading"
        className="scroll-mt-20 relative py-20 lg:py-24 bg-[#0A0908] overflow-hidden"
      >
        {/* Subtle Warm Orange Top Radial Glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-[780px] h-[280px] rounded-full bg-[#F26522]/10 blur-[110px]"
        />

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          {/* Centered Header */}
          <div className="text-center max-w-3xl mx-auto mb-12">
            <SectionEyebrow label="КОНТАКТ" centered />
            <h2
              id="contact-heading"
              className="mt-3 font-display text-4xl sm:text-5xl lg:text-[56px] font-bold uppercase tracking-tight leading-[0.98] text-balance"
            >
              <span className="text-white">ДА ГО ЗАПОЧНЕМЕ </span>
              <span className="text-[#F26522]">
                ВАШИОТ ПРОЕКТ
                <SquareDot color="orange" />
              </span>
            </h2>
            <p className="mt-4 text-sm sm:text-base text-[#9B958F]">
              Јавете се или нè посетете во магацинот. Подготвени сме со понуда уште истиот
              ден.
            </p>
          </div>

          {/* 4-Column Clickable Contact Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-10">
            {/* Phone */}
            <a
              href={BUSINESS_CONFIG.primaryPhoneHref}
              className="group rounded-xl bg-[#141210] border border-[#262320] hover:border-[#F26522] transition-colors p-5 flex flex-col justify-between"
            >
              <div className="flex items-center justify-between mb-4">
                <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#9B958F]">
                  ТЕЛЕФОН
                </span>
                <Phone className="w-4 h-4 text-[#F26522]" aria-hidden="true" />
              </div>
              <div>
                <div className="font-display text-xl font-bold text-white group-hover:text-[#F26522] transition-colors tabular-nums">
                  {BUSINESS_CONFIG.primaryPhone}
                </div>
                <div className="text-xs text-[#9B958F] mt-1 tabular-nums">
                  Магацин: {BUSINESS_CONFIG.secondaryPhone}
                </div>
              </div>
            </a>

            {/* Location */}
            <a
              href={BUSINESS_CONFIG.mapsExternalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="group rounded-xl bg-[#141210] border border-[#262320] hover:border-[#F26522] transition-colors p-5 flex flex-col justify-between"
            >
              <div className="flex items-center justify-between mb-4">
                <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#9B958F]">
                  ЛОКАЦИЈА
                </span>
                <MapPin className="w-4 h-4 text-[#F26522]" aria-hidden="true" />
              </div>
              <div>
                <div className="font-display text-lg font-bold text-white group-hover:text-[#F26522] transition-colors leading-snug">
                  {BUSINESS_CONFIG.cityCountry}
                </div>
                <div className="text-xs text-[#9B958F] mt-1">
                  {BUSINESS_CONFIG.address}
                </div>
              </div>
            </a>

            {/* Hours */}
            <div className="rounded-xl bg-[#141210] border border-[#262320] p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between mb-4">
                <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#9B958F]">
                  РАБОТНО ВРЕМЕ
                </span>
                <Clock className="w-4 h-4 text-[#F26522]" aria-hidden="true" />
              </div>
              <div className="space-y-1 text-xs tabular-nums">
                <div className="flex justify-between text-white font-semibold">
                  <span>Пон – Пет</span>
                  <span>07:00 – 17:00</span>
                </div>
                <div className="flex justify-between text-[#C8C2BC]">
                  <span>Сабота</span>
                  <span>07:00 – 13:00</span>
                </div>
                <div className="flex justify-between text-[#9B958F]">
                  <span>Недела</span>
                  <span>Затворено</span>
                </div>
              </div>
            </div>

            {/* Email */}
            <a
              href={`mailto:${BUSINESS_CONFIG.orderEmail}`}
              className="group rounded-xl bg-[#141210] border border-[#262320] hover:border-[#F26522] transition-colors p-5 flex flex-col justify-between"
            >
              <div className="flex items-center justify-between mb-4">
                <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#9B958F]">
                  Е-ПОШТА
                </span>
                <Mail className="w-4 h-4 text-[#F26522]" aria-hidden="true" />
              </div>
              <div>
                <div className="font-display text-lg font-bold text-white group-hover:text-[#F26522] transition-colors break-all">
                  {BUSINESS_CONFIG.displayEmail}
                </div>
                <div className="text-xs text-[#9B958F] mt-1 break-all">
                  Нарачки: {BUSINESS_CONFIG.orderEmail}
                </div>
              </div>
            </a>
          </div>

          {/* Bottom 2-Column Split: Quote Form + Embedded Google Maps */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Left Card: Material Quote Form */}
            <div className="lg:col-span-6 rounded-xl bg-[#141210] border border-[#262320] p-6 sm:p-8 flex flex-col justify-between">
              <div>
                <SectionEyebrow label="БАРАЊЕ ЗА ПОНУДА" />
                <h3 className="mt-2.5 font-display text-2xl sm:text-3xl font-bold uppercase tracking-tight text-white">
                  ИСПРАТЕТЕ ЛИСТА НА МАТЕРИЈАЛИ
                </h3>
                <p className="mt-1.5 text-sm text-[#9B958F]">
                  Наведете ги потребните блокови, количини или материјали — или прикачете
                  фотографија од напишана листа и нашиот тим ќе ви подготви точна понуда
                  истиот ден.
                </p>
              </div>

              {quoteResult ? (
                <div
                  data-testid="quote-confirmation"
                  className="mt-6 space-y-4"
                >
                  <div className="p-5 rounded-lg bg-[#162218] border border-[#2C5E36]">
                    <div className="flex items-start gap-3">
                      <CheckCircle2
                        className="w-6 h-6 text-[#6EE787] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <h4 className="font-display text-xl font-bold uppercase text-white">
                          БАРАЊЕТО ЗА ПОНУДА Е УСПЕШНО ИСПРАТЕНО!
                        </h4>
                        <p className="text-xs text-[#C8C2BC] mt-1 tabular-nums">
                          Референца:{' '}
                          <span className="font-bold text-[#F26522]">
                            #{quoteResult.reference}
                          </span>
                        </p>
                        <p className="text-xs text-[#A3D9AD] mt-2 leading-relaxed">
                          {quoteResult.hasPhoto
                            ? 'Вашето барање и прикачената фотографија од листата се успешно зачувани кај тимот на ВИВА ПРОМ. Ќе ве контактираме телефонски во најкраток рок.'
                            : 'Вашето барање е успешно зачувано кај тимот на ВИВА ПРОМ. Ќе ве контактираме телефонски во најкраток рок.'}
                        </p>

                        {quoteResult.hasPhoto && quoteResult.photoUrl && (
                          <div className="mt-3.5 flex items-center gap-3 p-2.5 rounded-lg bg-[#0F1811] border border-[#2C5E36]/70">
                            <img
                              src={quoteResult.photoUrl}
                              alt="Прикачена фотографија од листа на материјали"
                              data-testid="quote-confirmation-photo"
                              className="w-16 h-16 rounded-md object-cover border border-[#2C5E36] shrink-0 bg-[#0A0908]"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-semibold text-white">
                                Фотографијата од листата е прикачена
                              </div>
                              <a
                                href={quoteResult.photoUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#6EE787] hover:underline mt-1"
                              >
                                <span>Отвори фотографија</span>
                                <ExternalLink className="w-3 h-3" aria-hidden="true" />
                              </a>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <a
                      href={quoteResult.viberUrl}
                      className="flex items-center justify-center gap-2 py-3 px-4 rounded-md bg-[#7360F2] hover:bg-[#624FE0] text-white text-xs font-bold uppercase tracking-wider"
                    >
                      <MessageCircle className="w-4 h-4" aria-hidden="true" />
                      <span>Испрати и на Viber</span>
                    </a>

                    <a
                      href={quoteResult.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-center gap-2 py-3 px-4 rounded-md bg-[#1B1815] hover:bg-[#24201C] border border-[#2F2B27] text-xs font-semibold uppercase tracking-wider text-[#F5F3F0]"
                    >
                      <MessageCircle className="w-4 h-4 text-[#6EE787]" aria-hidden="true" />
                      <span>WhatsApp порака</span>
                    </a>

                    <a
                      href={quoteResult.gmailComposeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-center gap-2 py-2.5 px-4 rounded-md bg-[#1B1815] hover:bg-[#24201C] border border-[#2F2B27] text-white text-xs font-semibold"
                    >
                      <Mail className="w-4 h-4 text-[#F26522]" aria-hidden="true" />
                      <span>Отвори во Gmail</span>
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>

                    <button
                      type="button"
                      onClick={handleCopyQuote}
                      className="flex items-center justify-center gap-2 py-2.5 px-4 rounded-md bg-[#1B1815] border border-[#2F2B27] text-xs font-semibold text-[#F5F3F0] cursor-pointer"
                    >
                      <Copy className="w-4 h-4 text-[#F26522]" aria-hidden="true" />
                      <span>{copied ? 'Копирано!' : 'Копирај листа'}</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setQuoteResult(null)}
                    className="w-full py-2.5 rounded-md border border-[#262320] hover:border-[#F26522] text-xs font-semibold text-[#C8C2BC] hover:text-white cursor-pointer"
                  >
                    Испрати ново барање за понуда
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
                  <div className="hidden" aria-hidden="true">
                    <label htmlFor="quote-website-url">Website</label>
                    <input
                      id="quote-website-url"
                      name="website_url"
                      type="text"
                      tabIndex={-1}
                      autoComplete="off"
                      value={honeypot}
                      onChange={(e) => setHoneypot(e.target.value)}
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="quote-name"
                        className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#9B958F] mb-1.5"
                      >
                        ВАШЕ ИМЕ *
                      </label>
                      <input
                        ref={quoteNameInputRef}
                        id="quote-name"
                        type="text"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="пр. Александар Николов"
                        className="w-full px-3.5 py-2.5 rounded-md bg-[#0A0908] border border-[#262320] focus:border-[#F26522] text-sm text-white placeholder:text-[#66605B] outline-none"
                      />
                      {errors.fullName && (
                        <p className="mt-1 text-xs text-[#F59E8B]">{errors.fullName}</p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="quote-phone"
                        className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#9B958F] mb-1.5"
                      >
                        ТЕЛЕФОН *
                      </label>
                      <input
                        id="quote-phone"
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+389 77 791 000"
                        className="w-full px-3.5 py-2.5 rounded-md bg-[#0A0908] border border-[#262320] focus:border-[#F26522] text-sm text-white placeholder:text-[#66605B] outline-none"
                      />
                      {errors.phone && (
                        <p className="mt-1 text-xs text-[#F59E8B]">{errors.phone}</p>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="quote-email"
                        className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#9B958F] mb-1.5"
                      >
                        ВАША Е-ПОШТА (опционално)
                      </label>
                      <input
                        id="quote-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="vase.ime@gmail.com"
                        className="w-full px-3.5 py-2.5 rounded-md bg-[#0A0908] border border-[#262320] focus:border-[#F26522] text-sm text-white placeholder:text-[#66605B] outline-none"
                      />
                      {errors.email && (
                        <p className="mt-1 text-xs text-[#F59E8B]">{errors.email}</p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="quote-place"
                        className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#9B958F] mb-1.5"
                      >
                        МЕСТО ЗА ИСПОРАКА
                      </label>
                      <input
                        id="quote-place"
                        type="text"
                        value={deliveryPlace}
                        onChange={(e) => setDeliveryPlace(e.target.value)}
                        placeholder="пр. Валандово / Гевгелија / Струмица"
                        className="w-full px-3.5 py-2.5 rounded-md bg-[#0A0908] border border-[#262320] focus:border-[#F26522] text-sm text-white placeholder:text-[#66605B] outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="quote-materials"
                      className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#9B958F] mb-1.5"
                    >
                      {photoBlob
                        ? 'ПОТРЕБНИ МАТЕРИЈАЛИ / ЗАБЕЛЕШКА (ОПЦИОНАЛНО)'
                        : 'ПОТРЕБНИ МАТЕРИЈАЛИ / ПРОИЗВОДИ *'}
                    </label>
                    <textarea
                      id="quote-materials"
                      rows={4}
                      value={materialsList}
                      onChange={(e) => setMaterialsList(e.target.value)}
                      placeholder="пр. 4 палети бетонски блок 20 см, 30 вреќи портланд цемент 25 кг, 10 табли Q188 мрежа..."
                      className="w-full px-3.5 py-2.5 rounded-md bg-[#0A0908] border border-[#262320] focus:border-[#F26522] text-sm text-white placeholder:text-[#66605B] outline-none resize-y"
                    />
                    {errors.materialsList && (
                      <p className="mt-1 text-xs text-[#F59E8B]">{errors.materialsList}</p>
                    )}
                  </div>

                  {/* Photo Upload for Handwritten / Printed List of Materials */}
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label
                        htmlFor="quote-photo-input"
                        className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#9B958F]"
                      >
                        ФОТОГРАФИЈА ОД НАПИШАНА ЛИСТА
                      </label>
                      <span className="text-[11px] text-[#9B958F]">
                        JPG, PNG, WebP
                      </span>
                    </div>

                    <input
                      ref={photoInputRef}
                      id="quote-photo-input"
                      data-testid="quote-photo-input"
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoInputChange}
                      className="sr-only"
                    />

                    {photoPreviewUrl && photoBlob ? (
                      <div
                        data-testid="quote-photo-preview-card"
                        className="rounded-lg bg-[#0A0908] border border-[#2C5E36] p-3 flex flex-col sm:flex-row sm:items-center gap-3"
                      >
                        <img
                          src={photoPreviewUrl}
                          alt="Преглед на прикачена листа на материјали"
                          data-testid="quote-photo-preview"
                          className="w-20 h-20 rounded-md object-cover border border-[#262320] shrink-0 bg-[#141210]"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#6EE787]">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>Фотографијата е подготвена</span>
                          </div>
                          <p className="text-xs text-white truncate mt-1">
                            {photoFileName}
                          </p>
                          <p className="text-[11px] text-[#9B958F] mt-0.5 tabular-nums">
                            Големина: {formatFileSizeKb(photoBlob.size)}
                          </p>
                          <div className="mt-2.5 flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => photoInputRef.current?.click()}
                              disabled={photoPreparing || submitting}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#1B1815] hover:bg-[#26221E] border border-[#2F2B27] text-xs font-semibold text-white cursor-pointer transition-colors"
                            >
                              <ImagePlus className="w-3.5 h-3.5 text-[#F26522]" aria-hidden="true" />
                              <span>Промени слика</span>
                            </button>
                            <button
                              type="button"
                              data-testid="quote-photo-remove-btn"
                              onClick={clearSelectedPhoto}
                              disabled={submitting}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#2A1614] hover:bg-[#3A1E1B] border border-[#5A2A25] text-xs font-semibold text-[#F59E8B] cursor-pointer transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Отстрани</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div
                        onDragOver={(e) => {
                          e.preventDefault();
                          setIsDraggingPhoto(true);
                        }}
                        onDragLeave={() => setIsDraggingPhoto(false)}
                        onDrop={handlePhotoDrop}
                        className={`rounded-lg border border-dashed p-4 transition-colors ${
                          isDraggingPhoto
                            ? 'border-[#F26522] bg-[#F26522]/10'
                            : 'border-[#332E29] bg-[#0A0908] hover:border-[#F26522]/70'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                          <div className="flex items-start gap-3">
                            <span className="w-10 h-10 rounded-lg bg-[#1B1815] border border-[#2F2B27] flex items-center justify-center shrink-0">
                              {photoPreparing ? (
                                <Loader2 className="w-5 h-5 text-[#F26522] animate-spin" aria-hidden="true" />
                              ) : (
                                <Camera className="w-5 h-5 text-[#F26522]" aria-hidden="true" />
                              )}
                            </span>
                            <div>
                              <p className="text-xs font-semibold text-white">
                                {photoPreparing
                                  ? 'Се подготвува фотографијата...'
                                  : 'Имате напишана листа на хартија?'}
                              </p>
                              <p className="text-[11px] text-[#9B958F] mt-0.5 leading-relaxed">
                                Сликајте ја со телефон или прикачете фотографија — не мора да ја препишувате.
                              </p>
                            </div>
                          </div>

                          <button
                            type="button"
                            data-testid="quote-photo-upload-btn"
                            disabled={photoPreparing || submitting}
                            onClick={() => photoInputRef.current?.click()}
                            className="w-full sm:w-auto shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md bg-[#1B1815] hover:bg-[#F26522] border border-[#F26522]/60 text-white hover:text-[#0A0908] text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <ImagePlus className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span>Прикачи слика од листа</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {photoError && (
                      <p
                        role="alert"
                        data-testid="quote-photo-error"
                        className="mt-1.5 text-xs text-[#F59E8B]"
                      >
                        {photoError}
                      </p>
                    )}
                  </div>

                  {submitError && (
                    <div
                      role="alert"
                      data-testid="quote-submit-error"
                      className="p-3 rounded-md bg-[#2A1614] border border-[#5A2A25] text-xs text-[#F59E8B]"
                    >
                      {submitError}
                    </div>
                  )}

                  <button
                    type="submit"
                    data-testid="quote-submit-btn"
                    disabled={submitting || photoPreparing}
                    className="w-full py-3.5 px-6 rounded-md bg-[#F26522] hover:bg-[#FF7A38] disabled:opacity-60 text-[#0A0908] font-display text-base font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    {submitting ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Send className="w-4 h-4 stroke-[2.4]" aria-hidden="true" />
                    )}
                    <span>
                      {submitting
                        ? 'Се испраќа барањето...'
                        : 'Испрати барање за понуда'}
                    </span>
                  </button>
                </form>
              )}
            </div>

            {/* Right Card: Embedded Google Maps Iframe */}
            <div className="lg:col-span-6 rounded-xl bg-[#141210] border border-[#262320] overflow-hidden flex flex-col min-h-[420px]">
              <div className="px-5 py-3.5 border-b border-[#262320] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-[#C8C2BC] min-w-0">
                  <MapPin className="w-4 h-4 text-[#F26522] shrink-0" aria-hidden="true" />
                  <span className="truncate font-medium">
                    ВИВА ПРОМ · {BUSINESS_CONFIG.address}
                  </span>
                </div>
                <a
                  href={BUSINESS_CONFIG.mapsExternalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F26522] hover:text-[#FF7A38] whitespace-nowrap shrink-0"
                >
                  <span>Отвори во Google Maps</span>
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>

              <div className="flex-1 relative bg-[#0F0D0B]">
                <iframe
                  title="Локација на ВИВА ПРОМ — Јосифово, Валандово"
                  src={BUSINESS_CONFIG.mapsEmbedUrl}
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  className="w-full h-full min-h-[370px] border-0 grayscale-[20%] contrast-[1.05]"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Compact Dark Footer */}
      <footer className="bg-[#080706] border-t border-[#262320] py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6 pb-8 border-b border-[#262320]">
            {/* Brand + Legal Name */}
            <div className="flex items-center gap-3">
              <span className="w-9 h-9 rounded-lg bg-[#F26522] flex items-center justify-center shrink-0">
                <Hammer className="w-4 h-4 text-[#0A0908] stroke-[2.4]" aria-hidden="true" />
              </span>
              <div>
                <div className="font-display text-lg font-bold tracking-wide text-white leading-none">
                  {BUSINESS_CONFIG.brandName}
                </div>
                <div className="text-xs text-[#9B958F] mt-1">
                  {BUSINESS_CONFIG.legalName}
                </div>
              </div>
            </div>

            {/* Quick Section Links */}
            <nav
              aria-label="Навигација во подножје"
              className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs sm:text-sm text-[#9B958F]"
            >
              <a
                href="/"
                onClick={(e) => {
                  if (onNavigateHome) {
                    e.preventDefault();
                    onNavigateHome();
                  }
                }}
                className="hover:text-white transition-colors whitespace-nowrap"
              >
                Почетна
              </a>
              <a
                href="/prodavnica"
                onClick={(e) => {
                  if (onNavigateStore) {
                    e.preventDefault();
                    onNavigateStore();
                  }
                }}
                className="hover:text-white transition-colors whitespace-nowrap"
              >
                Продавница
              </a>
              <a
                href="/nashi-proizvodi"
                onClick={(e) => {
                  if (onNavigateOwnProduction) {
                    e.preventDefault();
                    onNavigateOwnProduction();
                  }
                }}
                className="hover:text-white transition-colors whitespace-nowrap"
              >
                Наши производи
              </a>
              <a
                href="/#kategorii"
                onClick={(e) => {
                  if (onNavigateCategories) {
                    e.preventDefault();
                    onNavigateCategories();
                  }
                }}
                className="hover:text-white transition-colors whitespace-nowrap"
              >
                Категории
              </a>
              <a
                href="#kontakt"
                onClick={(e) => {
                  e.preventDefault();
                  document
                    .getElementById('kontakt')
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                className="hover:text-white transition-colors whitespace-nowrap"
              >
                Контакт
              </a>
            </nav>

            {/* Phone Numbers */}
            <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm tabular-nums">
              <a
                href={BUSINESS_CONFIG.primaryPhoneHref}
                className="font-semibold text-[#F26522] hover:text-[#FF7A38]"
              >
                {BUSINESS_CONFIG.primaryPhone}
              </a>
              <span className="text-[#3A3530]" aria-hidden="true">
                /
              </span>
              <a
                href={BUSINESS_CONFIG.secondaryPhoneHref}
                className="text-[#C8C2BC] hover:text-white"
              >
                {BUSINESS_CONFIG.secondaryPhone}
              </a>
            </div>
          </div>

          <div className="pt-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-[#7A746E]">
            <div>© 2026 ВИВА ПРОМ. Сите права задржани.</div>
            <div className="flex items-center gap-4">
              <span>{BUSINESS_CONFIG.address}</span>
              {onNavigateAdmin && (
                <a
                  href="/admin"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigateAdmin();
                  }}
                  className="text-[#9B958F] hover:text-[#F26522] transition-colors"
                >
                  Админ
                </a>
              )}
            </div>
          </div>
        </div>
      </footer>
    </>
  );
}
