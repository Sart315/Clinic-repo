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
import { getDefaultSettings, sheetService } from '@/src/services/sheetService';
import {
  AppointmentRecord,
  BookingWindowEvaluation,
  ClinicSettings,
  SiteLanguage,
  evaluateBookingWindowIST,
  getISTDateComponents,
} from '@/src/utils/clinicLogic';

interface ClinicContextValue {
  isHydrated: boolean;
  isLoadingSheet: boolean;
  dailySheetName: string;
  language: SiteLanguage;
  setLanguage: (lang: SiteLanguage) => void;
  toggleLanguage: () => void;
  preselectedProblem: string;
  setPreselectedProblem: (val: string) => void;
  settings: ClinicSettings;
  appointments: AppointmentRecord[];
  bookedCount: number;
  dailyLimit: number;
  remainingSlots: number;
  nextToken: number | null;
  expectedTime: string;
  withinWindow: boolean;
  isBookingOpen: boolean;
  bookingWindowEval: BookingWindowEvaluation;
  effectiveBookingState: 'open' | 'countdown' | 'full';
  currentServingToken: number;
  nextTokenNumber: number | null;
  nextExpectedTime: string;
  latestReceipt: AppointmentRecord | null;
  setLatestReceipt: (record: AppointmentRecord | null) => void;
  isSubmittingBooking: boolean;
  refreshLiveSheetState: () => Promise<void>;
  bookAppointment: (input: {
    patientName: string;
    mobile: string;
    problem: string;
  }) => Promise<AppointmentRecord>;
  isAdminEditOpen: boolean;
  openAdminEditModal: () => void;
  closeAdminEditModal: () => void;
  saveClinicSettings: (next: ClinicSettings) => Promise<void>;
}

const ClinicContext = createContext<ClinicContextValue | null>(null);

