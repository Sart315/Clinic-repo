'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { BookingTimer } from '@/src/components/BookingTimer';
import { AppointmentForm } from '@/src/components/AppointmentForm';
import { TokenReceipt } from '@/src/components/TokenReceipt';
import { useClinic } from '@/src/context/ClinicContext';

export default function BookingPage() {
  const { language } = useClinic();
  const isHi = language === 'hi';

  return (
    <div className="w-full bg-[#F8FAFC] py-8 sm:py-12">
      <div className="mx-auto max-w-[1260px] px-4 sm:px-6 lg:px-8">
        {/* Return Link */}
        <div className="no-print mb-5 flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm font-bold text-[#475569] transition-colors hover:text-[#1D4ED8]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>{isHi ? 'होम पेज पर वापस जाएं' : 'Back to Clinic Home'}</span>
          </Link>
          <span className="text-xs font-semibold text-[#475569]">
            {isHi ? 'आसान फोटो-टैप टोकन बुकिंग' : 'Visual Photo-Tap OPD Token Counter'}
          </span>
        </div>

        {/* Live Analog + Flip-Digital IST Clock in Royal Sapphire */}
        <BookingTimer />

        {/* Two-Column Accessible Booking Form + Digital Token Slip */}
        <div className="mt-7 grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12 lg:gap-8">
          <div className="lg:col-span-7">
            <AppointmentForm />
          </div>
          <div className="lg:col-span-5">
            <TokenReceipt />
          </div>
        </div>
      </div>
    </div>
  );
}
