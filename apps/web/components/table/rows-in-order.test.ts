import { describe, expect, it } from "vitest";
import { RowsInOrder } from "./rows-in-order";

function pending() {
  let finish: () => void = () => undefined;
  let fail: () => void = () => undefined;
  const promise = new Promise<void>((resolve, reject) => {
    finish = resolve;
    fail = () => reject(new Error("refused"));
  });
  return { promise, finish, fail };
}

/** Lets every promise settled so far run what follows it. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("the saves of a row", () => {
  it("send a change of a row once the one before it has answered", async () => {
    const order = new RowsInOrder();
    const first = pending();
    const sent: string[] = [];
    void order.send(["r1"], () => {
      sent.push("3");
      return first.promise;
    });
    const second = order.send(["r1"], () => {
      sent.push("4");
      return Promise.resolve();
    });
    await settled();
    expect(sent).toEqual(["3"]);
    first.finish();
    await second;
    expect(sent).toEqual(["3", "4"]);
  });

  it("send a change of another row at once, and go on after a refusal", async () => {
    const order = new RowsInOrder();
    const first = pending();
    const sent: string[] = [];
    const refused = order.send(["r1"], () => {
      sent.push("r1");
      return first.promise;
    });
    void order.send(["r2"], () => {
      sent.push("r2");
      return Promise.resolve();
    });
    const after = order.send(["r1", "r2"], () => {
      sent.push("both");
      return Promise.resolve();
    });
    await settled();
    expect(sent).toEqual(["r1", "r2"]);
    first.fail();
    await expect(refused).rejects.toThrow("refused");
    await after;
    expect(sent).toEqual(["r1", "r2", "both"]);
  });
});
