'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { MotionConfig } from 'motion/react';
import { clinicConfig } from '@/src/config/clinicConfig';
import {
  GoogleAdminSession,
  signInAndVerifyGoogleAdmin,
  signOutGoogleAdmin,
} from '@/src/services/googleAdminAuth';
import { getDefaultSettings, sheetService } from '@/src/services/sheetService';
import {
  AppointmentRecord,
  BookingWindowEvaluation,
  ClinicSettings,
  SiteLanguage,
  calculateExpectedTime,
  evaluateBookingWindowIST,
  getCurrentServingToken,
  getISTDateComponents,
  getSmartNextTokenNumber,
} from '@/src/utils/clinicLogic';

interface ClinicContextValue {
  isHydrated: boolean;
  syncMode: 'sheets' | 'prototype';
  language: SiteLanguage;
  setLanguage: (lang: SiteLanguage) => void;
  toggleLanguage: () => void;
  preselectedProblem: string;
  setPreselectedProblem: (val: string) => void;
  settings: ClinicSettings;
  appointments: AppointmentRecord[];
  totalTodayRows: number;
  bookingWindowEval: BookingWindowEvaluation;
  effectiveBookingState: 'open' | 'countdown' | 'full';
  remainingSlots: number;
  currentServingToken: number;
  nextTokenNumber: number;
  nextExpectedTime: string;
  latestReceipt: AppointmentRecord | null;
  setLatestReceipt: (record: AppointmentRecord | null) => void;
  isSubmittingBooking: boolean;
  refreshLiveSheetState: () => Promise<void>;
  bookAppointment: (input: {
    patientName: string;
    mobile: string;
    problem: string;
    customSymptom?: string;
  }) => Promise<AppointmentRecord>;
  // Google Admin Authentication & Lower-Side Floating "Edit" Modal State
  adminSession: GoogleAdminSession | null;
  isAuthenticatedAdmin: boolean;
  isSigningInAdmin: boolean;
  adminAuthError: string | null;
  clearAdminAuthError: () => void;
  loginWithGoogleAdmin: () => Promise<{ ok: boolean; error?: string }>;
  logoutGoogleAdmin: () => Promise<void>;
  isAdminEditOpen: boolean;
  openAdminEditModal: () => void;
  closeAdminEditModal: () => void;
  saveClinicSettings: (next: ClinicSettings) => Promise<void>;
}

const ClinicContext = createContext<ClinicContextValue | null>(null);

function buildInitialAppointments(settings: ClinicSettings): AppointmentRecord[] {
  const { dateString } = getISTDateComponents();
  return clinicConfig.initialPrototypeQueue.map((item) => ({
    id: `seed-${dateString}-${item.tokenNo}`,
    date: dateString,
    tokenNo: item.tokenNo,
    patientName: item.patientName,
    mobile: item.mobile,
    problem: item.problem,
    expectedTime: calculateExpectedTime(
      settings.opdStartTime,
      item.tokenNo,
      settings.patientsPerHour
    ),
    status:
      item.tokenNo === 3
        ? 'In Consultation'
        : item.status === 'Done'
          ? 'Completed'
          : item.status,
    createdAt: '',
  }));
}

