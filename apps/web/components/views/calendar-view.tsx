import {
  Button,
  cn,
  Loading,
  Popover,
  PopoverContent,
  PopoverTrigger,
  SkeletonText,
} from "@anygriddb/ui";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useRef, useState, type KeyboardEvent } from "react";
import { useRowDrag, useRowDrop } from "../../lib/drag";
import { useLocale } from "../../lib/i18n";
import { useNarrowScreen } from "../../lib/narrow-screen";
import { useTRPC } from "../../lib/trpc";
import type { RowsQuery } from "../grid/use-rows";
import { LoadFailed } from "../shell/load-failed";
import type { RowItem } from "../../lib/types";
import {
  canDateBy,
  endField,
  startField,
  writtenDate,
} from "../table/field-roles";
import { cellLets } from "../table/cell-lets";
import { useTable } from "../table/table-context";
import {
  ColumnPicker,
  useRowTitle,
  useTitleFormat,
  ViewSetupPrompt,
  type ViewProps,
} from "./view-common";
import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { CalendarFeedButton } from "./calendar-feed";
import { formatNumber, intlLocale } from "../../lib/format";
import { droppedOnDay } from "./calendar-drop";
import {
  daysBetween,
  daysOf,
  dayToAdd,
  dayValue,
  inDayOrder,
  isoDay,
  monthDays,
  rowsByDay,
  undrawnOnDay,
  type ShownDays,
} from "./view-days";

/** Events a day shows; the others are counted under them. */
const SHOWN = 6;
/** Rows the list of a day reads; past them, it says how many there are. */
const DAY_ROWS = 200;

/** The rows of one day, read when its count is opened. */
function DayRows(props: {
  tableId: string;
  query: RowsQuery;
  dayName: string;
  title: (row: RowItem) => string;
  onOpened: () => void;
}) {
  const { t } = useLingui();
  const { locale } = useLocale();
  const api = useTRPC();
  const table = useTable();
  const read = useQuery(
    api.rows.read.queryOptions({
      ...props.query,
      tableId: props.tableId,
      offset: 0,
      limit: DAY_ROWS,
    }),
  );
  const rows = read.data?.rows ?? [];
  const all = read.data?.total ?? rows.length;
  const shown = formatNumber(rows.length, locale);
  const total = formatNumber(all, locale);
  return (
    <div className="flex max-h-80 flex-col">
      <p className="border-b border-border px-3 py-2 text-xs font-semibold first-letter:uppercase">
        {props.dayName}
      </p>
      {read.isLoading ? (
        <Loading className="p-3">
          <SkeletonText lines={3} />
        </Loading>
      ) : null}
      {read.isError ? <LoadFailed error={read.error} /> : null}
      {read.isSuccess && rows.length === 0 ? (
        <p className="px-3 py-2 text-xs text-muted-foreground">
          {t`No rows on this day.`}
        </p>
      ) : null}
      <ul className="overflow-y-auto p-1">
        {rows.map((row) => (
          <li key={row.id}>
            <button
              type="button"
              className="w-full truncate rounded px-2 py-1 text-left text-xs hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
              onClick={() => {
                props.onOpened();
                table.openRecord(row.id);
              }}
            >
              {props.title(row)}
            </button>
          </li>
        ))}
      </ul>
      {all > rows.length ? (
        <p className="border-t border-border px-3 py-1.5 text-micro text-muted-foreground">
          {t`The first ${shown} of ${total} rows`}
        </p>
      ) : null}
    </div>
  );
}

/**
 * The rows of a day that the calendar does not draw: how many, and the way
 * to them. A day draws a few rows, and may hold rows the calendar's page
 * did not read at all.
 */
