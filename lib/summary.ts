import { Step, Task, TaskCategory, TaskStatus } from "@/lib/types";
import {
  THAI_MONTHS_SHORT,
  BangkokDateParts,
  DueDateInfo,
  getBangkokDateParts,
  getDueDateInfo,
  getWaitingDays,
} from "@/lib/utils";

export type { BangkokDateParts, DueDateInfo };
export { getBangkokDateParts, getDueDateInfo };

/**
 * แปลง Date หรือ ISO string เป็นรูปแบบ ISO-8601 เวลาไทย (+07:00)
 * ตัวอย่าง: "2026-12-17T08:52:00+07:00"
 */
export function toThaiIsoString(dateInput: Date | string): string {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (isNaN(date.getTime())) return "";
  const shifted = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  const yyyy = shifted.getUTCFullYear();
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(shifted.getUTCDate()).padStart(2, "0");
  const hh = String(shifted.getUTCHours()).padStart(2, "0");
  const min = String(shifted.getUTCMinutes()).padStart(2, "0");
  const ss = String(shifted.getUTCSeconds()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}T${hh}:${min}:${ss}+07:00`;
}

/**
 * แสดงวันเวลาแบบ พ.ศ. ในเขตเวลาประเทศไทย (Asia/Bangkok)
 * ตัวอย่าง: "15 ธ.ค. 2569 เวลา 09:45 น."
 */
export function formatThaiDateTimeFullBE(dateInput: Date | string): string {
  const parts = getBangkokDateParts(dateInput);
  if (!parts) return "";
  const yearBE = parts.year + 543;
  const monthLabel = THAI_MONTHS_SHORT[parts.month - 1] || "";
  const hh = String(parts.hours).padStart(2, "0");
  const mm = String(parts.minutes).padStart(2, "0");
  return `${parts.day} ${monthLabel} ${yearBE} เวลา ${hh}:${mm} น.`;
}

export function isSameBangkokMonth(
  dateStr: string | null | undefined,
  now: Date = new Date()
): boolean {
  if (!dateStr) return false;
  const target = getBangkokDateParts(dateStr);
  const current = getBangkokDateParts(now);
  if (!target || !current) return false;
  return target.year === current.year && target.month === current.month;
}

/**
 * ย่อชื่องานให้กระชับสำหรับแสดงในข้อสังเกต
 * ตัดวงเล็บต่อท้าย (เช่น รหัสวิชา / หมายเหตุสถานะ) และจำกัดความยาวให้อ่านง่าย
 */
export function shortenTaskTitle(title: string, maxLen = 40): string {
  const cleaned = title
    .replace(/\s*\([^)]*\)\s*$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const base = cleaned || title.trim();
  if (base.length <= maxLen) return base;
  return `${base.slice(0, maxLen - 1).trimEnd()}…`;
}

export function formatThaiList(items: string[]): string {
  if (items.length === 0) return "";
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} และ ${items[1]}`;
  return `${items.slice(0, -1).join(", ")} และ ${items[items.length - 1]}`;
}

export interface ActionableSummaryItem {
  task: Task;
  index: number; // 1-based rank
  tags: string[]; // e.g. ["ด่วน"], ["ปรับปรุง"], ["ด่วน", "ปรับปรุง"]
  nextStep: Step | null;
  totalSteps: number;
  doneSteps: number;
  remainingSteps: number;
  percent: number;
  hasSteps: boolean;
  isNotStarted: boolean;
  dueInfo: DueDateInfo | null;
  statusDetailText: string; // human-readable detail phrase without title/tags/due
}

export interface WaitingSummaryItem {
  task: Task;
  isUrgent: boolean;
  waitingText: string;
  totalSteps: number;
  doneSteps: number;
  percent: number;
  isFullyCompleted: boolean;
  dueInfo: DueDateInfo | null;
}

export type ObservationKind =
  | "urgent"
  | "due_missing"
  | "overdue"
  | "no_steps"
  | "waiting_complete";

