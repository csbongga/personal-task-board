import "server-only";
import { getLocalBoardData } from "@/lib/local-store";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/server";
import {
  Activity,
  Step,
  Task,
  TaskPriority,
  TaskStatus,
} from "@/lib/types";

export interface ReadBoardOptions {
  includeActivities?: boolean;
}

/**
 * Strictly read-only fetch of board tasks and steps (and optionally activity logs)
 * directly from Supabase. Never triggers auto-seeding or any database write.
 */
export async function readBoardTasksReadOnly(
  options: ReadBoardOptions = {}
): Promise<Task[]> {
  const { includeActivities = false } = options;

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();

    const tasksPromise = supabase
      .from("tasks")
      .select("*")
      .order("position", { ascending: true });
    const stepsPromise = supabase
      .from("steps")
      .select("*")
      .order("position", { ascending: true });
    const activitiesPromise = includeActivities
      ? supabase
          .from("activity")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(1000)
      : Promise.resolve({ data: null, error: null });

    const [tasksRes, stepsRes, activitiesRes] = await Promise.all([
      tasksPromise,
      stepsPromise,
      activitiesPromise,
    ]);

    if (tasksRes.error) throw tasksRes.error;
    if (stepsRes.error) throw stepsRes.error;
    if (activitiesRes.error) throw activitiesRes.error;

    const stepsByTask = new Map<string, Step[]>();
    for (const s of (stepsRes.data || []) as Step[]) {
      const list = stepsByTask.get(s.task_id) || [];
      list.push(s);
      stepsByTask.set(s.task_id, list);
    }

    const activitiesByTask = new Map<string, Activity[]>();
    if (includeActivities && activitiesRes.data) {
      for (const a of activitiesRes.data as Activity[]) {
        const list = activitiesByTask.get(a.task_id) || [];
        list.push(a);
        activitiesByTask.set(a.task_id, list);
      }
    }

    return (tasksRes.data || []).map((t) => {
      const taskSteps = (stepsByTask.get(t.id) || []).sort(
        (a, b) => a.position - b.position
      );
      const task: Task = {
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
      if (includeActivities) {
        task.activities = activitiesByTask.get(t.id) || [];
      }
      return task;
    });
  }

  // Fallback for local development without Supabase env vars
  const localData = await getLocalBoardData();
  return localData.tasks || [];
}