function MoreOfDay(props: {
  more: number;
  tableId: string;
  query: RowsQuery | undefined;
  dayName: string;
  title: (row: RowItem) => string;
}) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  if (props.more <= 0) return null;
  const more = String(props.more);
  const day = props.dayName;
  if (!props.query) {
    return <span className="text-micro text-muted-foreground">+{more}</span>;
  }
  const query = props.query;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          // The name holds the count as it is written (WCAG 2.5.3).
          aria-label={t`+${more} rows on ${day}`}
          // As large as a pointer needs, whatever the size of its text.
          className="inline-flex min-h-6 min-w-6 items-center self-start rounded px-1 text-micro text-muted-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring"
          // The day under it takes a click to be picked, two to add a row,
          // and keys to move from day to day.
          onClick={(event) => event.stopPropagation()}
          onDoubleClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
        >
          +{more}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-0">
        {open ? (
          <DayRows
            tableId={props.tableId}
            query={query}
            dayName={props.dayName}
            title={props.title}
            onOpened={() => setOpen(false)}
          />
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

/** Which of its days a row of several days is drawn on. */
type DayPart = { day: number; of: number };

/** The part of a row one day draws, when the row lasts several days. */
function partOn(days: ShownDays | null, day: string): DayPart | undefined {
  if (!days || days.to <= days.from) return undefined;
  return {
    day: daysBetween(days.from, day) + 1,
    of: daysBetween(days.from, days.to) + 1,
  };
}

function Event({
  row,
  label,
  time,
  draggable,
  tint,
  format,
  day,
  part,
  joined,
}: {
  row: RowItem;
  label: string;
  /** The hour it starts at, for a field that keeps one. */
  time: string;
  draggable: boolean;
  tint?: string;
  format: string;
  /** The day it is drawn on: a row of several days is taken by one of them. */
  day: string;
  part?: DayPart | undefined;
  /** Drawn in a day of the month: a row that goes on reaches the day's edge. */
  joined?: boolean;
}) {
  const { t } = useLingui();
  const table = useTable();
  // By mouse or touch; from the keyboard, the date is edited in the record.
  const { dragProps, isDragging } = useRowDrag(row.id, label, draggable, {
    list: day,
    index: 0,
  });
  // What it shows, then which of its days this is: what its cut edges
  // say, for who does not see them (and its name holds what is written,
  // WCAG 2.5.3).
  const shown = time ? `${time} ${label}` : label;
  const nth = String(part?.day ?? 1);
  const count = String(part?.of ?? 1);
  return (
    <button
      type="button"
      {...dragProps}
      aria-label={part ? t`${shown}, day ${nth} of ${count}` : undefined}
      style={isDragging ? { opacity: 0.5 } : undefined}
      onClick={(event) => {
        event.stopPropagation();
        table.openRecord(row.id);
      }}
      className={cn(
        "min-h-6 w-full shrink-0 truncate rounded bg-accent px-1.5 py-0.5 text-left text-xs text-accent-foreground",
        // A row that began the day before, or goes on the next, is cut
        // square on that side and reaches the day's edge: its days join.
        joined && part && part.day > 1 && "-ml-1 w-auto rounded-l-none pl-2.5",
        joined && part && part.day < part.of && "-mr-1 w-auto rounded-r-none",
        tint && `row-tint-${tint}`,
        format,
      )}
    >
      {time ? (
        // The space is read out, where a margin would join hour and title.
        <span className="font-medium tabular-nums">{`${time} `}</span>
      ) : null}
      {label}
    </button>
  );
}

/**
 * How many rows a day holds, where a phone has no room to name them: the
 * chosen day lists them under the month.
 */
function DayCount({ total }: { total: number }) {
  if (total <= 0) return null;
  return (
    <span className="self-center rounded-full bg-accent px-1.5 text-micro text-accent-foreground">
      <span aria-hidden>{total}</span>
      <span className="sr-only">
        {plural(total, { one: "# row", other: "# rows" })}
      </span>
    </span>
  );
}

/**
 * The chosen day's rows, under the month on a phone, where a day is too
 * narrow to name them: each opens its row, and may be carried to another
 * day. The rows the month's page did not read are counted, and opened.
 */
function ChosenDay(props: {
  name: string;
  day: string;
  rows: readonly RowItem[];
  more: number;
  tableId: string;
  query: RowsQuery | undefined;
  title: (row: RowItem) => string;
  timeOf: (row: RowItem, day: string) => string;
  partOf: (row: RowItem, day: string) => DayPart | undefined;
  titleFormat: (row: RowItem) => string;
  movable: (row: RowItem) => boolean;
  tintOf: ((row: RowItem) => string | undefined) | undefined;
  onCreate: (() => void) | undefined;
}) {
  const { t } = useLingui();
  return (
    <section
      aria-label={props.name}
      className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto border-t border-strong-border px-3 py-2"
    >
      <h2 className="text-xs font-semibold first-letter:uppercase">
        {props.name}
      </h2>
      {props.rows.length === 0 && props.more === 0 ? (
        <p className="text-xs text-muted-foreground">{t`No rows on this day.`}</p>
      ) : null}
      {props.rows.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {props.rows.map((row) => (
            <li key={row.id}>
              <Event
                row={row}
                label={props.title(row)}
                time={props.timeOf(row, props.day)}
                draggable={props.movable(row)}
                tint={props.tintOf?.(row)}
                format={props.titleFormat(row)}
                day={props.day}
                part={props.partOf(row, props.day)}
              />
            </li>
          ))}
        </ul>
      ) : null}
      <MoreOfDay
        more={props.more}
        tableId={props.tableId}
        query={props.query}
        dayName={props.name}
        title={props.title}
      />
      {props.onCreate ? (
        <Button
          size="xs"
          variant="ghost"
          className="self-start"
          onClick={props.onCreate}
        >
          <Plus className="h-3.5 w-3.5" aria-hidden />
          {t`Add a row`}
        </Button>
      ) : null}
    </section>
  );
}

/** How far an arrow key moves the chosen day. */
const DAY_STEPS: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
};

