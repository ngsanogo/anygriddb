import { describe, expect, it } from "vitest";
import { readRunSteps, stepPlaceAndKind } from "./run-steps";

describe("readRunSteps", () => {
  it("keeps a step's kind, whether it held, and why it failed", () => {
    expect(
      readRunSteps([
        { type: "1.update_record", ok: false, error: "Invalid value: amount" },
        { type: "2.send_email", ok: true },
      ]),
    ).toEqual([
      { type: "1.update_record", ok: false, error: "Invalid value: amount" },
      { type: "2.send_email", ok: true },
    ]);
  });

  it("keeps what an import wrote", () => {
    const report = { inserted: 2, failed: 0 };
    expect(readRunSteps([{ type: "1.import_file", ok: true, report }])).toEqual(
      [{ type: "1.import_file", ok: true, report }],
    );
  });

  it("keeps a step a rule stripped to its kind and whether it held", () => {
    expect(readRunSteps([{ type: "1.run_script", ok: false }])).toEqual([
      { type: "1.run_script", ok: false },
    ]);
  });

  it("drops what is not a step, and never copies a log", () => {
    expect(
      readRunSteps([
        null,
        { type: 1, ok: true },
        { type: "1.run_script", ok: true, log: ["Seen Hal"], secret: "x" },
      ]),
    ).toEqual([{ type: "1.run_script", ok: true }]);
  });
});

describe("stepPlaceAndKind", () => {
  it("reads a top action, a branch, and a loop's action", () => {
    expect(stepPlaceAndKind("1.update_record")).toEqual({
      place: "1",
      kind: "update_record",
      detail: undefined,
    });
    expect(stepPlaceAndKind("2.branch:then")).toEqual({
      place: "2",
      kind: "branch",
      detail: "then",
    });
    expect(stepPlaceAndKind("2[1].3.send_email")).toEqual({
      place: "2[1].3",
      kind: "send_email",
      detail: undefined,
    });
    expect(stepPlaceAndKind("2.for_each:4")).toEqual({
      place: "2",
      kind: "for_each",
      detail: "4",
    });
  });
});
