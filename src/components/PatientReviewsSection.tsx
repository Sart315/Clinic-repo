'use client';

import React, { useCallback, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  MapPin,
  Phone,
  Quote,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { IndianTestimonial, clinicConfig } from '@/src/config/clinicConfig';
import { useClinic } from '@/src/context/ClinicContext';

export function PatientReviewsSection() {
  const { language, cms } = useClinic();
  const isHi = language === 'hi';
  const { indianTestimonials } = clinicConfig;

  const trackRef = useRef<HTMLDivElement | null>(null);
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [popupReview, setPopupReview] = useState<IndianTestimonial | null>(null);

  const scrollToCard = useCallback(
    (index: number) => {
      const clamped =
        ((index % indianTestimonials.length) + indianTestimonials.length) %
        indianTestimonials.length;
      setActiveIndex(clamped);
      const track = trackRef.current;
      if (!track) return;
      const card = track.querySelector<HTMLElement>(`[data-review-index="${clamped}"]`);
      if (card) {
        const targetLeft = card.offsetLeft - track.offsetLeft - 16;
        track.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
      }
    },
    [indianTestimonials.length]
  );

  const handleTrackScroll = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    const cardWidth = 340;
    const approxIdx = Math.round(track.scrollLeft / cardWidth);
    const bounded = Math.max(0, Math.min(indianTestimonials.length - 1, approxIdx));
    if (bounded !== activeIndex) {
      setActiveIndex(bounded);
    }
  }, [activeIndex, indianTestimonials.length]);

  const cleanWhatsApp = (cms.WhatsApp_Number || '').replace(/\D/g, '');
  const safeMapLink =
    cms.Map_Link && /^https?:\/\//i.test(cms.Map_Link.trim())
      ? cms.Map_Link.trim()
      : 'https://maps.google.com';

  return (
    <>
      {/* Verified Indian Patient Reviews — Horizontal Swipe with Dynamic Pop-Up Cards */}
      <section
        id="reviews"
        aria-labelledby="reviews-heading"
        data-testid="horizontal-reviews-section"
        className="relative w-full overflow-hidden border-y border-[#E2E8F0] bg-[#F8FAFC] py-14 sm:py-16"
      >
        <div className="mx-auto max-w-[1260px] px-4 sm:px-6 lg:px-8">
          {/* Header + Horizontal Swipe Controls */}
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="inline-flex items-center gap-1.5 text-xs font-bold tracking-wider text-[#1D4ED8] uppercase sm:text-sm">
                <Sparkles className="h-3.5 w-3.5 text-[#2E5BFF]" aria-hidden="true" />
                <span>
                  {isHi
                    ? 'स्वाइप करें या कार्ड टैप करें · सत्यापित भारतीय परिवार'
                    : 'Horizontal Swipe · Tap Any Card for Dynamic Pop-Up View'}
                </span>
              </p>
              <h2
                id="reviews-heading"
                className="mt-1 font-display text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl"
              >
                {isHi ? 'हमारे मरीज़ क्या कहते हैं' : 'What Our Patients Say'}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#FDE68A] bg-[#FEF3C7] px-3.5 py-1.5 text-xs font-bold text-[#92400E] sm:text-sm">
                <Star className="h-3.5 w-3.5 fill-[#F59E0B] text-[#F59E0B]" aria-hidden="true" />
                <span>4.9 / 5</span>
                <span aria-hidden="true">·</span>
                <span>{isHi ? '12,500+ परिवार' : '12,500+ Visits'}</span>
              </div>

              {/* Instant 165fps Horizontal Swipe Buttons */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => scrollToCard(activeIndex - 1)}
                  aria-label={isHi ? 'पिछली समीक्षा देखें' : 'Previous patient review'}
                  data-testid="reviews-swipe-prev"
                  className="clinic-btn-secondary inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#CBD5E1] text-[#0F172A] hover:border-[#2E5BFF] hover:text-[#1D4ED8]"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollToCard(activeIndex + 1)}
                  aria-label={isHi ? 'अगली समीक्षा देखें' : 'Next patient review'}
                  data-testid="reviews-swipe-next"
                  className="clinic-btn-dynamic inline-flex h-10 w-10 items-center justify-center rounded-xl text-white"
                >
                  <ArrowRight className="relative z-10 h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>

          {/* Horizontal Swipe Track with Dynamic Pop-Up Elevation Cards */}
          <div
            ref={trackRef}
            onScroll={handleTrackScroll}
            data-testid="reviews-horizontal-track"
            className="mt-7 flex snap-x snap-mandatory gap-5 overflow-x-auto pt-3 pb-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {indianTestimonials.map((review, index) => {
              const isHighlighted = index === activeIndex;
              return (
                <article
                  key={review.id}
                  data-review-index={index}
                  data-testid={`review-popup-card-${review.id}`}
                  onClick={() => {
                    setActiveIndex(index);
                    setPopupReview(review);
                  }}
                  onMouseEnter={() => setActiveIndex(index)}
                  className={`clinic-review-popup-card group relative flex w-[310px] shrink-0 cursor-pointer snap-start flex-col justify-between rounded-2xl border p-5 sm:w-[360px] sm:p-6 ${
                    isHighlighted
                      ? '-translate-y-2 scale-[1.015] border-[#2E5BFF] bg-white shadow-[0_22px_44px_-16px_rgba(46,91,255,0.28)]'
                      : 'border-[#E2E8F0] bg-white/95 shadow-[0_10px_24px_-14px_rgba(15,23,42,0.08)] hover:-translate-y-1.5 hover:border-[#2E5BFF]/60'
                  }`}
                >
                  {/* Top Specular Accent Bar on Active Pop-Up Card */}
                  <div
                    aria-hidden="true"
                    className={`pointer-events-none absolute top-0 right-4 left-4 h-1 rounded-b-full transition-opacity duration-75 ${
                      isHighlighted
                        ? 'bg-gradient-to-r from-[#2E5BFF] via-[#6B8EFF] to-[#F59E0B] opacity-100'
                        : 'opacity-0 group-hover:opacity-60'
                    }`}
                  />

                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div
                        className="flex items-center gap-1"
                        aria-label={`${review.rating} out of 5 stars`}
                      >
                        {Array.from({ length: review.rating }).map((_, idx) => (
                          <Star
                            key={idx}
                            className="h-3.5 w-3.5 fill-[#F59E0B] text-[#F59E0B]"
                            aria-hidden="true"
                          />
                        ))}
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#EFF6FF] px-2.5 py-0.5 text-[11px] font-bold text-[#1D4ED8]">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        <span>{isHi ? 'सत्यापित मरीज़' : 'Verified Patient'}</span>
                      </span>
                    </div>

                    <blockquote className="mt-3.5 line-clamp-4 text-xs leading-relaxed text-[#0F172A] sm:text-sm">
                      “{isHi ? review.quoteHi : review.quoteEn}”
                    </blockquote>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#F1F5F9] pt-3.5 text-xs">
                    <div className="min-w-0">
                      <p className="truncate font-bold text-[#0F172A]">{review.patientName}</p>
                      <p className="truncate text-[11px] text-[#475569]">
                        {isHi ? review.cityHi : review.cityEn}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-lg border border-[#DBEAFE] bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-semibold text-[#1D4ED8] group-hover:bg-[#2E5BFF] group-hover:text-white">
                      {isHi ? review.visitTypeHi : review.visitTypeEn}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Interactive Pill Dots for Instant Horizontal Jump */}
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-1.5" role="tablist" aria-label="Review slides">
              {indianTestimonials.map((rev, idx) => (
                <button
                  key={rev.id}
                  type="button"
                  role="tab"
                  aria-selected={idx === activeIndex}
                  aria-label={`Show review ${idx + 1} by ${rev.patientName}`}
                  onClick={() => scrollToCard(idx)}
                  className={`h-2 rounded-full transition-all duration-100 ${
                    idx === activeIndex
                      ? 'w-7 bg-[#2E5BFF]'
                      : 'w-2 bg-[#CBD5E1] hover:bg-[#6B8EFF]'
                  }`}
                />
              ))}
            </div>

            <p className="text-xs font-medium text-[#475569]">
              {isHi
                ? 'किसी भी समीक्षा कार्ड पर टैप करके पॉप-अप में पढ़ें'
                : 'Swipe horizontally or tap any card to pop up full story'}
            </p>
          </div>
        </div>

        {/* Dynamic Pop-Up Review Spotlight Modal when a visitor taps any card */}
        {popupReview && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Patient review by ${popupReview.patientName}`}
            data-testid="review-popup-modal"
            onClick={() => setPopupReview(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/45 p-4 backdrop-blur-xs"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-lg rounded-3xl border border-[#BFDBFE] bg-white p-6 text-[#0F172A] shadow-[0_28px_60px_-15px_rgba(15,23,42,0.35)] sm:p-7"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EFF6FF] px-3 py-1 text-xs font-bold text-[#1D4ED8]">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isHi ? 'सत्यापित क्लिनिक अनुभव' : 'Verified Clinic Patient Story'}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setPopupReview(null)}
                  aria-label="Close review pop-up"
                  data-testid="close-review-popup-btn"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:border-[#2E5BFF] hover:text-[#0F172A]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 flex items-center gap-1">
                {Array.from({ length: popupReview.rating }).map((_, idx) => (
                  <Star
                    key={idx}
                    className="h-4 w-4 fill-[#F59E0B] text-[#F59E0B]"
                    aria-hidden="true"
                  />
                ))}
              </div>

              <blockquote className="mt-3 text-base font-medium leading-relaxed text-[#0F172A] sm:text-lg">
                <Quote className="mb-1 inline-block h-4 w-4 text-[#2E5BFF]" aria-hidden="true" />{' '}
                {isHi ? popupReview.quoteHi : popupReview.quoteEn}
              </blockquote>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] pt-4">
                <div>
                  <p className="font-display text-base font-bold text-[#0F172A]">
                    {popupReview.patientName}
                  </p>
                  <p className="text-xs text-[#475569]">
                    {isHi ? popupReview.cityHi : popupReview.cityEn}
                  </p>
                </div>
                <span className="rounded-xl bg-[#EFF6FF] px-3 py-1 text-xs font-bold text-[#1D4ED8]">
                  {isHi ? popupReview.visitTypeHi : popupReview.visitTypeEn}
                </span>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* End of Home Page: Live CMS Clinic Location, Map Link, WhatsApp & Timings */}
      <section
        id="location"
        aria-labelledby="location-heading"
        className="w-full bg-white py-16 sm:py-20"
      >
        <div className="mx-auto max-w-[1260px] px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 items-stretch gap-8 overflow-hidden rounded-3xl border border-[#DBEAFE] bg-gradient-to-br from-[#EFF6FF] via-[#F8FAFC] to-white p-6 shadow-[0_20px_50px_-24px_rgba(29,78,216,0.18)] sm:p-10 lg:grid-cols-12">
            <div className="flex flex-col justify-between lg:col-span-7">
              <div>
                <p className="text-xs font-bold tracking-wider text-[#1D4ED8] uppercase sm:text-sm">
                  {isHi ? 'क्लिनिक का पता एवं समय' : 'Visit Our Clinic · Location & Timings'}
                </p>
                <h2
                  id="location-heading"
                  className="mt-2 font-display text-3xl font-bold tracking-tight text-[#0F172A] sm:text-4xl"
                >
                  {cms.Clinic_Name}
                </h2>
                <p className="mt-2 text-sm font-medium text-[#475569]">
                  {cms.Doctor_Name} · {cms.Qualification}
                </p>

                <div className="mt-6 space-y-4 text-sm text-[#0F172A]">
                  <div className="flex items-start gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#2E5BFF]/10 text-[#1D4ED8]">
                      <MapPin className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div>
                      <p className="font-bold">{isHi ? 'पता' : 'Clinic Address'}</p>
                      <p className="text-[#475569]">{cms.Location_Address}</p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#2E5BFF]/10 text-[#1D4ED8]">
                      <Clock className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div>
                      <p className="font-bold">{isHi ? 'ओपीडी समय' : 'OPD Consultation Hours'}</p>
                      <p className="text-[#475569]">{cms.Clinic_Timings_Text}</p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#2E5BFF]/10 text-[#1D4ED8]">
                      <Phone className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div>
                      <p className="font-bold">{isHi ? 'रिसेप्शन फ़ोन एवं व्हाट्सएप' : 'Reception Desk & WhatsApp'}</p>
                      <p className="font-mono font-semibold tabular-nums text-[#475569]">
                        {cms.Phone_Number}
                        {cleanWhatsApp ? ` · WhatsApp: +${cleanWhatsApp}` : ''}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-8 flex flex-wrap gap-3">
                <Link
                  href="/book"
                  prefetch={true}
                  className="clinic-btn-dynamic inline-flex min-h-[48px] items-center justify-center gap-2 whitespace-nowrap rounded-xl px-6 py-2.5 text-sm font-bold text-white"
                >
                  <span className="relative z-10">
                    {isHi ? 'टोकन बुक करें' : 'Book Appointment'}
                  </span>
                  <ArrowRight className="relative z-10 h-4 w-4" aria-hidden="true" />
                </Link>

                <a
                  href={safeMapLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="clinic-btn-secondary inline-flex min-h-[48px] items-center justify-center whitespace-nowrap rounded-xl border border-[#CBD5E1] px-5 py-2.5 text-sm font-bold text-[#0F172A] hover:border-[#2E5BFF] hover:text-[#1D4ED8]"
                >
                  {isHi ? 'गूगल मैप्स में खोलें' : 'Open Google Maps'}
                </a>

                {cleanWhatsApp && (
                  <a
                    href={`https://wa.me/${cleanWhatsApp}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="clinic-btn-secondary inline-flex min-h-[48px] items-center justify-center whitespace-nowrap rounded-xl border border-[#CBD5E1] px-5 py-2.5 text-sm font-bold text-[#0F172A] hover:border-[#2E5BFF] hover:text-[#1D4ED8]"
                  >
                    {isHi ? 'व्हाट्सएप सहायता' : 'WhatsApp Clinic'}
                  </a>
                )}
              </div>
            </div>

            {/* Clean Stylized Clinic Landmark Map Card */}
            <div className="relative flex min-h-[260px] flex-col justify-between overflow-hidden rounded-2xl border border-[#CBD5E1] bg-white p-6 shadow-sm lg:col-span-5">
              <div
                aria-hidden="true"
                className="absolute inset-0 opacity-55"
                style={{
                  backgroundImage:
                    'linear-gradient(to right, #E2E8F0 1px, transparent 1px), linear-gradient(to bottom, #E2E8F0 1px, transparent 1px)',
                  backgroundSize: '28px 28px',
                }}
              />
              {/* Road paths */}
              <div
                aria-hidden="true"
                className="absolute top-1/2 left-0 h-3 w-full -translate-y-1/2 -rotate-6 border-y border-[#BFDBFE] bg-[#EFF6FF]"
              />
              <div
                aria-hidden="true"
                className="absolute inset-y-0 left-1/2 w-3 -translate-x-1/2 rotate-12 border-x border-[#BFDBFE] bg-[#EFF6FF]"
              />

              <div className="relative z-10 flex items-center justify-between text-xs font-bold text-[#1D4ED8]">
                <span>{isHi ? 'आसान पहचान व पार्किंग' : 'Ground Floor · Wheelchair Accessible'}</span>
              </div>

              {/* Center Clinic Pin */}
              <div className="relative z-10 my-6 flex flex-col items-center text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#2E5BFF] text-white shadow-lg ring-8 ring-[#2E5BFF]/15">
                  <MapPin className="h-7 w-7" />
                </div>
                <p className="mt-3 rounded-xl border border-[#E2E8F0] bg-white/95 px-3.5 py-1.5 font-display text-base font-bold text-[#0F172A] shadow-xs">
                  {cms.Clinic_Name}
                </p>
              </div>

              <div className="relative z-10 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]/95 px-3.5 py-2.5 text-xs font-medium text-[#475569]">
                {isHi
                  ? 'काउंटर पर अपना टोकन नंबर दिखाएं और बिना इंतज़ार सीधे डॉक्टर से मिलें।'
                  : 'Show your digital Token Number at reception 15 minutes before your expected IST slot.'}
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
