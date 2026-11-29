// End-to-end check of Craglog in headless Chrome at phone size, on a small
// synthetic logbook that this file builds. Nothing here is anyone's real data.
// Needs Node 22.13+ (node:sqlite), Google Chrome, and zip/unzip.
// Usage: npm install && node test.mjs [output dir]     (default: tests/out/)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { chromium } from 'playwright';

const APP = path.resolve(import.meta.dirname, '..');
const OUT = path.resolve(process.argv[2] || path.join(import.meta.dirname, 'out'));
const PREFIX = '/craglog/'; // GitHub Pages serves the app under a sub-path
const APP_PORT = 8765;
const MOCK_PORT = 8766;
fs.mkdirSync(OUT, { recursive: true });

// ---------------------------------------------------------------- synthetic logbook

const SITE = 'צוק הדוגמה';
const AIRTABLE = {
  baseId: 'appSynthetic',
  apiBase: `http://localhost:${MOCK_PORT}/v0`,
  tables: [
    { table: 'sites', tableId: 'tblSites',
      fields: { name: 'fldSiteName', location: 'fldSiteLocation' },
      attachments: ['fldSiteFiles'] },
    { table: 'routes', tableId: 'tblRoutes',
      fields: { name: 'fldRouteName', grade: 'fldRouteGrade', status: 'fldRouteStatus' },
      links: { site_id: { field: 'fldRouteSite', table: 'sites' } },
      attachments: ['fldRouteFiles'] },
    { table: 'gear', tableId: 'tblGear', fields: { name: 'fldGearName' }, attachments: ['fldGearFiles'] },
  ],
};

