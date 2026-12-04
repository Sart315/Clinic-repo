'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import {
  AlertCircle,
  Check,
  Clock,
  Loader2,
  Lock,
  Phone,
  User,
} from 'lucide-react';
import { clinicConfig } from '@/src/config/clinicConfig';
import { clinicMedia } from '@/src/config/clinicMedia';
import { useClinic } from '@/src/context/ClinicContext';
import { normalizeIndianMobile, validateBookingInput } from '@/src/utils/clinicLogic';

export function AppointmentForm() {
  const {
    isHydrated,
    bookingWindowEval,
    remainingSlots,
    isSubmittingBooking,
    bookAppointment,
    settings,
    language,
    preselectedProblem,
    setPreselectedProblem,
    openAdminEditModal,
  } = useClinic();

  const isHi = language === 'hi';
  const [patientName, setPatientName] = useState('');
  const [mobile, setMobile] = useState('');
  const [selectedProblem, setSelectedProblem] = useState<string>(preselectedProblem);
  const [fieldErrors, setFieldErrors] = useState<{
    patientName?: string;
    mobile?: string;
    problem?: string;
    general?: string;
  }>({});

  const activeProblem = selectedProblem || preselectedProblem;
  const isLocked = !bookingWindowEval.canBook;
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

  const handleSelectProblem = (value: string) => {
    if (isLocked || isSubmittingBooking) return;
    setSelectedProblem(value);
    setPreselectedProblem(value);
    if (fieldErrors.problem) {
      setFieldErrors((prev) => ({ ...prev, problem: undefined }));
    }
  };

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

    const validation = validateBookingInput({
      patientName,
      mobile,
      problem: activeProblem,
    });

    if (!validation.valid) {
      setFieldErrors(validation.errors);
      return;
    }

    setFieldErrors({});
    try {
      await bookAppointment({
        patientName,
        mobile,
        problem: activeProblem,
      });
      setPatientName('');
      setMobile('');
      setSelectedProblem('');
      setPreselectedProblem('');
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
            {isHi ? 'आसान टोकन बुकिंग (3 चरण)' : 'Easy 3-Step Token Booking'}
          </h1>
          <p className="mt-1 text-sm text-[#475569]">
            {isHi
              ? 'बस फोटो चुनें, नाम और मोबाइल नंबर लिखें — तुरंत आपका लाइव टोकन बन जाएगा।'
              : 'Tap your problem photo, enter name & mobile number, and get your live token instantly.'}
          </p>
        </div>

        {/* Open Window Banner (Between 7:00 AM and 9:00 AM IST) */}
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

        {/* Locked Alert when Before 7:00 AM IST, After 9:00 AM IST, Paused, or Daily Limit Full */}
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
                      ? 'ओपीडी बुकिंग अस्थायी रूप से रोकी गई है'
                      : 'OPD Booking Temporarily Paused by Clinic'}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                    {isHi
                      ? 'डॉक्टर या क्लिनिक डेस्क द्वारा बुकिंग फिर से शुरू करते ही यह फॉर्म खुल जाएगा।'
                      : 'Online token booking has been paused by the clinic desk. Please check back shortly.'}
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
              <button
                type="button"
                onClick={openAdminEditModal}
                data-testid="banner-open-admin-edit-btn"
                className="mt-2.5 inline-flex items-center gap-1.5 rounded-xl bg-[#2F4841] px-3 py-1.5 text-xs font-bold text-white shadow-2xs transition-opacity hover:opacity-95"
              >
                <span>
                  {isHi ? 'बुकिंग समय बदलें (Admin Edit)' : 'Change Booking Time (Admin Edit)'}
                </span>
              </button>
            </div>
          </div>
        )}

        {fieldErrors.general && (
          <div
            role="alert"
            className="mt-4 flex items-center gap-2 rounded-2xl border border-[#F59E0B]/50 bg-[#FFFBEB] px-4 py-3 text-xs font-bold text-[#B45309]"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{fieldErrors.general}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-6">
          {/* STEP 1: Tap Photo of Problem */}
          <fieldset disabled={isLocked || isSubmittingBooking}>
            <legend className="flex items-center gap-2 text-sm font-bold text-[#0F172A]">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#2E5BFF] font-mono text-xs font-bold text-white">
                1
              </span>
              <span>
                {isHi
                  ? 'फोटो देखकर अपनी समस्या पर टैप करें'
                  : 'Tap the Photo of Your Health Problem'}
              </span>
            </legend>

            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {clinicConfig.problems.map((problem) => {
                const isSelected = activeProblem === problem.value;
                const photo = clinicMedia.problemPhotos[problem.imageKey];
                return (
                  <button
                    key={problem.id}
                    type="button"
                    aria-pressed={isSelected}
                    data-testid={`problem-photo-${problem.id}`}
                    onClick={() => handleSelectProblem(problem.value)}
                    className={`clinic-card-gpu group relative flex flex-col overflow-hidden rounded-2xl border-2 text-left transition-[transform,border-color,background-color] duration-150 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2E5BFF] ${
                      isSelected
                        ? 'border-[#2E5BFF] bg-[#EFF6FF] shadow-sm'
                        : 'border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#2E5BFF]/60'
                    } disabled:cursor-not-allowed disabled:opacity-55`}
                  >
                    <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#EFF6FF]">
                      <Image
                        src={photo}
                        alt={isHi ? problem.titleHi : problem.titleEn}
                        fill
                        loading="eager"
                        placeholder="blur"
                        quality={78}
                        sizes="(max-width: 640px) 50vw, 240px"
                        className="object-cover"
                      />
                      {isSelected && (
                        <span
                          aria-hidden="true"
                          className="absolute top-2 right-2 flex h-7 w-7 items-center justify-center rounded-full bg-[#2E5BFF] text-white shadow-md"
                        >
                          <Check className="h-4 w-4 stroke-[2.5]" />
                        </span>
                      )}
                    </div>
                    <div className="p-2.5">
                      <p className="text-xs font-bold leading-snug text-[#0F172A]">
                        {isHi ? problem.titleHi : problem.titleEn}
                      </p>
                      <p className="mt-0.5 text-[11px] leading-tight text-[#475569]">
                        {isHi ? problem.titleEn : problem.titleHi}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {fieldErrors.problem && (
              <p id="symptom-error" className="mt-2 text-xs font-bold text-[#DC2626]">
                {fieldErrors.problem}
              </p>
            )}
          </fieldset>

          {/* STEP 2: Patient Name */}
          <div>
            <label
              htmlFor="patient-name"
              className="flex items-center gap-2 text-sm font-bold text-[#0F172A]"
            >
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#2E5BFF] font-mono text-xs font-bold text-white">
                2
              </span>
              <span>
                {isHi ? 'मरीज़ का पूरा नाम लिखें' : 'Enter Patient Full Name'}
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
                  if (fieldErrors.patientName) {
                    setFieldErrors((prev) => ({ ...prev, patientName: undefined }));
                  }
                }}
                placeholder={isHi ? 'जैसे: रमेश कुमार / Aarav Sharma' : 'e.g. Aarav Sharma / रमेश कुमार'}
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

          {/* STEP 3: 10-Digit Mobile Number */}
          <div>
            <label
              htmlFor="patient-mobile"
              className="flex items-center gap-2 text-sm font-bold text-[#0F172A]"
            >
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#2E5BFF] font-mono text-xs font-bold text-white">
                3
              </span>
              <span>
                {isHi ? '10 अंकों का मोबाइल नंबर लिखें' : 'Enter 10-Digit Mobile Number'}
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
                  : 'One unique token per mobile number per day • Verified at clinic reception.'}
              </p>
            )}
          </div>

          {/* Giant Dynamic Sapphire 3D Confirm Button */}
          <button
            type="submit"
            disabled={isLocked || isSubmittingBooking}
            className="clinic-btn-dynamic inline-flex min-h-[56px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-2xl px-6 py-3.5 text-base font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2E5BFF] disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none"
          >
            {isSubmittingBooking ? (
              <>
                <Loader2 className="relative z-10 h-5 w-5 animate-spin" aria-hidden="true" />
                <span className="relative z-10">
                  {isHi ? 'लाइव टोकन चेक और बुक हो रहा है…' : 'Rechecking Sheet & Generating Token…'}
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
