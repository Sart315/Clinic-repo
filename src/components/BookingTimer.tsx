'use client';

import React, { memo, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Clock, Lock } from 'lucide-react';
import { useClinic } from '@/src/context/ClinicContext';
import {
  ISTClockDisplay,
  evaluateBookingWindowIST,
  getISTClockDisplay,
} from '@/src/utils/clinicLogic';

// Precompute static 12-hour analog dial tick marks once (zero trig per tick)
const HOUR_TICKS = Array.from({ length: 12 }, (_, i) => {
  const angle = (i * 30 * Math.PI) / 180;
  const isQuarter = i % 3 === 0;
  const rOuter = 47;
  const rInner = isQuarter ? 38 : 42;
  return {
    index: i,
    isQuarter,
    x1: Number((60 + rInner * Math.sin(angle)).toFixed(2)),
    y1: Number((60 - rInner * Math.cos(angle)).toFixed(2)),
    x2: Number((60 + rOuter * Math.sin(angle)).toFixed(2)),
    y2: Number((60 - rOuter * Math.cos(angle)).toFixed(2)),
  };
});

const LiveAnalogDial = memo(function LiveAnalogDial({
  clock,
  isAlert,
}: {
  clock: ISTClockDisplay;
  isAlert: boolean;
}) {
  const hourAngle = Number(clock.hourDeg.toFixed(1));
  const minuteAngle = Number(clock.minuteDeg.toFixed(1));
  const secondAngle = Number(clock.secondDeg.toFixed(1));

  return (
    <div
      aria-hidden="true"
      className="relative flex h-24 w-24 shrink-0 items-center justify-center rounded-full border-2 border-white/30 bg-white/15 shadow-inner sm:h-28 sm:w-28"
    >
      <svg viewBox="0 0 120 120" className="h-full w-full p-1.5">
        <circle
          cx="60"
          cy="60"
          r="54"
          fill="rgba(255,255,255,0.97)"
          stroke={isAlert ? '#F59E0B' : '#2E5BFF'}
          strokeWidth="3"
        />

        {HOUR_TICKS.map((tick) => (
          <line
            key={tick.index}
            x1={tick.x1}
            y1={tick.y1}
            x2={tick.x2}
            y2={tick.y2}
            stroke={tick.isQuarter ? '#0F172A' : '#94A3B8'}
            strokeWidth={tick.isQuarter ? 2.8 : 1.5}
            strokeLinecap="round"
          />
        ))}

        {/* Hour Hand */}
        <line
          x1="60"
          y1="60"
          x2="60"
          y2="31"
          stroke="#0F172A"
          strokeWidth="4"
          strokeLinecap="round"
          transform={`rotate(${hourAngle} 60 60)`}
        />

        {/* Minute Hand */}
        <line
          x1="60"
          y1="60"
          x2="60"
          y2="21"
          stroke={isAlert ? '#D97706' : '#1D4ED8'}
          strokeWidth="3"
          strokeLinecap="round"
          transform={`rotate(${minuteAngle} 60 60)`}
        />

        {/* Sweeping Second Hand */}
        <line
          x1="60"
          y1="68"
          x2="60"
          y2="16"
          stroke="#F59E0B"
          strokeWidth="1.8"
          strokeLinecap="round"
          transform={`rotate(${secondAngle} 60 60)`}
        />

        {/* Center Pin */}
        <circle cx="60" cy="60" r="4" fill="#0F172A" />
        <circle cx="60" cy="60" r="1.8" fill="#F59E0B" />
      </svg>
    </div>
  );
});

const FlipDigitBlock = memo(function FlipDigitBlock({
  value,
  label,
}: {
  value: string;
  label: string;
}) {
  return (
    <div className="flex flex-col items-center">
      <div className="relative flex min-w-[50px] items-center justify-center overflow-hidden rounded-xl border border-white/25 bg-[#0F172A]/65 px-2.5 py-2 font-mono text-xl font-bold tracking-wider tabular-nums text-white shadow-inner sm:min-w-[58px] sm:text-2xl">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-white/15"
        />
        <span>{value}</span>
      </div>
      <span className="mt-1 text-[10px] font-semibold tracking-wide text-white/85 uppercase">
        {label}
      </span>
    </div>
  );
});

const INITIAL_CLOCK_PLACEHOLDER: ISTClockDisplay = {
  hourDeg: 285,
  minuteDeg: 180,
  secondDeg: 0,
  hours12: '--',
  minutes: '--',
  seconds: '--',
  period: 'AM',
  dateString: '',
};

