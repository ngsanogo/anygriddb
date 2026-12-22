import { describe, expect, it } from "vitest";
import { unmetNeed } from "../../lib/form-needs";
import { sourceNeeds } from "./source-needs";

const say = {
  name: "name",
  database: "database",
  host: "host",
  username: "username",
  password: "password",
  replicaPassword: "replica password",
};

const filled = {
  name: "Orders",
  database: "shop",
  host: "db.internal",
  username: "grid",
  password: "typed",
  passwordKept: false,
  replicaPassword: "",
  replicaPasswordAsked: false,
  say,
};

describe("what a source's form needs", () => {
  it("lets a filled form go", () => {
    expect(unmetNeed(sourceNeeds(filled))).toBeNull();
  });

  it("asks for each field left empty, the first drawn first", () => {
    const empty = {
      ...filled,
      name: " ",
      database: "",
      host: "",
      username: " ",
      password: "",
    };
    expect(sourceNeeds(empty).filter((need) => need.missing)).toEqual([
      { missing: true, say: "name", field: "source-name" },
      { missing: true, say: "database", field: "source-database" },
      { missing: true, say: "host", field: "source-host" },
      { missing: true, say: "username", field: "source-username" },
      { missing: true, say: "password", field: "source-password" },
    ]);
    expect(unmetNeed(sourceNeeds({ ...filled, host: "" }))).toEqual({
      missing: true,
      say: "host",
      field: "source-host",
    });
  });

  it("lets a saved password stand, and asks for it once it no longer does", () => {
    const saved = { ...filled, password: "" };
    expect(unmetNeed(sourceNeeds({ ...saved, passwordKept: true }))).toBeNull();
    expect(unmetNeed(sourceNeeds(saved))?.field).toBe("source-password");
  });

  it("asks for the replica's password only when its address changed", () => {
    expect(
      unmetNeed(sourceNeeds({ ...filled, replicaPasswordAsked: true })),
    ).toEqual({
      missing: true,
      say: "replica password",
      field: "source-replica-password",
    });
    expect(
      unmetNeed(
        sourceNeeds({
          ...filled,
          replicaPassword: "typed",
          replicaPasswordAsked: true,
        }),
      ),
    ).toBeNull();
  });
});