// 3 sites, 8 routes (4 at SITE, 3 with status Redpoint), 2 gear rows, 1 closure.
// closures sorts before routes by name but is positioned after it.
function buildSeed(file) {
  fs.rmSync(file, { force: true });
  const db = new DatabaseSync(file);
  db.exec(`
    CREATE TABLE sites (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, name_en TEXT, slug TEXT UNIQUE, area TEXT, coords TEXT,
      location TEXT, approach TEXT, notes TEXT,
      created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')), airtable_id TEXT UNIQUE);
    CREATE TABLE routes (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL,
      site_id INTEGER REFERENCES sites(id) ON DELETE SET NULL,
      sector TEXT, number INTEGER, grade TEXT, date TEXT, status TEXT, notes TEXT, tags TEXT,
      created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')), airtable_id TEXT UNIQUE);
    CREATE INDEX routes_site ON routes(site_id);
    CREATE TABLE gear (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, quantity INTEGER, manufactured TEXT, status TEXT, notes TEXT,
      created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')), airtable_id TEXT UNIQUE);
    CREATE TABLE closures (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, site_id INTEGER REFERENCES sites(id) ON DELETE SET NULL);
    CREATE TABLE _ui (
      tbl TEXT NOT NULL, col TEXT NOT NULL DEFAULT '', label TEXT, widget TEXT,
      facet INTEGER DEFAULT 0, hidden INTEGER DEFAULT 0, position INTEGER, options TEXT,
      PRIMARY KEY (tbl, col));
    CREATE TABLE _meta (key TEXT PRIMARY KEY, value TEXT);

    INSERT INTO sites (name, name_en, slug, area, coords, location, approach, notes, airtable_id) VALUES
      ('${SITE}', 'Example Cliff', 'example-cliff', 'North', '31.5, 35.4', 'Above the car park', 'Follow the red marks up the gully, twenty minutes', 'Shade after noon', 'recSite1'),
      ('Sample Wall', NULL, 'sample-wall', 'South', NULL, NULL, NULL, NULL, 'recSite2'),
      ('Test Boulders', NULL, 'test-boulders', 'South', NULL, 'Behind the village', NULL, NULL, 'recSite3');
    INSERT INTO routes (name, site_id, sector, number, grade, date, status, notes, airtable_id) VALUES
      ('סדק ראשון', 1, 'הקיר הצפוני', 1, '5c', '2026-01-10', 'on-sight', NULL, 'recRoute1'),
      ('Morning Slab', 1, 'הקיר הצפוני', 2, '6a', '2026-01-10', 'Flash', NULL, 'recRoute2'),
      ('Long Reach', 1, 'Slab', 1, '6b+', '2026-02-14', 'Redpoint', 'Rest on the knee bar before the crux', 'recRoute3'),
      ('הגג', 1, 'Slab', 2, '7a', NULL, 'project', NULL, 'recRoute4'),
      ('Crimp Parade', 2, 'Roof', 1, '6c', '2026-03-01', 'Redpoint', 'Video https://example.com/v/1
Topo https://example.org/topo', 'recRoute5'),
      ('Pocket Line', 2, 'Roof', 2, '6a+', '2026-03-01', 'Redpoint', NULL, 'recRoute6'),
      ('Warm-up', 2, NULL, NULL, '5c', '2026-03-02', 'on-sight', NULL, 'recRoute7'),
      ('Sit Start', 3, NULL, NULL, '6b', NULL, 'Todo', NULL, 'recRoute8');
    INSERT INTO gear (name, quantity, manufactured, status, notes) VALUES
      ('Rope 70 m', 1, '2024-05-01', 'OK', NULL),
      ('Quickdraws', 12, '2022-09-15', 'OK', 'Two are worn');
    INSERT INTO closures (name, site_id) VALUES ('Nesting season', 2);
    UPDATE routes SET tags = ' crack ,shade ' WHERE name = 'Long Reach';
    UPDATE routes SET tags = 'shade' WHERE name = 'Crimp Parade';
    UPDATE routes SET tags = 'no shade' WHERE name = 'Pocket Line';

    INSERT INTO _ui (tbl, col, label, widget, facet, hidden, position, options) VALUES
      ('sites', '', 'אתרי טיפוס', NULL, 0, 0, 1, '{"lead":"count:routes.site_id","list":["name_en"],"sort":"name","filesFirst":true}'),
      ('sites', 'name', 'שם', NULL, 0, 0, 1, NULL),
      ('sites', 'name_en', 'שם באנגלית', NULL, 0, 0, 2, NULL),
      ('sites', 'area', 'אזור', 'select', 1, 0, 3, NULL),
      ('sites', 'coords', 'נקודת ציון', 'geo', 0, 0, 4, NULL),
      ('sites', 'location', 'מיקום', 'textarea', 0, 0, 5, NULL),
      ('sites', 'approach', 'גישה', 'textarea', 0, 0, 6, NULL),
      ('sites', 'notes', 'הערות', 'textarea', 0, 0, 7, NULL),
      ('sites', 'slug', NULL, NULL, 0, 0, 8, NULL),
      ('sites', 'created_at', 'נוצר', NULL, 0, 1, 90, NULL),
      ('sites', 'airtable_id', NULL, NULL, 0, 1, 91, NULL),
      ('routes', '', 'מסלולים', NULL, 0, 0, 2, '{"lead":"grade","list":["status","site_id","sector","date"],"sort":"date DESC"}'),
      ('routes', 'name', 'שם', NULL, 0, 0, 1, NULL),
      ('routes', 'site_id', 'אתר', NULL, 1, 0, 2, NULL),
      ('routes', 'sector', 'סקטור', 'select', 0, 0, 3, '{"scope":"site_id"}'),
      ('routes', 'number', '#', NULL, 0, 0, 4, NULL),
      ('routes', 'grade', 'דירוג', 'select', 1, 0, 5, '{"facetSort":"value"}'),
      ('routes', 'date', 'תאריך', 'date', 0, 0, 6, NULL),
      ('routes', 'status', 'Status', 'select', 1, 0, 7, '{"choices":["on-sight","Flash","Redpoint","project","Todo"]}'),
      ('routes', 'notes', 'Notes', 'textarea', 0, 0, 8, NULL),
      ('routes', 'tags', 'תגיות', 'tags', 1, 0, 9, NULL),
      ('routes', 'created_at', 'נוצר', NULL, 0, 1, 90, NULL),
      ('routes', 'airtable_id', NULL, NULL, 0, 1, 91, NULL),
      ('closures', '', 'סגירות', NULL, 0, 0, 4, NULL),
      ('gear', '', 'ציוד', NULL, 0, 0, 3,'{"lead":"quantity","list":["manufactured","notes"],"sort":"name"}'),
      ('gear', 'quantity', 'כמות', NULL, 0, 0, 2, NULL),
      ('gear', 'manufactured', 'תאריך יצור', 'date', 0, 0, 3, NULL),
      ('gear', 'status', 'Status', 'select', 1, 0, 4, NULL),
      ('gear', 'created_at', 'נוצר', NULL, 0, 1, 90, NULL),
      ('gear', 'airtable_id', NULL, NULL, 0, 1, 91, NULL);

    INSERT INTO _meta VALUES ('title', 'יומן בדיקה'), ('schema_version', '1'), ('lang', 'he');`);
  db.prepare("INSERT INTO _meta VALUES ('airtable', ?)").run(JSON.stringify(AIRTABLE));
  db.close();
}

