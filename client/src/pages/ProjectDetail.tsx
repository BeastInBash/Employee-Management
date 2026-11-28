import { enqueueCreate, enqueueUpdate, newTaskId, withOutbox } from "@/lib/outbox";
import { useOutboxList } from "@/hooks/use-outbox-list";
import { PendingMark } from "@/components/tasks/PendingMark";
import type { RawTask } from "@/lib/tasks";
import { TaskDetailDialog } from "@/components/tasks/TaskDetailDialog";
import { MarkdownView } from "@/components/tasks/MarkdownView";
import { MarkdownEditor } from "@/components/tasks/MarkdownEditor";
import { TagInput } from "@/components/tasks/TagInput";
import { TaskTags } from "@/components/tasks/TaskTags";
import { usedTags } from "@/lib/tags";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertTriangle,
  BarChart3,
  CalendarDays,
  ChevronDown,
  Loader2,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
  UserMinus,
  UserPlus,
  UsersRound,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useProjects } from "@/contexts/ProjectContext";
import type {
  Permissions,
  ProjectDetail as ProjectDetailData,
  ProjectPerson,
  ProjectStatus,
  ProjectTask,
  ScopeAccess,
  ScopeRole,
  TeamSummary,
} from "@/contexts/ProjectContext";
import type { TaskPriority, TaskStatus } from "@/contexts/TaskContext";
import { api, errorMessage } from "@/lib/api";
import { toast } from "@/components/ui/sonner";
import { PageHeader } from "@/components/layout/Page";
import { AnimatePresence, LayoutGroup, motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  AttendanceDot,
  ColorSwatch,
  EmptyState,
  PeoplePicker,
  PersonAvatar,
  ProgressMeter,
  ProjectStatusBadge,
  RoleBadge,
} from "@/components/projects/shared";
import {
  formatDate,
  fromDueDateInput,
  priorityColors,
  priorityLabels,
  projectStatusLabels,
  taskStatusDots,
  taskStatusLabels,
} from "@/lib/projectMeta";
import { ProjectFormDialog } from "@/components/projects/ProjectFormDialog";
import { AddPeopleDialog } from "@/components/projects/AddPeopleDialog";
import { usePersistentState } from "@/hooks/use-persistent-state";
import { Reveal } from "@/components/layout/Reveal";

const COLUMNS: TaskStatus[] = ["todo", "in_progress", "review", "completed"];

type DetailResponse = { project: ProjectDetailData; myRole: ScopeAccess; permissions: Permissions };

/** A queued task (lib/outbox) is stored in the API's project-task shape already. */
const asProjectTask = (raw: RawTask) => raw as ProjectTask;

