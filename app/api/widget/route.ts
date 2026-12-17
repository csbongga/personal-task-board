import { NextResponse } from "next/server";
import { readBoardTasksReadOnly } from "@/lib/board-reader";
import { buildWidgetPayload } from "@/lib/summary";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const WIDGET_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "Access-Control-Allow-Origin": "*",
};

export async function GET() {
  try {
    const now = new Date();
    // Read activities internally ONLY to compute waiting days accurately;
    // buildWidgetPayload strictly strips note, activities, and all other fields.
    const tasks = await readBoardTasksReadOnly({ includeActivities: true });
    const payload = buildWidgetPayload(tasks, now);

    return new NextResponse(JSON.stringify(payload), {
      status: 200,
      headers: WIDGET_HEADERS,
    });
  } catch (err) {
    console.error("[API /api/widget] Failed to generate widget payload:", err);
    return NextResponse.json(
      { error: "Failed to load widget data" },
      { status: 500, headers: WIDGET_HEADERS }
    );
  }
}