export interface SummaryObservation {
  kind: ObservationKind;
  text: string;
}

export interface BoardSummaryData {
  totalCount: number; // X
  actionableCount: number; // Y (doing + polish + todo)
  waitingCount: number; // Z (waiting)
  doneThisMonthCount: number; // W (done in current month)
  headline: string;
  actionableItems: ActionableSummaryItem[];
  waitingItems: WaitingSummaryItem[];
  observations: SummaryObservation[];
}

const ACTIONABLE_STATUS_SET = new Set<TaskStatus>(["polish", "doing", "todo"]);

const ACTIONABLE_STATUS_ORDER: Record<TaskStatus, number> = {
  polish: 0,
  doing: 1,
  todo: 2,
  waiting: 3,
  done: 4,
};

function getStepStats(task: Task) {
  const sortedSteps = [...(task.steps || [])].sort(
    (a, b) => a.position - b.position
  );
  const totalSteps = sortedSteps.length;
  const doneSteps = sortedSteps.filter((s) => s.done).length;
  const remainingSteps = totalSteps - doneSteps;
  const nextStep = sortedSteps.find((s) => !s.done) || null;
  const percent = totalSteps > 0 ? Math.round((doneSteps / totalSteps) * 100) : 0;

  return {
    sortedSteps,
    totalSteps,
    doneSteps,
    remainingSteps,
    nextStep,
    percent,
    hasSteps: totalSteps > 0,
  };
}

function buildActionableDetailText(params: {
  isNotStarted: boolean;
  hasSteps: boolean;
  nextStep: Step | null;
  percent: number;
  remainingSteps: number;
}): string {
  const { isNotStarted, hasSteps, nextStep, percent, remainingSteps } = params;

  if (!hasSteps) {
    return isNotStarted
      ? "ยังไม่เริ่ม · ยังไม่ได้แตกขั้นตอนย่อย"
      : "ยังไม่ได้แตกขั้นตอนย่อย";
  }

  const parts: string[] = [];
  if (isNotStarted) {
    parts.push("ยังไม่เริ่ม");
  }

  if (nextStep) {
    parts.push(`ขั้นต่อไปคือ ${nextStep.title}`);
    parts.push(`ทำแล้ว ${percent}%`);
    if (remainingSteps > 10) {
      parts.push(`ยังเหลืออีก ${remainingSteps} ขั้น`);
    }
  } else {
    parts.push(`ทำครบทุกขั้นตอนแล้ว (ทำแล้ว ${percent}%)`);
  }

  return parts.join(" · ");
}

