/**
 * A change proposed to a row of a client's table (ADR 0237): accepted, it is
 * written in the client's database as any change is, with its trail, and
 * the proposal is marked once the client took it.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { storedProposal } from "../data/row-proposals.js";
import {
  type ClientSource,
  clientSource,
} from "../sources/client-source.test-helpers.js";
import { errorCode } from "../trpc/caller.test-helpers.js";
import { acceptRowProposal, proposeRowChange } from "./row-proposals.js";

describe("a change proposed to a row of a client's table", () => {
  let source: ClientSource;
  const label = () => source.field("label");
  const propose = (value: string, updatable = true) =>
    proposeRowChange(source.db, source.scope.engine, {
      rowId: "1",
      proposedBy: source.actor,
      values: { [label()]: value },
      note: undefined,
      updatable,
    });
  const inClient = async () =>
    (await source.client.query("select label from wells where id = 1")).rows[0]
      ?.label as string;

  beforeAll(async () => {
    source = await clientSource({
      name: "proposed",
      table: "wells",
      tables: (role) => [
        "create table wells (id integer primary key, label text)",
        "insert into wells values (1, 'North well')",
        `grant select, insert, update on wells to ${role}`,
      ],
      writes: { update: true, insert: false, delete: false },
    });
  }, 120_000);

  afterAll(async () => {
    await source.close();
  });

  it("is written in the client's database once accepted, and marked after", async () => {
    const { id } = await propose("North well 2");
    expect(await inClient()).toBe("North well");
    const proposal = await storedProposal(source.db, id);
    const accept = (seen: string) =>
      acceptRowProposal(source.services(), source.scope, proposal, {
        seen: { [label()]: seen },
        reason: undefined,
        answer: undefined,
      });
    // Not over a value the client's database no longer holds.
    expect(await errorCode(accept("South well"))).toBe("source_conflict");
    expect((await storedProposal(source.db, id)).decision).toBeNull();
    await accept("North well");
    expect(await inClient()).toBe("North well 2");
    expect((await storedProposal(source.db, id)).decision).toBe("accepted");
    expect(await source.steps("1")).toEqual(["applied"]);
    const write = await source.db
      .selectFrom("externalWrites")
      .select(["userId", "source"])
      .where("tableId", "=", source.tableId)
      .orderBy("requestedAt", "desc")
      .executeTakeFirstOrThrow();
    expect(write).toEqual({ userId: source.actor, source: "proposal" });
    // Answered, it is not applied again.
    expect(
      await errorCode(
        acceptRowProposal(
          source.services(),
          source.scope,
          await storedProposal(source.db, id),
          {
            seen: { [label()]: "North well 2" },
            reason: undefined,
            answer: undefined,
          },
        ),
      ),
    ).toBe("proposal_decided");
    // And the client's database is asked nothing more.
    const writes = await source.db
      .selectFrom("externalWrites")
      .select("id")
      .where("tableId", "=", source.tableId)
      .execute();
    expect(writes).toHaveLength(1);
  });

  it("is not kept where nobody could apply it: a table whose rows are not updated", async () => {
    expect(await errorCode(propose("Elsewhere", false))).toBe(
      "external_table_read_only",
    );
  });
});
