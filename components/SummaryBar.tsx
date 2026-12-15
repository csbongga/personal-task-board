"use client";

import { useMemo } from "react";
import { Task, TaskStatus } from "@/lib/types";
import {
  getBangkokDateParts,
  getDueDateInfo,
  formatThaiDate,
} from "@/lib/utils";
import {
  PlayCircle,
  Sparkles,
  Clock,
  CheckCircle2,
  AlertTriangle,
  CalendarClock,
} from "lucide-react";

export interface SummaryBarProps {
  tasks: Task[];
  onSelectStatus?: (status: TaskStatus) => void;
  activeStatus?: TaskStatus;
}

export function SummaryBar({
  tasks,
  onSelectStatus,
  activeStatus,
}: SummaryBarProps) {
  const stats = useMemo(() => {
    const now = new Date();
    const nowBkk = getBangkokDateParts(now);

    const doingCount = tasks.filter((t) => t.status === "doing").length;
    const polishCount = tasks.filter((t) => t.status === "polish").length;
    const waitingCount = tasks.filter((t) => t.status === "waiting").length;

    const doneThisMonthCount = tasks.filter((t) => {
      if (t.status !== "done") return false;
      const d = getBangkokDateParts(t.updated_at || t.created_at);
      return (
        d !== null &&
        nowBkk !== null &&
        d.month === nowBkk.month &&
        d.year === nowBkk.year
      );
    }).length;

    const overdueTasks = tasks.filter((t) => {
      if (t.status === "done") return false;
      const info = getDueDateInfo(t.due_date, now);
      return Boolean(info?.isOverdue);
    });

    const soonTasks = tasks.filter((t) => {
      if (t.status === "done") return false;
      const info = getDueDateInfo(t.due_date, now);
      return Boolean(info && !info.isOverdue && info.isDueUrgent);
    });

    return {
      doingCount,
      polishCount,
      waitingCount,
      doneThisMonthCount,
      overdueTasks,
      soonTasks,
    };
  }, [tasks]);

  const metricCards: {
    status: TaskStatus;
    label: string;
    count: number;
    icon: typeof PlayCircle;
    borderClass: string;
    activeRingClass: string;
    iconBgClass: string;
    countClass: string;
  }[] = [
    {
      status: "doing",
      label: "กำลังทำ",
      count: stats.doingCount,
      icon: PlayCircle,
      borderClass:
        "border-blue-200/80 hover:border-blue-300 dark:border-blue-900/50 dark:hover:border-blue-700",
      activeRingClass: "ring-2 ring-blue-500/40 md:ring-0",
      iconBgClass:
        "bg-blue-100 text-blue-600 dark:bg-blue-950/80 dark:text-blue-400",
      countClass: "text-blue-600 dark:text-blue-400",
    },
    {
      status: "polish",
      label: "ปรับปรุง",
      count: stats.polishCount,
      icon: Sparkles,
      borderClass:
        "border-teal-200/80 hover:border-teal-300 dark:border-teal-900/50 dark:hover:border-teal-700",
      activeRingClass: "ring-2 ring-teal-500/40 md:ring-0",
      iconBgClass:
        "bg-teal-100 text-teal-600 dark:bg-teal-950/80 dark:text-teal-400",
      countClass: "text-teal-600 dark:text-teal-400",
    },
    {
      status: "waiting",
      label: "รอผล",
      count: stats.waitingCount,
      icon: Clock,
      borderClass:
        "border-amber-200/80 hover:border-amber-300 dark:border-amber-900/50 dark:hover:border-amber-700",
      activeRingClass: "ring-2 ring-amber-500/40 md:ring-0",
      iconBgClass:
        "bg-amber-100 text-amber-600 dark:bg-amber-950/80 dark:text-amber-400",
      countClass: "text-amber-600 dark:text-amber-400",
    },
    {
      status: "done",
      label: "เสร็จเดือนนี้",
      count: stats.doneThisMonthCount,
      icon: CheckCircle2,
      borderClass:
        "border-green-200/80 hover:border-green-300 dark:border-green-900/50 dark:hover:border-green-700",
      activeRingClass: "ring-2 ring-green-500/40 md:ring-0",
      iconBgClass:
        "bg-green-100 text-green-600 dark:bg-green-950/80 dark:text-green-400",
      countClass: "text-green-600 dark:text-green-400",
    },
  ];

  return (
    <div className="space-y-2 sm:space-y-3">
      {/* 4 Clickable Metric Cards (ultra-compact on mobile so first task card fits above the fold) */}
      <div className="grid grid-cols-2 gap-1.5 sm:gap-3.5 lg:grid-cols-4">
        {metricCards.map((card) => {
          const Icon = card.icon;
          const isMobileActive = activeStatus === card.status;
          return (
            <button
              key={card.status}
              type="button"
              data-stat-status={card.status}
              onClick={() => onSelectStatus?.(card.status)}
              aria-label={`ไปยังคอลัมน์ ${card.label} (${card.count} งาน)`}
              title={`คลิกเพื่อไปยังคอลัมน์ "${card.label}"`}
              className={`w-full text-left flex items-center gap-2 sm:gap-3 rounded-xl sm:rounded-2xl border bg-white px-2.5 py-2 sm:p-3.5 shadow-sm transition-all hover:shadow-md active:scale-[0.98] cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500/40 dark:bg-slate-900 ${
                card.borderClass
              } ${isMobileActive ? card.activeRingClass : ""}`}
            >
              <div
                className={`flex h-7 w-7 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-lg sm:rounded-xl ${card.iconBgClass}`}
              >
                <Icon className="h-4 w-4 sm:h-6 sm:w-6" />
              </div>

              {/* Mobile: compact single-row label + count | Desktop: stacked label + large count */}
              <div className="min-w-0 flex-1 flex items-center justify-between gap-1 sm:block">
                <p className="text-xs font-medium text-slate-600 dark:text-slate-400 truncate">
                  {card.label}
                </p>
                <div className="flex items-baseline gap-1 shrink-0">
                  <span
                    className={`text-base font-bold tracking-tight sm:text-2xl ${card.countClass}`}
                  >
                    {card.count}
                  </span>
                  <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400">
                    งาน
                  </span>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Overdue Alerts */}
      {stats.overdueTasks.length > 0 && (
        <div className="flex items-start gap-2.5 sm:gap-3 rounded-xl border border-rose-300 bg-rose-50/90 p-2.5 sm:p-3.5 text-rose-900 shadow-sm dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-200">
          <AlertTriangle className="h-4 w-4 sm:h-5 sm:w-5 shrink-0 text-rose-600 dark:text-rose-400 mt-0.5" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs sm:text-sm">
              <span className="font-semibold text-rose-700 dark:text-rose-300">
                เลยกำหนดส่ง {stats.overdueTasks.length} งาน:
              </span>
              <span>
                {stats.overdueTasks.map((t, idx) => (
                  <span key={t.id}>
                    {idx > 0 && " • "}
                    <span className="font-medium">{t.title}</span>
                    {t.due_date && (
                      <span className="text-xs opacity-80">
                        {" "}
                        (ครบ {formatThaiDate(t.due_date)})
                      </span>
                    )}
                  </span>
                ))}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Due Soon Alerts (<= 3 days) */}
      {stats.soonTasks.length > 0 && (
        <div className="flex items-start gap-2.5 sm:gap-3 rounded-xl border border-orange-300 bg-orange-50/90 p-2.5 sm:p-3.5 text-orange-900 shadow-sm dark:border-orange-900/70 dark:bg-orange-950/40 dark:text-orange-200">
          <CalendarClock className="h-4 w-4 sm:h-5 sm:w-5 shrink-0 text-orange-600 dark:text-orange-400 mt-0.5" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs sm:text-sm">
              <span className="font-semibold text-orange-700 dark:text-orange-300">
                ใกล้ครบกำหนดภายใน 3 วัน ({stats.soonTasks.length} งาน):
              </span>
              <span>
                {stats.soonTasks.map((t, idx) => (
                  <span key={t.id}>
                    {idx > 0 && " • "}
                    <span className="font-medium">{t.title}</span>
                    {t.due_date && (
                      <span className="text-xs opacity-80">
                        {" "}
                        (ครบ {formatThaiDate(t.due_date)})
                      </span>
                    )}
                  </span>
                ))}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default SummaryBar;
