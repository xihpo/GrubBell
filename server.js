/* GrubBell — LAN sync server for the two-laptop demo.
   Serves the site as static files, keeps the shared state in SQLite
   (grubbell.db: one table per app table, each row id + JSON; orders also get
   real columns so a SQL query can be shown live), and relays every tx()
   commit between laptops over Socket.IO. The server is the authority: every
   accepted push gets a new monotonic rev, broadcast to ALL clients.
   Run: npm start  (Node 22.5+; uses the built-in node:sqlite) */
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const http = require('node:http');
const express = require('express');
const { Server } = require('socket.io');

let Database;
try { Database = require('node:sqlite').DatabaseSync; }
catch (e) { Database = require('better-sqlite3'); }

const PORT = Number(process.env.PORT || 3000);
const ROOT = __dirname;
const DB_FILE = path.join(ROOT, 'grubbell.db');

/* ---------- app tables (must match GB.TABLE_INFO in js/backend.js) ---------- */
const TABLES = ['roles', 'users', 'customerProfiles', 'vendorProfiles', 'vendorApplications', 'vendorStaff', 'productCategories', 'products', 'inventoryAdjustments', 'stockReservations', 'shoppingCarts', 'orders', 'orderItems', 'orderStatusHistory', 'pickupSchedules', 'pickupReservations', 'payments', 'transactions', 'refundRequests', 'refundRecords', 'supportTickets', 'supportMessages', 'notifications', 'customerRatings', 'promotions', 'loyaltyRewards', 'favorites', 'salesReports', 'auditLogs', 'settings'];

let rev = 1; // server authority: monotonic, bumped on every accepted push/reset (persisted, loaded in loadState)

const db = new Database(DB_FILE);
db.exec('PRAGMA journal_mode = WAL;');
process.on('exit', () => { try { db.close(); } catch (e) { } });

/* ---------- schema ---------- */
function defineTables() {
  for (const t of TABLES) {
    if (t === 'orders') {
      db.exec(`CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY, data TEXT NOT NULL,
        ref TEXT, status TEXT, customer_id TEXT, vendor_id TEXT,
        total REAL, placed_at INTEGER)`);
    } else {
      db.exec(`CREATE TABLE IF NOT EXISTS ${t} (id TEXT PRIMARY KEY, data TEXT NOT NULL)`);
    }
  }
  db.exec(`CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)`);
}
defineTables();

/* ---------- seed on first run: load the browser seed code and run GB.seed() ---------- */
function loadState() {
  const row = db.prepare(`SELECT v FROM meta WHERE k = 'state'`).get();
  const revRow = db.prepare(`SELECT v FROM meta WHERE k = 'rev'`).get();
  if (revRow) rev = +revRow.v || 1; // rev survives restarts so reconnecting clients stay in sync
  if (row) { try { return JSON.parse(row.v); } catch (e) { console.error('grubbell.db state unreadable, reseeding:', e.message); } }
  console.log('First run: seeding grubbell.db from GB.seed()…');
  const G = globalThis;
  require(path.join(ROOT, 'js', 'util.js'));
  require(path.join(ROOT, 'js', 'backend.js'));
  require(path.join(ROOT, 'js', 'seed.js'));
  const state = G.GB.seed();
  saveState(state);
  return state;
}

