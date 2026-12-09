/* Two-client sync test: emulates laptop A (customer) and laptop B (vendor)
   with two separate Socket.IO connections, driving the real GB.api like the
   browser does, and checks each change reaches the other side within ~1s. */
'use strict';
const path = require('node:path');
const { io } = require('socket.io-client');
const G = globalThis;
require('./js/util.js'); require('./js/backend.js'); require('./js/seed.js');
const GB = G.GB;

// fake localStorage per "laptop"
function fakeLS() { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; } }; }

function laptop(name) {
  const ls = fakeLS();
  Object.defineProperty(G, 'localStorage', { value: ls, configurable: true });
  delete require.cache[path.join(__dirname, 'js', 'util.js')];
  delete require.cache[path.join(__dirname, 'js', 'backend.js')];
  delete require.cache[path.join(__dirname, 'js', 'seed.js')];
  for (const k of Object.keys(GB)) delete GB[k];
  G.GB = G.GB || GB; // keep same object identity? no: backend re-creates; we re-require into a fresh object
  const GB2 = {};
  G.GB = GB2;
  require('./js/util.js'); require('./js/backend.js'); require('./js/seed.js');
  const B = G.GB;
  B.store.init();
  const sock = io('http://localhost:3000', { transports: ['websocket'] });
  const pushes = []; let pushedVersion = -1, lastLoaded = -Infinity, inFlight = false;
  const q = [];
  const drain = () => { if (inFlight || !sock.connected) return; const s = B.store.S; if (!s || s.meta.version <= pushedVersion) return; inFlight = true; const v = s.meta.version; sock.emit('push', { version: v, state: s }, (ack) => { inFlight = false; if (ack && ack.ok) pushedVersion = v; else if (ack && ack.state && ack.state.meta.version > B.store.S.meta.version) adopt(ack.state); drain(); }); };
  function adopt(s) { if (!s || !s.meta || s.meta.version <= B.store.S.meta.version || s.meta.version <= lastLoaded) return; lastLoaded = s.meta.version; B.store._setState(s); B.store.resetFrom(s); }
  B.store.onPush(() => { pushes.push(B.store.S.meta.version); Promise.resolve().then(drain); });
  sock.on('connect', () => { sock.emit('hello', {}, (ack) => { if (ack && ack.state && ack.state.meta.version > B.store.S.meta.version) adopt(ack.state); else if (ack) pushedVersion = ack.version; drain(); }); });
  sock.on('state', (m) => { adopt(m.state); });
  sock.on('reset', (m) => { lastLoaded = m.state.meta.version - 1; B.store.resetFrom(m.state); pushedVersion = m.version; });
  return new Promise((res) => sock.on('connect', () => res({ name, sock, B, pushes })));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, ms, what) {
  const t0 = Date.now();
  for (;;) { try { const v = fn(); if (v) return [v, Date.now() - t0]; } catch (e) { } if (Date.now() - t0 > ms) throw new Error('timeout waiting for ' + what); await sleep(40); }
}

(async () => {
  const A = await laptop('A-customer');
  const Bd = await laptop('B-vendor');
  await sleep(300);
  const BA = A.B, BB = Bd.B;
  const ids = BA.store.S.meta.ids;
  const andrea = ids.C.andrea, nena = ids.VU.nena;
  const ok = (label, cond, extra) => console.log((cond ? 'PASS' : 'FAIL') + '  ' + label + (extra ? '  (' + extra + ')' : ''));
  const fail = (m) => { console.log('FAIL  ' + m); process.exitCode = 1; };

  // find an adobo at Nena's
  const adobo = BA.store.S.products.find((p) => p.name === 'Chicken Adobo Rice Meal');

  // 1. Andrea places an order (cash) via the real API
  BA.api.cartAdd({ id: andrea }, adobo.id, 2, true);
  const slots = BA.q.slotsFor(ids.V.nena);
  const order = BA.api.placeOrder({ id: andrea }, { method: 'cash', slotKey: slots[0].key, notes: '' });
  ok('order placed on A', !!order.ref, order.ref + ' ₱' + order.total);

  // 2. it must appear on B within ~1s, and Nena gets the new-order notification
  const [bOrder, ms1] = await waitFor(() => BB.store.S.orders.find((o) => o.ref === order.ref && o.status === 'awaiting_acceptance'), 1500, 'order on B');
  ok('order on B', !!bOrder, ms1 + ' ms');
  const [notif, ms2] = await waitFor(() => BB.q.notifs(nena).find((n) => n.title === 'New order ' + order.ref), 1500, 'vendor notif');
  ok('new-order notification for Nena', !!notif, ms2 + ' ms');

  // 3. vendor: accept → start → ready, each visible on A
  BB.api.vendorAction({ id: nena }, order.orderId, 'accept');
  const [, ms3] = await waitFor(() => BA.store.S.orders.find((o) => o.ref === order.ref && o.status === 'received'), 1500, 'received on A');
  ok('accept → received on A', true, ms3 + ' ms');
  BB.api.vendorAction({ id: nena }, order.orderId, 'start');
  const [, ms4] = await waitFor(() => BA.store.S.orders.find((o) => o.ref === order.ref && o.status === 'preparing'), 1500, 'preparing on A');
  ok('start → preparing on A', true, ms4 + ' ms');
  BB.api.vendorAction({ id: nena }, order.orderId, 'ready');
  const [, ms5] = await waitFor(() => BA.store.S.orders.find((o) => o.ref === order.ref && o.status === 'ready'), 1500, 'ready on A');
  ok('ready on A (with pickup code notif)', !!BA.q.notifs(andrea).find((n) => n.kind === 'ready' && n.body.includes(order.ref)), ms5 + ' ms');

  // 4. confirm pickup with the 4-digit code
  const code = BA.store.S.orders.find((o) => o.ref === order.ref).pickupCode;
  BB.api.vendorAction({ id: nena }, order.orderId, 'confirmPickup', { code, cashReceived: true });
  const [, ms6] = await waitFor(() => BA.store.S.orders.find((o) => o.ref === order.ref && o.status === 'completed'), 1500, 'completed on A');
  ok('pickup confirmed → completed on A', true, ms6 + ' ms');

  // 5. reset from A's side (shell does this via socket): server resets, B follows
  A.sock.emit('reset', {}, async (ack) => {
    ok('server reset ack', ack && ack.ok, 'v' + (ack && ack.version));
    try {
      const [, ms7] = await waitFor(() => BB.store.S.orders.length < 300 && BB.store.S.meta.version >= ack.version, 2000, 'reset on B');
      ok('reset reached B (state re-seeded)', BB.store.S.orders.some((o) => o.ref === 'GB-261210-0281') || BB.store.S.orders.length < 300, ms7 + ' ms, v' + BB.store.S.meta.version);
      console.log('DONE');
      A.sock.close(); Bd.sock.close();
      process.exit(process.exitCode || 0);
    } catch (e) { fail(e.message); A.sock.close(); Bd.sock.close(); process.exit(1); }
  });
})().catch((e) => { console.error('TEST CRASH:', e.message); process.exit(1); });
