'use client';

import React from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  Loader2,
  MapPin,
  Phone,
  Printer,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { clinicConfig } from '@/src/config/clinicConfig';
import { useClinic } from '@/src/context/ClinicContext';

export function TokenReceipt() {
  const {
    isLoadingSheet,
    latestReceipt,
    setLatestReceipt,
    nextToken,
    expectedTime,
    bookedCount,
    dailyLimit,
    remainingSlots,
    dailySheetName,
    effectiveBookingState,
    settings,
    cms,
    language,
  } = useClinic();

  const isHi = language === 'hi';
  const isConfirmed = Boolean(latestReceipt);
  const displayTokenNo = latestReceipt ? latestReceipt.tokenNo : nextToken;
  const displayExpectedTime = latestReceipt ? latestReceipt.expectedTime : expectedTime;

  const handlePrintSlip = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  const handleDownloadSlip = () => {
    if (typeof window === 'undefined' || displayTokenNo === null) return;
    const slipLines = [
      '=============================================',
      `  ${cms.Clinic_Name} — DIGITAL OPD TOKEN SLIP`,
      `  ${cms.Doctor_Name} (${cms.Qualification})`,
      '=============================================',
      `Token Number       : #${displayTokenNo}`,
      `Expected Slot (IST): ${displayExpectedTime}`,
      `Date (IST)         : ${latestReceipt?.date || dailySheetName}`,
      `Patient Name       : ${latestReceipt?.patientName || 'Preview Slot'}`,
      `Mobile Number      : ${latestReceipt ? `+91 ${latestReceipt.mobile}` : 'Not Submitted Yet'}`,
      `Status             : ${latestReceipt ? 'Confirmed' : 'Live Preview'}`,
      '---------------------------------------------',
      `Clinic Address     : ${cms.Location_Address}`,
      `Reception Desk     : ${cms.Phone_Number}`,
      `Arrival Guidance   : Please arrive ${clinicConfig.opd.arrivalBufferMinutes} minutes before your expected IST slot.`,
      '=============================================',
    ].join('\n');

    const blob = new Blob([slipLines], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `OPD-Token-${displayTokenNo}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <aside
      aria-labelledby="token-receipt-heading"
      data-receipt-confirmed={isConfirmed ? 'true' : 'false'}
      className="flex h-full flex-col justify-between rounded-3xl border border-[#E2E8F0] bg-white p-5 shadow-[0_14px_34px_-18px_rgba(15,23,42,0.1)] sm:p-7"
    >
      <div>
        <div className="border-b border-[#F1F5F9] pb-4 text-center">
          <h2
            id="token-receipt-heading"
            className="font-display text-2xl font-bold text-[#0F172A]"
          >
            {isHi ? 'आपकी डिजिटल टोकन पर्ची' : 'Your Digital Token Slip'}
          </h2>
          <p className="mt-1 text-xs font-medium text-[#475569]">
            {cms.Clinic_Name} · {cms.Doctor_Name}
          </p>
        </div>

        {/* Giant High-Contrast Royal Sapphire Token Box */}
        <div className="mt-6 rounded-2xl border border-[#BFDBFE] bg-gradient-to-b from-[#EFF6FF] to-[#F8FAFC] p-6 text-center">
          {isConfirmed ? (
            <div className="mb-2 inline-flex items-center justify-center gap-1.5 rounded-full bg-[#DCFCE7] px-3 py-1 text-xs font-bold text-[#15803D]">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>{isHi ? 'आपका टोकन कन्फर्म हो गया है' : 'Token Confirmed'}</span>
            </div>
          ) : (
            <p className="mb-2 text-xs font-bold tracking-wider text-[#1D4ED8] uppercase">
              {effectiveBookingState === 'full'
                ? isHi
                  ? 'अगले दिन के टोकन का पूर्वावलोकन'
                  : 'Next Day Queue Preview'
                : isHi
                  ? 'लाइव अगला उपलब्ध टोकन'
                  : 'Next Available Token'}
            </p>
          )}

          {isLoadingSheet && displayTokenNo === null ? (
            <div
              data-testid="token-loading-state"
              className="my-3 inline-flex items-center justify-center gap-2 font-display text-2xl font-bold text-[#1D4ED8]"
            >
              <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
              <span>{isHi ? 'लाइव टोकन लोड हो रहा है…' : 'Loading Live Token…'}</span>
            </div>
          ) : (
            <p
              data-testid="token-number-display"
              className="font-display text-5xl font-extrabold tracking-tight tabular-nums text-[#1D4ED8] sm:text-6xl"
            >
              Token #{displayTokenNo}
            </p>
          )}

          <div className="mt-4 inline-flex items-center justify-center gap-2 rounded-xl border border-[#CBD5E1] bg-white px-4 py-2.5 text-sm font-bold tabular-nums text-[#0F172A] shadow-2xs">
            <Clock className="h-4 w-4 text-[#2E5BFF]" aria-hidden="true" />
            <span data-testid="expected-time-display">
              {isHi ? 'संभावित समय:' : 'Expected Time:'}{' '}
              {isLoadingSheet && !latestReceipt
                ? isHi
                  ? 'लोड हो रहा है…'
                  : 'Loading…'
                : displayExpectedTime}
            </span>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-xs font-semibold text-[#475569]">
            <span>
              {isLoadingSheet
                ? isHi
                  ? 'लाइव उपलब्धता लोड हो रही है…'
                  : 'Checking live slot availability…'
                : isHi
                  ? `आज बुक: ${bookedCount}/${dailyLimit} · शेष: ${remainingSlots}`
                  : `Booked Today: ${bookedCount} / ${dailyLimit} · Remaining: ${remainingSlots}`}
            </span>
          </div>

          {/* Patient Confirmation Details (Shown only for the current patient's own booking receipt) */}
          {latestReceipt && (
            <div className="mt-5 flex flex-col items-center gap-1.5 border-t border-[#DBEAFE] pt-4 text-xs text-[#475569]">
              <p className="text-base font-bold text-[#0F172A]">{latestReceipt.patientName}</p>
              <p className="font-mono font-semibold tabular-nums text-[#1D4ED8]">
                +91 {latestReceipt.mobile} · {latestReceipt.date}
              </p>
            </div>
          )}
        </div>

        {/* Live Clinic CMS Details Card */}
        <div className="mt-5 space-y-2.5 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-xs text-[#475569]">
          <div className="flex items-start gap-2.5">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#2E5BFF]" aria-hidden="true" />
            <div>
              <p className="font-bold text-[#0F172A]">{cms.Clinic_Name}</p>
              <p>{cms.Location_Address}</p>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <Phone className="h-4 w-4 shrink-0 text-[#2E5BFF]" aria-hidden="true" />
            <span className="font-mono font-semibold tabular-nums text-[#0F172A]">
              {cms.Phone_Number}
            </span>
            <span aria-hidden="true">·</span>
            <span>{cms.Clinic_Timings_Text}</span>
          </div>
        </div>

        {/* Simple Visual Next Steps */}
        <div className="mt-5 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-5">
          <div className="flex items-center gap-2 text-sm font-bold text-[#0F172A]">
            <ShieldCheck className="h-4 w-4 text-[#2E5BFF]" aria-hidden="true" />
            <span>{isHi ? 'क्लिनिक आने के आसान निर्देश' : 'Simple Visit Checklist'}</span>
          </div>

          <ol className="mt-3 space-y-2.5 text-sm text-[#475569]">
            <li className="flex items-start gap-2.5">
              <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#2E5BFF] font-mono text-[11px] font-bold text-white">
                1
              </span>
              <span>
                {isHi
                  ? 'इस टोकन नंबर को नीचे से डाउनलोड या प्रिंट करें।'
                  : 'Download or print your Digital Token Slip using the buttons below.'}
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#2E5BFF] font-mono text-[11px] font-bold text-white">
                2
              </span>
              <span>
                {isHi
                  ? `अपने संभावित समय से ${clinicConfig.opd.arrivalBufferMinutes} मिनट पहले क्लिनिक पहुंचें।`
                  : `Arrive at the clinic ${clinicConfig.opd.arrivalBufferMinutes} minutes before your expected time.`}
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#2E5BFF] font-mono text-[11px] font-bold text-white">
                3
              </span>
              <span>
                {isHi
                  ? 'रिसेप्शन काउंटर पर टोकन नंबर दिखाएं और पुरानी रिपोर्ट साथ लाएं।'
                  : 'Show your Token Number at reception and bring any previous lab reports.'}
              </span>
            </li>
          </ol>
        </div>
      </div>

      {/* Download / Print / Book Another Actions */}
      <div className="no-print mt-6 flex flex-wrap items-center justify-between gap-2.5 border-t border-[#F1F5F9] pt-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadSlip}
            disabled={displayTokenNo === null}
            data-testid="download-slip-btn"
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#2E5BFF] px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isHi ? 'पर्ची डाउनलोड करें' : 'Download Slip'}</span>
          </button>

          <button
            type="button"
            onClick={handlePrintSlip}
            disabled={displayTokenNo === null}
            data-testid="print-slip-btn"
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-3.5 py-2 text-xs font-bold text-[#0F172A] transition-colors hover:border-[#2E5BFF] hover:text-[#1D4ED8] disabled:opacity-50"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isHi ? 'प्रिंट करें' : 'Print Slip'}</span>
          </button>
        </div>

        {latestReceipt ? (
          <button
            type="button"
            onClick={() => setLatestReceipt(null)}
            className="inline-flex min-h-[42px] items-center gap-1.5 text-xs font-bold text-[#1D4ED8] hover:text-[#1E40AF]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isHi ? 'दूसरा टोकन बुक करें' : 'Book Another Patient'}</span>
          </button>
        ) : (
          <span className="text-xs font-medium tabular-nums text-[#475569]">
            {settings.patientsPerHour}{' '}
            {isHi ? 'मरीज़/घंटा · लाइव कतार' : 'patients/hr · Live OPD Queue'}
          </span>
        )}
      </div>
    </aside>
  );
}
