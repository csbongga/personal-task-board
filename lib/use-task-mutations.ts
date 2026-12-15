"use client";

import { useCallback, useRef } from "react";
import { toast } from "sonner";
import {
  Activity,
  STATUS_CONFIG,
  Step,
  Task,
  TaskStatus,
  UpdateTaskInput,
} from "@/lib/types";
import {
  addBulkStepsAction,
  addStepAction,
  deleteStepAction,
  deleteTaskAction,
  reorderStepsAction,
  toggleStepAction,
  updateStepTitleAction,
  updateTaskAction,
} from "@/app/actions";

export interface UseTaskMutationsOptions {
  tasks: Task[];
  setTasks: React.Dispatch<React.SetStateAction<Task[]>>;
  onMutated?: (isoNow: string) => void;
  onAllStepsDone?: (task: Task, step: Step) => void;
  onTaskDeleted?: (taskId: string) => void;
}

const TASK_UPDATE_KEYS: (keyof UpdateTaskInput)[] = [
  "title",
  "category",
  "status",
  "waiting_for",
  "priority",
  "due_date",
  "note",
  "position",
];

function extractDefinedUpdates(updates: UpdateTaskInput): UpdateTaskInput {
  const clean: UpdateTaskInput = {};
  for (const key of TASK_UPDATE_KEYS) {
    if (updates[key] !== undefined) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (clean as any)[key] = updates[key];
    }
  }
  return clean;
}