export function ClinicProvider({ children }: { children: React.ReactNode }) {
  // Never initialize nextToken to a hardcoded default like 1; keep it null until GET arrives
  const [isLoadingSheet, setIsLoadingSheet] = useState<boolean>(true);
  const [nextToken, setNextToken] = useState<number | null>(null);
  const [bookedCount, setBookedCount] = useState<number>(0);
  const [dailyLimit, setDailyLimit] = useState<number>(80);
  const [remainingSlots, setRemainingSlots] = useState<number>(80);
  const [expectedTime, setExpectedTime] = useState<string>('--:--');
  const [withinWindow, setWithinWindow] = useState<boolean>(false);
  const [isBookingOpen, setIsBookingOpen] = useState<boolean>(false);
  const [settings, setSettings] = useState<ClinicSettings>(getDefaultSettings);
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [dailySheetName, setDailySheetName] = useState<string>(
    () => getISTDateComponents().dateString
  );
  const [isHydrated, setIsHydrated] = useState(false);
  const [language, setLanguageState] = useState<SiteLanguage>('en');
  const [preselectedProblem, setPreselectedProblem] = useState<string>('');
  const [latestReceipt, setLatestReceipt] = useState<AppointmentRecord | null>(null);
  const [isSubmittingBooking, setIsSubmittingBooking] = useState(false);
  const [clockTick, setClockTick] = useState<Date>(() => new Date());
  const [isAdminEditOpen, setIsAdminEditOpen] = useState(false);

  const bookingLockRef = useRef(false);

  const applyBackendState = useCallback(
    (loaded: Awaited<ReturnType<typeof sheetService.loadState>>) => {
      setNextToken(loaded.nextToken);
      setBookedCount(loaded.bookedCount);
      setDailyLimit(loaded.dailyLimit);
      setRemainingSlots(loaded.remainingSlots);
      setExpectedTime(loaded.expectedTime);
      setWithinWindow(loaded.withinWindow);
      setIsBookingOpen(loaded.isBookingOpen);
      setSettings(loaded.settings);
      setAppointments(loaded.appointments);
      setDailySheetName(loaded.dailySheetName);
      setIsLoadingSheet(false);
      setClockTick(new Date());
    },
    []
  );

  const refreshLiveSheetState = useCallback(async () => {
    try {
      const loaded = await sheetService.loadState();
      applyBackendState(loaded);
    } catch {
      setIsLoadingSheet(false);
    }
  }, [applyBackendState]);

  // 1. Auto-fetch GET ${SCRIPT_URL}?t=${Date.now()} on page load, tab focus, and every 30 seconds
  useEffect(() => {
    let active = true;

    sheetService
      .loadState()
      .then((loaded) => {
        if (!active) return;
        applyBackendState(loaded);
        setIsHydrated(true);
      })
      .catch(() => {
        if (!active) return;
        setIsLoadingSheet(false);
        setIsHydrated(true);
      });

    // Auto-poll ${SCRIPT_URL}?t=${Date.now()} every 30 seconds in the background
    const pollInterval = window.setInterval(() => {
      void refreshLiveSheetState();
    }, 30000);

    const onWindowFocus = () => {
      void refreshLiveSheetState();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void refreshLiveSheetState();
      }
    };

    window.addEventListener('focus', onWindowFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      active = false;
      window.clearInterval(pollInterval);
      window.removeEventListener('focus', onWindowFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [applyBackendState, refreshLiveSheetState]);

  // 2. 1-second clock tick for live IST countdown timers
  useEffect(() => {
    const timer = window.setInterval(() => {
      setClockTick(new Date());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const setLanguage = useCallback((lang: SiteLanguage) => {
    setLanguageState(lang);
  }, []);

  const toggleLanguage = useCallback(() => {
    setLanguageState((prev) => (prev === 'en' ? 'hi' : 'en'));
  }, []);

  const bookingWindowEval = useMemo(() => {
    const baseEval = evaluateBookingWindowIST(settings, bookedCount, clockTick);
    // Strictly align canBook & effectiveBookingState with backend's authoritative isBookingOpen & withinWindow
    if (isLoadingSheet) {
      return {
        ...baseEval,
        canBook: false,
      };
    }
    const effectiveState: 'open' | 'countdown' | 'full' = isBookingOpen
      ? 'open'
      : remainingSlots <= 0
        ? 'full'
        : 'countdown';
    const detailedState: BookingWindowEvaluation['detailedState'] = isBookingOpen
      ? 'open'
      : settings.bookingStatus !== 'OPEN'
        ? 'paused'
        : remainingSlots <= 0
          ? 'full'
          : baseEval.detailedState === 'open'
            ? 'after_window'
            : baseEval.detailedState;
    return {
      ...baseEval,
      canBook: isBookingOpen,
      effectiveBookingState: effectiveState,
      detailedState,
    };
  }, [settings, bookedCount, clockTick, isLoadingSheet, isBookingOpen, remainingSlots]);

  const effectiveBookingState = bookingWindowEval.effectiveBookingState;
  const currentServingToken =
    nextToken !== null ? Math.max(1, bookedCount > 0 ? nextToken - 1 : 1) : 1;

  const bookAppointment = useCallback(
    async (input: { patientName: string; mobile: string; problem: string }) => {
      if (bookingLockRef.current) {
        throw new Error('Booking already in progress.');
      }
      if (!isBookingOpen) {
        throw new Error('Booking window is currently closed.');
      }
      bookingLockRef.current = true;
      setIsSubmittingBooking(true);

      try {
        const result = await sheetService.bookPatientToken({
          name: input.patientName,
          phone: input.mobile,
          problem: input.problem,
          currentSettings: settings,
        });
        // Immediately re-fetch GET (?t=${Date.now()}) so the next patient sees the updated nextToken
        await refreshLiveSheetState();
        setLatestReceipt(result.appointment);
        return result.appointment;
      } finally {
        bookingLockRef.current = false;
        setIsSubmittingBooking(false);
      }
    },
    [isBookingOpen, refreshLiveSheetState, settings]
  );

  const openAdminEditModal = useCallback(() => {
    setIsAdminEditOpen(true);
  }, []);

  const closeAdminEditModal = useCallback(() => {
    setIsAdminEditOpen(false);
  }, []);

  const saveClinicSettings = useCallback(
    async (next: ClinicSettings) => {
      await sheetService.updateSettings(next);
      // Immediately re-fetch GET (?t=${Date.now()}) after saving settings
      await refreshLiveSheetState();
    },
    [refreshLiveSheetState]
  );

  const contextValue = useMemo<ClinicContextValue>(
    () => ({
      isHydrated,
      isLoadingSheet,
      dailySheetName,
      language,
      setLanguage,
      toggleLanguage,
      preselectedProblem,
      setPreselectedProblem,
      settings,
      appointments,
      bookedCount,
      dailyLimit,
      remainingSlots,
      nextToken,
      expectedTime,
      withinWindow,
      isBookingOpen,
      bookingWindowEval,
      effectiveBookingState,
      currentServingToken,
      nextTokenNumber: nextToken,
      nextExpectedTime: expectedTime,
      latestReceipt,
      setLatestReceipt,
      isSubmittingBooking,
      refreshLiveSheetState,
      bookAppointment,
      isAdminEditOpen,
      openAdminEditModal,
      closeAdminEditModal,
      saveClinicSettings,
    }),
    [
      isHydrated,
      isLoadingSheet,
      dailySheetName,
      language,
      setLanguage,
      toggleLanguage,
      preselectedProblem,
      settings,
      appointments,
      bookedCount,
      dailyLimit,
      remainingSlots,
      nextToken,
      expectedTime,
      withinWindow,
      isBookingOpen,
      bookingWindowEval,
      effectiveBookingState,
      currentServingToken,
      latestReceipt,
      isSubmittingBooking,
      refreshLiveSheetState,
      bookAppointment,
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
