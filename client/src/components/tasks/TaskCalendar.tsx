import { useMemo, useState } from "react";
import {
  addMonths,
  differenceInMinutes,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isPast,
  isSameMonth,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import { motion } from "framer-motion";
import { AlertTriangle, CalendarCheck2, ChevronLeft, ChevronRight, Hourglass, Timer, UserRound } from "lucide-react";
import type { Task } from "@/contexts/TaskContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/layout/Page";
import { Reveal } from "@/components/layout/Reveal";
import {
  STATUS_ORDER,
  priorityColors,
  priorityLabels,
  taskStatusColors,
  taskStatusDots,
  taskStatusLabels,
} from "@/lib/projectMeta";
import { cn } from "@/lib/utils";
import { PendingMark } from "./PendingMark";
import { TaskTags } from "./TaskTags";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const dayKey = (d: Date) => format(d, "yyyy-MM-dd");
const time = (d: Date) => format(d, "h:mm a");

/** "under a minute", "45m", "3h 20m", "2d 4h". */
const formatDuration = (minutes: number) => {
  if (minutes < 1) return "under a minute";
  if (minutes < 60) return `${minutes}m`;
  const h = Math.floor(minutes / 60);
  if (h < 24) return minutes % 60 ? `${h}h ${minutes % 60}m` : `${h}h`;
  const d = Math.floor(h / 24);
  return h % 24 ? `${d}d ${h % 24}h` : `${d}d`;
};

/** "same day" when the second date is on the first's day, otherwise the date too. */
const stamp = (d: Date, from: Date) => (dayKey(d) === dayKey(from) ? time(d) : format(d, "d MMM, h:mm a"));

/**
 * A member's tasks by the day they were assigned: a month calendar (each day
 * shows how many tasks it got and how many are done), and for the picked day,
 * every task with who assigned it, when, when it was finished and how long it took.
 */
export const TaskCalendar = ({
  tasks,
  viewerId,
  onOpen,
}: {
  tasks: Task[];
  /** The signed-in user, so their own tasks say "You". */
  viewerId: string;
  onOpen: (task: Task) => void;
}) => {
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [selected, setSelected] = useState(() => dayKey(new Date()));
  const today = dayKey(new Date());

  const byDay = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const t of tasks) {
      const k = dayKey(t.createdAt);
      map.set(k, [...(map.get(k) ?? []), t]);
    }
    for (const list of map.values()) list.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    return map;
  }, [tasks]);

  const days = eachDayOfInterval({
    start: startOfWeek(month, { weekStartsOn: 1 }),
    end: endOfWeek(endOfMonth(month), { weekStartsOn: 1 }),
  });

  const monthTasks = tasks.filter((t) => isSameMonth(t.createdAt, month));
  const monthDone = monthTasks.filter((t) => t.status === "completed").length;

  const pick = (d: Date) => {
    setSelected(dayKey(d));
    if (!isSameMonth(d, month)) setMonth(startOfMonth(d));
  };

  const dayTasks = byDay.get(selected) ?? [];
  const selectedDate = new Date(`${selected}T00:00:00`);

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <Panel className="p-4 sm:p-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg">{format(month, "MMMM yyyy")}</h2>
            <p className="text-sm text-muted-foreground">
              {monthTasks.length === 0
                ? "No tasks assigned this month"
                : `${monthTasks.length} ${monthTasks.length === 1 ? "task" : "tasks"} assigned · ${monthDone} done`}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setMonth(startOfMonth(new Date()));
                setSelected(today);
              }}
            >
              Today
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Previous month"
              onClick={() => setMonth((m) => addMonths(m, -1))}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Next month"
              onClick={() => setMonth((m) => addMonths(m, 1))}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1.5 pb-1.5 text-center text-xs text-muted-foreground" aria-hidden>
          {WEEKDAYS.map((d) => (
            <span key={d}>
              <span className="sm:hidden">{d[0]}</span>
              <span className="hidden sm:inline">{d}</span>
            </span>
          ))}
        </div>
        <div role="grid" aria-label={format(month, "MMMM yyyy")} className="grid grid-cols-7 gap-1.5">
          {days.map((d) => {
            const key = dayKey(d);
            const list = byDay.get(key) ?? [];
            const done = list.filter((t) => t.status === "completed").length;
            const inMonth = isSameMonth(d, month);
            const isSelected = key === selected;
            const isToday = key === today;
            return (
              <button
                key={key}
                type="button"
                role="gridcell"
                aria-selected={isSelected}
                aria-label={`${format(d, "EEEE d MMMM")}: ${list.length ? `${list.length} assigned, ${done} done` : "no tasks"}`}
                onClick={() => pick(d)}
                className={cn(
                  "relative flex aspect-square min-h-11 flex-col items-stretch justify-between rounded-lg p-1.5 text-left transition-colors sm:aspect-[1/0.9] sm:p-2",
                  "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                  isSelected
                    ? "text-primary-foreground"
                    : list.length
                      ? "bg-surface hover:bg-accent"
                      : "hover:bg-surface",
                  !inMonth && !isSelected && "opacity-40",
                )}
              >
                {isSelected && (
                  <motion.span
                    layoutId="task-calendar-selected"
                    className="absolute inset-0 rounded-lg bg-primary shadow-[0_6px_16px_-8px_rgb(78_34_15/0.5)]"
                    transition={{ type: "spring", duration: 0.35, bounce: 0.12 }}
                  />
                )}
                <span
                  className={cn(
                    "relative flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium tabular-nums sm:text-sm",
                    isToday && !isSelected && "ring-[1.5px] ring-primary text-primary",
                  )}
                >
                  {format(d, "d")}
                </span>
                {list.length > 0 && <DayMeter total={list.length} done={done} inverted={isSelected} />}
              </button>
            );
          })}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="h-1.5 w-4 rounded-full bg-sage" /> Done
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-1.5 w-4 rounded-full bg-border" /> Still open
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-full ring-[1.5px] ring-primary" /> Today
          </span>
        </div>
      </Panel>

      <Panel className="flex min-h-[320px] flex-col">
        <Reveal key={selected} className="flex flex-1 flex-col">
          <div className="border-b border-border/70 px-5 py-4">
            <h2 className="text-lg">{format(selectedDate, "EEEE, d MMMM")}</h2>
            <DaySummary tasks={dayTasks} />
          </div>
          {dayTasks.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 py-10 text-center">
              <CalendarCheck2 className="h-8 w-8 text-muted-foreground/60" />
              <p className="text-sm text-muted-foreground">
                {selected > today ? "This day hasn't come yet." : "No tasks were assigned on this day."}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-border/70 overflow-y-auto lg:max-h-[640px]">
              {dayTasks.map((t) => (
                <li key={t.id}>
                  <DayTask task={t} viewerId={viewerId} onOpen={() => onOpen(t)} />
                </li>
              ))}
            </ul>
          )}
        </Reveal>
      </Panel>
    </div>
  );
};

