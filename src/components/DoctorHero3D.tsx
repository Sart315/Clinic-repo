'use client';

import React, { useCallback, useEffect, useRef } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  CalendarClock,
  Clock,
  GraduationCap,
  Languages,
  MapPin,
  ShieldCheck,
  Star,
} from 'lucide-react';
import { clinicConfig } from '@/src/config/clinicConfig';
import { clinicMedia } from '@/src/config/clinicMedia';
import { useClinic } from '@/src/context/ClinicContext';

export function DoctorHero3D() {
  const router = useRouter();
  const {
    isLoadingSheet,
    language,
    remainingSlots,
    dailyLimit,
    settings,
    cms,
    nextToken,
    expectedTime,
    isBookingOpen,
    effectiveBookingState,
  } = useClinic();

  const cutoutRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);

  const isHi = language === 'hi';
  const { branding, trustMetrics } = clinicConfig;
  const { qualifications } = branding;

  const liveClinicName = cms.Clinic_Name || (isHi ? branding.clinicNameHi : branding.clinicName);
  const liveDoctorName = cms.Doctor_Name || (isHi ? branding.doctorNameHi : branding.doctorName);
  const liveQualification = cms.Qualification || qualifications.degree;
  const liveLocation = cms.Location_Address || (isHi ? branding.locationHi : branding.locationEn);
  const livePhone = cms.Phone_Number || branding.phoneDisplay;
  const liveTimings = cms.Clinic_Timings_Text || (isHi ? branding.opdHoursDisplayHi : branding.opdHoursDisplayEn);

  // Prefetch booking and about routes immediately for instant <50ms button reaction
  useEffect(() => {
    router.prefetch('/book');
    router.prefetch('/about');
    router.prefetch('/services');
  }, [router]);

  // Dynamically extract numeric years of experience
  const expDigitsMatch = (liveQualification + ' ' + qualifications.experienceEn).match(/(\d+)\s*\+?\s*(?:Yrs|Years)/i);
  const experienceYears = expDigitsMatch ? expDigitsMatch[1] : '14';

  // Ultra-fast 165fps GPU transform parallax with zero layout reads (no getBoundingClientRect)
  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType !== 'mouse' || !cutoutRef.current) return;
    const clientX = e.clientX;
    const clientY = e.clientY;
    if (rafRef.current !== null) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      if (!cutoutRef.current) return;
      const nx = clientX / Math.max(window.innerWidth, 1) - 0.5;
      const ny = clientY / Math.max(window.innerHeight, 1) - 0.5;
      cutoutRef.current.style.transform = `translate3d(${(nx * -10).toFixed(1)}px, ${(ny * -6).toFixed(1)}px, 0)`;
    });
  }, []);

  const resetParallax = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (cutoutRef.current) {
      cutoutRef.current.style.transform = 'translate3d(0px, 0px, 0px)';
    }
  }, []);

  return (
    <section
      aria-label="Doctor Introduction"
      data-testid="doctor-hero-section"
      onPointerMove={handlePointerMove}
      onPointerLeave={resetParallax}
      className="relative w-full bg-[#F8FAFC] pb-10 sm:pb-14"
    >
      {/* =====================================================================
          TOP ~70% OF INITIAL VIEWPORT — MAIN ROYAL SAPPHIRE DOCTOR HERO
          Exact Reference Blueprint:
          - Background words ("Medical / Care made / personal") in Z-10
          - Doctor cutout in Z-20 standing directly in front of the words so his
            head overlaps "Medical", temple grazes "Care", and shoulder overlaps "p"
          - Left of doctor (Z-30): Experience + Qualification with architectural lines
          - Right of doctor (Z-30): Compact 2-line intro + Book OPD Token button
         ===================================================================== */}
      <div
        data-testid="hero-top-canvas"
        className="clinic-sapphire-hero relative w-full overflow-hidden pt-3 pb-12 text-white sm:pt-4 sm:pb-16 lg:h-[calc(76svh-72px)] lg:min-h-[540px] lg:max-h-[660px] lg:pt-4 lg:pb-0"
      >
        {/* Subtle Architectural Grid Pattern */}
        <div
          aria-hidden="true"
          className="clinic-architectural-grid pointer-events-none absolute inset-0"
        />

        {/* Soft Studio Rim-Light Glow Behind Doctor Portrait */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-[52%] left-[44%] h-[440px] w-[440px] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-50"
          style={{
            background:
              'radial-gradient(circle, rgba(255,255,255,0.48) 0%, rgba(165,196,255,0.16) 55%, transparent 74%)',
          }}
        />

        <div className="relative mx-auto h-full max-w-[1280px] px-4 sm:px-6 lg:px-8">
          {/* =================================================================
              DESKTOP STAGE (lg+): Exact Reference Spatial Layering
             ================================================================= */}
          <div className="relative hidden h-full w-full lg:block">
            {/* Small Clinic Pill Near Top */}
            <div className="relative z-30 pt-1 pl-[27%]">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/12 px-3 py-0.5 text-[11px] font-semibold tracking-wide text-white/95 backdrop-blur-xs">
                <span>{liveClinicName}</span>
                <span aria-hidden="true" className="opacity-70">•</span>
                <span className="text-white/90">
                  {liveDoctorName}
                </span>
              </div>
            </div>

            {/* LAYER 1 (Z-10): MASSIVE WHITE DISPLAY WORDS IN BACKGROUND BEHIND DOCTOR */}
            <div
              aria-hidden="false"
              className="pointer-events-none absolute top-[34px] right-0 left-0 z-10 select-none"
            >
              <h1 className="font-display text-[clamp(4.4rem,6.7vw,6.35rem)] leading-[0.91] font-bold tracking-[-0.042em] text-white">
                {/* Line 1: "Medical" — Doctor's crown overlaps lower letters of "Me" */}
                <span className="block pl-[26%]">
                  {isHi ? 'भरोसेमंद' : 'Medical'}
                </span>
                {/* Line 2: "Care made" — Doctor's right temple/ear overlaps left edge of "C" */}
                <span className="block pl-[44.5%]">
                  {isHi ? 'इलाज आपकी' : 'Care made'}
                </span>
                {/* Line 3: "personal" — Doctor's left coat shoulder overlaps lower stem of "p" */}
                <span className="block pl-[44.5%]">
                  {isHi ? 'अपनी भाषा में' : 'personal'}
                </span>
              </h1>
            </div>

            {/* LAYER 2 (Z-20): DOCTOR PORTRAIT STANDING IN FRONT OF BACKGROUND TEXT */}
            <div
              ref={cutoutRef}
              className="pointer-events-none absolute bottom-0 left-[39.5%] z-20 h-[90%] max-h-[530px] w-[425px] -translate-x-1/2 transform-gpu transition-transform duration-75 ease-out"
            >
              <Image
                src={clinicMedia.doctorCutout}
                alt={`${liveDoctorName} — ${branding.doctorTitleEn}`}
                fill
                priority
                quality={82}
                sizes="425px"
                className="object-contain object-bottom drop-shadow-[0_24px_38px_rgba(15,23,42,0.38)]"
              />

              {/* Subtle 02/05 Editorial Marker at Bottom of Doctor Coat Matching Reference */}
              <div
                aria-hidden="true"
                className=" absolute inset-x-0 bottom-[86px] z-30 flex flex-col items-center gap-1 text-[11px] font-semibold tracking-widest text-white/90 drop-shadow-xs"
              >
                <div className="flex items-center gap-3.5">
                  <ArrowLeft className="h-3 w-3 opacity-80" />
                  <span className="font-mono">02 / 05</span>
                  <ArrowRight className="h-3 w-3 opacity-95" />
                </div>
                <div className="flex items-center gap-1">
                  <span className="h-0.5 w-5 rounded-full bg-white" />
                  <span className="h-0.5 w-1.5 rounded-full bg-white/45" />
                  <span className="h-0.5 w-1.5 rounded-full bg-white/45" />
                </div>
              </div>
            </div>

            {/* LAYER 3A (Z-30 LEFT OF DOCTOR): 14+ YEARS EXPERIENCE & QUALIFICATION */}
            <div className="absolute top-[33%] left-0 z-30 max-w-[235px]">
              <div className="relative pl-4">
                {/* Architectural Vertical Accent Hairline with Square Terminal */}
                <div
                  aria-hidden="true"
                  className="absolute top-1 -bottom-3 left-0 w-px bg-white/55"
                >
                  <span className="absolute -top-1 -left-[2.5px] h-1.5 w-1.5 bg-white" />
                </div>

                <p className="font-display text-[3.35rem] leading-none font-bold tracking-tight tabular-nums text-white">
                  {experienceYears}
                  <span className="ml-0.5 text-2xl font-semibold text-white/90 align-top">+</span>
                </p>
                <p className="mt-1.5 text-[13px] font-medium leading-snug text-white/92">
                  {isHi ? 'वर्षों का चिकित्सीय अनुभव' : 'Years Of Medical\nPractice'}
                </p>

                {/* Architectural Horizontal Accent Line with Square Terminal */}
                <div
                  aria-hidden="true"
                  className="relative mt-2.5 h-px w-32 bg-white/55"
                >
                  <span className="absolute -top-[2.5px] right-0 h-1.5 w-1.5 bg-white" />
                </div>

                {/* Compact Qualification Badge on Left Side */}
                <div className="mt-3 rounded-xl border border-white/20 bg-white/10 px-2.5 py-2 backdrop-blur-xs">
                  <p className="flex items-center gap-1.5 text-[11px] font-bold text-[#FDE68A]">
                    <GraduationCap className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{liveQualification}</span>
                  </p>
                  <p className="mt-0.5 truncate text-[10px] font-medium text-white/85">
                    {qualifications.registrationNo}
                  </p>
                </div>
              </div>
            </div>

            {/* LAYER 3B (Z-30 RIGHT OF DOCTOR): COMPACT INTRO + SIDE-BY-SIDE BOOK OPD TOKEN BUTTON */}
            <div className="absolute right-0 bottom-[102px] left-[55.5%] z-30 max-w-[440px]">
              <p className="text-xs font-bold tracking-wider text-[#FDE68A] uppercase">
                {liveDoctorName} ·{' '}
                {isHi ? branding.doctorTitleHi : 'Senior Specialist & Family Physician'}
              </p>

              <p className="mt-1 text-sm font-medium leading-snug text-white/95 xl:text-[15px]">
                {isHi
                  ? 'सरल हिन्दी और अंग्रेज़ी में स्पष्ट सलाह एवं लाइव डिजिटल टोकन से बिना इंतज़ार समय पर परामर्श।'
                  : 'We Deliver Reliable Family Healthcare, Preventive Screenings & Zero-Wait OPD Consultations.'}
              </p>

              {/* Side-by-Side Primary White Button ("Book OPD Token →") & Glass Outline Button */}
              <div className="mt-3.5 flex items-center gap-3">
                <Link
                  href="/book"
                  prefetch={true}
                  data-testid="hero-unique-book-btn"
                  className="clinic-pill-white group inline-flex min-h-[44px] items-center justify-center gap-2.5 rounded-lg px-5 py-2.5 text-xs font-bold text-[#0F172A] sm:text-sm"
                >
                  <span>{isHi ? 'ओपीडी टोकन बुक करें' : 'Book OPD Token'}</span>
                  <ArrowRight
                    className="h-4 w-4 text-[#0F172A] transition-transform duration-100 group-hover:translate-x-1"
                    aria-hidden="true"
                  />
                </Link>

                <Link
                  href="/about"
                  prefetch={true}
                  className="clinic-pill-frosted inline-flex min-h-[44px] items-center justify-center rounded-lg px-4 py-2.5 text-xs font-semibold text-white underline decoration-white/60 underline-offset-4 sm:text-sm"
                >
                  {isHi ? 'डॉक्टर परिचय' : 'Doctor Profile'}
                </Link>
              </div>
            </div>
          </div>

          {/* =================================================================
              MOBILE & TABLET STAGE (<1024px): Same 3D Word-Behind-Doctor Layering
              & Compact Side-by-Side Qualification + Booking Button
             ================================================================= */}
          <div className="relative flex flex-col justify-between lg:hidden">
            {/* Top Clinic Pill */}
            <div className="relative z-30 mb-1 flex justify-center">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/12 px-3 py-0.5 text-[11px] font-semibold text-white/95">
                <span>{liveClinicName}</span>
                <span aria-hidden="true">•</span>
                <span>{liveDoctorName}</span>
              </div>
            </div>

            {/* Layered 3D Stage: Words in Background (Z-10) + Doctor Standing in Front (Z-20) */}
            <div className="relative h-[280px] w-full sm:h-[340px]">
              {/* Background Words — Some Letters Hidden Behind Doctor's Head & Shoulders */}
              <div className="pointer-events-none absolute inset-x-0 top-1 z-10 text-center select-none">
                <p className="font-display text-[2.75rem] leading-[0.9] font-bold tracking-[-0.04em] text-white sm:text-[3.8rem]">
                  <span className="block">{isHi ? 'भरोसेमंद' : 'Medical'}</span>
                  <span className="block pl-12 sm:pl-20">{isHi ? 'इलाज आपकी' : 'Care made'}</span>
                  <span className="block pl-10 sm:pl-16">{isHi ? 'अपनी भाषा में' : 'personal'}</span>
                </p>
              </div>

              {/* Foreground Doctor Cutout Standing in Front of the Words */}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex justify-center">
                <div className="relative h-[245px] w-[210px] sm:h-[300px] sm:w-[255px]">
                  <Image
                    src={clinicMedia.doctorCutout}
                    alt={`${liveDoctorName} — ${branding.doctorTitleEn}`}
                    fill
                    priority
                    quality={82}
                    sizes="(max-width: 640px) 210px, 255px"
                    className="object-contain object-bottom drop-shadow-[0_18px_28px_rgba(15,23,42,0.36)]"
                  />
                </div>
              </div>
            </div>

            {/* Compact Side-by-Side Row: Left Experience/Qualification + Right Book OPD Token Button */}
            <div className="relative z-30 mt-1 grid grid-cols-12 items-center gap-2.5 rounded-2xl border border-white/25 bg-[#1E40AF]/45 p-2.5 backdrop-blur-md">
              <div className="col-span-6 border-r border-white/20 pr-2">
                <div className="flex items-baseline gap-1">
                  <span className="font-display text-xl font-extrabold text-white tabular-nums">
                    {experienceYears}+
                  </span>
                  <span className="text-[10px] font-semibold text-white/90">
                    {isHi ? 'वर्ष अनुभव' : 'Yrs Practice'}
                  </span>
                </div>
                <p className="truncate text-[10px] font-bold text-[#FDE68A]">
                  {liveQualification}
                </p>
              </div>

              <div className="col-span-6 flex justify-end">
                <Link
                  href="/book"
                  prefetch={true}
                  className="clinic-pill-white inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-extrabold text-[#0F172A]"
                >
                  <span className="truncate">{isHi ? 'टोकन बुक करें' : 'Book OPD Token'}</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* =====================================================================
          BOTTOM ~30% OF INITIAL VIEWPORT — NEXT SECTION PREVIEW (WHITE CARDS)
          Partially visible at the bottom of the first 100vh viewport,
          continuing naturally below the fold when the visitor scrolls.
         ===================================================================== */}
      <div
        data-testid="hero-next-section-preview"
        className="relative z-30 mx-auto -mt-10 max-w-[1260px] px-4 sm:-mt-14 sm:px-6 lg:-mt-[82px] lg:px-8"
      >
        <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-12 lg:gap-6">
          {/* 1. LEFT WHITE ROUNDED CARD: OPD Availability Status & Today's Token Availability */}
          <div className="relative flex flex-col justify-between overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white p-5 text-[#0F172A] shadow-[0_22px_46px_-18px_rgba(15,23,42,0.18)] sm:p-6 lg:col-span-5">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-0 left-0 h-1.5 w-full bg-gradient-to-r from-[#2E5BFF] via-[#6B8EFF] to-transparent"
            />

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-1 text-xs font-bold text-[#1D4ED8]">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      effectiveBookingState === 'open' ? 'bg-[#10B981]' : 'bg-[#F59E0B]'
                    }`}
                    aria-hidden="true"
                  />
                  <span>
                    {effectiveBookingState === 'open'
                      ? isHi
                        ? 'आज ओपीडी उपलब्ध है'
                        : 'OPD Available Today'
                      : effectiveBookingState === 'full'
                        ? isHi
                          ? 'आज के टोकन पूर्ण'
                          : 'Today’s Tokens Full'
                        : isHi
                          ? 'बुकिंग शीघ्र खुलेगी'
                          : 'Booking Opens Soon'}
                  </span>
                </span>

                <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF3C7] px-2.5 py-1 text-xs font-bold text-[#B45309]">
                  <Star className="h-3.5 w-3.5 fill-[#F59E0B] text-[#F59E0B]" aria-hidden="true" />
                  <span>4.9/5 • {isHi ? '12.5k+ मरीज़' : '12.5k+ Visits'}</span>
                </span>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                <div>
                  <p className="text-[11px] font-semibold text-[#475569] uppercase">
                    {isHi ? 'अगला उपलब्ध टोकन' : 'Next Available Token'}
                  </p>
                  <p
                    data-testid="hero-serving-token"
                    className="mt-0.5 font-display text-2xl font-extrabold tabular-nums text-[#1D4ED8]"
                  >
                    {isLoadingSheet || nextToken === null
                      ? isHi
                        ? 'लोड हो रहा है…'
                        : 'Loading…'
                      : `Token #${nextToken}`}
                  </p>
                </div>
                <div className="border-l border-[#E2E8F0] pl-3">
                  <p className="text-[11px] font-semibold text-[#475569] uppercase">
                    {isHi ? 'अगला उपलब्ध समय' : 'Next Available Slot'}
                  </p>
                  <p className="mt-0.5 font-display text-base font-bold tabular-nums text-[#0F172A] sm:text-lg">
                    {isLoadingSheet ? (isHi ? 'लोड हो रहा है…' : 'Loading…') : expectedTime}
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-[#E2E8F0] pt-3 text-xs font-semibold text-[#475569]">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-[#2E5BFF]" aria-hidden="true" />
                <span>
                  {isLoadingSheet
                    ? isHi
                      ? 'लाइव टोकन लोड हो रहे हैं…'
                      : 'Loading live availability…'
                    : isHi
                      ? `आज ${remainingSlots}/${dailyLimit} टोकन उपलब्ध (${isBookingOpen ? 'खुला है' : 'बंद'})`
                      : `${remainingSlots} of ${dailyLimit} Tokens Available Today`}
                </span>
              </span>
              <Link
                href="/book"
                prefetch={true}
                className="font-bold text-[#1D4ED8] hover:underline"
              >
                {isHi ? 'टोकन बुक करें →' : 'Get Token →'}
              </Link>
            </div>
          </div>

          {/* 2. RIGHT WHITE ROUNDED CARD: Clinic Information & Consultation Details */}
          <div className="relative flex flex-col justify-between overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white p-5 text-[#0F172A] shadow-[0_22px_46px_-18px_rgba(15,23,42,0.16)] sm:p-6 lg:col-span-7">
            {/* Subtle Decorative Medical Helix Accent */}
            <svg
              aria-hidden="true"
              viewBox="0 0 120 200"
              className="pointer-events-none absolute -right-3 -bottom-4 h-40 w-24 text-[#2E5BFF]/10"
              fill="none"
            >
              <path
                d="M25 10 C85 45, 25 95, 85 130 C115 150, 45 180, 85 195"
                stroke="currentColor"
                strokeWidth="6"
                strokeLinecap="round"
              />
              <path
                d="M85 10 C25 45, 85 95, 25 130 C5 150, 75 180, 25 195"
                stroke="currentColor"
                strokeWidth="6"
                strokeLinecap="round"
              />
              <line x1="38" y1="30" x2="72" y2="30" stroke="currentColor" strokeWidth="4" />
              <line x1="34" y1="65" x2="76" y2="65" stroke="currentColor" strokeWidth="4" />
              <line x1="38" y1="100" x2="72" y2="100" stroke="currentColor" strokeWidth="4" />
              <line x1="34" y1="135" x2="76" y2="135" stroke="currentColor" strokeWidth="4" />
              <line x1="38" y1="170" x2="72" y2="170" stroke="currentColor" strokeWidth="4" />
            </svg>

            <div className="relative z-10 flex flex-wrap items-start justify-between gap-3">
              <div className="max-w-xl">
                <h2 className="font-display text-xl font-bold tracking-tight text-[#0F172A] sm:text-2xl">
                  {isHi ? 'क्लिनिक जानकारी एवं परामर्श विवरण' : 'We care beyond treatment'}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-[#475569] sm:text-sm">
                  {isHi
                    ? 'सही जांच, सरल भाषा में इलाज की समझ और निर्धारित समय पर ज़ीरो-वेट डिजिटल ओपीडी परामर्श।'
                    : 'Preventive care, accurate diagnosis, and punctual digital OPD consultations designed for zero waiting-room stress.'}
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-semibold text-[#1D4ED8]">
                <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isHi ? 'पंजीकृत विशेषज्ञ' : 'MCI Registered'}</span>
              </span>
            </div>

            {/* Clinic Info & Consultation Details Strip */}
            <div className="relative z-10 mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div className="flex items-center gap-2.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#2E5BFF]">
                  <CalendarClock className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-[#0F172A]">
                    {isHi ? 'ओपीडी समय' : 'OPD Hours'}
                  </p>
                  <p className="truncate text-[11px] text-[#475569]">
                    {liveTimings}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#2E5BFF]">
                  <MapPin className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-[#0F172A]">
                    {isHi ? 'क्लिनिक पता' : 'Clinic Location'}
                  </p>
                  <p className="truncate text-[11px] text-[#475569]">
                    {liveLocation}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#2E5BFF]">
                  <Activity className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-[#0F172A]">
                    {isHi ? 'परामर्श गति व भाषा' : 'Consultation Pace'}
                  </p>
                  <p className="truncate text-[11px] text-[#475569]">
                    {isHi
                      ? `${settings.patientsPerHour}/घंटा • हिन्दी/English`
                      : `${settings.patientsPerHour}/hr • Hindi & English`}
                  </p>
                </div>
              </div>
            </div>

            <div className="relative z-10 mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] pt-3 text-xs text-[#475569]">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Languages className="h-3.5 w-3.5 text-[#2E5BFF]" aria-hidden="true" />
                <span>{isHi ? qualifications.languagesHi : qualifications.languagesEn}</span>
              </span>
              <span className="font-semibold text-[#0F172A]">
                {livePhone}
              </span>
            </div>
          </div>
        </div>

        {/* Naturally Continuing Trust Bar Below the Fold */}
        <div className="mt-6 grid grid-cols-2 gap-3 rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-2xs sm:grid-cols-4 sm:p-5">
          {trustMetrics.map((metric) => (
            <div
              key={metric.id}
              className="flex items-center gap-3 border-[#E2E8F0] px-2 sm:border-r sm:last:border-r-0"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EFF6FF] text-[#1D4ED8]">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <p className="font-display text-lg font-extrabold tracking-tight tabular-nums text-[#0F172A] sm:text-xl">
                  {metric.value}
                </p>
                <p className="text-[11px] font-medium text-[#475569] sm:text-xs">
                  {isHi ? metric.labelHi : metric.labelEn}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