// ---------------------------------------------------------------- servers

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const app = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (!p.startsWith(PREFIX)) { res.writeHead(404); res.end(); return; }
  p = '/' + p.slice(PREFIX.length);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(APP, p);
  if (!f.startsWith(APP) || !fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}).listen(APP_PORT);

// A stand-in for the Airtable API: two pages of records, attachments served from here too.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNkYPhfz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC', 'base64');
const hits = [];
const mock = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  res.setHeader('access-control-allow-origin', '*');
  res.setHeader('access-control-allow-headers', 'authorization');
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
  hits.push(u.pathname + u.search);
  if (u.pathname.startsWith('/file/')) { res.writeHead(200, { 'content-type': 'image/png' }); res.end(PNG); return; }
  if (u.pathname === '/gone') { res.writeHead(404); res.end(); return; }
  if (req.headers.authorization !== 'Bearer good-token') { res.writeHead(401); res.end('{}'); return; }
  const tableId = u.pathname.split('/')[3];
  const att = (id, name) => ({ id, url: `http://localhost:${MOCK_PORT}/file/${id}`, filename: name, type: 'image/png', size: PNG.length });
  let body = { records: [] };
  if (tableId === 'tblSites') {
    if (!u.searchParams.get('offset')) {
      body = { offset: 'page2', records: [
        { id: 'recSite1', fields: { fldSiteName: SITE + ' CHANGED', fldSiteFiles: [att('attA', 'topo-a.png'), att('attB', 'topo-b.png')] } },
      ] };
    } else {
      body = { records: [
        { id: 'recSiteNew', fields: { fldSiteName: 'New crag', fldSiteLocation: 'somewhere', fldSiteFiles: [{ ...att('attC', 'broken.png'), url: `http://localhost:${MOCK_PORT}/gone` }] } },
      ] };
    }
  } else if (tableId === 'tblRoutes') {
    body = { records: [
      { id: 'recRouteNew', fields: { fldRouteName: 'Mock route', fldRouteGrade: '7a', fldRouteStatus: 'Redpoint', fldRouteSite: ['recSiteNew'], fldRouteFiles: [att('attD', 'send.png')] } },
    ] };
  }
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}).listen(MOCK_PORT);

// ---------------------------------------------------------------- checks

const results = [];
function check(name, cond, detail = '') {
  results.push({ name, ok: !!cond, detail });
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (detail ? '  [' + detail + ']' : ''));
}

