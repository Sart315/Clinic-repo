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
import {
  GoogleAdminSession,
  signInAndConnectGoogleSheets,
  signOutGoogleAdmin,
} from '@/src/services/googleAdminAuth';
import { getDefaultSettings, normalizeSettings, sheetService } from '@/src/services/sheetService';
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
  googleSheetConnected: boolean;
  spreadsheetUrl: string | null;
  dailySheetName: string;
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
  connectGoogleSheet: (spreadsheetInput?: string) => Promise<{
    ok: boolean;
    spreadsheetUrl?: string | null;
    error?: string;
  }>;
  bookAppointment: (input: {
    patientName: string;
    mobile: string;
    problem: string;
    customSymptom?: string;
  }) => Promise<AppointmentRecord>;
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
  saveClinicSettings: (next: ClinicSettings, spreadsheetInput?: string) => Promise<void>;
}

const ClinicContext = createContext<ClinicContextValue | null>(null);

export function ClinicProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<ClinicSettings>(getDefaultSettings);
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [totalTodayRows, setTotalTodayRows] = useState<number>(0);
  const [dailySheetName, setDailySheetName] = useState<string>(
    () => getISTDateComponents().dateString
  );
  const [syncMode, setSyncMode] = useState<'sheets' | 'prototype'>('prototype');
  const [googleSheetConnected, setGoogleSheetConnected] = useState<boolean>(false);
  const [spreadsheetUrl, setSpreadsheetUrl] = useState<string | null>(null);
  const [isHydrated, setIsHydrated] = useState(false);
  const [language, setLanguageState] = useState<SiteLanguage>('en');
  const [preselectedProblem, setPreselectedProblem] = useState<string>('');
  const [latestReceipt, setLatestReceipt] = useState<AppointmentRecord | null>(null);
  const [isSubmittingBooking, setIsSubmittingBooking] = useState(false);
  const [clockTick, setClockTick] = useState<Date>(() => new Date());

  // Admin Edit Panel is open to all visitors right now per user request
  const [adminSession, setAdminSession] = useState<GoogleAdminSession | null>({
    email: 'admin@clinic',
    displayName: 'Clinic Admin',
    idToken: 'open-visitor-admin',
    accessToken: null,
  });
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
      setDailySheetName(loaded.dailySheetName);
      setSyncMode(loaded.mode);
      setGoogleSheetConnected(loaded.googleSheetConnected);
      if (loaded.spreadsheetUrl) {
        setSpreadsheetUrl(loaded.spreadsheetUrl);
      }
      setClockTick(new Date());
    } catch {
      // Keep current state cleanly on transient offline error
    }
  }, []);

  // 1. Live Google Sheet Sync on Page Load + Every 8 Seconds Polling + Window Focus
  useEffect(() => {
    let active = true;
    sheetService
      .loadState()
      .then((loaded) => {
        if (!active) return;
        setSettings(loaded.settings);
        setAppointments(loaded.appointments);
        setTotalTodayRows(loaded.totalTodayRows);
        setDailySheetName(loaded.dailySheetName);
        setSyncMode(loaded.mode);
        setGoogleSheetConnected(loaded.googleSheetConnected);
        if (loaded.spreadsheetUrl) {
          setSpreadsheetUrl(loaded.spreadsheetUrl);
        }
        setClockTick(new Date());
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
    }, 8000);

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

  // 2. 1-second tick for real-time IST booking window unlock/lock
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
        setDailySheetName(result.dailySheetName);
        setSyncMode(result.mode);
        setGoogleSheetConnected(result.googleSheetConnected);
        if (result.spreadsheetUrl) {
          setSpreadsheetUrl(result.spreadsheetUrl);
        }
        setLatestReceipt(result.appointment);
        setClockTick(new Date());
        return result.appointment;
      } finally {
        bookingLockRef.current = false;
        setIsSubmittingBooking(false);
      }
    },
    [appointments, settings]
  );

  const connectGoogleSheet = useCallback(
    async (spreadsheetInput?: string) => {
      if (isSigningInAdmin) {
        return { ok: false, error: 'Google Sheets connection already in progress.' };
      }
      setIsSigningInAdmin(true);
      setAdminAuthError(null);
      try {
        const res = await signInAndConnectGoogleSheets(spreadsheetInput);
        if (!res.ok) {
          setAdminAuthError(res.error || 'Could not connect Google Sheets.');
          return { ok: false, error: res.error };
        }
        if (res.session) {
          setAdminSession(res.session);
        }
        setGoogleSheetConnected(true);
        setSyncMode('sheets');
        if (res.spreadsheetUrl) {
          setSpreadsheetUrl(res.spreadsheetUrl);
        }
        if (res.dailySheetName) {
          setDailySheetName(res.dailySheetName);
        }
        if (res.data?.settings) {
          setSettings(normalizeSettings(res.data.settings));
        }
        if (Array.isArray(res.data?.appointments)) {
          setAppointments(res.data.appointments);
          setTotalTodayRows(
            Math.max(
              res.data.appointments.length,
              typeof res.data.totalTodayRows === 'number'
                ? res.data.totalTodayRows
                : res.data.appointments.length
            )
          );
        } else {
          await refreshLiveSheetState();
        }
        return {
          ok: true,
          spreadsheetUrl: res.spreadsheetUrl || null,
        };
      } finally {
        setIsSigningInAdmin(false);
      }
    },
    [isSigningInAdmin, refreshLiveSheetState]
  );

  const loginWithGoogleAdmin = useCallback(async () => {
    const res = await connectGoogleSheet();
    return { ok: res.ok, error: res.error };
  }, [connectGoogleSheet]);

  const logoutGoogleAdmin = useCallback(async () => {
    await signOutGoogleAdmin();
    setIsAdminEditOpen(false);
    setAdminAuthError(null);
  }, []);

  const clearAdminAuthError = useCallback(() => {
    setAdminAuthError(null);
  }, []);

  const openAdminEditModal = useCallback(() => {
    setIsAdminEditOpen(true);
  }, []);

  const closeAdminEditModal = useCallback(() => {
    setIsAdminEditOpen(false);
  }, []);

  const saveClinicSettings = useCallback(
    async (next: ClinicSettings, spreadsheetInput?: string) => {
      setSettings(next);
      setClockTick(new Date());

      const updated = await sheetService.updateSettings({
        nextSettings: next,
        currentAppointments: appointments,
        spreadsheetInput,
      });
      setSettings(updated.settings);
      setAppointments(updated.appointments);
      if (typeof updated.googleSheetConnected === 'boolean') {
        setGoogleSheetConnected(updated.googleSheetConnected);
      }
      if (updated.spreadsheetUrl) {
        setSpreadsheetUrl(updated.spreadsheetUrl);
      }
      setClockTick(new Date());
    },
    [appointments]
  );

  const isAuthenticatedAdmin = true;

  const contextValue = useMemo<ClinicContextValue>(
    () => ({
      isHydrated,
      syncMode,
      googleSheetConnected,
      spreadsheetUrl,
      dailySheetName,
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
      connectGoogleSheet,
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
      googleSheetConnected,
      spreadsheetUrl,
      dailySheetName,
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
      connectGoogleSheet,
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