/** A day's share of finished tasks, as a short bar plus the count. */
const DayMeter = ({ total, done, inverted }: { total: number; done: number; inverted: boolean }) => (
  <span className="relative flex items-center gap-1.5">
    <span className={cn("h-1 flex-1 overflow-hidden rounded-full", inverted ? "bg-white/30" : "bg-border")}>
      <span
        className={cn("block h-full rounded-full", inverted ? "bg-white" : "bg-sage")}
        style={{ width: `${(done / total) * 100}%` }}
      />
    </span>
    <span className={cn("text-[10px] font-medium tabular-nums sm:text-[11px]", !inverted && "text-muted-foreground")}>
      {total}
    </span>
  </span>
);

const DaySummary = ({ tasks }: { tasks: Task[] }) => {
  if (!tasks.length) return <p className="text-sm text-muted-foreground">Nothing assigned</p>;
  const done = tasks.filter((t) => t.status === "completed" && t.completedAt);
  const avg = done.length
    ? Math.round(done.reduce((s, t) => s + differenceInMinutes(t.completedAt!, t.createdAt), 0) / done.length)
    : null;
  const counts = STATUS_ORDER.map((s) => [s, tasks.filter((t) => t.status === s).length] as const).filter(([, n]) => n);
  return (
    <div className="mt-1 space-y-2">
      <p className="text-sm text-muted-foreground">
        {tasks.length} {tasks.length === 1 ? "task" : "tasks"} · {done.length} done
        {avg !== null && ` · ${formatDuration(avg)} on average to finish`}
      </p>
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {counts.map(([s, n]) => (
          <span key={s} className="flex items-center gap-1.5">
            <span className={cn("h-1.5 w-1.5 rounded-full", taskStatusDots[s])} />
            {n} {taskStatusLabels[s].toLowerCase()}
          </span>
        ))}
      </div>
    </div>
  );
};