export function buildBoardSummary(
  tasks: Task[],
  now: Date = new Date()
): BoardSummaryData {
  const totalCount = tasks.length;

  const rawActionable = tasks.filter((t) => ACTIONABLE_STATUS_SET.has(t.status));
  const rawWaiting = tasks.filter((t) => t.status === "waiting");
  const doneThisMonthCount = tasks.filter(
    (t) => t.status === "done" && isSameBangkokMonth(t.updated_at || t.created_at, now)
  ).length;

  const actionableCount = rawActionable.length;
  const waitingCount = rawWaiting.length;

  const headline = `ตอนนี้บนบอร์ดมี ${totalCount} งาน ที่ต้องลงมือทำมี ${actionableCount} งาน อีก ${waitingCount} งานรอผล และเสร็จเดือนนี้แล้ว ${doneThisMonthCount} งาน`;

  // Prepare and sort actionable items:
  // (1) ความสำคัญสูงก่อน (priority 1 -> 2 -> 3)
  // (2) วันครบกำหนดใกล้หรือเลยกำหนดก่อน (มีวันครบกำหนดก่อน และวันที่เร็วกว่ามาก่อน)
  // (3) สถานะ ปรับปรุง -> กำลังทำ -> ยังไม่เริ่ม
  // (4) % ความคืบหน้ามากก่อน
  // (5) position เดิมบนบอร์ด + ชื่องาน (เพื่อให้ลำดับคงที่)
  const preparedActionable = rawActionable.map((task) => {
    const stepStats = getStepStats(task);
    const dueInfo = getDueDateInfo(task.due_date, now);
    const tags: string[] = [];
    if (task.priority === 1) tags.push("ด่วน");
    if (task.status === "polish") tags.push("ปรับปรุง");
    const isNotStarted = task.status === "todo";

    return {
      task,
      tags,
      ...stepStats,
      isNotStarted,
      dueInfo,
      statusDetailText: buildActionableDetailText({
        isNotStarted,
        hasSteps: stepStats.hasSteps,
        nextStep: stepStats.nextStep,
        percent: stepStats.percent,
        remainingSteps: stepStats.remainingSteps,
      }),
    };
  });

  preparedActionable.sort((a, b) => {
    // (1) Priority: 1 (สูง) < 2 (ปกติ) < 3 (ต่ำ)
    if (a.task.priority !== b.task.priority) {
      return a.task.priority - b.task.priority;
    }

    // (2) Due date: tasks with due_date come first; earlier/overdue dates first
    if (a.dueInfo && !b.dueInfo) return -1;
    if (!a.dueInfo && b.dueInfo) return 1;
    if (a.dueInfo && b.dueInfo && a.dueInfo.sortTimestamp !== b.dueInfo.sortTimestamp) {
      return a.dueInfo.sortTimestamp - b.dueInfo.sortTimestamp;
    }

    // (3) Status: polish -> doing -> todo
    const statusDiff =
      ACTIONABLE_STATUS_ORDER[a.task.status] -
      ACTIONABLE_STATUS_ORDER[b.task.status];
    if (statusDiff !== 0) return statusDiff;

    // (4) Progress % descending
    if (a.percent !== b.percent) {
      return b.percent - a.percent;
    }

    // (5) Stable fallback: board position then Thai alphabetical title
    if (a.task.position !== b.task.position) {
      return a.task.position - b.task.position;
    }
    return a.task.title.localeCompare(b.task.title, "th");
  });

  const actionableItems: ActionableSummaryItem[] = preparedActionable.map(
    (item, idx) => ({
      task: item.task,
      index: idx + 1,
      tags: item.tags,
      nextStep: item.nextStep,
      totalSteps: item.totalSteps,
      doneSteps: item.doneSteps,
      remainingSteps: item.remainingSteps,
      percent: item.percent,
      hasSteps: item.hasSteps,
      isNotStarted: item.isNotStarted,
      dueInfo: item.dueInfo,
      statusDetailText: item.statusDetailText,
    })
  );

  // Prepare and sort waiting items (urgent first, then due date, then board position)
  const waitingItems: WaitingSummaryItem[] = rawWaiting
    .map((task) => {
      const stepStats = getStepStats(task);
      const dueInfo = getDueDateInfo(task.due_date, now);
      return {
        task,
        isUrgent: task.priority === 1,
        waitingText: task.waiting_for?.trim() || "รอผลพิจารณา",
        totalSteps: stepStats.totalSteps,
        doneSteps: stepStats.doneSteps,
        percent: stepStats.percent,
        isFullyCompleted:
          stepStats.totalSteps > 0 && stepStats.doneSteps === stepStats.totalSteps,
        dueInfo,
      };
    })
    .sort((a, b) => {
      if (a.task.priority !== b.task.priority) {
        return a.task.priority - b.task.priority;
      }
      if (a.dueInfo && !b.dueInfo) return -1;
      if (!a.dueInfo && b.dueInfo) return 1;
      if (a.dueInfo && b.dueInfo && a.dueInfo.sortTimestamp !== b.dueInfo.sortTimestamp) {
        return a.dueInfo.sortTimestamp - b.dueInfo.sortTimestamp;
      }
      if (a.task.position !== b.task.position) {
        return a.task.position - b.task.position;
      }
      return a.task.title.localeCompare(b.task.title, "th");
    });

  // Build Observations (show only true rules)
  const observations: SummaryObservation[] = [];

  if (tasks.length > 0) {
    const activeTasks = tasks.filter((t) => t.status !== "done");

    // 1. Urgent actionable tasks
    const urgentActionable = actionableItems.filter((item) => item.task.priority === 1);
    if (urgentActionable.length > 0) {
      const shortNames = formatThaiList(
        urgentActionable.map((item) => shortenTaskTitle(item.task.title))
      );
      observations.push({
        kind: "urgent",
        text: `งานด่วนที่ต้องลงมือ: มี ${urgentActionable.length} งาน คือ ${shortNames}`,
      });
    }

    // 2. Due date completeness
    if (activeTasks.length > 0) {
      const allTasksHaveNoDue = tasks.every((t) => !t.due_date);
      const activeWithoutDue = activeTasks.filter((t) => !t.due_date);
      if (allTasksHaveNoDue) {
        observations.push({
          kind: "due_missing",
          text: "วันครบกำหนด: ยังไม่มีงานไหนใส่ไว้เลย",
        });
      } else if (activeWithoutDue.length > 0) {
        observations.push({
          kind: "due_missing",
          text: `มี ${activeWithoutDue.length} งานที่ยังไม่ใส่วันครบกำหนด`,
        });
      }
    }

    // 3. Overdue tasks (active tasks with due_date < today)
    const overdueTasks = activeTasks
      .map((t) => ({ task: t, dueInfo: getDueDateInfo(t.due_date, now) }))
      .filter((x) => x.dueInfo?.isOverdue)
      .sort(
        (a, b) =>
          (b.dueInfo?.overdueDays || 0) - (a.dueInfo?.overdueDays || 0)
      );
    if (overdueTasks.length > 0) {
      observations.push({
        kind: "overdue",
        text: `เลยกำหนดแล้ว ${overdueTasks.length} งาน: ${formatThaiList(
          overdueTasks.map((x) => x.task.title)
        )}`,
      });
    }

    // 4. Active tasks without sub-steps (ordered by urgency: actionable order then waiting order)
    const orderedActiveTasks = [
      ...actionableItems.map((i) => i.task),
      ...waitingItems.map((i) => i.task),
    ];
    const noStepsTasks = orderedActiveTasks.filter(
      (t) => !t.steps || t.steps.length === 0
    );
    if (noStepsTasks.length > 0) {
      observations.push({
        kind: "no_steps",
        text: `มี ${noStepsTasks.length} งานที่ยังไม่ได้แตกขั้นตอนย่อย: ${formatThaiList(
          noStepsTasks.map((t) => t.title)
        )}`,
      });
    }

    // 5. Waiting tasks at 100% ready to close
    const completedWaitingCount = waitingItems.filter(
      (item) => item.isFullyCompleted
    ).length;
    if (completedWaitingCount > 0) {
      observations.push({
        kind: "waiting_complete",
        text: `มี ${completedWaitingCount} งานรอผลที่ทำครบ 100% แล้ว รอปิดงาน`,
      });
    }
  }

  return {
    totalCount,
    actionableCount,
    waitingCount,
    doneThisMonthCount,
    headline,
    actionableItems,
    waitingItems,
    observations,
  };
}