export function useTaskMutations({
  tasks,
  setTasks,
  onMutated,
  onAllStepsDone,
  onTaskDeleted,
}: UseTaskMutationsOptions) {
  const tasksRef = useRef<Task[]>(tasks);
  tasksRef.current = tasks;

  // Per-(taskId, field) monotonically increasing version to prevent out-of-order overwrites
  const fieldSeqRef = useRef<Map<string, number>>(new Map());

  // Per-task sequential promise queue for step mutations (eliminates position/order races)
  const stepQueueRef = useRef<Map<string, Promise<void>>>(new Map());

  // Maps optimistic temp step IDs to real persisted DB step IDs
  const tempToRealIdRef = useRef<Map<string, string>>(new Map());
  const tempCounterRef = useRef(0);

  const enqueueStepMutation = useCallback(
    (taskId: string, operation: () => Promise<void>) => {
      const prev = stepQueueRef.current.get(taskId) || Promise.resolve();
      const next = prev
        .catch(() => {
          // Keep the queue alive even if a previous mutation errored
        })
        .then(operation);
      stepQueueRef.current.set(taskId, next);
      return next;
    },
    []
  );

  const resolveStepId = useCallback((stepId: string) => {
    return tempToRealIdRef.current.get(stepId) || stepId;
  }, []);

  /**
   * Partial task update: updates ONLY the explicitly passed fields,
   * never touches steps, and never overwrites newer concurrent edits to other fields.
   */
  const handleUpdateTask = useCallback(
    async (taskId: string, updates: UpdateTaskInput) => {
      const partial = extractDefinedUpdates(updates);
      const changedKeys = Object.keys(partial) as (keyof UpdateTaskInput)[];
      if (changedKeys.length === 0) return;

      const existing = tasksRef.current.find((t) => t.id === taskId);
      const prevFieldValues: Partial<Record<keyof UpdateTaskInput, unknown>> = {};
      const seqSnapshot = new Map<keyof UpdateTaskInput, number>();

      for (const key of changedKeys) {
        if (existing) {
          prevFieldValues[key] = existing[key];
        }
        const mapKey = `${taskId}:${key}`;
        const nextSeq = (fieldSeqRef.current.get(mapKey) || 0) + 1;
        fieldSeqRef.current.set(mapKey, nextSeq);
        seqSnapshot.set(key, nextSeq);
      }

      const nowIso = new Date().toISOString();

      // Build an optimistic status transition activity so "รอมา 0 วัน" updates immediately
      let optimisticActivity: Activity | null = null;
      if (
        existing &&
        partial.status &&
        partial.status !== existing.status
      ) {
        const fromLabel =
          STATUS_CONFIG[existing.status]?.label || existing.status;
        const toLabel = STATUS_CONFIG[partial.status]?.label || partial.status;
        optimisticActivity = {
          id: `temp-act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          task_id: taskId,
          message: `ย้ายจาก ${fromLabel} → ${toLabel}`,
          created_at: nowIso,
        };
      }

      // Optimistically patch ONLY the changed fields (preserve steps & untouched fields)
      setTasks((current) =>
        current.map((t) => {
          if (t.id !== taskId) return t;
          return {
            ...t,
            ...partial,
            updated_at: nowIso,
            activities: optimisticActivity
              ? [optimisticActivity, ...(t.activities || [])]
              : t.activities,
          };
        })
      );
      onMutated?.(nowIso);

      try {
        const updated = await updateTaskAction(taskId, partial);
        setTasks((current) =>
          current.map((t) => {
            if (t.id !== taskId) return t;
            // Apply ONLY fields from this partial update that have not been superseded
            const safePatch: Partial<Task> = {
              updated_at: updated.updated_at || t.updated_at,
            };
            for (const key of changedKeys) {
              const mapKey = `${taskId}:${key}`;
              if (fieldSeqRef.current.get(mapKey) === seqSnapshot.get(key)) {
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                (safePatch as any)[key] = updated[key];
              }
            }
            if (updated.activities && updated.activities.length > 0) {
              safePatch.activities = updated.activities;
            }
            // Crucially: NEVER touch t.steps!
            return { ...t, ...safePatch };
          })
        );
        onMutated?.(new Date().toISOString());
      } catch (err) {
        console.error("Failed to update task:", err);
        // Roll back ONLY the failed fields that have not been superseded
        setTasks((current) =>
          current.map((t) => {
            if (t.id !== taskId) return t;
            const rollback: Partial<Task> = {};
            for (const key of changedKeys) {
              const mapKey = `${taskId}:${key}`;
              if (
                fieldSeqRef.current.get(mapKey) === seqSnapshot.get(key) &&
                key in prevFieldValues
              ) {
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                (rollback as any)[key] = prevFieldValues[key];
              }
            }
            return { ...t, ...rollback };
          })
        );
        toast.error("ไม่สามารถบันทึกข้อมูลงานได้");
      }
    },
    [setTasks, onMutated]
  );

  /**
   * Quick status move (Board card dropdown / completion toast action).
   */
  const handleMoveStatus = useCallback(
    async (task: Task, newStatus: TaskStatus) => {
      if (task.status === newStatus) return;
      await handleUpdateTask(task.id, { status: newStatus });
      toast.success(`ย้ายไป "${STATUS_CONFIG[newStatus].label}" แล้ว`);
    },
    [handleUpdateTask]
  );

  /**
   * Delete task.
   */
  const handleDeleteTask = useCallback(
    async (taskId: string) => {
      const deletedTask = tasksRef.current.find((t) => t.id === taskId) || null;

      setTasks((current) => current.filter((t) => t.id !== taskId));
      onTaskDeleted?.(taskId);
      onMutated?.(new Date().toISOString());

      try {
        await deleteTaskAction(taskId);
        toast.success("ลบงานเรียบร้อยแล้ว");
      } catch (err) {
        console.error("Failed to delete task:", err);
        if (deletedTask) {
          setTasks((current) =>
            current.some((t) => t.id === taskId)
              ? current
              : [deletedTask, ...current]
          );
        }
        toast.error("ไม่สามารถลบงานได้");
      }
    },
    [setTasks, onTaskDeleted, onMutated]
  );

  /**
   * Toggle step done status (serialized per task).
   */
  const handleToggleStep = useCallback(
    (task: Task, step: Step, done: boolean) => {
      const nowIso = new Date().toISOString();
      const prevDone = step.done;
      const prevDoneAt = step.done_at;

      setTasks((current) =>
        current.map((t) => {
          if (t.id !== task.id) return t;
          return {
            ...t,
            steps: (t.steps || []).map((s) =>
              s.id === step.id
                ? { ...s, done, done_at: done ? nowIso : null }
                : s
            ),
          };
        })
      );
      onMutated?.(nowIso);

      return enqueueStepMutation(task.id, async () => {
        const realId = resolveStepId(step.id);
        try {
          const { allStepsDone } = await toggleStepAction(realId, done);
          const latestTask =
            tasksRef.current.find((t) => t.id === task.id) || task;
          if (done && allStepsDone && latestTask.status !== "done") {
            onAllStepsDone?.(latestTask, { ...step, id: realId, done: true });
          }
          onMutated?.(new Date().toISOString());
        } catch (err) {
          console.error("Failed to toggle step:", err);
          setTasks((current) =>
            current.map((t) => {
              if (t.id !== task.id) return t;
              return {
                ...t,
                steps: (t.steps || []).map((s) =>
                  s.id === step.id || s.id === realId
                    ? { ...s, done: prevDone, done_at: prevDoneAt }
                    : s
                ),
              };
            })
          );
          toast.error("ไม่สามารถเปลี่ยนสถานะขั้นตอนได้");
        }
      });
    },
    [setTasks, enqueueStepMutation, resolveStepId, onMutated, onAllStepsDone]
  );

  /**
   * Add a single step (immediate optimistic insert + serialized server persistence).
   */
  const handleAddStep = useCallback(
    (taskId: string, title: string) => {
      const cleanTitle = title.trim();
      if (!cleanTitle) return Promise.resolve();

      tempCounterRef.current += 1;
      const tempId = `temp-${Date.now()}-${tempCounterRef.current}-${Math.random()
        .toString(36)
        .slice(2, 7)}`;

      setTasks((current) =>
        current.map((t) => {
          if (t.id !== taskId) return t;
          const existingSteps = t.steps || [];
          const maxPos =
            existingSteps.length > 0
              ? Math.max(...existingSteps.map((s) => s.position))
              : -1;
          const tempStep: Step = {
            id: tempId,
            task_id: taskId,
            title: cleanTitle,
            done: false,
            done_at: null,
            position: maxPos + 1,
          };
          return { ...t, steps: [...existingSteps, tempStep] };
        })
      );
      onMutated?.(new Date().toISOString());

      return enqueueStepMutation(taskId, async () => {
        try {
          const createdStep = await addStepAction(taskId, cleanTitle);
          tempToRealIdRef.current.set(tempId, createdStep.id);

          setTasks((current) =>
            current.map((t) => {
              if (t.id !== taskId) return t;
              const currentSteps = t.steps || [];
              const hasTemp = currentSteps.some((s) => s.id === tempId);
              if (!hasTemp) {
                // User already deleted the temp step before server responded
                return t;
              }
              const mapped = currentSteps.map((s) =>
                s.id === tempId
                  ? {
                      ...createdStep,
                      // Preserve any immediate local edits/toggles made before resolution
                      title: s.title,
                      done: s.done,
                      done_at: s.done_at,
                      position: s.position,
                    }
                  : s
              );
              // Guard against accidental duplicate IDs
              const seen = new Set<string>();
              const deduped = mapped.filter((s) => {
                if (seen.has(s.id)) return false;
                seen.add(s.id);
                return true;
              });
              return { ...t, steps: deduped };
            })
          );
          onMutated?.(new Date().toISOString());
          toast.success(`เพิ่มขั้นตอน "${cleanTitle}" แล้ว`);
        } catch (err) {
          console.error("Failed to add step:", err);
          setTasks((current) =>
            current.map((t) => {
              if (t.id !== taskId) return t;
              return {
                ...t,
                steps: (t.steps || []).filter((s) => s.id !== tempId),
              };
            })
          );
          toast.error("ไม่สามารถเพิ่มขั้นตอนได้");
        }
      });
    },
    [setTasks, enqueueStepMutation, onMutated]
  );

  /**
   * Add multiple steps in bulk (serialized per task).
   */
  const handleAddBulkSteps = useCallback(
    (taskId: string, titles: string[]) => {
      const cleanTitles = titles.map((t) => t.trim()).filter(Boolean);
      if (cleanTitles.length === 0) return Promise.resolve();

      return enqueueStepMutation(taskId, async () => {
        try {
          const createdSteps = await addBulkStepsAction(taskId, cleanTitles);
          setTasks((current) =>
            current.map((t) => {
              if (t.id !== taskId) return t;
              const existingIds = new Set((t.steps || []).map((s) => s.id));
              const fresh = createdSteps.filter((s) => !existingIds.has(s.id));
              return {
                ...t,
                steps: [...(t.steps || []), ...fresh],
              };
            })
          );
          onMutated?.(new Date().toISOString());
          toast.success(`เพิ่ม ${cleanTitles.length} ขั้นตอนสำเร็จแล้ว`);
        } catch (err) {
          console.error("Failed to add bulk steps:", err);
          toast.error("ไม่สามารถเพิ่มขั้นตอนเป็นชุดได้");
        }
      });
    },
    [setTasks, enqueueStepMutation, onMutated]
  );

  /**
   * Update a single step title (serialized per task).
   */
  const handleUpdateStepTitle = useCallback(
    (taskId: string, stepId: string, title: string) => {
      const cleanTitle = title.trim();
      if (!cleanTitle) return Promise.resolve();

      const currentTask = tasksRef.current.find((t) => t.id === taskId);
      const prevTitle = currentTask?.steps?.find((s) => s.id === stepId)?.title;

      setTasks((current) =>
        current.map((t) => {
          if (t.id !== taskId) return t;
          return {
            ...t,
            steps: (t.steps || []).map((s) =>
              s.id === stepId ? { ...s, title: cleanTitle } : s
            ),
          };
        })
      );
      onMutated?.(new Date().toISOString());

      return enqueueStepMutation(taskId, async () => {
        const realId = resolveStepId(stepId);
        try {
          await updateStepTitleAction(realId, cleanTitle);
          onMutated?.(new Date().toISOString());
        } catch (err) {
          console.error("Failed to update step title:", err);
          if (prevTitle !== undefined) {
            setTasks((current) =>
              current.map((t) => {
                if (t.id !== taskId) return t;
                return {
                  ...t,
                  steps: (t.steps || []).map((s) =>
                    s.id === stepId || s.id === realId
                      ? { ...s, title: prevTitle }
                      : s
                  ),
                };
              })
            );
          }
          toast.error("ไม่สามารถแก้ไขชื่อขั้นตอนได้");
        }
      });
    },
    [setTasks, enqueueStepMutation, resolveStepId, onMutated]
  );

  /**
   * Delete a single step (serialized per task).
   */
  const handleDeleteStep = useCallback(
    (taskId: string, stepId: string) => {
      const currentTask = tasksRef.current.find((t) => t.id === taskId);
      const removedStep =
        currentTask?.steps?.find((s) => s.id === stepId) || null;

      setTasks((current) =>
        current.map((t) => {
          if (t.id !== taskId) return t;
          return {
            ...t,
            steps: (t.steps || []).filter((s) => s.id !== stepId),
          };
        })
      );
      onMutated?.(new Date().toISOString());

      return enqueueStepMutation(taskId, async () => {
        const realId = resolveStepId(stepId);
        if (realId.startsWith("temp-")) {
          // The temp step never persisted (e.g. failed to create)
          return;
        }
        try {
          await deleteStepAction(realId);
          onMutated?.(new Date().toISOString());
          toast.success("ลบขั้นตอนแล้ว");
        } catch (err) {
          console.error("Failed to delete step:", err);
          if (removedStep) {
            setTasks((current) =>
              current.map((t) => {
                if (t.id !== taskId) return t;
                const steps = t.steps || [];
                if (steps.some((s) => s.id === removedStep.id || s.id === realId)) {
                  return t;
                }
                return {
                  ...t,
                  steps: [...steps, { ...removedStep, id: realId }].sort(
                    (a, b) => a.position - b.position
                  ),
                };
              })
            );
          }
          toast.error("ไม่สามารถลบขั้นตอนได้");
        }
      });
    },
    [setTasks, enqueueStepMutation, resolveStepId, onMutated]
  );

  /**
   * Reorder steps within a task (serialized per task, resolves temp IDs before persisting).
   */
  const handleReorderSteps = useCallback(
    (taskId: string, newSteps: Step[]) => {
      const normalized = newSteps.map((s, idx) => ({ ...s, position: idx }));
      const orderedIds = normalized.map((s) => s.id);

      setTasks((current) =>
        current.map((t) => (t.id === taskId ? { ...t, steps: normalized } : t))
      );
      onMutated?.(new Date().toISOString());

      return enqueueStepMutation(taskId, async () => {
        const resolvedItems = orderedIds
          .map((id, idx) => ({ id: resolveStepId(id), position: idx }))
          .filter((item) => !item.id.startsWith("temp-"));

        if (resolvedItems.length === 0) return;

        try {
          await reorderStepsAction(taskId, resolvedItems);
          onMutated?.(new Date().toISOString());
        } catch (err) {
          console.error("Failed to reorder steps:", err);
          toast.error("ไม่สามารถบันทึกลำดับขั้นตอนได้");
        }
      });
    },
    [setTasks, enqueueStepMutation, resolveStepId, onMutated]
  );

  return {
    handleUpdateTask,
    handleMoveStatus,
    handleDeleteTask,
    handleToggleStep,
    handleAddStep,
    handleAddBulkSteps,
    handleUpdateStepTitle,
    handleDeleteStep,
    handleReorderSteps,
  };
}
