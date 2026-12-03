'use client';

import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  LogOut,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useClinic } from '@/src/context/ClinicContext';
import { ClinicSettings } from '@/src/utils/clinicLogic';

/**
 * Lower-Side Floating "Edit" Button & Minimalist 6-Item Admin Modal
 * - Completely hidden from regular customers (`!isAuthenticatedAdmin -> null`).
 * - Visible ONLY when a whitelisted doctor/admin logs in via Google inside the 3-lines menu.
 */
export function SecretarySheetPreview() {
  const {
    isAuthenticatedAdmin,
    isAdminEditOpen,
    openAdminEditModal,
    closeAdminEditModal,
    settings,
    saveClinicSettings,
    logoutGoogleAdmin,
    adminSession,
  } = useClinic();

  const [draft, setDraft] = useState<ClinicSettings>(settings);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!isAdminEditOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeAdminEditModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isAdminEditOpen, closeAdminEditModal]);

  // Regular visitors see ZERO admin UI and ZERO edit buttons
  if (!isAuthenticatedAdmin) {
    return null;
  }

  const isBookingActive = draft.bookingStatus === 'OPEN';

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setIsSaving(true);
    setFeedback(null);
    try {
      await saveClinicSettings({
        ...draft,
        dailyLimit: Math.max(1, Math.min(500, Math.floor(Number(draft.dailyLimit) || 80))),
        patientsPerHour: Math.max(1, Math.min(30, Math.floor(Number(draft.patientsPerHour) || 8))),
        opdStartTime: draft.opdStartTime || '09:30',
        bookingOpenTime: draft.bookingOpenTime || '07:00',
        bookingCloseTime: draft.bookingCloseTime || '09:00',
      });
      setFeedback({
        type: 'ok',
        text: 'Settings synced to Google Sheet.',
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
      {/* Lower-Side Floating "Edit" Button (Heritage Forest Green #2F4841) */}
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

      {/* Compact Bottom Drawer / Modal with ONLY the 6 Essential Controls */}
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
          <div className="w-full max-w-md overflow-hidden rounded-3xl border border-[#E2E8F0] bg-white shadow-2xl">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#2F4841] px-5 py-4 text-white">
              <div>
                <h2 id="admin-edit-drawer-title" className="font-display text-lg font-bold">
                  Clinic Controls
                </h2>
                <p className="text-[11px] text-white/80">
                  Verified: {adminSession?.email}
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
                      ? 'Active (OPEN during booking window)'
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

              {/* 3. Booking Window (Defaults to 07:00 – 09:00 IST) */}
              <div>
                <span className="block text-xs font-bold text-[#0F172A]">
                  3. Booking Window (IST)
                </span>
                <div className="mt-1.5 grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="admin-window-open"
                      className="block text-[11px] font-semibold text-[#475569]"
                    >
                      Open Time (Default 07:00)
                    </label>
                    <input
                      id="admin-window-open"
                      type="time"
                      value={draft.bookingOpenTime || '07:00'}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          bookingOpenTime: e.target.value,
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
                      Close Time (Default 09:00)
                    </label>
                    <input
                      id="admin-window-close"
                      type="time"
                      value={draft.bookingCloseTime || '09:00'}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          bookingCloseTime: e.target.value,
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
                      value={draft.opdStartTime}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          opdStartTime: e.target.value,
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

              {/* 6. Sign Out Button at the Bottom of the Modal */}
              <div className="border-t border-[#F1F5F9] pt-2">
                <button
                  type="button"
                  data-testid="admin-sign-out-btn"
                  onClick={logoutGoogleAdmin}
                  className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs font-bold text-[#475569] transition-colors hover:bg-[#F1F5F9] hover:text-[#0F172A]"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sign Out</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
