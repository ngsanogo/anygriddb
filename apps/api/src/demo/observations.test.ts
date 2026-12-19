import { describe, expect, it } from "vitest";
import {
  CONDITION_COUNT,
  CORRECTED_FINDING,
  OBSERVATION_BASE,
  PERSON_COUNT,
  SEEN_AGAIN,
  VISIT_COUNT,
  conditionStep,
} from "./observations.js";

describe("the clinic observations of a demo", () => {
  it("holds invented people, visits, and findings, linked in order", () => {
    const [people, visits, conditions] = OBSERVATION_BASE.tables;
    expect(people?.rows).toHaveLength(PERSON_COUNT);
    expect(visits?.rows).toHaveLength(VISIT_COUNT);
    expect(conditions?.rows).toHaveLength(CONDITION_COUNT);
    expect(OBSERVATION_BASE.links?.[0]?.rows).toHaveLength(VISIT_COUNT);
    expect(OBSERVATION_BASE.links?.[1]?.rows).toHaveLength(CONDITION_COUNT);
    expect(conditions?.rows?.[CORRECTED_FINDING.condition]).toMatchObject({
      finding: CORRECTED_FINDING.typed,
    });
  });

  it("makes each finding at a visit, the oldest at the oldest", () => {
    const visits = (OBSERVATION_BASE.links?.[1]?.rows ?? []).map(
      ([, visit]) => visit,
    );
    expect(visits).toEqual([...visits].sort((a, b) => a - b));
    expect(new Set(visits).size).toBe(VISIT_COUNT);
    expect(visits.at(-1)).toBe(VISIT_COUNT - 1);
  });

  it("says a finding is seen again only of the same person and thing", () => {
    const [, , conditions] = OBSERVATION_BASE.tables;
    const [persons, visits] = OBSERVATION_BASE.links ?? [];
    const rows = conditions?.rows ?? [];
    const seen = (code: string) => {
      const at = rows.findIndex((row) => row.code === code);
      const visit = visits?.rows?.find(([from]) => from === at)?.[1];
      const person = persons?.rows?.find(([from]) => from === visit)?.[1];
      return { finding: rows[at]?.finding, person };
    };
    expect(Object.keys(SEEN_AGAIN)).toHaveLength(17);
    for (const [again, [first]] of Object.entries(SEEN_AGAIN)) {
      expect(seen(again)).toEqual(seen(first ?? ""));
    }
  });

  it("walks the oldest findings the whole circuit, and leaves the newest as drafts", () => {
    expect(conditionStep(0)).toBe("signed");
    expect(conditionStep(10)).toBe("locked");
    expect(conditionStep(18)).toBe("submitted");
    expect(conditionStep(CONDITION_COUNT - 1)).toBe("draft");
  });
});
