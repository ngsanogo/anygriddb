/**
 * Changes proposed to a row (ADR 0237): kept beside the table, never in the
 * row, until someone who may write the row answers.
 */
import {
  AppError,
  ceilingOf,
  type EngineColumn,
  MAX_OPEN_PROPOSALS,
  ownValue,
  type ProposalDecision,
  type ProposalValues,
  proposalValuesShown,
} from "@tableurdb/core";
import type { Database } from "@tableurdb/db";
import { sql } from "kysely";

/** Proposals of a row listed at once: its latest. */
const MAX_PROPOSALS_LISTED = ceilingOf("proposals.listed");

type Reads = Pick<Database, "selectFrom">;
type Writes = Pick<Database, "selectFrom" | "insertInto" | "updateTable">;

export type RowProposal = {
  id: string;
  proposedBy: string;
  proposedByName: string;
  createdAt: string;
  values: ProposalValues;
  /** Fields of it hidden from whoever reads it: it is theirs to read, not to accept. */
  partial: boolean;
  note: string | null;
  decision: ProposalDecision | null;
  decidedByName: string | null;
  decidedAt: string | null;
  answer: string | null;
};

/** A proposal as kept: where it is, who made it, what it holds. */
export type StoredProposal = {
  id: string;
  tableId: string;
  rowId: string;
  proposedBy: string;
  values: Readonly<Record<string, unknown>>;
  decision: string | null;
};

function held(values: unknown): Readonly<Record<string, unknown>> {
  return typeof values === "object" && values !== null && !Array.isArray(values)
    ? (values as Record<string, unknown>)
    : {};
}

/**
 * A row's proposals, the latest first, as someone who reads these fields of
 * the row finds them: one whose every field is hidden from them is left out.
 */
export async function listRowProposals(
  db: Reads,
  place: { tableId: string; rowId: string },
  shown: readonly EngineColumn[],
): Promise<RowProposal[]> {
  const rows = await db
    .selectFrom("rowProposals as p")
    .innerJoin("users as u", "u.id", "p.proposedBy")
    .leftJoin("users as d", "d.id", "p.decidedBy")
    .select([
      "p.id",
      "p.proposedBy",
      "u.displayName as proposedByName",
      "p.createdAt",
      "p.fieldValues",
      "p.note",
      "p.decision",
      "d.displayName as decidedByName",
      "p.decidedAt",
      "p.answer",
    ])
    .where("p.tableId", "=", place.tableId)
    .where("p.rowId", "=", place.rowId)
    .orderBy("p.createdAt", "desc")
    .orderBy("p.id", "desc")
    .limit(MAX_PROPOSALS_LISTED)
    .execute();
  return rows.flatMap((row) => {
    const kept = held(row.fieldValues);
    const values = proposalValuesShown(shown, kept);
    const count = Object.keys(values).length;
    if (count === 0) return [];
    return [
      {
        id: row.id,
        proposedBy: row.proposedBy,
        proposedByName: row.proposedByName,
        createdAt: row.createdAt.toISOString(),
        values,
        partial: count < Object.keys(kept).length,
        note: row.note,
        decision: row.decision as ProposalDecision | null,
        decidedByName: row.decidedAt ? row.decidedByName : null,
        decidedAt: row.decidedAt?.toISOString() ?? null,
        answer: row.answer,
      },
    ];
  });
}

/** How many proposals wait on each of these rows. */
export async function countOpenProposals(
  db: Reads,
  tableId: string,
  rowIds: readonly string[],
): Promise<Record<string, number>> {
  if (rowIds.length === 0) return {};
  const rows = await db
    .selectFrom("rowProposals")
    .select(["rowId", sql<number>`count(*)::int`.as("count")])
    .where("tableId", "=", tableId)
    .where("rowId", "in", [...rowIds])
    .where("decision", "is", null)
    .groupBy("rowId")
    .execute();
  return Object.fromEntries(rows.map((row) => [row.rowId, row.count]));
}

/** A proposal by its id; one that is not there is a row that is not. */
export async function storedProposal(
  db: Reads,
  proposalId: string,
): Promise<StoredProposal> {
  const row = await db
    .selectFrom("rowProposals")
    .select(["id", "tableId", "rowId", "proposedBy", "fieldValues", "decision"])
    .where("id", "=", proposalId)
    .executeTakeFirst();
  if (!row) throw new AppError("no_row");
  return {
    id: row.id,
    tableId: row.tableId,
    rowId: row.rowId,
    proposedBy: row.proposedBy,
    values: held(row.fieldValues),
    decision: row.decision,
  };
}

/**
 * Keeps a proposal. A row holds only so many unanswered: past that, those
 * who answer are behind, and one more would not be read.
 */
export async function addRowProposal(
  db: Database,
  input: {
    tableId: string;
    rowId: string;
    proposedBy: string;
    values: ProposalValues;
    note: string | undefined;
  },
): Promise<{ id: string }> {
  return db.transaction().execute(async (tx) => {
    // One proposer at a time on a row: the count below is then the row's.
    await sql`select pg_advisory_xact_lock(hashtextextended(${`row_proposals:${input.tableId}:${input.rowId}`}, 0))`.execute(
      tx,
    );
    const open = await countOpenProposals(tx, input.tableId, [input.rowId]);
    if ((ownValue(open, input.rowId) ?? 0) >= MAX_OPEN_PROPOSALS) {
      throw new AppError("too_many_proposals");
    }
    const inserted = await tx
      .insertInto("rowProposals")
      .values({
        tableId: input.tableId,
        rowId: input.rowId,
        proposedBy: input.proposedBy,
        fieldValues: JSON.stringify(input.values),
        note: input.note || null,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    return { id: inserted.id };
  });
}

/**
 * Answers a proposal that waits. One already answered is refused: the first
 * answer stands, whoever gave it.
 */
export async function decideRowProposal(
  db: Writes,
  input: {
    proposalId: string;
    decision: ProposalDecision;
    decidedBy: string;
    answer?: string | undefined;
  },
): Promise<void> {
  const decided = await db
    .updateTable("rowProposals")
    .set({
      decision: input.decision,
      decidedBy: input.decidedBy,
      decidedAt: new Date(),
      answer: input.answer || null,
    })
    .where("id", "=", input.proposalId)
    .where("decision", "is", null)
    .returning("id")
    .execute();
  if (decided.length === 0) throw new AppError("proposal_decided");
}
