"use client";

import React, { useState, useMemo, useCallback, useEffect, useRef } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  BoardDataResponse,
  Task,
  Step,
  UpdateTaskInput,
  CATEGORY_CONFIG,
} from "@/lib/types";
import {
  buildBoardSummary,
  formatSummaryPlainText,
  formatThaiDateTimeFullBE,
  ObservationKind,
} from "@/lib/summary";
import {
  getBoardDataAction,
  updateTaskAction,
  deleteTaskAction,
  toggleStepAction,
  addStepAction,
  addBulkStepsAction,
  updateStepTitleAction,
  deleteStepAction,
  reorderStepsAction,
} from "@/app/actions";
import { AppHeader } from "@/components/AppHeader";
import { TaskDetail } from "@/components/TaskDetail";
import {
  Copy,
  Check,
  RefreshCw,
  ListChecks,
  Clock,
  Lightbulb,
  Calendar,
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  ArrowRight,
  Sparkles,
} from "lucide-react";

export interface SummaryViewProps {
  initialData: BoardDataResponse;
  fetchedAt: string;
}

function getObservationDotClass(kind: ObservationKind): string {
  switch (kind) {
    case "urgent":
    case "overdue":
      return "bg-rose-500";
    case "waiting_complete":
      return "bg-emerald-500";
    case "due_missing":
    case "no_steps":
    default:
      return "bg-amber-500";
  }
}

