import {
  CalendarDays,
  FileText,
  GanttChart,
  Images,
  Kanban,
  ListTree,
  Map as MapIcon,
  Sheet,
  type LucideIcon,
} from "lucide-react";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { VIEW_TYPES, type ViewType } from "@tableurdb/core";

/**
 * What a kind of view is drawn and named by. Both tables name every kind:
 * one added to the list does not compile until it has its icon and its
 * name here.
 */
export const VIEW_ICONS: Record<ViewType, LucideIcon> = {
  grid: Sheet,
  form: FileText,
  kanban: Kanban,
  gallery: Images,
  list: ListTree,
  calendar: CalendarDays,
  timeline: GanttChart,
  map: MapIcon,
};

/**
 * A view's kind as the server names it. One this page does not know, from
 * a server newer than it, is drawn as a grid.
 */
export function viewKind(type: string | null | undefined): ViewType {
  return VIEW_TYPES.find((known) => known === type) ?? "grid";
}

export const VIEW_LABELS: Record<ViewType, MessageDescriptor> = {
  grid: msg`Grid`,
  form: msg`Form`,
  kanban: msg`Kanban`,
  gallery: msg`Gallery`,
  list: msg`List`,
  calendar: msg`Calendar`,
  timeline: msg`Timeline`,
  map: msg`Map`,
};