function Day({
  day,
  name,
  inMonth,
  today,
  picked,
  tabStop,
  children,
  onCreate,
  onMove,
  onPick,
  onStep,
  short,
}: {
  day: string;
  /** The day in full, as it is read out: its events are heard under it. */
  name: string;
  inMonth: boolean;
  today: boolean;
  /** The day chosen for "Add a row" from the toolbar. */
  picked: boolean;
  /** The month's one stop for the Tab key. */
  tabStop: boolean;
  children: React.ReactNode;
  onCreate?: () => void;
  /** An event was dropped here: move row `rowId`, taken on `from`, to `day`. */
  onMove: (rowId: string, day: string, from: string | undefined) => void;
  /** Only a day of the month, for someone who may add a row, is chosen. */
  onPick?: () => void;
  onStep: (by: number) => void;
  /** A phone's day: its rows are counted, and listed under the month. */
  short?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { dropProps, isDropTarget } = useRowDrop(ref, (rowId, from) =>
    onMove(rowId, day, from),
  );
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    // What the day holds keeps its keys: Enter on an event opens it.
    if (!onPick || event.target !== event.currentTarget) return;
    const by = DAY_STEPS[event.key];
    if (by !== undefined) {
      event.preventDefault();
      onStep(by);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onCreate?.();
    }
  }
  return (
    <div
      ref={ref}
      {...dropProps}
      role="group"
      aria-label={name}
      aria-current={today ? "date" : undefined}
      data-day={day}
      tabIndex={onPick ? (tabStop ? 0 : -1) : undefined} // NOSONAR: arrows move between days; its events are buttons of their own
      onFocus={(event) => {
        if (event.target === event.currentTarget) onPick?.();
      }}
      onClick={() => onPick?.()}
      onKeyDown={onKeyDown}
      onDoubleClick={onCreate}
      className={cn(
        // A day is a square of the sheet, ruled as the grid is; a day of
        // another month takes the sheet's header colour.
        "flex flex-col gap-1 overflow-hidden border-r border-b border-rule bg-card p-1 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring",
        short ? "min-h-12" : "min-h-28",
        !inMonth && "bg-head text-muted-foreground",
        isDropTarget && "bg-selection",
        picked && "bg-selection/40",
      )}
    >
      <span
        className={cn(
          "self-end rounded-full px-1.5 text-xs",
          today && "bg-primary text-primary-foreground",
        )}
      >
        {Number(day.slice(8, 10))}
      </span>
      {children}
    </div>
  );
}

/** The first of the current month. */
export function thisMonth(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), 1);
}

/** The six weeks a month's page shows, Monday first. */
function calendarDays(month: Date): Date[] {
  const first = new Date(month);
  first.setDate(1 - ((first.getDay() + 6) % 7));
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(first);
    date.setDate(first.getDate() + index);
    return date;
  });
}

/**
 * The first and last days of the six weeks a month's page shows: a
 * calendar reads a page of rows at most, so it asks for those of them.
 */
export function calendarWeeks(month: Date): ShownDays {
  const days = calendarDays(month);
  return {
    from: isoDay(days[0] ?? month),
    to: isoDay(days.at(-1) ?? month),
  };
}

