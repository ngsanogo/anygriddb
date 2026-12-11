import { describe, expect, it } from "vitest";
import {
  mentionMarkup,
  mentionSegments,
  parseMentions,
  plainMentions,
} from "./mentions";

const ADA = "11111111-1111-4111-8111-111111111111";
const BOB = "22222222-2222-4222-8222-222222222222";

describe("mentions", () => {
  it("finds distinct mentioned users", () => {
    const body = `Merci ${mentionMarkup("Ada", ADA)} et ${mentionMarkup("Bob", BOB)}, cc ${mentionMarkup("Ada", ADA)}`;
    expect(parseMentions(body)).toEqual([ADA, BOB]);
    expect(plainMentions(body)).toBe("Merci @Ada et @Bob, cc @Ada");
  });

  it("splits text and mentions for display", () => {
    expect(mentionSegments(`Voir ${mentionMarkup("Ada [ops]", ADA)}.`)).toEqual(
      [
        { kind: "text", text: "Voir " },
        { kind: "mention", name: "Ada ops", userId: ADA },
        { kind: "text", text: "." },
      ],
    );
  });

  it("ignores malformed markup and plain at-signs", () => {
    expect(
      parseMentions("@Ada, mail ada@example.com, @[Ada](not-an-id)"),
    ).toEqual([]);
  });

  it("stops at twenty mentions", () => {
    const many = Array.from({ length: 25 }, (_, index) =>
      mentionMarkup(
        `U${index}`,
        `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
      ),
    ).join(" ");
    expect(parseMentions(many)).toHaveLength(20);
  });
});

describe("mentions, at their edges", () => {
  const UPPER = "ABCDEF01-2345-4678-9ABC-DEF012345678";

  it("names each person by the id in lower case, however it was written", () => {
    expect(
      parseMentions(`@[Ada](${UPPER}) @[Ada](${UPPER.toLowerCase()})`),
    ).toEqual([UPPER.toLowerCase()]);
    expect(mentionSegments(`@[Ada](${UPPER})`)).toEqual([
      { kind: "mention", name: "Ada", userId: UPPER.toLowerCase() },
    ]);
  });

  it("adds no empty text before, between or after mentions that touch", () => {
    expect(mentionSegments(`@[Ada](${ADA})@[Bob](${BOB})`)).toEqual([
      { kind: "mention", name: "Ada", userId: ADA },
      { kind: "mention", name: "Bob", userId: BOB },
    ]);
  });

  it("writes a name without its spaces, cut to 100, and a question mark for one with nothing left", () => {
    expect(mentionMarkup("  Ada  ", ADA)).toBe(`@[Ada](${ADA})`);
    expect(mentionMarkup("a".repeat(150), ADA)).toBe(
      `@[${"a".repeat(100)}](${ADA})`,
    );
    expect(mentionMarkup(" [] ", ADA)).toBe(`@[?](${ADA})`);
  });
});