const ProjectDetail = () => {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { updateProject, deleteProject } = useProjects();

  // Cached per project, so reopening one shows its board at once while it refreshes.
  const cacheKey = user && projectId ? `${user.id}:project:${projectId}` : null;
  const [detail, setDetail] = usePersistentState<DetailResponse | null>(cacheKey && `${cacheKey}:detail`, null);
  const [tasks, setTasks] = usePersistentState<ProjectTask[]>(cacheKey && `${cacheKey}:tasks`, []);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const load = useCallback(async () => {
    if (!projectId) return;
    try {
      const [d, t] = await Promise.all([
        api<DetailResponse>(`/projects/${projectId}`),
        api<{ tasks: ProjectTask[] }>(`/projects/${projectId}/tasks`),
      ]);
      setDetail(d);
      // Tasks added here that are still on their way to the server (lib/outbox).
      setTasks(user ? withOutbox(user.id, t.tasks, `project:${projectId}`, asProjectTask) : t.tasks);
      setLoadError(null);
    } catch (e) {
      setLoadError(errorMessage(e));
    }
  }, [projectId, setDetail, setTasks, user]);
  useOutboxList(user?.id, projectId ? `project:${projectId}` : null, setTasks, asProjectTask, () => void load());

  useEffect(() => {
    load();
  }, [load]);

  // Stats on the header are recomputed locally so task edits reflect instantly.
  const stats = useMemo(() => {
    const now = new Date();
    const completed = tasks.filter((t) => t.status === "completed").length;
    return {
      total: tasks.length,
      completed,
      inProgress: tasks.filter((t) => t.status === "in_progress" || t.status === "review").length,
      overdue: tasks.filter((t) => t.status !== "completed" && new Date(t.dueDate) < now).length,
      progress: tasks.length ? Math.round((completed / tasks.length) * 100) : 0,
    };
  }, [tasks]);

  if (loadError) {
    return (
      <EmptyState
        title="This project couldn't be opened"
        body={loadError}
        action={<Button onClick={() => navigate("/projects")}>Back to projects</Button>}
      />
    );
  }

  if (!detail) {
    return (
      <div className="flex justify-center py-24">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const { project, permissions } = detail;
  const me = project.people.find((p) => p.userId === user?.id);

  const setStatus = async (status: ProjectStatus) => {
    const updated = await updateProject(project.id, { status });
    if (updated) setDetail({ ...detail, project: { ...project, status: updated.status } });
  };

  return (
    <Reveal>
      <PageHeader
        back={{ to: "/projects", label: "Projects" }}
        title={
          <span className="flex items-center gap-3">
            <span
              className="h-3 w-3 shrink-0 rounded-full"
              style={{ backgroundColor: project.color ?? "var(--primary)" }}
            />
            <span className="break-words">{project.name}</span>
          </span>
        }
        description={project.description || undefined}
        actions={
          (permissions.canManage || permissions.canDelete) && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label="Project actions">
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {permissions.canManage && (
                  <DropdownMenuItem onClick={() => setIsEditOpen(true)}>
                    <Pencil className="h-4 w-4" />
                    Edit details
                  </DropdownMenuItem>
                )}
                {permissions.canManage && (
                  <DropdownMenuItem onClick={() => navigate(`/reports?scope=project:${project.id}`)}>
                    <BarChart3 className="h-4 w-4" />
                    View report
                  </DropdownMenuItem>
                )}
                {permissions.canDelete && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem className="text-destructive" onClick={() => setIsDeleteOpen(true)}>
                      <Trash2 className="h-4 w-4" />
                      Delete project
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )
        }
      />

      <section className="mb-8 rounded-xl border border-border/80 bg-card">
        <div className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              {permissions.canManage ? (
                <DropdownMenu>
                  <DropdownMenuTrigger className="flex items-center gap-1">
                    <ProjectStatusBadge status={project.status} />
                    <ChevronDown className="h-3 w-3 text-muted-foreground" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent>
                    {(Object.keys(projectStatusLabels) as ProjectStatus[]).map((s) => (
                      <DropdownMenuItem key={s} onClick={() => setStatus(s)}>
                        {projectStatusLabels[s]}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : (
                <ProjectStatusBadge status={project.status} />
              )}
              <RoleBadge role={detail.myRole} />
            </div>
            <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <CalendarDays className="h-3.5 w-3.5" />
                {!project.startDate && !project.dueDate
                  ? "No dates set"
                  : `${formatDate(project.startDate, "Open start")} to ${formatDate(project.dueDate, "no due date")}`}
              </span>
              <span>
                {project.people.length} {project.people.length === 1 ? "person" : "people"}
              </span>
              {project.teams.length > 0 && <span>{project.teams.map((t) => t.name).join(", ")}</span>}
            </p>
          </div>
          <dl className="grid grid-cols-4 gap-6 text-right">
            <HeaderStat label="Tasks" value={stats.total} />
            <HeaderStat label="Done" value={stats.completed} />
            <HeaderStat label="Active" value={stats.inProgress} />
            <HeaderStat label="Overdue" value={stats.overdue} warn={stats.overdue > 0} />
          </dl>
        </div>
        <div className="border-t border-border/70 px-5 py-4">
          <ProgressMeter value={stats.progress} />
        </div>
      </section>

      <Tabs defaultValue="board">
        <TabsList>
          <TabsTrigger value="board">Board</TabsTrigger>
          <TabsTrigger value="people">People ({project.people.length})</TabsTrigger>
          <TabsTrigger value="teams">Teams ({project.teams.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="board" className="mt-5">
          <Board
            projectId={project.id}
            people={project.people}
            tasks={tasks}
            setTasks={setTasks}
            canManage={permissions.canManage}
            myMemberId={me?.id}
          />
        </TabsContent>
        <TabsContent value="people" className="mt-5">
          <PeoplePanel detail={detail} setDetail={setDetail} reload={load} />
        </TabsContent>
        <TabsContent value="teams" className="mt-5">
          <TeamsPanel detail={detail} reload={load} />
        </TabsContent>
      </Tabs>

      <ProjectFormDialog
        open={isEditOpen}
        onOpenChange={setIsEditOpen}
        initial={{
          name: project.name,
          description: project.description ?? "",
          status: project.status,
          color: project.color ?? undefined,
          startDate: project.startDate,
          dueDate: project.dueDate,
        }}
        onSubmit={async ({ name, description, status, color, startDate, dueDate }) => {
          const updated = await updateProject(project.id, {
            name,
            status,
            description: description ?? null,
            color: color ?? null,
            startDate: startDate ?? null,
            dueDate: dueDate ?? null,
          });
          if (updated) {
            setDetail({
              ...detail,
              project: {
                ...project,
                name: updated.name,
                status: updated.status,
                description: updated.description,
                color: updated.color,
                startDate: updated.startDate,
                dueDate: updated.dueDate,
              },
            });
          }
          return !!updated;
        }}
      />

      <AlertDialog open={isDeleteOpen} onOpenChange={setIsDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{project.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              The project and its member list will be removed. Its {tasks.length} task{tasks.length === 1 ? "" : "s"}{" "}
              stay on each person's task list, just without a project.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              disabled={isDeleting}
              onClick={async (e) => {
                e.preventDefault();
                setIsDeleting(true);
                const ok = await deleteProject(project.id);
                setIsDeleting(false);
                if (ok) navigate("/projects");
              }}
            >
              {isDeleting && <Loader2 className="h-4 w-4 animate-spin" />}
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Reveal>
  );
};

const HeaderStat = ({ label, value, warn }: { label: string; value: number; warn?: boolean }) => (
  <div>
    <dd className={`text-xl font-semibold tracking-tight tabular-nums ${warn ? "text-destructive" : ""}`}>{value}</dd>
    <dt className="text-xs text-muted-foreground">{label}</dt>
  </div>
);

// ─── board ──────────────────────────────────────────────────────────────────

const Board = ({
  projectId,
  people,
  tasks,
  setTasks,
  canManage,
  myMemberId,
}: {
  projectId: string;
  people: ProjectPerson[];
  tasks: ProjectTask[];
  setTasks: React.Dispatch<React.SetStateAction<ProjectTask[]>>;
  canManage: boolean;
  myMemberId: string | undefined;
}) => {
  const { user } = useAuth();
  const [assigneeFilter, setAssigneeFilter] = useState<string>("all");
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [taskToDelete, setTaskToDelete] = useState<ProjectTask | null>(null);
  // The task whose details are open; read from `tasks` so status changes show at once.
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const openTask = openTaskId ? tasks.find((t) => t.id === openTaskId) : undefined;

  const visible = tasks.filter((t) =>
    assigneeFilter === "all"
      ? true
      : assigneeFilter === "me"
        ? t.memberId === myMemberId
        : t.memberId === assigneeFilter,
  );

  const canEdit = (t: ProjectTask) => canManage || t.memberId === myMemberId;

  const changeStatus = async (task: ProjectTask, status: TaskStatus) => {
    // Not on the server yet: the change waits behind it in the outbox.
    const queued = user ? enqueueUpdate(user.id, task.id, { status }) : null;
    if (queued) {
      setTasks((prev) => prev.map((t) => (t.id === task.id ? asProjectTask(queued) : t)));
      return;
    }
    setBusyTaskId(task.id);
    try {
      const updated = await api<Omit<ProjectTask, "assignee">>(`/tasks/${task.id}`, {
        method: "PATCH",
        body: { status },
      });
      setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, ...updated, assignee: t.assignee } : t)));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusyTaskId(null);
    }
  };

  const remove = async () => {
    if (!taskToDelete) return;
    setBusyTaskId(taskToDelete.id);
    try {
      await api(`/tasks/${taskToDelete.id}`, { method: "DELETE" });
      setTasks((prev) => prev.filter((t) => t.id !== taskToDelete.id));
      toast.success("Task deleted");
      setTaskToDelete(null);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusyTaskId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Select value={assigneeFilter} onValueChange={setAssigneeFilter}>
          <SelectTrigger className="w-52 bg-card">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Everyone</SelectItem>
            {myMemberId && <SelectItem value="me">Assigned to me</SelectItem>}
            {people.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {(canManage || myMemberId) && (
          <Button className="ml-auto" onClick={() => setIsAddOpen(true)} disabled={people.length === 0}>
            <Plus className="h-4 w-4" />
            Add task
          </Button>
        )}
      </div>

      {people.length === 0 ? (
        <EmptyState
          title="No one is on this project yet"
          body="Add people or assign a team from the People and Teams tabs, then start assigning work."
        />
      ) : (
        <LayoutGroup>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            {COLUMNS.map((status) => {
              const column = visible.filter((t) => t.status === status);
              return (
                <div key={status} className="flex min-h-48 flex-col rounded-xl bg-surface p-2 ring-1 ring-border/70">
                  <div className="flex items-center justify-between px-2 pb-2 pt-1">
                    <span className="flex items-center gap-2 text-sm font-medium">
                      <span className={`h-2 w-2 rounded-full ${taskStatusDots[status]}`} />
                      {taskStatusLabels[status]}
                    </span>
                    <span className="text-xs tabular-nums text-muted-foreground">{column.length}</span>
                  </div>
                  <div className="flex-1 space-y-2">
                    {column.length === 0 && (
                      <p className="py-8 text-center text-xs text-muted-foreground">Nothing here</p>
                    )}
                    <AnimatePresence initial={false}>
                      {column.map((t) => (
                        // A status change re-parents the card; layoutId lets it glide to its new column.
                        <motion.div
                          key={t.id}
                          layoutId={t.id}
                          layout="position"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0, transition: { duration: 0.12 } }}
                          transition={{ type: "spring", duration: 0.45, bounce: 0.12 }}
                        >
                          <BoardCard
                            task={t}
                            canEdit={canEdit(t)}
                            canDelete={canManage}
                            isBusy={busyTaskId === t.id}
                            onStatus={(s) => changeStatus(t, s)}
                            onDelete={() => setTaskToDelete(t)}
                            onOpen={() => setOpenTaskId(t.id)}
                          />
                        </motion.div>
                      ))}
                    </AnimatePresence>
                  </div>
                </div>
              );
            })}
          </div>
        </LayoutGroup>
      )}

      <TaskDetailDialog
        task={openTask ?? null}
        onOpenChange={(o) => !o && setOpenTaskId(null)}
        canChangeStatus={!!openTask && canEdit(openTask)}
        busy={!!openTask && busyTaskId === openTask.id}
        onStatus={(s) => openTask && void changeStatus(openTask, s)}
        {...(openTask &&
          canManage && {
            onDelete: () => {
              setOpenTaskId(null);
              setTaskToDelete(openTask);
            },
          })}
      />

      <AddTaskDialog
        open={isAddOpen}
        onOpenChange={setIsAddOpen}
        projectId={projectId}
        people={people}
        canAssignOthers={canManage}
        myMemberId={myMemberId}
        tagSuggestions={usedTags(tasks)}
        onCreated={(task) => setTasks((prev) => [task, ...prev])}
      />

      <AlertDialog open={!!taskToDelete} onOpenChange={(o) => !o && setTaskToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this task?</AlertDialogTitle>
            <AlertDialogDescription>“{taskToDelete?.title}” will be permanently removed.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              disabled={!!busyTaskId}
              onClick={(e) => {
                e.preventDefault();
                remove();
              }}
            >
              {busyTaskId && <Loader2 className="h-4 w-4 animate-spin" />}
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

const BoardCard = ({
  task,
  canEdit,
  canDelete,
  isBusy,
  onStatus,
  onDelete,
  onOpen,
}: {
  task: ProjectTask;
  canEdit: boolean;
  canDelete: boolean;
  isBusy: boolean;
  onStatus: (s: TaskStatus) => void;
  onDelete: () => void;
  onOpen: () => void;
}) => {
  const overdue = task.status !== "completed" && new Date(task.dueDate) < new Date();
  return (
    // A click (or Enter) anywhere but its own menu or links opens the details.
    <div
      tabIndex={0}
      role="group"
      aria-label={`${task.title}. Press Enter for details.`}
      aria-haspopup="dialog"
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("a, button, [role='menuitem'], [role='menu']")) return;
        onOpen();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" && e.target === e.currentTarget) {
          e.preventDefault();
          onOpen();
        }
      }}
      className="cursor-pointer space-y-2.5 rounded-lg border border-border/70 bg-card p-3 shadow-[0_1px_2px_rgb(78_34_15/0.04)] outline-none transition-shadow duration-150 hover:shadow-[0_4px_14px_-6px_rgb(78_34_15/0.22)] focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="flex items-start justify-between gap-2">
        <p
          className={`text-sm leading-snug ${task.status === "completed" ? "line-through text-muted-foreground" : ""}`}
        >
          {task.title}
        </p>
        {(canEdit || canDelete) && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6 shrink-0"
                disabled={isBusy}
                aria-label="Task actions"
              >
                {isBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <MoreHorizontal className="h-3 w-3" />}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {canEdit &&
                COLUMNS.filter((s) => s !== task.status).map((s) => (
                  <DropdownMenuItem key={s} onClick={() => onStatus(s)}>
                    <span className={`h-2 w-2 rounded-full ${taskStatusDots[s]}`} />
                    Move to {taskStatusLabels[s]}
                  </DropdownMenuItem>
                ))}
              {canDelete && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem className="text-destructive" onClick={onDelete}>
                    <Trash2 className="h-4 w-4" />
                    Delete
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {task.description && <MarkdownView text={task.description} compact />}
      <TaskTags tags={task.tags} />
      {task.pending && <PendingMark />}
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 min-w-0">
          <PersonAvatar person={task.assignee} className="h-6 w-6 text-[9px]" />
          <span className="truncate text-xs">{task.assignee.name}</span>
        </span>
        <Badge className={`${priorityColors[task.priority]} font-medium`}>{priorityLabels[task.priority]}</Badge>
      </div>
      <div className={`flex items-center gap-1.5 text-xs ${overdue ? "text-destructive" : "text-muted-foreground"}`}>
        {overdue ? <AlertTriangle className="h-3.5 w-3.5" /> : <CalendarDays className="h-3.5 w-3.5" />}
        {overdue ? "Overdue since " : "Due "}
        {formatDate(task.dueDate)}
      </div>
    </div>
  );
};

const AddTaskDialog = ({
  open,
  onOpenChange,
  projectId,
  people,
  canAssignOthers,
  myMemberId,
  tagSuggestions,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  projectId: string;
  people: ProjectPerson[];
  canAssignOthers: boolean;
  myMemberId: string | undefined;
  tagSuggestions: string[];
  onCreated: (t: ProjectTask) => void;
}) => {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [dueDate, setDueDate] = useState("");
  const { user } = useAuth();
  const [assignee, setAssignee] = useState<string[]>([]);
  const [tags, setTags] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;
    setTitle("");
    setDescription("");
    setPriority("medium");
    setDueDate("");
    setTags([]);
    setAssignee(myMemberId ? [myMemberId] : []);
  }, [open, myMemberId]);

  const assigneeId = canAssignOthers ? assignee[0] : myMemberId;
  const valid = title.trim().length >= 3 && description.trim().length >= 10 && !!dueDate && !!assigneeId;

  /**
   * Shows the task on the board at once and sends it in the background
   * (lib/outbox): nobody waits on the server. A task you give yourself also
   * shows on your own lists (scope "own") until it syncs.
   */
  const submit = () => {
    if (!user || !assigneeId) return;
    const person = people.find((p) => p.id === assigneeId);
    const due = fromDueDateInput(dueDate);
    const raw = enqueueCreate(user.id, {
      snapshot: {
        id: newTaskId(),
        title: title.trim(),
        description: description.trim(),
        status: "todo",
        priority,
        dueDate: due,
        memberId: assigneeId,
        projectId,
        createdAt: new Date().toISOString(),
        completedAt: null,
        tags,
        createdBy: { id: user.id, name: user.name },
        assignee: person
          ? { id: person.id, userId: person.userId, name: person.name, email: person.email, jobTitle: person.jobTitle }
          : { id: assigneeId, userId: user.id, name: user.name, email: user.email, jobTitle: "" },
      },
      body: {
        title: title.trim(),
        description: description.trim(),
        priority,
        dueDate: due,
        memberId: assigneeId,
        ...(tags.length && { tags }),
      },
      path: `/projects/${projectId}/tasks`,
      unwrap: "task",
      scopes: [`project:${projectId}`, ...(assigneeId === myMemberId ? ["own"] : [])],
    });
    onCreated(asProjectTask(raw));
    toast.success("Task added");
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add task</DialogTitle>
          <DialogDescription>
            {canAssignOthers ? "Assign work to anyone on this project." : "Add a task for yourself on this project."}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-2">
            <Label htmlFor="task-title">Title</Label>
            <Input id="task-title" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
          </div>
          <div className="space-y-2">
            <Label htmlFor="task-description">Description</Label>
            <MarkdownEditor id="task-description" value={description} onChange={setDescription} />
            {description.length > 0 && description.trim().length < 10 && (
              <p className="text-xs text-muted-foreground">At least 10 characters.</p>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Priority</Label>
              <Select value={priority} onValueChange={(v) => setPriority(v as TaskPriority)}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(priorityLabels) as TaskPriority[]).map((p) => (
                    <SelectItem key={p} value={p}>
                      {priorityLabels[p]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="task-due">Due date</Label>
              <Input id="task-due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="project-task-tags">Tags</Label>
            <TagInput id="project-task-tags" value={tags} onChange={setTags} suggestions={tagSuggestions} />
          </div>
          {canAssignOthers && (
            <div className="space-y-2">
              <Label>Assignee</Label>
              <PeoplePicker
                people={people}
                value={assignee}
                onChange={setAssignee}
                single
                placeholder="Choose someone"
              />
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={!valid}>
            Add task
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

// ─── people ─────────────────────────────────────────────────────────────────

const PeoplePanel = ({
  detail,
  setDetail,
  reload,
}: {
  detail: DetailResponse;
  setDetail: (d: DetailResponse) => void;
  reload: () => Promise<void>;
}) => {
  const { project, permissions } = detail;
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const setRole = async (person: ProjectPerson, role: ScopeRole) => {
    setBusyId(person.id);
    try {
      await api(`/projects/${project.id}/members/${person.id}`, { method: "PATCH", body: { role } });
      setDetail({
        ...detail,
        project: {
          ...project,
          people: project.people.map((p) => (p.id === person.id ? { ...p, projectRole: role } : p)),
        },
      });
      toast.success(role === "lead" ? `${person.name} now leads this project` : `${person.name} is no longer a lead`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (person: ProjectPerson) => {
    setBusyId(person.id);
    try {
      await api(`/projects/${project.id}/members/${person.id}`, { method: "DELETE" });
      // People who are also on an assigned team stay, just without a direct seat.
      setDetail({
        ...detail,
        project: {
          ...project,
          people: project.people.flatMap((p) =>
            p.id !== person.id ? [p] : p.viaTeams.length ? [{ ...p, projectRole: null }] : [],
          ),
        },
      });
      toast.success(`${person.name} removed`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusyId(null);
    }
  };

  const sorted = [...project.people].sort((a, b) => {
    const rank = (p: ProjectPerson) => (p.projectRole === "lead" ? 0 : p.projectRole === "member" ? 1 : 2);
    return rank(a) - rank(b) || a.name.localeCompare(b.name);
  });

  return (
    <div className="space-y-4">
      {permissions.canManage && (
        <div className="flex justify-end">
          <Button onClick={() => setIsAddOpen(true)}>
            <UserPlus className="h-4 w-4" />
            Add people
          </Button>
        </div>
      )}
      {sorted.length === 0 ? (
        <EmptyState title="No one here yet" body="Add people directly, or assign a whole team from the Teams tab." />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border/80 bg-card">
          <table className="w-full text-sm">
            <thead className="border-b border-border/70 bg-surface text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 text-left font-medium">Person</th>
                <th className="px-4 py-2.5 text-left font-medium">Role</th>
                <th className="px-4 py-2.5 text-left font-medium">Today</th>
                <th className="min-w-40 px-4 py-2.5 text-left font-medium">Project tasks</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {sorted.map((p) => {
                const canRemove =
                  permissions.canManage &&
                  p.projectRole !== null &&
                  (p.projectRole !== "lead" || permissions.canAssignLeads);
                const showMenu = canRemove || (permissions.canAssignLeads && p.projectRole !== null);
                return (
                  <tr key={p.id}>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <PersonAvatar person={p} />
                        <div className="min-w-0">
                          <div className="truncate">{p.name}</div>
                          <div className="text-xs text-muted-foreground truncate">{p.jobTitle}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1">
                        {p.projectRole === "lead" ? (
                          <RoleBadge role="lead" />
                        ) : p.projectRole === "member" ? (
                          <span className="text-xs">Member</span>
                        ) : null}
                        {p.viaTeams.length > 0 && (
                          <span className="text-xs text-muted-foreground">via {p.viaTeams.join(", ")}</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <AttendanceDot status={p.todayAttendance} showLabel />
                    </td>
                    <td className="px-4 py-3">
                      <ProgressMeter value={p.stats.progress} />
                      <div className="text-[11px] text-muted-foreground mt-1">
                        {p.stats.completed}/{p.stats.total} done
                        {p.stats.overdue > 0 && <span className="text-destructive"> · {p.stats.overdue} overdue</span>}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {showMenu && (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              disabled={busyId === p.id}
                              aria-label={`Manage ${p.name}`}
                            >
                              {busyId === p.id ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <MoreHorizontal className="h-4 w-4" />
                              )}
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            {permissions.canAssignLeads && p.projectRole === "member" && (
                              <DropdownMenuItem onClick={() => setRole(p, "lead")}>Make project lead</DropdownMenuItem>
                            )}
                            {permissions.canAssignLeads && p.projectRole === "lead" && (
                              <DropdownMenuItem onClick={() => setRole(p, "member")}>Remove lead role</DropdownMenuItem>
                            )}
                            {canRemove && (
                              <DropdownMenuItem className="text-destructive" onClick={() => remove(p)}>
                                <UserMinus className="h-4 w-4" />
                                Remove from project
                              </DropdownMenuItem>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <AddPeopleDialog
        open={isAddOpen}
        onOpenChange={setIsAddOpen}
        projectId={project.id}
        workspaceId={project.workspaceId}
        existing={project.people.filter((p) => p.projectRole !== null).map((p) => p.id)}
        canAssignLeads={permissions.canAssignLeads}
        onDone={reload}
      />
    </div>
  );
};

// ─── teams ──────────────────────────────────────────────────────────────────

const TeamsPanel = ({ detail, reload }: { detail: DetailResponse; reload: () => Promise<void> }) => {
  const { project, permissions } = detail;
  const [available, setAvailable] = useState<TeamSummary[]>([]);
  const [pick, setPick] = useState<string>("");
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (!permissions.canManage) return;
    api<{ teams: TeamSummary[] }>("/teams", { query: { workspaceId: project.workspaceId } })
      .then((d) => setAvailable(d.teams))
      .catch(() => setAvailable([]));
  }, [permissions.canManage, project.workspaceId]);

  const assigned = new Set(project.teams.map((t) => t.id));
  const options = available.filter((t) => !assigned.has(t.id));

  const assign = async () => {
    if (!pick) return;
    setBusy(pick);
    try {
      await api(`/projects/${project.id}/teams`, { method: "POST", body: { teamId: pick } });
      toast.success("Team assigned");
      setPick("");
      await reload();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const unassign = async (teamId: string) => {
    setBusy(teamId);
    try {
      await api(`/projects/${project.id}/teams/${teamId}`, { method: "DELETE" });
      toast.success("Team unassigned");
      await reload();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      {permissions.canManage && (
        <div className="flex flex-wrap items-center gap-2 justify-end">
          <Select value={pick} onValueChange={setPick} disabled={options.length === 0}>
            <SelectTrigger className="w-56">
              <SelectValue placeholder={options.length ? "Choose a team" : "No other teams"} />
            </SelectTrigger>
            <SelectContent>
              {options.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name} ({t.memberCount})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button onClick={assign} disabled={!pick || !!busy}>
            {busy === pick && pick ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            Assign team
          </Button>
        </div>
      )}
      {project.teams.length === 0 ? (
        <EmptyState
          title="No teams assigned"
          body="Assigning a team gives everyone on it access to this project and lets leads assign them work."
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {project.teams.map((t) => (
            <div key={t.id} className="flex items-center gap-3 rounded-xl border border-border/80 bg-card p-4">
              <ColorSwatch color={t.color} className="h-9 w-9" />
              <Link to={`/teams/${t.id}`} className="min-w-0 flex-1 hover:text-primary">
                <div className="truncate">{t.name}</div>
                <div className="text-xs text-muted-foreground flex items-center gap-1">
                  <UsersRound className="h-3 w-3" />
                  {t.memberCount} {t.memberCount === 1 ? "person" : "people"}
                </div>
              </Link>
              {permissions.canManage && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Unassign ${t.name}`}
                  disabled={busy === t.id}
                  onClick={() => unassign(t.id)}
                >
                  {busy === t.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default ProjectDetail;