export function CalendarView(
  props: ViewProps & {
    /** The month's rows are being read: its days wait for them. */
    loading: boolean;
    month: Date;
    onMonth: (month: Date) => void;
    /** Day chosen for the toolbar's "Add a row", as a date field keeps it. */
    pickedDay: string | null;
    onPickDay: (day: string) => void;
    /** The view, for its private iCal feed. */
    viewId?: string;
    /** The days' counts could not be read: a day then counts the rows drawn. */
    countsFailed?: boolean;
    countsError?: unknown;
  },
) {
  const { t } = useLingui();
  const { locale } = useLocale();
  const table = useTable();
  const monthRef = useRef<HTMLDivElement>(null);
  // A phone's day is too narrow to name its rows: it counts them, and the
  // chosen day lists them under the month.
  const narrow = useNarrowScreen();
  const titleColumn = props.config.titleColumn;
  const title = useRowTitle(titleColumn);
  const titleFormat = useTitleFormat(titleColumn);
  const dated = props.allColumns.filter(canDateBy);
  const start = startField(props.config, props.allColumns);
  const month = props.month;
  const setMonth = props.onMonth;
  if (!start) {
    // A date is there, kept in AnyGridDB beside a client's rows: it
    // cannot choose the rows of a month, and another one would not either.
    return props.allColumns.some(
      (column) => column.kind === "date" || column.kind === "datetime",
    ) ? (
      <ViewSetupPrompt
        title={t`A field kept in AnyGridDB cannot place the rows of a live client table on a calendar.`}
        description={t`A calendar needs a date field that the client's database holds.`}
      />
    ) : (
      <ViewSetupPrompt
        title={t`Add a date field to show the calendar.`}
        onAddField={props.onOpenFieldEditor}
      />
    );
  }
  const withTime = start.kind === "datetime";
  const startDay = { name: start.name, withTime };
  // Where a row ends, when the view names another date for it: the row is
  // then on every day from its start to that one.
  const named = endField(props.config, props.allColumns);
  const end = named && named.name !== start.name ? named : undefined;
  const endDay = end
    ? { name: end.name, withTime: end.kind === "datetime" }
    : undefined;
  const editable = props.canEdit && writtenDate(start) !== undefined;
  // A row carried to another day keeps its length: its end moves with its
  // start, unless the table works that end out.
  const endMoves = writtenDate(end) !== undefined;
  // A day takes the rows whose dates the reader may change, both of them.
  const movable = (row: RowItem) =>
    editable &&
    cellLets(row, start, table.states) &&
    (!end || !endMoves || cellLets(row, end, table.states));
  const addable = props.canAdd && writtenDate(start) !== undefined;
  const days = calendarDays(month);
  const byDay = rowsByDay(props.rows, startDay, endDay, calendarWeeks(month));
  const ordered = (props.config.sort?.length ?? 0) > 0;
  const rowsOf = (day: string) => {
    const read = byDay.get(day) ?? [];
    return ordered ? read : inDayOrder(read, startDay, endDay);
  };
  const partOf = (row: RowItem, day: string) =>
    partOn(daysOf(row, startDay, endDay), day);
  const todayKey = isoDay(new Date());
  // The day "Add a row" would take is where the keyboard enters the month.
  const tabStop = dayToAdd(monthDays(month), new Date(), props.pickedDay);
  function stepDay(index: number, by: number) {
    const next = days[index + by];
    if (!next || next.getMonth() !== month.getMonth()) return;
    const key = isoDay(next);
    props.onPickDay(key);
    monthRef.current
      ?.querySelector<HTMLElement>(`[data-day="${key}"]`)
      ?.focus();
  }
  function move(rowId: string, day: string, from: string | undefined) {
    const row = props.rows.find((item) => item.id === rowId);
    if (!row) return;
    const values = droppedOnDay({
      row,
      day,
      takenOn: from,
      start: startDay,
      end: endDay,
      endMoves,
    });
    if (values) void table.updateCells([{ rowId: row.id, values }]);
  }
  const intl = intlLocale(locale);
  const weekdays = Array.from({ length: 7 }, (_, index) =>
    new Intl.DateTimeFormat(intl, {
      weekday: "short",
    }).format(new Date(2024, 0, 1 + index)),
  );
  const dayName = new Intl.DateTimeFormat(intl, { dateStyle: "full" });
  const createOn = (day: string) =>
    addable
      ? () =>
          void props
            .onCreate({ [start.name]: dayValue(day, withTime, null) })
            .then((id) => id && table.openRecord(id))
      : undefined;
  const hour = new Intl.DateTimeFormat(intl, { timeStyle: "short" });
  // The hour a row starts at is said on the day it starts.
  const timeOf = (row: RowItem, day: string) => {
    const value = row[start.name as keyof RowItem];
    return withTime &&
      typeof value === "string" &&
      (partOf(row, day)?.day ?? 1) === 1
      ? hour.format(new Date(value))
      : "";
  };
  const chosen = rowsOf(tabStop);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-1.5">
        <Button
          size="icon"
          variant="ghost"
          aria-label={t`Previous month`}
          onClick={() =>
            setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))
          }
        >
          <ChevronLeft className="h-4 w-4" aria-hidden />
        </Button>
        <span className="w-40 text-center text-sm font-medium capitalize">
          {new Intl.DateTimeFormat(intl, {
            month: "long",
            year: "numeric",
          }).format(month)}
        </span>
        <Button
          size="icon"
          variant="ghost"
          aria-label={t`Next month`}
          onClick={() =>
            setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))
          }
        >
          <ChevronRight className="h-4 w-4" aria-hidden />
        </Button>
        <Button
          size="xs"
          variant="outline"
          onClick={() =>
            setMonth(
              new Date(new Date().getFullYear(), new Date().getMonth(), 1),
            )
          }
        >
          {t`Today`}
        </Button>
        <ColumnPicker
          label={t`Date`}
          value={start.name}
          columns={dated}
          onChange={(value) => props.onPatch({ startColumn: value })}
        />
        {dated.length > 1 ? (
          // With a date to end on, a row is on each of its days.
          <ColumnPicker
            label={t`End`}
            value={end?.name}
            columns={dated.filter((column) => column.name !== start.name)}
            allowNone
            onChange={(value) => props.onPatch({ endColumn: value })}
          />
        ) : null}
        {props.total > props.rows.length ? (
          // The page read does not hold every row of these weeks: a day
          // says how many more it has, and opens them.
          <span className="text-xs text-muted-foreground">
            {t`The first ${{ shown: formatNumber(props.rows.length, locale) }} of ${{ total: formatNumber(props.total, locale) }} rows`}
          </span>
        ) : null}
        {props.loading ? (
          <Loading className="w-24">
            <SkeletonText lines={1} />
          </Loading>
        ) : null}
        {props.viewId ? (
          <div className="ml-auto">
            <CalendarFeedButton viewId={props.viewId} />
          </div>
        ) : null}
      </div>
      {props.countsFailed ? (
        <div className="border-b border-border px-4 py-2">
          <LoadFailed error={props.countsError} part />
        </div>
      ) : null}
      <div className="grid grid-cols-7 border-b border-l border-b-strong-border border-l-rule bg-head text-xs text-muted-foreground">
        {weekdays.map((day) => (
          <div key={day} className="border-r border-rule px-2 py-1 capitalize">
            {day}
          </div>
        ))}
      </div>
      {/* A week is as tall as its fullest day, and the month scrolls: a
          week of the height left to it cut the events past its edge. */}
      <div
        ref={monthRef}
        aria-busy={props.loading}
        className={cn(
          "grid auto-rows-[minmax(min-content,auto)] grid-cols-7 overflow-y-auto border-l border-rule",
          narrow ? "max-h-[50%] shrink-0" : "min-h-0 flex-1",
        )}
      >
        {days.map((date, index) => {
          const key = isoDay(date);
          const inMonth = date.getMonth() === month.getMonth();
          const read = rowsOf(key);
          return (
            <Day
              key={key}
              day={key}
              name={dayName.format(date)}
              inMonth={inMonth}
              today={key === todayKey}
              // On a phone the chosen day is the one listed, picked or not.
              picked={narrow ? key === tabStop : props.pickedDay === key}
              tabStop={key === tabStop}
              short={narrow}
              // On a phone anyone picks a day, to read its rows.
              {...((editable || narrow) && inMonth
                ? { onPick: () => props.onPickDay(key) }
                : {})}
              onStep={(by) => stepDay(index, by)}
              onMove={move}
              onCreate={createOn(key)}
            >
              {narrow ? (
                <DayCount total={props.counts?.get(key) ?? read.length} />
              ) : null}
              {(narrow ? [] : read.slice(0, SHOWN)).map((row) => (
                <Event
                  key={row.id}
                  row={row}
                  label={title(row)}
                  time={timeOf(row, key)}
                  draggable={movable(row)}
                  tint={props.tintOf?.(row)}
                  format={titleFormat(row)}
                  day={key}
                  part={partOf(row, key)}
                  joined
                />
              ))}
              <MoreOfDay
                more={
                  narrow
                    ? 0
                    : undrawnOnDay(props.counts?.get(key), read.length, SHOWN)
                }
                tableId={table.table.id}
                query={props.dayQuery?.(key)}
                dayName={dayName.format(date)}
                title={title}
              />
            </Day>
          );
        })}
      </div>
      {narrow ? (
        <ChosenDay
          name={dayName.format(new Date(`${tabStop}T00:00:00`))}
          day={tabStop}
          rows={chosen}
          more={undrawnOnDay(
            props.counts?.get(tabStop),
            chosen.length,
            chosen.length,
          )}
          tableId={table.table.id}
          query={props.dayQuery?.(tabStop)}
          title={title}
          timeOf={timeOf}
          partOf={partOf}
          titleFormat={titleFormat}
          movable={movable}
          tintOf={props.tintOf}
          onCreate={createOn(tabStop)}
        />
      ) : null}
    </div>
  );
}
