"use client";

import React, { useEffect, useState, useCallback } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {
  Download,
  Smartphone,
  Share,
  PlusSquare,
  MoreVertical,
  X,
  CheckCircle2,
} from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
  prompt(): Promise<void>;
}

const BANNER_DISMISSED_KEY = "pwa_install_banner_dismissed_v1";

// Module-level singletons shared across header button & top banner
let globalDeferredPrompt: BeforeInstallPromptEvent | null = null;
let swRegistrationChecked = false;
const bannerListeners = new Set<() => void>();

function notifyBannerListeners() {
  bannerListeners.forEach((fn) => fn());
}

/**
 * Registers /sw.js safely ONLY ONCE if no active registration exists yet,
 * avoiding duplicate /sw.js fetches on reload (which cause ERR_ABORTED /
 * "An unknown error occurred when fetching the script" in Chromium).
 */
async function registerServiceWorkerSafely(): Promise<void> {
  if (swRegistrationChecked) return;
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  if (!window.isSecureContext) return;

  swRegistrationChecked = true;

  try {
    // If a Service Worker for "/" is already registered, let the browser manage updates natively
    // instead of firing a competing register() fetch on every page load/reload.
    const existing = await navigator.serviceWorker.getRegistration("/");
    if (existing && existing.active?.scriptURL?.endsWith("/sw.js")) {
      return;
    }

    // Verify /sw.js is directly reachable as valid JavaScript (not 404, not 302 auth redirect)
    const res = await fetch("/sw.js", {
      method: "GET",
      cache: "no-cache",
      credentials: "same-origin",
    });
    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    if (!res.ok || res.redirected || !contentType.includes("javascript")) {
      return;
    }

    await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  } catch {
    // Swallow SW errors gracefully; install button & manual guide remain fully functional
  }
}

function usePwaInstallState() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(true); // Start hidden until localStorage is checked (no flash)
  const [guideOpen, setGuideOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);

    // Register Service Worker safely after window load
    const triggerSwRegistration = () => {
      void registerServiceWorkerSafely();
    };
    if (document.readyState === "complete") {
      triggerSwRegistration();
    } else {
      window.addEventListener("load", triggerSwRegistration, { once: true });
    }

    // Check if already installed (standalone mode)
    const standaloneMatch =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone ===
        true;
    setIsStandalone(standaloneMatch);

    // Detect iOS (iPhone / iPad / iPod)
    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    // Read permanent dismissal flag from localStorage
    const syncDismissed = () => {
      try {
        setBannerDismissed(localStorage.getItem(BANNER_DISMISSED_KEY) === "1");
      } catch {
        setBannerDismissed(false);
      }
    };
    syncDismissed();
    bannerListeners.add(syncDismissed);

    if (globalDeferredPrompt) {
      setDeferredPrompt(globalDeferredPrompt);
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      const promptEvent = e as BeforeInstallPromptEvent;
      globalDeferredPrompt = promptEvent;
      setDeferredPrompt(promptEvent);
    };

    const handleAppInstalled = () => {
      globalDeferredPrompt = null;
      setDeferredPrompt(null);
      setIsStandalone(true);
      setGuideOpen(false);
      try {
        localStorage.setItem(BANNER_DISMISSED_KEY, "1");
      } catch {
        // Ignore storage errors
      }
      notifyBannerListeners();
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      bannerListeners.delete(syncDismissed);
      window.removeEventListener("load", triggerSwRegistration);
      window.removeEventListener(
        "beforeinstallprompt",
        handleBeforeInstallPrompt
      );
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  const handleInstallClick = useCallback(async () => {
    const promptToUse = deferredPrompt || globalDeferredPrompt;
    if (promptToUse) {
      try {
        await promptToUse.prompt();
        const choiceResult = await promptToUse.userChoice;
        if (choiceResult.outcome === "accepted") {
          globalDeferredPrompt = null;
          setDeferredPrompt(null);
        }
        return;
      } catch {
        // Fallback to guide dialog if native prompt fails
      }
    }
    setGuideOpen(true);
  }, [deferredPrompt]);

  const handleDismissBannerPermanently = useCallback(() => {
    setBannerDismissed(true);
    try {
      localStorage.setItem(BANNER_DISMISSED_KEY, "1");
    } catch {
      // Ignore storage errors
    }
    notifyBannerListeners();
  }, []);

  return {
    mounted,
    isStandalone,
    isIOS,
    bannerDismissed,
    guideOpen,
    setGuideOpen,
    handleInstallClick,
    handleDismissBannerPermanently,
  };
}