/**
 * สร้างข้อความธรรมดาทั้งหน้าสำหรับคัดลอกไปวางใน LINE
 * (รูปแบบและเนื้อหาสอดคล้องกับที่แสดงบนหน้าจอทุกส่วน)
 */
export function formatSummaryPlainText(
  summary: BoardSummaryData,
  updatedAtLabel: string
): string {
  const lines: string[] = [];

  lines.push("สรุปงาน — งานอาจารย์เปรม");
  if (updatedAtLabel) {
    lines.push(`อัปเดตล่าสุด: ${updatedAtLabel}`);
  }
  lines.push("");
  lines.push(summary.headline);

  // Section 1: Actionable
  lines.push("");
  lines.push("ต้องทำ (เรียงตามความด่วน)");
  if (summary.actionableItems.length === 0) {
    lines.push("- ไม่มีงานที่ต้องลงมือทำในตอนนี้");
  } else {
    for (const item of summary.actionableItems) {
      const tagSuffix = item.tags.length > 0 ? ` (${item.tags.join(", ")})` : "";
      let line = `${item.index}. ${item.task.title}${tagSuffix} — ${item.statusDetailText}`;
      if (item.dueInfo) {
        line += ` · ครบกำหนด ${item.dueInfo.formattedDate}`;
        if (item.dueInfo.isOverdue) {
          line += ` (เลยกำหนด ${item.dueInfo.overdueDays} วัน)`;
        }
      }
      lines.push(line);
    }
  }

  // Section 2: Waiting
  lines.push("");
  lines.push("รอผล (ยังไม่ต้องทำอะไร)");
  if (summary.waitingItems.length === 0) {
    lines.push("- ไม่มีงานที่กำลังรอผลในตอนนี้");
  } else {
    for (const item of summary.waitingItems) {
      const urgentSuffix = item.isUrgent ? " (ด่วน)" : "";
      let line = `• ${item.task.title}${urgentSuffix} — ⏳ ${item.waitingText}`;
      if (item.dueInfo) {
        line += ` · ครบกำหนด ${item.dueInfo.formattedDate}`;
        if (item.dueInfo.isOverdue) {
          line += ` (เลยกำหนด ${item.dueInfo.overdueDays} วัน)`;
        }
      }
      if (item.isFullyCompleted) {
        line += " · ทำครบ 100% แล้ว พอได้ผลก็ย้ายไป 'เสร็จแล้ว' ได้เลย";
      }
      lines.push(line);
    }
  }

  // Section 3: Observations (only if there is at least 1)
  if (summary.observations.length > 0) {
    lines.push("");
    lines.push("ข้อสังเกต");
    for (const obs of summary.observations) {
      lines.push(`• ${obs.text}`);
    }
  }

  return lines.join("\n");
}

