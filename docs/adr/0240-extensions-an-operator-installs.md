# 0240 — Extensions an operator installs

- Status: Accepted
- Date: 2026-12-25
- Relates to: 0035 and 0152 (what a dashboard draws), 0132 (the catalogue of
  limits), 0134 (every way in declares what it asks)

## Context

A dashboard draws four things: a figure, a chart, a pivot table, a view's
rows. An instance whose people need a fifth (a map of their sites, a gauge
against a goal, the rows laid out their own way) had no way to add it short
of changing the product.

Whatever is added must keep three things the product holds to. The scripts
and styles a browser runs come from the instance and nowhere else. A page
reads only the rows its reader may read. And nothing a base's member can
type makes a browser run code: a member chooses among what is there.

## Decision

- **An extension is a folder its operator puts on the instance.** The
  instance names a folder of extensions (`EXTENSIONS_DIR`); each folder
  under it is one extension, named by its folder, with an `extension.json`
  that says its name, its version, the page it opens on, whether it reads
  rows, and the texts it asks of whoever places it. The folders are read
  when the instance starts. One that is no extension is left out, and
  Administration's Health and the log say which and why. No screen installs
  one, and no member, administrator included, adds one from the browser.
- **The instance serves its files, of a few kinds** (pages, scripts,
  styles, images, fonts, data), from inside its folder alone, each under a
  ceiling of size. They are public, as the application's own files are: an
  extension holds no secret.
- **It is drawn on a dashboard, as a widget of its own kind,** by whoever
  may arrange the base's dashboards, who chooses the extension, a table and
  one of its views, and types the texts the extension asks for.
- **Its page runs in a frame that has no origin.** The frame is closed
  twice, by the dashboard that draws it and by the answer that carries the
  page: scripts run, and nothing else is allowed. Such a page has no
  cookie, no storage and no session; it cannot read the page around it nor
  move it. Its policy loads the instance's files and nothing else, and
  opens no connection: no request, no socket, no form, no window. And the
  dashboard's own policy lets its frames show the instance's files alone: a
  page that leads itself to another site, with rows in the address, is
  refused there.
- **The frame keeps an extension from acting as its reader; it is not a
  seal.** A browser leaves a script ways no policy governs: a peer
  connection (a directive exists to refuse it, and none of the three
  browsers tried knows it), a name looked up. A script written to send out the
  rows it was given could. That is why an extension is its operator's
  code, read before it is installed, and why nothing a member or an
  administrator does from a screen installs one.
- **It is given, and asks, by messages.** The dashboard tells the frame
  where it is drawn (its title, the reader's language, the theme, the texts
  typed for it) and, for an extension that reads rows, the rows of the
  widget's view: the fields the view shows, in its order, each cell with
  its value and the text the page would write. Those rows are the ones the
  dashboard's own read returns to its reader, under their role and their
  rules of fields and of rows: the server reads nothing on an extension's
  behalf, and an extension has no credentials to read with. The rows are
  bounded by a ceiling, and the frame is told when the view holds more.
- **The messages go through a port the frame's page gives.** A page
  without an origin cannot be named as the one a message is for, and a
  message sent to "any page" of a window reaches whatever that window shows
  then. So the page says it is ready to the instance's address, with a
  port; the dashboard takes that word from its own frame alone, from a page
  without an origin, and says everything through the port, which only the
  page that gave it holds.
- **It may ask one thing: that a row it was given be opened.** The
  dashboard takes only the messages this exchange knows, and opens only a
  row it gave, for someone at work in the frame: a page that asks by
  itself, or on a dashboard being arranged, would take its reader away
  from the dashboard and from the means to remove it.
- **A widget whose extension is gone says so** where it is drawn, and
  keeps its settings: a base copied to an instance without the extension,
  or an extension the operator removed, loses nothing. Saving such a
  widget keeps the extension it names; no widget is given one the instance
  lacks.

## Rejected

- **A page at an address a member types.** The browser would run whatever
  that address serves the day it is asked, from a host the instance does
  not control, in front of the rows.
- **Code loaded into the application's own page.** It would act with the
  session of whoever looks at it, and could do anything they can.
- **A token handed to the frame.** A credential in code the instance does
  not vouch for, which outlives the visit and reads more than the widget
  shows.
- **Extensions installed from Administration.** An account taken over
  would install code served to everyone. A folder on the machine is the
  operator's, as the instance's settings are.
- **Letting the frame call out,** even to an allowlist: rows would leave
  the instance through a page nobody reads, without the permission that
  taking rows out of a base asks.

## Not now

- **Writing.** An extension that changes rows needs the page to check each
  change against what its reader may write and saw; it reads only.
- **More than a view's rows:** the whole base, another table, aggregates.
- **An option that names a field.** The texts typed are texts; the view
  chooses the fields. A setting that stored a field's name would have to
  follow the field when it is renamed or deleted.
- **Other places than a dashboard:** a row's panel, a view of its own, a
  public link.

## Consequences

- One migration: the kind of widget, added to its type.
- One route without a session, for the extensions' files, and three
  ceilings: the extensions an instance takes, the size of one file, the
  rows a widget gives.
- The folder is the operator's to keep: it is not in the instance's
  backups.
- An extension that needs a library ships it in its folder: nothing is
  loaded from another host.
