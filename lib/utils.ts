import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { Task } from "@/lib/types";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const THAI_MONTHS_SHORT = [
  "ม.ค.",
  "ก.พ.",
  "มี.ค.",
  "เม.ย.",
  "พ.ค.",
  "มิ.ย.",
  "ก.ค.",
  "ส.ค.",
  "ก.ย.",
  "ต.ค.",
  "พ.ย.",
  "ธ.ค.",
];

export const THAI_MONTHS_FULL = [
  "มกราคม",
  "กุมภาพันธ์",
  "มีนาคม",
  "เมษายน",
  "พฤษภาคม",
  "มิถุนายน",
  "กรกฎาคม",
  "สิงหาคม",
  "กันยายน",
  "ตุลาคม",
  "พฤศจิกายน",
  "ธันวาคม",
];

const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface BangkokDateParts {
  year: number; // CE year
  month: number; // 1..12
  day: number; // 1..31
  hours: number; // 0..23
  minutes: number; // 0..59
}

export function getBangkokDateParts(
  dateInput: Date | string
): BangkokDateParts | null {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (isNaN(date.getTime())) return null;
  const shifted = new Date(date.getTime() + BANGKOK_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hours: shifted.getUTCHours(),
    minutes: shifted.getUTCMinutes(),
  };
}

/**
 * แปลงวันที่ ISO (เช่น "2026-12-15") เป็นรูปแบบไทยสั้น "15 ธ.ค. 69"
 */
export function formatThaiDate(dateStr: string | null | undefined): string {
  if (!dateStr) return "";
  try {
    const clean = dateStr.slice(0, 10);
    const parts = clean.split("-");
    if (parts.length === 3) {
      const yearCE = parseInt(parts[0], 10);
      const monthIdx = parseInt(parts[1], 10) - 1;
      const day = parseInt(parts[2], 10);
      if (
        !isNaN(yearCE) &&
        !isNaN(monthIdx) &&
        monthIdx >= 0 &&
        monthIdx < 12 &&
        !isNaN(day)
      ) {
        const yearBE = yearCE + 543;
        const shortYearBE = String(yearBE).slice(-2);
        return `${day} ${THAI_MONTHS_SHORT[monthIdx]} ${shortYearBE}`;
      }
    }

    const partsBkk = getBangkokDateParts(dateStr);
    if (!partsBkk) return dateStr;
    const month = THAI_MONTHS_SHORT[partsBkk.month - 1];
    const shortYearBE = String(partsBkk.year + 543).slice(-2);
    return `${partsBkk.day} ${month} ${shortYearBE}`;
  } catch {
    return dateStr;
  }
}

export function formatThaiDateTime(dateStr: string | null | undefined): string {
  if (!dateStr) return "";
  try {
    const parts = getBangkokDateParts(dateStr);
    if (!parts) return dateStr;
    const month = THAI_MONTHS_SHORT[parts.month - 1];
    const shortYearBE = String(parts.year + 543).slice(-2);
    const hours = String(parts.hours).padStart(2, "0");
    const mins = String(parts.minutes).padStart(2, "0");
    return `${parts.day} ${month} ${shortYearBE} ${hours}:${mins} น.`;
  } catch {
    return dateStr;
  }
}

export interface DueDateInfo {
  isoDate: string;
  formattedDate: string;
  diffDays: number; // negative = overdue, 0 = today, positive = upcoming
  isOverdue: boolean;
  overdueDays: number;
  isDueToday: boolean;
  isDueUrgent: boolean; // <= 3 days remaining (0..3)
  isDueSoon: boolean; // <= 7 days remaining (0..7)
  sortTimestamp: number;
}

/**
 * คำนวณสถานะวันครบกำหนดเทียบกับวันที่ปัจจุบันในเขตเวลาประเทศไทย (Asia/Bangkok)
 */
export function getDueDateInfo(
  dueDateStr: string | null | undefined,
  now: Date = new Date()
): DueDateInfo | null {
  if (!dueDateStr) return null;
  const clean = dueDateStr.slice(0, 10);
  const parts = clean.split("-");
  if (parts.length !== 3) return null;

  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10);
  const day = parseInt(parts[2], 10);
  if (isNaN(year) || isNaN(month) || isNaN(day) || month < 1 || month > 12) {
    return null;
  }

  const today = getBangkokDateParts(now);
  if (!today) return null;

  const dueUtc = Date.UTC(year, month - 1, day);
  const todayUtc = Date.UTC(today.year, today.month - 1, today.day);
  const diffDays = Math.round((dueUtc - todayUtc) / MS_PER_DAY);

  return {
    isoDate: clean,
    formattedDate: formatThaiDate(clean),
    diffDays,
    isOverdue: diffDays < 0,
    overdueDays: diffDays < 0 ? Math.abs(diffDays) : 0,
    isDueToday: diffDays === 0,
    isDueUrgent: diffDays >= 0 && diffDays <= 3,
    isDueSoon: diffDays >= 0 && diffDays <= 7,
    sortTimestamp: dueUtc,
  };
}

export function getDueDateStatus(
  dueDateStr: string | null | undefined,
  status?: string,
  now: Date = new Date()
): "overdue" | "soon" | "normal" | null {
  if (!dueDateStr || status === "done") return null;
  const info = getDueDateInfo(dueDateStr, now);
  if (!info) return null;

  if (info.isOverdue) return "overdue";
  if (info.isDueSoon) return "soon";
  return "normal";
}

/**
 * คำนวณจำนวนวันที่งานอยู่ในสถานะ "รอผล" โดยนับจากประวัติกิจกรรมที่ย้ายเข้าสถานะรอผลล่าสุด
 * หากสร้างงานในสถานะรอผลตั้งแต่แรกและไม่เคยย้าย จะนับจากวันที่สร้างงาน (created_at)
 */
export function getWaitingDays(
  task: Pick<Task, "status" | "activities" | "created_at">,
  now: Date = new Date()
): number | null {
  if (task.status !== "waiting") return null;

  const sortedActivities = [...(task.activities || [])].sort(
    (a, b) =>
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );

  const movedToWaiting = sortedActivities.find((act) =>
    /→\s*รอผล\s*$/.test(act.message.trim())
  );

  const sinceDateStr = movedToWaiting?.created_at || task.created_at;
  const sinceParts = getBangkokDateParts(sinceDateStr);
  const todayParts = getBangkokDateParts(now);
  if (!sinceParts || !todayParts) return null;

  const sinceUtc = Date.UTC(sinceParts.year, sinceParts.month - 1, sinceParts.day);
  const todayUtc = Date.UTC(todayParts.year, todayParts.month - 1, todayParts.day);

  return Math.max(0, Math.round((todayUtc - sinceUtc) / MS_PER_DAY));
}
