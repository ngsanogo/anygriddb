import { describe, expect, it } from "vitest";
import { refusedCsv, type RefusedFile } from "./refused-csv";

const file: RefusedFile = {
  headers: ["Client", "Amount"],
  lines: [
    {
      line: 4,
      cells: ["Initech, Ltd", "a dozen"],
      refusals: [{ column: "Amount" }],
    },
    {
      line: 9,
      cells: ["=1+1"],
      refusals: [
        { column: "Client", code: "value_duplicate" },
        { column: "", code: "row_locked" },
      ],
    },
  ],
};
const problem = ({ code }: { code?: string }) => code ?? "invalid";

describe("the lines an import refused, as a file to correct", () => {
  it("keeps the file's columns and values, and says what is wrong with each line", () => {
    expect(refusedCsv(file, "Problem", problem)).toBe(
      [
        "Client,Amount,Problem",
        '"Initech, Ltd",a dozen,Amount: invalid',
        `'=1+1,,"Client: value_duplicate\nrow_locked"`,
      ].join("\n"),
    );
  });

  it("refused a second time, says the new problem and not the first one's", () => {
    const again = refusedCsv(
      {
        headers: ["Client", "Problem"],
        lines: [
          {
            line: 2,
            cells: ["Globex", "Amount: invalid"],
            refusals: [{ column: "Client", code: "value_duplicate" }],
          },
        ],
      },
      "Problem",
      problem,
    );
    expect(again).toBe("Client,Problem\nGlobex,Client: value_duplicate");
  });
});
