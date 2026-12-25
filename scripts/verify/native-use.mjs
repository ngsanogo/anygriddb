/**
 * What a first operator does on an instance installed without a container
 * (scripts/smoke-native.sh), as a browser would: the first account with
 * the token, a base, a table, rows, an image.
 *
 *   node scripts/verify/native-use.mjs first <install token>
 *     Makes the account, a table and two rows, sends an image, and prints
 *     what the next steps need, on one line.
 *   node scripts/verify/native-use.mjs write <title>
 *     Adds a row, with the session kept.
 *   node scripts/verify/native-use.mjs rows
 *     Prints the rows' titles, one a line, with the session kept.
 *   node scripts/verify/native-use.mjs sign-in
 *     Signs in anew, with the password and the second factor, and prints
 *     what the next steps need, with that session.
 *
 * VERIFY_URL names the instance; NODE_EXTRA_CA_CERTS, its authority.
 * NATIVE_PASSWORD is the account's, made by the caller; NATIVE_STATE, the
 * line a step printed, given back to the steps after it. Nothing is kept
 * in a file: what the instance answered stays with the trial's own shell.
 */
import { randomBytes } from "node:crypto";
import { Session, signIn, signUpFirst } from "./client.mjs";

/** A one-pixel PNG: enough for the image library to read and shrink. */
const DOT =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

const base = process.env.VERIFY_URL ?? "https://localhost:4000";
const [step, word] = process.argv.slice(2);

function kept() {
  const state = JSON.parse(process.env.NATIVE_STATE ?? "");
  return { state, session: new Session(base, state.cookies) };
}
const keep = (state) => console.log(JSON.stringify(state));
/** The account's password, which the caller made and never reads back. */
function typed() {
  const given = process.env.NATIVE_PASSWORD ?? "";
  if (given.length < 24) throw new Error("NATIVE_PASSWORD is not set");
  return given;
}

if (step === "first") {
  const email = `operator-${randomBytes(4).toString("hex")}@verify.test`;
  const { session, totpSecret } = await signUpFirst(base, {
    email,
    password: typed(),
    installToken: word,
  });
  const made = await session.call("catalog.createBase", { name: "Trial" });
  const table = await session.call("catalog.createTable", {
    baseId: made.id,
    name: "Samples",
    columns: [{ name: "title", label: "Title", fieldType: "text" }],
  });
  for (const title of ["Bravo", "Alpha"]) {
    await session.call("rows.insert", {
      tableId: table.id,
      values: { title },
    });
  }
  const body = new FormData();
  body.append(
    "file",
    new Blob([Buffer.from(DOT, "base64")], { type: "image/png" }),
    "dot.png",
  );
  const sent = await fetch(
    new URL(`/api/attachments?tableId=${table.id}`, base),
    { method: "POST", headers: session.headers(), body },
  );
  if (!sent.ok) throw new Error(`the image was refused (${sent.status})`);
  keep({
    email,
    totpSecret,
    tableId: table.id,
    cookies: session.cookies(),
  });
} else if (step === "write") {
  const { state, session } = kept();
  await session.call("rows.insert", {
    tableId: state.tableId,
    values: { title: word },
  });
} else if (step === "sign-in") {
  const { state } = kept();
  const session = await signIn(base, {
    email: state.email,
    password: typed(),
    totpSecret: state.totpSecret,
  });
  keep({
    email: state.email,
    totpSecret: state.totpSecret,
    tableId: state.tableId,
    cookies: session.cookies(),
  });
} else if (step === "rows") {
  const { state, session } = kept();
  const { rows } = await session.query("rows.read", {
    tableId: state.tableId,
  });
  for (const row of rows) console.log(row.title);
} else {
  console.error("usage: native-use.mjs first|write|rows|sign-in [word]");
  process.exit(2);
}