const SEED = path.join(OUT, 'seed.sqlite');
buildSeed(SEED);

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'he-IL', acceptDownloads: true });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
const URL0 = `http://localhost:${APP_PORT}${PREFIX}`;
const ready = () => page.waitForFunction(() => document.documentElement.dataset.ready === '1');
const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
const text = (sel) => page.locator(sel).first().innerText();
// "8 rows" -> "8", "3 of 8 rows" -> "3/8", in either language
const rowCount = async () => ((await text('#row-count')).match(/\d+/g) || []).join('/');
const homeCounts = async () => (await page.locator('.lines .line .lead').allInnerTexts()).join(',');
const sql = async (q) => {
  await page.goto(URL0 + '#/sql'); await page.waitForSelector('#sql-text');
  await page.fill('#sql-text', q); await page.click('#sql-run');
  await page.waitForSelector('.sql-out > *');
  return page.locator('.sql-out').innerText();
};
const settle = () => page.waitForTimeout(250);

try {
  // 1. first run
  await page.goto(URL0); await ready();
  check('first run shows the import screen', await page.locator('.welcome #import-input').count() === 1);
  await shot('01-welcome');

  // 2. import the seed database
  await page.setInputFiles('#import-input', SEED);
  await page.waitForSelector('.lines .line');
  check('home lists four tables with counts', await homeCounts() === '3,8,2,1', await homeCounts());
  check('interface switched to Hebrew, right to left', await page.evaluate(() => document.documentElement.dir) === 'rtl');
  await shot('02-home');

  // 3. routes table: facets, search
  await page.goto(URL0 + '#/t/routes'); await page.waitForSelector('.lines .line');
  check('routes list shows 8 rows', await rowCount() === '8', await rowCount());
  await shot('03-routes');
  await page.locator('.chip', { hasText: 'Redpoint' }).click(); await settle();
  check('status facet filters to 3 of 8', await rowCount() === '3/8', await rowCount());
  check('filter is kept in the address', /f\.status=Redpoint/.test(page.url()));
  await page.locator('.chip.on').click(); await settle();
  await page.locator('.chip', { has: page.getByText('shade', { exact: true }) }).click(); await settle();
  check('tag filter finds the 2 rows carrying that label', await rowCount() === '2/8', await rowCount());
  await page.locator('.chip.on').click(); await settle();
  await page.fill('#search', 'צוק'); await page.waitForTimeout(450);
  check('search matches the linked site name (4 routes)', await rowCount() === '4/8', await rowCount());
  await page.fill('#search', 'knee bar'); await page.waitForTimeout(450);
  check('search matches inside notes', await rowCount() === '1/8', await rowCount());
  await page.fill('#search', ''); await page.waitForTimeout(450);

  // 4. row view and edit
  await page.locator('.line', { hasText: 'Crimp Parade' }).click();
  await page.waitForSelector('.row-title');
  check('row page shows grade, linked site and clickable links', (await text('.lead.big')) === '6c' && await page.locator('.field a[href^="#/t/sites/"]').count() === 1 && await page.locator('.rich a[href^="https://example."]').count() === 2);
  await shot('04-route');
  await page.click('#edit-row'); await page.waitForSelector('#save');
  await shot('05-edit');
  await page.selectOption('#f-grade', '6b+');
  await page.fill('#f-notes', 'בדיקה\nsecond line');
  await page.click('#save'); await page.waitForSelector('.row-title');
  check('edit is saved and shown', (await text('.lead.big')) === '6b+' && /בדיקה\nsecond line/.test(await text('.fields')));

  // 5. add a route from a site page
  await page.goto(URL0 + '#/t/sites'); await page.waitForSelector('.lines .line');
  await shot('06-sites');
  await page.locator('.line', { hasText: SITE }).click(); await page.waitForSelector('.row-title');
  check('site page lists its 4 routes', await page.locator('section.block .lines .line').count() === 4);
  const linked = (await page.locator('section.block h2 a.icon-btn').evaluateAll((as) => as.map((a) => a.hash.split('/')[2]))).join(',');
  check('linked lists follow the table order, not the table names', linked === 'routes,closures', linked);
  check('coordinates give Waze and Maps links', await page.locator('.geo a[href="https://waze.com/ul?ll=31.5,35.4&navigate=yes"]').count() === 1 && await page.locator('.geo a[href="https://www.google.com/maps/search/?api=1&query=31.5%2C35.4"]').count() === 1);
  check('files come before the linked rows when the table asks for it', await page.evaluate(() => !!(document.querySelector('#file-input').compareDocumentPosition(document.querySelector('section.block .lines')) & Node.DOCUMENT_POSITION_FOLLOWING)));
  check('an empty files section shows no stray text', !/null|undefined/.test(await page.locator('section.block', { has: page.locator('#file-input') }).innerText()));
  await shot('07-site');
  await page.locator('section.block h2 a.icon-btn').first().click(); await page.waitForSelector('#save');
  const siteSel = await page.locator('#f-site_id option:checked').innerText();
  check('new route form is prefilled with the site', siteSel === SITE, siteSel);
  const sectorOpts = await page.locator('#f-sector option').allInnerTexts();
  check('sector choices are limited to that site', sectorOpts.includes('הקיר הצפוני') && !sectorOpts.includes('Roof'), sectorOpts.length + ' options');
  await page.click('#save');
  check('missing required name is reported', /שם/.test(await text('.status.error')), await text('.status.error'));
  await page.fill('#f-name', 'Test route');
  await page.selectOption('#f-sector', '\u0000new'); await page.fill('#f-sector-new', 'New sector');
  await page.selectOption('#f-status', 'Todo');
  await page.fill('#f-date', '2026-11-16');
  await page.locator('.form .chip', { hasText: 'crack' }).click(); await page.fill('#f-tags', 'multipitch,crack');
  await shot('07b-new-route');
  await page.click('#save'); await page.waitForSelector('.row-title');
  check('new route is created', (await text('.row-title')) === 'Test route');
  const tags = (await page.locator('.tags .pill').allInnerTexts()).join('|');
  check('labels picked and typed are saved once each', tags === 'crack|multipitch', tags);
  const newRouteUrl = page.url();

  // 6. attach files
  const pngPath = path.join(OUT, 'photo.png'); fs.writeFileSync(pngPath, PNG);
  const pdfPath = path.join(OUT, 'topo.pdf'); fs.writeFileSync(pdfPath, '%PDF-1.4\n% test\n');
  await page.setInputFiles('#file-input', [pngPath, pdfPath]);
  await page.waitForFunction(() => document.querySelectorAll('.file-tile').length === 2);
  check('photo and PDF are attached', await page.locator('.file-tile img').count() === 1 && await page.locator('.file-tile .file-doc').count() === 1);
  await shot('08-files');
  await page.locator('.file-tile').first().click(); await page.waitForSelector('.viewer img');
  check('photo opens in the viewer', await page.locator('.viewer img').evaluate((i) => i.complete && i.naturalWidth === 10));
  await page.click('#viewer-close');

  // 7. reload: data is still there
  await page.reload(); await ready(); await page.waitForSelector('.row-title');
  check('after reload the new route and its files are still there', (await text('.row-title')) === 'Test route' && await page.locator('.file-tile').count() === 2);

  // 8. offline
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1500);
  await ctx.setOffline(true);
  await page.goto(URL0 + '#/t/routes'); await page.reload(); await ready(); await page.waitForSelector('.lines .line');
  check('offline: app loads and shows 9 routes', await rowCount() === '9', await rowCount());
  await page.locator('.line', { hasText: 'Test route' }).click(); await page.waitForSelector('.row-title');
  await page.click('#edit-row'); await page.waitForSelector('#save');
  await page.selectOption('#f-status', 'Flash'); await page.click('#save'); await page.waitForSelector('.row-title');
  await page.reload(); await ready(); await page.waitForSelector('.row-title');
  check('offline: an edit survives a reload', /Flash/.test(await page.locator('.fields').first().innerText()));
  await ctx.setOffline(false);

  // 9. backup, erase, restore
  await page.goto(URL0 + '#/settings'); await page.waitForSelector('#prepare-backup');
  await shot('09-settings');
  await page.click('#prepare-backup'); await page.waitForSelector('#save-backup');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#save-backup')]);
  const zipPath = path.join(OUT, dl.suggestedFilename()); await dl.saveAs(zipPath);
  const listing = execFileSync('unzip', ['-l', zipPath]).toString();
  check('backup zip holds the database and both files', /craglog\.sqlite/.test(listing) && (listing.match(/files\//g) || []).length === 2, dl.suggestedFilename());
  check('backup zip passes an integrity test', /No errors detected/.test(execFileSync('unzip', ['-t', zipPath]).toString()));
  await page.click('#prepare-db'); await page.waitForSelector('#save-backup');
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('#save-backup')]);
  const dbPath = path.join(OUT, 'export.sqlite'); await dl2.saveAs(dbPath);
  const exported = new DatabaseSync(dbPath, { readOnly: true });
  const one = (q) => Object.values(exported.prepare(q).get())[0];
  const facts = [one('PRAGMA integrity_check'), one('SELECT count(*) FROM routes'), one('SELECT count(*) FROM _files'), one("SELECT grade FROM routes WHERE name = 'Crimp Parade'")].join(' ');
  exported.close();
  check('exported .sqlite opens outside the app with the edits', facts === 'ok 9 2 6b+', facts);

  await page.click('#erase'); await page.click('#confirm-ok'); await page.waitForSelector('.welcome');
  check('erase empties the device', await page.locator('.welcome').count() === 1);
  await page.setInputFiles('#import-input', zipPath); await page.waitForSelector('.lines .line');
  await page.goto(newRouteUrl); await page.reload(); await ready(); await page.waitForSelector('.row-title');
  await page.waitForFunction(() => document.querySelectorAll('.file-tile').length === 2);
  check('restore from the backup brings back rows and files', (await text('.row-title')) === 'Test route' && await page.locator('.file-tile img').count() === 1);

  // a re-zipped (compressed) backup must open too
  const rezip = path.join(OUT, 'rezipped.zip'); const tmp = path.join(OUT, 'unz');
  fs.rmSync(tmp, { recursive: true, force: true }); fs.rmSync(rezip, { force: true }); fs.mkdirSync(tmp);
  fs.writeFileSync(path.join(tmp, 'stray.txt'), 'not referenced');
  execFileSync('unzip', ['-q', zipPath, '-d', tmp]); fs.writeFileSync(path.join(tmp, 'files', 'orphan.bin'), 'x'); execFileSync('zip', ['-q', '-r', '-9', rezip, '.'], { cwd: tmp });
  await page.goto(URL0 + '#/settings'); await page.waitForSelector('#import-input', { state: 'attached' });
  await page.setInputFiles('#import-input', rezip); await page.click('#confirm-ok'); await page.waitForSelector('.lines .line');
  check('a backup re-zipped with compression imports', await homeCounts() === '3,9,2,1', await homeCounts());
  await page.goto(URL0 + '#/settings'); await page.waitForSelector('#import-input', { state: 'attached' });
  await page.setInputFiles('#import-input', pdfPath); await page.click('#confirm-ok'); await page.waitForTimeout(500);
  const refused = await text('.settings .status:not(:empty)');
  check('a file that is not a database is refused and data kept', /SQLite/.test(refused) && /\n9$/.test(await sql('SELECT count(*) FROM routes')), refused);

  // 10. Airtable fetch against the stand-in API
  await page.goto(URL0 + '#/settings'); await page.waitForSelector('#at-token');
  await page.fill('#at-token', 'bad'); await page.click('#at-start');
  await page.waitForFunction(() => /401/.test(document.querySelector('#at-status').textContent));
  check('Airtable: a wrong token is reported', true);
  await page.fill('#at-token', 'good-token'); await page.click('#at-start');
  await page.waitForFunction(() => /\d/.test(document.querySelector('#at-status').textContent) && !document.querySelector('#at-start').disabled, null, { timeout: 20000 });
  const atStatus = await text('#at-status');
  check('Airtable: 3 files added, 2 rows added, 1 failed download', /^\D*3\D+2\D+1\D*$/.test(atStatus), atStatus);
  check('Airtable: paging was followed', hits.some((x) => /offset=page2/.test(x)));
  const after = await sql("SELECT (SELECT name FROM sites WHERE airtable_id='recSite1') || '|' || (SELECT count(*) FROM _files WHERE airtable_id IN ('attA','attB','attD')) || '|' || (SELECT s.name FROM routes r JOIN sites s ON s.id = r.site_id WHERE r.name='Mock route')");
  check('Airtable: local text kept, files linked, new route linked to new site', after.endsWith(`\n${SITE}|3|New crag`), after.split('\n').pop());
  await page.goto(URL0 + '#/settings'); await page.waitForSelector('#at-token');
  await page.fill('#at-token', 'good-token'); await page.click('#at-start');
  await page.waitForFunction(() => /\d/.test(document.querySelector('#at-status').textContent) && !document.querySelector('#at-start').disabled, null, { timeout: 20000 });
  check('Airtable: running again adds nothing twice', /^\D*0\D+0\D+1\D*$/.test(await text('#at-status')), await text('#at-status'));

  // 11. delete a row with files
  await page.goto(newRouteUrl); await page.waitForSelector('#delete-row');
  await page.click('#delete-row'); await page.click('#confirm-ok'); await page.waitForSelector('#row-count');
  const left = await sql("SELECT (SELECT count(*) FROM routes WHERE name='Test route') || '|' || (SELECT count(*) FROM _files WHERE tbl='routes')");
  const onDisk = await page.evaluate(async () => { const d = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('craglog')).getDirectoryHandle('files'); let n = 0; for await (const _ of d.keys()) n++; return n; });
  check('deleting a row removes its files from the device', /0\|1$/.test(left) && onDisk === 3, left.split('\n').pop() + ' files on device: ' + onDisk);

  // 12. SQL page and English
  await sql('SELECT grade, count(*) AS n FROM routes GROUP BY 1 ORDER BY 2 DESC');
  await shot('10-sql');
  await page.goto(URL0 + '#/settings'); await page.waitForSelector('#lang');
  await page.selectOption('#lang', 'en'); await settle();
  await page.goto(URL0 + '#/t/routes'); await page.waitForSelector('.lines .line');
  check('English interface is left to right', await page.evaluate(() => document.documentElement.dir) === 'ltr' && /rows/.test(await text('#row-count')));
  await shot('11-routes-en');

  // 13. second tab is refused
  const page2 = await ctx.newPage();
  await page2.goto(URL0); await page2.waitForSelector('.welcome');
  check('a second tab is told the logbook is already open', /כבר פתוח|already open/.test(await page2.locator('.welcome').innerText()), (await page2.locator('.welcome').innerText()).slice(0, 40));
  await page2.close();

  // dark mode screenshot
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(URL0 + '#/t/sites'); await page.waitForSelector('.lines .line'); await shot('12-dark');
} catch (e) {
  check('test run completed', false, e.message.split('\n')[0]);
  await shot('99-failure').catch(() => {});
}
check('no errors in the browser console', errors.filter((e) => !/401|404|Failed to load resource/.test(e)).length === 0, errors.slice(0, 3).join(' || '));
await browser.close(); app.close(); mock.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} of ${results.length} checks passed`);
process.exit(failed ? 1 : 0);