export interface WidgetTodoItem {
  id: string;
  title: string;
  category: TaskCategory;
  urgent: boolean;
  status: "doing" | "polish" | "todo";
  next: string | null;
  percent: number;
  dueDate: string | null;
}

export interface WidgetWaitingItem {
  id: string;
  title: string;
  category: TaskCategory;
  urgent: boolean;
  note: string;
  days: number;
}

export interface WidgetPayload {
  updatedAt: string;
  counts: {
    todo: number;
    waiting: number;
    doneThisMonth: number;
    total: number;
  };
  todo: WidgetTodoItem[];
  waiting: WidgetWaitingItem[];
}

/**
 * สร้าง JSON payload แบบกระชับสำหรับ /api/widget โดยใช้ตรรกะเรียงลำดับชุดเดียวกับ /summary
 * ไม่รวมฟิลด์บันทึกส่วนตัว (note) หรือประวัติกิจกรรม (activities)
 */
export function buildWidgetPayload(
  tasks: Task[],
  now: Date = new Date()
): WidgetPayload {
  const summary = buildBoardSummary(tasks, now);

  const todo: WidgetTodoItem[] = summary.actionableItems.map((item) => ({
    id: item.task.id,
    title: item.task.title,
    category: item.task.category,
    urgent: item.task.priority === 1,
    status: item.task.status as "doing" | "polish" | "todo",
    next: item.nextStep ? item.nextStep.title : null,
    percent: item.percent,
    dueDate: item.task.due_date || null,
  }));

  const waiting: WidgetWaitingItem[] = summary.waitingItems.map((item) => ({
    id: item.task.id,
    title: item.task.title,
    category: item.task.category,
    urgent: item.isUrgent,
    note: item.waitingText,
    days: getWaitingDays(item.task, now) ?? 0,
  }));

  return {
    updatedAt: toThaiIsoString(now),
    counts: {
      todo: summary.actionableCount,
      waiting: summary.waitingCount,
      doneThisMonth: summary.doneThisMonthCount,
      total: summary.totalCount,
    },
    todo,
    waiting,
  };
}
