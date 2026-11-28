import { usedTags } from "@/lib/tags";
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { CalendarDays, Columns3, Plus } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useTasks } from "@/contexts/TaskContext";
import type { Task } from "@/contexts/TaskContext";
import { useLiveTasks } from "@/hooks/use-live-tasks";
import { PageHeader } from "@/components/layout/Page";
import { TaskBoard } from "@/components/tasks/TaskBoard";
import { TaskCalendar } from "@/components/tasks/TaskCalendar";
import { TaskDetailDialog } from "@/components/tasks/TaskDetailDialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TaskFormDialog } from "@/components/tasks/TaskFormDialog";
import { TaskWindowPill } from "@/components/tasks/TaskWindowPill";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { greeting } from "@/lib/projectMeta";

type View = "calendar" | "board";
const VIEW_KEY = "wz-my-tasks-view";

const readView = (): View => {
  try {
    return localStorage.getItem(VIEW_KEY) === "board" ? "board" : "calendar";
  } catch {
    return "calendar";
  }
};

/**
 * A member's own tasks ("/todos/:userId"): a calendar of what was assigned each
 * day (the default) or the status board. Admins are sent to their dashboard.
 */
const TaskDetails = () => {
  const { memberId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { addTask, updateTask, taskWindow, refreshTaskWindow } = useTasks();

  // Stays current on its own: tasks an admin or lead assigns show up without a refresh.
  const { tasks: liveTasks, setTasks } = useLiveTasks(memberId);
  const tasks = liveTasks ?? [];
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);
  const [view, setView] = useState<View>(readView);
  // The calendar's details dialog (the board has its own).
  const [openId, setOpenId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const changeView = (v: string) => {
    const next: View = v === "board" ? "board" : "calendar";
    setView(next);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {
      // Private mode or storage blocked: the choice just isn't remembered.
    }
  };

  useEffect(() => {
    if (user && user.role !== "member") navigate("/dashboard", { replace: true });
  }, [user, navigate]);

  if (!user) return null;

  // Submissions are open unless the workspace restricts them to set hours.
  const restricted = !!taskWindow?.enabled;
  const closed = restricted && !taskWindow.open;
  const isOwnBoard = String(user.id) === String(memberId);

  const openAdd = () => {
    // Open at once from the window we already have (waiting on the API here made
    // the button look dead on a slow response), then re-check in the background
    // and close the form if submissions closed while the page sat open.
    setEditing(null);
    setIsFormOpen(true);
    void refreshTaskWindow().then((current) => {
      if (!current?.enabled || current.open) return;
      setIsFormOpen(false);
      toast.error(`Task submissions are closed. They open ${current.label}.`);
    });
  };

  const open = tasks.filter((t) => t.status !== "completed").length;
  const opened = openId ? (tasks.find((t) => t.id === openId) ?? null) : null;

  const changeStatus = async (task: Task, status: Task["status"]) => {
    setBusyId(task.id);
    try {
      const updated = await updateTask(task.id, { status });
      if (updated) setTasks((prev) => prev.map((t) => (t.id === task.id ? updated : t)));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Tabs value={view} onValueChange={changeView} className="gap-0">
      <PageHeader
        title={`${greeting()}, ${user.name.split(" ")[0]}`}
        description={
          tasks.length === 0
            ? "Add what you're working on today. Finishing all of today's tasks marks you present."
            : open === 0
              ? "Everything is done. Nice work."
              : `${open} ${open === 1 ? "task" : "tasks"} still open. Finishing all of today's tasks marks you present.`
        }
        actions={
          <>
            <TabsList aria-label="View">
              <TabsTrigger value="calendar">
                <CalendarDays className="h-4 w-4" />
                Calendar
              </TabsTrigger>
              <TabsTrigger value="board">
                <Columns3 className="h-4 w-4" />
                Board
              </TabsTrigger>
            </TabsList>
            {taskWindow && <TaskWindowPill taskWindow={taskWindow} />}
            {isOwnBoard && (
              <Button
                onClick={openAdd}
                disabled={closed}
                title={closed ? `Your admin limited task submissions to ${taskWindow?.label}` : undefined}
              >
                <Plus className="h-4 w-4" />
                Add task
              </Button>
            )}
          </>
        }
      />

      <TabsContent value="calendar">
        <TaskCalendar tasks={tasks} viewerId={String(user.id)} onOpen={(t) => setOpenId(t.id)} />
        <TaskDetailDialog
          task={opened}
          onOpenChange={(o) => !o && setOpenId(null)}
          canChangeStatus={isOwnBoard}
          busy={!!opened && busyId === opened.id}
          onStatus={(s) => opened && changeStatus(opened, s)}
          {...(isOwnBoard && {
            onEdit: () => {
              setOpenId(null);
              setEditing(opened);
              setIsFormOpen(true);
            },
          })}
        />
      </TabsContent>

      <TabsContent value="board">
        <TaskBoard
          tasks={tasks}
          canManage={() => isOwnBoard}
          canDelete={false}
          onStatusChange={changeStatus}
          onEdit={(task) => {
            setEditing(task);
            setIsFormOpen(true);
          }}
          onDelete={() => {}}
          {...(isOwnBoard && { onAdd: openAdd })}
          addDisabled={closed}
        />
      </TabsContent>

      <TaskFormDialog
        open={isFormOpen}
        onOpenChange={setIsFormOpen}
        task={editing}
        tagSuggestions={usedTags(tasks)}
        description={
          editing ? undefined : restricted ? `Submissions for your workspace are open ${taskWindow?.label}.` : undefined
        }
        onSubmit={async (values) => {
          if (editing) {
            const updated = await updateTask(editing.id, values);
            if (updated) setTasks((prev) => prev.map((t) => (t.id === editing.id ? updated : t)));
            return !!updated;
          }
          if (!memberId) return false;
          const created = await addTask({ ...values, memberId });
          if (created) setTasks((prev) => [...prev, created]);
          return !!created;
        }}
      />
    </Tabs>
  );
};

export default TaskDetails;
