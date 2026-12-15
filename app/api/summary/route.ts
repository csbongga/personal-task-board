import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getLocalBoardData } from "@/lib/local-store";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/server";
import {
  DESKTOP_COLUMNS,
  PRIORITY_CONFIG,
  STATUS_CONFIG,
  Step,
  Task,
  TaskPriority,
  TaskStatus,
} from "@/lib/types";
import { getBangkokDateParts } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const RESPONSE_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
};

const COLUMN_SORT_ORDER: Record<TaskStatus, number> = DESKTOP_COLUMNS.reduce(
  (acc, status, idx) => {
    acc[status] = idx;
    return acc;
  },
  {} as Record<TaskStatus, number>
);

/**
 * Formats a Date or ISO timestamp into an ISO-8601 string in Thailand timezone (+07:00).
 * Example: "2026-12-15T15:02:10+07:00"
 */
function toThaiIsoString(dateInput: Date | string): string {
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

function isSameBangkokMonth(
  dateStr: string | null | undefined,
  now: Date
): boolean {
  if (!dateStr) return false;
  const target = getBangkokDateParts(dateStr);
  const current = getBangkokDateParts(now);
  if (!target || !current) return false;
  return target.year === current.year && target.month === current.month;
}

function isValidApiKey(provided: string | null, expected: string | undefined): boolean {
  const cleanExpected = expected?.trim();
  const cleanProvided = provided?.trim();
  if (!cleanExpected || !cleanProvided) return false;

  const a = Buffer.from(cleanProvided, "utf8");
  const b = Buffer.from(cleanExpected, "utf8");
  if (a.length !== b.length) return false;

  return timingSafeEqual(a, b);
}

/**
 * Strictly read-only fetch of tasks and steps directly from Supabase
 * (never triggers auto-seeding or any database write).
 */
async function readBoardTasksReadOnly(): Promise<Task[]> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const [tasksRes, stepsRes] = await Promise.all([
      supabase.from("tasks").select("*").order("position", { ascending: true }),
      supabase.from("steps").select("*").order("position", { ascending: true }),
    ]);

    if (tasksRes.error) {
      throw tasksRes.error;
    }
    if (stepsRes.error) {
      throw stepsRes.error;
    }

    const stepsByTask = new Map<string, Step[]>();
    for (const s of (stepsRes.data || []) as Step[]) {
      const list = stepsByTask.get(s.task_id) || [];
      list.push(s);
      stepsByTask.set(s.task_id, list);
    }

    return (tasksRes.data || []).map((t) => {
      const taskSteps = (stepsByTask.get(t.id) || []).sort(
        (a, b) => a.position - b.position
      );
      return {
        id: t.id,
        title: t.title,
        category: t.category,
        status: t.status as TaskStatus,
        waiting_for: t.waiting_for,
        priority: t.priority as TaskPriority,
        due_date: t.due_date,
        note: t.note,
        position: t.position,
        created_at: t.created_at,
        updated_at: t.updated_at,
        steps: taskSteps,
      };
    });
  }

  // Fallback for local development without Supabase env vars
  const localData = await getLocalBoardData();
  return localData.tasks || [];
}

export async function GET(request: NextRequest) {
  const providedKey = request.nextUrl.searchParams.get("key");
  const expectedKey = process.env.BOARD_API_KEY;

  if (!isValidApiKey(providedKey, expectedKey)) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: RESPONSE_HEADERS }
    );
  }

  try {
    const now = new Date();
    const tasks = await readBoardTasksReadOnly();

    const doingCount = tasks.filter((t) => t.status === "doing").length;
    const polishCount = tasks.filter((t) => t.status === "polish").length;
    const waitingCount = tasks.filter((t) => t.status === "waiting").length;
    const todoCount = tasks.filter((t) => t.status === "todo").length;

    const doneThisMonthTasks = tasks.filter(
      (t) =>
        t.status === "done" &&
        isSameBangkokMonth(t.updated_at || t.created_at, now)
    );
    const doneThisMonthIds = new Set(doneThisMonthTasks.map((t) => t.id));

    // Include all non-done columns + done cards completed in the current month only
    const includedTasks = tasks
      .filter((t) => t.status !== "done" || doneThisMonthIds.has(t.id))
      .sort((a, b) => {
        const colDiff =
          (COLUMN_SORT_ORDER[a.status] ?? 99) -
          (COLUMN_SORT_ORDER[b.status] ?? 99);
        if (colDiff !== 0) return colDiff;
        return a.position - b.position;
      });

    const cards = includedTasks.map((task) => {
      const sortedSteps = [...(task.steps || [])].sort(
        (a, b) => a.position - b.position
      );
      const totalSteps = sortedSteps.length;
      const doneSteps = sortedSteps.filter((s) => s.done).length;
      const progressPercent =
        totalSteps > 0 ? Math.round((doneSteps / totalSteps) * 100) : 0;
      const nextStepObj = sortedSteps.find((s) => !s.done) || null;
      const updatedSource = task.updated_at || task.created_at;

      return {
        id: task.id,
        title: task.title,
        column: STATUS_CONFIG[task.status]?.label || task.status,
        priority: PRIORITY_CONFIG[task.priority]?.label || String(task.priority),
        dueDate: task.due_date || null,
        progressPercent,
        nextStep: nextStepObj ? nextStepObj.title : null,
        waitingNote: task.waiting_for?.trim() || null,
        subtasks: sortedSteps.map((s) => ({
          text: s.title,
          done: Boolean(s.done),
        })),
        completedAt:
          task.status === "done" ? toThaiIsoString(updatedSource) : null,
        updatedAt: toThaiIsoString(updatedSource),
      };
    });

    const payload = {
      generatedAt: toThaiIsoString(now),
      counts: {
        กำลังทำ: doingCount,
        ปรับปรุง: polishCount,
        รอผล: waitingCount,
        ยังไม่เริ่ม: todoCount,
        เสร็จเดือนนี้: doneThisMonthTasks.length,
      },
      cards,
    };

    return new NextResponse(JSON.stringify(payload), {
      status: 200,
      headers: RESPONSE_HEADERS,
    });
  } catch (err) {
    console.error("[API /api/summary] Failed to read board data:", err);
    return NextResponse.json(
      { error: "Failed to load board summary" },
      { status: 500, headers: RESPONSE_HEADERS }
    );
  }
}
