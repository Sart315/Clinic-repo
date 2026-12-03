'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Globe,
  Loader2,
  LogOut,
  Menu,
  ShieldCheck,
  SlidersHorizontal,
  Stethoscope,
  X,
} from 'lucide-react';
import { clinicConfig } from '@/src/config/clinicConfig';
import { useClinic } from '@/src/context/ClinicContext';

export function Navbar() {
  const pathname = usePathname();
  const {
    language,
    toggleLanguage,
    currentServingToken,
    isAuthenticatedAdmin,
    adminSession,
    isSigningInAdmin,
    adminAuthError,
    clearAdminAuthError,
    loginWithGoogleAdmin,
    logoutGoogleAdmin,
    openAdminEditModal,
  } = useClinic();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const isHi = language === 'hi';
  const isHome = pathname === '/';

  const navLinks = [
    { label: isHi ? 'होम' : 'Home', href: '/' },
    { label: isHi ? 'सेवाएं' : 'Treatments', href: '/services' },
    { label: isHi ? 'डॉक्टर परिचय' : 'About Doctor', href: '/about' },
    { label: isHi ? 'टोकन बुकिंग' : 'Book Token', href: '/book' },
  ];

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  const handleAdminLoginClick = async () => {
    clearAdminAuthError();
    const res = await loginWithGoogleAdmin();
    if (res.ok) {
      setDrawerOpen(false);
    }
  };

  return (
    <>
      <header
        className={`sticky top-0 z-40 w-full transform-gpu transition-colors duration-200 ${
          isHome
            ? 'border-b border-white/15 bg-[#2954F2]/95 text-white shadow-[0_10px_30px_-15px_rgba(15,23,42,0.35)] backdrop-blur-md'
            : 'border-b border-[#E2E8F0] bg-white/98 text-[#0F172A] shadow-[0_1px_12px_-6px_rgba(15,23,42,0.1)]'
        }`}
      >
        <div className="mx-auto flex h-16 max-w-[1260px] items-center justify-between gap-4 px-4 sm:h-[72px] sm:px-6 lg:gap-8 lg:px-8">
          {/* Zone 1: Clinic Wordmark */}
          <div className="flex items-center gap-3">
            <Link
              href="/"
              prefetch={true}
              onClick={() => setDrawerOpen(false)}
              className="flex shrink-0 items-center gap-2.5 whitespace-nowrap transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
            >
              <span
                aria-hidden="true"
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl shadow-xs ${
                  isHome ? 'bg-white text-[#2E5BFF]' : 'bg-[#2E5BFF] text-white'
                }`}
              >
                <Stethoscope className="h-4 w-4" strokeWidth={2.3} />
              </span>
              <span className="font-display text-lg font-bold tracking-tight whitespace-nowrap">
                {isHi ? clinicConfig.branding.clinicNameHi : clinicConfig.branding.clinicName}
              </span>
            </Link>

            {/* Subtle Live Serving Token Pill */}
            <span
              data-testid="navbar-serving-token"
              className={`hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold tabular-nums lg:inline-flex ${
                isHome
                  ? 'border border-white/25 bg-white/12 text-white'
                  : 'border border-[#DBEAFE] bg-[#EFF6FF] text-[#1D4ED8]'
              }`}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-[#34D399]" aria-hidden="true" />
              <span>
                {isHi ? `अभी टोकन #${currentServingToken}` : `Serving #${currentServingToken}`}
              </span>
            </span>
          </div>

          {/* Zone 2: Separate Page Navigation Links */}
          <nav
            aria-label="Primary Navigation"
            className="hidden items-center gap-8 text-sm font-medium md:flex"
          >
            {navLinks.map((item) => {
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={true}
                  className={`relative shrink-0 whitespace-nowrap py-1 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-4 ${
                    isHome
                      ? isActive
                        ? 'font-bold text-white after:absolute after:right-0 after:bottom-0 after:left-0 after:h-0.5 after:rounded-full after:bg-white'
                        : 'text-white/80 hover:text-white'
                      : isActive
                        ? 'font-bold text-[#1D4ED8] after:absolute after:right-0 after:bottom-0 after:left-0 after:h-0.5 after:rounded-full after:bg-[#1D4ED8]'
                        : 'text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          {/* Zone 3: Language Switcher Button + CTA + 3-Lines Hamburger Drawer Button */}
          <div className="flex shrink-0 items-center gap-2.5">
            <button
              type="button"
              onClick={toggleLanguage}
              aria-label={isHi ? 'Switch website language to English' : 'वेबसाइट की भाषा हिन्दी में बदलें'}
              data-testid="language-toggle-btn"
              className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors duration-150 sm:text-sm ${
                isHome
                  ? 'border-white/30 bg-white/15 text-white hover:bg-white/25'
                  : 'border-[#CBD5E1] bg-[#F8FAFC] text-[#0F172A] hover:border-[#2E5BFF] hover:text-[#1D4ED8]'
              }`}
            >
              <Globe className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{isHi ? 'English' : 'हिन्दी'}</span>
            </button>

            <Link
              href="/book"
              prefetch={true}
              className={`hidden min-h-[42px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 py-2 text-xs font-bold sm:inline-flex sm:px-5 sm:text-sm ${
                isHome ? 'clinic-pill-white' : 'clinic-btn-dynamic'
              }`}
            >
              <span className="relative z-10">
                {isHi ? 'अपॉइंटमेंट बुक करें' : 'Book Appointment'}
              </span>
              <ArrowRight className="relative z-10 h-4 w-4" aria-hidden="true" />
            </Link>

            {/* 3-Lines Hamburger Menu Button (Accessible across all devices) */}
            <button
              type="button"
              data-testid="hamburger-menu-btn"
              aria-label={drawerOpen ? 'Close 3-lines navigation drawer' : 'Open 3-lines navigation drawer'}
              aria-expanded={drawerOpen}
              onClick={() => {
                clearAdminAuthError();
                setDrawerOpen((prev) => !prev);
              }}
              className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border transition-colors ${
                isHome
                  ? 'border-white/30 text-white hover:bg-white/15'
                  : 'border-[#E2E8F0] text-[#0F172A] hover:bg-[#F1F5F9]'
              }`}
            >
              {drawerOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>
      </header>

      {/* 3-Lines Slide-Out Navigation Drawer with Subtle Lower-Side "Admin Login" */}
      {drawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Navigation Menu Drawer"
          data-testid="hamburger-drawer"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
          className="fixed inset-0 z-50 flex justify-end bg-[#0F172A]/45 backdrop-blur-[2px]"
        >
          <div className="flex h-full w-full max-w-xs flex-col justify-between border-l border-[#E2E8F0] bg-white p-5 text-[#0F172A] shadow-2xl">
            {/* Top: Drawer Header & Navigation Links */}
            <div>
              <div className="flex items-center justify-between border-b border-[#F1F5F9] pb-4">
                <span className="font-display text-base font-bold text-[#0F172A]">
                  {isHi ? clinicConfig.branding.clinicNameHi : clinicConfig.branding.clinicName}
                </span>
                <button
                  type="button"
                  aria-label="Close menu drawer"
                  onClick={() => setDrawerOpen(false)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2E8F0] text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <nav aria-label="Drawer Navigation" className="mt-4 flex flex-col gap-1.5">
                {navLinks.map((item) => {
                  const isActive = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      prefetch={true}
                      onClick={() => setDrawerOpen(false)}
                      className={`rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors ${
                        isActive
                          ? 'bg-[#EFF6FF] font-bold text-[#1D4ED8]'
                          : 'text-[#0F172A] hover:bg-[#F8FAFC]'
                      }`}
                    >
                      {item.label}
                    </Link>
                  );
                })}
              </nav>
            </div>

            {/* Very Bottom (Lower Side) of 3-Lines Drawer: Subtle Admin Login */}
            <div className="border-t border-[#F1F5F9] pt-4">
              {adminAuthError && (
                <div
                  role="alert"
                  data-testid="admin-auth-error"
                  className="mb-3 flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs font-semibold text-[#B91C1C]"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{adminAuthError}</span>
                </div>
              )}

              {!isAuthenticatedAdmin ? (
                <button
                  type="button"
                  data-testid="hamburger-admin-login-btn"
                  disabled={isSigningInAdmin}
                  onClick={handleAdminLoginClick}
                  className="flex w-full items-center justify-between rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs font-semibold text-[#475569] transition-colors hover:border-[#2F4841] hover:bg-white hover:text-[#0F172A] disabled:opacity-55"
                >
                  <span className="inline-flex items-center gap-2">
                    {isSigningInAdmin ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#2F4841]" aria-hidden="true" />
                    ) : (
                      <ShieldCheck className="h-3.5 w-3.5 text-[#2F4841]" aria-hidden="true" />
                    )}
                    <span>{isSigningInAdmin ? 'Verifying Google…' : 'Admin Login'}</span>
                  </span>
                  <span className="text-[11px] font-medium text-[#94A3B8]">Google Auth</span>
                </button>
              ) : (
                <div className="space-y-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#2F4841]">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{adminSession?.email}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDrawerOpen(false);
                        openAdminEditModal();
                      }}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#2F4841] px-3 py-1.5 text-xs font-bold text-white transition-opacity hover:opacity-95"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await logoutGoogleAdmin();
                        setDrawerOpen(false);
                      }}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#475569] hover:text-[#0F172A]"
                    >
                      <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
