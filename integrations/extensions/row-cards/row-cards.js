// The page of an extension talks with the dashboard that frames it, and
// with nothing else: it has no session and no network. It says it is
// ready, is told where it is drawn and then the view's rows, and may ask
// that one of those rows be opened (docs/integrations/extensions.md).
"use strict";

const PROTOCOL = 1;
const list = document.getElementById("rows");
const note = document.getElementById("note");
let options = {};

function tell(message) {
  // The dashboard's address is not known to a framed page: what is sent
  // holds nothing more than the id of a row the dashboard itself gave.
  window.parent.postMessage({ tableurdb: PROTOCOL, ...message }, "*");
}

function line(className, text) {
  const part = document.createElement("span");
  part.className = className;
  part.textContent = text;
  return part;
}

function card(row, fields) {
  const [first, ...others] = fields;
  const button = document.createElement("button");
  button.type = "button";
  const name = first ? row.cells[first.name].text : "";
  button.append(line("name", name || "—"));
  for (const field of others) {
    const text = row.cells[field.name].text;
    if (text) button.append(line("field", `${field.label}: ${text}`));
  }
  button.addEventListener("click", () => {
    tell({ type: "open", rowId: row.id });
  });
  const item = document.createElement("li");
  item.append(button);
  return item;
}

function draw({ fields, rows, more }) {
  list.replaceChildren(...rows.map((row) => card(row, fields)));
  if (rows.length === 0) {
    note.textContent = options.empty || "This view holds no row.";
  } else if (more) {
    note.textContent = `The first ${rows.length} rows of the view.`;
  } else {
    note.textContent = "";
  }
}

window.addEventListener("message", (event) => {
  // Only the dashboard that frames this page is listened to.
  if (event.source !== window.parent) return;
  const message = event.data;
  if (!message || message.tableurdb !== PROTOCOL) return;
  if (message.type === "context") {
    options = message.options;
    document.documentElement.lang = message.locale;
    document.documentElement.dataset.theme = message.theme;
    document.title = message.title;
  }
  if (message.type === "rows") draw(message);
});

tell({ type: "ready" });
