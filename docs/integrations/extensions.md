# Extensions

An extension is a page of your own that a dashboard draws beside its
figures and charts: a map of your sites, a gauge against a goal, the rows of
a view laid out your way. Its operator installs it on the instance; whoever
arranges a base's dashboards then places it, on a table and one of its
views.

It runs in a closed frame. It is given the rows of that view as the person
looking at the dashboard may read them, and nothing else: it has no session
and reads nothing by itself (ADR 0240).

**An extension is code you run in front of your rows: install one you have
read.** The frame keeps it from acting as the person looking, and closes
the ordinary ways to send what it is given; it is not a seal ([what its page
may do](#what-its-page-may-do)).

Example instance: `https://grid.example.org`.

## Install one

An extension is a folder. Its name is its identifier: lowercase letters,
digits and hyphens, at most 40 characters. The repository holds one to start
from, `integrations/extensions/row-cards`.

With Compose, make the folder `extensions` beside the Compose files, put
each extension's folder in it, readable by the user 1000, and add the file
that mounts it to `.env`:

```sh
COMPOSE_FILE=compose.yml:compose.extensions.yml
```

Anywhere else, name the folder to the instance:

```sh
EXTENSIONS_DIR=/srv/tableurdb/extensions
```

The folders are read when the instance starts: restart it after adding or
removing an extension. A file changed in place is served at once.
Administration's Health lists the extensions it holds, and each folder it
left out with the reason; the log says the same at the start. An instance
takes up to 50 extensions.

The folder is yours to keep: the instance's backups do not hold it.

Install only what you would run yourself. An extension cannot reach the
session of who looks at it nor send rows away, but it draws what it likes
in its frame, in front of your people.

## What a folder holds

```text
row-cards/
  extension.json
  index.html
  row-cards.js
  row-cards.css
```

`extension.json` describes it:

```json
{
  "name": "Row cards",
  "version": "1.0.0",
  "description": "The rows of a view as cards.",
  "entry": "index.html",
  "reads": "rows",
  "options": [
    {
      "key": "empty",
      "label": "When the view is empty",
      "hint": "The sentence shown while the view holds no row."
    }
  ]
}
```

| Key           | What it says                                                                                                                                                                         |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `name`        | Its name in the list of extensions, at most 80 characters                                                                                                                            |
| `version`     | Its version, told to its page                                                                                                                                                        |
| `description` | Optional: a sentence shown to whoever places it, at most 500 characters                                                                                                              |
| `entry`       | Optional: the page the frame opens, an `.html` file of the folder; `index.html` otherwise                                                                                            |
| `reads`       | Optional: `rows` for an extension given the rows of its view, `nothing` (the default) for one given none                                                                             |
| `options`     | Optional: up to 12 texts asked of whoever places it, each with a `key` (lowercase letters, digits and `_`), a `label` and an optional `hint`. A text typed is at most 200 characters |

A key the list above does not name refuses the whole file: a word written
wrong is said, not ignored.

The instance serves the folder's files at
`https://grid.example.org/extensions/<folder>/<file>`, to anyone who asks:
put no secret in them. It serves pages (`.html`), scripts (`.js`, `.mjs`),
styles (`.css`), data (`.json`, `.txt`), images (`.svg`, `.png`, `.jpg`,
`.jpeg`, `.gif`, `.webp`) and fonts (`.woff2`), each of at most 5 MiB, in
folders at most six deep, with plain names (letters, digits, `.`, `_`, `-`).
A hidden file, a file of another kind, `extension.json` itself, a file the
instance may not read and a link that leads out of the folder are not
served.

## What its page may do

The frame has no origin of its own. So:

- it holds no cookie and no storage, and cannot read or move the page
  around it;
- it loads scripts, styles, images and fonts from the instance, and from
  nowhere else: ship the libraries it needs in its folder;
- a script is a file: one written in the page, or in an attribute
  (`onclick="…"`), does not run. Styles written in the page do;
- it opens no connection: no `fetch`, no socket, no form sent, no beacon;
- it stays on the instance: a link or a redirect that leads the frame to
  another site is refused, and it opens no window.

What this holds is that an extension never acts as the person looking: it
cannot read, change or share anything in their name. What it does not hold
is a script written to send out the rows it was given. A browser leaves
such a script ways the frame's policy does not govern (a peer connection, a
name it has looked up), which is why an extension is installed by the
instance's operator, on the machine, and by nobody from a screen.

It talks with the dashboard by messages, and only so, through a port it
gives the dashboard: no other page hears what is said.

## The messages

Every message is an object whose `tableurdb` is `1`, the version of this
exchange, and whose `type` names it.

The page says it is ready, once its script listens, and gives a port with
the word. The dashboard is a page of the instance that served the
extension, so the word goes to that address and to no other:

```js
const channel = new MessageChannel();
const dashboard = channel.port1;
dashboard.onmessage = (event) => {
  const message = event.data;
  if (!message || message.tableurdb !== 1) return;
  // message.type is "context" or "rows"
};
window.parent.postMessage(
  { tableurdb: 1, type: "ready" },
  window.location.origin,
  [channel.port2],
);
```

Everything after is said through that port. A page that loads again says
it is ready again, with a new port.

The dashboard then tells it where it is drawn, and again whenever that
changes:

```json
{
  "tableurdb": 1,
  "type": "context",
  "extension": { "id": "row-cards", "version": "1.0.0" },
  "title": "Parcels to ship",
  "locale": "en-GB",
  "theme": "light",
  "reads": "rows",
  "options": { "empty": "Nothing to ship" }
}
```

`theme` is `light` or `dark`. `options` holds the texts typed for the
options of `extension.json`, by their keys; one left empty is absent.

An extension that reads rows is then given them, and again whenever the
table changes:

```json
{
  "tableurdb": 1,
  "type": "rows",
  "fields": [
    { "name": "name", "label": "Name", "type": "text" },
    { "name": "weight", "label": "Weight", "type": "number" }
  ],
  "rows": [
    {
      "id": "0193a1c4-7c3e-7d2a-9a51-2f4be6a0c111",
      "cells": {
        "name": { "value": "Parcel 12", "text": "Parcel 12" },
        "weight": { "value": "4.250", "text": "4.25 kg" }
      }
    }
  ],
  "more": false
}
```

- `fields` are the fields the view shows, in its order, as the person
  looking may read them: a field hidden from them is not there.
- `rows` are the view's rows, filtered and sorted as the view says, the
  first 500 at most; `more` says that the view holds others.
- A cell's `text` is what the grid would write, in the reader's language
  and formats. Its `value` is the value as the API gives it for that type
  of field (a number as a text, a date as `2026-03-31`, a list as an
  array); it is `null` for an empty cell.

The page may ask that one of those rows be opened, in its table:

```js
dashboard.postMessage({ tableurdb: 1, type: "open", rowId: row.id });
```

A message of another shape is ignored, and so is a row the page was not
given. A row is opened for someone at work in the frame, by the pointer or
the keyboard: a page that asks by itself, as it loads, is not answered, nor
is one on a dashboard being arranged.

## Place one on a dashboard

Whoever may arrange a base's dashboards chooses **Extension** as the type
of a widget, then the extension, a table and a view, and fills the texts
the extension asks for. The form says what the extension will be given. The
type is offered once the instance holds an extension.

The view decides what the extension reads: hide a field in the view, filter
or sort it, and the extension is given that. Each person is given what
their own role and rules let them read of it; someone who may not open that
view is given nothing.

Every widget sits on a table, an extension's too, even one that reads no
row: who may not read that table does not see the widget.

A widget whose extension is no longer on the instance says so and keeps its
settings; so does one that came with a base copied from another instance.
Its title and its view can still be changed, and it draws the extension
again once it is installed.
