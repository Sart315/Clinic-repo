'use client';

import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  FileSpreadsheet,
  Link2,
  Loader2,
  RefreshCw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useClinic } from '@/src/context/ClinicContext';
import { ClinicSettings, normalizeTime24 } from '@/src/utils/clinicLogic';

/**
 * Lower-Side Floating "Edit" Button & Minimalist Admin Edit Panel
 * - Open and visible to all visitors per user request (no Google login barrier to edit controls).
 * - Includes 1-click "Connect & Auto-Create Google Sheet" which creates a real Google Spreadsheet
 *   in the user's Google account with a separate daily tab for every IST day (YYYY-MM-DD).
 * - Displays today's live Google Sheet bookings list, live next token number, live expected time,
 *   and 1-tap booking window presets so changing booking times works immediately.
 */
export function SecretarySheetPreview() {
  const {
    isAdminEditOpen,
    openAdminEditModal,
    closeAdminEditModal,
    settings,
    saveClinicSettings,
    refreshLiveSheetState,
    dailySheetName,
    googleSheetConnected,
    spreadsheetUrl,
    connectGoogleSheet,
    appointments,
    nextTokenNumber,
    nextExpectedTime,
    totalTodayRows,
    bookingWindowEval,
  } = useClinic();

  const [draft, setDraft] = useState<ClinicSettings>(settings);
  const [sheetUrlInput, setSheetUrlInput] = useState('');
  const [showUrlField, setShowUrlField] = useState(false);
  const [isConnectingSheet, setIsConnectingSheet] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isRechecking, setIsRechecking] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!isAdminEditOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeAdminEditModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isAdminEditOpen, closeAdminEditModal]);

  const isBookingActive = draft.bookingStatus === 'OPEN';

  const handleConnectGoogleSheet = async () => {
    if (isConnectingSheet) return;
    setIsConnectingSheet(true);
    setFeedback(null);
    try {
      const res = await connectGoogleSheet(sheetUrlInput.trim() || undefined);
      setFeedback({
        type: res.ok ? 'ok' : 'err',
        text: res.ok
          ? `Google Sheet connected & daily tab (${dailySheetName}) created!`
          : res.error || 'Could not connect Google Sheet.',
      });
    } finally {
      setIsConnectingSheet(false);
    }
  };

  const handleRecheckSheet = async () => {
    if (isRechecking) return;
    setIsRechecking(true);
    setFeedback(null);
    try {
      await refreshLiveSheetState();
      setFeedback({
        type: 'ok',
        text: `Rechecked Google Sheet (${dailySheetName}): ${totalTodayRows} booked today · Next is Token #${nextTokenNumber}`,
      });
    } finally {
      setIsRechecking(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setIsSaving(true);
    setFeedback(null);
    try {
      const normalizedNext: ClinicSettings = {
        ...draft,
        dailyLimit: Math.max(1, Math.min(500, Math.floor(Number(draft.dailyLimit) || 80))),
        patientsPerHour: Math.max(1, Math.min(30, Math.floor(Number(draft.patientsPerHour) || 8))),
        opdStartTime: normalizeTime24(draft.opdStartTime, '09:30'),
        bookingOpenTime: normalizeTime24(draft.bookingOpenTime, '07:00'),
        bookingCloseTime: normalizeTime24(draft.bookingCloseTime, '09:00'),
      };
      await saveClinicSettings(normalizedNext);
      setDraft(normalizedNext);
      setFeedback({
        type: 'ok',
        text: `Saved! Booking window is now ${normalizedNext.bookingOpenTime} – ${normalizedNext.bookingCloseTime} IST.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save settings.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      {/* Lower-Side Floating "Edit" Button (Heritage Forest Green #2F4841 — Open to All Visitors) */}
      <button
        type="button"
        data-testid="admin-floating-edit-btn"
        onClick={() => {
          setDraft(settings);
          setFeedback(null);
          openAdminEditModal();
        }}
        className="fixed right-5 bottom-5 z-50 inline-flex min-h-[44px] items-center gap-2 rounded-full border border-white/20 bg-[#2F4841] px-5 py-2.5 text-sm font-bold text-white shadow-[0_14px_30px_-8px_rgba(47,72,65,0.65)] transition-transform duration-150 hover:scale-[1.02] active:scale-[0.98]"
      >
        <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
        <span>Edit</span>
      </button>

      {/* Compact Bottom Drawer / Modal with Live Daily Google Sheet Auto-Create, Recheck & Controls */}
      {isAdminEditOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-edit-drawer-title"
          data-testid="admin-edit-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeAdminEditModal();
          }}
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#0F172A]/50 p-3 sm:items-center sm:p-6"
        >
          <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-3xl border border-[#E2E8F0] bg-white shadow-2xl">
            {/* Header */}
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#E2E8F0] bg-[#2F4841] px-5 py-4 text-white">
              <div>
                <h2 id="admin-edit-drawer-title" className="font-display text-lg font-bold">
                  Admin Edit Panel
                </h2>
                <p className="text-[11px] text-white/85">
                  Auto Daily Google Sheet Tab: <strong className="font-mono">{dailySheetName}</strong>
                </p>
              </div>
              <button
                type="button"
                aria-label="Close Edit Modal"
                onClick={closeAdminEditModal}
                className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-white/85 hover:bg-white/15 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Google Sheet Auto-Creation & Live Sync Bar */}
            <div className="border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[#0F172A]">
                  <FileSpreadsheet className="h-4 w-4 shrink-0 text-[#2F4841]" aria-hidden="true" />
                  <span>
                    Booked Today: <strong>{totalTodayRows}</strong> · Next:{' '}
                    <strong className="text-[#1D4ED8]">Token #{nextTokenNumber}</strong> (
                    {nextExpectedTime})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleRecheckSheet}
                  disabled={isRechecking}
                  data-testid="admin-recheck-sheet-btn"
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-bold text-[#2F4841] hover:bg-[#F1F5F9] disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3 w-3 ${isRechecking ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>Recheck Sheet</span>
                </button>
              </div>

              {/* Connect / Auto-Create Google Sheet OR Open Live Google Sheet */}
              <div className="mt-2.5 rounded-2xl border border-[#CBD5E1] bg-white p-3">
                {googleSheetConnected && spreadsheetUrl ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#065F46]">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#10B981]" />
                      <span>Google Sheet Active (Tab: {dailySheetName})</span>
                    </div>
                    <a
                      href={spreadsheetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="open-live-google-sheet-link"
                      className="inline-flex items-center gap-1 rounded-lg bg-[#2F4841] px-2.5 py-1 text-[11px] font-bold text-white hover:opacity-95"
                    >
                      <span>Open Google Sheet</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[11px] font-semibold text-[#334155]">
                        Auto-create live Google Sheet with daily tab{' '}
                        <strong className="font-mono text-[#0F172A]">{dailySheetName}</strong>:
                      </p>
                      <button
                        type="button"
                        onClick={() => setShowUrlField((v) => !v)}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1D4ED8] hover:underline"
                      >
                        <Link2 className="h-3 w-3" />
                        <span>{showUrlField ? 'Hide Sheet URL' : 'Have an existing Sheet URL?'}</span>
                      </button>
                    </div>

                    {showUrlField && (
                      <input
                        type="text"
                        value={sheetUrlInput}
                        onChange={(e) => setSheetUrlInput(e.target.value)}
                        placeholder="Paste Google Sheet URL or Web App URL (optional)"
                        className="block w-full rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-1.5 text-xs text-[#0F172A] focus:border-[#2F4841] focus:bg-white focus:outline-none"
                      />
                    )}

                    <button
                      type="button"
                      onClick={handleConnectGoogleSheet}
                      disabled={isConnectingSheet}
                      data-testid="connect-google-sheet-btn"
                      className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#1D4ED8] px-3 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#1E40AF] disabled:opacity-60"
                    >
                      {isConnectingSheet ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          <span>Creating Daily Google Sheet ({dailySheetName})…</span>
                        </>
                      ) : (
                        <>
                          <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {sheetUrlInput.trim()
                              ? 'Link & Sync This Google Sheet'
                              : '1-Click Auto-Create Live Google Sheet'}
                          </span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>

              {/* Live Today's Bookings Preview (Synced from Google Sheet) */}
              <div className="mt-2.5 rounded-2xl border border-[#E2E8F0] bg-white p-2.5">
                <div className="flex items-center justify-between text-[11px] font-bold text-[#0F172A]">
                  <span>Today&apos;s Sheet Rows ({dailySheetName})</span>
                  <span className="font-mono text-[#1D4ED8]">{appointments.length} rows</span>
                </div>
                {appointments.length === 0 ? (
                  <p className="mt-1 text-[11px] text-[#64748B]">
                    No bookings in today&apos;s sheet yet. First booking starts at Token #1.
                  </p>
                ) : (
                  <ul className="mt-1.5 max-h-28 space-y-1 overflow-y-auto pr-1">
                    {appointments.map((apt) => (
                      <li
                        key={apt.id || `tok-${apt.tokenNo}`}
                        className="flex items-center justify-between rounded-lg bg-[#F8FAFC] px-2.5 py-1 text-[11px]"
                      >
                        <span className="font-bold text-[#0F172A]">
                          <strong className="font-mono text-[#1D4ED8]">#{apt.tokenNo}</strong>{' '}
                          {apt.patientName}
                        </span>
                        <span className="font-mono text-[10px] font-semibold text-[#475569]">
                          {apt.expectedTime}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <form onSubmit={handleSave} className="space-y-4 p-5">
              {/* 1. Everyday Patient Limit */}
              <div>
                <label
                  htmlFor="admin-daily-limit"
                  className="block text-xs font-bold text-[#0F172A]"
                >
                  1. Everyday Patient Limit
                </label>
                <input
                  id="admin-daily-limit"
                  type="number"
                  min={1}
                  max={500}
                  value={draft.dailyLimit}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      dailyLimit: Math.max(1, parseInt(e.target.value || '1', 10)),
                    }))
                  }
                  className="mt-1.5 block min-h-[42px] w-full rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-3.5 py-2 font-mono text-sm font-semibold tabular-nums text-[#0F172A] focus:border-[#2F4841] focus:bg-white focus:outline-none"
                />
              </div>

              {/* 2. Stop / Resume Booking Toggle Switch */}
              <div className="flex items-center justify-between rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
                <div>
                  <span className="block text-xs font-bold text-[#0F172A]">
                    2. Stop / Resume Booking
                  </span>
                  <span className="text-[11px] text-[#475569]">
                    {isBookingActive
                      ? `Active (${bookingWindowEval.canBook ? 'Form Unlocked Now' : 'Waiting for Window Time'})`
                      : 'Paused (Emergency Stop Active)'}
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isBookingActive}
                  data-testid="admin-stop-resume-toggle"
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      bookingStatus: prev.bookingStatus === 'OPEN' ? 'PAUSED' : 'OPEN',
                    }))
                  }
                  className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                    isBookingActive ? 'bg-[#2F4841]' : 'bg-[#CBD5E1]'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                      isBookingActive ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {/* 3. Booking Window (IST) + Quick Unlock Presets */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span className="block text-xs font-bold text-[#0F172A]">
                    3. Booking Window (IST)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      data-testid="admin-preset-open-24h"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          bookingStatus: 'OPEN',
                          bookingOpenTime: '00:00',
                          bookingCloseTime: '23:59',
                        }))
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-bold text-[#065F46] hover:bg-[#D1FAE5]"
                    >
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      <span>Open All Day (24h)</span>
                    </button>
                    <button
                      type="button"
                      data-testid="admin-preset-7to9"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          bookingOpenTime: '07:00',
                          bookingCloseTime: '09:00',
                        }))
                      }
                      className="rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-semibold text-[#475569] hover:bg-[#F1F5F9]"
                    >
                      7–9 AM
                    </button>
                  </div>
                </div>

                <div className="mt-1.5 grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="admin-window-open"
                      className="block text-[11px] font-semibold text-[#475569]"
                    >
                      Open Time (24h IST)
                    </label>
                    <input
                      id="admin-window-open"
                      type="time"
                      value={normalizeTime24(draft.bookingOpenTime, '07:00')}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          bookingOpenTime: normalizeTime24(e.target.value, '07:00'),
                        }))
                      }
                      className="mt-1 block min-h-[40px] w-full rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-1.5 font-mono text-sm tabular-nums text-[#0F172A] focus:border-[#2F4841] focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="admin-window-close"
                      className="block text-[11px] font-semibold text-[#475569]"
                    >
                      Close Time (24h IST)
                    </label>
                    <input
                      id="admin-window-close"
                      type="time"
                      value={normalizeTime24(draft.bookingCloseTime, '09:00')}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          bookingCloseTime: normalizeTime24(e.target.value, '09:00'),
                        }))
                      }
                      className="mt-1 block min-h-[40px] w-full rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-1.5 font-mono text-sm tabular-nums text-[#0F172A] focus:border-[#2F4841] focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* 4. OPD Start Time & Patients Per Hour */}
              <div>
                <span className="block text-xs font-bold text-[#0F172A]">
                  4. OPD Start Time &amp; Patients Per Hour
                </span>
                <div className="mt-1.5 grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="admin-opd-start"
                      className="block text-[11px] font-semibold text-[#475569]"
                    >
                      OPD Start Time (IST)
                    </label>
                    <input
                      id="admin-opd-start"
                      type="time"
                      value={normalizeTime24(draft.opdStartTime, '09:30')}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          opdStartTime: normalizeTime24(e.target.value, '09:30'),
                        }))
                      }
                      className="mt-1 block min-h-[40px] w-full rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-1.5 font-mono text-sm tabular-nums text-[#0F172A] focus:border-[#2F4841] focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="admin-patients-per-hour"
                      className="block text-[11px] font-semibold text-[#475569]"
                    >
                      Patients / Hour
                    </label>
                    <input
                      id="admin-patients-per-hour"
                      type="number"
                      min={1}
                      max={30}
                      value={draft.patientsPerHour}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          patientsPerHour: Math.max(1, parseInt(e.target.value || '8', 10)),
                        }))
                      }
                      className="mt-1 block min-h-[40px] w-full rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-1.5 font-mono text-sm tabular-nums text-[#0F172A] focus:border-[#2F4841] focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {feedback && (
                <div
                  role="status"
                  className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold ${
                    feedback.type === 'ok'
                      ? 'border border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]'
                      : 'border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
                  }`}
                >
                  {feedback.type === 'ok' && (
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>{feedback.text}</span>
                </div>
              )}

              {/* 5. Save Changes Button */}
              <button
                type="submit"
                disabled={isSaving}
                data-testid="admin-save-settings-btn"
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#2F4841] px-4 py-2.5 text-sm font-bold text-white shadow-sm transition-opacity hover:opacity-95 disabled:opacity-55"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Saving Changes…</span>
                  </>
                ) : (
                  <span>Save Changes</span>
                )}
              </button>

              {/* 6. Close Panel Button at the Bottom of the Modal */}
              <div className="border-t border-[#F1F5F9] pt-2">
                <button
                  type="button"
                  data-testid="admin-close-btn"
                  onClick={closeAdminEditModal}
                  className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs font-bold text-[#475569] transition-colors hover:bg-[#F1F5F9] hover:text-[#0F172A]"
                >
                  <span>Close Panel</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
