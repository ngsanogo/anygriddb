import { AppError } from "@tableurdb/core";
import pg from "pg";
import { addressRefused, connectionError } from "./connection-error.js";
import type { CheckOptions, SourceCheck, SourceConnection } from "./types.js";

/**
 * Signs in to a PostgreSQL source the way every read does, and reads in one
 * read-only transaction: verified TLS (with the pasted certificate when
 * there is one), the application name TableurDB, and the source's time
 * limit. A superuser is refused.
 *
 * The limit is the transaction's, never asked as the connection opens: a
 * pooler before the server refuses a setting it does not know, and lends
 * the server to others after each transaction.
 */
export async function readPostgres<T>(
  source: SourceConnection,
  options: { allowPlaintext: boolean },
  read: (client: pg.Client, serverVersion: string) => Promise<T>,
): Promise<T> {
  const client = new pg.Client({
    host: source.host,
    port: source.port,
    database: source.database,
    user: source.username,
    password: source.password,
    application_name: "TableurDB",
    connectionTimeoutMillis: 10_000,
    query_timeout: source.queryTimeoutMs,
    // No switch turns verification off (ADR 0026): only the operator's
    // development flag connects without TLS at all.
    ssl: options.allowPlaintext
      ? false
      : { rejectUnauthorized: true, ca: source.tlsCa ?? undefined },
  });
  // A connection that drops reports through the query that waits on it.
  client.on("error", () => undefined);
  try {
    await client.connect();
    await client.query(
      `begin read only; set local statement_timeout = ${String(source.queryTimeoutMs)}`,
    );
    const { rows } = await client.query<{
      version: string;
      versionNumber: number;
      superuser: boolean;
    }>(
      `select current_setting('server_version') as version,
              current_setting('server_version_num')::int as "versionNumber",
              rolsuper as superuser
         from pg_roles where rolname = current_user`,
    );
    const row = rows[0];
    if (!row) throw new AppError("source_auth_failed");
    if (row.superuser) throw new AppError("source_admin_account");
    // The read engine needs PostgreSQL 13 (trim_scale, among others).
    if (row.versionNumber < 130_000) {
      throw new AppError("source_version_unsupported", row.version);
    }
    const result = await read(client, row.version);
    await client.query("commit");
    return result;
  } catch (error) {
    throw postgresSourceError(error);
  } finally {
    await client.end().catch(() => undefined);
  }
}

export function checkPostgres(
  source: SourceConnection,
  options: CheckOptions,
): Promise<SourceCheck> {
  return readPostgres(source, options, async (client, serverVersion) => {
    if (!options.sideSchema) return { serverVersion };
    const { rows } = await client.query<{ creates: boolean }>(
      `select has_schema_privilege(oid, 'CREATE') as creates
         from pg_namespace where nspname = $1`,
      [options.sideSchema],
    );
    if (!rows[0]) return { serverVersion, side: "source_side_missing" };
    return rows[0].creates
      ? { serverVersion }
      : { serverVersion, side: "source_side_denied" };
  });
}

/** What went wrong, as an administrator can fix it; never the raw text. */
export function postgresSourceError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  const code =
    error && typeof error === "object" && "code" in error
      ? String(error.code)
      : undefined;
  const message = error instanceof Error ? error.message : "";
  // No line of pg_hba.conf lets this account in, for this database, from
  // this address: the server says so under the code of a refused account.
  if (
    error instanceof Error &&
    code === "28000" &&
    /pg_hba\.conf/.test(message)
  )
    return addressRefused(error);
  if (code === "28P01" || code === "28000")
    return new AppError("source_auth_failed");
  if (code === "3D000") return new AppError("source_unknown_database");
  // No connection in time: pg's words, a lone client's then its pool's.
  if (/^timeout expired$|due to connection timeout$/.test(message)) {
    return new AppError("source_unreachable", "ETIMEDOUT", { cause: error });
  }
  if (code === "57014" || /timeout/i.test(message))
    return new AppError("source_timeout", { cause: error });
  if (message.includes("does not support SSL"))
    return new AppError("source_tls_unavailable");
  return connectionError(error) ?? new AppError("source_unreachable");
}