const DayTask = ({ task, viewerId, onOpen }: { task: Task; viewerId: string; onOpen: () => void }) => {
  const done = task.status === "completed";
  const overdue = !done && isPast(task.dueDate);
  const assignedBy = task.createdBy ? (task.createdBy.id === viewerId ? "You" : task.createdBy.name) : "Not recorded";
  const took = done && task.completedAt ? differenceInMinutes(task.completedAt, task.createdAt) : null;
  const openFor = !done ? differenceInMinutes(new Date(), task.createdAt) : null;

  return (
    <button
      type="button"
      onClick={onOpen}
      className="block w-full px-5 py-4 text-left transition-colors hover:bg-surface/70 focus-visible:bg-surface focus-visible:outline-none"
    >
      <div className="flex items-start justify-between gap-3">
        <p className={cn("min-w-0 font-medium leading-snug", done && "text-muted-foreground line-through")}>
          {task.title}
        </p>
        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">Assigned {time(task.createdAt)}</span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <Badge className={cn("font-medium", taskStatusColors[task.status])}>{taskStatusLabels[task.status]}</Badge>
        <Badge className={cn("font-medium", priorityColors[task.priority])}>{priorityLabels[task.priority]}</Badge>
        {task.project && (
          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: task.project.color ?? "var(--primary)" }}
            />
            {task.project.name}
          </span>
        )}
        {task.pending && <PendingMark />}
      </div>
      {!!task.tags?.length && <TaskTags tags={task.tags} className="mt-2" />}
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
        <Fact icon={UserRound} label="Assigned by">
          {assignedBy}
        </Fact>
        <Fact icon={CalendarCheck2} label="Completed">
          {done && task.completedAt ? stamp(task.completedAt, task.createdAt) : "Not yet"}
        </Fact>
        <Fact icon={overdue ? AlertTriangle : Hourglass} label="Due" tone={overdue ? "text-destructive" : undefined}>
          {overdue ? `Overdue, ${stamp(task.dueDate, task.createdAt)}` : stamp(task.dueDate, task.createdAt)}
        </Fact>
        <Fact icon={Timer} label={took !== null ? "Time taken" : "Open for"}>
          {took !== null ? formatDuration(took) : formatDuration(Math.max(0, openFor ?? 0))}
        </Fact>
      </dl>
    </button>
  );
};

const Fact = ({
  icon: Icon,
  label,
  tone,
  children,
}: {
  icon: typeof Timer;
  label: string;
  tone?: string | undefined;
  children: React.ReactNode;
}) => (
  <div className="min-w-0">
    <dt className="flex items-center gap-1 text-muted-foreground">
      <Icon className="h-3 w-3" />
      {label}
    </dt>
    <dd className={cn("mt-0.5 truncate font-medium text-foreground", tone)}>{children}</dd>
  </div>
);
