'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  Printer,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { clinicConfig } from '@/src/config/clinicConfig';
import { clinicMedia } from '@/src/config/clinicMedia';
import { useClinic } from '@/src/context/ClinicContext';

export function TokenReceipt() {
  const {
    latestReceipt,
    setLatestReceipt,
    appointments,
    nextTokenNumber,
    nextExpectedTime,
    totalTodayRows,
    dailySheetName,
    googleSheetConnected,
    spreadsheetUrl,
    connectGoogleSheet,
    refreshLiveSheetState,
    effectiveBookingState,
    settings,
    language,
    preselectedProblem,
  } = useClinic();

  const [isRechecking, setIsRechecking] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  const isHi = language === 'hi';
  const isConfirmed = Boolean(latestReceipt);
  const displayTokenNo = latestReceipt ? latestReceipt.tokenNo : nextTokenNumber;
  const displayExpectedTime = latestReceipt ? latestReceipt.expectedTime : nextExpectedTime;

  const handleManualRecheck = async () => {
    if (isRechecking) return;
    setIsRechecking(true);
    setSyncNotice(null);
    try {
      await refreshLiveSheetState();
      setSyncNotice(
        isHi
          ? `शीट (${dailySheetName}) री-चेक हो गई: अगला उपलब्ध टोकन #${nextTokenNumber}`
          : `Sheet (${dailySheetName}) rechecked: Next available is Token #${nextTokenNumber}`
      );
    } finally {
      setIsRechecking(false);
    }
  };

  const handleConnectSheet = async () => {
    if (isConnecting) return;
    setIsConnecting(true);
    setSyncNotice(null);
    try {
      const res = await connectGoogleSheet();
      setSyncNotice(
        res.ok
          ? isHi
            ? `गूगल शीट (${dailySheetName}) ऑटो-क्रिएट और कनेक्ट हो गई!`
            : `Live Google Sheet (${dailySheetName}) auto-created and synced!`
          : res.error || 'Could not connect Google Sheet.'
      );
    } finally {
      setIsConnecting(false);
    }
  };

  const matchedProblem = clinicConfig.problems.find(
    (p) => p.value === (latestReceipt?.problem || preselectedProblem)
  );

  const handlePrintSlip = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  const handleDownloadSlip = () => {
    if (typeof window === 'undefined') return;
    const slipLines = [
      '=============================================',
      `  ${clinicConfig.branding.clinicName} — DIGITAL OPD TOKEN SLIP`,
      `  ${clinicConfig.branding.doctorName} (${clinicConfig.branding.qualifications.degree})`,
      '=============================================',
      `Token Number       : #${displayTokenNo}`,
      `Expected Slot (IST): ${displayExpectedTime}`,
      `Date / Sheet Tab   : ${latestReceipt?.date || dailySheetName}`,
      `Patient Name       : ${latestReceipt?.patientName || 'Preview Slot'}`,
      `Mobile Number      : ${latestReceipt ? `+91 ${latestReceipt.mobile}` : 'Not Submitted Yet'}`,
      `Selected Service   : ${latestReceipt?.problem || matchedProblem?.titleEn || 'General Consultation'}`,
      `Status             : ${latestReceipt ? 'Confirmed (Waiting)' : 'Live Preview'}`,
      '---------------------------------------------',
      `Clinic Address     : ${clinicConfig.branding.locationEn}`,
      `Reception Desk     : ${clinicConfig.branding.phoneDisplay}`,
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
            {isHi ? clinicConfig.branding.clinicNameHi : clinicConfig.branding.clinicName} ·{' '}
            {isHi ? clinicConfig.branding.doctorNameHi : clinicConfig.branding.doctorName}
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
            <p className="mb-2 text-xs font-bold text-[#1D4ED8] uppercase tracking-wider">
              {effectiveBookingState === 'full'
                ? isHi
                  ? 'अगले दिन के टोकन का पूर्वावलोकन'
                  : 'Next Day Queue Preview'
                : isHi
                  ? 'लाइव अगला उपलब्ध टोकन'
                  : 'Next Available Token Preview'}
            </p>
          )}

          <p
            data-testid="token-number-display"
            className="font-display text-5xl font-extrabold tracking-tight tabular-nums text-[#1D4ED8] sm:text-6xl"
          >
            Token #{displayTokenNo}
          </p>

          <div className="mt-4 inline-flex items-center justify-center gap-2 rounded-xl border border-[#CBD5E1] bg-white px-4 py-2.5 text-sm font-bold tabular-nums text-[#0F172A] shadow-2xs">
            <Clock className="h-4 w-4 text-[#2E5BFF]" aria-hidden="true" />
            <span data-testid="expected-time-display">
              {isHi ? 'संभावित समय:' : 'Expected Time:'} {displayExpectedTime}
            </span>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-xs font-semibold text-[#475569]">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#DBEAFE] bg-white px-2.5 py-1 text-[11px] font-bold text-[#1E40AF]">
              <FileSpreadsheet className="h-3.5 w-3.5 text-[#2E5BFF]" aria-hidden="true" />
              <span>
                {isHi
                  ? `आज की शीट (${dailySheetName}): ${totalTodayRows} बुक`
                  : `Daily Sheet (${dailySheetName}): ${totalTodayRows} Booked`}
              </span>
            </span>

            <button
              type="button"
              onClick={handleManualRecheck}
              disabled={isRechecking}
              data-testid="recheck-sheet-btn"
              className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-bold text-[#0F172A] transition-colors hover:border-[#2E5BFF] hover:text-[#1D4ED8] disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3 w-3 ${isRechecking ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{isHi ? 'शीट री-चेक करें' : 'Recheck Google Sheet'}</span>
            </button>

            {googleSheetConnected && spreadsheetUrl ? (
              <a
                href={spreadsheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="receipt-open-google-sheet-link"
                className="inline-flex items-center gap-1 rounded-lg bg-[#15803D] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#166534]"
              >
                <span>{isHi ? 'गूगल शीट खोलें' : 'Open Google Sheet'}</span>
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            ) : (
              <button
                type="button"
                onClick={handleConnectSheet}
                disabled={isConnecting}
                data-testid="receipt-connect-google-sheet-btn"
                className="inline-flex items-center gap-1 rounded-lg bg-[#1D4ED8] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#1E40AF] disabled:opacity-60"
              >
                {isConnecting ? (
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                ) : (
                  <FileSpreadsheet className="h-3 w-3" aria-hidden="true" />
                )}
                <span>
                  {isHi ? 'गूगल शीट ऑटो-क्रिएट करें' : 'Auto-Create Google Sheet'}
                </span>
              </button>
            )}
          </div>

          {syncNotice && (
            <p
              data-testid="sheet-sync-notice"
              className="mt-2 rounded-lg border border-[#BFDBFE] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1E3A8A]"
            >
              {syncNotice}
            </p>
          )}

          {/* Patient & Visual Problem Confirmation */}
          {latestReceipt && (
            <div className="mt-5 flex flex-col items-center gap-1.5 border-t border-[#DBEAFE] pt-4 text-xs text-[#475569]">
              <p className="text-base font-bold text-[#0F172A]">{latestReceipt.patientName}</p>
              <p className="font-mono font-semibold tabular-nums text-[#1D4ED8]">
                +91 {latestReceipt.mobile} · {latestReceipt.date}
              </p>
            </div>
          )}

          {matchedProblem && (
            <div className="mt-4 flex items-center gap-3 rounded-xl border border-[#CBD5E1] bg-white p-2.5 text-left">
              <div className="relative h-12 w-16 shrink-0 overflow-hidden rounded-lg bg-[#EFF6FF]">
                <Image
                  src={clinicMedia.problemPhotos[matchedProblem.imageKey]}
                  alt={isHi ? matchedProblem.titleHi : matchedProblem.titleEn}
                  fill
                  placeholder="blur"
                  quality={78}
                  sizes="64px"
                  className="object-cover"
                />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-[#475569]">
                  {isHi ? 'चुनी गई समस्या' : 'Selected Service'}
                </p>
                <p className="truncate text-xs font-bold text-[#0F172A]">
                  {isHi ? matchedProblem.titleHi : matchedProblem.titleEn}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Today's Live Google Sheet Queue List (Shows all website + manual sheet entries) */}
        <div
          data-testid="live-sheet-queue-card"
          className="mt-5 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#0F172A]">
              <FileSpreadsheet className="h-4 w-4 text-[#2E5BFF]" aria-hidden="true" />
              <span>
                {isHi
                  ? `आज की लाइव शीट बुकिंग (${dailySheetName})`
                  : `Today's Live Sheet Bookings (${dailySheetName})`}
              </span>
            </div>
            <span className="rounded-full bg-[#DBEAFE] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#1D4ED8]">
              {isHi ? `अगला: #${nextTokenNumber}` : `Next: #${nextTokenNumber}`}
            </span>
          </div>

          {appointments.length === 0 ? (
            <p className="mt-2 text-xs text-[#64748B]">
              {isHi
                ? 'आज की शीट में अभी कोई बुकिंग नहीं है। पहली बुकिंग टोकन #1 से शुरू होगी।'
                : 'No bookings in today’s sheet yet. First booking starts at Token #1.'}
            </p>
          ) : (
            <ul className="mt-2.5 max-h-36 space-y-1.5 overflow-y-auto pr-1">
              {appointments.map((apt) => (
                <li
                  key={apt.id || `sheet-row-${apt.tokenNo}`}
                  data-testid={`live-sheet-row-${apt.tokenNo}`}
                  className="flex items-center justify-between rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <span className="inline-flex h-6 min-w-[32px] items-center justify-center rounded-lg bg-[#EFF6FF] px-1.5 font-mono text-xs font-extrabold text-[#1D4ED8]">
                      #{apt.tokenNo}
                    </span>
                    <div>
                      <p className="font-bold text-[#0F172A]">{apt.patientName}</p>
                      <p className="text-[10px] text-[#64748B]">{apt.problem}</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="font-mono text-xs font-bold text-[#0F172A]">
                      {apt.expectedTime}
                    </p>
                    <p className="text-[10px] font-semibold text-[#15803D]">{apt.status}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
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
            data-testid="download-slip-btn"
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#2E5BFF] px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#1D4ED8]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isHi ? 'पर्ची डाउनलोड करें' : 'Download Slip'}</span>
          </button>

          <button
            type="button"
            onClick={handlePrintSlip}
            data-testid="print-slip-btn"
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-3.5 py-2 text-xs font-bold text-[#0F172A] transition-colors hover:border-[#2E5BFF] hover:text-[#1D4ED8]"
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
