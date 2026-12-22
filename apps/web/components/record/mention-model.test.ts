import { mentionMarkup } from "@anygriddb/core";
import { describe, expect, it } from "vitest";
import { mentionedComment, mentionQuery, typedComment } from "./mention-model";

const ADA = "11111111-1111-4111-8111-111111111111";
const BOB = "22222222-2222-4222-8222-222222222222";
const ada = mentionMarkup("Ada Byron", ADA);
const bob = mentionMarkup("Bob", BOB);

/** The comment after one gesture; the bar is where the caret is left. */
const typed = (body: string, shown: string) => {
  const [before = "", after = ""] = shown.split("|");
  return typedComment(body, before + after, before.length);
};

describe("mentionQuery", () => {
  it("finds the word typed after @ at the caret", () => {
    expect(mentionQuery("Merci @Ad", 9)).toEqual({ start: 6, query: "Ad" });
    expect(mentionQuery("@", 1)).toEqual({ start: 0, query: "" });
    expect(mentionQuery(`${ada} et @Bo`, 17)).toEqual({
      start: 14,
      query: "Bo",
    });
  });

  it("ignores emails, finished mentions, and text after the caret", () => {
    expect(mentionQuery("ada@example", 11)).toBeNull();
    expect(mentionQuery(`${ada} ok`, 13)).toBeNull();
    expect(mentionQuery("salut @Ada bonjour", 18)).toBeNull();
  });

  it("does not look again for someone already chosen", () => {
    expect(mentionQuery(bob, 4)).toBeNull();
    expect(mentionQuery(`${bob}s`, 5)).toBeNull();
    expect(mentionQuery("@Bob", 4)).toEqual({ start: 0, query: "Bob" });
  });
});

describe("mentionedComment", () => {
  it("writes the person chosen, and says where to go on", () => {
    expect(
      mentionedComment("Ask @Ad today", 4, 7, {
        id: ADA,
        displayName: "Ada Byron",
      }),
    ).toEqual({ body: `Ask ${ada}  today`, caret: 15 });
  });

  it("counts places as the field shows them, a mention before included", () => {
    expect(
      mentionedComment(`${ada} and @B`, 15, 17, {
        id: BOB,
        displayName: "Bob",
      }),
    ).toEqual({ body: `${ada} and ${bob} `, caret: 20 });
  });
});

describe("typedComment", () => {
  it("keeps the accounts named around what is typed", () => {
    expect(typed(`${ada} and ${bob}`, "@Ada Byron, x| and @Bob")).toEqual({
      body: `${ada}, x and ${bob}`,
      caret: 13,
    });
    expect(typed(`Ask ${ada}`, "Please a|sk @Ada Byron").body).toBe(
      `Please ask ${ada}`,
    );
  });

  it("tells a letter typed beside a name from the name's own", () => {
    // Doubled letters: which one is new, only the caret says.
    expect(typed(bob, "@Bobb|").body).toBe(`${bob}b`);
    expect(typed(bob, "@|@Bob").body).toBe(`@${bob}`);
    expect(typed("too", "to|oo")).toEqual({ body: "tooo", caret: 2 });
  });

  it("makes plain letters of a name written over", () => {
    expect(typed(`Ask ${ada} now`, "Ask @Adax| Byron now")).toEqual({
      body: "Ask @Adax Byron now",
      caret: 9,
    });
  });

  it("takes a name away whole once a deletion bites into it", () => {
    expect(typed(`Ask ${ada} now`, "Ask @Ada Byro| now")).toEqual({
      body: "Ask  now",
      caret: 4,
    });
    // A selection from inside one to inside the other.
    expect(typed(`${ada} and ${bob}!`, "@Ada|ob!")).toEqual({
      body: "!",
      caret: 0,
    });
  });

  it("leaves a name beside what is deleted", () => {
    expect(typed(`${ada} ${bob}`, "@Ada Byron|@Bob").body).toBe(`${ada}${bob}`);
    expect(typed(`${ada} now`, "@Ada Byron |").body).toBe(`${ada} `);
    expect(typed(ada, "|").body).toBe("");
  });

  it("finds a word corrected before a name, the caret after it", () => {
    expect(typed(`teh ${ada}`, "the @Ada Byron|").body).toBe(`the ${ada}`);
  });

  it("reads a mention pasted with its account", () => {
    expect(typed("Ask ", `Ask ${bob}|`)).toEqual({
      body: `Ask ${bob}`,
      caret: 8,
    });
  });
});