function InstallGuideDialog({
  open,
  onOpenChange,
  isIOS,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isIOS: boolean;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm animate-in fade-in-0 duration-200" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed z-50 inset-x-4 top-1/2 -translate-y-1/2 max-w-md mx-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl outline-none space-y-4 animate-in fade-in-50 zoom-in-95 duration-200"
        >
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-3">
              <img
                src="/icon-192.png"
                alt="งานอาจารย์เปรม"
                className="w-11 h-11 rounded-xl shadow-sm border border-slate-200/70 dark:border-slate-700"
              />
              <div>
                <Dialog.Title className="text-base font-bold text-slate-900 dark:text-white">
                  ติดตั้งเป็นไอคอนบนมือถือ
                </Dialog.Title>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  เปิดใช้งานเต็มจอได้ทันทีเหมือนแอปทั่วไป
                </p>
              </div>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="ปิดหน้าต่าง"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 dark:hover:text-white -mr-1 -mt-1"
              >
                <X className="w-5 h-5" />
              </button>
            </Dialog.Close>
          </div>

          {isIOS ? (
            <div className="space-y-3 text-sm text-slate-700 dark:text-slate-200">
              <p className="text-xs font-semibold text-blue-600 dark:text-blue-400 flex items-center gap-1.5">
                <Smartphone className="w-4 h-4" />
                <span>สำหรับ iPhone / iPad (Safari หรือ Chrome):</span>
              </p>
              <ol className="space-y-2.5 text-xs sm:text-sm">
                <li className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800">
                  <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <div className="flex-1">
                    กดปุ่ม{" "}
                    <span className="inline-flex items-center gap-1 font-semibold text-slate-900 dark:text-white px-1.5 py-0.5 rounded bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600">
                      <Share className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      แชร์ (Share)
                    </span>{" "}
                    ที่แถบด้านล่างหรือมุมขวาบนของเบราว์เซอร์
                  </div>
                </li>
                <li className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800">
                  <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <div className="flex-1">
                    เลื่อนลงมาแล้วกดเลือก{" "}
                    <span className="inline-flex items-center gap-1 font-semibold text-slate-900 dark:text-white px-1.5 py-0.5 rounded bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600">
                      <PlusSquare className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      เพิ่มไปยังหน้าจอโฮม (Add to Home Screen)
                    </span>
                  </div>
                </li>
                <li className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800">
                  <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <div className="flex-1">
                    กดปุ่ม{" "}
                    <span className="font-bold text-blue-600 dark:text-blue-400">
                      &quot;เพิ่ม&quot; (Add)
                    </span>{" "}
                    ที่มุมขวาบน เป็นอันเสร็จเรียบร้อย!
                  </div>
                </li>
              </ol>
            </div>
          ) : (
            <div className="space-y-3 text-sm text-slate-700 dark:text-slate-200">
              <p className="text-xs font-semibold text-blue-600 dark:text-blue-400 flex items-center gap-1.5">
                <Smartphone className="w-4 h-4" />
                <span>วิธีเพิ่มเป็นไอคอนแอปบนหน้าจอมือถือ:</span>
              </p>
              <ol className="space-y-2.5 text-xs sm:text-sm">
                <li className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800">
                  <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <div className="flex-1">
                    กดปุ่มเมนู{" "}
                    <span className="inline-flex items-center gap-0.5 font-semibold text-slate-900 dark:text-white px-1.5 py-0.5 rounded bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600">
                      <MoreVertical className="w-3.5 h-3.5" /> (จุด 3 จุด)
                    </span>{" "}
                    ที่มุมขวาบนของเบราว์เซอร์ (หรือปุ่มแชร์{" "}
                    <Share className="inline w-3.5 h-3.5" /> บน iPhone)
                  </div>
                </li>
                <li className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800">
                  <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <div className="flex-1">
                    เลือกเมนู{" "}
                    <span className="inline-flex items-center gap-1 font-semibold text-slate-900 dark:text-white px-1.5 py-0.5 rounded bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600">
                      <Download className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      ติดตั้งแอป (Install app)
                    </span>{" "}
                    หรือ{" "}
                    <span className="font-semibold text-slate-900 dark:text-white">
                      &quot;เพิ่มลงในหน้าจอหลัก&quot;
                    </span>
                  </div>
                </li>
                <li className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800">
                  <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <div className="flex-1">
                    กดยืนยัน{" "}
                    <span className="font-bold text-blue-600 dark:text-blue-400">
                      &quot;ติดตั้ง&quot;
                    </span>{" "}
                    ไอคอนเว็บจะไปอยู่ที่หน้าจอโฮมทันทีครับ
                  </div>
                </li>
              </ol>
            </div>
          )}

          <div className="pt-1 flex justify-end">
            <Dialog.Close asChild>
              <button
                type="button"
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-sm transition"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>เข้าใจแล้ว</span>
              </button>
            </Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/**
 * In-flow top mobile install banner (renders at the very top of the page above header).
 * Never overlaps task cards or the bottom-right FAB button, and stays permanently closed
 * in localStorage once the user dismisses it.
 */
export function InstallPwaTopBanner() {
  const {
    mounted,
    isStandalone,
    isIOS,
    bannerDismissed,
    guideOpen,
    setGuideOpen,
    handleInstallClick,
    handleDismissBannerPermanently,
  } = usePwaInstallState();

  if (!mounted || isStandalone || bannerDismissed) {
    return null;
  }

  return (
    <>
      <div
        role="region"
        aria-label="ชวนติดตั้งแอปบนมือถือ"
        data-testid="pwa-top-banner"
        className="md:hidden w-full border-b border-blue-200/80 bg-blue-50/95 dark:border-blue-900/70 dark:bg-blue-950/60 px-3 py-2"
      >
        <div className="flex items-center gap-2.5">
          <img
            src="/icon-192.png"
            alt="งานอาจารย์เปรม"
            className="w-8 h-8 rounded-lg shrink-0 shadow-sm border border-blue-200/70 dark:border-blue-800"
          />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
              ติดตั้ง &quot;งานอาจารย์เปรม&quot; ลงมือถือ
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
              เพิ่มเป็นไอคอนหน้าจอโฮม เปิดได้ทันที
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleInstallClick}
              className="min-h-[34px] px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm transition active:scale-95"
            >
              กดติดตั้ง
            </button>
            <button
              type="button"
              onClick={handleDismissBannerPermanently}
              aria-label="ปิดแบนเนอร์ติดตั้งแอปถาวร"
              title="ปิดแถบนี้ถาวร"
              className="min-h-[34px] min-w-[32px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-800 hover:bg-blue-100/80 dark:text-slate-400 dark:hover:text-white dark:hover:bg-blue-900/60 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      <InstallGuideDialog
        open={guideOpen}
        onOpenChange={setGuideOpen}
        isIOS={isIOS}
      />
    </>
  );
}

/**
 * Header install button on mobile (always accessible even after closing the top banner).
 */
export function InstallPwaPrompt() {
  const {
    mounted,
    isStandalone,
    isIOS,
    guideOpen,
    setGuideOpen,
    handleInstallClick,
  } = usePwaInstallState();

  if (!mounted || isStandalone) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={handleInstallClick}
        className="md:hidden inline-flex min-h-[40px] items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-blue-200 bg-blue-50/90 hover:bg-blue-100 text-blue-700 dark:border-blue-800 dark:bg-blue-950/70 dark:text-blue-300 text-xs font-semibold shadow-sm transition active:scale-95"
        aria-label="ติดตั้งแอปลงหน้าจอมือถือ"
        title="ติดตั้งเป็นไอคอนแอปบนมือถือ"
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>ติดตั้งแอป</span>
      </button>

      <InstallGuideDialog
        open={guideOpen}
        onOpenChange={setGuideOpen}
        isIOS={isIOS}
      />
    </>
  );
}

export default InstallPwaPrompt;