export function ClinicProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<ClinicSettings>(getDefaultSettings);
  const [appointments, setAppointments] = useState<AppointmentRecord[]>(() =>
    buildInitialAppointments(getDefaultSettings())
  );
  const [totalTodayRows, setTotalTodayRows] = useState<number>(
    () => clinicConfig.initialPrototypeQueue.length
  );
  const [syncMode, setSyncMode] = useState<'sheets' | 'prototype'>('prototype');
  const [isHydrated, setIsHydrated] = useState(false);
  const [language, setLanguageState] = useState<SiteLanguage>('en');
  const [preselectedProblem, setPreselectedProblem] = useState<string>('');
  const [latestReceipt, setLatestReceipt] = useState<AppointmentRecord | null>(null);
  const [isSubmittingBooking, setIsSubmittingBooking] = useState(false);
  const [clockTick, setClockTick] = useState<Date>(() => new Date());

  // Google Admin Session kept strictly in memory (never in localStorage)
  const [adminSession, setAdminSession] = useState<GoogleAdminSession | null>(null);
  const [isSigningInAdmin, setIsSigningInAdmin] = useState(false);
  const [adminAuthError, setAdminAuthError] = useState<string | null>(null);
  const [isAdminEditOpen, setIsAdminEditOpen] = useState(false);

  const bookingLockRef = useRef(false);

  const refreshLiveSheetState = useCallback(async () => {
    try {
      const loaded = await sheetService.loadState();
      setSettings(loaded.settings);
      setAppointments(loaded.appointments);
      setTotalTodayRows(loaded.totalTodayRows);
      setSyncMode(loaded.mode);
    } catch {
      // Keep current state cleanly on transient offline error
    }
  }, []);

  // 1. Live Google Sheet Sync on Page Load + Every 30 Seconds Polling + Window Focus
  useEffect(() => {
    let active = true;
    sheetService
      .loadState()
      .then((loaded) => {
        if (!active) return;
        setSettings(loaded.settings);
        setAppointments(loaded.appointments);
        setTotalTodayRows(loaded.totalTodayRows);
        setSyncMode(loaded.mode);
        try {
          const savedLang = window.localStorage.getItem('clinic_lang_v1');
          if (savedLang === 'hi' || savedLang === 'en') {
            setLanguageState(savedLang);
          }
        } catch {
          // Ignore storage access errors
        }
        setIsHydrated(true);
      })
      .catch(() => {
        if (!active) return;
        setIsHydrated(true);
      });

    const pollInterval = window.setInterval(() => {
      void refreshLiveSheetState();
    }, 30000);

    const onWindowFocus = () => {
      void refreshLiveSheetState();
    };
    window.addEventListener('focus', onWindowFocus);

    return () => {
      active = false;
      window.clearInterval(pollInterval);
      window.removeEventListener('focus', onWindowFocus);
    };
  }, [refreshLiveSheetState]);

  // 2. 1-second tick for real-time 07:00 AM - 09:00 AM IST booking window unlock/lock
  useEffect(() => {
    const timer = window.setInterval(() => {
      setClockTick(new Date());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const setLanguage = useCallback((lang: SiteLanguage) => {
    setLanguageState(lang);
    try {
      window.localStorage.setItem('clinic_lang_v1', lang);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const toggleLanguage = useCallback(() => {
    setLanguageState((prev) => {
      const next: SiteLanguage = prev === 'en' ? 'hi' : 'en';
      try {
        window.localStorage.setItem('clinic_lang_v1', next);
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const bookedCount = Math.max(appointments.length, totalTodayRows);
  const remainingSlots = Math.max(0, settings.dailyLimit - bookedCount);

  const bookingWindowEval = useMemo(
    () => evaluateBookingWindowIST(settings, bookedCount, clockTick),
    [settings, bookedCount, clockTick]
  );

  const effectiveBookingState = bookingWindowEval.effectiveBookingState;
  const currentServingToken = getCurrentServingToken(appointments);
  const nextTokenNumber = getSmartNextTokenNumber(appointments, totalTodayRows);
  const nextExpectedTime = calculateExpectedTime(
    settings.opdStartTime,
    nextTokenNumber,
    settings.patientsPerHour
  );

  const bookAppointment = useCallback(
    async (input: {
      patientName: string;
      mobile: string;
      problem: string;
      customSymptom?: string;
    }) => {
      if (bookingLockRef.current) {
        throw new Error('Booking already in progress.');
      }
      bookingLockRef.current = true;
      setIsSubmittingBooking(true);

      try {
        const result = await sheetService.createAppointment({
          ...input,
          currentSettings: settings,
          currentAppointments: appointments,
        });
        setSettings(result.settings);
        setAppointments(result.appointments);
        setTotalTodayRows(result.totalTodayRows);
        setSyncMode(result.mode);
        setLatestReceipt(result.appointment);
        return result.appointment;
      } finally {
        bookingLockRef.current = false;
        setIsSubmittingBooking(false);
      }
    },
    [appointments, settings]
  );

  const loginWithGoogleAdmin = useCallback(async () => {
    if (isSigningInAdmin) return { ok: false, error: 'Sign-in already in progress.' };
    setIsSigningInAdmin(true);
    setAdminAuthError(null);
    try {
      const res = await signInAndVerifyGoogleAdmin();
      if (!res.ok || !res.session) {
        const msg = res.error || 'Unauthorized account.';
        setAdminSession(null);
        setAdminAuthError(msg);
        return { ok: false, error: msg };
      }
      setAdminSession(res.session);
      setAdminAuthError(null);
      return { ok: true };
    } finally {
      setIsSigningInAdmin(false);
    }
  }, [isSigningInAdmin]);

  const logoutGoogleAdmin = useCallback(async () => {
    await signOutGoogleAdmin();
    setAdminSession(null);
    setIsAdminEditOpen(false);
    setAdminAuthError(null);
  }, []);

  const clearAdminAuthError = useCallback(() => {
    setAdminAuthError(null);
  }, []);

  const openAdminEditModal = useCallback(() => {
    if (adminSession) {
      setIsAdminEditOpen(true);
    }
  }, [adminSession]);

  const closeAdminEditModal = useCallback(() => {
    setIsAdminEditOpen(false);
  }, []);

  const saveClinicSettings = useCallback(
    async (next: ClinicSettings) => {
      if (!adminSession) {
        throw new Error('Unauthorized account.');
      }
      const updated = await sheetService.updateSettings({
        nextSettings: next,
        currentAppointments: appointments,
      });
      setSettings(updated.settings);
      setAppointments(updated.appointments);
    },
    [adminSession, appointments]
  );

  const isAuthenticatedAdmin = Boolean(adminSession);

  const contextValue = useMemo<ClinicContextValue>(
    () => ({
      isHydrated,
      syncMode,
      language,
      setLanguage,
      toggleLanguage,
      preselectedProblem,
      setPreselectedProblem,
      settings,
      appointments,
      totalTodayRows,
      bookingWindowEval,
      effectiveBookingState,
      remainingSlots,
      currentServingToken,
      nextTokenNumber,
      nextExpectedTime,
      latestReceipt,
      setLatestReceipt,
      isSubmittingBooking,
      refreshLiveSheetState,
      bookAppointment,
      adminSession,
      isAuthenticatedAdmin,
      isSigningInAdmin,
      adminAuthError,
      clearAdminAuthError,
      loginWithGoogleAdmin,
      logoutGoogleAdmin,
      isAdminEditOpen,
      openAdminEditModal,
      closeAdminEditModal,
      saveClinicSettings,
    }),
    [
      isHydrated,
      syncMode,
      language,
      setLanguage,
      toggleLanguage,
      preselectedProblem,
      settings,
      appointments,
      totalTodayRows,
      bookingWindowEval,
      effectiveBookingState,
      remainingSlots,
      currentServingToken,
      nextTokenNumber,
      nextExpectedTime,
      latestReceipt,
      isSubmittingBooking,
      refreshLiveSheetState,
      bookAppointment,
      adminSession,
      isAuthenticatedAdmin,
      isSigningInAdmin,
      adminAuthError,
      clearAdminAuthError,
      loginWithGoogleAdmin,
      logoutGoogleAdmin,
      isAdminEditOpen,
      openAdminEditModal,
      closeAdminEditModal,
      saveClinicSettings,
    ]
  );

  return (
    <MotionConfig reducedMotion="user">
      <ClinicContext.Provider value={contextValue}>{children}</ClinicContext.Provider>
    </MotionConfig>
  );
}

export function useClinic() {
  const ctx = useContext(ClinicContext);
  if (!ctx) {
    throw new Error('useClinic must be used inside ClinicProvider');
  }
  return ctx;
}
