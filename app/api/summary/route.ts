import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { readBoardTasksReadOnly } from "@/lib/board-reader";
import {
  buildBoardSummary,
  formatSummaryPlainText,
  formatThaiDateTimeFullBE,
  isSameBangkokMonth,
  toThaiIsoString,
} from "@/lib/summary";
import {
  DESKTOP_COLUMNS,
  PRIORITY_CONFIG,
  STATUS_CONFIG,
  Task,
  TaskStatus,
} from "@/lib/types";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const TEXT_HEADERS = {
  "Content-Type": "text/plain; charset=utf-8",
  "Cache-Control": "no-store",
};

const JSON_HEADERS = {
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

function isValidKey(
  provided: string | null,
  expected: string | undefined
): boolean {
  const cleanExpected = expected?.trim();
  const cleanProvided = provided?.trim();
  if (!cleanExpected || !cleanProvided) return false;

  const a = Buffer.from(cleanProvided, "utf8");
  const b = Buffer.from(cleanExpected, "utf8");
  if (a.length !== b.length) return false;

  return timingSafeEqual(a, b);
}

function buildJsonPayload(tasks: Task[], now: Date) {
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

  return {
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
}

export async function GET(request: NextRequest) {
  const providedKey = request.nextUrl.searchParams.get("key");
  const wantJson =
    request.nextUrl.searchParams.get("format")?.toLowerCase() === "json";

  if (!isValidKey(providedKey, process.env.SUMMARY_KEY)) {
    if (wantJson) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401, headers: JSON_HEADERS }
      );
    }
    return new NextResponse("Unauthorized", {
      status: 401,
      headers: TEXT_HEADERS,
    });
  }

  try {
    const now = new Date();
    const tasks = await readBoardTasksReadOnly();

    if (wantJson) {
      const payload = buildJsonPayload(tasks, now);
      return new NextResponse(JSON.stringify(payload), {
        status: 200,
        headers: JSON_HEADERS,
      });
    }

    // Reuse the exact same shared summary engine & plain-text formatter as /summary ("คัดลอกสรุป")
    const summary = buildBoardSummary(tasks, now);
    const updatedAtLabel = formatThaiDateTimeFullBE(now);
    const plainText = formatSummaryPlainText(summary, updatedAtLabel);

    return new NextResponse(plainText, {
      status: 200,
      headers: TEXT_HEADERS,
    });
  } catch (err) {
    console.error("[API /api/summary] Failed to generate summary:", err);
    if (wantJson) {
      return NextResponse.json(
        { error: "Failed to generate summary" },
        { status: 500, headers: JSON_HEADERS }
      );
    }
    return new NextResponse("Failed to generate summary", {
      status: 500,
      headers: TEXT_HEADERS,
    });
  }
}
