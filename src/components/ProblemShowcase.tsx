'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Activity,
  ArrowRight,
  Baby,
  Bone,
  CalendarCheck,
  CheckCircle2,
  ClipboardCheck,
  HeartPulse,
  Sparkles,
  Thermometer,
} from 'lucide-react';
import { ProblemCardItem, clinicConfig } from '@/src/config/clinicConfig';
import { ProblemImageKey, clinicMedia } from '@/src/config/clinicMedia';
import { useClinic } from '@/src/context/ClinicContext';

const PROBLEM_ICON_MAP: Record<ProblemImageKey, React.ComponentType<{ className?: string }>> = {
  fever: Thermometer,
  child: Baby,
  bp: HeartPulse,
  stomach: Activity,
  joint: Bone,
  general: ClipboardCheck,
};

export function ProblemShowcase({ showFullDetails = false }: { showFullDetails?: boolean }) {
  const router = useRouter();
  const { language, setPreselectedProblem, nextExpectedTime } = useClinic();
  const [activeId, setActiveId] = useState<string>(clinicConfig.problems[0]?.id ?? 'fever-cold');

  const isHi = language === 'hi';

  const activeProblem: ProblemCardItem =
    clinicConfig.problems.find((p) => p.id === activeId) ?? clinicConfig.problems[0];
  const activePhoto = clinicMedia.problemPhotos[activeProblem.imageKey];

  const handleBookForProblem = (problem: ProblemCardItem) => {
    setPreselectedProblem(problem.value);
    router.push('/book');
  };

  return (
    <section
      id="services"
      aria-labelledby="services-heading"
      className="w-full bg-white py-12 sm:py-16"
    >
      <div className="mx-auto max-w-[1260px] px-4 sm:px-6 lg:px-8">
        {/* Compact Editorial Header */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="inline-flex items-center gap-1.5 text-xs font-bold tracking-wider text-[#1D4ED8] uppercase">
              <Sparkles className="h-3.5 w-3.5 text-[#2E5BFF]" aria-hidden="true" />
              <span>
                {isHi
                  ? 'फोटो देखकर अपनी बीमारी चुनें · इंटरैक्टिव टॉगल'
                  : 'Visual Symptom Selector · Tap Any Floating Toggle'}
              </span>
            </p>
            <h2
              id="services-heading"
              className="mt-1 font-display text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl"
            >
              {isHi ? 'हम किन समस्याओं का इलाज करते हैं' : 'Clinical Treatments & Specialties'}
            </h2>
          </div>

          {!showFullDetails && (
            <Link
              href="/services"
              prefetch={true}
              className="inline-flex shrink-0 items-center gap-1.5 text-xs font-bold text-[#1D4ED8] transition-colors hover:text-[#1E40AF] sm:text-sm"
            >
              <span>{isHi ? 'पूरा सर्विस पेज खोलें' : 'Explore All Treatments'}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          )}
        </div>

        {/* Floating Interactive Toggle Bar (Visual Photo + Bilingual Label) */}
        <div
          role="tablist"
          aria-label={isHi ? 'स्वास्थ्य समस्याएं चुनें' : 'Select a Health Problem'}
          className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
        >
          {clinicConfig.problems.map((problem) => {
            const isSelected = problem.id === activeProblem.id;
            const thumb = clinicMedia.problemPhotos[problem.imageKey];
            const IconComp = PROBLEM_ICON_MAP[problem.imageKey] ?? ClipboardCheck;

            return (
              <button
                key={problem.id}
                type="button"
                role="tab"
                id={`tab-${problem.id}`}
                aria-selected={isSelected}
                aria-controls={`panel-${problem.id}`}
                data-testid={`service-toggle-${problem.id}`}
                onClick={() => setActiveId(problem.id)}
                className={`clinic-floating-toggle group relative flex items-center gap-3.5 rounded-2xl border p-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2E5BFF] ${
                  isSelected
                    ? 'border-[#1D4ED8] bg-gradient-to-br from-[#2E5BFF] to-[#1D4ED8] text-white shadow-[0_16px_32px_-12px_rgba(29,78,216,0.55)]'
                    : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] shadow-2xs hover:border-[#2E5BFF]/60 hover:bg-white'
                }`}
              >
                {/* Clear Photo Avatar inside Floating Toggle for low-literacy recognition */}
                <div
                  className={`relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border ${
                    isSelected ? 'border-white/40' : 'border-[#CBD5E1]'
                  }`}
                >
                  <Image
                    src={thumb}
                    alt={isHi ? problem.titleHi : problem.titleEn}
                    fill
                    placeholder="blur"
                    quality={75}
                    sizes="48px"
                    className="object-cover"
                  />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <IconComp
                      className={`h-3.5 w-3.5 shrink-0 ${
                        isSelected ? 'text-[#FDE68A]' : 'text-[#2E5BFF]'
                      }`}
                    />
                    <p className="text-xs font-bold leading-snug sm:text-sm">
                      {isHi ? problem.titleHi : problem.titleEn}
                    </p>
                  </div>
                  <p
                    className={`mt-0.5 text-[11px] font-medium leading-tight ${
                      isSelected ? 'text-[#DBEAFE]' : 'text-[#475569]'
                    }`}
                  >
                    {isHi ? problem.titleEn : problem.titleHi}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Active Floating Spotlight Card (Instant Visual Photo/Video + 1-Tap Preselected Booking) */}
        <div
          role="tabpanel"
          id={`panel-${activeProblem.id}`}
          aria-labelledby={`tab-${activeProblem.id}`}
          className="mt-6 overflow-hidden rounded-3xl border border-[#DBEAFE] bg-gradient-to-br from-[#F8FAFC] via-white to-[#EFF6FF] p-5 shadow-[0_20px_50px_-24px_rgba(29,78,216,0.2)] sm:p-7"
        >
          <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
            {/* Left: Visual Problem Photo / Video Preview */}
            <div className="lg:col-span-5">
              <div className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl border border-[#CBD5E1] bg-[#EFF6FF] shadow-sm">
                {activeProblem.videoUrl ? (
                  <video
                    key={activeProblem.videoUrl}
                    src={activeProblem.videoUrl}
                    poster={activePhoto.src}
                    autoPlay
                    muted
                    loop
                    playsInline
                    preload="metadata"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <Image
                    src={activePhoto}
                    alt={isHi ? activeProblem.titleHi : activeProblem.titleEn}
                    fill
                    placeholder="blur"
                    quality={80}
                    sizes="(max-width: 1024px) 100vw, 440px"
                    className="object-cover"
                  />
                )}

                <div className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A]/88 px-3 py-1 text-xs font-semibold text-white">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#38BDF8]" aria-hidden="true" />
                  <span>{isHi ? 'तुरंत ओपीडी परामर्श' : 'Direct Specialist OPD'}</span>
                </div>
              </div>
            </div>

            {/* Right: Simple Bilingual Explanation + Dynamic Sapphire 3D Booking Button */}
            <div className="flex flex-col justify-between lg:col-span-7">
              <div>
                <div className="inline-flex items-center gap-2 rounded-lg bg-[#EFF6FF] px-3 py-1 text-xs font-bold text-[#1D4ED8] border border-[#BFDBFE]">
                  <span>{isHi ? activeProblem.titleEn : activeProblem.titleHi}</span>
                </div>

                <h3 className="mt-2.5 font-display text-2xl font-bold text-[#0F172A] sm:text-3xl">
                  {isHi ? activeProblem.titleHi : activeProblem.titleEn}
                </h3>

                <p className="mt-2 text-sm font-semibold text-[#0F172A] sm:text-base">
                  {isHi ? activeProblem.shortCueHi : activeProblem.shortCueEn}
                </p>

                <p className="mt-1.5 text-xs leading-relaxed text-[#475569] sm:text-sm">
                  {isHi ? activeProblem.detailsHi : activeProblem.detailsEn}
                </p>
              </div>

              <div className="mt-6 flex flex-col gap-3 border-t border-[#E2E8F0] pt-4 sm:flex-row sm:items-center sm:justify-between">
                <button
                  type="button"
                  data-testid="spotlight-book-btn"
                  onClick={() => handleBookForProblem(activeProblem)}
                  className="clinic-btn-dynamic group inline-flex min-h-[52px] items-center justify-center gap-3 rounded-2xl px-6 py-3 text-sm font-bold text-white sm:text-base"
                >
                  <CalendarCheck className="relative z-10 h-5 w-5 shrink-0" aria-hidden="true" />
                  <span className="relative z-10">
                    {isHi
                      ? `${activeProblem.titleHi} का टोकन बुक करें`
                      : `Book Token for ${activeProblem.titleEn}`}
                  </span>
                  <ArrowRight
                    className="relative z-10 h-4 w-4 transition-transform duration-200 group-hover:translate-x-1"
                    aria-hidden="true"
                  />
                </button>

                <span className="text-xs font-semibold tabular-nums text-[#475569]">
                  {isHi
                    ? `अगला उपलब्ध समय: ${nextExpectedTime}`
                    : `Next expected slot: ${nextExpectedTime}`}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
