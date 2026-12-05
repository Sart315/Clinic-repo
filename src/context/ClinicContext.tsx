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
  ClinicCMS,
  DEFAULT_CMS_VALUES,
  getDefaultSettings,
  sheetService,
} from '@/src/services/sheetService';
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
  cms: ClinicCMS;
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
    name: string;
    phone: string;
    website: string;
    formFillMs: number;
    mathA: number;
    mathB: number;
    mathAnswer: number;
  }) => Promise<AppointmentRecord>;
  isAdminEditOpen: boolean;
  openAdminEditModal: () => void;
  closeAdminEditModal: () => void;
}

const ClinicContext = createContext<ClinicContextValue | null>(null);

export function ClinicProvider({ children }: { children: React.ReactNode }) {
  const [isLoadingSheet, setIsLoadingSheet] = useState<boolean>(true);
  const [nextToken, setNextToken] = useState<number | null>(null);
  const [bookedCount, setBookedCount] = useState<number>(0);
  const [dailyLimit, setDailyLimit] = useState<number>(300);
  const [remainingSlots, setRemainingSlots] = useState<number>(300);
  const [expectedTime, setExpectedTime] = useState<string>('--:--');
  const [withinWindow, setWithinWindow] = useState<boolean>(false);
  const [isBookingOpen, setIsBookingOpen] = useState<boolean>(false);
  const [settings, setSettings] = useState<ClinicSettings>(getDefaultSettings);
  const [cms, setCms] = useState<ClinicCMS>(DEFAULT_CMS_VALUES);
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
      setCms(loaded.cms);
      setDailySheetName(loaded.date);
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

  // Poll GET /api/status on page load, tab focus, and every 15 seconds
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

    // Poll GET /api/status every 15 seconds so live token number and window status stay synced
    const pollInterval = window.setInterval(() => {
      void refreshLiveSheetState();
    }, 15000);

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

  // 1-second clock tick for live IST countdown timers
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
    async (input: {
      name: string;
      phone: string;
      website: string;
      formFillMs: number;
      mathA: number;
      mathB: number;
      mathAnswer: number;
    }) => {
      if (bookingLockRef.current) {
        throw new Error('Booking already in progress.');
      }
      if (!isBookingOpen) {
        throw new Error('Booking window is currently closed.');
      }
      bookingLockRef.current = true;
      setIsSubmittingBooking(true);

      try {
        const result = await sheetService.bookPatientToken(input);
        await refreshLiveSheetState();
        setLatestReceipt(result.appointment);
        return result.appointment;
      } finally {
        bookingLockRef.current = false;
        setIsSubmittingBooking(false);
      }
    },
    [isBookingOpen, refreshLiveSheetState]
  );

  const openAdminEditModal = useCallback(() => {
    setIsAdminEditOpen(true);
  }, []);

  const closeAdminEditModal = useCallback(() => {
    setIsAdminEditOpen(false);
  }, []);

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
      cms,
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
      cms,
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
