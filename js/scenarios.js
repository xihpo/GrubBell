/* GrubBell — the 10 required end-to-end test scenarios.
   They call the same API the three interfaces use. By default each runs on a throwaway copy of the data. */
(function (G) {
  const GB = G.GB; const U = GB.util;

  function harness() {
    const steps = [];
    const ids = () => GB.store.S.meta.ids;
    const as = (k) => ({ id: ids().C[k] || ids().A[k] || ids().VU[k] || k });
    const ok = (label, cond, detail) => { steps.push({ ok: !!cond, label, detail: detail || '' }); if (!cond) throw new Error('Check failed: ' + label); };
    const step = (label, fn) => { const r = fn(); steps.push({ ok: true, label, detail: typeof r === 'string' ? r : '' }); return r; };
    const blocked = (label, fn, code) => { try { fn(); } catch (e) { const good = !code || e.code === code; steps.push({ ok: good, label, detail: 'Blocked: “' + e.message + '”' }); if (!good) throw new Error('Wrong error: ' + e.code); return e; } steps.push({ ok: false, label, detail: 'Expected the system to block this, but it went through.' }); throw new Error('Not blocked: ' + label); };
    const S = () => GB.store.S;
    const slot = (customer, nth = 0) => { const c = GB.q.cart(customer.id); const items = S().shoppingCarts.find((x) => x.userId === customer.id).items; const sl = GB.q.slotsFor(c.vendor.id, GB.clock.now(), GB.q.maxPrep(items) + 5).filter((s) => !s.full); return sl[nth]; };
    // Records are looked up fresh on every read: a refused action rolls the whole database back to its previous copy.
    const live = (table, id) => new Proxy({}, { get: (_, k) => { const row = S()[table].find((x) => x.id === id); return row ? row[k] : undefined; } });
    const order = (id) => live('orders', id);
    const pay = (o) => live('payments', o.paymentId);
    const notes = (k) => S().notifications.filter((n) => n.userId === as(k).id);
    const fresh = (customer) => { const c = S().shoppingCarts.find((x) => x.userId === customer.id); if (c && c.items.length) GB.api.cartClear(customer); };
    const todaySales = (vid) => GB.q.salesSummary({ vendorId: vid, from: U.startOfDay(GB.clock.now()), to: GB.clock.now() + 86400000 });
    return { steps, ids, as, ok, step, blocked, S, slot, order, pay, notes, fresh, todaySales, live };
  }

  const list = [
    { id: 1, title: 'Successful cash order', who: 'Student · Lola Nena’s Kitchen', run(h) {
      const { as, ok, step, blocked, ids, slot, order, pay, fresh, todaySales } = h; const andrea = as('andrea'), nena = as('nena'), V = ids().V.nena;
      fresh(andrea); const before = todaySales(V);
      step('Student adds Pork Sinigang to the cart', () => { GB.api.cartAdd(andrea, ids().P.sinigang, 1); return 'Cart total ' + U.money(GB.q.cart(andrea.id).subtotal); });
      const s = slot(andrea); const r = step('Chooses cash on pickup and places the order', () => GB.api.placeOrder(andrea, { slotKey: s.key, method: 'cash' })); const o = order(r.orderId);
      ok('Order shows Awaiting Vendor Acceptance; payment is Unpaid', o.status === 'awaiting_acceptance' && pay(o).status === 'unpaid', o.ref + ' · pickup ' + s.label);
      ok('The vendor sees it in New Orders right away', GB.q.ordersOfVendor(nena).some((x) => x.id === o.id && x.status === 'awaiting_acceptance'));
      step('Vendor accepts', () => GB.api.vendorAction(nena, o.id, 'accept')); step('Vendor starts preparing', () => GB.api.vendorAction(nena, o.id, 'start')); step('Vendor marks it ready', () => GB.api.vendorAction(nena, o.id, 'ready'));
      blocked('Wrong pickup code is refused', () => GB.api.vendorAction(nena, o.id, 'confirmPickup', { code: '0000' === o.pickupCode ? '1111' : '0000', cashReceived: true }), 'CODE');
      blocked('Release is refused until cash is collected', () => GB.api.vendorAction(nena, o.id, 'confirmPickup', { code: o.pickupCode }), 'CASH');
      step('Student shows code ' + o.pickupCode + '; vendor collects cash and confirms pickup', () => GB.api.vendorAction(nena, o.id, 'confirmPickup', { code: o.pickupCode, cashReceived: true }));
      ok('Cash payment is now Paid and the order is Completed', o.status === 'completed' && pay(o).status === 'paid', 'Cash transaction recorded: ' + (h.S().transactions.find((t) => t.orderId === o.id && t.type === 'cash_collection') || {}).ref);
      blocked('A second pickup confirmation is prevented', () => GB.api.vendorAction(nena, o.id, 'confirmPickup', { code: o.pickupCode, cashReceived: true }), 'DUP');
      const after = todaySales(V); ok('Today’s sales report went up by the order total', U.round2(after.gross - before.gross) === o.total && U.round2(after.byMethod.cash - before.byMethod.cash) === o.total, U.money(before.gross) + ' → ' + U.money(after.gross));
    } },
    { id: 2, title: 'Successful e-wallet order', who: 'Faculty · Kape’t Tinapay · GCash', run(h) {
      const { as, ok, step, ids, slot, order, pay, notes, fresh, todaySales } = h; const reyes = as('reyes'), carlo = as('kape'), V = ids().V.kape;
      fresh(reyes); const before = todaySales(V); const n0 = notes('reyes').length;
      step('Faculty member adds an Iced Spanish Latte', () => { GB.api.cartAdd(reyes, ids().P.latte, 1); });
      const r = step('Chooses GCash (simulated) and places the order', () => GB.api.placeOrder(reyes, { slotKey: slot(reyes).key, method: 'gcash' })); const o = order(r.orderId);
      ok('Order waits for payment; vendor can see but not accept it yet', o.status === 'pending_payment' && pay(o).status === 'pending');
      step('Simulated GCash payment succeeds', () => { GB.api.simulatePayment(reyes, o.id, 'success'); return 'Ref ' + pay(o).txnRef; });
      ok('Payment is Paid; order is Awaiting Vendor Acceptance', pay(o).status === 'paid' && o.status === 'awaiting_acceptance');
      ['accept', 'start', 'ready'].forEach((a) => step('Vendor: ' + { accept: 'Accept order', start: 'Start preparing', ready: 'Mark as ready' }[a], () => GB.api.vendorAction(carlo, o.id, a)));
      const got = notes('reyes').slice(n0).map((n) => n.title); ok('Customer received a notification at each step', ['Payment confirmed', 'Order received', 'Preparing your order', 'Ding! Your order is ready'].every((t) => got.includes(t)), got.join(' → '));
      step('Customer collects; vendor confirms with the pickup code', () => GB.api.vendorAction(carlo, o.id, 'confirmPickup', { code: o.pickupCode }));
      const after = todaySales(V); ok('Order completed and the e-wallet sale appears in the vendor report', o.status === 'completed' && U.round2(after.byMethod.ewallet - before.byMethod.ewallet) === o.total, 'E-wallet today: ' + U.money(after.byMethod.ewallet));
    } },
    { id: 3, title: 'Failed payment', who: 'Student · Kape’t Tinapay · Maya', run(h) {
      const { as, ok, step, ids, slot, order, pay, notes, fresh, S } = h; const paolo = as('paolo'); const pid = ids().P.brew; const p = S().products.find((x) => x.id === pid);
      fresh(paolo); const a0 = GB.q.avail(p);
      step('Student adds 2 Brewed Barako Coffee', () => GB.api.cartAdd(paolo, pid, 2)); const sl = slot(paolo); const used0 = sl.used;
      const r = step('Places the order with Maya (simulated)', () => GB.api.placeOrder(paolo, { slotKey: sl.key, method: 'maya' })); const o = order(r.orderId);
      ok('Stock and pickup slot are held while payment is pending', GB.q.avail(p) === a0 - 2 && GB.q.slotsFor(o.vendorId).find((x) => x.key === sl.key).used === used0 + 1, `Available ${a0} → ${GB.q.avail(p)}`);
      step('Simulated payment fails', () => GB.api.simulatePayment(paolo, o.id, 'failed'));
      ok('Order is Payment Failed and is not treated as paid', o.status === 'payment_failed' && pay(o).status === 'failed' && !S().transactions.some((t) => t.orderId === o.id && t.status === 'success'));
      ok('Held stock and the pickup slot are released', GB.q.avail(p) === a0 && GB.q.slotsFor(o.vendorId).find((x) => x.key === sl.key).used === used0, 'Available back to ' + GB.q.avail(p));
      ok('Customer is told nothing was charged', notes('paolo').some((n) => n.title === 'Payment failed'));
    } },
    { id: 4, title: 'Vendor rejects an order', who: 'Staff · Silog Station · Maya', run(h) {
      const { as, ok, step, blocked, ids, slot, order, pay, notes, fresh, S } = h; const joy = as('joy'), jun = as('silog'), ken = as('ken');
      fresh(joy); step('Staff member orders Tapsilog', () => GB.api.cartAdd(joy, ids().P.tapsilog, 1));
      const r = step('Pays with Maya (simulated) — success', () => { const x = GB.api.placeOrder(joy, { slotKey: slot(joy).key, method: 'maya' }); GB.api.simulatePayment(joy, x.orderId, 'success'); return x; }); const o = order(r.orderId);
      blocked('Vendor can’t reject without giving a reason', () => GB.api.vendorAction(jun, o.id, 'reject', { reason: '' }));
      step('Vendor rejects: “Out of tapa for today”', () => GB.api.vendorAction(jun, o.id, 'reject', { reason: 'Out of tapa for today' }));
      const rf0 = S().refundRequests.find((x) => x.orderId === o.id); const rf = rf0 && h.live('refundRequests', rf0.id);
      ok('Customer is notified with the reason', notes('joy').some((n) => n.title === 'Order rejected' && n.body.includes('Out of tapa')));
      ok('Because it was paid, a refund starts automatically', rf && rf.status === 'approved' && pay(o).status === 'refund_pending', rf && rf.ref + ' · ' + U.money(rf.amount));
      step('Support processes the refund (simulated)', () => { GB.api.refundAction(ken, rf.id, 'process'); GB.api.refundAction(ken, rf.id, 'complete'); });
      ok('Order, payment and the original transaction are all still on record', o.status === 'rejected' && pay(o).status === 'refunded' && S().transactions.some((t) => t.orderId === o.id && t.type === 'payment' && t.status === 'success') && S().transactions.some((t) => t.orderId === o.id && t.type === 'refund'));
    } },
    { id: 5, title: 'Inventory exhaustion (last item)', who: 'Two students · Bangsilog', run(h) {
      const { as, ok, step, blocked, ids, slot, order, notes, fresh, S } = h; const andrea = as('andrea'), paolo = as('paolo'), jun = as('silog'); const pid = ids().P.bangsilog; const p = S().products.find((x) => x.id === pid);
      fresh(andrea); fresh(paolo);
      step('Vendor sets Bangsilog stock so exactly 1 is available', () => { const d = 1 - GB.q.avail(p); if (d) GB.api.adjustInventory(jun, pid, d, 'Stock count correction'); return 'Available: ' + GB.q.avail(p); });
      step('Both students add the last Bangsilog to their carts', () => { GB.api.cartAdd(andrea, pid, 1); GB.api.cartAdd(paolo, pid, 1); });
      const sa = slot(andrea), sp = slot(paolo);
      const results = step('Both press “Place order” at the same moment', () => {
        const out = []; [[andrea, sa, 'Andrea'], [paolo, sp, 'Paolo']].forEach(([who, s, name]) => { try { out.push({ name, ok: true, r: GB.api.placeOrder(who, { slotKey: s.key, method: 'cash' }) }); } catch (e) { out.push({ name, ok: false, e }); } });
        return out.map((x) => x.name + ': ' + (x.ok ? 'order ' + x.r.ref : 'refused — ' + x.e.message)).join(' · ');
      });
      void results; const mine = S().orders.filter((o) => S().orderItems.some((i) => i.orderId === o.id && i.productId === pid) && o.placedAt >= GB.clock.now() - 1000 && !['cancelled', 'payment_failed'].includes(o.status));
      ok('Only one order claims the last item', mine.length === 1 && GB.q.avail(p) === 0, 'Available now: ' + GB.q.avail(p));
      ok('The other student is told it sold out', notes('paolo').some((n) => n.title.includes('sold out')) || notes('andrea').some((n) => n.title.includes('sold out')));
      h.fresh(as('reyes')); blocked('Any further attempt is blocked', () => GB.api.cartAdd(as('reyes'), pid, 1), 'SOLDOUT');
      void order; void blocked;
    } },
    { id: 6, title: 'Pickup slot reaches capacity', who: 'Lola Nena’s Kitchen · 2-order slot', run(h) {
      const { as, ok, step, blocked, ids, slot, fresh } = h; const nena = as('nena'); const buyers = ['kyla', 'marco', 'bianca'].map(as); buyers.forEach(fresh);
      buyers.forEach((b) => GB.api.cartAdd(b, ids().P.icedtea, 1)); const s = slot(buyers[0]);
      step(`Vendor caps the ${s.label} slot at ${s.used + 2} orders`, () => GB.api.setSlotCapacity(nena, s.key, s.used + 2));
      step('Two customers book that slot', () => { GB.api.placeOrder(buyers[0], { slotKey: s.key, method: 'cash' }); GB.api.placeOrder(buyers[1], { slotKey: s.key, method: 'cash' }); });
      const now = GB.q.slotsFor(ids().V.nena, GB.clock.now(), 6).find((x) => x.key === s.key); ok('The slot now shows Fully booked', now.full, `${now.used}/${now.capacity} booked`);
      blocked('A third customer can’t book it', () => GB.api.placeOrder(buyers[2], { slotKey: s.key, method: 'cash' }), 'SLOT_FULL');
      const next = GB.q.slotsFor(ids().V.nena, GB.clock.now(), 6).find((x) => x.start > s.start && !x.full);
      step('They pick the next open slot instead — accepted', () => { GB.api.placeOrder(buyers[2], { slotKey: next.key, method: 'cash' }); return 'Booked ' + next.label; });
    } },
    { id: 7, title: 'Customer refund request', who: 'Faculty · Kape’t Tinapay · GCash', run(h) {
      const { as, ok, step, ids, slot, order, pay, notes, fresh, S } = h; const elena = as('elena'), carlo = as('kape'), ken = as('ken');
      fresh(elena); GB.api.cartAdd(elena, ids().P.hamcheese, 2); const r = GB.api.placeOrder(elena, { slotKey: slot(elena).key, method: 'gcash' }); const o = order(r.orderId);
      GB.api.simulatePayment(elena, o.id, 'success'); ['accept', 'start', 'ready'].forEach((a) => GB.api.vendorAction(carlo, o.id, a)); GB.api.vendorAction(carlo, o.id, 'confirmPickup', { code: o.pickupCode });
      step('Setup: a completed GCash order ' + o.ref, () => U.money(o.total));
      const t = step('Customer opens the order and requests a refund', () => GB.api.createTicket(elena, { category: 'refund', orderId: o.id, description: 'One of the two sandwiches was burnt. Please refund one.' }));
      const rf = h.live('refundRequests', t.refundId);
      ok('A ticket and a refund request are created', !!rf && rf.status === 'requested', t.ref + ' · ' + rf.ref);
      ok('Administrators are notified', notes('ken').some((n) => n.title.includes(t.ref)));
      step('Admin reviews and asks for a photo', () => { GB.api.refundAction(ken, rf.id, 'review'); GB.api.refundAction(ken, rf.id, 'request_info', { note: 'Could you send a photo of the burnt sandwich?' }); });
      step('Customer replies on the ticket', () => GB.api.postMessage(elena, t.ticketId, 'Attached a photo — the bottom was charred.'));
      step('Admin approves a partial refund of ₱55', () => GB.api.refundAction(ken, rf.id, 'approve', { amount: 55, note: 'One sandwich' }));
      step('Refund is processed (simulated) and completed', () => { GB.api.refundAction(ken, rf.id, 'process'); GB.api.refundAction(ken, rf.id, 'complete'); });
      const tk = S().supportTickets.find((x) => x.id === t.ticketId);
      ok('Customer sees Refunded and the ticket is Resolved', rf.status === 'refunded' && tk.status === 'resolved' && pay(o).status === 'partially_refunded', 'Payment: Partially Refunded (₱55 of ' + U.money(o.total) + ')');
      ok('The original payment record is untouched; the refund is a separate transaction', S().transactions.filter((x) => x.orderId === o.id && x.type === 'payment' && x.status === 'success').length === 1 && S().transactions.some((x) => x.orderId === o.id && x.type === 'refund' && x.amount === -55));
      ok('Every refund action is recorded with who and when', S().refundRecords.filter((x) => x.refundId === rf.id).length >= 5);
    } },
    { id: 8, title: 'Vendor application', who: 'New vendor · Vendor management admin', run(h) {
      const { ok, step, blocked, as, S } = h; const liza = as('liza');
      const a = step('A food business applies to join', () => GB.api.vendorApply({ businessName: 'Tita Lorie’s Lugawan', representative: 'Lorie Domingo', email: 'lorie' + Math.floor(Math.random() * 1e6) + '@lugawan.test', contact: '0917 555 0199', description: 'Lugaw, goto and arroz caldo with toppings.', location: 'Main Canteen, Stall 9', categories: ['meals'], password: 'lugaw2026', documents: ['Mayor’s permit.pdf'] }));
      const lorie = { id: a.userId }; const app = h.live('vendorApplications', a.appId);
      ok('Application is Pending and the vendor can’t publish yet', app.status === 'pending', a.ref);
      blocked('Publishing a product before approval is blocked', () => GB.api.saveProduct(lorie, { name: 'Arroz Caldo', categoryId: 'meals', price: 55, prepMins: 5, stock: 20 }), 'NOT_APPROVED');
      step('Admin starts review and asks for a sanitary permit', () => { GB.api.appAction(liza, app.id, 'under_review'); GB.api.appAction(liza, app.id, 'request_info', 'Please upload your sanitary permit.'); });
      step('Vendor uploads the permit and resubmits', () => GB.api.updateApplication(lorie, { note: 'Uploaded the sanitary permit.', documents: ['Sanitary permit.pdf'] }));
      step('Admin approves', () => GB.api.appAction(liza, app.id, 'approve', 'All permits verified'));
      ok('Application and store are Approved', app.status === 'approved' && S().vendorProfiles.find((v) => v.id === a.vendorId).status === 'approved');
      const pid = step('Vendor publishes Arroz Caldo', () => GB.api.saveProduct(lorie, { name: 'Arroz Caldo', categoryId: 'meals', price: 55, prepMins: 5, stock: 20, artKind: 'soup', artHue: 45 }));
      const st = GB.q.vendorState(GB.q.vendor(a.vendorId));
      if (st.open) { const m = as('marco'); h.fresh(m); GB.api.cartAdd(m, pid, 1); const r = step('A customer orders from the new store', () => GB.api.placeOrder(m, { slotKey: h.slot(m).key, method: 'cash' })); ok('The new vendor receives the order', GB.q.ordersOfVendor(lorie).some((o) => o.id === r.orderId)); }
      else ok('Store is approved; it opens for orders during its hours', true, st.reason);
    } },
    { id: 9, title: 'Vendor suspension', who: 'Silog Station · Vendor management admin', run(h) {
      const { ok, step, blocked, as, ids, S } = h; const liza = as('liza'), ken = as('ken'), jun = as('silog'), V = ids().V.silog; const before = GB.q.ordersOfVendor(jun).length; const refunds = S().refundRequests.filter((r) => r.vendorId === V).map((r) => r.id + r.status).join();
      blocked('Customer support (wrong role) can’t suspend a vendor', () => GB.api.suspendVendor(ken, V, { reason: 'Test', orders: true, confirm: true }), 'PERM');
      blocked('Suspension needs a reason and confirmation', () => GB.api.suspendVendor(liza, V, { reason: '', orders: true }));
      step('Vendor management suspends Silog Station (new orders + payments)', () => GB.api.suspendVendor(liza, V, { reason: 'Failed sanitary re-inspection; fix within 3 days', orders: true, payments: true, confirm: true }));
      ok('Store shows as unavailable to customers', !GB.q.vendorState(GB.q.vendor(V)).open, GB.q.vendorState(GB.q.vendor(V)).reason);
      h.fresh(as('trisha')); blocked('A customer can’t order from it', () => GB.api.cartAdd(as('trisha'), ids().P.tapsilog, 1));
      ok('The vendor can still see every existing order', GB.q.ordersOfVendor(jun).length === before, before + ' orders still visible');
      ok('Pending refunds and financial records are preserved', S().refundRequests.filter((r) => r.vendorId === V).map((r) => r.id + r.status).join() === refunds);
      ok('The action is in the audit log', S().auditLogs.some((l) => l.entityId === V && l.action.startsWith('Suspended')));
      step('Admin restores the store after re-inspection', () => GB.api.restoreVendor(liza, V, 'Re-inspection passed'));
    } },
    { id: 10, title: 'Customer support conversation', who: 'Student · Customer support admin', run(h) {
      const { ok, step, blocked, as, notes, S } = h; const bianca = as('bianca'), ken = as('ken'); const n0 = notes('bianca').length;
      const t = step('Student submits a complaint', () => GB.api.createTicket(bianca, { category: 'vendor', description: 'The cashier at Stall 7 was rude when I asked about my order.' }));
      ok('A ticket is generated with status Submitted', S().supportTickets.find((x) => x.id === t.ticketId).status === 'submitted', t.ref);
      step('Admin replies', () => GB.api.postMessage(ken, t.ticketId, 'Sorry this happened. Which time and day was it, so we can speak with the vendor?'));
      ok('Student gets a notification', notes('bianca').slice(n0).some((n) => n.title.includes('Support replied')));
      step('Student responds', () => GB.api.postMessage(bianca, t.ticketId, 'Today around 9:30 AM.'));
      blocked('Another customer cannot open this ticket', () => GB.q.ticket(as('paolo'), t.ticketId), 'PERM');
      step('Admin resolves the ticket', () => GB.api.setTicketStatus(ken, t.ticketId, 'resolved', 'We spoke with the vendor’s staff.'));
      const msgs = S().supportMessages.filter((m) => m.ticketId === t.ticketId);
      ok('The whole conversation is kept on the ticket', msgs.length >= 4 && S().supportTickets.find((x) => x.id === t.ticketId).status === 'resolved', msgs.length + ' messages');
    } },
  ];
  GB.scenarios = list;

  GB.runScenario = (id, live) => {
    const sc = list.find((x) => x.id === id); const h = harness(); const t0 = Date.now();
    const go = () => {
      if (!live) GB.clock.setRaw(GB.defaultSimTime());
      else if (!GB.q.vendorState(GB.q.vendor(GB.store.S.meta.ids.V.nena)).open) GB.clock.set(GB.defaultSimTime());
      try { sc.run(h); return true; } catch (e) { if (!h.steps.length || h.steps[h.steps.length - 1].ok) h.steps.push({ ok: false, label: 'Stopped with an error', detail: e.message }); return false; }
    };
    const pass = live ? go() : GB.store.sandbox(go);
    return { id, title: sc.title, who: sc.who, pass: pass && h.steps.every((s) => s.ok), steps: h.steps, ms: Date.now() - t0, live: !!live };
  };
})(typeof window !== 'undefined' ? window : globalThis);