export function SummaryView({ initialData, fetchedAt }: SummaryViewProps) {
  const [tasks, setTasks] = useState<Task[]>(initialData.tasks || []);
  const [storageMode] = useState<"supabase" | "local">(
    initialData.storageMode || "local"
  );
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string>(fetchedAt);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [copied, setCopied] = useState(false);

  // TaskDetail modal state
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [showCompletePromptForTaskId, setShowCompletePromptForTaskId] =
    useState<string | null>(null);

  const isDetailOpenRef = useRef(false);
  isDetailOpenRef.current = isDetailOpen;
  const lastRefreshMsRef = useRef<number>(Date.now());

  // Sync if server passes fresh props on navigation
  useEffect(() => {
    setTasks(initialData.tasks || []);
    setLastUpdatedAt(fetchedAt);
    lastRefreshMsRef.current = Date.now();
  }, [initialData.tasks, fetchedAt]);

  // Refresh latest tasks from Supabase / local store
  const refreshData = useCallback(async (showToast = false) => {
    try {
      setIsRefreshing(true);
      const latest = await getBoardDataAction();
      setTasks(latest.tasks || []);
      setLastUpdatedAt(new Date().toISOString());
      lastRefreshMsRef.current = Date.now();
      if (showToast) {
        toast.success("อัปเดตข้อมูลล่าสุดแล้ว");
      }
    } catch (err) {
      console.error("Failed to refresh summary data:", err);
      if (showToast) {
        toast.error("ไม่สามารถโหลดข้อมูลล่าสุดได้");
      }
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  // Auto-refresh when returning to this browser tab (e.g., after editing board in another tab)
  useEffect(() => {
    const handleVisibilityOrFocus = () => {
      if (document.visibilityState !== "visible") return;
      if (isDetailOpenRef.current) return;
      // Avoid redundant fetches within 2 seconds
      if (Date.now() - lastRefreshMsRef.current < 2000) return;
      refreshData(false);
    };

    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    return () => {
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
    };
  }, [refreshData]);

  // Compute deterministic summary using the exact reference timestamp
  const referenceDate = useMemo(() => new Date(lastUpdatedAt), [lastUpdatedAt]);
  const summary = useMemo(
    () => buildBoardSummary(tasks, referenceDate),
    [tasks, referenceDate]
  );
  const updatedAtLabel = useMemo(
    () => formatThaiDateTimeFullBE(lastUpdatedAt),
    [lastUpdatedAt]
  );
  const plainTextSummary = useMemo(
    () => formatSummaryPlainText(summary, updatedAtLabel),
    [summary, updatedAtLabel]
  );

  // Selected task for TaskDetail modal
  const selectedTask = useMemo(() => {
    if (!selectedTaskId) return null;
    return tasks.find((t) => t.id === selectedTaskId) || null;
  }, [tasks, selectedTaskId]);

  const handleOpenDetail = useCallback((task: Task) => {
    setSelectedTaskId(task.id);
    setIsDetailOpen(true);
  }, []);

  const handleCloseDetail = useCallback(() => {
    setIsDetailOpen(false);
    setSelectedTaskId(null);
    setShowCompletePromptForTaskId(null);
  }, []);

  // Copy summary plain text for LINE
  const handleCopySummary = useCallback(async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(plainTextSummary);
      } else {
        const textarea = document.createElement("textarea");
        textarea.value = plainTextSummary;
        textarea.setAttribute("readonly", "");
        textarea.style.position = "fixed";
        textarea.style.left = "-9999px";
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        document.body.removeChild(textarea);
      }
      setCopied(true);
      toast.success("คัดลอกสรุปงานแล้ว พร้อมวางใน LINE");
      setTimeout(() => setCopied(false), 2500);
    } catch (err) {
      console.error("Failed to copy summary:", err);
      toast.error("ไม่สามารถคัดลอกข้อความได้ กรุณาลองอีกครั้ง");
    }
  }, [plainTextSummary]);

  // TaskDetail mutation handlers (identical semantics to Board.tsx)
  const handleUpdateTask = useCallback(
    async (taskId: string, updates: UpdateTaskInput) => {
      const prevTasks = [...tasks];
      const nowIso = new Date().toISOString();

      setTasks((current) =>
        current.map((t) =>
          t.id === taskId ? { ...t, ...updates, updated_at: nowIso } : t
        )
      );
      setLastUpdatedAt(nowIso);

      try {
        const updated = await updateTaskAction(taskId, updates);
        setTasks((current) =>
          current.map((t) => (t.id === taskId ? { ...t, ...updated } : t))
        );
        setLastUpdatedAt(new Date().toISOString());
      } catch (err) {
        console.error("Failed to update task:", err);
        setTasks(prevTasks);
        toast.error("ไม่สามารถบันทึกข้อมูลงานได้");
      }
    },
    [tasks]
  );

  const handleDeleteTask = useCallback(
    async (taskId: string) => {
      const prevTasks = [...tasks];

      setTasks((current) => current.filter((t) => t.id !== taskId));
      handleCloseDetail();
      setLastUpdatedAt(new Date().toISOString());

      try {
        await deleteTaskAction(taskId);
        toast.success("ลบงานเรียบร้อยแล้ว");
      } catch (err) {
        console.error("Failed to delete task:", err);
        setTasks(prevTasks);
        toast.error("ไม่สามารถลบงานได้");
      }
    },
    [tasks, handleCloseDetail]
  );

  const handleToggleStep = useCallback(
    async (task: Task, step: Step, done: boolean) => {
      const prevTasks = [...tasks];
      const nowIso = new Date().toISOString();

      setTasks((current) =>
        current.map((t) => {
          if (t.id !== task.id) return t;
          const updatedSteps = (t.steps || []).map((s) =>
            s.id === step.id ? { ...s, done, done_at: done ? nowIso : null } : s
          );
          return { ...t, steps: updatedSteps };
        })
      );
      setLastUpdatedAt(nowIso);

      try {
        const { allStepsDone } = await toggleStepAction(step.id, done);
        if (done && allStepsDone && task.status !== "done") {
          setShowCompletePromptForTaskId(task.id);
        }
      } catch (err) {
        console.error("Failed to toggle step:", err);
        setTasks(prevTasks);
        toast.error("ไม่สามารถเปลี่ยนสถานะขั้นตอนได้");
      }
    },
    [tasks]
  );

  const handleAddStep = useCallback(
    async (taskId: string, title: string) => {
      const prevTasks = [...tasks];
      const tempId = `temp-${Date.now()}`;
      const tempStep: Step = {
        id: tempId,
        task_id: taskId,
        title,
        done: false,
        done_at: null,
        position: 9999,
      };

      setTasks((current) =>
        current.map((t) =>
          t.id === taskId ? { ...t, steps: [...(t.steps || []), tempStep] } : t
        )
      );

      try {
        const createdStep = await addStepAction(taskId, title);
        setTasks((current) =>
          current.map((t) => {
            if (t.id !== taskId) return t;
            return {
              ...t,
              steps: (t.steps || []).map((s) =>
                s.id === tempId ? createdStep : s
              ),
            };
          })
        );
        setLastUpdatedAt(new Date().toISOString());
        toast.success(`เพิ่มขั้นตอน "${title}" แล้ว`);
      } catch (err) {
        console.error("Failed to add step:", err);
        setTasks(prevTasks);
        toast.error("ไม่สามารถเพิ่มขั้นตอนได้");
      }
    },
    [tasks]
  );

  const handleAddBulkSteps = useCallback(
    async (taskId: string, titles: string[]) => {
      const prevTasks = [...tasks];

      try {
        const createdSteps = await addBulkStepsAction(taskId, titles);
        setTasks((current) =>
          current.map((t) => {
            if (t.id !== taskId) return t;
            return {
              ...t,
              steps: [...(t.steps || []), ...createdSteps],
            };
          })
        );
        setLastUpdatedAt(new Date().toISOString());
        toast.success(`เพิ่ม ${titles.length} ขั้นตอนสำเร็จแล้ว`);
      } catch (err) {
        console.error("Failed to add bulk steps:", err);
        setTasks(prevTasks);
        toast.error("ไม่สามารถเพิ่มขั้นตอนเป็นชุดได้");
      }
    },
    [tasks]
  );

  const handleUpdateStepTitle = useCallback(
    async (taskId: string, stepId: string, title: string) => {
      const prevTasks = [...tasks];

      setTasks((current) =>
        current.map((t) => {
          if (t.id !== taskId) return t;
          return {
            ...t,
            steps: (t.steps || []).map((s) =>
              s.id === stepId ? { ...s, title } : s
            ),
          };
        })
      );

      try {
        await updateStepTitleAction(stepId, title);
        setLastUpdatedAt(new Date().toISOString());
      } catch (err) {
        console.error("Failed to update step title:", err);
        setTasks(prevTasks);
        toast.error("ไม่สามารถแก้ไขชื่อขั้นตอนได้");
      }
    },
    [tasks]
  );

  const handleDeleteStep = useCallback(
    async (taskId: string, stepId: string) => {
      const prevTasks = [...tasks];

      setTasks((current) =>
        current.map((t) => {
          if (t.id !== taskId) return t;
          return {
            ...t,
            steps: (t.steps || []).filter((s) => s.id !== stepId),
          };
        })
      );

      try {
        await deleteStepAction(stepId);
        setLastUpdatedAt(new Date().toISOString());
        toast.success("ลบขั้นตอนแล้ว");
      } catch (err) {
        console.error("Failed to delete step:", err);
        setTasks(prevTasks);
        toast.error("ไม่สามารถลบขั้นตอนได้");
      }
    },
    [tasks]
  );

  const handleReorderSteps = useCallback(
    async (taskId: string, newSteps: Step[]) => {
      const prevTasks = [...tasks];

      setTasks((current) =>
        current.map((t) => (t.id === taskId ? { ...t, steps: newSteps } : t))
      );

      try {
        await reorderStepsAction(
          taskId,
          newSteps.map((s, idx) => ({ id: s.id, position: idx }))
        );
        setLastUpdatedAt(new Date().toISOString());
      } catch (err) {
        console.error("Failed to reorder steps:", err);
        setTasks(prevTasks);
        toast.error("ไม่สามารถบันทึกลำดับขั้นตอนได้");
      }
    },
    [tasks]
  );

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans">
      <AppHeader
        storageMode={storageMode}
        rightAction={
          <button
            type="button"
            onClick={handleCopySummary}
            className="hidden md:inline-flex min-h-[44px] items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold shadow-sm transition active:scale-95 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 stroke-[2.5]" />
                <span>คัดลอกแล้ว</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                <span>คัดลอกสรุป</span>
              </>
            )}
          </button>
        }
      />

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-5 sm:py-7 pb-16 space-y-6">
        {/* Page Title, Last Updated & Mobile Copy Action */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              สรุปงาน
            </h2>
            <div className="flex items-center gap-2 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              <span>อัปเดตล่าสุด: {updatedAtLabel}</span>
              <button
                type="button"
                onClick={() => refreshData(true)}
                disabled={isRefreshing}
                aria-label="รีเฟรชข้อมูลล่าสุด"
                title="โหลดข้อมูลล่าสุดจากฐานข้อมูล"
                className="inline-flex items-center justify-center w-7 h-7 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:text-blue-400 dark:hover:bg-slate-800 transition disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`}
                />
              </button>
            </div>
          </div>

          {/* Mobile & Tablet Copy Button (always prominent and thumb-friendly) */}
          <button
            type="button"
            onClick={handleCopySummary}
            className="md:hidden w-full sm:w-auto inline-flex min-h-[44px] items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold shadow-sm transition active:scale-[0.98] focus:outline-none focus:ring-2 focus:ring-blue-500/40"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 stroke-[2.5]" />
                <span>คัดลอกแล้ว</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                <span>คัดลอกสรุป</span>
              </>
            )}
          </button>
        </div>

        {/* Top Headline Summary Card */}
        <section
          aria-label="ภาพรวมงานบนบอร์ด"
          className="rounded-2xl border border-blue-200/80 dark:border-blue-900/60 bg-gradient-to-br from-blue-50/90 via-white to-white dark:from-blue-950/35 dark:via-slate-900 dark:to-slate-900 p-4 sm:p-5 shadow-sm"
        >
          <p className="text-[15px] sm:text-base leading-relaxed text-slate-800 dark:text-slate-100">
            ตอนนี้บนบอร์ดมี{" "}
            <span className="font-bold text-slate-950 dark:text-white">
              {summary.totalCount}
            </span>{" "}
            งาน ที่ต้องลงมือทำมี{" "}
            <span className="font-bold text-blue-600 dark:text-blue-400">
              {summary.actionableCount}
            </span>{" "}
            งาน อีก{" "}
            <span className="font-bold text-amber-600 dark:text-amber-400">
              {summary.waitingCount}
            </span>{" "}
            งานรอผล และเสร็จเดือนนี้แล้ว{" "}
            <span className="font-bold text-emerald-600 dark:text-emerald-400">
              {summary.doneThisMonthCount}
            </span>{" "}
            งาน
          </p>
        </section>

        {/* Empty Board State */}
        {tasks.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 bg-white/70 dark:bg-slate-900/50 p-8 text-center space-y-3">
            <Sparkles className="w-8 h-8 text-blue-500 mx-auto" />
            <p className="text-base font-semibold text-slate-800 dark:text-slate-100">
              ยังไม่มีงานบนบอร์ดในตอนนี้
            </p>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              กลับไปที่หน้าบอร์ดเพื่อเพิ่มงานหรือนำเข้าข้อมูลเริ่มต้นได้เลยครับ
            </p>
            <div className="pt-1">
              <Link
                href="/"
                className="inline-flex min-h-[44px] items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-sm transition"
              >
                <span>ไปที่หน้าบอร์ด</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        ) : (
          <>
            {/* Section 1: ต้องทำ (เรียงตามความด่วน) */}
            <section aria-labelledby="section-actionable" className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-blue-100 text-blue-600 dark:bg-blue-950/80 dark:text-blue-400 flex items-center justify-center shrink-0">
                    <ListChecks className="w-4 h-4" />
                  </div>
                  <h3
                    id="section-actionable"
                    className="text-base sm:text-lg font-bold text-slate-900 dark:text-white"
                  >
                    ต้องทำ (เรียงตามความด่วน)
                  </h3>
                </div>
                <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-blue-100/80 text-blue-700 dark:bg-blue-950/80 dark:text-blue-300 shrink-0">
                  {summary.actionableItems.length} งาน
                </span>
              </div>

              {summary.actionableItems.length === 0 ? (
                <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 text-sm text-slate-500 dark:text-slate-400">
                  ไม่มีงานที่ต้องลงมือทำในตอนนี้
                </div>
              ) : (
                <ol className="space-y-3">
                  {summary.actionableItems.map((item) => {
                    const catConf =
                      CATEGORY_CONFIG[item.task.category] || CATEGORY_CONFIG.other;

                    return (
                      <li
                        key={item.task.id}
                        style={{ borderLeftColor: catConf.cardBorderLeftColor }}
                        className="rounded-2xl border border-slate-200/90 dark:border-slate-800 border-l-[4px] bg-white dark:bg-slate-900 shadow-sm transition hover:shadow-md hover:border-slate-300 dark:hover:border-slate-700"
                      >
                        <button
                          type="button"
                          onClick={() => handleOpenDetail(item.task)}
                          className="w-full text-left p-4 sm:p-5 flex items-start gap-3 rounded-2xl focus:outline-none focus:ring-2 focus:ring-blue-500/40 group"
                        >
                          {/* Rank Number */}
                          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-sm font-bold text-slate-700 dark:text-slate-200">
                            {item.index}
                          </span>

                          {/* Task Content */}
                          <div className="min-w-0 flex-1 space-y-1.5">
                            {/* Title + Parenthetical Tags */}
                            <div className="text-[15px] sm:text-base leading-snug text-slate-900 dark:text-white">
                              <span className="font-bold group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                                {item.task.title}
                              </span>
                              {item.tags.length > 0 && (
                                <span className="ml-1.5 inline-flex items-center flex-wrap gap-1 align-baseline">
                                  <span
                                    className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold border ${
                                      item.tags.includes("ด่วน")
                                        ? "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/70 dark:text-rose-300 dark:border-rose-800"
                                        : "bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/70 dark:text-teal-300 dark:border-teal-800"
                                    }`}
                                  >
                                    ({item.tags.join(", ")})
                                  </span>
                                </span>
                              )}
                            </div>

                            {/* Next Step & Progress Sentence */}
                            <p className="text-sm sm:text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">
                              {!item.hasSteps ? (
                                item.isNotStarted ? (
                                  <>
                                    <span className="font-medium text-slate-700 dark:text-slate-200">
                                      ยังไม่เริ่ม
                                    </span>
                                    <span className="mx-1.5 text-slate-400">·</span>
                                    <span className="text-amber-700 dark:text-amber-400">
                                      ยังไม่ได้แตกขั้นตอนย่อย
                                    </span>
                                  </>
                                ) : (
                                  <span className="text-amber-700 dark:text-amber-400">
                                    ยังไม่ได้แตกขั้นตอนย่อย
                                  </span>
                                )
                              ) : (
                                <>
                                  {item.isNotStarted && (
                                    <>
                                      <span className="font-medium text-slate-700 dark:text-slate-200">
                                        ยังไม่เริ่ม
                                      </span>
                                      <span className="mx-1.5 text-slate-400">·</span>
                                    </>
                                  )}
                                  {item.nextStep ? (
                                    <>
                                      <span>ขั้นต่อไปคือ </span>
                                      <span className="font-semibold text-slate-900 dark:text-white">
                                        {item.nextStep.title}
                                      </span>
                                      <span className="mx-1.5 text-slate-400">·</span>
                                      <span className="font-semibold text-blue-600 dark:text-blue-400">
                                        ทำแล้ว {item.percent}%
                                      </span>
                                      {item.remainingSteps > 10 && (
                                        <>
                                          <span className="mx-1.5 text-slate-400">·</span>
                                          <span className="font-medium text-amber-700 dark:text-amber-400">
                                            ยังเหลืออีก {item.remainingSteps} ขั้น
                                          </span>
                                        </>
                                      )}
                                    </>
                                  ) : (
                                    <span className="font-medium text-emerald-700 dark:text-emerald-400">
                                      ทำครบทุกขั้นตอนแล้ว (ทำแล้ว {item.percent}%)
                                    </span>
                                  )}
                                </>
                              )}
                            </p>

                            {/* Due Date & Overdue Badge */}
                            {item.dueInfo && (
                              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                <span
                                  className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-0.5 rounded-lg border ${
                                    item.dueInfo.isOverdue
                                      ? "bg-rose-50/70 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900"
                                      : item.dueInfo.isDueSoon
                                      ? "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800"
                                      : "bg-slate-100/80 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700"
                                  }`}
                                >
                                  <Calendar className="w-3.5 h-3.5 shrink-0" />
                                  <span>ครบกำหนด {item.dueInfo.formattedDate}</span>
                                </span>

                                {item.dueInfo.isOverdue && (
                                  <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-lg bg-rose-600 text-white dark:bg-rose-600/90 shadow-sm">
                                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                    <span>เลยกำหนด {item.dueInfo.overdueDays} วัน</span>
                                  </span>
                                )}
                              </div>
                            )}
                          </div>

                          <ChevronRight className="w-4 h-4 mt-1.5 shrink-0 text-slate-300 group-hover:text-blue-500 dark:text-slate-600 dark:group-hover:text-blue-400 transition-colors" />
                        </button>
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>

            {/* Section 2: รอผล (ยังไม่ต้องทำอะไร) */}
            <section aria-labelledby="section-waiting" className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-600 dark:bg-amber-950/80 dark:text-amber-400 flex items-center justify-center shrink-0">
                    <Clock className="w-4 h-4" />
                  </div>
                  <h3
                    id="section-waiting"
                    className="text-base sm:text-lg font-bold text-slate-900 dark:text-white"
                  >
                    รอผล (ยังไม่ต้องทำอะไร)
                  </h3>
                </div>
                <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-100/80 text-amber-700 dark:bg-amber-950/80 dark:text-amber-300 shrink-0">
                  {summary.waitingItems.length} งาน
                </span>
              </div>

              {summary.waitingItems.length === 0 ? (
                <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 text-sm text-slate-500 dark:text-slate-400">
                  ไม่มีงานที่กำลังรอผลในตอนนี้
                </div>
              ) : (
                <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
                  <ul>
                    {summary.waitingItems.map((item) => (
                      <li
                        key={item.task.id}
                        className="border-b last:border-b-0 border-slate-100 dark:border-slate-800/80"
                      >
                        <button
                          type="button"
                          onClick={() => handleOpenDetail(item.task)}
                          className="w-full text-left px-4 py-3.5 sm:px-5 sm:py-4 flex items-start gap-3 hover:bg-slate-50/90 dark:hover:bg-slate-800/50 transition-colors focus:outline-none focus:ring-2 focus:ring-inset focus:ring-blue-500/40 group"
                        >
                          {/* Bullet Dot */}
                          <span
                            aria-hidden="true"
                            className="mt-2.5 h-2 w-2 rounded-full bg-amber-500 shrink-0"
                          />

                          <div className="min-w-0 flex-1 space-y-1.5">
                            {/* Bold Title + (ด่วน) */}
                            <div className="text-[15px] sm:text-base leading-snug text-slate-900 dark:text-white">
                              <span className="font-bold group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                                {item.task.title}
                              </span>
                              {item.isUrgent && (
                                <span className="ml-1.5 inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold border bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/70 dark:text-rose-300 dark:border-rose-800 align-baseline">
                                  (ด่วน)
                                </span>
                              )}
                            </div>

                            {/* Waiting Status (⏳) */}
                            <p className="text-sm sm:text-[15px] leading-relaxed text-amber-800 dark:text-amber-300/95">
                              ⏳ {item.waitingText}
                            </p>

                            {/* Due Date if present */}
                            {item.dueInfo && (
                              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-0.5 rounded-lg border bg-slate-100/80 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700">
                                  <Calendar className="w-3.5 h-3.5 shrink-0" />
                                  <span>ครบกำหนด {item.dueInfo.formattedDate}</span>
                                </span>
                                {item.dueInfo.isOverdue && (
                                  <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-lg bg-rose-600 text-white shadow-sm">
                                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                    <span>เลยกำหนด {item.dueInfo.overdueDays} วัน</span>
                                  </span>
                                )}
                              </div>
                            )}

                            {/* 100% Complete Callout */}
                            {item.isFullyCompleted && (
                              <div className="inline-flex items-start gap-1.5 mt-1 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800/70 text-xs sm:text-sm font-medium text-emerald-800 dark:text-emerald-300">
                                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                                <span>
                                  ทำครบ 100% แล้ว พอได้ผลก็ย้ายไป &apos;เสร็จแล้ว&apos; ได้เลย
                                </span>
                              </div>
                            )}
                          </div>

                          <ChevronRight className="w-4 h-4 mt-1.5 shrink-0 text-slate-300 group-hover:text-blue-500 dark:text-slate-600 dark:group-hover:text-blue-400 transition-colors" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>

            {/* Section 3: ข้อสังเกต (shown only when at least 1 rule is true) */}
            {summary.observations.length > 0 && (
              <section aria-labelledby="section-observations" className="space-y-3">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-indigo-100 text-indigo-600 dark:bg-indigo-950/80 dark:text-indigo-400 flex items-center justify-center shrink-0">
                    <Lightbulb className="w-4 h-4" />
                  </div>
                  <h3
                    id="section-observations"
                    className="text-base sm:text-lg font-bold text-slate-900 dark:text-white"
                  >
                    ข้อสังเกต
                  </h3>
                </div>

                <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-sm">
                  <ul className="space-y-3">
                    {summary.observations.map((obs, idx) => (
                      <li
                        key={`${obs.kind}-${idx}`}
                        className="flex items-start gap-3 text-[15px] leading-relaxed text-slate-700 dark:text-slate-200"
                      >
                        <span
                          aria-hidden="true"
                          className={`mt-2.5 h-2 w-2 rounded-full shrink-0 ${getObservationDotClass(
                            obs.kind
                          )}`}
                        />
                        <span>{obs.text}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>
            )}
          </>
        )}
      </main>

      {/* Shared TaskDetail Modal / Mobile Sheet (identical to Board) */}
      <TaskDetail
        task={selectedTask}
        open={isDetailOpen}
        onClose={handleCloseDetail}
        onUpdateTask={handleUpdateTask}
        onDeleteTask={handleDeleteTask}
        onToggleStep={handleToggleStep}
        onAddStep={handleAddStep}
        onAddBulkSteps={handleAddBulkSteps}
        onUpdateStepTitle={handleUpdateStepTitle}
        onDeleteStep={handleDeleteStep}
        onReorderSteps={handleReorderSteps}
        showCompletePrompt={showCompletePromptForTaskId === selectedTask?.id}
        onDismissCompletePrompt={() => setShowCompletePromptForTaskId(null)}
      />
    </div>
  );
}

export default SummaryView;