function saveState(state, withRev) {
  if (withRev) { try { db.prepare(`INSERT OR REPLACE INTO meta (k, v) VALUES ('rev', ?)`).run(String(withRev)); } catch (e) { } }
  const tx = db.exec('BEGIN');
  try {
    for (const t of TABLES) {
      db.prepare(`DELETE FROM ${t}`).run();
      const rows = state[t] || [];
      if (t === 'orders') {
        const ins = db.prepare(`INSERT OR REPLACE INTO orders (id, data, ref, status, customer_id, vendor_id, total, placed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
        for (const r of rows) ins.run(r.id, JSON.stringify(r), r.ref, r.status, r.customerId, r.vendorId, r.total, Math.round(r.placedAt));
      } else {
        const ins = db.prepare(`INSERT OR REPLACE INTO ${t} (id, data) VALUES (?, ?)`);
        for (const r of rows) ins.run(r.id, JSON.stringify(r));
      }
    }
    db.prepare(`INSERT OR REPLACE INTO meta (k, v) VALUES ('state', ?)`).run(JSON.stringify(state));
    db.exec('COMMIT');
  } catch (e) { try { db.exec('ROLLBACK'); } catch (e2) { } throw e; }
}

let state = loadState();

/* ---------- demo query log (a statement you can show during the demo) ---------- */
const DEMO_SQL = `SELECT ref, status, customer_id, total, placed_at FROM orders ORDER BY placed_at DESC LIMIT 10;`;

/* ---------- app ---------- */
const app = express();
app.disable('x-powered-by');
app.get('/demo-query', (req, res) => {
  const rows = db.prepare(DEMO_SQL).all();
  res.type('text/plain').send('sqlite> ' + DEMO_SQL + '\n\n' + rows.map((r) => `${r.ref}  ${r.status.padEnd(20)} ${String(r.customer_id).padEnd(4)} ₱${Number(r.total).toFixed(2)}`).join('\n'));
});
// Socket.IO client served locally so the demo works with no internet
app.get('/socket.io/socket.io.js', (req, res) => res.sendFile(require.resolve('socket.io/client-dist/socket.io.min.js')));
app.use(express.static(ROOT, { index: 'pages/index.html', extensions: ['html'] }));

const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 12e6 }); // full state JSON fits

io.on('connection', (sock) => {
  sock.emit('state', { state, rev });
  sock.on('hello', (x, ack) => { if (typeof ack === 'function') ack({ state, rev }); });
  sock.on('push', (msg, ack) => {
    const s = msg && msg.state;
    if (!s || !s.meta || typeof s.meta.version !== 'number') { if (typeof ack === 'function') ack({ ok: false, rev }); return; }
    if (s.meta.schema !== (state.meta && state.meta.schema)) { if (typeof ack === 'function') ack({ ok: false, rev }); return; }
    // Server is the authority: always accept the newest push we haven't seen,
    // assign the next rev, and broadcast {state, rev} to ALL clients (the
    // sender too — it just adopted its own state, cheap and keeps everyone
    // on the same rev).
    if (s === state || JSON.stringify(s) === JSON.stringify(state)) { // no-op re-push (tick etc.)
      if (typeof ack === 'function') ack({ ok: true, rev, noop: true });
      return;
    }
    state = s; rev++;
    try { saveState(state, rev); } catch (e) { console.error("SQLite save failed:", e.message); }
    console.log('pushed rev', rev); // debug: accepted a client push
    io.emit('state', { state, rev });
    if (typeof ack === 'function') ack({ ok: true, rev });
  });
  sock.on('poll', (x, ack) => { if (typeof ack === 'function') ack({ rev }); }); // cheap safety-net check
  sock.on('reset', (x, ack) => {
    // Re-seed on the server using the browser seed (same as first run).
    const G = globalThis;
    require(path.join(ROOT, 'js', 'backend.js'));
    require(path.join(ROOT, 'js', 'seed.js'));
    state = G.GB.seed();
    rev++;
    try { saveState(state, rev); } catch (e) { console.error("SQLite save failed:", e.message); }
    io.emit('reset', { state, rev });
    if (typeof ack === 'function') ack({ ok: true, rev });
  });
});

/* ---------- print LAN URLs ---------- */
function lanIPs() {
  const out = [];
  for (const ifs of Object.values(os.networkInterfaces())) for (const i of ifs || []) if (i.family === 'IPv4' && !i.internal) out.push(i.address);
  return out;
}
server.listen(PORT, '0.0.0.0', () => {
  const ips = lanIPs();
  console.log('');
  console.log('  GrubBell demo server — SQLite: ' + DB_FILE);
  console.log('  This laptop (host):        http://localhost:' + PORT);
  for (const ip of ips) console.log(`  Other laptop (open this):  http://${ip}:${PORT}`);
  if (!ips.length) console.log('  (No LAN IP found — connect both laptops to the same Wi-Fi and check Windows firewall.)');
  console.log('  Demo SQL query:            http://localhost:' + PORT + '/demo-query');
  console.log('');
});
