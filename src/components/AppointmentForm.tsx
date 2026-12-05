'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Clock,
  Loader2,
  Lock,
  Phone,
  ShieldCheck,
  User,
} from 'lucide-react';
import { useClinic } from '@/src/context/ClinicContext';
import { normalizeIndianMobile, sanitizeInput, validateIndianMobile } from '@/src/utils/clinicLogic';

function generateMathChallenge(): { a: number; b: number } {
  const a = Math.floor(Math.random() * 8) + 1; // 1..8
  const b = Math.floor(Math.random() * 8) + 1; // 1..8
  return { a, b };
}

export function AppointmentForm() {
  const {
    isHydrated,
    isLoadingSheet,
    isBookingOpen,
    bookingWindowEval,
    remainingSlots,
    isSubmittingBooking,
    bookAppointment,
    settings,
    language,
  } = useClinic();

  const isHi = language === 'hi';
  const [patientName, setPatientName] = useState('');
  const [mobile, setMobile] = useState('');
  // Hidden honeypot input (`website`) — must stay empty
  const [websiteHoneypot, setWebsiteHoneypot] = useState('');
  // 1-digit human math challenge (e.g. 4 + 3 = ?)
  const [mathChallenge, setMathChallenge] = useState<{ a: number; b: number }>({ a: 4, b: 3 });
  const [mathInput, setMathInput] = useState('');
  const formLoadedAtRef = useRef<number>(0);

  const [fieldErrors, setFieldErrors] = useState<{
    patientName?: string;
    mobile?: string;
    math?: string;
    general?: string;
  }>({});

  useEffect(() => {
    formLoadedAtRef.current = Date.now();
    const timer = window.setTimeout(() => {
      setMathChallenge(generateMathChallenge());
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const isLocked = isLoadingSheet || !isBookingOpen;
  const detailedState = bookingWindowEval.detailedState;
  const openCountdownText = isHydrated ? bookingWindowEval.countdownToOpen.formattedEn : '--h --m --s';
  const closeCountdownText = isHydrated ? bookingWindowEval.countdownToClose.formattedEn : '--h --m --s';

  const openLabel =
    (settings.bookingOpenTime || '07:00') === '07:00'
      ? '7:00 AM IST'
      : bookingWindowEval.openTime12h;
  const closeLabel =
    (settings.bookingCloseTime || '09:00') === '09:00'
      ? '9:00 AM IST'
      : bookingWindowEval.closeTime12h;

  const expectedMathSum = mathChallenge.a + mathChallenge.b;
  const isMathSolved =
    mathInput.trim() !== '' && Number(mathInput.trim()) === expectedMathSum;

  const handleMobileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const cleaned = normalizeIndianMobile(e.target.value);
    setMobile(cleaned);
    if (fieldErrors.mobile || fieldErrors.general) {
      setFieldErrors((prev) => ({ ...prev, mobile: undefined, general: undefined }));
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isLocked || isSubmittingBooking) return;

    // 1. Frontend Honeypot verification
    if (websiteHoneypot.trim().length > 0) {
      setFieldErrors({ general: 'Automated submission blocked.' });
      return;
    }

    // 2. Frontend 2-second minimum fill time check
    const formFillMs = Date.now() - formLoadedAtRef.current;
    if (formFillMs < 2000) {
      setFieldErrors({
        general: isHi
          ? 'कृपया फ़ॉर्म भरने के बाद कम से कम 2 सेकंड प्रतीक्षा करें।'
          : 'Please wait at least 2 seconds before submitting the form.',
      });
      return;
    }

    // 3. Validate Patient Name & 10-digit Indian Mobile Number (/^[6-9]\d{9}$/)
    const errors: typeof fieldErrors = {};
    const cleanName = sanitizeInput(patientName, 80).replace(/^'+/, '').trim();
    if (!cleanName || cleanName.length < 2) {
      errors.patientName = isHi
        ? 'कृपया मरीज़ का पूरा नाम लिखें'
        : 'Please enter patient full name (at least 2 characters)';
    }

    const cleanMobile = normalizeIndianMobile(mobile);
    if (!validateIndianMobile(cleanMobile)) {
      errors.mobile = isHi
        ? 'सही 10 अंकों का भारतीय मोबाइल नंबर लिखें (6–9 से शुरू)'
        : 'Enter a valid 10-digit Indian mobile number (starts with 6–9)';
    }

    // 4. Validate 1-digit human math check
    if (!isMathSolved) {
      errors.math = isHi
        ? `कृपया सही उत्तर लिखें (${mathChallenge.a} + ${mathChallenge.b} = ?)`
        : `Please solve the human check (${mathChallenge.a} + ${mathChallenge.b} = ?)`;
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    try {
      await bookAppointment({
        name: cleanName,
        phone: cleanMobile,
        website: websiteHoneypot,
        formFillMs,
        mathA: mathChallenge.a,
        mathB: mathChallenge.b,
        mathAnswer: Number(mathInput.trim()),
      });
      setPatientName('');
      setMobile('');
      setMathInput('');
      setMathChallenge(generateMathChallenge());
      formLoadedAtRef.current = Date.now();
    } catch (err) {
      setFieldErrors({
        general:
          err instanceof Error
            ? err.message
            : 'Unable to complete booking right now. Please try again.',
      });
    }
  };

  return (
    <section
      aria-labelledby="booking-form-heading"
      className="flex h-full flex-col justify-between rounded-3xl border border-[#E2E8F0] bg-white p-5 shadow-[0_14px_34px_-18px_rgba(15,23,42,0.1)] sm:p-7"
    >
      <div>
        <div className="border-b border-[#F1F5F9] pb-4">
          <h1
            id="booking-form-heading"
            className="font-display text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl"
          >
            {isHi ? 'त्वरित ओपीडी टोकन बुकिंग' : 'Instant OPD Token Booking'}
          </h1>
          <p className="mt-1 text-sm text-[#475569]">
            {isHi
              ? 'मरीज़ का नाम और 10 अंकों का मोबाइल नंबर दर्ज करें — तुरंत आपका लाइव टोकन बन जाएगा।'
              : 'Enter Patient Name and 10-digit Indian Mobile Number to reserve your live OPD token.'}
          </p>
        </div>

        {/* Open Window Banner */}
        {!isLocked && (
          <div
            role="status"
            data-testid="booking-window-open-banner"
            className="mt-5 flex items-center justify-between gap-3 rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-3 text-xs font-bold text-[#065F46]"
          >
            <span className="inline-flex items-center gap-2">
              <Clock className="h-4 w-4 shrink-0 text-[#059669]" aria-hidden="true" />
              <span>
                {isHi
                  ? `बुकिंग खुली है (${remainingSlots} टोकन शेष) · सुबह ${closeLabel} बंद होने में ${closeCountdownText}`
                  : `${remainingSlots} slots remaining · Booking closes at ${closeLabel} (${closeCountdownText} left)`}
              </span>
            </span>
          </div>
        )}

        {/* Locked Alert when Outside Window, Closed, or Daily Limit Full */}
        {isLocked && (
          <div
            role="alert"
            data-testid="booking-window-locked-banner"
            className="mt-5 flex items-start gap-3 rounded-2xl border border-[#FDE68A] bg-[#FFFBEB] p-4 text-sm text-[#0F172A]"
          >
            <Lock className="mt-0.5 h-5 w-5 shrink-0 text-[#D97706]" aria-hidden="true" />
            <div>
              {detailedState === 'full' ? (
                <>
                  <p className="font-bold">
                    {isHi
                      ? `आज के सभी ${settings.dailyLimit} टोकन बुक हो चुके हैं`
                      : `Daily Limit Reached (${settings.dailyLimit} Tokens)`}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                    {isHi
                      ? `कृपया कल सुबह ${openLabel} नया टोकन बुक करें (शेष समय: ${openCountdownText})।`
                      : `All slots for today are filled. Next booking opens tomorrow at ${openLabel} (opens in ${openCountdownText}).`}
                  </p>
                </>
              ) : detailedState === 'paused' ? (
                <>
                  <p className="font-bold">
                    {isHi
                      ? 'ओपीडी बुकिंग अस्थायी रूप से बंद है'
                      : 'OPD Booking Temporarily Closed by Clinic'}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                    {isHi
                      ? 'क्लिनिक डेस्क द्वारा बुकिंग फिर से शुरू करते ही यह फॉर्म खुल जाएगा।'
                      : 'Online token booking is currently closed by the clinic desk. Please check back shortly.'}
                  </p>
                </>
              ) : detailedState === 'before_window' ? (
                <>
                  <p className="font-bold">
                    {isHi
                      ? `बुकिंग सुबह ${openLabel} खुलेगी (${openCountdownText} में)`
                      : `Booking opens at ${openLabel} (opens in ${openCountdownText})`}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                    {isHi
                      ? `दैनिक बुकिंग विंडो सुबह ${openLabel.replace(' IST', '')} से ${closeLabel} तक खुली रहती है।`
                      : `Online token booking is active daily between ${openLabel.replace(' IST', '')} and ${closeLabel}.`}
                  </p>
                </>
              ) : (
                <>
                  <p className="font-bold">
                    {isHi
                      ? `आज की बुकिंग विंडो (${openLabel.replace(' IST', '')} – ${closeLabel}) बंद हो चुकी है। अगली बुकिंग कल सुबह ${openLabel} खुलेगी।`
                      : `Today's booking window (${openLabel.replace(' IST', '')} – ${closeLabel}) is closed. Next booking opens tomorrow at ${openLabel}`}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                    {isHi
                      ? `कल सुबह ${openLabel} बुकिंग खुलने में शेष समय: ${openCountdownText}`
                      : `Next booking window opens in ${openCountdownText}.`}
                  </p>
                </>
              )}
            </div>
          </div>
        )}

        {fieldErrors.general && (
          <div
            role="alert"
            data-testid="booking-form-error"
            className="mt-4 flex items-center gap-2 rounded-2xl border border-[#F59E0B]/50 bg-[#FFFBEB] px-4 py-3 text-xs font-bold text-[#B45309]"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{fieldErrors.general}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-5">
          {/* Hidden Honeypot Input (`website`) for Bot Protection */}
          <div className="hidden" aria-hidden="true">
            <label htmlFor="patient-website-hp">Website</label>
            <input
              id="patient-website-hp"
              name="website"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={websiteHoneypot}
              onChange={(e) => setWebsiteHoneypot(e.target.value)}
            />
          </div>

          {/* FIELD 1: Patient Name */}
          <div>
            <label
              htmlFor="patient-name"
              className="flex items-center gap-2 text-sm font-bold text-[#0F172A]"
            >
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#2E5BFF] font-mono text-xs font-bold text-white">
                1
              </span>
              <span>
                {isHi ? 'मरीज़ का पूरा नाम लिखें' : 'Patient Full Name'}
              </span>
            </label>
            <div className="relative mt-2">
              <User
                className="pointer-events-none absolute top-1/2 left-3.5 h-5 w-5 -translate-y-1/2 text-[#475569]"
                aria-hidden="true"
              />
              <input
                id="patient-name"
                name="patientName"
                type="text"
                autoComplete="name"
                disabled={isLocked || isSubmittingBooking}
                value={patientName}
                onChange={(e) => {
                  setPatientName(e.target.value);
                  if (fieldErrors.patientName || fieldErrors.general) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      patientName: undefined,
                      general: undefined,
                    }));
                  }
                }}
                placeholder={isHi ? 'जैसे: रमेश कुमार / Aarav Sharma' : 'e.g. Aarav Sharma'}
                aria-invalid={Boolean(fieldErrors.patientName)}
                aria-describedby={fieldErrors.patientName ? 'patient-name-error' : undefined}
                className="block min-h-[50px] w-full rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] py-3 pr-4 pl-11 text-base text-[#0F172A] placeholder:text-[#475569]/60 transition-colors focus:border-[#2E5BFF] focus:bg-white focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
              />
            </div>
            {fieldErrors.patientName && (
              <p id="patient-name-error" className="mt-1.5 text-xs font-bold text-[#DC2626]">
                {fieldErrors.patientName}
              </p>
            )}
          </div>

          {/* FIELD 2: 10-Digit Indian Mobile Number */}
          <div>
            <label
              htmlFor="patient-mobile"
              className="flex items-center gap-2 text-sm font-bold text-[#0F172A]"
            >
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#2E5BFF] font-mono text-xs font-bold text-white">
                2
              </span>
              <span>
                {isHi ? '10 अंकों का मोबाइल नंबर लिखें' : '10-Digit Indian Mobile Number'}
              </span>
            </label>
            <div className="mt-2 flex items-stretch gap-2">
              <span
                aria-hidden="true"
                className="inline-flex min-h-[50px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-[#EFF6FF] px-3.5 text-sm font-bold tabular-nums text-[#0F172A]"
              >
                <Phone className="h-4 w-4 text-[#2E5BFF]" />
                <span>+91</span>
              </span>
              <input
                id="patient-mobile"
                name="mobile"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                maxLength={10}
                disabled={isLocked || isSubmittingBooking}
                value={mobile}
                onChange={handleMobileChange}
                placeholder="9876543210"
                aria-invalid={Boolean(fieldErrors.mobile)}
                aria-describedby={fieldErrors.mobile ? 'mobile-error' : 'mobile-hint'}
                className="block min-h-[50px] w-full rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-4 py-3 font-mono text-base font-medium tabular-nums text-[#0F172A] placeholder:font-sans placeholder:text-[#475569]/60 transition-colors focus:border-[#2E5BFF] focus:bg-white focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
              />
            </div>
            {fieldErrors.mobile ? (
              <p id="mobile-error" className="mt-1.5 text-xs font-bold text-[#DC2626]">
                {fieldErrors.mobile}
              </p>
            ) : (
              <p id="mobile-hint" className="mt-1.5 text-xs text-[#475569]">
                {isHi
                  ? 'एक मोबाइल नंबर से प्रतिदिन एक ही टोकन बुक होता है।'
                  : 'One unique token per mobile number per day • Duplicate bookings blocked automatically.'}
              </p>
            )}
          </div>

          {/* FIELD 3: Lightweight Human Check (1-digit math check e.g. 4 + 3 = ?) */}
          <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
            <label
              htmlFor="human-math-check"
              className="flex items-center justify-between gap-2 text-xs font-bold text-[#0F172A] sm:text-sm"
            >
              <span className="inline-flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#2E5BFF]" aria-hidden="true" />
                <span>
                  {isHi ? 'मानव सत्यापन (स्पैम सुरक्षा):' : 'Human Verification Check:'}
                </span>
              </span>
              <span
                data-testid="math-challenge-prompt"
                className="rounded-lg bg-[#EFF6FF] px-3 py-1 font-mono text-sm font-extrabold tabular-nums text-[#1D4ED8]"
              >
                {mathChallenge.a} + {mathChallenge.b} = ?
              </span>
            </label>

            <div className="mt-2.5 flex items-center gap-3">
              <input
                id="human-math-check"
                name="mathAnswer"
                type="number"
                inputMode="numeric"
                disabled={isLocked || isSubmittingBooking}
                value={mathInput}
                onChange={(e) => {
                  setMathInput(e.target.value);
                  if (fieldErrors.math || fieldErrors.general) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      math: undefined,
                      general: undefined,
                    }));
                  }
                }}
                placeholder={isHi ? 'यहाँ उत्तर लिखें' : 'Enter sum'}
                data-testid="math-challenge-input"
                className="block min-h-[44px] w-36 rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2 font-mono text-base font-bold tabular-nums text-[#0F172A] focus:border-[#2E5BFF] focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
              />
              <span className="text-xs font-medium text-[#475569]">
                {isMathSolved
                  ? isHi
                    ? '✓ सत्यापित'
                    : '✓ Verified'
                  : isHi
                    ? `${mathChallenge.a} और ${mathChallenge.b} का जोड़ लिखें`
                    : `Solve ${mathChallenge.a} + ${mathChallenge.b} to enable Submit`}
              </span>
            </div>

            {fieldErrors.math && (
              <p className="mt-1.5 text-xs font-bold text-[#DC2626]">{fieldErrors.math}</p>
            )}
          </div>

          {/* Submit Button — Enabled strictly when isBookingOpen === true and math check solved */}
          <button
            type="submit"
            data-testid="booking-submit-btn"
            disabled={isLocked || isSubmittingBooking || !isMathSolved}
            className="clinic-btn-dynamic inline-flex min-h-[56px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-2xl px-6 py-3.5 text-base font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2E5BFF] disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none"
          >
            {isSubmittingBooking ? (
              <>
                <Loader2 className="relative z-10 h-5 w-5 animate-spin" aria-hidden="true" />
                <span className="relative z-10">
                  {isHi ? 'लाइव टोकन बुक हो रहा है…' : 'Generating Your Live Token…'}
                </span>
              </>
            ) : (
              <span className="relative z-10">
                {isHi ? 'टोकन बुक करें (कन्फर्म करें)' : 'Confirm & Get Token Now'}
              </span>
            )}
          </button>
        </form>
      </div>
    </section>
  );
}
