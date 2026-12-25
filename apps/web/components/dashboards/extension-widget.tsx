import {
  EXTENSION_ROWS,
  extensionFilePath,
  type InstalledExtension,
} from "@tableurdb/core";
import { Button, Loading, Skeleton } from "@tableurdb/ui";
import { useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useErrorText } from "../../lib/errors";
import { cellDisplay, intlLocale } from "../../lib/format";
import { useLocale } from "../../lib/i18n";
import { useTableChanges } from "../../lib/realtime";
import { useCatalog } from "../../lib/session";
import { useTRPC } from "../../lib/trpc";
import type { Collaborator } from "../../lib/types";
import { orderColumns, visibleColumns } from "../table/column-layout";
import {
  contextMessage,
  requestFrom,
  rowsMessage,
  shownTheme,
} from "./extension-frame";

const NO_PEOPLE: ReadonlyMap<string, Collaborator> = new Map();

/** Calls back whenever the page's root says another theme. */
function onThemeChange(changed: () => void): () => void {
  const watch = new MutationObserver(changed);
  watch.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  return () => watch.disconnect();
}

/**
 * The theme the page is drawn in, followed: a choice made in the account's
 * menu and the system's own change at dusk both end on the page's root.
 */
function useShownTheme(): "light" | "dark" {
  return useSyncExternalStore(onThemeChange, () =>
    shownTheme(document.documentElement),
  );
}

/**
 * An extension on a dashboard (ADR 0240): the page its operator installed,
 * in a frame that has no origin. The frame holds no session and reaches
 * nothing; this page reads the view's rows as its reader may, and tells
 * them to the frame once it says it is ready, and again when they change.
 */
export function ExtensionWidget(props: {
  baseId: string;
  tableId: string;
  viewId: string;
  /** The widget's title, which names the frame. */
  title: string;
  /** The extension as the instance holds it; null when it is not installed. */
  extension: InstalledExtension | null;
  /** The name the widget keeps, shown when the extension is not there. */
  extensionId: string;
  options: Readonly<Record<string, string>>;
}) {
  const { t } = useLingui();
  const { extension } = props;
  if (!extension) {
    const name = props.extensionId;
    return (
      <p className="flex h-full items-center text-sm text-muted-foreground">
        {t`The extension “${name}” is not installed on this instance.`}
      </p>
    );
  }
  return <ExtensionFrame {...props} extension={extension} />;
}

function ExtensionFrame(props: {
  baseId: string;
  tableId: string;
  viewId: string;
  title: string;
  extension: InstalledExtension;
  options: Readonly<Record<string, string>>;
}) {
  const { t } = useLingui();
  const { locale } = useLocale();
  const theme = useShownTheme();
  const errorText = useErrorText();
  const navigate = useNavigate();
  const api = useTRPC();
  const catalog = useCatalog();
  const { extension, tableId, viewId, baseId, title, options } = props;
  const readsRows = extension.reads === "rows";
  const table = catalog.data
    ?.find((base) => base.id === baseId)
    ?.tables.find((item) => item.id === tableId);
  const views = useQuery({
    ...api.catalog.views.queryOptions({ tableId }),
    enabled: readsRows,
  });
  const collaborators = useQuery({
    ...api.catalog.collaborators.queryOptions({ baseId }),
    enabled: readsRows,
  });
  const read = useQuery({
    ...api.rows.read.queryOptions({
      tableId,
      viewId,
      limit: EXTENSION_ROWS,
      withGroups: "none",
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    }),
    enabled: readsRows,
  });
  // Its table's rows changed: they are read again, and told again.
  useTableChanges(readsRows ? tableId : undefined, () => void read.refetch());

  const frame = useRef<HTMLIFrameElement>(null);
  // How many times the frame said it is ready: nothing is told to a page
  // still loading, and one that loads again (it moved to another of its
  // pages) is told again.
  const [ready, setReady] = useState(0);
  const rows = read.data?.rows;
  const total = read.data?.total;
  const view = views.data?.views.find((item) => item.id === viewId);
  const columns = table
    ? visibleColumns(
        orderColumns(table.columns, view?.config.fieldOrder),
        view?.config.hiddenFields,
      )
    : undefined;
  const people = collaborators.data
    ? new Map(collaborators.data.users.map((person) => [person.id, person]))
    : NO_PEOPLE;
  const given =
    readsRows && rows && columns && views.data
      ? rowsMessage({
          columns,
          rows,
          total,
          text: (value, column) => cellDisplay(value, column, locale, people),
        })
      : null;
  // Told again only when what is told changed: a render tells nothing.
  const context = JSON.stringify(
    contextMessage({
      extension,
      title,
      locale: intlLocale(locale),
      theme,
      options,
    }),
  );
  const told = given ? JSON.stringify(given) : null;

  useEffect(() => {
    const listen = (event: MessageEvent) => {
      const request = requestFrom(event, frame.current?.contentWindow ?? null);
      if (!request) return;
      if (request.type === "ready") {
        setReady((times) => times + 1);
        return;
      }
      // A row it was given, and no other, opens in its table.
      if (!rows?.some((row) => row.id === request.rowId)) return;
      void navigate({
        to: "/b/$baseId/t/$tableId/{-$viewId}",
        params: { baseId, tableId, viewId },
        search: { row: request.rowId },
      });
    };
    window.addEventListener("message", listen);
    return () => window.removeEventListener("message", listen);
  }, [rows, navigate, baseId, tableId, viewId]);

  useEffect(() => {
    if (ready === 0) return;
    // A page without an origin cannot be named as the one to deliver to:
    // the message goes to this frame's window, which draws nothing but a
    // page of an extension.
    frame.current?.contentWindow?.postMessage(JSON.parse(context), "*");
  }, [ready, context]);
  useEffect(() => {
    if (ready === 0 || told === null) return;
    frame.current?.contentWindow?.postMessage(JSON.parse(told), "*");
  }, [ready, told]);

  if (readsRows && catalog.data && !table) {
    return (
      <p className="flex h-full items-center text-sm text-muted-foreground">
        {t`This table is no longer in the base.`}
      </p>
    );
  }
  const failed = [read, views].find((query) => query.isError && !query.data);
  if (readsRows && failed) {
    return (
      <div className="flex h-full flex-col items-start justify-center gap-2">
        <p className="text-sm text-danger">{errorText(failed.error)}</p>
        <Button
          size="xs"
          variant="outline"
          disabled={failed.isFetching}
          onClick={() => void failed.refetch()}
        >
          {t`Try again`}
        </Button>
      </div>
    );
  }
  return (
    <div className="relative h-full w-full">
      {readsRows && !given ? (
        <Loading className="absolute inset-0">
          <Skeleton className="h-full" />
        </Loading>
      ) : null}
      <iframe
        ref={frame}
        title={title}
        src={extensionFilePath(extension.id, extension.entry)}
        // No origin: no cookie, no storage, nothing of this page. The
        // extension's own answer says the same; both hold.
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
        // Nothing of the device: no camera, place, clipboard or screen.
        allow=""
        className="h-full w-full border-0 bg-transparent"
      />
    </div>
  );
}
