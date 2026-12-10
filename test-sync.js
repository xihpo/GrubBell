/* Three-client sync test: emulates three laptops (customer Andrea, vendor
   Nena, admin Carla) with separate Socket.IO connections, driving the real
   GB.api like the browser does, and checks every change reaches BOTH other
   clients within ~1s — including a vendor client left idle so its local
   meta.version ticks past the incoming broadcast's version. */
'use strict';
const path = require('node:path');
const { io } = require('socket.io-client');
const G = globalThis;
require('./js/util.js'); require('./js/backend.js'); require('./js/seed.js');
const GB = G.GB;
// fake localStorage per "laptop"
function fakeLS() { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; } }; }
let logs = true;
function laptop(name) {
  const ls = fakeLS();
  Object.defineProperty(G, 'localStorage', { value: ls, configurable: true });
  delete require.cache[path.join(__dirname, 'js', 'util.js')];
  delete require.cache[path.join(__dirname, 'js', 'backend.js')];
  delete require.cache[path.join(__dirname, 'js', 'seed.js')];
  const GB2 = {};
  G.GB = GB2;
  require('./js/util.js'); require('./js/backend.js'); require('./js/seed.js');
  const B = G.GB;
  B.store.init();
  const sock = io('http://localhost:3000', { transports: ['websocket'] });
  let lastRev = -Infinity, pushSentFor = null, pendingPush = false, inFlight = false;
  const q = [];
  function adopt(s, rev, why) {
    if (!s || !s.meta || s.meta.schema !== B.SCHEMA) { if (logs) console.log(`  [${name}] ignored rev ${rev} (bad state)`); return; }
    if (rev <= lastRev) { if (logs) console.log(`  [${name}] ignored rev ${rev} (have ${lastRev})`); return; }
    if (s === B.store.S || JSON.stringify(s) === JSON.stringify(B.store.S)) { lastRev = rev; return; }
    if (logs) console.log(`  [${name}] applied rev ${rev} (${why})`);
    lastRev = rev; pushSentFor = JSON.stringify(s);
    B.store._setState(s); B.store.resetFrom(s);
  }
  function sendPush() {
    if (inFlight || !sock.connected) return;
    const s = B.store.S;
    if (!s || s === pushSentFor || JSON.stringify(s) === pushSentFor) return;
    inFlight = true; pushSentFor = JSON.stringify(s);
    sock.emit('push', { state: s }, (ack) => {
      inFlight = false;
      if (ack && ack.ok) { if (logs) console.log(`  [${name}] pushed rev ${ack.rev}`); lastRev = Math.max(lastRev, ack.rev); }
      else if (ack && ack.state) adopt(ack.state, ack.rev, 'push refused');
      if (pendingPush) { pendingPush = false; sendPush(); } else drain();
    });
  }
  const drain = () => { Promise.resolve().then(sendPush); };
  B.store.onPush(drain);
  sock.on('connect', () => { sock.emit('hello', {}, (ack) => { if (ack) { if (ack.rev > lastRev) lastRev = ack.rev; if (ack.state) adopt(ack.state, ack.rev, 'hello'); } pushSentFor = null; sendPush(); }); });
  sock.on('state', (m) => adopt(m.state, m.rev, 'broadcast'));
  sock.on('reset', (m) => { lastRev = m.rev; pushSentFor = JSON.stringify(m.state); B.store._setState(m.state); B.store.resetFrom(m.state); });
  return new Promise((res) => sock.on('connect', () => res({ name, sock, B })));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, ms, what) {
  const t0 = Date.now();
  for (;;) { try { const v = fn(); if (v) return [v, Date.now() - t0]; } catch (e) { } if (Date.now() - t0 > ms) throw new Error('timeout waiting for ' + what); await sleep(25); }
}
(async () => {
  const A = await laptop('A-customer-Andrea');
  const N = await laptop('B-vendor-Nena');
  const C = await laptop('C-admin-Carla');
  await sleep(300);
  logs = false; // quiet during setup
  const BA = A.B, BN = N.B, BC = C.B;
  const ids = BA.store.S.meta.ids;
  const andrea = ids.C.andrea, nena = ids.VU.nena;
  const ok = (label, cond, extra) => console.log((cond ? 'PASS' : 'FAIL') + '  ' + label + (extra ? '  (' + extra + ')' : ''));
  const fail = (m) => { console.log('FAIL  ' + m); process.exitCode = 1; };
  const adobo = BA.store.S.products.find((p) => p.name === 'Chicken Adobo Rice Meal');

  // 1. Andrea places an order (cash) via the real API
  logs = true;
  BA.api.cartAdd({ id: andrea }, adobo.id, 2, true);
  const slots = BA.q.slotsFor(ids.V.nena);
  const order = BA.api.placeOrder({ id: andrea }, { method: 'cash', slotKey: slots[0].key, notes: '' });
  ok('order placed on A', !!order.ref, order.ref + ' ₱' + order.total);
  // 2. it must appear on BOTH Nena and Carla within ~1s
  const [bOrder, ms1] = await waitFor(() => BN.store.S.orders.find((o) => o.ref === order.ref && o.status === 'awaiting_acceptance'), 1000, 'order on Nena');
  ok('order on Nena (vendor)', !!bOrder, ms1 + ' ms');
  const [cOrder, ms2] = await waitFor(() => BC.store.S.orders.find((o) => o.ref === order.ref && o.status === 'awaiting_acceptance'), 1000, 'order on Carla');
  ok('order on Carla (admin)', !!cOrder, ms2 + ' ms');
  const [notif, ms3] = await waitFor(() => BN.q.notifs(nena).find((n) => n.title === 'New order ' + order.ref), 1000, 'vendor notif');
  ok('new-order notification for Nena', !!notif, ms3 + ' ms');

  // 3. vendor: accept → start → ready, each visible on BOTH Andrea and Carla
  logs = false;
  BN.api.vendorAction({ id: nena }, order.orderId, 'accept');
  logs = true;
  const [, ms4] = await waitFor(() => BA.store.S.orders.find((o) => o.ref === order.ref && o.status === 'received'), 1000, 'received on A');
  ok('accept → received on Andrea', true, ms4 + ' ms');
  const [, ms5] = await waitFor(() => BC.store.S.orders.find((o) => o.ref === order.ref && o.status === 'received'), 1000, 'received on Carla');
  ok('accept → received on Carla', true, ms5 + ' ms');
  logs = false;
  BN.api.vendorAction({ id: nena }, order.orderId, 'start');
  BN.api.vendorAction({ id: nena }, order.orderId, 'ready');
  logs = true;
  const [, ms6] = await waitFor(() => BA.store.S.orders.find((o) => o.ref === order.ref && o.status === 'ready'), 1000, 'ready on A');
  ok('start+ready → ready on Andrea', true, ms6 + ' ms');
  const [, ms7] = await waitFor(() => BC.store.S.orders.find((o) => o.ref === order.ref && o.status === 'ready'), 1000, 'ready on Carla');
  ok('start+ready → ready on Carla', true, ms7 + ' ms');

  // 4. confirm pickup with the 4-digit code
  logs = false;
  const code = BA.store.S.orders.find((o) => o.ref === order.ref).pickupCode;
  BN.api.vendorAction({ id: nena }, order.orderId, 'confirmPickup', { code, cashReceived: true });
  logs = true;
  const [, ms8] = await waitFor(() => BA.store.S.orders.find((o) => o.ref === order.ref && o.status === 'completed'), 1000, 'completed on A');
  ok('pickup confirmed → completed on Andrea', true, ms8 + ' ms');
  const [, ms9] = await waitFor(() => BC.store.S.orders.find((o) => o.ref === order.ref && o.status === 'completed'), 1000, 'completed on Carla');
  ok('pickup confirmed → completed on Carla', true, ms9 + ' ms');

  // 5. THE REGRESSION CASE: Nena idle for 60s of ticks — her local meta.version
  //    climbs above the server's — then Andrea places a new order. Nena must
  //    still apply it (rev-based, not version-based).
  logs = false;
  const before = BN.store.S.meta.version;
  for (let i = 0; i < 7; i++) { BN.store.tx(() => { BN.store.S.meta.clock.offset += 1; }); } // 7 no-op-ish txs: version climbs locally
  console.log('  [idle sim] Nena local version ' + before + ' → ' + BN.store.S.meta.version + ' (above server)');
  await sleep(400); // let her pushes settle
  BA.api.cartAdd({ id: andrea }, adobo.id, 1, true);
  const order2 = BA.api.placeOrder({ id: andrea }, { method: 'cash', slotKey: slots[1] ? slots[1].key : slots[0].key, notes: '' });
  logs = true;
  const [o2n, ms10] = await waitFor(() => BN.store.S.orders.find((o) => o.ref === order2.ref && o.status === 'awaiting_acceptance'), 1500, 'order2 on idle Nena');
  ok('order2 on idle Nena (local version was higher)', !!o2n, ms10 + ' ms');
  const [o2c, ms11] = await waitFor(() => BC.store.S.orders.find((o) => o.ref === order2.ref && o.status === 'awaiting_acceptance'), 1500, 'order2 on Carla');
  ok('order2 on Carla', !!o2c, ms11 + ' ms');

  // 6. reset from A's side (shell does this via socket): everyone follows
  logs = false;
  A.sock.emit('reset', {}, async (ack) => {
    ok('server reset ack', ack && ack.ok, 'rev ' + (ack && ack.rev));
    logs = true;
    try {
      const [, ms12] = await waitFor(() => BN.store.S.orders.length < 300 && BN.store.S.meta.version < before + 50, 2000, 'reset on Nena');
      ok('reset reached Nena (state re-seeded)', BN.store.S.orders.length < 300, ms12 + ' ms');
      const [, ms13] = await waitFor(() => BC.store.S.orders.length < 300, 2000, 'reset on Carla');
      ok('reset reached Carla', BC.store.S.orders.length < 300, ms13 + ' ms');
      console.log('DONE');
      A.sock.close(); N.sock.close(); C.sock.close();
      process.exit(process.exitCode || 0);
    } catch (e) { fail(e.message); A.sock.close(); N.sock.close(); C.sock.close(); process.exit(1); }
  });
})().catch((e) => { console.error('TEST CRASH:', e.message); process.exit(1); });
