'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft, CalendarCheck, CheckCircle2 } from 'lucide-react';
import { ProblemShowcase } from '@/src/components/ProblemShowcase';
import { useClinic } from '@/src/context/ClinicContext';

export default function ServicesPage() {
  const { language } = useClinic();
  const isHi = language === 'hi';

  return (
    <div className="w-full bg-[#F8FAFC]">
      {/* Dedicated Services Hero Banner in Royal Sapphire */}
      <section className="clinic-sapphire-hero relative overflow-hidden border-b border-[#E2E8F0] py-12 text-white sm:py-16">
        <div
          aria-hidden="true"
          className="clinic-architectural-grid pointer-events-none absolute inset-0"
        />
        <div className="relative z-10 mx-auto max-w-[1260px] px-4 sm:px-6 lg:px-8">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-white/85 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isHi ? 'होम पेज पर जाएं' : 'Back to Home'}</span>
          </Link>

          <h1 className="mt-4 font-display text-3xl font-bold tracking-tight sm:text-5xl">
            {isHi ? 'हमारी सभी चिकित्सा सेवाएं' : 'Clinical Treatments & Health Guide'}
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-white/90 sm:text-base">
            {isHi
              ? 'हर बीमारी के लिए स्पष्ट फोटो और सरल जानकारी दी गई है ताकि हर मरीज़ आसानी से अपनी समस्या समझकर सही समय पर टोकन बुक कर सके।'
              : 'Browse every condition with clear real-life photos and simple guidance. Tap any floating toggle below to preview and jump straight to booking.'}
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-4 text-xs font-semibold text-white/95 sm:text-sm">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 text-[#FDE68A]" aria-hidden="true" />
              <span>{isHi ? 'आसान फोटो चयन' : 'Visual Photo Selection'}</span>
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 text-[#FDE68A]" aria-hidden="true" />
              <span>{isHi ? 'हिन्दी और अंग्रेज़ी में सलाह' : 'Hindi & English Care'}</span>
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 text-[#FDE68A]" aria-hidden="true" />
              <span>{isHi ? 'तुरंत टोकन समय' : 'Instant Expected OPD Time'}</span>
            </span>
          </div>
        </div>
      </section>

      {/* Full Detailed Visual Problem Showcase */}
      <ProblemShowcase showFullDetails={true} />

      {/* Bottom Direct Booking Strip */}
      <section className="w-full border-t border-[#E2E8F0] bg-[#F8FAFC] py-12">
        <div className="mx-auto flex max-w-[1260px] flex-col items-start justify-between gap-5 px-4 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#0F172A]">
              {isHi
                ? 'क्या आपकी समस्या ऊपर सूची में नहीं है?'
                : 'Need a general consultation or report review?'}
            </h2>
            <p className="mt-1 text-sm text-[#475569]">
              {isHi
                ? 'आप सामान्य जांच चुनकर सीधे आज का टोकन बुक कर सकते हैं।'
                : 'Choose General Checkup on our booking counter to reserve your slot immediately.'}
            </p>
          </div>
          <Link
            href="/book"
            className="clinic-btn-dynamic inline-flex min-h-[48px] shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-6 py-3 text-sm font-bold text-white"
          >
            <CalendarCheck className="relative z-10 h-4 w-4" aria-hidden="true" />
            <span className="relative z-10">
              {isHi ? 'टोकन बुक करें' : 'Open Booking Counter'}
            </span>
          </Link>
        </div>
      </section>
    </div>
  );
}