export function BookingTimer() {
  const {
    isLoadingSheet,
    effectiveBookingState,
    bookedCount,
    dailyLimit,
    remainingSlots,
    nextToken,
    isBookingOpen,
    withinWindow,
    settings,
    language,
  } = useClinic();
  const isHi = language === 'hi';

  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    const immediate = window.setTimeout(() => setNow(new Date()), 0);
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => {
      window.clearTimeout(immediate);
      window.clearInterval(timer);
    };
  }, []);

  const clock: ISTClockDisplay = now ? getISTClockDisplay(now) : INITIAL_CLOCK_PLACEHOLDER;
  const windowEval = now
    ? evaluateBookingWindowIST(settings, bookedCount, now)
    : null;

  const isFull = !isLoadingSheet && remainingSlots <= 0;
  const isPaused = !isLoadingSheet && settings.bookingStatus !== 'OPEN';
  const isOpen = !isLoadingSheet && isBookingOpen;
  const isBeforeOpen =
    !isOpen && !isFull && !isPaused && windowEval?.detailedState === 'before_window';
  const isAfterClose = !isOpen && !isFull && !isPaused && !isBeforeOpen;
  const detailedState = isFull
    ? 'full'
    : isPaused
      ? 'paused'
      : isOpen
        ? 'open'
        : isBeforeOpen
          ? 'before_window'
          : 'after_window';

  const activeCountdown = isOpen
    ? windowEval?.countdownToClose
    : windowEval?.countdownToOpen;

  const bgGradient = isFull
    ? 'from-[#B45309] via-[#D97706] to-[#B45309]'
    : 'from-[#1D4ED8] via-[#2E5BFF] to-[#6B8EFF]';

  const displayHours = activeCountdown
    ? String(activeCountdown.hours).padStart(2, '0')
    : clock.hours12;
  const displayMinutes = activeCountdown
    ? String(activeCountdown.minutes).padStart(2, '0')
    : clock.minutes;
  const displaySeconds = activeCountdown
    ? String(activeCountdown.seconds).padStart(2, '0')
    : clock.seconds;

  const openLabel =
    (settings.bookingOpenTime || '07:00') === '07:00'
      ? '7:00 AM IST'
      : windowEval?.openTime12h || '7:00 AM IST';
  const closeLabel =
    (settings.bookingCloseTime || '09:00') === '09:00'
      ? '9:00 AM IST'
      : windowEval?.closeTime12h || '9:00 AM IST';

  return (
    <section
      role="status"
      aria-live="off"
      data-booking-state={effectiveBookingState}
      data-detailed-booking-state={detailedState}
      data-testid="live-clinic-clock"
      className={`relative overflow-hidden rounded-3xl bg-gradient-to-r ${bgGradient} p-5 text-white shadow-[0_20px_45px_-20px_rgba(29,78,216,0.5)] sm:p-7`}
    >
      {/* Ultra-fine architectural grid overlay */}
      <div
        aria-hidden="true"
        className="clinic-architectural-grid pointer-events-none absolute inset-0"
      />

      <div className="relative z-10 flex flex-col items-center justify-between gap-6 lg:flex-row">
        {/* Left: Live Analog Clock + Status Headline */}
        <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:text-left">
          <LiveAnalogDial clock={clock} isAlert={isFull} />

          <div>
            <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-bold text-white/95 sm:justify-start sm:text-sm">
              <span className="inline-flex items-center gap-1.5">
                {isFull ? (
                  <AlertCircle className="h-4 w-4 shrink-0 text-[#FDE68A]" aria-hidden="true" />
                ) : !isOpen ? (
                  <Lock className="h-4 w-4 shrink-0 text-[#FDE68A]" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#34D399]" aria-hidden="true" />
                )}
                <span>
                  {isFull
                    ? isHi
                      ? `आज की दैनिक सीमा पूरी (${settings.dailyLimit}/${settings.dailyLimit})`
                      : `Daily Token Limit Full (${settings.dailyLimit}/${settings.dailyLimit})`
                    : isPaused
                      ? isHi
                        ? 'क्लिनिक डेस्क द्वारा बुकिंग अस्थायी रूप से रोकी गई है'
                        : 'OPD Booking Currently Paused by Clinic'
                      : isBeforeOpen
                        ? isHi
                          ? `बुकिंग सुबह ${openLabel} खुलेगी (${activeCountdown?.formattedEn || '--'} शेष)`
                          : `Booking opens at ${openLabel} (opens in ${activeCountdown?.formattedEn || '--'})`
                        : isAfterClose
                          ? isHi
                            ? `आज का बुकिंग समय (${openLabel} – ${closeLabel}) समाप्त हो चुका है`
                            : `Today's booking window (${openLabel.replace(' IST', '')} – ${closeLabel}) is closed`
                          : isHi
                            ? `बुकिंग खुली है · सुबह ${closeLabel} बंद होने में ${activeCountdown?.formattedEn || '--'} शेष`
                            : `Booking Window Open · Closes at ${closeLabel} (${activeCountdown?.formattedEn || '--'} left)`}
                </span>
              </span>

              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-2.5 py-0.5 text-xs font-bold text-white">
                <span className="h-1.5 w-1.5 rounded-full bg-[#34D399]" aria-hidden="true" />
                <span>
                  {isLoadingSheet || nextToken === null
                    ? isHi
                      ? 'लाइव टोकन लोड हो रहा है…'
                      : 'Loading Live Token…'
                    : isHi
                      ? `अगला टोकन: #${nextToken}`
                      : `Next Token: #${nextToken}`}
                </span>
              </span>
            </div>

            <h2 className="mt-1.5 font-display text-xl font-bold tracking-tight sm:text-2xl">
              {isLoadingSheet
                ? isHi
                  ? 'गूगल शीट से लाइव टोकन स्थिति लोड हो रही है…'
                  : 'Loading live token availability from Google Sheets…'
                : isFull
                  ? isHi
                    ? `कृपया कल सुबह ${openLabel} नया टोकन बुक करें`
                    : `All slots booked today · Next booking opens tomorrow at ${openLabel}`
                  : isPaused
                    ? isHi
                      ? 'बुकिंग अस्थायी रूप से बंद है'
                      : 'Online Booking Currently Closed'
                    : isBeforeOpen && !withinWindow
                      ? isHi
                        ? `बुकिंग सुबह ${openLabel} खुलेगी (${activeCountdown?.formattedEn || '--'} में)`
                        : `Booking opens at ${openLabel} (opens in ${activeCountdown?.formattedEn || '--'})`
                      : isAfterClose
                        ? isHi
                          ? `अगली बुकिंग कल सुबह ${openLabel} खुलेगी`
                          : `Next booking opens tomorrow at ${openLabel}`
                        : isHi
                          ? `आज कुल ${dailyLimit} में से ${remainingSlots} टोकन उपलब्ध हैं`
                          : `${remainingSlots} of ${dailyLimit} OPD Tokens Available Today`}
            </h2>

            <p className="mt-1 text-xs text-white/85 sm:text-sm">
              {isHi
                ? `भारतीय मानक समय (IST: ${clock.hours12}:${clock.minutes}:${clock.seconds} ${clock.period}) · ओपीडी शुरू: ${settings.opdStartTime} · गति: ${settings.patientsPerHour} मरीज़/घंटा`
                : `Live IST Clock: ${clock.hours12}:${clock.minutes}:${clock.seconds} ${clock.period} · OPD Starts ${settings.opdStartTime} · Pace: ${settings.patientsPerHour} patients/hr`}
            </p>
          </div>
        </div>

        {/* Right: Flip-Style Live Countdown Tiles */}
        <div className="flex flex-col items-center lg:items-end">
          <span className="mb-1.5 inline-flex items-center gap-1 text-[11px] font-bold tracking-wide text-white/90 uppercase">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {isOpen
                ? isHi
                  ? `सुबह ${closeLabel} बंद होने में शेष समय`
                  : `Time Left Until ${closeLabel} Close`
                : isHi
                  ? `सुबह ${openLabel} खुलने में शेष समय`
                  : `Countdown to ${openLabel}`}
            </span>
          </span>
          <div className="flex items-start gap-2 sm:gap-2.5">
            <FlipDigitBlock value={displayHours} label={isHi ? 'घंटा' : 'HRS'} />
            <span aria-hidden="true" className="pt-2 font-mono text-xl font-bold text-white/75">
              :
            </span>
            <FlipDigitBlock value={displayMinutes} label={isHi ? 'मिनट' : 'MIN'} />
            <span aria-hidden="true" className="pt-2 font-mono text-xl font-bold text-white/75">
              :
            </span>
            <FlipDigitBlock value={displaySeconds} label={isHi ? 'सेकंड' : 'SEC'} />
          </div>
        </div>
      </div>
    </section>
  );
}
