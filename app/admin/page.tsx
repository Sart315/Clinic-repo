'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Loader2,
  Lock,
  LogOut,
  Phone,
  Save,
  Search,
  Settings,
  Users,
} from 'lucide-react';
import { useClinic } from '@/src/context/ClinicContext';
import {
  AdminDashboardPayload,
  ClinicCMS,
  DEFAULT_CMS_VALUES,
  getDefaultSettings,
  getStoredAdminToken,
  parseBackendSettings,
  sheetService,
} from '@/src/services/sheetService';
import { ClinicSettings, normalizeTime24 } from '@/src/utils/clinicLogic';

export default function AdminPage() {
  const { refreshLiveSheetState } = useClinic();

  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [isVerifyingSession, setIsVerifyingSession] = useState<boolean>(true);
  const [passwordInput, setPasswordInput] = useState<string>('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState<boolean>(false);

  const [activeTab, setActiveTab] = useState<'queue' | 'cms'>('queue');
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [adminData, setAdminData] = useState<AdminDashboardPayload | null>(null);
  const [isLoadingAdmin, setIsLoadingAdmin] = useState<boolean>(false);
  const [togglingToken, setTogglingToken] = useState<number | null>(null);

  // Clinic list filter & search for fast reception desk scanning
  const [listFilter, setListFilter] = useState<'all' | 'waiting' | 'visited'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [timingDraft, setTimingDraft] = useState<ClinicSettings>(getDefaultSettings);
  const [isTimingDirty, setIsTimingDirty] = useState<boolean>(false);
  const [isSavingTiming, setIsSavingTiming] = useState<boolean>(false);
  const [timingFeedback, setTimingFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const [cmsDraft, setCmsDraft] = useState<ClinicCMS>(DEFAULT_CMS_VALUES);
  const [isCmsDirty, setIsCmsDirty] = useState<boolean>(false);
  const [isSavingCms, setIsSavingCms] = useState<boolean>(false);
  const [cmsFeedback, setCmsFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const fetchAdminDashboard = useCallback(
    async (token: string, dateToLoad?: string, syncDrafts = false) => {
      try {
        const data = await sheetService.getAdminData(token, dateToLoad);
        setAdminData(data);
        if (!dateToLoad) {
          setSelectedDate(data.date);
        }
        if (syncDrafts || !isTimingDirty) {
          const parsed = parseBackendSettings(
            data.settings as unknown as Record<string, unknown>
          );
          setTimingDraft(parsed.settings);
        }
        if (syncDrafts || !isCmsDirty) {
          setCmsDraft(data.cms);
        }
        return true;
      } catch (err) {
        if (err instanceof Error && err.message === 'UNAUTHORIZED') {
          setSessionToken(null);
          setAdminData(null);
        }
        return false;
      }
    },
    [isCmsDirty, isTimingDirty]
  );

  // On page mount, verify any stored session token in sessionStorage with the server
  useEffect(() => {
    let active = true;
    const verifyStoredToken = async () => {
      await Promise.resolve();
      if (!active) return;

      const stored = getStoredAdminToken();
      if (!stored) {
        setSessionToken(null);
        setAdminData(null);
        setIsVerifyingSession(false);
        return;
      }

      setIsVerifyingSession(true);
      try {
        const data = await sheetService.getAdminData(stored, undefined);
        if (!active) return;
        setSessionToken(stored);
        setAdminData(data);
        setSelectedDate(data.date);
        const parsed = parseBackendSettings(
          data.settings as unknown as Record<string, unknown>
        );
        setTimingDraft(parsed.settings);
        setCmsDraft(data.cms);
        setIsTimingDirty(false);
        setIsCmsDirty(false);
      } catch {
        if (!active) return;
        setSessionToken(null);
        setAdminData(null);
      } finally {
        if (active) setIsVerifyingSession(false);
      }
    };

    void verifyStoredToken();

    return () => {
      active = false;
    };
  }, []);

  // Auto-refresh Admin patient list and circular graph every 10 seconds while authenticated
  useEffect(() => {
    if (!sessionToken) return;
    const interval = window.setInterval(() => {
      void fetchAdminDashboard(sessionToken, selectedDate || undefined, false);
    }, 10000);
    return () => window.clearInterval(interval);
  }, [sessionToken, selectedDate, fetchAdminDashboard]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoggingIn || !passwordInput.trim()) return;
    setIsLoggingIn(true);
    setLoginError(null);

    try {
      const { token } = await sheetService.adminLogin(passwordInput.trim());
      setPasswordInput('');
      setSessionToken(token);
      setIsLoadingAdmin(true);
      await fetchAdminDashboard(token, undefined, true);
    } catch (err) {
      setLoginError(
        err instanceof Error ? err.message : 'Invalid admin password.'
      );
    } finally {
      setIsLoggingIn(false);
      setIsLoadingAdmin(false);
    }
  };

  const handleLogout = async () => {
    const tokenToClear = sessionToken;
    setSessionToken(null);
    setAdminData(null);
    setPasswordInput('');
    setLoginError(null);
    await sheetService.adminLogout(tokenToClear);
  };

  const handleDateChange = async (nextDate: string) => {
    if (!sessionToken) return;
    setSelectedDate(nextDate);
    setIsLoadingAdmin(true);
    await fetchAdminDashboard(sessionToken, nextDate, false);
    setIsLoadingAdmin(false);
  };

  const handleToggleVisited = async (patientToken: number, currentVisited: boolean) => {
    if (!sessionToken || !adminData) return;
    const targetDate = selectedDate || adminData.date;
    setTogglingToken(patientToken);

    // Optimistic UI update
    const nextVisited = !currentVisited;
    setAdminData((prev) => {
      if (!prev) return prev;
      const updatedPatients = prev.patients.map((p) =>
        p.token === patientToken ? { ...p, visited: nextVisited } : p
      );
      const visitedCount = updatedPatients.filter((p) => p.visited).length;
      return {
        ...prev,
        patients: updatedPatients,
        visitedCount,
      };
    });

    try {
      const updated = await sheetService.toggleVisited({
        token: sessionToken,
        date: targetDate,
        patientToken,
        visited: nextVisited,
      });
      setAdminData(updated);
    } catch {
      await fetchAdminDashboard(sessionToken, targetDate, false);
    } finally {
      setTogglingToken(null);
    }
  };

  const handleInstantStatusToggle = async () => {
    if (!sessionToken || isSavingTiming) return;
    const nextStatus: 'OPEN' | 'CLOSED' =
      timingDraft.bookingStatus === 'OPEN' ? 'CLOSED' : 'OPEN';
    const nextSettings: ClinicSettings = {
      ...timingDraft,
      bookingStatus: nextStatus,
    };
    setTimingDraft(nextSettings);
    setIsSavingTiming(true);
    setTimingFeedback(null);
    try {
      const updated = await sheetService.updateSettings(
        sessionToken,
        nextSettings,
        selectedDate || undefined
      );
      setAdminData(updated);
      setIsTimingDirty(false);
      await refreshLiveSheetState();
      setTimingFeedback({
        type: 'ok',
        text: `Booking status switched to ${nextStatus}. Queue preserved.`,
      });
    } catch (err) {
      setTimingFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to update status.',
      });
    } finally {
      setIsSavingTiming(false);
    }
  };

  const handleSaveTiming = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessionToken || isSavingTiming) return;
    setIsSavingTiming(true);
    setTimingFeedback(null);

    try {
      const normalized: ClinicSettings = {
        ...timingDraft,
        dailyLimit: Math.max(1, Math.min(300, Math.floor(Number(timingDraft.dailyLimit) || 300))),
        patientsPerHour: Math.max(
          1,
          Math.min(60, Math.floor(Number(timingDraft.patientsPerHour) || 8))
        ),
        opdStartTime: normalizeTime24(timingDraft.opdStartTime, '10:00'),
        bookingOpenTime: normalizeTime24(timingDraft.bookingOpenTime, '07:00'),
        bookingCloseTime: normalizeTime24(timingDraft.bookingCloseTime, '09:00'),
        bookingStatus: timingDraft.bookingStatus === 'OPEN' ? 'OPEN' : 'CLOSED',
      };

      const updated = await sheetService.updateSettings(
        sessionToken,
        normalized,
        selectedDate || undefined
      );
      setAdminData(updated);
      setTimingDraft(normalized);
      setIsTimingDirty(false);
      await refreshLiveSheetState();
      setTimingFeedback({
        type: 'ok',
        text: 'Timing saved. Today’s token queue continues without reset.',
      });
    } catch (err) {
      setTimingFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to save timing.',
      });
    } finally {
      setIsSavingTiming(false);
    }
  };

  const handleSaveCMS = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessionToken || isSavingCms) return;
    setIsSavingCms(true);
    setCmsFeedback(null);

    try {
      const updated = await sheetService.updateCMS(
        sessionToken,
        cmsDraft,
        selectedDate || undefined
      );
      setAdminData(updated);
      setCmsDraft(updated.cms);
      setIsCmsDirty(false);
      await refreshLiveSheetState();
      setCmsFeedback({
        type: 'ok',
        text: 'Clinic CMS details saved and published live to the homepage.',
      });
    } catch (err) {
      setCmsFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to save CMS details.',
      });
    } finally {
      setIsSavingCms(false);
    }
  };

  // Circular Progress Ring Math
  const bookedTotal = adminData?.bookedCount ?? 0;
  const maxLimit = Math.max(1, adminData?.dailyLimit ?? timingDraft.dailyLimit ?? 300);
  const visitedTotal = adminData?.visitedCount ?? 0;
  const waitingTotal = Math.max(0, bookedTotal - visitedTotal);
  const ringRatio = Math.min(1, Math.max(0, bookedTotal / maxLimit));
  const circleRadius = 58;
  const circleCircumference = 2 * Math.PI * circleRadius;
  const strokeDashoffset = circleCircumference * (1 - ringRatio);

  // Filtered sequential patient list (always remains ordered 1, 2, 3...)
  const allPatients = adminData?.patients ?? [];
  const filteredPatients = allPatients.filter((p) => {
    if (listFilter === 'waiting' && p.visited) return false;
    if (listFilter === 'visited' && !p.visited) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const matchToken = String(p.token).includes(q);
      const matchName = p.name.toLowerCase().includes(q);
      const matchPhone = p.phone.includes(q);
      return matchToken || matchName || matchPhone;
    }
    return true;
  });

  return (
    <div className="min-h-[calc(100vh-72px)] w-full bg-[#F1F5F9]">
      {/* =====================================================================
          STATE 1: NOT AUTHENTICATED -> SHOW ONLY CLEAN ADMIN LOGIN PAGE
         ===================================================================== */}
      {!sessionToken ? (
        <div className="mx-auto flex min-h-[calc(100vh-140px)] max-w-[1260px] flex-col items-center justify-center px-4 py-12 sm:px-6 lg:px-8">
          <div
            data-testid="admin-login-card"
            className="w-full max-w-md overflow-hidden rounded-3xl border border-[#CBD5E1] bg-white shadow-xl"
          >
            <div className="border-b border-[#E2E8F0] bg-[#0F172A] px-6 py-5 text-white">
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-white/75 hover:text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Back to Clinic Website</span>
              </Link>
              <div className="mt-3 flex items-center gap-2.5">
                <Lock className="h-5 w-5 text-[#6B8EFF]" aria-hidden="true" />
                <h1 className="font-display text-xl font-bold">
                  Admin Panel Login
                </h1>
              </div>
            </div>

            {isVerifyingSession ? (
              <div className="flex flex-col items-center justify-center gap-3 p-12 text-sm font-semibold text-[#475569]">
                <Loader2 className="h-6 w-6 animate-spin text-[#2E5BFF]" />
                <span>Verifying server session…</span>
              </div>
            ) : (
              <form onSubmit={handleLoginSubmit} className="space-y-5 p-6 sm:p-7">
                <p className="text-sm leading-relaxed text-[#475569]">
                  Enter the clinic administrator password to open the full-page Live Patient Queue, 7-Day History, and Clinic CMS.
                </p>

                {loginError && (
                  <div
                    role="alert"
                    data-testid="admin-login-error"
                    className="flex items-center gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-bold text-[#B91C1C]"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{loginError}</span>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="admin-password-input"
                    className="block text-xs font-bold text-[#0F172A] uppercase tracking-wider"
                  >
                    Admin Password
                  </label>
                  <input
                    id="admin-password-input"
                    data-testid="admin-password-input"
                    type="password"
                    autoComplete="current-password"
                    required
                    value={passwordInput}
                    onChange={(e) => {
                      setPasswordInput(e.target.value);
                      if (loginError) setLoginError(null);
                    }}
                    placeholder="Enter admin password"
                    className="mt-1.5 block min-h-[48px] w-full rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-4 py-3 text-base text-[#0F172A] focus:border-[#2E5BFF] focus:bg-white focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isLoggingIn || !passwordInput.trim()}
                  data-testid="admin-login-submit-btn"
                  className="clinic-btn-dynamic inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-bold text-white disabled:opacity-50"
                >
                  {isLoggingIn ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Verifying on Server…</span>
                    </>
                  ) : (
                    <span>Sign In to Admin Panel</span>
                  )}
                </button>
              </form>
            )}
          </div>
        </div>
      ) : (
        /* =====================================================================
           STATE 2: AUTHENTICATED -> FULL-PAGE ADMIN WORKSPACE
           ===================================================================== */
        <div data-testid="admin-dashboard-container" className="w-full pb-16">
          {/* Top Bar Inside Admin Page */}
          <div className="border-b border-[#1E293B] bg-[#0F172A] text-white shadow-sm">
            <div className="mx-auto flex max-w-[1380px] flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
              <div className="flex flex-wrap items-center gap-4">
                <Link
                  href="/"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-bold text-white/90 hover:bg-white/20 hover:text-white"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Back to Website</span>
                </Link>

                <h1 className="font-display text-lg font-bold tracking-tight sm:text-xl">
                  Clinic Admin Panel
                </h1>

                {/* "Last 7 Days" Dropdown Selector (Defaults to Today in IST yyyy-MM-dd) */}
                <div className="flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-xs">
                  <Calendar className="h-4 w-4 text-[#6B8EFF]" aria-hidden="true" />
                  <label htmlFor="admin-date-selector" className="font-semibold text-white/90">
                    Last 7 Days:
                  </label>
                  <select
                    id="admin-date-selector"
                    data-testid="admin-date-selector"
                    value={selectedDate || adminData?.date || ''}
                    onChange={(e) => void handleDateChange(e.target.value)}
                    className="rounded-lg bg-[#1E293B] px-2.5 py-1 font-mono text-xs font-bold tabular-nums text-white focus:outline-none"
                  >
                    {(adminData?.last7Days || []).map((dayItem, idx) => (
                      <option key={dayItem.date} value={dayItem.date}>
                        {dayItem.date} {idx === 0 ? '(Today)' : ''} — {dayItem.bookedCount} booked
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Tabs: "Live Queue" (default), "Clinic CMS", and "Logout" */}
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  data-testid="admin-tab-queue"
                  onClick={() => setActiveTab('queue')}
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition-colors sm:text-sm ${
                    activeTab === 'queue'
                      ? 'bg-[#2E5BFF] text-white shadow-xs'
                      : 'bg-white/10 text-white/85 hover:bg-white/20 hover:text-white'
                  }`}
                >
                  <Users className="h-4 w-4" aria-hidden="true" />
                  <span>Live Queue</span>
                </button>

                <button
                  type="button"
                  data-testid="admin-tab-cms"
                  onClick={() => setActiveTab('cms')}
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition-colors sm:text-sm ${
                    activeTab === 'cms'
                      ? 'bg-[#2E5BFF] text-white shadow-xs'
                      : 'bg-white/10 text-white/85 hover:bg-white/20 hover:text-white'
                  }`}
                >
                  <Settings className="h-4 w-4" aria-hidden="true" />
                  <span>Clinic CMS</span>
                </button>

                <button
                  type="button"
                  data-testid="admin-logout-btn"
                  onClick={() => void handleLogout()}
                  className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-xs font-bold text-white transition-colors hover:border-[#DC2626] hover:bg-[#DC2626] sm:text-sm"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span>Logout</span>
                </button>
              </div>
            </div>
          </div>

          {/* Full-Page Body Container */}
          <div className="mx-auto max-w-[1380px] px-4 pt-6 sm:px-6 lg:px-8">
            {activeTab === 'queue' ? (
              /* ===============================================================
                 TAB 1: "LIVE QUEUE" — 2-COLUMN CLINIC WORKSPACE
                 - LEFT COLUMN (4 cols):
                   1. Top-Left Card: Circular progress ring (e.g. 31/300) + "Total" + visited count
                   2. Bottom-Left Card ("Timing"): Timing inputs + instant OPEN/CLOSED + "Save Timing"
                 - RIGHT COLUMN (8 cols — wide, ultra-clear patient list):
                   Sequential numbered list (1, 2, 3...) displaying ONLY Token Number,
                   Patient Name, Phone Number, and large interactive Visited Checkbox on the right.
                 =============================================================== */
              <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
                {/* LEFT COLUMN (4 cols on desktop so Right List has maximum breathing room) */}
                <div className="space-y-6 lg:col-span-4">
                  {/* 1. TOP-LEFT CARD: Circular Progress Ring + "Total" + Visited Count */}
                  <div
                    data-testid="admin-total-ring-card"
                    className="flex flex-col items-center justify-center rounded-2xl border border-[#CBD5E1] bg-white p-6 text-center shadow-xs"
                  >
                    <div
                      data-testid="admin-circular-progress"
                      className="relative flex h-40 w-40 items-center justify-center"
                    >
                      <svg className="h-full w-full -rotate-90" viewBox="0 0 140 140">
                        <circle
                          cx="70"
                          cy="70"
                          r={circleRadius}
                          fill="none"
                          stroke="#E2E8F0"
                          strokeWidth="12"
                        />
                        <circle
                          cx="70"
                          cy="70"
                          r={circleRadius}
                          fill="none"
                          stroke="#2E5BFF"
                          strokeWidth="12"
                          strokeLinecap="round"
                          strokeDasharray={circleCircumference}
                          strokeDashoffset={strokeDashoffset}
                          className="transition-all duration-300"
                        />
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center">
                        <span
                          data-testid="admin-ring-count-text"
                          className="font-mono text-2xl font-extrabold tabular-nums text-[#0F172A]"
                        >
                          {bookedTotal}/{maxLimit}
                        </span>
                      </div>
                    </div>

                    <p className="mt-2 font-display text-2xl font-bold text-[#0F172A]">
                      Total
                    </p>

                    <div className="mt-3 grid w-full grid-cols-2 gap-2.5 border-t border-[#F1F5F9] pt-3">
                      <div className="rounded-xl bg-[#ECFDF5] px-3 py-2">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#065F46]">
                          Visited
                        </p>
                        <p
                          data-testid="admin-visited-count"
                          className="font-mono text-lg font-extrabold tabular-nums text-[#15803D]"
                        >
                          {visitedTotal}
                        </p>
                      </div>
                      <div className="rounded-xl bg-[#EFF6FF] px-3 py-2">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#1E40AF]">
                          Waiting
                        </p>
                        <p className="font-mono text-lg font-extrabold tabular-nums text-[#1D4ED8]">
                          {waitingTotal}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* 2. BOTTOM-LEFT CARD ("Timing") */}
                  <div
                    data-testid="admin-timing-card"
                    className="rounded-2xl border border-[#CBD5E1] bg-white p-5 shadow-xs"
                  >
                    <div className="flex items-center justify-between border-b border-[#F1F5F9] pb-3.5">
                      <h2 className="font-display text-xl font-bold text-[#0F172A]">
                        Timing
                      </h2>
                      {/* Instant OPEN / CLOSED Toggle */}
                      <button
                        type="button"
                        data-testid="admin-instant-status-toggle"
                        onClick={() => void handleInstantStatusToggle()}
                        className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold transition-colors ${
                          timingDraft.bookingStatus === 'OPEN'
                            ? 'bg-[#DCFCE7] text-[#15803D]'
                            : 'bg-[#FEE2E2] text-[#B91C1C]'
                        }`}
                      >
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Status: {timingDraft.bookingStatus}</span>
                      </button>
                    </div>

                    <form onSubmit={handleSaveTiming} className="mt-4 space-y-4">
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label
                            htmlFor="timing-booking-start"
                            className="block text-xs font-bold text-[#0F172A]"
                          >
                            Booking_Start_Time
                          </label>
                          <input
                            id="timing-booking-start"
                            data-testid="timing-booking-start"
                            type="time"
                            value={normalizeTime24(timingDraft.bookingOpenTime, '07:00')}
                            onChange={(e) => {
                              setIsTimingDirty(true);
                              setTimingDraft((prev) => ({
                                ...prev,
                                bookingOpenTime: normalizeTime24(e.target.value, '07:00'),
                              }));
                            }}
                            className="mt-1 block min-h-[42px] w-full rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2 font-mono text-sm font-bold tabular-nums text-[#0F172A] focus:border-[#2E5BFF] focus:bg-white focus:outline-none"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="timing-booking-end"
                            className="block text-xs font-bold text-[#0F172A]"
                          >
                            Booking_End_Time
                          </label>
                          <input
                            id="timing-booking-end"
                            data-testid="timing-booking-end"
                            type="time"
                            value={normalizeTime24(timingDraft.bookingCloseTime, '09:00')}
                            onChange={(e) => {
                              setIsTimingDirty(true);
                              setTimingDraft((prev) => ({
                                ...prev,
                                bookingCloseTime: normalizeTime24(e.target.value, '09:00'),
                              }));
                            }}
                            className="mt-1 block min-h-[42px] w-full rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2 font-mono text-sm font-bold tabular-nums text-[#0F172A] focus:border-[#2E5BFF] focus:bg-white focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2.5">
                        <div>
                          <label
                            htmlFor="timing-opd-start"
                            className="block text-xs font-bold text-[#0F172A]"
                          >
                            OPD_Start_Time
                          </label>
                          <input
                            id="timing-opd-start"
                            data-testid="timing-opd-start"
                            type="time"
                            value={normalizeTime24(timingDraft.opdStartTime, '10:00')}
                            onChange={(e) => {
                              setIsTimingDirty(true);
                              setTimingDraft((prev) => ({
                                ...prev,
                                opdStartTime: normalizeTime24(e.target.value, '10:00'),
                              }));
                            }}
                            className="mt-1 block min-h-[42px] w-full rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-2 font-mono text-xs font-bold tabular-nums text-[#0F172A] focus:border-[#2E5BFF] focus:bg-white focus:outline-none"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="timing-daily-limit"
                            className="block text-xs font-bold text-[#0F172A]"
                          >
                            Daily_Limit
                          </label>
                          <input
                            id="timing-daily-limit"
                            data-testid="timing-daily-limit"
                            type="number"
                            min={1}
                            max={300}
                            value={timingDraft.dailyLimit}
                            onChange={(e) => {
                              setIsTimingDirty(true);
                              setTimingDraft((prev) => ({
                                ...prev,
                                dailyLimit: Math.max(
                                  1,
                                  Math.min(300, parseInt(e.target.value || '1', 10))
                                ),
                              }));
                            }}
                            className="mt-1 block min-h-[42px] w-full rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-2 font-mono text-sm font-bold tabular-nums text-[#0F172A] focus:border-[#2E5BFF] focus:bg-white focus:outline-none"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="timing-pph"
                            className="block text-xs font-bold text-[#0F172A]"
                          >
                            Patients/Hr
                          </label>
                          <input
                            id="timing-pph"
                            data-testid="timing-pph"
                            type="number"
                            min={1}
                            max={60}
                            value={timingDraft.patientsPerHour}
                            onChange={(e) => {
                              setIsTimingDirty(true);
                              setTimingDraft((prev) => ({
                                ...prev,
                                patientsPerHour: Math.max(
                                  1,
                                  Math.min(60, parseInt(e.target.value || '8', 10))
                                ),
                              }));
                            }}
                            className="mt-1 block min-h-[42px] w-full rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-2 font-mono text-sm font-bold tabular-nums text-[#0F172A] focus:border-[#2E5BFF] focus:bg-white focus:outline-none"
                          />
                        </div>
                      </div>

                      {timingFeedback && (
                        <div
                          role="status"
                          className={`flex items-center gap-2 rounded-xl px-3 py-2.5 text-xs font-bold ${
                            timingFeedback.type === 'ok'
                              ? 'border border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]'
                              : 'border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
                          }`}
                        >
                          {timingFeedback.type === 'ok' && (
                            <CheckCircle2 className="h-4 w-4 shrink-0" />
                          )}
                          <span>{timingFeedback.text}</span>
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={isSavingTiming}
                        data-testid="admin-save-timing-btn"
                        className="clinic-btn-dynamic inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"
                      >
                        {isSavingTiming ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            <span>Saving Timing…</span>
                          </>
                        ) : (
                          <>
                            <Save className="h-4 w-4" />
                            <span>Save Timing</span>
                          </>
                        )}
                      </button>
                    </form>
                  </div>
                </div>

                {/* RIGHT COLUMN (8 cols on desktop): High-Clarity Sequential Patient Queue List */}
                <div
                  data-testid="admin-patient-list-card"
                  className="overflow-hidden rounded-2xl border border-[#CBD5E1] bg-white shadow-xs lg:col-span-8"
                >
                  {/* List Header + Filter Bar */}
                  <div className="border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-4 sm:px-6">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2.5">
                          <h2 className="font-display text-xl font-bold text-[#0F172A] sm:text-2xl">
                            Patient Queue List ({selectedDate || adminData?.date})
                          </h2>
                          {isLoadingAdmin && (
                            <Loader2 className="h-4 w-4 animate-spin text-[#2E5BFF]" />
                          )}
                        </div>
                        <p className="mt-0.5 text-xs font-medium text-[#475569]">
                          Sequential order (1, 2, 3…) · Auto-refreshes every 10 seconds · Tap checkbox to mark visited
                        </p>
                      </div>

                      {/* Filter Pills: All / Waiting / Visited */}
                      <div className="flex items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white p-1">
                        <button
                          type="button"
                          onClick={() => setListFilter('all')}
                          className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                            listFilter === 'all'
                              ? 'bg-[#0F172A] text-white'
                              : 'text-[#475569] hover:text-[#0F172A]'
                          }`}
                        >
                          All ({bookedTotal})
                        </button>
                        <button
                          type="button"
                          onClick={() => setListFilter('waiting')}
                          className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                            listFilter === 'waiting'
                              ? 'bg-[#2E5BFF] text-white'
                              : 'text-[#475569] hover:text-[#0F172A]'
                          }`}
                        >
                          Waiting ({waitingTotal})
                        </button>
                        <button
                          type="button"
                          onClick={() => setListFilter('visited')}
                          className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                            listFilter === 'visited'
                              ? 'bg-[#15803D] text-white'
                              : 'text-[#475569] hover:text-[#0F172A]'
                          }`}
                        >
                          Visited ({visitedTotal})
                        </button>
                      </div>
                    </div>

                    {/* Quick Search Input */}
                    <div className="relative mt-3.5">
                      <Search
                        className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search by Token Number, Patient Name, or Phone Number…"
                        className="block min-h-[42px] w-full rounded-xl border border-[#CBD5E1] bg-white pr-4 pl-10 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#2E5BFF] focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Explicit Table Column Header Strip for Instant Clinic Readability */}
                  <div className="grid grid-cols-12 items-center gap-3 border-b border-[#E2E8F0] bg-[#F1F5F9] px-5 py-3 text-xs font-extrabold uppercase tracking-wider text-[#334155] sm:px-6">
                    <div className="col-span-2 sm:col-span-2">Token</div>
                    <div className="col-span-5 sm:col-span-5">Patient Name</div>
                    <div className="col-span-3 sm:col-span-3">Phone Number</div>
                    <div className="col-span-2 text-right sm:col-span-2">Visited</div>
                  </div>

                  {/* Sequential Patient Rows */}
                  {!adminData || allPatients.length === 0 ? (
                    <div
                      data-testid="admin-empty-queue"
                      className="px-6 py-16 text-center"
                    >
                      <p className="font-display text-lg font-bold text-[#0F172A]">
                        No bookings for {selectedDate || adminData?.date || 'today'} yet
                      </p>
                      <p className="mt-1 text-sm text-[#64748B]">
                        New patient tokens will appear here automatically in sequential order (1, 2, 3…).
                      </p>
                    </div>
                  ) : filteredPatients.length === 0 ? (
                    <div className="px-6 py-12 text-center text-sm font-medium text-[#64748B]">
                      No patients match your current search or filter.
                    </div>
                  ) : (
                    <ul
                      data-testid="admin-sequential-patient-list"
                      className="divide-y divide-[#E2E8F0]"
                    >
                      {filteredPatients.map((patient) => {
                        const isVisited = Boolean(patient.visited);
                        return (
                          <li
                            key={`admin-row-${patient.token}`}
                            data-testid={`admin-patient-row-${patient.token}`}
                            className={`grid grid-cols-12 items-center gap-3 px-5 py-4 transition-colors sm:px-6 ${
                              isVisited
                                ? 'bg-[#F8FAFC]'
                                : 'bg-white hover:bg-[#EFF6FF]/45'
                            }`}
                          >
                            {/* 1. Sequential Token Number Badge */}
                            <div className="col-span-2 sm:col-span-2">
                              <span
                                className={`inline-flex h-11 min-w-[46px] items-center justify-center rounded-xl px-3 font-mono text-lg font-extrabold tabular-nums shadow-2xs ${
                                  isVisited
                                    ? 'border border-[#CBD5E1] bg-[#E2E8F0] text-[#475569]'
                                    : 'bg-[#2E5BFF] text-white'
                                }`}
                              >
                                {patient.token}
                              </span>
                            </div>

                            {/* 2. Patient Name (Large, high-contrast for clinic desk) */}
                            <div className="col-span-5 min-w-0 sm:col-span-5">
                              <p
                                className={`truncate font-display text-base font-bold sm:text-lg ${
                                  isVisited
                                    ? 'line-through text-[#64748B]'
                                    : 'text-[#0F172A]'
                                }`}
                              >
                                {patient.name}
                              </p>
                            </div>

                            {/* 3. Phone Number */}
                            <div className="col-span-3 sm:col-span-3">
                              <a
                                href={`tel:+91${patient.phone}`}
                                className="inline-flex items-center gap-1.5 font-mono text-sm font-bold tabular-nums text-[#1E293B] hover:text-[#2E5BFF] sm:text-base"
                              >
                                <Phone className="hidden h-3.5 w-3.5 shrink-0 text-[#2E5BFF] sm:inline" aria-hidden="true" />
                                <span>{patient.phone}</span>
                              </a>
                            </div>

                            {/* 4. Interactive Visited Checkbox on the Right */}
                            <div className="col-span-2 flex items-center justify-end gap-2.5 sm:col-span-2">
                              <label
                                htmlFor={`visited-check-${patient.token}`}
                                className={`hidden cursor-pointer rounded-lg px-2.5 py-1 text-xs font-bold sm:inline-block ${
                                  isVisited
                                    ? 'bg-[#DCFCE7] text-[#15803D]'
                                    : 'bg-[#F1F5F9] text-[#475569]'
                                }`}
                              >
                                {isVisited ? 'Visited' : 'Mark'}
                              </label>
                              <input
                                id={`visited-check-${patient.token}`}
                                type="checkbox"
                                aria-label={`Mark Token #${patient.token} (${patient.name}) as visited`}
                                data-testid={`admin-visited-checkbox-${patient.token}`}
                                checked={isVisited}
                                disabled={togglingToken === patient.token}
                                onChange={() =>
                                  void handleToggleVisited(patient.token, isVisited)
                                }
                                className="h-6 w-6 cursor-pointer rounded-md border-[#94A3B8] accent-[#15803D]"
                              />
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </div>
            ) : (
              /* ===============================================================
                 TAB 2: "CLINIC CMS" — EDIT & SAVE ALL CLINIC DETAILS LIVE
                 =============================================================== */
              <form
                onSubmit={handleSaveCMS}
                data-testid="admin-cms-form"
                className="mx-auto max-w-4xl space-y-5 rounded-2xl border border-[#CBD5E1] bg-white p-6 shadow-xs sm:p-8"
              >
                <div className="border-b border-[#F1F5F9] pb-4">
                  <h2 className="font-display text-xl font-bold text-[#0F172A]">
                    Integrated Clinic CMS
                  </h2>
                  <p className="mt-1 text-xs text-[#475569]">
                    Update Clinic Name, Doctor Name, Qualification, Location/Address, Google Maps Link, Phone, WhatsApp, Timings Display Text, and Announcement Banner.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="cms-clinic-name" className="block text-xs font-bold text-[#0F172A]">
                      Clinic Name
                    </label>
                    <input
                      id="cms-clinic-name"
                      data-testid="cms-clinic-name"
                      type="text"
                      value={cmsDraft.Clinic_Name}
                      onChange={(e) => {
                        setIsCmsDirty(true);
                        setCmsDraft((prev) => ({ ...prev, Clinic_Name: e.target.value }));
                      }}
                      className="mt-1 block min-h-[44px] w-full rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-3.5 py-2 text-sm text-[#0F172A] focus:border-[#2E5BFF] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="cms-doctor-name" className="block text-xs font-bold text-[#0F172A]">
                      Doctor Name
                    </label>
                    <input
                      id="cms-doctor-name"
                      data-testid="cms-doctor-name"
                      type="text"
                      value={cmsDraft.Doctor_Name}
                      onChange={(e) => {
                        setIsCmsDirty(true);
                        setCmsDraft((prev) => ({ ...prev, Doctor_Name: e.target.value }));
                      }}
                      className="mt-1 block min-h-[44px] w-full rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-3.5 py-2 text-sm text-[#0F172A] focus:border-[#2E5BFF] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor="cms-qualification" className="block text-xs font-bold text-[#0F172A]">
                      Qualification
                    </label>
                    <input
                      id="cms-qualification"
                      data-testid="cms-qualification"
                      type="text"
                      value={cmsDraft.Qualification}
                      onChange={(e) => {
                        setIsCmsDirty(true);
                        setCmsDraft((prev) => ({ ...prev, Qualification: e.target.value }));
                      }}
                      className="mt-1 block min-h-[44px] w-full rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-3.5 py-2 text-sm text-[#0F172A] focus:border-[#2E5BFF] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor="cms-location" className="block text-xs font-bold text-[#0F172A]">
                      Location / Address
                    </label>
                    <input
                      id="cms-location"
                      data-testid="cms-location"
                      type="text"
                      value={cmsDraft.Location_Address}
                      onChange={(e) => {
                        setIsCmsDirty(true);
                        setCmsDraft((prev) => ({ ...prev, Location_Address: e.target.value }));
                      }}
                      className="mt-1 block min-h-[44px] w-full rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-3.5 py-2 text-sm text-[#0F172A] focus:border-[#2E5BFF] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="cms-map-link" className="block text-xs font-bold text-[#0F172A]">
                      Google Maps Link
                    </label>
                    <input
                      id="cms-map-link"
                      data-testid="cms-map-link"
                      type="url"
                      value={cmsDraft.Map_Link}
                      onChange={(e) => {
                        setIsCmsDirty(true);
                        setCmsDraft((prev) => ({ ...prev, Map_Link: e.target.value }));
                      }}
                      className="mt-1 block min-h-[44px] w-full rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-3.5 py-2 text-sm text-[#0F172A] focus:border-[#2E5BFF] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="cms-timings-text" className="block text-xs font-bold text-[#0F172A]">
                      Clinic Timings Display Text
                    </label>
                    <input
                      id="cms-timings-text"
                      data-testid="cms-timings-text"
                      type="text"
                      value={cmsDraft.Clinic_Timings_Text}
                      onChange={(e) => {
                        setIsCmsDirty(true);
                        setCmsDraft((prev) => ({ ...prev, Clinic_Timings_Text: e.target.value }));
                      }}
                      className="mt-1 block min-h-[44px] w-full rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-3.5 py-2 text-sm text-[#0F172A] focus:border-[#2E5BFF] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="cms-phone" className="block text-xs font-bold text-[#0F172A]">
                      Phone Number
                    </label>
                    <input
                      id="cms-phone"
                      data-testid="cms-phone"
                      type="text"
                      value={cmsDraft.Phone_Number}
                      onChange={(e) => {
                        setIsCmsDirty(true);
                        setCmsDraft((prev) => ({ ...prev, Phone_Number: e.target.value }));
                      }}
                      className="mt-1 block min-h-[44px] w-full rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-3.5 py-2 font-mono text-sm text-[#0F172A] focus:border-[#2E5BFF] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="cms-whatsapp" className="block text-xs font-bold text-[#0F172A]">
                      WhatsApp Number
                    </label>
                    <input
                      id="cms-whatsapp"
                      data-testid="cms-whatsapp"
                      type="text"
                      value={cmsDraft.WhatsApp_Number}
                      onChange={(e) => {
                        setIsCmsDirty(true);
                        setCmsDraft((prev) => ({ ...prev, WhatsApp_Number: e.target.value }));
                      }}
                      className="mt-1 block min-h-[44px] w-full rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-3.5 py-2 font-mono text-sm text-[#0F172A] focus:border-[#2E5BFF] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor="cms-announcement" className="block text-xs font-bold text-[#0F172A]">
                      Announcement Banner
                    </label>
                    <input
                      id="cms-announcement"
                      data-testid="cms-announcement"
                      type="text"
                      value={cmsDraft.Announcement_Banner}
                      onChange={(e) => {
                        setIsCmsDirty(true);
                        setCmsDraft((prev) => ({ ...prev, Announcement_Banner: e.target.value }));
                      }}
                      className="mt-1 block min-h-[44px] w-full rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-3.5 py-2 text-sm text-[#0F172A] focus:border-[#2E5BFF] focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                {cmsFeedback && (
                  <div
                    role="status"
                    className={`flex items-center gap-2 rounded-xl px-4 py-3 text-xs font-bold ${
                      cmsFeedback.type === 'ok'
                        ? 'border border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]'
                        : 'border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
                    }`}
                  >
                    {cmsFeedback.type === 'ok' && <CheckCircle2 className="h-4 w-4 shrink-0" />}
                    <span>{cmsFeedback.text}</span>
                  </div>
                )}

                <div className="flex justify-end pt-2">
                  <button
                    type="submit"
                    disabled={isSavingCms}
                    data-testid="admin-save-cms-btn"
                    className="clinic-btn-dynamic inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl px-6 py-2.5 text-sm font-bold text-white disabled:opacity-50"
                  >
                    {isSavingCms ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Saving CMS…</span>
                      </>
                    ) : (
                      <>
                        <Save className="h-4 w-4" />
                        <span>Save & Publish CMS</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
