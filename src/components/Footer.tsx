'use client';

import React from 'react';
import Link from 'next/link';
import { Clock, MapPin, Phone } from 'lucide-react';
import { clinicConfig } from '@/src/config/clinicConfig';
import { useClinic } from '@/src/context/ClinicContext';

export function Footer() {
  const { language } = useClinic();
  const isHi = language === 'hi';
  const { branding } = clinicConfig;

  return (
    <footer
      id="footer"
      className="w-full border-t border-[#E2E8F0] bg-[#0F172A] text-white"
    >
      <div className="mx-auto max-w-[1260px] px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
          {/* Clinic Brand Summary */}
          <div className="md:col-span-5">
            <h2 className="font-display text-xl font-bold text-white">
              {isHi ? branding.clinicNameHi : branding.clinicName}
            </h2>
            <p className="mt-1 text-sm font-semibold text-[#6B8EFF]">
              {isHi ? branding.doctorNameHi : branding.doctorName} · {branding.qualifications.degree}
            </p>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-[#94A3B8]">
              {isHi ? branding.doctorBioHi : branding.doctorBioEn}
            </p>
          </div>

          {/* Contact & Hours */}
          <div className="space-y-2.5 text-sm text-[#CBD5E1] md:col-span-4">
            <p className="flex items-start gap-2.5">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#6B8EFF]" aria-hidden="true" />
              <span>{isHi ? branding.locationHi : branding.locationEn}</span>
            </p>
            <p className="flex items-center gap-2.5">
              <Phone className="h-4 w-4 shrink-0 text-[#6B8EFF]" aria-hidden="true" />
              <span className="font-mono tabular-nums">{branding.phoneDisplay}</span>
            </p>
            <p className="flex items-center gap-2.5">
              <Clock className="h-4 w-4 shrink-0 text-[#6B8EFF]" aria-hidden="true" />
              <span>{isHi ? branding.opdHoursDisplayHi : branding.opdHoursDisplayEn}</span>
            </p>
          </div>

          {/* Separate Page Links */}
          <div className="flex flex-col gap-2 text-sm font-semibold text-[#CBD5E1] md:col-span-3 md:items-end">
            <Link href="/" className="hover:text-white">
              {isHi ? 'होम पेज' : 'Home'}
            </Link>
            <Link href="/services" className="hover:text-white">
              {isHi ? 'सेवाएं एवं बीमारियाँ' : 'Treatments & Services'}
            </Link>
            <Link href="/about" className="hover:text-white">
              {isHi ? 'डॉक्टर व क्लिनिक परिचय' : 'About Doctor & Clinic'}
            </Link>
            <Link href="/book" className="hover:text-white">
              {isHi ? 'टोकन बुकिंग' : 'Book Appointment'}
            </Link>
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-2 border-t border-white/10 pt-6 text-xs text-[#94A3B8] sm:flex-row sm:items-center sm:justify-between">
          <span>
            © {new Date().getFullYear()} {isHi ? branding.clinicNameHi : branding.clinicName} ·{' '}
            {branding.qualifications.registrationNo}
          </span>
          <span>
            {isHi
              ? 'दैनिक टोकन बुकिंग समय: सुबह 7:00 बजे – सुबह 9:00 बजे IST'
              : 'Daily Online Token Booking Window: 7:00 AM – 9:00 AM IST'}
          </span>
        </div>
      </div>
    </footer>
  );
}
