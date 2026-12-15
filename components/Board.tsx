"use client";

import React, { useState, useMemo, useCallback, useRef } from "react";
import {
  DndContext,
  DragOverlay,
  closestCorners,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragStartEvent,
  DragOverEvent,
  DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import { toast } from "sonner";
import {
  BoardDataResponse,
  Task,
  Step,
  TaskCategory,
  TaskStatus,
  CreateTaskInput,
  ReorderTasksItem,
  DESKTOP_COLUMNS,
  STATUS_CONFIG,
} from "@/lib/types";
import {
  createTaskAction,
  reorderTasksAction,
  seedInitialDataAction,
} from "@/app/actions";
import { useTaskMutations } from "@/lib/use-task-mutations";
import { AppHeader } from "@/components/AppHeader";
import { SummaryBar } from "@/components/SummaryBar";
import { FilterBar } from "@/components/FilterBar";
import { MobileTabs } from "@/components/MobileTabs";
import { TaskCard } from "@/components/TaskCard";
import { Column } from "@/components/Column";
import { TaskDetail } from "@/components/TaskDetail";
import { NewTaskDialog } from "@/components/NewTaskDialog";
import {
  Plus,
  Sparkles,
  ClipboardList,
  Loader2,
} from "lucide-react";

export interface BoardProps {
  initialData: BoardDataResponse;
}

export function Board({ initialData }: BoardProps) {
  // Main state
  const [tasks, setTasks] = useState<Task[]>(initialData.tasks || []);
  const [storageMode] = useState<"supabase" | "local">(
    initialData.storageMode || "local"
  );

  // Filters & Tabs
  const [selectedCategory, setSelectedCategory] = useState<TaskCategory | "all">(
    "all"
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [activeMobileTab, setActiveMobileTab] = useState<TaskStatus>("doing");

  // Column jump/highlight state from top SummaryBar stat cards
  const [expandSignal, setExpandSignal] = useState<{
    status: TaskStatus;
    seq: number;
  } | null>(null);
  const [highlightedStatus, setHighlightedStatus] = useState<TaskStatus | null>(
    null
  );
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mobileBoardRef = useRef<HTMLDivElement | null>(null);

  // Dialogs & Selection
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [isNewTaskOpen, setIsNewTaskOpen] = useState(false);
  const [showCompletePromptForTaskId, setShowCompletePromptForTaskId] =
    useState<string | null>(null);

  // Dragging & Seeding
  const [activeDragTask, setActiveDragTask] = useState<Task | null>(null);
  const [dragStartTasks, setDragStartTasks] = useState<Task[] | null>(null);
  const [isSeeding, setIsSeeding] = useState(false);

  // Sensors for Desktop Kanban
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 5,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  // Currently selected task object
  const selectedTask = useMemo(() => {
    if (!selectedTaskId) return null;
    return tasks.find((t) => t.id === selectedTaskId) || null;
  }, [tasks, selectedTaskId]);

  // Category counts
  const categoryCounts = useMemo(() => {
    const counts: Record<TaskCategory | "all", number> = {
      all: tasks.length,
      article: 0,
      teaching: 0,
      research: 0,
      advising: 0,
      review: 0,
      other: 0,
    };
    tasks.forEach((t) => {
      if (counts[t.category] !== undefined) {
        counts[t.category]++;
      }
    });
    return counts;
  }, [tasks]);

  // Filtered tasks
  const filteredTasks = useMemo(() => {
    return tasks.filter((task) => {
      if (selectedCategory !== "all" && task.category !== selectedCategory) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchTitle = task.title.toLowerCase().includes(q);
        const matchWaiting = task.waiting_for?.toLowerCase().includes(q);
        const matchNote = task.note?.toLowerCase().includes(q);
        const matchSteps = task.steps?.some((s) =>
          s.title.toLowerCase().includes(q)
        );
        if (!matchTitle && !matchWaiting && !matchNote && !matchSteps) {
          return false;
        }
      }
      return true;
    });
  }, [tasks, selectedCategory, searchQuery]);

  // Status counts for MobileTabs (based on filteredTasks)
  const statusCounts = useMemo(() => {
    const counts: Record<TaskStatus, number> = {
      todo: 0,
      doing: 0,
      polish: 0,
      waiting: 0,
      done: 0,
    };
    filteredTasks.forEach((t) => {
      if (counts[t.status] !== undefined) {
        counts[t.status]++;
      }
    });
    return counts;
  }, [filteredTasks]);

  // Handlers for Opening Detail
  const handleOpenDetail = useCallback((task: Task) => {
    setSelectedTaskId(task.id);
    setIsDetailOpen(true);
  }, []);

  const handleCloseDetail = useCallback(() => {
    setIsDetailOpen(false);
    setSelectedTaskId(null);
    setShowCompletePromptForTaskId(null);
  }, []);

  // Jump to status column (Desktop) or switch status tab (Mobile) from top SummaryBar
  const handleSelectStatusFromStats = useCallback((status: TaskStatus) => {
    setActiveMobileTab(status);
    setExpandSignal({ status, seq: Date.now() });
    setHighlightedStatus(status);

    if (highlightTimerRef.current) {
      clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = setTimeout(() => {
      setHighlightedStatus(null);
    }, 1300);

    // On mobile (< 768px), ensure the status tabs & task cards are scrolled into view
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      requestAnimationFrame(() => {
        mobileBoardRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      });
    }
  }, []);

  const handleAllStepsDonePrompt = useCallback((task: Task) => {
    setShowCompletePromptForTaskId(task.id);
  }, []);

  // Concurrency-safe partial task updates & serialized per-task step mutations
  const {
    handleUpdateTask,
    handleMoveStatus,
    handleDeleteTask,
    handleToggleStep,
    handleAddStep,
    handleAddBulkSteps,
    handleUpdateStepTitle,
    handleDeleteStep,
    handleReorderSteps,
  } = useTaskMutations({
    tasks,
    setTasks,
    onAllStepsDone: handleAllStepsDonePrompt,
    onTaskDeleted: handleCloseDetail,
  });

  // Toggle Next Step directly from Card (uses same serialized step queue)
  const handleToggleNextStep = useCallback(
    async (task: Task, step: Step) => {
      const remainingOtherSteps = (task.steps || []).filter(
        (s) => s.id !== step.id && !s.done
      );
      const willCompleteAll =
        (task.steps || []).length > 0 && remainingOtherSteps.length === 0;

      await handleToggleStep(task, step, true);

      if (willCompleteAll && task.status !== "done") {
        toast.success(`ติ๊ก "${step.title}" เสร็จแล้ว`, {
          description: "🎉 ทำครบทุกขั้นตอนแล้ว! ย้ายงานนี้ไป 'เสร็จแล้ว' ไหม?",
          action: {
            label: "ย้ายไป เสร็จแล้ว",
            onClick: () => handleMoveStatus(task, "done"),
          },
          duration: 6500,
        });
      } else {
        toast.success(`ติ๊ก "${step.title}" เสร็จแล้ว`);
      }
    },
    [handleToggleStep, handleMoveStatus]
  );

  // Create Task: opens task detail immediately upon creation
  const handleCreateTask = useCallback(
    async (input: CreateTaskInput) => {
      try {
        const created = await createTaskAction(input);
        setTasks((current) => [created, ...current]);
        toast.success(`สร้างงาน "${created.title}" สำเร็จแล้ว`);
        // Immediately open task detail for the newly created task
        setSelectedTaskId(created.id);
        setIsDetailOpen(true);
      } catch (err) {
        console.error("Failed to create task:", err);
        toast.error("เกิดข้อผิดพลาดในการสร้างงาน");
        throw err;
      }
    },
    []
  );

  // Seed Initial 7 Tasks
  const handleSeedData = useCallback(async () => {
    try {
      setIsSeeding(true);
      const res = await seedInitialDataAction();
      setTasks(res.tasks);
      toast.success("นำเข้าข้อมูลตัวอย่าง 7 งานเริ่มต้นสำเร็จแล้ว!");
    } catch (err) {
      console.error("Failed to seed data:", err);
      toast.error("เกิดข้อผิดพลาดในการนำเข้าข้อมูล");
    } finally {
      setIsSeeding(false);
    }
  }, []);

  // Drag and Drop (Kanban Board)
  const handleDragStart = (event: DragStartEvent) => {
    const { active } = event;
    const task = tasks.find((t) => t.id === active.id) || null;
    setActiveDragTask(task ? { ...task } : null);
    setDragStartTasks([...tasks]);
  };

  const handleDragOver = (event: DragOverEvent) => {
    const { active, over } = event;
    if (!over) return;

    const activeId = active.id as string;
    const overId = over.id as string;

    const activeTask = tasks.find((t) => t.id === activeId);
    if (!activeTask) return;

    // Check if over a column or another task
    let targetStatus: TaskStatus | null = null;
    if (DESKTOP_COLUMNS.includes(overId as TaskStatus)) {
      targetStatus = overId as TaskStatus;
    } else {
      const overTask = tasks.find((t) => t.id === overId);
      if (overTask) {
        targetStatus = overTask.status;
      }
    }

    if (!targetStatus || activeTask.status === targetStatus) return;

    // Move task to target status column optimistically while dragging
    setTasks((current) =>
      current.map((t) => (t.id === activeId ? { ...t, status: targetStatus! } : t))
    );
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    const originalStatus = activeDragTask?.status;
    const snapshotBeforeDrag = dragStartTasks || [...tasks];
    setActiveDragTask(null);
    setDragStartTasks(null);

    if (!over) {
      setTasks(snapshotBeforeDrag);
      return;
    }

    const activeId = active.id as string;
    const overId = over.id as string;

    const activeTask = tasks.find((t) => t.id === activeId);
    if (!activeTask) return;

    // Determine final status
    let finalStatus: TaskStatus = activeTask.status;
    if (DESKTOP_COLUMNS.includes(overId as TaskStatus)) {
      finalStatus = overId as TaskStatus;
    } else {
      const overTask = tasks.find((t) => t.id === overId);
      if (overTask) {
        finalStatus = overTask.status;
      }
    }

    // Tasks in the destination status
    const columnTasks = tasks
      .filter((t) => t.status === finalStatus)
      .sort((a, b) => a.position - b.position);

    const oldIndex = columnTasks.findIndex((t) => t.id === activeId);
    let newIndex = columnTasks.findIndex((t) => t.id === overId);

    if (newIndex === -1) {
      newIndex = columnTasks.length - 1;
    }

    let reorderedColumn: Task[];
    if (oldIndex !== -1 && newIndex !== -1) {
      reorderedColumn = arrayMove(columnTasks, oldIndex, newIndex);
    } else {
      reorderedColumn = [...columnTasks];
    }

    // Assign sequential positions
    const itemsToReorder: ReorderTasksItem[] = reorderedColumn.map(
      (task, index) => ({
        id: task.id,
        status: finalStatus,
        position: index,
      })
    );

    const fromStatus = originalStatus || activeTask.status;
    const isStatusChanged = fromStatus !== finalStatus;
    const nowIso = new Date().toISOString();

    // Update state (and optimistically record status transition activity for waiting-days accuracy)
    setTasks((current) => {
      const updatedMap = new Map(
        reorderedColumn.map((task, index) => {
          if (task.id === activeTask.id && isStatusChanged) {
            const fromLabel = STATUS_CONFIG[fromStatus]?.label || fromStatus;
            const toLabel = STATUS_CONFIG[finalStatus]?.label || finalStatus;
            const moveActivity = {
              id: `temp-drag-${Date.now()}`,
              task_id: task.id,
              message: `ย้ายจาก ${fromLabel} → ${toLabel}`,
              created_at: nowIso,
            };
            return [
              task.id,
              {
                ...task,
                status: finalStatus,
                position: index,
                updated_at: nowIso,
                activities: [moveActivity, ...(task.activities || [])],
              },
            ];
          }
          return [
            task.id,
            { ...task, status: finalStatus, position: index },
          ];
        })
      );
      return current.map((t) => updatedMap.get(t.id) || t);
    });

    try {
      await reorderTasksAction(
        itemsToReorder,
        isStatusChanged
          ? {
              taskId: activeTask.id,
              fromStatus,
              toStatus: finalStatus,
            }
          : undefined
      );
    } catch (err) {
      console.error("Failed to persist task reorder:", err);
      setTasks(snapshotBeforeDrag);
      toast.error("ไม่สามารถบันทึกลำดับงานได้");
    }
  };

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans">
      {/* Sticky Header with Board & Summary Navigation */}
      <AppHeader
        storageMode={storageMode}
        rightAction={
          <button
            type="button"
            onClick={() => setIsNewTaskOpen(true)}
            className="hidden md:inline-flex min-h-[44px] items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold shadow-sm transition active:scale-95 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>เพิ่มงาน</span>
          </button>
        }
      />

      {/* Main Container */}
      <main className="flex-1 w-full px-4 sm:px-6 lg:px-[24px] py-2.5 sm:py-3 lg:py-4 flex flex-col gap-2 sm:gap-3.5 lg:min-h-0 lg:overflow-hidden">
        {/* Summary Metric Cards (clickable to jump to column/tab) */}
        <div className="shrink-0">
          <SummaryBar
            tasks={tasks}
            onSelectStatus={handleSelectStatusFromStats}
            activeStatus={activeMobileTab}
          />
        </div>

        {/* Category Filter & Search Bar */}
        <div className="shrink-0">
          <FilterBar
            selectedCategory={selectedCategory}
            onSelectCategory={setSelectedCategory}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            categoryCounts={categoryCounts}
          />
        </div>

        {/* Empty State Banner (If 0 tasks) */}
        {tasks.length === 0 && (
          <div className="p-8 sm:p-12 rounded-3xl border border-dashed border-slate-300 dark:border-slate-800 bg-white/60 dark:bg-slate-900/40 text-center max-w-xl mx-auto space-y-4 shadow-sm my-8">
            <div className="w-14 h-14 rounded-2xl bg-blue-50 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400 mx-auto flex items-center justify-center">
              <ClipboardList className="w-7 h-7" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                ยังไม่มีงานในระบบ
              </h3>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                คุณสามารถเพิ่มงานใหม่ หรือคลิกเพื่อนำเข้าชุดงานตัวอย่าง 7 งานเริ่มต้นของอาจารย์เปรม
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={handleSeedData}
                disabled={isSeeding}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 text-white hover:bg-blue-700 font-semibold text-xs sm:text-sm shadow-sm transition disabled:opacity-50 min-h-[44px]"
              >
                {isSeeding ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>กำลังนำเข้า...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>นำเข้าข้อมูลตัวอย่าง (7 งานเริ่มต้น)</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setIsNewTaskOpen(true)}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium text-xs sm:text-sm transition min-h-[44px]"
              >
                <Plus className="w-4 h-4" />
                <span>เพิ่มงานใหม่</span>
              </button>
            </div>
          </div>
        )}

        {/* Desktop Kanban View (≥ 768px) */}
        {tasks.length > 0 && (
          <div className="hidden md:flex flex-1 min-h-0 flex-col">
            <DndContext
              sensors={sensors}
              collisionDetection={closestCorners}
              onDragStart={handleDragStart}
              onDragOver={handleDragOver}
              onDragEnd={handleDragEnd}
            >
              <div className="flex gap-3 w-full flex-1 min-h-0 items-stretch overflow-x-auto lg:overflow-x-hidden pb-1">
                {DESKTOP_COLUMNS.map((status) => {
                  const columnTasks = filteredTasks
                    .filter((t) => t.status === status)
                    .sort((a, b) => a.position - b.position);

                  return (
                    <Column
                      key={status}
                      status={status}
                      tasks={columnTasks}
                      onOpenDetail={handleOpenDetail}
                      onToggleNextStep={handleToggleNextStep}
                      onMoveStatus={handleMoveStatus}
                      defaultCollapsed={status === "done"}
                      expandSignal={expandSignal}
                      isHighlighted={highlightedStatus === status}
                    />
                  );
                })}
              </div>

              {/* Drag Overlay Preview */}
              <DragOverlay dropAnimation={null}>
                {activeDragTask ? (
                  <div className="w-[300px] pointer-events-none rotate-2 scale-105 shadow-2xl opacity-95">
                    <TaskCard
                      task={activeDragTask}
                      onOpenDetail={() => {}}
                      onToggleNextStep={() => {}}
                      onMoveStatus={() => {}}
                      isSortable={false}
                    />
                  </div>
                ) : null}
              </DragOverlay>
            </DndContext>
          </div>
        )}

        {/* Mobile View (< 768px) */}
        {tasks.length > 0 && (
          <div ref={mobileBoardRef} className="block md:hidden space-y-2.5">
            {/* Mobile Tab Selector */}
            <MobileTabs
              activeTab={activeMobileTab}
              onSelectTab={setActiveMobileTab}
              statusCounts={statusCounts}
            />

            {/* List of Tasks for Selected Tab */}
            <div className="space-y-3 pt-0.5 pb-20">
              {filteredTasks
                .filter((t) => t.status === activeMobileTab)
                .sort((a, b) => a.position - b.position)
                .map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    onOpenDetail={handleOpenDetail}
                    onToggleNextStep={handleToggleNextStep}
                    onMoveStatus={handleMoveStatus}
                    isSortable={false}
                  />
                ))}

              {filteredTasks.filter((t) => t.status === activeMobileTab).length === 0 && (
                <div className="py-12 px-4 rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 bg-white/50 dark:bg-slate-900/40 text-center">
                  <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
                    ไม่มีงานในสถานะนี้
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    กดปุ่ม + ด้านล่างเพื่อเพิ่มงานใหม่
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Mobile Floating Action Button (FAB) */}
      <button
        type="button"
        onClick={() => setIsNewTaskOpen(true)}
        aria-label="เพิ่มงานใหม่"
        className="md:hidden fixed bottom-5 right-5 z-40 min-h-[52px] min-w-[52px] rounded-full shadow-2xl flex items-center justify-center gap-2 px-4 py-3 bg-blue-600 text-white hover:bg-blue-700 active:scale-95 transition-all focus:outline-none focus:ring-4 focus:ring-blue-500/30"
      >
        <Plus className="w-5 h-5 stroke-[2.5]" />
        <span className="text-sm font-semibold pr-1">เพิ่มงาน</span>
      </button>

      {/* Task Detail Modal / Sheet */}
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

      {/* New Task Dialog */}
      <NewTaskDialog
        open={isNewTaskOpen}
        onClose={() => setIsNewTaskOpen(false)}
        onCreateTask={handleCreateTask}
      />
    </div>
  );
}

export default Board;
