// The page of an extension talks with the dashboard that frames it, and
// with nothing else: it has no session and asks nothing. It says it is
// ready and gives the dashboard a port; through that port it is told where
// it is drawn and then the view's rows, and may ask that one of those rows
// be opened (docs/integrations/extensions.md).
"use strict";

const PROTOCOL = 1;
const list = document.getElementById("rows");
const note = document.getElementById("note");
const channel = new MessageChannel();
const dashboard = channel.port1;
let options = {};
// The rows last given: an option changed is drawn on them, without waiting
// for rows that did not change and are not sent again.
let given = null;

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
    dashboard.postMessage({ tableurdb: PROTOCOL, type: "open", rowId: row.id });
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

dashboard.onmessage = (event) => {
  const message = event.data;
  if (!message || message.tableurdb !== PROTOCOL) return;
  if (message.type === "context") {
    options = message.options;
    document.documentElement.lang = message.locale;
    document.documentElement.dataset.theme = message.theme;
    document.title = message.title;
    if (given) draw(given);
  }
  if (message.type === "rows") {
    given = message;
    draw(message);
  }
};

// The dashboard is a page of the instance that served this one: the word,
// and the port with it, go to that address and to no other.
window.parent.postMessage(
  { tableurdb: PROTOCOL, type: "ready" },
  window.location.origin,
  [channel.port2],
);
