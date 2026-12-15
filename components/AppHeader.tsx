"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeToggle } from "@/components/ThemeToggle";
import {
  InstallPwaPrompt,
  InstallPwaTopBanner,
} from "@/components/InstallPwaPrompt";
import { Cloud, Database, LayoutGrid, FileText } from "lucide-react";

export interface AppHeaderProps {
  storageMode: "supabase" | "local";
  rightAction?: React.ReactNode;
}

const NAV_ITEMS = [
  {
    href: "/",
    label: "บอร์ด",
    icon: LayoutGrid,
    isActive: (pathname: string) => pathname === "/",
  },
  {
    href: "/summary",
    label: "สรุปงาน",
    icon: FileText,
    isActive: (pathname: string) => pathname.startsWith("/summary"),
  },
] as const;

export function AppHeader({ storageMode, rightAction }: AppHeaderProps) {
  const pathname = usePathname() || "/";

  return (
    <>
      {/* Mobile Top In-Flow Install Banner (never overlaps cards or FAB, permanently dismissible) */}
      <InstallPwaTopBanner />

      <header className="sticky top-0 z-30 shrink-0 border-b border-slate-200/90 bg-white/85 dark:border-slate-800 dark:bg-slate-900/85 backdrop-blur-md">
      <div className="w-full px-4 sm:px-6 lg:px-[24px] py-2 sm:py-3">
        {/* Top Row: Brand, Desktop Nav, Actions */}
        <div className="flex items-center justify-between gap-3">
          {/* Brand & Subtitle */}
          <div className="min-w-0 flex items-center gap-4 lg:gap-6">
            <div className="min-w-0">
              <div className="flex items-center gap-2.5">
                <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white truncate">
                  <Link
                    href="/"
                    className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                  >
                    งานอาจารย์เปรม
                  </Link>
                </h1>
                <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 bg-slate-100/80 dark:bg-slate-800/60 shrink-0">
                  {storageMode === "supabase" ? (
                    <>
                      <Cloud className="w-3 h-3 text-blue-500" />
                      <span>Supabase</span>
                    </>
                  ) : (
                    <>
                      <Database className="w-3 h-3 text-slate-500" />
                      <span>Local Demo</span>
                    </>
                  )}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                กระดานติดตามงานบทความ ตำรา และงานวิจัย
              </p>
            </div>

            {/* Desktop Navigation (≥ 768px) */}
            <nav
              aria-label="เมนูหลัก"
              className="hidden md:inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100/90 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/70 shrink-0"
            >
              {NAV_ITEMS.map((item) => {
                const active = item.isActive(pathname);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`inline-flex items-center gap-2 px-3.5 py-2 min-h-[38px] rounded-lg text-sm transition-all ${
                      active
                        ? "bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 font-semibold shadow-sm ring-1 ring-slate-200/80 dark:ring-slate-700/80"
                        : "text-slate-600 dark:text-slate-400 font-medium hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white/50 dark:hover:bg-slate-900/40"
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Right Action Buttons */}
          <div className="flex items-center gap-2 shrink-0">
            <InstallPwaPrompt />
            <ThemeToggle />
            {rightAction}
          </div>
        </div>

        {/* Mobile Navigation (< 768px): Full-width 2-button bar, easy to tap, never overflows */}
        <nav
          aria-label="เมนูหลักบนมือถือ"
          className="md:hidden mt-2 grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100/90 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/70"
        >
          {NAV_ITEMS.map((item) => {
            const active = item.isActive(pathname);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex items-center justify-center gap-2 min-h-[38px] px-3 py-1.5 rounded-lg text-sm transition-all ${
                  active
                    ? "bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 font-semibold shadow-sm ring-1 ring-slate-200/80 dark:ring-slate-700/80"
                    : "text-slate-600 dark:text-slate-400 font-medium hover:text-slate-900 dark:hover:text-slate-100"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
    </>
  );
}

export default AppHeader;
