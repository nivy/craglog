# Craglog

A small offline table browser and editor that runs in the browser on top of a
SQLite file kept on the device. It borrows its shape from Datasette (table
pages, facets, row pages) and adds editing, attachments and backups.

The app is static files only. There is no server and no account. The code in
this repository contains no data: the database and attachments live in the
browser's private storage on each device.

## Put it on GitHub Pages

1. Create a public repository and add these files at its root.
2. In the repository: Settings → Pages → Deploy from a branch → `main`, `/ (root)`.
3. The app is then at `https://<user>.github.io/<repo>/`.

Anything published through Pages is public, so never commit a database or a
backup to this repository.

## Install on an iPhone

1. Open the Pages address in Safari.
2. Share → Add to Home Screen.
3. Open it from the Home Screen icon, then import your `.sqlite` file or a
   backup `.zip`.

Import from the Home Screen app, not from the Safari tab: iOS gives the two
separate storage, and only the Home Screen app is exempt from Safari's
seven-day cleanup of unused website data. After the first launch with a
connection, the app works with no network.

## Where things are stored

| What | Where |
| --- | --- |
| App code | This site, cached on the device by `sw.js` |
| Database | One SQLite file in the browser's private file system (OPFS), under `craglog/` |
| Photos and PDFs | Files next to the database, in the same private storage |

Removing the Home Screen app, or clearing website data, deletes the database
and files. Settings → Backup produces one `.zip` with the database and all
files; save it to Files or iCloud Drive. Settings → Restore reads that zip (or
a bare `.sqlite` file) back in. The app counts changes since the last backup
and shows the count on the home page.

The exported `.sqlite` is an ordinary SQLite database. It opens in the
`sqlite3` shell, Datasette, or DuckDB (`ATTACH 'craglog.sqlite' (TYPE sqlite)`),
and a copy edited on a computer can be imported back.

## Updating the app

Push changes to the repository. Each device answers from its cache first and
refreshes in the background, so a new version appears on the launch after the
next one made with a connection.

## How the interface is built from the database

- Every table whose name does not start with `_` is listed.
- A column declared with `REFERENCES other(id)` becomes a link and a picker,
  and the other table's row page lists the rows that point at it.
- Column types pick the input: `INTEGER`/`REAL` give a number field, a column
  named `date` or `*_date` gives a date field, `notes`/`description` give a
  multi-line field.

The optional `_ui` table refines this. One row per column, plus one row per
table with `col = ''`:

| Column | Meaning |
| --- | --- |
| `label` | Name shown instead of the table or column name |
| `widget` | `text`, `textarea`, `date`, `number`, `select`, `tags` or `geo` |
| `facet` | `1` shows the column as filter chips above the list |
| `hidden` | `1` moves the column under "More details" and out of the form |
| `position` | Order of tables and of columns |
| `options` | JSON, see below |

Table options: `lead` (column shown in the fixed first slot of each line, or
`count:<table>.<column>` to count rows that point here), `list` (columns shown
under the name), `sort` (for example `date DESC`), `labelCol` (the column that
titles a row; one that points at another table gives that row's name),
`filesFirst` (`true` shows a row's files above the rows that point at it).

On a row's page, the lines that point at it do not repeat it: a line titled by
that row takes its first `list` column as its title, and a column both tables
have is left out when every line carries the row's own value.

Column options: `choices` (fixed list for a `select`), `scope` (limit a
`select`'s suggestions to rows sharing another column's value), `facetSort`
(`value` to order chips by value instead of by count).

A `tags` column holds several labels as text, `first, second`. The form
offers the labels already in use as switches and takes new ones separated by
commas; as a facet, each label is its own filter chip.

A `geo` column holds coordinates as text, `latitude, longitude` (the form
Google Maps copies), and the row page adds links that open the point in Waze
and in Google Maps.

Other `_` tables: `_files` (one row per attachment: table, row id, file name,
stored path) and `_meta` (key/value: `title`, `last_backup`,
`dirty`).

`_marks` lets a picture stored on one row also show on other rows, for example
a photo of a wall on each of its routes. One row per picture and row:
`file_id`, `tbl`, `row_id`, and optionally where that row is in the picture:
`x`, `y` (a ring) and `line` (a tinted path, JSON `[[x, y], …]`), all as
fractions of the picture's width and height. The highlight is drawn over the
picture and can be switched off; the file itself is not changed. Marks are
written into the database from outside the app.

The interface is in Hebrew, right to left.

New tables and columns are made in the database file itself, with any SQLite
tool, outside the app; the interface picks them up when the file is imported.

## Limits

- One open tab at a time. A second tab says so and stops.
- Needs a browser with OPFS and module workers: Safari 16.4+, Chrome 108+,
  Firefox 111+. Private Browsing has no persistent storage.
- Photos larger than 2400 px on the long side are scaled down when added.
- No sync between devices. Moving data means exporting a backup on one device
  and importing it on the other.

## Third-party parts

- `lib/sqlite/` is the official SQLite WebAssembly build
  (`@sqlite.org/sqlite-wasm` 3.54.1), public domain / Apache-2.0 wrapper.
- `fonts/` is IBM Plex Sans Hebrew, SIL Open Font License 1.1 (`fonts/OFL.txt`).
