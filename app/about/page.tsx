'use client';

import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  ArrowLeft,
  Award,
  BadgeCheck,
  CalendarCheck,
  Clock,
  GraduationCap,
  HeartHandshake,
  Languages,
  MapPin,
  Phone,
  ShieldCheck,
} from 'lucide-react';
import { clinicConfig } from '@/src/config/clinicConfig';
import { clinicMedia } from '@/src/config/clinicMedia';
import { useClinic } from '@/src/context/ClinicContext';

export default function AboutPage() {
  const { language, cms, settings } = useClinic();
  const isHi = language === 'hi';
  const { branding } = clinicConfig;
  const { qualifications } = branding;

  const clinicNameDisplay = cms.Clinic_Name || (isHi ? branding.clinicNameHi : branding.clinicName);
  const doctorNameDisplay = cms.Doctor_Name || (isHi ? branding.doctorNameHi : branding.doctorName);
  const qualificationDisplay = cms.Qualification || qualifications.degree;
  const locationDisplay = cms.Location_Address || (isHi ? branding.locationHi : branding.locationEn);
  const phoneDisplay = cms.Phone_Number || branding.phoneDisplay;
  const timingsDisplay =
    cms.Clinic_Timings_Text || (isHi ? branding.opdHoursDisplayHi : branding.opdHoursDisplayEn);

  const carePillars = [
    {
      num: '01',
      titleEn: 'Clear Language for Every Family',
      titleHi: 'हर परिवार के लिए सरल भाषा',
      bodyEn:
        'We explain diagnoses, diet, and medicine timings slowly in plain Hindi or English — never rushing patients or confusing them with heavy medical jargon.',
      bodyHi:
        'हम बीमारी, परहेज़ और दवाई का समय आराम से सरल हिन्दी या अंग्रेज़ी में समझाते हैं ताकि घर के बुजुर्ग भी सब कुछ साफ समझ सकें।',
    },
    {
      num: '02',
      titleEn: 'Respect for Your Time (Zero-Wait OPD)',
      titleHi: 'आपके समय का सम्मान (बिना लंबी लाइन)',
      bodyEn: `Each token calculates your expected arrival slot automatically from our ${settings.patientsPerHour} patients/hour consultation pace so you spend minutes, not hours, waiting.`,
      bodyHi: `हर टोकन पर आपका सही संभावित समय (${settings.patientsPerHour} मरीज़/घंटा) तुरंत दिखता है ताकि आपको घंटों इंतज़ार न करना पड़े।`,
    },
    {
      num: '03',
      titleEn: 'Honest, Evidence-Based Treatment',
      titleHi: 'ईमानदार और प्रमाणित उपचार',
      bodyEn:
        'Only necessary lab tests and safe, affordable prescriptions — focused on long-term recovery for children, adults, and senior citizens.',
      bodyHi:
        'केवल ज़रूरी जांच और सुरक्षित, किफ़ायती दवाइयाँ — बच्चों, बड़ों और बुजुर्गों की सेहत हमारी पहली प्राथमिकता है।',
    },
  ];

  return (
    <div className="w-full bg-[#F8FAFC]">
      {/* Top Banner in Royal Sapphire */}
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
            {isHi ? 'डॉक्टर व क्लिनिक का परिचय' : 'About Our Doctor & Clinic'}
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-white/90 sm:text-base">
            {isHi
              ? `${clinicNameDisplay} में ${doctorNameDisplay} के नेतृत्व में आधुनिक, स्वच्छ और भरोसेमंद चिकित्सा सेवा।`
              : `Meet ${doctorNameDisplay} at ${clinicNameDisplay} — combining clinical rigor with warm, accessible family healthcare.`}
          </p>
        </div>
      </section>

      {/* Doctor Detailed Biography & Credentials */}
      <section className="py-14 sm:py-20">
        <div className="mx-auto max-w-[1260px] px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <div className="clinic-sapphire-hero relative flex aspect-[3/4] w-full items-end justify-center overflow-hidden rounded-3xl border border-[#CBD5E1] shadow-lg lg:h-full lg:min-h-[460px]">
                <div
                  aria-hidden="true"
                  className="clinic-architectural-grid pointer-events-none absolute inset-0"
                />
                <Image
                  src={clinicMedia.doctorCutout}
                  alt={doctorNameDisplay}
                  fill
                  priority
                  quality={82}
                  sizes="(max-width: 1024px) 100vw, 40vw"
                  className="object-contain object-bottom pt-6 drop-shadow-[0_20px_32px_rgba(15,23,42,0.3)]"
                />
              </div>
            </div>

            <div className="flex flex-col justify-between rounded-3xl border border-[#E2E8F0] bg-white p-6 shadow-xs sm:p-9 lg:col-span-7">
              <div>
                <p className="text-xs font-bold tracking-wider text-[#1D4ED8] uppercase">
                  {isHi ? branding.doctorTitleHi : branding.doctorTitleEn}
                </p>
                <h2 className="mt-1.5 font-display text-3xl font-bold text-[#0F172A]">
                  {doctorNameDisplay}
                </h2>
                <p className="mt-1 text-base font-bold text-[#2E5BFF]">
                  {qualificationDisplay}
                </p>

                <p className="mt-4 text-sm leading-relaxed text-[#475569] sm:text-base">
                  {isHi ? branding.doctorBioHi : branding.doctorBioEn}
                </p>

                <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                    <GraduationCap className="h-5 w-5 text-[#2E5BFF]" aria-hidden="true" />
                    <p className="mt-2 text-xs font-semibold text-[#475569]">
                      {isHi ? 'शिक्षा व फेलोशिप' : 'Education & Fellowship'}
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-[#0F172A]">
                      {isHi ? qualifications.fellowshipHi : qualifications.fellowshipEn}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                    <Award className="h-5 w-5 text-[#2E5BFF]" aria-hidden="true" />
                    <p className="mt-2 text-xs font-semibold text-[#475569]">
                      {isHi ? 'चिकित्सीय अनुभव' : 'Clinical Experience'}
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-[#0F172A]">
                      {isHi ? qualifications.experienceHi : qualifications.experienceEn}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                    <BadgeCheck className="h-5 w-5 text-[#2E5BFF]" aria-hidden="true" />
                    <p className="mt-2 text-xs font-semibold text-[#475569]">
                      {isHi ? 'पंजीकरण संख्या' : 'Medical Registration'}
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-[#0F172A]">
                      {qualifications.registrationNo}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                    <Languages className="h-5 w-5 text-[#2E5BFF]" aria-hidden="true" />
                    <p className="mt-2 text-xs font-semibold text-[#475569]">
                      {isHi ? 'परामर्श भाषाएं' : 'Spoken Languages'}
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-[#0F172A]">
                      {isHi ? qualifications.languagesHi : qualifications.languagesEn}
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-8 flex flex-wrap gap-3 border-t border-[#F1F5F9] pt-6">
                <Link
                  href="/book"
                  className="clinic-btn-dynamic inline-flex min-h-[48px] items-center gap-2 rounded-xl px-6 py-3 text-sm font-bold text-white"
                >
                  <CalendarCheck className="relative z-10 h-4 w-4" aria-hidden="true" />
                  <span className="relative z-10">
                    {isHi ? 'डॉक्टर से मिलने का टोकन लें' : 'Book Appointment'}
                  </span>
                </Link>
                <Link
                  href="/services"
                  className="clinic-btn-secondary inline-flex min-h-[48px] items-center rounded-xl border border-[#CBD5E1] px-5 py-3 text-sm font-bold text-[#0F172A] hover:border-[#2E5BFF] hover:text-[#1D4ED8]"
                >
                  {isHi ? 'सभी सेवाएं देखें' : 'Explore Treatments'}
                </Link>
              </div>
            </div>
          </div>

          {/* 3 Care Philosophy Pillars */}
          <div className="mt-14 grid grid-cols-1 gap-6 md:grid-cols-3">
            {carePillars.map((pillar) => (
              <div
                key={pillar.num}
                className="rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-2xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-display text-2xl font-extrabold tabular-nums text-[#2E5BFF]">
                    {pillar.num}.
                  </span>
                  <HeartHandshake className="h-5 w-5 text-[#2E5BFF]/70" aria-hidden="true" />
                </div>
                <h3 className="mt-3 font-display text-xl font-bold text-[#0F172A]">
                  {isHi ? pillar.titleHi : pillar.titleEn}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#475569]">
                  {isHi ? pillar.bodyHi : pillar.bodyEn}
                </p>
              </div>
            ))}
          </div>

          {/* Clinic Location Strip */}
          <div className="mt-12 flex flex-col justify-between gap-6 rounded-3xl border border-[#DBEAFE] bg-[#EFF6FF] p-6 sm:flex-row sm:items-center sm:p-8">
            <div className="space-y-2 text-sm text-[#0F172A]">
              <p className="flex items-center gap-2 font-bold text-[#1D4ED8]">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                <span>{isHi ? 'क्लिनिक संपर्क एवं पता' : 'Clinic Address & OPD Hours'}</span>
              </p>
              <p className="flex items-center gap-2 text-[#475569]">
                <MapPin className="h-4 w-4 shrink-0 text-[#2E5BFF]" aria-hidden="true" />
                <span>{locationDisplay}</span>
              </p>
              <p className="flex items-center gap-2 text-[#475569]">
                <Clock className="h-4 w-4 shrink-0 text-[#2E5BFF]" aria-hidden="true" />
                <span>{timingsDisplay}</span>
              </p>
              <p className="flex items-center gap-2 font-mono font-semibold text-[#475569]">
                <Phone className="h-4 w-4 shrink-0 text-[#2E5BFF]" aria-hidden="true" />
                <span>{phoneDisplay}</span>
              </p>
            </div>
            <Link
              href="/book"
              className="clinic-btn-dynamic inline-flex min-h-[48px] shrink-0 items-center justify-center rounded-xl px-6 py-3 text-sm font-bold text-white"
            >
              <span className="relative z-10">
                {isHi ? 'आज का टोकन बुक करें' : 'Reserve Today’s Token'}
              </span>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
