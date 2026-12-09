/* GrubBell — simulated centralized backend.
   One state object holds every table. Every change goes through tx(), which re-reads the latest saved copy,
   applies the change atomically (all or nothing), saves it, and notifies every open interface/tab. */
(function (G) {
  const GB = G.GB; const U = GB.util;
  const KEY = 'grubbell.state.v1', VKEY = 'grubbell.version.v1';
  let S = null, listeners = [], quiet = 0, persistOn = true;

  /* ---------------- persistence + live sync ---------------- */
  const ls = (() => { try { const k = '__gb_t'; G.localStorage.setItem(k, '1'); G.localStorage.removeItem(k); return G.localStorage; } catch (e) { return null; } })();
  let bc = null; try { if (typeof window !== 'undefined') bc = new G.BroadcastChannel('grubbell'); } catch (e) { bc = null; }
  const readStored = () => { if (!ls) return null; try { const raw = ls.getItem(KEY); return raw ? JSON.parse(raw) : null; } catch (e) { return null; } };
  const storedVersion = () => { if (!ls) return -1; try { return +(ls.getItem(VKEY) || -1); } catch (e) { return -1; } };
  function persist() {
    if (!persistOn || !ls) return;
    try { ls.setItem(KEY, JSON.stringify(S)); ls.setItem(VKEY, String(S.meta.version)); firePush(); }
    catch (e) { // storage full: drop uploaded photos (the illustrations still show) and retry once
      S.products.forEach((p) => { p.image = null; });
      try { ls.setItem(KEY, JSON.stringify(S)); ls.setItem(VKEY, String(S.meta.version)); } catch (e2) { /* keep in memory */ }
    }
  }
  function emit(remote) { if (quiet) return; listeners.forEach((f) => { try { f(remote); } catch (e) { console.error(e); } }); if (!remote && bc && persistOn) try { bc.postMessage({ v: S.meta.version }); } catch (e) { } }
  const pushHooks = []; // LAN demo sync: fired after every persist() with fresh saved state (see js/sync.js)
  function firePush() { if (quiet || !persistOn) return; const snap = S; pushHooks.forEach((f) => { try { f(snap); } catch (e) { console.error(e); } }); }
  function syncFromStorage() { if (!S || !persistOn || !ls) return false; const v = storedVersion(); if (v > S.meta.version) { const st = readStored(); if (st) { S = st; return true; } } return false; }
  const onRemote = () => { if (syncFromStorage()) emit(true); };
  if (bc) bc.onmessage = onRemote;
  if (G.addEventListener) G.addEventListener('storage', (e) => { if (e.key === VKEY) onRemote(); });

  class GBError extends Error { constructor(msg, code) { super(msg); this.code = code || 'ERR'; } }
  const assert = (c, msg, code) => { if (!c) throw new GBError(msg, code); };

  function tx(fn) {
    syncFromStorage();
    const snap = JSON.stringify(S);
    try { expireHolds(); const r = fn(); S.meta.version++; persist(); emit(false); return r; }
    catch (e) { S = JSON.parse(snap); throw e; }
  }

  const store = GB.store = {
    get S() { return S; },
    init() { const st = readStored(); if (st && st.meta && st.meta.schema === GB.SCHEMA) { S = st; } else { S = GB.seed(); persist(); } return S; },
    /* Expire unpaid holds whose payment window has passed (called on a timer). */
    tick() { if (!S) return; const t = clock.now(); if (S.orders.some((o) => o.status === 'pending_payment' && (byId('payments', o.paymentId) || {}).holdUntil < t)) tx(() => {}); },
    reset() { S = GB.seed(); S.meta.version = Math.max(storedVersion(), 0) + 1; persist(); emit(false); },
    /* Sync bridge: replace state without re-seeding (server already has the new state). */
    resetFrom(s) { S = s; persist(); emit(false); },
    on(f) { listeners.push(f); return () => { listeners = listeners.filter((x) => x !== f); }; },
    tx,
    /* Run fn against a throwaway copy of the data (used by the test runner). */
    sandbox(fn) { const saved = S; S = U.clone(S); persistOn = false; quiet++; try { return fn(); } finally { S = saved; persistOn = true; quiet--; } },
    _setState(s) { S = s; },
    onPush(f) { pushHooks.push(f); return () => { const i = pushHooks.indexOf(f); if (i >= 0) pushHooks.splice(i, 1); }; },
    storageOk: !!ls, liveSync: !!bc,
  };
  GB.SCHEMA = 3;
  GB.GBError = GBError;

  /* ---------------- clock (a simulation clock so the demo always runs at lunchtime) ---------------- */
  const clock = GB.clock = {
    now() { return S && S.meta.clock.mode === 'sim' ? Date.now() + S.meta.clock.offset : Date.now(); },
    set(ms) { tx(() => { S.meta.clock.mode = 'sim'; S.meta.clock.offset = ms - Date.now(); }); },
    advance(mins) { const t = clock.now() + mins * 60000; clock.set(t); },
    real() { tx(() => { S.meta.clock.mode = 'real'; S.meta.clock.offset = 0; }); },
    setRaw(ms) { S.meta.clock.mode = 'sim'; S.meta.clock.offset = ms - Date.now(); },
  };
  const now = () => clock.now();

  /* ---------------- constants ---------------- */
  GB.ROLES = [
    { id: 'customer', name: 'Customer', app: 'customer', perms: [] },
    { id: 'vendor_owner', name: 'Vendor owner', app: 'vendor', perms: ['vendor.orders', 'vendor.products', 'vendor.settings', 'vendor.reports'] },
    { id: 'vendor_staff', name: 'Vendor staff', app: 'vendor', perms: ['vendor.orders', 'vendor.products'] },
    { id: 'super_admin', name: 'Super administrator', app: 'admin', perms: ['*'] },
    { id: 'support_admin', name: 'Customer support', app: 'admin', perms: ['dash', 'orders.view', 'customers.view', 'customers.contact', 'customers.restrict', 'tickets', 'refunds', 'ratings'] },
    { id: 'vendor_admin', name: 'Vendor management', app: 'admin', perms: ['dash', 'orders.view', 'vendors.view', 'vendors.apps', 'vendors.suspend', 'audit'] },
  ];
  GB.ADMIN_PERMS = { 'dash': 'Dashboard', 'orders.view': 'View all orders', 'customers.view': 'View customers', 'customers.contact': 'See customer contact details', 'customers.restrict': 'Restrict customer accounts', 'tickets': 'Handle support tickets', 'refunds': 'Review and process refunds', 'ratings': 'Moderate ratings', 'vendors.view': 'View vendors', 'vendors.apps': 'Review vendor applications', 'vendors.suspend': 'Suspend or deactivate vendors', 'audit': 'Read the audit log', 'settings': 'Platform settings and settlement' };
  GB.ORDER_STATUS = {
    pending_payment: { label: 'Pending Payment', tone: 'warn' }, payment_failed: { label: 'Payment Failed', tone: 'bad' },
    awaiting_acceptance: { label: 'Awaiting Vendor Acceptance', tone: 'info' }, received: { label: 'Order Received', tone: 'info' },
    preparing: { label: 'Preparing', tone: 'warm' }, ready: { label: 'Ready for Pickup', tone: 'good' }, completed: { label: 'Completed', tone: 'done' },
    rejected: { label: 'Order Rejected', tone: 'bad' }, cancel_requested: { label: 'Cancellation Requested', tone: 'warn' }, cancelled: { label: 'Cancelled', tone: 'muted' },
  };
  GB.PAY_STATUS = { unpaid: 'Unpaid', pending: 'Pending', paid: 'Paid', failed: 'Failed', void: 'Voided', refund_pending: 'Refund Pending', partially_refunded: 'Partially Refunded', refunded: 'Refunded' };
  GB.PAY_METHOD = { cash: 'Cash on pickup', gcash: 'GCash (simulated)', maya: 'Maya (simulated)', bank: 'Bank transfer (simulated)' };
  GB.BANKS = ['Demo Savings Bank', 'Island Demo Bank', 'Campus Credit Union (demo)'];
  GB.REFUND_STATUS = { requested: 'Refund Requested', under_review: 'Under Review', info_requested: 'Info Requested', approved: 'Approved', processing: 'Processing', refunded: 'Refunded', rejected: 'Rejected' };
  GB.TICKET_STATUS = { submitted: 'Submitted', under_review: 'Under Review', awaiting_customer: 'Awaiting Customer Response', awaiting_vendor: 'Awaiting Vendor Response', approved: 'Approved', rejected: 'Rejected', resolved: 'Resolved', closed: 'Closed' };
  GB.TICKET_CATS = { refund: 'Refund request', incorrect: 'Incorrect order', missing: 'Missing items', charge: 'Incorrect charge', payment: 'Failed payment', cancelled: 'Cancelled order', delayed: 'Delayed order', vendor: 'Vendor complaint', pickup: 'Pickup problem', other: 'Other concern' };
  GB.APP_STATUS = { pending: 'Pending', under_review: 'Under Review', info_required: 'Additional Information Required', approved: 'Approved', rejected: 'Rejected' };
  GB.STAGES = [
    { key: 'placed', label: 'Order Placed', icon: 'receipt', note: 'We sent your order to the vendor.' },
    { key: 'received', label: 'Order Received', icon: 'checkCircle', note: 'The vendor accepted your order.' },
    { key: 'preparing', label: 'Preparing Your Order', icon: 'flame', note: 'Your food is being cooked.' },
    { key: 'ready', label: 'Ready for Pickup', icon: 'serviceBell', note: 'Show your pickup code at the counter.' },
    { key: 'completed', label: 'Order Completed', icon: 'bagCheck', note: 'Picked up. Enjoy your meal!' },
  ];
  const STAGE_OF = { pending_payment: 0, payment_failed: 0, awaiting_acceptance: 0, received: 1, preparing: 2, ready: 3, completed: 4 };
  GB.stageOf = (o) => { if (o.status in STAGE_OF) return STAGE_OF[o.status]; const prev = o.prevStatus && STAGE_OF[o.prevStatus]; return prev == null ? 0 : prev; };
  GB.TABLE_INFO = {
    roles: 'Role definitions and permissions', users: 'Every login (customers, vendor staff, admins)', customerProfiles: 'Student / faculty / staff details → users',
    vendorProfiles: 'Stores on GrubBell', vendorApplications: 'Applications to join → vendorProfiles', vendorStaff: 'Who works for which store → users, vendorProfiles',
    productCategories: 'Menu categories', products: 'Menu items and stock → vendorProfiles', inventoryAdjustments: 'Every stock change → products',
    stockReservations: 'Stock held by unpaid / unaccepted orders → orders, products', shoppingCarts: 'Each customer’s current cart → users, products',
    orders: 'Orders → users, vendorProfiles, payments', orderItems: 'Lines of each order → orders, products', orderStatusHistory: 'Every status change → orders',
    pickupSchedules: 'Opening hours, cut-off, slot size and capacity → vendorProfiles', pickupReservations: 'Pickup-slot bookings → orders',
    payments: 'One payment record per order → orders', transactions: 'Every money event (payment, cash, refund, settlement) → payments',
    refundRequests: 'Refund requests → orders, payments, supportTickets', refundRecords: 'Every refund action and who took it → refundRequests',
    supportTickets: 'Help & Support tickets → users, orders', supportMessages: 'Ticket conversations → supportTickets', notifications: 'In-app notifications → users',
    customerRatings: 'Ratings after pickup → orders', promotions: 'Discounts and combo promos → products', loyaltyRewards: 'Vouchers earned by repeat customers → users, vendorProfiles',
    favorites: 'Saved vendors and dishes → users', salesReports: 'Reports generated by vendors and admins', auditLogs: 'Every important action, with who and when', settings: 'Platform settings',
  };
  GB.TABLES = Object.keys(GB.TABLE_INFO);

  /* ---------------- helpers ---------------- */
  const T = (n) => S[n];
  const byId = (n, id) => S[n].find((r) => r.id === id);
  const nextSeq = (k) => (S.meta.seq[k] = (S.meta.seq[k] || 0) + 1);
  const nid = (p) => p + nextSeq(p);
  const rand = () => { S.meta.rand = (S.meta.rand * 16807) % 2147483647; return S.meta.rand / 2147483647; };
  const role = (u) => GB.ROLES.find((r) => r.id === u.role);
  const can = GB.can = (u, perm) => { if (!u) return false; const r = role(u); return !!r && (r.perms.includes('*') || r.perms.includes(perm)); };
  const user = (id) => byId('users', id);
  const vendor = (id) => byId('vendorProfiles', id);
  const product = (id) => byId('products', id);
  const order = (id) => byId('orders', id);
  const sched = (vid) => S.pickupSchedules.find((s) => s.vendorId === vid);
  const paymentOf = (o) => byId('payments', o.paymentId);
  const staffOf = (vid) => S.vendorStaff.filter((s) => s.vendorId === vid).map((s) => s.userId);
  const settings = () => S.settings[0];
  function needUser(actor) { assert(actor && user(actor.id), 'Please log in again.', 'AUTH'); return user(actor.id); }
  function needCustomer(actor) { const u = needUser(actor); assert(u.role === 'customer', 'Only customer accounts can do this.', 'ROLE'); return u; }
  function needVendor(actor, perm) { const u = needUser(actor); assert(u.role === 'vendor_owner' || u.role === 'vendor_staff', 'Only vendor accounts can do this.', 'ROLE'); if (perm) assert(can(u, perm), 'Your vendor role does not allow this.', 'PERM'); return { u, v: vendor(u.vendorId) }; }
  function needAdmin(actor, perm) { const u = needUser(actor); assert(['super_admin', 'support_admin', 'vendor_admin'].includes(u.role), 'Administrators only.', 'ROLE'); if (perm) assert(can(u, perm), `Your admin role (${role(u).name}) does not include “${GB.ADMIN_PERMS[perm] || perm}”.`, 'PERM'); return u; }

  function notify(userId, title, body, kind = 'info', link = null) { S.notifications.push({ id: nid('N'), userId, title, body, kind, link, read: false, at: now() }); }
  function notifyVendor(vid, title, body, kind, link) { staffOf(vid).forEach((uid) => notify(uid, title, body, kind, link)); }
  function notifyAdmins(perm, title, body, kind, link) { S.users.filter((u) => ['super_admin', 'support_admin', 'vendor_admin'].includes(u.role) && can(u, perm)).forEach((u) => notify(u.id, title, body, kind, link)); }
  function audit(actor, action, entity, entityId, details) { const u = actor && user(actor.id); S.auditLogs.push({ id: nid('AL'), at: now(), actorId: u ? u.id : 'system', actorName: u ? u.name : 'System', actorRole: u ? u.role : 'system', action, entity, entityId, details: details || '' }); }
  function history(o, status, by, note) { S.orderStatusHistory.push({ id: nid('H'), orderId: o.id, status, at: now(), by: by || 'system', note: note || '' }); }
  function setStatus(o, status, by, note) { o.status = status; o.updatedAt = now(); history(o, status, by, note); }
  function txn(p, type, amount, status, note, method) { const t = { id: nid('TX'), ref: 'SIM-TXN-' + U.pad(nextSeq('txnref'), 6), paymentId: p.id, orderId: p.orderId, vendorId: p.vendorId, type, method: method || p.method, amount: U.round2(amount), status, at: now(), note: note || '' }; S.transactions.push(t); return t; }

  /* ---------------- store hours, slots, stock, prices ---------------- */
  function vendorState(v, t = now()) {
    if (!v) return { open: false, reason: 'Not found' };
    if (v.status === 'pending' || v.status === 'rejected') return { open: false, reason: 'Not yet approved' };
    if (v.status === 'deactivated') return { open: false, reason: 'No longer on GrubBell' };
    if (v.restrictions && v.restrictions.orders) return { open: false, reason: 'Temporarily unavailable' };
    const sc = sched(v.id); const day = new Date(t).getDay();
    if (sc.tempClosed) return { open: false, reason: 'Temporarily closed' + (sc.closureNote ? ': ' + sc.closureNote : '') };
    if (!sc.days.includes(day)) return { open: false, reason: 'Closed today' };
    if (sc.holidays.includes(U.dayKey(t))) return { open: false, reason: 'Closed for a holiday' };
    const m = U.minOfDay(t), o = U.parseHM(sc.open), c = U.parseHM(sc.close), cut = c - sc.cutoffMins;
    if (m < o) return { open: false, reason: 'Opens at ' + U.time(U.atMin(t, o)), opensAt: U.atMin(t, o) };
    if (m >= c) return { open: false, reason: 'Closed for today' };
    if (m >= cut) return { open: false, reason: 'Ordering closed (cut-off ' + U.time(U.atMin(t, cut)) + ')' };
    if (!v.accepting) return { open: false, reason: 'Not accepting orders right now' };
    return { open: true, reason: 'Open until ' + U.time(U.atMin(t, c)), closesAt: U.atMin(t, c), cutoffAt: U.atMin(t, cut) };
  }
  function slotKeyOf(ms) { return U.dayKey(ms) + ' ' + U.hmStr(U.minOfDay(ms)); }
  function slotUsed(vid, key) { return S.pickupReservations.filter((r) => r.vendorId === vid && r.slotKey === key && r.status !== 'released').length; }
  function slotsFor(vid, t = now(), leadMins = 0) {
    const sc = sched(vid); if (!sc) return [];
    const o = U.parseHM(sc.open), c = U.parseHM(sc.close), lead = Math.max(sc.leadMins, leadMins);
    const earliest = t + lead * 60000, out = [];
    for (let m = o; m < c; m += sc.slotMins) {
      const start = U.atMin(t, m); const key = slotKeyOf(start);
      if (start < earliest) continue;
      const capacity = sc.overrides[key] != null ? sc.overrides[key] : sc.capacity; const used = slotUsed(vid, key);
      out.push({ key, start, label: U.time(start), capacity, used, full: used >= capacity });
    }
    return out;
  }
  function slotStatusToday(vid, t = now()) { // every slot of the day incl. past ones (vendor view)
    const sc = sched(vid); const o = U.parseHM(sc.open), c = U.parseHM(sc.close), out = [];
    for (let m = o; m < c; m += sc.slotMins) { const start = U.atMin(t, m), key = slotKeyOf(start); const capacity = sc.overrides[key] != null ? sc.overrides[key] : sc.capacity; out.push({ key, start, label: U.time(start), capacity, used: slotUsed(vid, key), past: start < t }); }
    return out;
  }
  const heldQty = (pid) => U.sum(S.stockReservations.filter((r) => r.productId === pid && r.status === 'held'), (r) => r.qty);
  function avail(p) {
    if (!p) return 0;
    if (p.isCombo) return Math.min(...p.components.map((c) => Math.floor(avail(product(c.productId)) / c.qty)));
    return Math.max(0, p.stock - heldQty(p.id));
  }
  const listed = (p) => p && !p.archived && p.available && (!p.isCombo || p.components.every((c) => { const x = product(c.productId); return x && !x.archived && x.available; }));
  const sellable = (p) => listed(p) && avail(p) > 0;
  function activePromo(p, t = now()) { return S.promotions.find((x) => x.kind === 'discount' && x.productId === p.id && x.active && t >= x.startsAt && t <= x.endsAt); }
  function priceOf(p, t = now()) {
    const pr = activePromo(p, t);
    if (pr) return { unit: U.round2(p.price * (1 - pr.pct / 100)), original: p.price, promo: pr };
    return { unit: p.price, original: p.isCombo ? p.originalPrice : null, promo: null };
  }
  function stockAlerts(pids) {
    const s = settings();
    [...new Set(pids)].forEach((pid) => {
      const p = product(pid); if (!p) return;
      const a = avail(p);
      if (!p.isCombo && p.stock <= p.lowStockAt && p.stock > 0 && !p.lowNotified) { p.lowNotified = true; notifyVendor(p.vendorId, 'Low stock: ' + p.name, `Only ${p.stock} left in stock. Restock soon.`, 'warn', { app: 'vendor', route: 'inventory' }); }
      if (p.stock > p.lowStockAt) p.lowNotified = false;
      const affected = S.products.filter((x) => x.id === pid || (x.isCombo && x.components.some((c) => c.productId === pid)));
      affected.forEach((x) => {
        if (avail(x) === 0 && !x.soldOutNotified) {
          x.soldOutNotified = true;
          if (!x.isCombo && x.stock === 0) notifyVendor(x.vendorId, 'Sold out: ' + x.name, 'This item is now sold out. Restock it to keep selling.', 'warn', { app: 'vendor', route: 'inventory' });
          S.shoppingCarts.filter((c) => c.items.some((i) => i.productId === x.id)).forEach((c) => notify(c.userId, x.name + ' just sold out', 'It’s in your cart. Remove it or pick something else before checkout.', 'warn', { app: 'customer', route: 'cart' }));
        }
        if (avail(x) > 0) x.soldOutNotified = false;
      });
      void s; void a;
    });
  }
  function holdStock(o, items) {
    items.forEach((it) => {
      const p = product(it.productId);
      const parts = p.isCombo ? p.components.map((c) => ({ pid: c.productId, qty: c.qty * it.qty })) : [{ pid: p.id, qty: it.qty }];
      parts.forEach((x) => S.stockReservations.push({ id: nid('SR'), orderId: o.id, productId: x.pid, qty: x.qty, status: 'held', at: now() }));
    });
  }
  function commitStock(o, by) {
    S.stockReservations.filter((r) => r.orderId === o.id && r.status === 'held').forEach((r) => {
      const p = product(r.productId); p.stock -= r.qty; r.status = 'committed';
      S.inventoryAdjustments.push({ id: nid('IA'), productId: p.id, vendorId: p.vendorId, delta: -r.qty, reason: 'Order ' + o.ref + ' accepted', orderId: o.id, by: by || 'system', at: now(), after: p.stock });
    });
  }
  function releaseStock(o, by, returnCommitted) {
    const ids = [];
    S.stockReservations.filter((r) => r.orderId === o.id && r.status !== 'released').forEach((r) => {
      if (r.status === 'committed') {
        if (!returnCommitted) return;
        const p = product(r.productId); p.stock += r.qty;
        S.inventoryAdjustments.push({ id: nid('IA'), productId: p.id, vendorId: p.vendorId, delta: r.qty, reason: 'Order ' + o.ref + ' cancelled before cooking', orderId: o.id, by: by || 'system', at: now(), after: p.stock });
      }
      r.status = 'released'; ids.push(r.productId);
    });
    stockAlerts(ids);
  }
  function releaseSlot(o) { S.pickupReservations.filter((r) => r.orderId === o.id && r.status !== 'released').forEach((r) => (r.status = 'released')); }
  function releaseVoucher(o) { if (o.voucherId) { const v = byId('loyaltyRewards', o.voucherId); if (v && v.status === 'used' && v.usedOrderId === o.id) { v.status = 'available'; v.usedOrderId = null; } } }

  /* ---------------- cart ---------------- */
  const cartOf = (uid) => S.shoppingCarts.find((c) => c.userId === uid);
  function cartView(uid) {
    const c = cartOf(uid); if (!c || !c.items.length) return { vendor: null, items: [], subtotal: 0, savings: 0, count: 0, blocking: false };
    const items = c.items.map((i) => {
      const p = product(i.productId); const pr = p ? priceOf(p) : { unit: 0 }; const a = p ? avail(p) : 0; const w = [];
      if (!p || !listed(p)) w.push({ type: 'unavailable', text: 'No longer available' });
      else if (a === 0) w.push({ type: 'soldout', text: 'Sold out' });
      else if (a < i.qty) w.push({ type: 'stock', text: `Only ${a} left — lower the quantity` });
      if (p && pr.unit !== i.priceAtAdd) w.push({ type: 'price', text: `Price changed from ${U.money(i.priceAtAdd)} to ${U.money(pr.unit)}` });
      return { productId: i.productId, product: p, qty: i.qty, unit: pr.unit, original: pr.original, priceAtAdd: i.priceAtAdd, avail: a, warnings: w, line: U.round2(pr.unit * i.qty) };
    });
    const subtotal = U.round2(U.sum(items, (x) => x.line));
    const savings = U.round2(U.sum(items, (x) => (x.original ? (x.original - x.unit) * x.qty : 0)));
    return { vendor: vendor(c.vendorId), items, subtotal, savings, count: U.sum(items, (x) => x.qty), blocking: items.some((x) => x.warnings.length) };
  }

  /* ---------------- reports ---------------- */
  function salesSummary({ vendorId = null, from, to }) {
    const inV = (x) => !vendorId || x.vendorId === vendorId;
    const inR = (t) => t >= from && t <= to;
    const orders = S.orders.filter((o) => inV(o) && inR(o.placedAt));
    const pays = S.transactions.filter((t) => inV(t) && inR(t.at));
    const paidTx = pays.filter((t) => (t.type === 'payment' || t.type === 'cash_collection') && t.status === 'success');
    const refundTx = pays.filter((t) => t.type === 'refund' && t.status === 'success');
    const gross = U.round2(U.sum(paidTx, (t) => t.amount)); const refunds = U.round2(-U.sum(refundTx, (t) => t.amount));
    const fees = U.round2((gross - refunds) * settings().platformFeePct / 100);
    const settled = U.round2(U.sum(pays.filter((t) => t.type === 'settlement'), (t) => t.amount));
    const epay = S.payments.filter((p) => inV(p) && p.method !== 'cash' && ['paid', 'partially_refunded'].includes(p.status) && !p.settled && p.paidAt && inR(p.paidAt));
    const pendingSettlement = U.round2(U.sum(epay, (p) => p.amount - (p.refunded || 0)));
    const unpaidCash = S.orders.filter((o) => inV(o) && inR(o.placedAt) && o.paymentMethod === 'cash' && paymentOf(o).status === 'unpaid' && !['cancelled', 'rejected', 'payment_failed'].includes(o.status));
    const pendingEpay = S.orders.filter((o) => inV(o) && inR(o.placedAt) && o.status === 'pending_payment');
    const byMethod = { cash: 0, ewallet: 0, bank: 0 };
    paidTx.forEach((t) => { if (t.method === 'cash') byMethod.cash += t.amount; else if (t.method === 'bank') byMethod.bank += t.amount; else byMethod.ewallet += t.amount; });
    const completed = orders.filter((o) => o.status === 'completed');
    const cancelled = orders.filter((o) => ['cancelled', 'rejected'].includes(o.status));
    const items = {}; completed.forEach((o) => S.orderItems.filter((i) => i.orderId === o.id).forEach((i) => { const k = i.productId; items[k] = items[k] || { productId: k, name: i.name, qty: 0, revenue: 0 }; items[k].qty += i.qty; items[k].revenue += i.lineTotal; }));
    const best = Object.values(items).sort((a, b) => b.qty - a.qty || b.revenue - a.revenue);
    const days = {}; for (let d = U.startOfDay(from); d <= to; d += 86400000) days[U.dayKey(d)] = { day: d, gross: 0, orders: 0 };
    paidTx.forEach((t) => { const k = U.dayKey(t.at); if (days[k]) days[k].gross += t.amount; });
    orders.forEach((o) => { const k = U.dayKey(o.placedAt); if (days[k]) days[k].orders++; });
    const hours = {}; orders.forEach((o) => { const h = new Date(o.slotStart || o.placedAt).getHours(); hours[h] = (hours[h] || 0) + 1; });
    const prepTimes = completed.map((o) => { const h = S.orderStatusHistory.filter((x) => x.orderId === o.id); const a = h.find((x) => x.status === 'received'), b = h.find((x) => x.status === 'ready'); return a && b ? (b.at - a.at) / 60000 : null; }).filter((x) => x != null);
    const paidCount = new Set(paidTx.map((t) => t.orderId)).size;
    return {
      from, to, vendorId, gross, refunds, fees, net: U.round2(gross - refunds - fees), settled, pendingSettlement,
      cashCollected: U.round2(byMethod.cash), byMethod: { cash: U.round2(byMethod.cash), ewallet: U.round2(byMethod.ewallet), bank: U.round2(byMethod.bank) },
      pendingPayments: { count: unpaidCash.length + pendingEpay.length, amount: U.round2(U.sum(unpaidCash, (o) => o.total) + U.sum(pendingEpay, (o) => o.total)) },
      orders: orders.length, completed: completed.length, cancelled: cancelled.length, refundCount: refundTx.length,
      avgOrder: paidCount ? U.round2(gross / paidCount) : 0, best, days: Object.values(days), hours,
      avgPrep: prepTimes.length ? Math.round(U.sum(prepTimes) / prepTimes.length) : 0, delayed: orders.filter((o) => o.delayed).length, feePct: settings().platformFeePct,
    };
  }

  /* ---------------- holds expiry (payment window) ---------------- */
  function expireHolds() {
    const t = now();
    S.orders.filter((o) => o.status === 'pending_payment').forEach((o) => {
      const p = paymentOf(o); if (p && p.holdUntil && p.holdUntil < t) {
        p.status = 'failed'; txn(p, 'payment', p.amount, 'failed', 'Payment window expired');
        setStatus(o, 'payment_failed', 'system', 'Payment window expired; stock and pickup slot released');
        releaseStock(o); releaseSlot(o); releaseVoucher(o);
        notify(o.customerId, 'Payment window expired', `We released your reservation for ${o.ref}. You can try again.`, 'bad', { app: 'customer', route: 'order', id: o.id });
      }
    });
  }

  /* ================= API ================= */
  const api = GB.api = {};

  /* ---- auth ---- */
  api.login = (email, password, app) => {
    const u = S.users.find((x) => x.email.toLowerCase() === String(email).trim().toLowerCase());
    assert(u && u.pwHash === U.demoHash(password, u.salt), 'Email or password is incorrect.', 'LOGIN');
    assert(role(u).app === app, `This account belongs to the ${role(u).app} app.`, 'APP');
    assert(u.verified, 'Please verify your email first.', 'VERIFY');
    assert(u.status !== 'deactivated', 'This account is deactivated.', 'DEACT');
    return { id: u.id };
  };
  api.register = (f) => tx(() => {
    const email = String(f.email || '').trim().toLowerCase();
    assert(f.name && f.name.trim().length >= 3, 'Enter your full name.'); assert(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email), 'Enter a valid email address.');
    assert(!S.users.some((u) => u.email === email), 'An account with this email already exists.');
    assert(['student', 'faculty', 'staff'].includes(f.accountType), 'Choose an account type.'); assert(f.idNumber && f.idNumber.trim().length >= 4, 'Enter your student or employee ID.');
    assert(/^(09|\+639)\d{9}$/.test(String(f.contact || '').replace(/[\s-]/g, '')), 'Enter a mobile number like 0917 123 4567.');
    assert(String(f.password || '').length >= 8, 'Use at least 8 characters for your password.');
    const salt = U.code(rand, 8), code = U.code(rand, 6), id = nid('U');
    S.users.push({ id, name: f.name.trim(), email, role: 'customer', pwHash: U.demoHash(f.password, salt), salt, verified: false, verifyCode: code, status: 'active', createdAt: now() });
    S.customerProfiles.push({ userId: id, accountType: f.accountType, idNumber: f.idNumber.trim(), contact: String(f.contact).replace(/[\s-]/g, '') });
    return { userId: id, code };
  });
  api.verify = (email, code) => tx(() => {
    const u = S.users.find((x) => x.email === String(email).trim().toLowerCase()); assert(u, 'Account not found.');
    assert(String(code).trim() === u.verifyCode, 'That code doesn’t match. Check the simulated email.'); u.verified = true; u.verifyCode = null;
    notify(u.id, 'Welcome to GrubBell!', 'Your account is verified. Order ahead and skip the line.', 'good');
    return { id: u.id };
  });
  api.requestReset = (email) => tx(() => { const u = S.users.find((x) => x.email === String(email).trim().toLowerCase()); assert(u, 'No account uses that email.'); u.resetCode = U.code(rand, 6); return { code: u.resetCode }; });
  api.resetPassword = (email, code, pw) => tx(() => {
    const u = S.users.find((x) => x.email === String(email).trim().toLowerCase()); assert(u && u.resetCode && u.resetCode === String(code).trim(), 'That reset code is not valid.');
    assert(String(pw).length >= 8, 'Use at least 8 characters.'); u.salt = U.code(rand, 8); u.pwHash = U.demoHash(pw, u.salt); u.resetCode = null; return true;
  });

  /* ---- customer ---- */
  api.toggleFavorite = (actor, kind, refId) => tx(() => {
    const u = needCustomer(actor); const ix = S.favorites.findIndex((f) => f.userId === u.id && f.kind === kind && f.refId === refId);
    if (ix >= 0) { S.favorites.splice(ix, 1); return false; } S.favorites.push({ id: nid('F'), userId: u.id, kind, refId, at: now() }); return true;
  });
  api.cartAdd = (actor, productId, qty = 1, replace = false) => tx(() => {
    const u = needCustomer(actor); const p = product(productId); assert(p && listed(p), 'This item is not available.');
    const v = vendor(p.vendorId); assert(v.status === 'approved', 'This store is not taking orders right now.');
    let c = cartOf(u.id); if (!c) { c = { id: nid('C'), userId: u.id, vendorId: p.vendorId, items: [], updatedAt: now() }; S.shoppingCarts.push(c); }
    if (c.items.length && c.vendorId !== p.vendorId) { assert(replace, `Your cart has items from ${vendor(c.vendorId).name}. Start a new cart?`, 'OTHER_VENDOR'); c.items = []; }
    c.vendorId = p.vendorId;
    const line = c.items.find((i) => i.productId === productId); const want = (line ? line.qty : 0) + qty; const a = avail(p);
    assert(a > 0, p.name + ' is sold out.', 'SOLDOUT'); assert(want <= a, `Only ${a} ${p.name} left.`, 'STOCK');
    if (line) line.qty = want; else c.items.push({ productId, qty, priceAtAdd: priceOf(p).unit, addedAt: now() });
    c.updatedAt = now(); return cartView(u.id);
  });
  api.cartSetQty = (actor, productId, qty) => tx(() => {
    const u = needCustomer(actor); const c = cartOf(u.id); assert(c, 'Your cart is empty.'); const line = c.items.find((i) => i.productId === productId); assert(line, 'Item not in cart.');
    if (qty <= 0) c.items = c.items.filter((i) => i !== line); else { const a = avail(product(productId)); assert(qty <= a, `Only ${a} left.`, 'STOCK'); line.qty = qty; }
    c.updatedAt = now(); return cartView(u.id);
  });
  api.cartRefresh = (actor) => tx(() => { // accept new prices, drop unavailable lines, cap quantities
    const u = needCustomer(actor); const c = cartOf(u.id); if (!c) return null; const removed = [];
    c.items = c.items.filter((i) => { const p = product(i.productId); const a = p && listed(p) ? avail(p) : 0; if (!a) { removed.push(p ? p.name : 'item'); return false; } i.qty = Math.min(i.qty, a); i.priceAtAdd = priceOf(p).unit; return true; });
    return { removed };
  });
  api.cartClear = (actor) => tx(() => { const u = needCustomer(actor); const c = cartOf(u.id); if (c) c.items = []; });
  api.reorder = (actor, orderId) => tx(() => {
    const u = needCustomer(actor); const o = order(orderId); assert(o && o.customerId === u.id, 'Order not found.');
    const v = vendor(o.vendorId); assert(v.status === 'approved', v.name + ' is not taking orders right now.');
    let c = cartOf(u.id); if (!c) { c = { id: nid('C'), userId: u.id, vendorId: v.id, items: [], updatedAt: now() }; S.shoppingCarts.push(c); }
    c.vendorId = v.id; c.items = []; const skipped = [];
    S.orderItems.filter((i) => i.orderId === o.id).forEach((i) => { const p = product(i.productId); const a = p && listed(p) ? avail(p) : 0; if (!a) { skipped.push(i.name); return; } c.items.push({ productId: p.id, qty: Math.min(i.qty, a), priceAtAdd: priceOf(p).unit, addedAt: now() }); });
    c.updatedAt = now(); return { skipped, count: c.items.length };
  });

  function maxPrep(items) { return Math.max(...items.map((i) => { const p = product(i.productId); return p.isCombo ? Math.max(...p.components.map((c) => product(c.productId).prepMins)) : p.prepMins; })); }

  api.placeOrder = (actor, f) => tx(() => {
    const u = needCustomer(actor); assert(u.status === 'active', 'Ordering is restricted on your account. Please contact support.', 'RESTRICTED');
    const c = cartOf(u.id); assert(c && c.items.length, 'Your cart is empty.', 'EMPTY');
    const v = vendor(c.vendorId); const st = vendorState(v); assert(st.open, `${v.name}: ${st.reason}.`, 'CLOSED');
    assert(GB.PAY_METHOD[f.method], 'Choose a payment method.'); if (f.method !== 'cash') assert(!(v.restrictions && v.restrictions.payments), `${v.name} can only accept cash right now.`, 'PAY_RESTRICTED');
    if (f.method === 'bank') assert(GB.BANKS.includes(f.bank), 'Choose a bank.');
    const lines = c.items.map((i) => {
      const p = product(i.productId); assert(p && listed(p), (p ? p.name : 'An item') + ' is no longer available. Review your cart.', 'UNAVAILABLE');
      const a = avail(p); assert(a > 0, p.name + ' just sold out — someone ordered the last one. Review your cart.', 'SOLDOUT'); assert(i.qty <= a, `Only ${a} ${p.name} left. Review your cart.`, 'STOCK');
      const pr = priceOf(p); assert(pr.unit === i.priceAtAdd, `The price of ${p.name} changed to ${U.money(pr.unit)}. Review your cart.`, 'PRICE');
      return { p, qty: i.qty, unit: pr.unit, original: pr.original };
    });
    const slots = slotsFor(v.id, now(), maxPrep(c.items) + 5); const slot = slots.find((s) => s.key === f.slotKey);
    assert(slot, 'That pickup time is no longer available. Choose a later one.', 'SLOT_PAST'); assert(!slot.full, `The ${slot.label} pickup slot just filled up. Choose another time.`, 'SLOT_FULL');
    const subtotal = U.round2(U.sum(lines, (l) => l.unit * l.qty));
    let voucher = null; if (f.voucherId) { voucher = byId('loyaltyRewards', f.voucherId); assert(voucher && voucher.customerId === u.id && voucher.vendorId === v.id && voucher.status === 'available', 'That voucher can’t be used here.'); }
    const discount = voucher ? Math.min(voucher.amount, subtotal) : 0; const serviceFee = settings().serviceFee;
    const total = U.round2(subtotal - discount + serviceFee);
    const d = new Date(now()); const ref = 'GB-' + String(d.getFullYear()).slice(2) + U.pad(d.getMonth() + 1) + U.pad(d.getDate()) + '-' + U.pad(nextSeq('orderref'), 4);
    const o = { id: nid('O'), ref, customerId: u.id, vendorId: v.id, status: f.method === 'cash' ? 'awaiting_acceptance' : 'pending_payment', prevStatus: null, placedAt: now(), updatedAt: now(), slotKey: slot.key, slotStart: slot.start, eta: slot.start, delayed: false, delayReason: '', notes: String(f.notes || '').slice(0, 200), subtotal, discount, voucherId: voucher ? voucher.id : null, serviceFee, total, paymentMethod: f.method, paymentId: null, pickupCode: U.code(rand, 4), rejectReason: '', cancelReason: '', completedAt: null };
    S.orders.push(o);
    lines.forEach((l) => S.orderItems.push({ id: nid('OI'), orderId: o.id, productId: l.p.id, name: l.p.name, qty: l.qty, unitPrice: l.unit, originalUnitPrice: l.original, lineTotal: U.round2(l.unit * l.qty) }));
    holdStock(o, c.items); S.pickupReservations.push({ id: nid('PR'), orderId: o.id, vendorId: v.id, slotKey: slot.key, status: 'held', at: now() });
    const pay = { id: nid('P'), txnRef: 'SIM-PAY-' + U.pad(nextSeq('payref'), 6), orderId: o.id, customerId: u.id, vendorId: v.id, amount: total, method: f.method, bank: f.method === 'bank' ? f.bank : null, status: f.method === 'cash' ? 'unpaid' : 'pending', createdAt: now(), paidAt: null, confirmedBy: null, holdUntil: f.method === 'cash' ? null : now() + settings().holdMinutes * 60000, settled: false, refunded: 0, simulated: true };
    S.payments.push(pay); o.paymentId = pay.id;
    if (voucher) { voucher.status = 'used'; voucher.usedOrderId = o.id; }
    history(o, 'placed', u.id, f.method === 'cash' ? 'Cash on pickup' : 'Waiting for simulated payment');
    if (f.method === 'cash') {
      history(o, 'awaiting_acceptance', 'system');
      notifyVendor(v.id, 'New order ' + ref, `${u.name} · ${U.money(total)} · cash on pickup · pickup ${slot.label}`, 'new', { app: 'vendor', route: 'queue', id: o.id });
      notify(u.id, 'Order placed: ' + ref, `Pay ${U.money(total)} in cash when you pick up at ${slot.label}.`, 'info', { app: 'customer', route: 'order', id: o.id });
    } else history(o, 'pending_payment', 'system');
    c.items = []; stockAlerts(lines.map((l) => l.p.id).concat(...lines.filter((l) => l.p.isCombo).map((l) => l.p.components.map((x) => x.productId))));
    return { orderId: o.id, ref, total };
  });

  function paymentSuccess(o, p, by) {
    p.status = 'paid'; p.paidAt = now(); txn(p, 'payment', p.amount, 'success', GB.PAY_METHOD[p.method] + ' approved (simulated)');
    setStatus(o, 'awaiting_acceptance', by, 'Payment confirmed ' + p.txnRef);
    notify(o.customerId, 'Payment confirmed', `${U.money(p.amount)} paid for ${o.ref} (simulated). Ref ${p.txnRef}.`, 'good', { app: 'customer', route: 'order', id: o.id });
    notifyVendor(o.vendorId, 'New order ' + o.ref, `${user(o.customerId).name} · ${U.money(o.total)} · paid via ${GB.PAY_METHOD[p.method]} · pickup ${U.time(o.slotStart)}`, 'new', { app: 'vendor', route: 'queue', id: o.id });
  }
  api.simulatePayment = (actor, orderId, outcome) => tx(() => {
    const u = needUser(actor); const o = order(orderId); assert(o, 'Order not found.');
    assert(o.customerId === u.id || can(u, 'refunds') || can(u, '*'), 'You can’t pay for this order.', 'PERM');
    assert(o.status === 'pending_payment', 'This order is not waiting for payment.', 'STATE');
    const p = paymentOf(o); assert(['pending'].includes(p.status), 'Payment is not pending.', 'STATE');
    if (outcome === 'success') paymentSuccess(o, p, u.id);
    else if (outcome === 'failed') {
      p.status = 'failed'; txn(p, 'payment', p.amount, 'failed', 'Declined by provider (simulated)');
      setStatus(o, 'payment_failed', u.id, 'Simulated payment failed; stock and slot released'); releaseStock(o); releaseSlot(o); releaseVoucher(o);
      notify(o.customerId, 'Payment failed', `Your payment for ${o.ref} didn’t go through, so nothing was charged. Try again or pay in cash.`, 'bad', { app: 'customer', route: 'order', id: o.id });
      const recent = S.transactions.filter((t) => t.type === 'payment' && t.status === 'failed' && S.payments.find((x) => x.id === t.paymentId && x.customerId === o.customerId) && t.at > now() - 30 * 60000).length;
      if (recent >= 3) { notifyAdmins('refunds', 'Unusual payment activity', `${user(o.customerId).name} had ${recent} failed payments in 30 minutes.`, 'warn', { app: 'admin', route: 'customers', id: o.customerId }); audit(null, 'Flagged unusual payment activity', 'users', o.customerId, recent + ' failed payments in 30 min'); }
    } else {
      p.pendingSince = now(); txn(p, 'payment', p.amount, 'pending', 'Waiting for bank confirmation (simulated)');
      notify(o.customerId, 'Payment pending', `Waiting for confirmation of ${o.ref}. Your food and pickup slot are held for ${settings().holdMinutes} minutes.`, 'warn', { app: 'customer', route: 'order', id: o.id });
    }
    return GB.q.orderDetail(actor, o.id);
  });
  api.retryPayment = (actor, orderId, method, bank) => tx(() => {
    const u = needCustomer(actor); const o = order(orderId); assert(o && o.customerId === u.id, 'Order not found.'); assert(o.status === 'payment_failed', 'Only failed payments can be retried.', 'STATE');
    const v = vendor(o.vendorId); const st = vendorState(v); assert(st.open, `${v.name}: ${st.reason}.`, 'CLOSED');
    const items = S.orderItems.filter((i) => i.orderId === o.id);
    items.forEach((i) => { const p = product(i.productId); assert(p && listed(p) && avail(p) >= i.qty, `${i.name} is no longer available in that quantity. Start a new order.`, 'STOCK'); });
    const slot = slotsFor(v.id, now(), 5).find((s) => s.key === o.slotKey); assert(slot && !slot.full, 'Your pickup time is no longer available. Reorder to pick a new time.', 'SLOT');
    holdStock(o, items); S.pickupReservations.push({ id: nid('PR'), orderId: o.id, vendorId: v.id, slotKey: o.slotKey, status: 'held', at: now() });
    const p = paymentOf(o); if (method) { p.method = method; o.paymentMethod = method; p.bank = method === 'bank' ? bank : null; }
    if (o.paymentMethod === 'cash') { p.status = 'unpaid'; p.holdUntil = null; setStatus(o, 'awaiting_acceptance', u.id, 'Switched to cash on pickup'); notifyVendor(v.id, 'New order ' + o.ref, `${u.name} · ${U.money(o.total)} · cash on pickup`, 'new', { app: 'vendor', route: 'queue', id: o.id }); }
    else { p.status = 'pending'; p.holdUntil = now() + settings().holdMinutes * 60000; setStatus(o, 'pending_payment', u.id, 'Retrying payment'); }
    return true;
  });
  api.cancelOrder = (actor, orderId, reason) => tx(() => {
    const u = needCustomer(actor); const o = order(orderId); assert(o && o.customerId === u.id, 'Order not found.');
    const p = paymentOf(o);
    if (['pending_payment', 'payment_failed', 'awaiting_acceptance'].includes(o.status)) {
      o.cancelReason = reason || 'Cancelled by customer'; releaseStock(o, u.id); releaseSlot(o); releaseVoucher(o); setStatus(o, 'cancelled', u.id, o.cancelReason);
      if (p.status === 'paid') startRefund(o, p, 'cancellation', 'Cancelled before the vendor accepted', null);
      else if (p.status !== 'failed') p.status = 'void';
      notifyVendor(o.vendorId, 'Order cancelled ' + o.ref, 'The customer cancelled before you accepted.', 'warn', { app: 'vendor', route: 'queue', id: o.id });
      return 'cancelled';
    }
    assert(o.status === 'received', 'Cooking has started, so this order can’t be cancelled. Contact support if there’s a problem.', 'STATE');
    o.prevStatus = o.status; o.cancelReason = reason || 'Customer request'; setStatus(o, 'cancel_requested', u.id, o.cancelReason);
    notifyVendor(o.vendorId, 'Cancellation requested ' + o.ref, `${u.name}: “${o.cancelReason}”. Approve or decline.`, 'warn', { app: 'vendor', route: 'queue', id: o.id });
    return 'requested';
  });
  api.rateOrder = (actor, orderId, r) => tx(() => {
    const u = needCustomer(actor); const o = order(orderId); assert(o && o.customerId === u.id, 'Order not found.'); assert(o.status === 'completed', 'You can rate an order after pickup.', 'STATE');
    assert(!S.customerRatings.some((x) => x.orderId === o.id), 'You already rated this order.', 'DUP');
    const vals = ['food', 'accuracy', 'pickup', 'overall'].map((k) => +r[k]); assert(vals.every((x) => x >= 1 && x <= 5), 'Give every part a rating from 1 to 5.');
    const comment = String(r.comment || '').trim().slice(0, 400); const flagged = /\b(stupid|idiot|scam(mer)?s?|bwisit|tanga)\b/i.test(comment);
    S.customerRatings.push({ id: nid('R'), orderId: o.id, customerId: u.id, vendorId: o.vendorId, food: vals[0], accuracy: vals[1], pickup: vals[2], overall: vals[3], comment, hidden: false, hiddenReason: '', flagged, at: now() });
    notifyVendor(o.vendorId, `New ${vals[3]}★ rating`, comment ? '“' + comment.slice(0, 80) + '”' : 'No comment', 'info', { app: 'vendor', route: 'feedback' });
    if (flagged) notifyAdmins('ratings', 'Rating flagged for review', `A comment on ${o.ref} may break the community rules.`, 'warn', { app: 'admin', route: 'ratings' });
  });

  /* ---- vendor: order queue ---- */
  function completeOrder(o, by) {
    setStatus(o, 'completed', by, 'Released to customer'); o.completedAt = now(); o.releasedBy = by;
    S.pickupReservations.filter((r) => r.orderId === o.id && r.status !== 'released').forEach((r) => (r.status = 'confirmed'));
    notify(o.customerId, 'Order completed', `Enjoy! Tell us how ${vendor(o.vendorId).name} did.`, 'good', { app: 'customer', route: 'order', id: o.id });
    const v = vendor(o.vendorId); const L = v.loyalty;
    if (L && L.enabled) {
      const n = S.orders.filter((x) => x.customerId === o.customerId && x.vendorId === v.id && x.status === 'completed').length;
      if (n > 0 && n % L.everyN === 0) { S.loyaltyRewards.push({ id: nid('LR'), vendorId: v.id, customerId: o.customerId, amount: L.amount, status: 'available', issuedAt: now(), usedOrderId: null, note: `Reward for ${n} completed orders` }); notify(o.customerId, `You earned a ${U.money0(L.amount)} voucher!`, `Thanks for ${n} orders at ${v.name}. It applies at checkout.`, 'good', { app: 'customer', route: 'profile' }); }
    }
  }
  function startRefund(o, p, origin, reason, ticketId) {
    const remaining = U.round2(p.amount - (p.refunded || 0));
    const r = { id: nid('RF'), ref: 'RF-' + U.pad(nextSeq('refref'), 4), orderId: o.id, paymentId: p.id, ticketId, customerId: o.customerId, vendorId: o.vendorId, amount: remaining, reason, method: p.method, status: origin === 'customer' ? 'requested' : 'approved', origin, createdAt: now(), updatedAt: now() };
    S.refundRequests.push(r); if (origin !== 'customer') p.status = 'refund_pending';
    S.refundRecords.push({ id: nid('RR'), refundId: r.id, action: origin === 'customer' ? 'Requested by customer' : 'Opened automatically (' + (origin === 'vendor_rejection' ? 'vendor rejected the order' : 'order cancelled') + ')', status: r.status, by: origin === 'customer' ? o.customerId : 'system', at: now(), note: reason });
    notifyAdmins('refunds', 'Refund ' + (origin === 'customer' ? 'requested' : 'to process') + ': ' + r.ref, `${o.ref} · ${U.money(remaining)} · ${reason}`, 'warn', { app: 'admin', route: 'refunds', id: r.id });
    return r;
  }
  api.vendorAction = (actor, orderId, action, x = {}) => tx(() => {
    const { u, v } = needVendor(actor, 'vendor.orders'); const o = order(orderId); assert(o && o.vendorId === v.id, 'Order not found in your store.', 'PERM');
    const p = paymentOf(o); const cust = user(o.customerId);
    const need = (...sts) => assert(sts.includes(o.status), `Can’t ${action} an order that is “${GB.ORDER_STATUS[o.status].label}”.`, 'STATE');
    switch (action) {
      case 'accept':
        need('awaiting_acceptance'); assert(p.status === 'paid' || p.method === 'cash', 'Wait for payment before accepting.', 'UNPAID');
        commitStock(o, u.id); S.pickupReservations.filter((r) => r.orderId === o.id && r.status === 'held').forEach((r) => (r.status = 'confirmed'));
        setStatus(o, 'received', u.id); stockAlerts(S.orderItems.filter((i) => i.orderId === o.id).map((i) => i.productId));
        notify(o.customerId, 'Order received', `${v.name} accepted ${o.ref}. Estimated ready by ${U.time(o.eta)}.`, 'info', { app: 'customer', route: 'order', id: o.id }); break;
      case 'reject': {
        need('awaiting_acceptance', 'received'); const reason = String(x.reason || '').trim(); assert(reason.length >= 3, 'Give the customer a reason.');
        o.rejectReason = reason; releaseStock(o, u.id, true); releaseSlot(o); releaseVoucher(o); setStatus(o, 'rejected', u.id, reason);
        let msg = `${v.name} couldn’t take ${o.ref}: “${reason}”.`;
        if (p.status === 'paid') { const r = startRefund(o, p, 'vendor_rejection', 'Vendor rejected: ' + reason, null); msg += ` A refund of ${U.money(r.amount)} has started (${r.ref}).`; } else p.status = 'void';
        notify(o.customerId, 'Order rejected', msg, 'bad', { app: 'customer', route: 'order', id: o.id }); break;
      }
      case 'start': need('received'); setStatus(o, 'preparing', u.id); notify(o.customerId, 'Preparing your order', `${v.name} is cooking ${o.ref}.`, 'info', { app: 'customer', route: 'order', id: o.id }); break;
      case 'ready': need('preparing'); setStatus(o, 'ready', u.id); notify(o.customerId, 'Ding! Your order is ready', `Pick up ${o.ref} at ${v.name}. Pickup code ${o.pickupCode}.`, 'ready', { app: 'customer', route: 'order', id: o.id }); break;
      case 'markPaid':
        assert(p.method === 'cash' && p.status === 'unpaid', 'Only unpaid cash orders can be marked paid.', 'STATE');
        p.status = 'paid'; p.paidAt = now(); p.confirmedBy = u.id; txn(p, 'cash_collection', p.amount, 'success', 'Cash received by ' + u.name); break;
      case 'confirmPickup': {
        assert(o.status !== 'completed', `Already released at ${U.time(o.completedAt)}. Nothing was changed.`, 'DUP'); need('ready');
        const code = String(x.code || '').trim().toUpperCase(); assert(code === o.pickupCode || code === o.ref.toUpperCase(), 'That code doesn’t match this order. Check the customer’s pickup code.', 'CODE');
        if (p.method === 'cash' && p.status === 'unpaid') { assert(x.cashReceived, `Collect ${U.money(o.total)} cash first, then tick “cash received”.`, 'CASH'); p.status = 'paid'; p.paidAt = now(); p.confirmedBy = u.id; txn(p, 'cash_collection', p.amount, 'success', 'Cash received at pickup by ' + u.name); }
        completeOrder(o, u.id); break;
      }
      case 'delay': {
        need('received', 'preparing'); const mins = Math.round(+x.mins); assert(mins >= 5 && mins <= 60, 'Add between 5 and 60 minutes.');
        o.eta += mins * 60000; o.delayed = true; o.delayReason = String(x.reason || 'Kitchen is busy').slice(0, 120); history(o, o.status, u.id, `Delayed ${mins} min: ${o.delayReason}`);
        notify(o.customerId, 'Your order is delayed', `${v.name}: new estimate ${U.time(o.eta)} (+${mins} min). ${o.delayReason}`, 'warn', { app: 'customer', route: 'order', id: o.id }); break;
      }
      case 'approveCancel':
        need('cancel_requested'); releaseStock(o, u.id, true); releaseSlot(o); releaseVoucher(o); setStatus(o, 'cancelled', u.id, 'Cancellation approved by vendor');
        if (p.status === 'paid') startRefund(o, p, 'cancellation', 'Cancellation approved: ' + o.cancelReason, null); else p.status = 'void';
        notify(o.customerId, 'Cancellation approved', `${o.ref} is cancelled.` + (p.status === 'refund_pending' ? ' Your refund has started.' : ''), 'info', { app: 'customer', route: 'order', id: o.id }); break;
      case 'declineCancel':
        need('cancel_requested'); setStatus(o, o.prevStatus || 'received', u.id, 'Cancellation declined: ' + (x.reason || 'already being prepared')); o.prevStatus = null;
        notify(o.customerId, 'Cancellation declined', `${v.name}: ${x.reason || 'your order is already being prepared'}.`, 'warn', { app: 'customer', route: 'order', id: o.id }); break;
      default: throw new GBError('Unknown action.');
    }
    void cust; return o.status;
  });
  api.setAccepting = (actor, on) => tx(() => { const { u, v } = needVendor(actor, 'vendor.orders'); v.accepting = !!on; audit(u, on ? 'Resumed taking orders' : 'Paused new orders', 'vendorProfiles', v.id); });
  api.saveSchedule = (actor, f) => tx(() => {
    const { u, v } = needVendor(actor, 'vendor.settings'); const sc = sched(v.id);
    const o = U.parseHM(f.open), c = U.parseHM(f.close); assert(o < c, 'Closing time must be after opening time.'); assert(f.days && f.days.length, 'Pick at least one operating day.');
    assert(+f.slotMins >= 10 && +f.slotMins <= 60, 'Slots must be 10–60 minutes.'); assert(+f.capacity >= 1 && +f.capacity <= 100, 'Capacity must be 1–100 orders per slot.'); assert(+f.cutoffMins >= 0 && +f.cutoffMins <= 120, 'Cut-off must be 0–120 minutes.');
    Object.assign(sc, { days: f.days.map(Number), open: f.open, close: f.close, cutoffMins: +f.cutoffMins, slotMins: +f.slotMins, capacity: +f.capacity, leadMins: Math.max(5, +f.leadMins || 15), tempClosed: !!f.tempClosed, closureNote: String(f.closureNote || '').slice(0, 80), holidays: (f.holidays || []).filter(Boolean) });
    audit(u, 'Updated hours and pickup settings', 'pickupSchedules', v.id);
  });
  api.setSlotCapacity = (actor, key, cap) => tx(() => { const { v } = needVendor(actor, 'vendor.settings'); cap = Math.round(+cap); const used = slotUsed(v.id, key); assert(cap >= used, `${used} orders are already booked in this slot.`); assert(cap <= 100, 'Max 100.'); sched(v.id).overrides[key] = cap; });
  api.saveProduct = (actor, f) => tx(() => {
    const { u, v } = needVendor(actor, 'vendor.products'); assert(v.status === 'approved' || v.status === 'suspended', 'You can publish products once your application is approved.', 'NOT_APPROVED');
    const name = String(f.name || '').trim(); assert(name.length >= 3, 'Enter a product name.'); const price = U.round2(+f.price); assert(price > 0 && price <= 5000, 'Enter a price between ₱1 and ₱5,000.');
    assert(S.productCategories.some((c) => c.id === f.categoryId), 'Choose a category.'); const prep = Math.round(+f.prepMins); assert(prep >= 1 && prep <= 90, 'Prep time must be 1–90 minutes.');
    const base = { name, categoryId: f.categoryId, price, description: String(f.description || '').slice(0, 240), ingredients: String(f.ingredients || '').slice(0, 240), allergens: (f.allergens || []).filter(Boolean), tags: (f.tags || []).filter(Boolean), prepMins: prep, lowStockAt: Math.max(0, Math.round(+f.lowStockAt || 5)), updatedAt: now() };
    if (f.image !== undefined) base.image = f.image;
    if (f.id) { const p = product(f.id); assert(p && p.vendorId === v.id, 'Product not found.'); const old = p.price; Object.assign(p, base); if (old !== price) audit(u, `Changed price ${U.money(old)} → ${U.money(price)}`, 'products', p.id, p.name); return p.id; }
    const stock = Math.round(+f.stock); assert(stock >= 0 && stock <= 999, 'Starting stock must be 0–999.');
    const p = Object.assign({ id: nid('PD'), vendorId: v.id, stock, available: true, archived: false, isCombo: false, components: [], originalPrice: null, art: { kind: f.artKind || 'rice', hue: +f.artHue || 20 }, image: f.image || null, createdAt: now() }, base);
    S.products.push(p); S.inventoryAdjustments.push({ id: nid('IA'), productId: p.id, vendorId: v.id, delta: stock, reason: 'Opening stock', orderId: null, by: u.id, at: now(), after: stock }); return p.id;
  });
  api.saveCombo = (actor, f) => tx(() => {
    const { u, v } = needVendor(actor, 'vendor.products'); assert(v.status === 'approved', 'You can publish products once your application is approved.', 'NOT_APPROVED');
    const comps = (f.components || []).filter((c) => c.productId && +c.qty > 0).map((c) => ({ productId: c.productId, qty: Math.round(+c.qty) }));
    assert(comps.length >= 2, 'A combo needs at least two items.'); comps.forEach((c) => { const p = product(c.productId); assert(p && p.vendorId === v.id && !p.isCombo, 'Combo items must be your own single items.'); });
    const orig = U.round2(U.sum(comps, (c) => product(c.productId).price * c.qty)); const price = U.round2(+f.price); assert(price > 0 && price < orig, `A combo price must be below the items’ total (${U.money(orig)}).`);
    const p = { id: nid('PD'), vendorId: v.id, name: String(f.name || '').trim() || 'Combo', categoryId: 'combos', price, originalPrice: orig, description: String(f.description || 'Combo meal'), ingredients: '', allergens: [...new Set(comps.flatMap((c) => product(c.productId).allergens))], tags: [], prepMins: Math.max(...comps.map((c) => product(c.productId).prepMins)), stock: 0, lowStockAt: 0, available: true, archived: false, isCombo: true, components: comps, art: { kind: 'combo', hue: product(comps[0].productId).art.hue }, image: null, createdAt: now(), updatedAt: now() };
    assert(p.name.length >= 3, 'Name the combo.'); S.products.push(p); S.promotions.push({ id: nid('PM'), vendorId: v.id, kind: 'combo', productId: p.id, pct: 0, title: p.name + ' — save ' + U.money0(orig - price), active: true, startsAt: now(), endsAt: now() + 30 * 86400000 });
    audit(u, 'Created combo', 'products', p.id, p.name); return p.id;
  });
  api.setAvailability = (actor, pid, on) => tx(() => { const { v } = needVendor(actor, 'vendor.products'); const p = product(pid); assert(p && p.vendorId === v.id, 'Product not found.'); p.available = !!on; p.updatedAt = now(); if (!on) S.shoppingCarts.filter((c) => c.items.some((i) => i.productId === pid)).forEach((c) => notify(c.userId, p.name + ' is unavailable', 'It’s in your cart. Remove it before checkout.', 'warn', { app: 'customer', route: 'cart' })); });
  api.archiveProduct = (actor, pid, on) => tx(() => { const { u, v } = needVendor(actor, 'vendor.products'); const p = product(pid); assert(p && p.vendorId === v.id, 'Product not found.'); p.archived = !!on; p.updatedAt = now(); audit(u, on ? 'Archived product' : 'Restored product', 'products', p.id, p.name); });
  api.adjustInventory = (actor, pid, delta, reason) => tx(() => {
    const { u, v } = needVendor(actor, 'vendor.products'); const p = product(pid); assert(p && p.vendorId === v.id && !p.isCombo, 'Product not found.');
    delta = Math.round(+delta); assert(delta !== 0, 'Enter a quantity to add or remove.'); assert(String(reason || '').trim(), 'Choose a reason.');
    const after = p.stock + delta; const held = heldQty(p.id); assert(after >= 0, 'Stock can’t go below zero.'); assert(after >= held, `${held} are held for open orders; stock can’t go below that.`);
    p.stock = after; S.inventoryAdjustments.push({ id: nid('IA'), productId: p.id, vendorId: v.id, delta, reason: String(reason).trim(), orderId: null, by: u.id, at: now(), after }); stockAlerts([p.id]); return after;
  });
  api.savePromotion = (actor, f) => tx(() => {
    const { u, v } = needVendor(actor, 'vendor.products'); const p = product(f.productId); assert(p && p.vendorId === v.id && !p.isCombo, 'Choose one of your items.');
    const pct = Math.round(+f.pct); assert(pct >= 5 && pct <= 70, 'Discount must be 5–70%.'); const days = Math.round(+f.days); assert(days >= 1 && days <= 60, 'Run it for 1–60 days.');
    S.promotions.filter((x) => x.kind === 'discount' && x.productId === p.id).forEach((x) => (x.active = false));
    S.promotions.push({ id: nid('PM'), vendorId: v.id, kind: 'discount', productId: p.id, pct, title: String(f.title || '').trim() || `${pct}% off ${p.name}`, active: true, startsAt: now(), endsAt: U.startOfDay(now()) + days * 86400000 - 1 });
    audit(u, 'Created promotion', 'promotions', p.id, pct + '% off ' + p.name);
  });
  api.togglePromotion = (actor, id, on) => tx(() => { const { v } = needVendor(actor, 'vendor.products'); const pr = byId('promotions', id); assert(pr && pr.vendorId === v.id, 'Promotion not found.'); pr.active = !!on; });
  api.saveLoyalty = (actor, f) => tx(() => { const { u, v } = needVendor(actor, 'vendor.settings'); const n = Math.round(+f.everyN), a = Math.round(+f.amount); assert(n >= 2 && n <= 50, 'Reward every 2–50 orders.'); assert(a >= 5 && a <= 500, 'Voucher must be ₱5–₱500.'); v.loyalty = { enabled: !!f.enabled, everyN: n, amount: a }; audit(u, 'Updated loyalty rewards', 'vendorProfiles', v.id, `${f.enabled ? 'On' : 'Off'}: every ${n} orders → ₱${a}`); });
  api.saveStoreProfile = (actor, f) => tx(() => { const { u, v } = needVendor(actor, 'vendor.settings'); assert(String(f.description || '').trim().length >= 10, 'Describe your store in a sentence.'); v.description = String(f.description).slice(0, 200); v.location = String(f.location || v.location).slice(0, 80); audit(u, 'Updated store profile', 'vendorProfiles', v.id); });
  api.generateReport = (actor, from, to, vendorId) => tx(() => {
    const u = needUser(actor); let vid = vendorId || null;
    if (u.role === 'vendor_owner' || u.role === 'vendor_staff') { assert(can(u, 'vendor.reports'), 'Only the store owner can view sales reports.', 'PERM'); vid = u.vendorId; } else needAdmin(actor, 'dash');
    assert(from <= to, 'The start date must be before the end date.'); const sum = salesSummary({ vendorId: vid, from, to });
    S.salesReports.push({ id: nid('SRP'), vendorId: vid, from, to, generatedAt: now(), by: u.id, gross: sum.gross, net: sum.net, orders: sum.orders }); return sum;
  });
  api.vendorReply = (actor, ticketId, body) => tx(() => {
    const { u, v } = needVendor(actor, 'vendor.orders'); const t = byId('supportTickets', ticketId); assert(t && t.vendorId === v.id && t.status === 'awaiting_vendor', 'This ticket is not waiting for your reply.', 'PERM');
    body = String(body || '').trim(); assert(body, 'Write a reply.'); S.supportMessages.push({ id: nid('M'), ticketId: t.id, senderId: u.id, senderRole: 'vendor', body, at: now(), readByCustomer: true, readByAdmin: false });
    t.status = 'under_review'; t.updatedAt = now(); notifyAdmins('tickets', 'Vendor replied on ' + t.ref, body.slice(0, 90), 'info', { app: 'admin', route: 'support', id: t.id });
  });
  api.vendorApply = (f) => tx(() => {
    const email = String(f.email || '').trim().toLowerCase();
    assert(String(f.businessName || '').trim().length >= 3, 'Enter your business name.'); assert(String(f.representative || '').trim().length >= 3, 'Enter the owner or authorized representative.');
    assert(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email), 'Enter a valid email.'); assert(!S.users.some((u) => u.email === email), 'This email already has an account.');
    assert(/^(09|\+639)\d{9}$/.test(String(f.contact || '').replace(/[\s-]/g, '')), 'Enter a mobile number like 0917 123 4567.'); assert(String(f.description || '').trim().length >= 10, 'Describe what you sell.');
    assert(String(f.location || '').trim(), 'Enter your stall location.'); assert((f.categories || []).length, 'Pick at least one food category.'); assert(String(f.password || '').length >= 8, 'Use at least 8 characters for the password.');
    const uid = nid('U'), vid = nid('V'), salt = U.code(rand, 8);
    S.users.push({ id: uid, name: f.representative.trim(), email, role: 'vendor_owner', vendorId: vid, pwHash: U.demoHash(f.password, salt), salt, verified: true, status: 'active', createdAt: now() });
    S.vendorStaff.push({ userId: uid, vendorId: vid, position: 'Owner' });
    S.vendorProfiles.push({ id: vid, name: f.businessName.trim(), ownerUserId: uid, description: f.description.trim(), location: f.location.trim(), categories: f.categories, hue: 28, artKind: 'snack', status: 'pending', restrictions: { orders: false, payments: false }, accepting: true, loyalty: { enabled: false, everyN: 5, amount: 20 }, createdAt: now() });
    S.pickupSchedules.push({ vendorId: vid, days: [1, 2, 3, 4, 5, 6], open: '08:00', close: '17:00', cutoffMins: 20, slotMins: 15, capacity: 6, leadMins: 15, tempClosed: false, closureNote: '', holidays: [], overrides: {} });
    const a = { id: nid('VA'), ref: 'VA-' + U.pad(nextSeq('appref'), 4), vendorId: vid, applicantUserId: uid, businessName: f.businessName.trim(), representative: f.representative.trim(), email, contact: String(f.contact).replace(/[\s-]/g, ''), description: f.description.trim(), location: f.location.trim(), categories: f.categories, hours: String(f.hours || 'Mon–Sat, 8:00 AM–5:00 PM'), documents: (f.documents || []).filter(Boolean), status: 'pending', infoRequest: '', history: [{ at: now(), status: 'pending', by: uid, note: 'Application submitted' }], submittedAt: now() };
    S.vendorApplications.push(a);
    notifyAdmins('vendors.apps', 'New vendor application ' + a.ref, `${a.businessName} · ${a.location}`, 'new', { app: 'admin', route: 'vendors', id: a.id });
    return { userId: uid, vendorId: vid, appId: a.id, ref: a.ref };
  });
  api.updateApplication = (actor, f) => tx(() => {
    const u = needUser(actor); const a = S.vendorApplications.find((x) => x.applicantUserId === u.id); assert(a, 'Application not found.');
    assert(a.status === 'info_required', 'Your application is not waiting for more information.', 'STATE'); const note = String(f.note || '').trim(); assert(note.length >= 5, 'Tell the reviewer what you updated.');
    if (f.documents && f.documents.length) a.documents.push(...f.documents.filter(Boolean)); if (f.hours) a.hours = f.hours;
    a.status = 'under_review'; a.history.push({ at: now(), status: 'under_review', by: u.id, note: 'Applicant updated: ' + note });
    notifyAdmins('vendors.apps', 'Application updated ' + a.ref, `${a.businessName}: ${note.slice(0, 80)}`, 'info', { app: 'admin', route: 'vendors', id: a.id });
  });

  /* ---- support tickets (customer + admin) ---- */
  api.createTicket = (actor, f) => tx(() => {
    const u = needCustomer(actor); assert(GB.TICKET_CATS[f.category], 'Choose what the problem is about.'); const desc = String(f.description || '').trim(); assert(desc.length >= 10, 'Describe the problem in a sentence or two.');
    let o = null; if (f.orderId) { o = order(f.orderId); assert(o && o.customerId === u.id, 'Choose one of your orders.'); }
    if (f.category === 'refund') { assert(o, 'Choose the order to refund.'); const p = paymentOf(o); assert(['paid', 'partially_refunded'].includes(p.status), 'Only paid orders can be refunded. Unpaid cash orders have nothing to refund.', 'UNPAID'); assert(!S.refundRequests.some((r) => r.orderId === o.id && !['rejected', 'refunded'].includes(r.status)), 'A refund for this order is already open.', 'DUP'); }
    const t = { id: nid('T'), ref: 'TKT-' + U.pad(nextSeq('tktref'), 4), customerId: u.id, orderId: o ? o.id : null, vendorId: o ? o.vendorId : null, category: f.category, description: desc, attachments: (f.attachments || []).slice(0, 3), status: 'submitted', createdAt: now(), updatedAt: now(), assignedTo: null };
    S.supportTickets.push(t); S.supportMessages.push({ id: nid('M'), ticketId: t.id, senderId: u.id, senderRole: 'customer', body: desc, at: now(), readByCustomer: true, readByAdmin: false });
    let r = null; if (f.category === 'refund') { r = startRefund(o, paymentOf(o), 'customer', desc, t.id); t.refundId = r.id; }
    notifyAdmins('tickets', 'New ticket ' + t.ref + ' · ' + GB.TICKET_CATS[t.category], `${u.name}${o ? ' · ' + o.ref : ''}: ${desc.slice(0, 70)}`, 'new', { app: 'admin', route: 'support', id: t.id });
    return { ticketId: t.id, ref: t.ref, refundId: r && r.id };
  });
  api.postMessage = (actor, ticketId, body) => tx(() => {
    const u = needUser(actor); const t = byId('supportTickets', ticketId); assert(t, 'Ticket not found.'); body = String(body || '').trim(); assert(body, 'Write a message.');
    const isCust = u.role === 'customer'; if (isCust) assert(t.customerId === u.id, 'Ticket not found.', 'PERM'); else needAdmin(actor, 'tickets');
    assert(t.status !== 'closed', 'This ticket is closed. Open a new one if you still need help.', 'CLOSED');
    S.supportMessages.push({ id: nid('M'), ticketId: t.id, senderId: u.id, senderRole: isCust ? 'customer' : 'admin', body: body.slice(0, 1000), at: now(), readByCustomer: !isCust ? false : true, readByAdmin: isCust ? false : true });
    t.updatedAt = now(); if (!t.assignedTo && !isCust) t.assignedTo = u.id;
    if (isCust) { if (t.status === 'awaiting_customer') t.status = 'under_review'; notifyAdmins('tickets', 'Customer replied on ' + t.ref, body.slice(0, 90), 'info', { app: 'admin', route: 'support', id: t.id }); }
    else { if (t.status === 'submitted') t.status = 'under_review'; notify(t.customerId, 'Support replied on ' + t.ref, body.slice(0, 90), 'info', { app: 'customer', route: 'ticket', id: t.id }); }
  });
  api.setTicketStatus = (actor, ticketId, status, note) => tx(() => {
    const u = needAdmin(actor, 'tickets'); const t = byId('supportTickets', ticketId); assert(t, 'Ticket not found.'); assert(GB.TICKET_STATUS[status], 'Unknown status.');
    if (status === 'awaiting_vendor') { assert(t.vendorId, 'This ticket has no related vendor.'); notifyVendor(t.vendorId, 'Support needs your input on ' + t.ref, GB.TICKET_CATS[t.category] + ': ' + t.description.slice(0, 80), 'warn', { app: 'vendor', route: 'support', id: t.id }); }
    const old = t.status; t.status = status; t.updatedAt = now(); t.assignedTo = t.assignedTo || u.id;
    S.supportMessages.push({ id: nid('M'), ticketId: t.id, senderId: u.id, senderRole: 'system', body: `Status: ${GB.TICKET_STATUS[old]} → ${GB.TICKET_STATUS[status]}${note ? ' · ' + note : ''}`, at: now(), readByCustomer: false, readByAdmin: true });
    notify(t.customerId, t.ref + ' is now ' + GB.TICKET_STATUS[status], note || 'Open the ticket for details.', status === 'resolved' || status === 'approved' ? 'good' : 'info', { app: 'customer', route: 'ticket', id: t.id });
    audit(u, `Ticket ${GB.TICKET_STATUS[old]} → ${GB.TICKET_STATUS[status]}`, 'supportTickets', t.id, note || '');
  });
  api.markTicketRead = (actor, ticketId) => tx(() => { const u = needUser(actor); S.supportMessages.filter((m) => m.ticketId === ticketId).forEach((m) => { if (u.role === 'customer') m.readByCustomer = true; else m.readByAdmin = true; }); });
  api.markNotifs = (actor, id) => tx(() => { const u = needUser(actor); S.notifications.filter((n) => n.userId === u.id && (id === 'all' || n.id === id)).forEach((n) => (n.read = true)); });

  /* ---- refunds (admin) ---- */
  api.refundAction = (actor, refundId, action, x = {}) => tx(() => {
    const u = needAdmin(actor, 'refunds'); const r = byId('refundRequests', refundId); assert(r, 'Refund not found.');
    const o = order(r.orderId), p = byId('payments', r.paymentId), t = r.ticketId && byId('supportTickets', r.ticketId);
    const note = String(x.note || '').trim(); const need = (...s) => assert(s.includes(r.status), `Can’t do that while the refund is “${GB.REFUND_STATUS[r.status]}”.`, 'STATE');
    const rec = (label) => { r.updatedAt = now(); S.refundRecords.push({ id: nid('RR'), refundId: r.id, action: label, status: r.status, by: u.id, at: now(), note }); audit(u, 'Refund ' + r.ref + ': ' + label, 'refundRequests', r.id, note); };
    const tell = (title, body, kind) => notify(r.customerId, title, body, kind, t ? { app: 'customer', route: 'ticket', id: t.id } : { app: 'customer', route: 'order', id: o.id });
    switch (action) {
      case 'review': need('requested', 'info_requested'); r.status = 'under_review'; if (t) t.status = 'under_review'; rec('Started review'); tell('Refund under review', `${r.ref} for ${o.ref} is being reviewed.`, 'info'); break;
      case 'request_info': need('requested', 'under_review'); assert(note.length >= 5, 'Say what information you need.'); r.status = 'info_requested'; if (t) { t.status = 'awaiting_customer'; S.supportMessages.push({ id: nid('M'), ticketId: t.id, senderId: u.id, senderRole: 'admin', body: note, at: now(), readByCustomer: false, readByAdmin: true }); } rec('Requested more information'); tell('More information needed', note, 'warn'); break;
      case 'approve': {
        need('requested', 'under_review', 'info_requested'); const max = U.round2(p.amount - (p.refunded || 0)); const amt = x.amount != null ? U.round2(+x.amount) : r.amount;
        assert(amt > 0 && amt <= max, `Refund must be between ₱0.01 and ${U.money(max)}.`); r.amount = amt; r.status = 'approved'; p.status = 'refund_pending'; if (t) t.status = 'approved'; rec('Approved ' + U.money(amt)); tell('Refund approved', `${U.money(amt)} for ${o.ref} is approved. We’ll tell you when it’s processed.`, 'good'); break;
      }
      case 'reject': need('requested', 'under_review', 'info_requested', 'approved'); assert(note.length >= 5, 'Give the customer a reason.'); r.status = 'rejected'; if (p.status === 'refund_pending') p.status = (p.refunded || 0) > 0 ? 'partially_refunded' : 'paid'; if (t) t.status = 'rejected'; rec('Rejected'); tell('Refund not approved', note, 'bad'); break;
      case 'process': need('approved'); r.status = 'processing'; rec(r.method === 'cash' ? 'Cash refund prepared at the vendor counter' : 'Sent to ' + GB.PAY_METHOD[r.method] + ' (simulated)'); tell('Refund processing', r.method === 'cash' ? `Collect ${U.money(r.amount)} cash at ${vendor(r.vendorId).name}.` : `${U.money(r.amount)} is on its way back to your ${GB.PAY_METHOD[r.method]}.`, 'info'); break;
      case 'complete': {
        need('processing'); r.status = 'refunded'; p.refunded = U.round2((p.refunded || 0) + r.amount); p.status = p.refunded >= p.amount ? 'refunded' : 'partially_refunded';
        const tr = txn(p, 'refund', -r.amount, 'success', (r.method === 'cash' ? 'Cash refund released at counter' : 'Refund credited (simulated)') + ' · ' + r.ref); r.refundTxnRef = tr.ref;
        if (t) t.status = 'resolved'; rec(r.method === 'cash' ? 'Cash refund released and recorded' : 'Refund completed (simulated)'); tell('Refund complete', `${U.money(r.amount)} refunded for ${o.ref}. Ref ${tr.ref}.`, 'good'); break;
      }
      default: throw new GBError('Unknown refund action.');
    }
    return r.status;
  });

  /* ---- vendors, customers, ratings, settings (admin) ---- */
  api.appAction = (actor, appId, action, note) => tx(() => {
    const u = needAdmin(actor, 'vendors.apps'); const a = byId('vendorApplications', appId); assert(a, 'Application not found.'); const v = vendor(a.vendorId); note = String(note || '').trim();
    const map = { under_review: ['pending'], request_info: ['pending', 'under_review'], approve: ['pending', 'under_review'], reject: ['pending', 'under_review', 'info_required'] };
    assert(map[action] && map[action].includes(a.status), `Can’t do that while the application is “${GB.APP_STATUS[a.status]}”.`, 'STATE');
    if (action === 'request_info' || action === 'reject') assert(note.length >= 5, action === 'reject' ? 'Give a reason for rejecting.' : 'Say what information is needed.');
    const next = { under_review: 'under_review', request_info: 'info_required', approve: 'approved', reject: 'rejected' }[action];
    a.status = next; if (action === 'request_info') a.infoRequest = note; a.history.push({ at: now(), status: next, by: u.id, note: note || GB.APP_STATUS[next] });
    if (action === 'approve') v.status = 'approved'; if (action === 'reject') v.status = 'rejected';
    notify(a.applicantUserId, 'Application ' + a.ref + ': ' + GB.APP_STATUS[next], note || (action === 'approve' ? 'Welcome to GrubBell! You can now add products and take orders.' : 'We’re reviewing your application.'), action === 'approve' ? 'good' : action === 'reject' ? 'bad' : 'info', { app: 'vendor', route: 'application' });
    audit(u, 'Vendor application → ' + GB.APP_STATUS[next], 'vendorApplications', a.id, a.businessName + (note ? ': ' + note : ''));
  });
  api.suspendVendor = (actor, vid, f) => tx(() => {
    const u = needAdmin(actor, 'vendors.suspend'); const v = vendor(vid); assert(v && ['approved', 'suspended'].includes(v.status), 'Only active vendors can be suspended.');
    const reason = String(f.reason || '').trim(); assert(reason.length >= 5, 'Explain why.'); assert(f.orders || f.payments, 'Choose at least one restriction.'); assert(f.confirm, 'Tick the confirmation box.');
    v.status = 'suspended'; v.restrictions = { orders: !!f.orders, payments: !!f.payments }; v.suspension = { reason, by: u.id, at: now() };
    notifyVendor(v.id, 'Your store is suspended', reason + (f.orders ? ' New orders are paused.' : '') + (f.payments ? ' Online payments are paused.' : '') + ' Existing orders and records stay available.', 'bad', { app: 'vendor', route: 'dashboard' });
    audit(u, 'Suspended vendor' + (f.orders ? ' (new orders blocked)' : '') + (f.payments ? ' (payments blocked)' : ''), 'vendorProfiles', v.id, v.name + ': ' + reason);
  });
  api.restoreVendor = (actor, vid, note) => tx(() => { const u = needAdmin(actor, 'vendors.suspend'); const v = vendor(vid); assert(v && v.status === 'suspended', 'Only suspended vendors can be restored.'); v.status = 'approved'; v.restrictions = { orders: false, payments: false }; v.suspension = null; notifyVendor(v.id, 'Your store is restored', note || 'You can take orders again.', 'good', { app: 'vendor', route: 'dashboard' }); audit(u, 'Restored vendor', 'vendorProfiles', v.id, v.name + (note ? ': ' + note : '')); });
  api.deactivateVendor = (actor, vid, f) => tx(() => {
    const u = needAdmin(actor, 'vendors.suspend'); const v = vendor(vid); assert(v && v.status !== 'deactivated', 'Vendor not found.'); const reason = String(f.reason || '').trim(); assert(reason.length >= 5, 'Explain why.'); assert(String(f.typed || '').trim() === v.name, 'Type the store name exactly to confirm.');
    v.status = 'deactivated'; v.restrictions = { orders: true, payments: true }; notifyVendor(v.id, 'Your store was deactivated', reason, 'bad'); audit(u, 'Deactivated vendor', 'vendorProfiles', v.id, v.name + ': ' + reason);
  });
  api.restrictCustomer = (actor, uid, on, reason) => tx(() => {
    const u = needAdmin(actor, 'customers.restrict'); const c = user(uid); assert(c && c.role === 'customer', 'Customer not found.'); reason = String(reason || '').trim(); assert(!on || reason.length >= 5, 'Explain the restriction.');
    c.status = on ? 'restricted' : 'active'; c.restrictionReason = on ? reason : '';
    notify(c.id, on ? 'Ordering is paused on your account' : 'Your account is fully active again', on ? reason + ' Contact support if you think this is a mistake.' : 'You can order again.', on ? 'bad' : 'good', { app: 'customer', route: 'help' });
    audit(u, on ? 'Restricted customer ordering' : 'Lifted customer restriction', 'users', c.id, c.name + (reason ? ': ' + reason : ''));
  });
  api.moderateRating = (actor, rid, hide, reason) => tx(() => { const u = needAdmin(actor, 'ratings'); const r = byId('customerRatings', rid); assert(r, 'Rating not found.'); reason = String(reason || '').trim(); assert(!hide || reason.length >= 5, 'Say which rule the comment breaks.'); r.hidden = !!hide; r.hiddenReason = hide ? reason : ''; r.flagged = false; audit(u, hide ? 'Hid rating comment (score kept)' : 'Restored rating comment', 'customerRatings', r.id, reason); });
  api.saveSettings = (actor, f) => tx(() => { const u = needAdmin(actor, 'settings'); const s = settings(); const fee = +f.platformFeePct, sf = +f.serviceFee, hold = +f.holdMinutes; assert(fee >= 0 && fee <= 30, 'Platform fee must be 0–30%.'); assert(sf >= 0 && sf <= 50, 'Service fee must be ₱0–₱50.'); assert(hold >= 3 && hold <= 60, 'Payment window must be 3–60 minutes.'); Object.assign(s, { platformFeePct: fee, serviceFee: U.round2(sf), holdMinutes: Math.round(hold) }); audit(u, 'Updated platform settings', 'settings', 'S1', `fee ${fee}%, service ₱${sf}, window ${hold} min`); });
  api.runSettlement = (actor) => tx(() => {
    const u = needAdmin(actor, 'settings'); const due = S.payments.filter((p) => p.method !== 'cash' && ['paid', 'partially_refunded', 'refunded'].includes(p.status) && !p.settled && order(p.orderId).status === 'completed');
    const byV = {}; due.forEach((p) => { p.settled = true; p.settledAt = now(); byV[p.vendorId] = byV[p.vendorId] || []; byV[p.vendorId].push(p); });
    const fee = settings().platformFeePct / 100; let total = 0;
    Object.entries(byV).forEach(([vid, ps]) => { const net = U.round2(U.sum(ps, (p) => p.amount - (p.refunded || 0)) * (1 - fee)); total += net; S.transactions.push({ id: nid('TX'), ref: 'SIM-STL-' + U.pad(nextSeq('stlref'), 5), paymentId: null, orderId: null, vendorId: vid, type: 'settlement', method: 'bank', amount: net, status: 'success', at: now(), note: `Settled ${ps.length} e-payments after ${settings().platformFeePct}% platform fee (simulated)` }); notifyVendor(vid, 'Payout sent (simulated)', `${U.money(net)} for ${ps.length} online payments.`, 'good', { app: 'vendor', route: 'reports' }); });
    audit(u, 'Ran settlement (simulated)', 'transactions', '-', `${due.length} payments, ${U.money(total)} to ${Object.keys(byV).length} vendors`); return { count: due.length, total: U.round2(total), vendors: Object.keys(byV).length };
  });

  /* ================= read helpers (scoped by who is asking) ================= */
  const q = GB.q = {};
  q.user = user; q.vendor = vendor; q.product = product; q.order = order; q.sched = sched; q.settings = settings; q.role = role;
  q.profile = (uid) => S.customerProfiles.find((p) => p.userId === uid);
  q.vendorState = vendorState; q.slotsFor = slotsFor; q.slotStatusToday = slotStatusToday; q.avail = avail; q.listed = listed; q.sellable = sellable; q.priceOf = priceOf; q.heldQty = heldQty;
  q.cart = cartView; q.salesSummary = salesSummary; q.maxPrep = (items) => maxPrep(items);
  q.category = (id) => S.productCategories.find((c) => c.id === id);
  q.vendorsPublic = () => S.vendorProfiles.filter((v) => ['approved', 'suspended'].includes(v.status));
  q.menu = (vid) => S.products.filter((p) => p.vendorId === vid && !p.archived && listed(p));
  q.paymentOf = (o) => paymentOf(o);
  q.items = (oid) => S.orderItems.filter((i) => i.orderId === oid);
  q.ratingAvg = (vid) => { const r = S.customerRatings.filter((x) => x.vendorId === vid); return r.length ? { avg: Math.round((U.sum(r, (x) => x.overall) / r.length) * 10) / 10, n: r.length } : { avg: 0, n: 0 }; };
  q.isFav = (uid, kind, id) => S.favorites.some((f) => f.userId === uid && f.kind === kind && f.refId === id);
  q.notifs = (uid) => S.notifications.filter((n) => n.userId === uid).sort((a, b) => b.at - a.at);
  q.unread = (uid) => S.notifications.filter((n) => n.userId === uid && !n.read).length;
  q.ordersOfCustomer = (actor) => S.orders.filter((o) => o.customerId === actor.id).sort((a, b) => b.placedAt - a.placedAt);
  q.ordersOfVendor = (actor) => { const u = user(actor.id); return S.orders.filter((o) => o.vendorId === u.vendorId).sort((a, b) => a.placedAt - b.placedAt); };
  q.orderDetail = (actor, id) => {
    const u = needUser(actor); const o = order(id); assert(o, 'Order not found.');
    const ok = o.customerId === u.id || (u.vendorId && u.vendorId === o.vendorId) || can(u, 'orders.view'); assert(ok, 'You don’t have access to this order.', 'PERM');
    return { o, items: q.items(o.id), history: S.orderStatusHistory.filter((h) => h.orderId === o.id), pay: paymentOf(o), txns: S.transactions.filter((t) => t.orderId === o.id), refunds: S.refundRequests.filter((r) => r.orderId === o.id), rating: S.customerRatings.find((r) => r.orderId === o.id), vendor: vendor(o.vendorId), customer: user(o.customerId) };
  };
  q.ticketsOfCustomer = (actor) => S.supportTickets.filter((t) => t.customerId === actor.id).sort((a, b) => b.updatedAt - a.updatedAt);
  q.ticket = (actor, id) => {
    const u = needUser(actor); const t = byId('supportTickets', id); assert(t, 'Ticket not found.');
    assert(t.customerId === u.id || can(u, 'tickets') || (u.vendorId && t.vendorId === u.vendorId && t.status === 'awaiting_vendor'), 'You don’t have access to this ticket.', 'PERM');
    return { t, msgs: S.supportMessages.filter((m) => m.ticketId === t.id), refund: t.refundId && byId('refundRequests', t.refundId), order: t.orderId && order(t.orderId) };
  };
  q.unreadTicket = (t, forRole) => S.supportMessages.some((m) => m.ticketId === t.id && (forRole === 'customer' ? !m.readByCustomer : !m.readByAdmin));
  q.vouchers = (uid, vid) => S.loyaltyRewards.filter((r) => r.customerId === uid && (!vid || r.vendorId === vid) && r.status === 'available');
  q.popular = (n = 6) => { const c = {}; S.orderItems.forEach((i) => { const o = order(i.orderId); if (o && o.status === 'completed' && o.placedAt > now() - 14 * 86400000) c[i.productId] = (c[i.productId] || 0) + i.qty; }); return Object.entries(c).sort((a, b) => b[1] - a[1]).map(([id]) => product(id)).filter((p) => p && listed(p) && vendor(p.vendorId).status === 'approved').slice(0, n); };
  q.search = (f) => {
    const txt = String(f.text || '').trim().toLowerCase();
    return S.products.filter((p) => !p.archived && listed(p) && vendor(p.vendorId).status === 'approved'
      && (!txt || (p.name + ' ' + p.description + ' ' + vendor(p.vendorId).name + ' ' + (q.category(p.categoryId) || {}).name).toLowerCase().includes(txt))
      && (!f.categoryId || p.categoryId === f.categoryId) && (!f.vendorId || p.vendorId === f.vendorId)
      && (!f.min || priceOf(p).unit >= +f.min) && (!f.max || priceOf(p).unit <= +f.max)
      && (!f.veg || p.tags.includes('vegetarian')) && (!f.spicy || p.tags.includes('spicy')));
  };
  q.platform = (from, to) => {
    const custs = S.users.filter((u) => u.role === 'customer'); const prof = (u) => q.profile(u.id) || {};
    const inR = (t) => t >= from && t <= to; const os = S.orders.filter((o) => inR(o.placedAt));
    return {
      customers: custs.length, students: custs.filter((u) => prof(u).accountType === 'student').length, faculty: custs.filter((u) => prof(u).accountType === 'faculty').length, staff: custs.filter((u) => prof(u).accountType === 'staff').length,
      vendors: S.vendorProfiles.length, pending: S.vendorApplications.filter((a) => ['pending', 'under_review', 'info_required'].includes(a.status)).length,
      approved: S.vendorProfiles.filter((v) => v.status === 'approved').length, suspended: S.vendorProfiles.filter((v) => v.status === 'suspended').length,
      orders: os.length, active: os.filter((o) => ['pending_payment', 'awaiting_acceptance', 'received', 'preparing', 'ready', 'cancel_requested'].includes(o.status)).length,
      completed: os.filter((o) => o.status === 'completed').length, cancelled: os.filter((o) => ['cancelled', 'rejected'].includes(o.status)).length,
      refunds: S.refundRequests.filter((r) => inR(r.createdAt)).length, openRefunds: S.refundRequests.filter((r) => !['refunded', 'rejected'].includes(r.status)).length,
      complaints: S.supportTickets.filter((t) => inR(t.createdAt) && t.category !== 'refund').length, openTickets: S.supportTickets.filter((t) => !['resolved', 'closed', 'rejected'].includes(t.status)).length,
      sales: salesSummary({ from, to }),
    };
  };
  q.table = (name) => S[name] || [];

  /* expose internals for the seed and test runner only */
  GB._int = { T, byId, nid, nextSeq, rand, notify, notifyVendor, notifyAdmins, audit, history, setStatus, txn, holdStock, commitStock, completeOrder, startRefund, slotKeyOf, paymentSuccess, get S() { return S; }, set S(v) { S = v; } };
})(typeof window !== 'undefined' ? window : globalThis);
