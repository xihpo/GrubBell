/* GrubBell — sample data. Everything here is invented for the prototype (Sample University). */
(function (G) {
  const GB = G.GB; const U = GB.util;

  GB.defaultSimTime = () => {
    const d = new Date(); d.setHours(11, 20, 0, 0);
    if (d.getDay() === 0) d.setDate(d.getDate() + 1); // stores are closed on Sundays
    return d.getTime();
  };

  GB.seed = function () {
    const S = { meta: { schema: GB.SCHEMA, version: 1, seq: {}, rand: 20261209, clock: { mode: 'sim', offset: GB.defaultSimTime() - Date.now() }, seededAt: Date.now() } };
    GB.TABLES.forEach((t) => (S[t] = []));
    const I = GB._int; I.S = S;
    const now = GB.clock.now(); const today = U.startOfDay(now); const DAY = 86400000;
    const r = U.rng(4242);
    const pick = (a) => a[Math.floor(r() * a.length)];

    S.settings.push({ id: 'S1', platformFeePct: 5, serviceFee: 0, holdMinutes: 10, refundWindowDays: 3, currency: 'PHP' });
    GB.ROLES.forEach((x) => S.roles.push({ id: x.id, name: x.name, app: x.app, permissions: x.perms.join(', ') || '—' }));
    [['meals', 'Meals'], ['breakfast', 'Breakfast'], ['snacks', 'Snacks'], ['drinks', 'Drinks'], ['desserts', 'Desserts'], ['combos', 'Combos'], ['other', 'Other']].forEach(([id, name]) => S.productCategories.push({ id, name }));

    /* ---- users ---- */
    const mkUser = (name, email, role, extra = {}) => { const id = I.nid('U'), salt = U.code(r, 8); S.users.push(Object.assign({ id, name, email, role, pwHash: U.demoHash('demo1234', salt), salt, verified: true, status: 'active', createdAt: today - 60 * DAY }, extra)); return id; };
    const C = {};
    [['andrea', 'Andrea Santos', 'student', '2023-10452', '09171234501'], ['reyes', 'Prof. Miguel Reyes', 'faculty', 'FAC-0817', '09181234502'], ['joy', 'Joy Dela Cruz', 'staff', 'STF-0231', '09191234503'], ['paolo', 'Paolo Garcia', 'student', '2024-20118', '09201234504'],
      ['kyla', 'Kyla Ramos', 'student', '2022-08811', '09171230005'], ['marco', 'Marco Tan', 'student', '2024-21567', '09171230006'], ['bianca', 'Bianca Uy', 'student', '2023-11290', '09171230007'], ['jerome', 'Jerome Navarro', 'student', '2025-30044', '09171230008'],
      ['trisha', 'Trisha Lopez', 'student', '2023-10988', '09171230009'], ['nico', 'Nico Fernandez', 'student', '2022-07730', '09171230010'], ['elena', 'Dr. Elena Cruz', 'faculty', 'FAC-0452', '09171230011'], ['mark', 'Mark Bautista', 'staff', 'STF-0388', '09171230012']]
      .forEach(([k, name, type, idn, contact]) => { const email = (k === 'reyes' ? 'miguel.reyes' : k === 'elena' ? 'elena.cruz' : k + '.' + name.split(' ').pop().toLowerCase()) + '@sampleu.test'; C[k] = mkUser(name, email, 'customer'); S.customerProfiles.push({ userId: C[k], accountType: type, idNumber: idn, contact }); });
    const A = { carla: mkUser('Carla Mendoza', 'carla@grubbell.test', 'super_admin'), ken: mkUser('Ken Villanueva', 'ken@grubbell.test', 'support_admin'), liza: mkUser('Liza Ramos', 'liza@grubbell.test', 'vendor_admin') };

    /* ---- vendors ---- */
    const V = {}, VU = {};
    const mkVendor = (k, name, owner, email, desc, loc, cats, hue, artKind, hours, extraStaff) => {
      const vid = I.nid('V'); V[k] = vid;
      const uid = mkUser(owner, email, 'vendor_owner', { vendorId: vid }); VU[k] = uid; S.vendorStaff.push({ userId: uid, vendorId: vid, position: 'Owner' });
      if (extraStaff) { const sid = mkUser(extraStaff[0], extraStaff[1], 'vendor_staff', { vendorId: vid }); S.vendorStaff.push({ userId: sid, vendorId: vid, position: 'Counter staff' }); VU[k + '_staff'] = sid; }
      S.vendorProfiles.push({ id: vid, name, ownerUserId: uid, description: desc, location: loc, categories: cats, hue, artKind, status: 'approved', restrictions: { orders: false, payments: false }, accepting: true, loyalty: { enabled: true, everyN: 5, amount: 20 }, createdAt: today - 40 * DAY });
      S.pickupSchedules.push(Object.assign({ vendorId: vid, days: [1, 2, 3, 4, 5, 6], cutoffMins: 20, slotMins: 15, capacity: 8, leadMins: 15, tempClosed: false, closureNote: '', holidays: [], overrides: {} }, hours));
      const a = { id: I.nid('VA'), ref: 'VA-' + U.pad(I.nextSeq('appref'), 4), vendorId: vid, applicantUserId: uid, businessName: name, representative: owner, email, contact: '0917' + Math.floor(1000000 + r() * 8999999), description: desc, location: loc, categories: cats, hours: 'See store hours', documents: ['Mayor’s permit.pdf', 'Sanitary permit.pdf', 'Food handler certificates.pdf'], status: 'approved', infoRequest: '', history: [{ at: today - 40 * DAY, status: 'pending', by: uid, note: 'Application submitted' }, { at: today - 39 * DAY, status: 'under_review', by: A.liza, note: 'Under review' }, { at: today - 38 * DAY, status: 'approved', by: A.liza, note: 'Permits verified' }], submittedAt: today - 40 * DAY };
      S.vendorApplications.push(a);
      S.auditLogs.push({ id: I.nid('AL'), at: today - 38 * DAY + 10 * 3600000, actorId: A.liza, actorName: 'Liza Ramos', actorRole: 'vendor_admin', action: 'Vendor application → Approved', entity: 'vendorApplications', entityId: a.id, details: name + ': Permits verified' });
    };
    mkVendor('nena', 'Lola Nena’s Kitchen', 'Nena Bautista', 'nena@lolanena.test', 'Home-style Filipino rice meals cooked fresh every morning.', 'Main Canteen, Stall 3', ['meals', 'desserts', 'drinks'], 12, 'rice', { open: '07:00', close: '18:00' }, ['Rina Soriano', 'rina@lolanena.test']);
    mkVendor('silog', 'Silog Station', 'Jun Mercado', 'jun@silogstation.test', 'All-day silog plates with garlic rice and a sunny egg.', 'Main Canteen, Stall 7', ['breakfast', 'meals'], 32, 'silog', { open: '06:30', close: '15:00' });
    mkVendor('kape', 'Kape’t Tinapay', 'Carlo Lim', 'carlo@kapettinapay.test', 'Brewed coffee, pandesal and merienda between classes.', 'Library Annex Kiosk', ['drinks', 'snacks', 'breakfast'], 26, 'coffee', { open: '07:00', close: '19:00' });
    mkVendor('fresh', 'Fresh Bowl', 'Bea Tan', 'bea@freshbowl.test', 'Salads, shakes and cold desserts for warm afternoons.', 'Engineering Building Lobby', ['meals', 'drinks', 'desserts'], 120, 'salad', { open: '09:00', close: '17:00', days: [1, 2, 3, 4, 5] });

    /* ---- products ---- */
    const P = {};
    const mkP = (k, vk, name, cat, price, stock, kind, hue, prep, desc, ingr, allergens = [], tags = [], low = 5) => {
      const id = I.nid('PD'); P[k] = id;
      S.products.push({ id, vendorId: V[vk], name, categoryId: cat, price, description: desc, ingredients: ingr, allergens, tags, prepMins: prep, stock, lowStockAt: low, available: true, archived: false, isCombo: false, components: [], originalPrice: null, art: { kind, hue }, image: null, createdAt: today - 39 * DAY, updatedAt: today - 3 * DAY });
      S.inventoryAdjustments.push({ id: I.nid('IA'), productId: id, vendorId: V[vk], delta: stock, reason: 'Morning stock count', orderId: null, by: VU[vk], at: today + 6.5 * 3600000, after: stock });
    };
    mkP('adobo', 'nena', 'Chicken Adobo Rice Meal', 'meals', 85, 22, 'rice', 20, 8, 'Chicken braised in soy, vinegar and garlic, with steamed rice.', 'Chicken, soy sauce, cane vinegar, garlic, bay leaf, rice', ['soy'], ['bestseller']);
    mkP('sinigang', 'nena', 'Pork Sinigang Rice Meal', 'meals', 95, 13, 'soup', 18, 10, 'Sour tamarind soup with pork and vegetables, with rice.', 'Pork, tamarind, kangkong, radish, tomato, rice', [], []);
    mkP('kalabasa', 'nena', 'Ginataang Kalabasa Rice Meal', 'meals', 75, 9, 'soup', 38, 8, 'Squash and string beans in coconut milk, with rice.', 'Squash, string beans, coconut milk, onion, rice', [], ['vegetarian']);
    mkP('pancit', 'nena', 'Pancit Canton', 'meals', 65, 16, 'noodle', 30, 7, 'Stir-fried egg noodles with vegetables and a squeeze of calamansi.', 'Egg noodles, cabbage, carrot, soy sauce, calamansi', ['wheat', 'egg', 'soy'], []);
    mkP('icedtea', 'nena', 'House Iced Tea', 'drinks', 30, 40, 'drink', 35, 1, 'Sweet black tea over ice.', 'Black tea, sugar, ice', [], [], 8);
    mkP('flan', 'nena', 'Leche Flan', 'desserts', 40, 6, 'dessert', 40, 1, 'Silky caramel custard.', 'Egg yolk, condensed milk, sugar', ['egg', 'milk'], [], 5);
    mkP('tapsilog', 'silog', 'Tapsilog', 'breakfast', 95, 15, 'silog', 10, 9, 'Cured beef tapa, garlic rice and a fried egg.', 'Beef, garlic, rice, egg', ['egg'], ['bestseller']);
    mkP('longsilog', 'silog', 'Longsilog', 'breakfast', 85, 12, 'silog', 6, 9, 'Sweet pork longganisa, garlic rice and a fried egg.', 'Pork sausage, garlic, rice, egg', ['egg'], []);
    mkP('tocilog', 'silog', 'Tocilog', 'breakfast', 85, 10, 'silog', 350, 9, 'Sweet cured pork tocino, garlic rice and a fried egg.', 'Pork, sugar, garlic, rice, egg', ['egg'], []);
    mkP('bangsilog', 'silog', 'Bangsilog', 'breakfast', 99, 3, 'silog', 45, 10, 'Crispy marinated milkfish, garlic rice and a fried egg.', 'Milkfish, vinegar, garlic, rice, egg', ['fish', 'egg'], [], 4);
    mkP('choco', 'silog', 'Hot Tsokolate', 'drinks', 35, 25, 'coffee', 15, 2, 'Thick native chocolate drink.', 'Tablea cacao, milk, sugar', ['milk'], []);
    mkP('chili', 'silog', 'Spicy Garlic Rice Add-on', 'other', 25, 30, 'rice', 5, 3, 'Extra cup of garlic rice with chili flakes.', 'Rice, garlic, chili', [], ['spicy']);
    mkP('brew', 'kape', 'Brewed Barako Coffee', 'drinks', 45, 50, 'coffee', 25, 2, 'Strong local barako coffee, hot.', 'Barako coffee', [], ['bestseller'], 10);
    mkP('latte', 'kape', 'Iced Spanish Latte', 'drinks', 85, 20, 'drink', 28, 4, 'Espresso with sweetened milk over ice.', 'Espresso, milk, condensed milk, ice', ['milk'], []);
    mkP('pandesal', 'kape', 'Pandesal (4 pcs)', 'breakfast', 25, 30, 'bread', 32, 1, 'Soft, warm breakfast rolls.', 'Flour, yeast, sugar, breadcrumbs', ['wheat'], [], 8);
    mkP('ensaymada', 'kape', 'Ensaymada', 'snacks', 35, 8, 'bread', 42, 1, 'Buttery brioche topped with sugar and cheese.', 'Flour, butter, egg, sugar, cheese', ['wheat', 'egg', 'milk'], []);
    mkP('hamcheese', 'kape', 'Ham & Cheese Pandesal', 'snacks', 55, 10, 'sandwich', 30, 3, 'Toasted pandesal with ham and melted cheese.', 'Pandesal, ham, cheese', ['wheat', 'milk'], []);
    mkP('turon', 'kape', 'Turon', 'snacks', 25, 0, 'snack', 34, 2, 'Crispy banana and jackfruit spring roll with caramel.', 'Saba banana, jackfruit, wrapper, brown sugar', ['wheat'], ['vegetarian']);
    mkP('salad', 'fresh', 'Garden Salad Bowl', 'meals', 90, 10, 'salad', 110, 5, 'Greens, cucumber, tomato and egg with calamansi dressing.', 'Lettuce, cucumber, tomato, egg, calamansi', ['egg'], ['vegetarian']);
    mkP('caesar', 'fresh', 'Chicken Caesar Bowl', 'meals', 120, 7, 'salad', 90, 6, 'Grilled chicken, romaine and parmesan.', 'Chicken, romaine, parmesan, croutons, dressing', ['milk', 'wheat', 'egg'], []);
    mkP('mango', 'fresh', 'Mango Shake', 'drinks', 65, 15, 'drink', 45, 3, 'Ripe Guimaras-style mango blended with ice.', 'Mango, milk, sugar, ice', ['milk'], ['vegetarian']);
    mkP('buko', 'fresh', 'Buko Pandan Cup', 'desserts', 45, 12, 'dessert', 140, 1, 'Young coconut and pandan jelly in cream.', 'Young coconut, pandan jelly, cream', ['milk'], ['vegetarian']);
    mkP('halo', 'fresh', 'Halo-halo', 'desserts', 75, 9, 'dessert', 300, 4, 'Shaved ice, sweet beans, leche flan and ube.', 'Ice, milk, beans, nata, ube, flan', ['milk', 'egg'], []);
    const combo = (k, vk, name, price, comps, desc) => { const id = I.nid('PD'); P[k] = id; const orig = U.sum(comps, ([pk, q]) => S.products.find((p) => p.id === P[pk]).price * q); S.products.push({ id, vendorId: V[vk], name, categoryId: 'combos', price, originalPrice: orig, description: desc, ingredients: '', allergens: [...new Set(comps.flatMap(([pk]) => S.products.find((p) => p.id === P[pk]).allergens))], tags: [], prepMins: Math.max(...comps.map(([pk]) => S.products.find((p) => p.id === P[pk]).prepMins)), stock: 0, lowStockAt: 0, available: true, archived: false, isCombo: true, components: comps.map(([pk, q]) => ({ productId: P[pk], qty: q })), art: { kind: 'combo', hue: S.products.find((p) => p.id === P[comps[0][0]]).art.hue }, image: null, createdAt: today - 20 * DAY, updatedAt: today - 20 * DAY }); S.promotions.push({ id: I.nid('PM'), vendorId: V[vk], kind: 'combo', productId: id, pct: 0, title: name + ' — save ' + U.money0(orig - price), active: true, startsAt: today - 20 * DAY, endsAt: today + 10 * DAY }); };
    combo('adoboCombo', 'nena', 'Adobo + Iced Tea Combo', 99, [['adobo', 1], ['icedtea', 1]], 'Our best-selling adobo meal with house iced tea.');
    combo('tapaCombo', 'silog', 'Tapsilog + Tsokolate Combo', 115, [['tapsilog', 1], ['choco', 1]], 'Tapsilog with a mug of hot tsokolate.');
    S.promotions.push({ id: I.nid('PM'), vendorId: V.silog, kind: 'discount', productId: P.longsilog, pct: 15, title: 'Longsilog Week: 15% off', active: true, startsAt: today - 2 * DAY, endsAt: today + 5 * DAY - 1 });
    S.promotions.push({ id: I.nid('PM'), vendorId: V.kape, kind: 'discount', productId: P.ensaymada, pct: 20, title: 'Merienda deal: 20% off Ensaymada', active: true, startsAt: today - 1 * DAY, endsAt: today + 3 * DAY - 1 });

    /* ---- pending application (for the approval demo) ---- */
    (() => {
      const vid = I.nid('V'); V.ben = vid; const uid = mkUser('Ben Aquino', 'ben@mangben.test', 'vendor_owner', { vendorId: vid, createdAt: today - DAY }); VU.ben = uid;
      S.vendorStaff.push({ userId: uid, vendorId: vid, position: 'Owner' });
      S.vendorProfiles.push({ id: vid, name: 'Mang Ben’s Merienda', ownerUserId: uid, description: 'Turon, banana cue, maruya and palamig for the afternoon slump.', location: 'Gym Food Court, Stall 2', categories: ['snacks', 'drinks'], hue: 28, artKind: 'snack', status: 'pending', restrictions: { orders: false, payments: false }, accepting: true, loyalty: { enabled: false, everyN: 5, amount: 20 }, createdAt: today - DAY });
      S.pickupSchedules.push({ vendorId: vid, days: [1, 2, 3, 4, 5, 6], open: '12:00', close: '18:00', cutoffMins: 20, slotMins: 15, capacity: 6, leadMins: 15, tempClosed: false, closureNote: '', holidays: [], overrides: {} });
      const a = { id: I.nid('VA'), ref: 'VA-' + U.pad(I.nextSeq('appref'), 4), vendorId: vid, applicantUserId: uid, businessName: 'Mang Ben’s Merienda', representative: 'Ben Aquino', email: 'ben@mangben.test', contact: '09175550142', description: 'Turon, banana cue, maruya and palamig for the afternoon slump.', location: 'Gym Food Court, Stall 2', categories: ['snacks', 'drinks'], hours: 'Mon–Sat, 12:00 PM–6:00 PM', documents: ['Mayor’s permit.pdf', 'Sanitary permit.pdf'], status: 'pending', infoRequest: '', history: [{ at: today - DAY + 15 * 3600000, status: 'pending', by: uid, note: 'Application submitted' }], submittedAt: today - DAY + 15 * 3600000 };
      S.vendorApplications.push(a); V.benApp = a.id;
    })();

    /* ---- orders: history and today ---- */
    const prod = (id) => S.products.find((p) => p.id === id);
    const custList = Object.values(C);
    function rawOrder({ cust, vk, lines, at, method, final, bank, reason, readyAfter, noPay }) {
      const v = V[vk], items = lines.map(([pk, q]) => ({ p: prod(P[pk]), q })); const sub = U.round2(U.sum(items, (x) => x.p.price * x.q));
      const slotStart = Math.ceil((at + 20 * 60000) / (15 * 60000)) * 15 * 60000; const d = new Date(at);
      const o = { id: I.nid('O'), ref: 'GB-' + String(d.getFullYear()).slice(2) + U.pad(d.getMonth() + 1) + U.pad(d.getDate()) + '-' + U.pad(I.nextSeq('orderref'), 4), customerId: cust, vendorId: v, status: final, prevStatus: null, placedAt: at, updatedAt: at, slotKey: I.slotKeyOf(slotStart), slotStart, eta: slotStart, delayed: false, delayReason: '', notes: '', subtotal: sub, discount: 0, voucherId: null, serviceFee: 0, total: sub, paymentMethod: method, paymentId: null, pickupCode: U.code(r, 4), rejectReason: final === 'rejected' ? reason : '', cancelReason: final === 'cancelled' ? reason : '', completedAt: null };
      S.orders.push(o);
      items.forEach((x) => S.orderItems.push({ id: I.nid('OI'), orderId: o.id, productId: x.p.id, name: x.p.name, qty: x.q, unitPrice: x.p.price, originalUnitPrice: x.p.isCombo ? x.p.originalPrice : null, lineTotal: U.round2(x.p.price * x.q) }));
      const pay = { id: I.nid('P'), txnRef: 'SIM-PAY-' + U.pad(I.nextSeq('payref'), 6), orderId: o.id, customerId: cust, vendorId: v, amount: sub, method, bank: method === 'bank' ? bank || GB.BANKS[0] : null, status: method === 'cash' ? 'unpaid' : 'pending', createdAt: at, paidAt: null, confirmedBy: null, holdUntil: null, settled: false, refunded: 0, simulated: true };
      S.payments.push(pay); o.paymentId = pay.id;
      const H = (st, t, by, note) => S.orderStatusHistory.push({ id: I.nid('H'), orderId: o.id, status: st, at: t, by: by || 'system', note: note || '' });
      const T = (type, amt, st, t, note) => S.transactions.push({ id: I.nid('TX'), ref: 'SIM-TXN-' + U.pad(I.nextSeq('txnref'), 6), paymentId: pay.id, orderId: o.id, vendorId: v, type, method, amount: U.round2(amt), status: st, at: t, note: note || '' });
      H('placed', at, cust);
      if (final === 'payment_failed') { pay.status = 'failed'; T('payment', sub, 'failed', at + 40000, 'Declined by provider (simulated)'); H('payment_failed', at + 40000, 'system', 'Simulated payment failed'); return o; }
      if (method !== 'cash' && !noPay) { pay.status = 'paid'; pay.paidAt = at + 45000; T('payment', sub, 'success', pay.paidAt, GB.PAY_METHOD[method] + ' approved (simulated)'); }
      H('awaiting_acceptance', at + 50000);
      const stockStatus = final === 'awaiting_acceptance' ? 'held' : 'committed';
      if (final !== 'cancelled' && final !== 'rejected') items.forEach((x) => (x.p.isCombo ? x.p.components.map((c) => ({ pid: c.productId, q: c.qty * x.q })) : [{ pid: x.p.id, q: x.q }]).forEach((y) => S.stockReservations.push({ id: I.nid('SR'), orderId: o.id, productId: y.pid, qty: y.q, status: stockStatus, at })));
      S.pickupReservations.push({ id: I.nid('PR'), orderId: o.id, vendorId: v, slotKey: o.slotKey, status: final === 'awaiting_acceptance' ? 'held' : ['cancelled', 'rejected'].includes(final) ? 'released' : 'confirmed', at });
      const staff = VU[vk];
      if (final === 'rejected') { H('rejected', at + 3 * 60000, staff, reason); if (pay.status === 'paid') pay.status = 'refund_pending'; else pay.status = 'void'; return o; }
      if (final === 'cancelled') { H('cancelled', at + 2 * 60000, cust, reason); pay.status = pay.status === 'paid' ? 'refund_pending' : 'void'; return o; }
      if (final === 'awaiting_acceptance') return o;
      const tRec = at + (2 + Math.floor(r() * 3)) * 60000; H('received', tRec, staff); if (final === 'received') return o;
      const tPrep = tRec + 60000 + Math.floor(r() * 3) * 60000; H('preparing', tPrep, staff); if (final === 'preparing') return o;
      const tReady = tPrep + (readyAfter || (5 + Math.floor(r() * 8))) * 60000; H('ready', tReady, staff); if (final === 'ready') return o;
      const tDone = Math.max(tReady + 2 * 60000, slotStart - 3 * 60000 + Math.floor(r() * 9) * 60000);
      if (method === 'cash') { pay.status = 'paid'; pay.paidAt = tDone; pay.confirmedBy = staff; T('cash_collection', sub, 'success', tDone, 'Cash received at pickup'); }
      H('completed', tDone, staff, 'Released to customer'); o.completedAt = tDone; o.releasedBy = staff; o.updatedAt = tDone; return o;
    }
    const menus = { nena: ['adobo', 'adobo', 'sinigang', 'kalabasa', 'pancit', 'adoboCombo', 'flan', 'icedtea'], silog: ['tapsilog', 'tapsilog', 'longsilog', 'tocilog', 'bangsilog', 'tapaCombo', 'choco'], kape: ['brew', 'brew', 'latte', 'pandesal', 'ensaymada', 'hamcheese', 'turon'], fresh: ['salad', 'caesar', 'mango', 'mango', 'buko', 'halo'] };
    const windows = { nena: [[10.6, 13.4], [16.5, 17.3]], silog: [[6.7, 9.6], [11, 13]], kape: [[7.1, 9], [14.5, 17.5]], fresh: [[11, 13.5], [14, 16]] };
    const methods = () => { const x = r(); return x < 0.45 ? 'cash' : x < 0.75 ? 'gcash' : x < 0.9 ? 'maya' : 'bank'; };
    const completedHist = [];
    for (let back = 13; back >= 1; back--) {
      const day = today - back * DAY; const wd = new Date(day).getDay();
      Object.keys(menus).forEach((vk) => {
        const sc = S.pickupSchedules.find((s) => s.vendorId === V[vk]); if (!sc.days.includes(wd)) return;
        const n = 4 + Math.floor(r() * 5);
        for (let i = 0; i < n; i++) {
          const w = pick(windows[vk]); const at = day + (w[0] + r() * (w[1] - w[0])) * 3600000;
          const lines = [[pick(menus[vk]), 1]]; if (r() < 0.35) lines.push([pick(menus[vk].filter((k) => k !== lines[0][0])), 1]);
          const x = r(); const final = x < 0.86 ? 'completed' : x < 0.92 ? 'cancelled' : x < 0.96 ? 'rejected' : 'payment_failed';
          let method = methods(); if (final === 'payment_failed' && method === 'cash') method = 'gcash';
          const o = rawOrder({ cust: pick(custList), vk, lines, at, method, final, reason: final === 'rejected' ? pick(['Ran out of rice for this batch', 'Stove problem — sorry!', 'Item sold out before your order']) : 'Changed my mind' });
          if (final === 'completed') completedHist.push(o);
        }
      });
    }
    // refunds for paid orders that were rejected/cancelled in the history: processed by Ken
    S.orders.filter((o) => ['rejected', 'cancelled'].includes(o.status)).forEach((o) => {
      const p = S.payments.find((x) => x.id === o.paymentId); if (p.status !== 'refund_pending') return;
      const ref = 'RF-' + U.pad(I.nextSeq('refref'), 4), t0 = o.placedAt + 5 * 60000;
      const rf = { id: I.nid('RF'), ref, orderId: o.id, paymentId: p.id, ticketId: null, customerId: o.customerId, vendorId: o.vendorId, amount: p.amount, reason: o.status === 'rejected' ? 'Vendor rejected: ' + o.rejectReason : 'Cancelled before acceptance', method: p.method, status: 'refunded', origin: o.status === 'rejected' ? 'vendor_rejection' : 'cancellation', createdAt: t0, updatedAt: t0 + 3 * 3600000 };
      S.refundRequests.push(rf); p.status = 'refunded'; p.refunded = p.amount;
      const tr = { id: I.nid('TX'), ref: 'SIM-TXN-' + U.pad(I.nextSeq('txnref'), 6), paymentId: p.id, orderId: o.id, vendorId: o.vendorId, type: 'refund', method: p.method, amount: -p.amount, status: 'success', at: t0 + 3 * 3600000, note: 'Refund credited (simulated) · ' + ref }; S.transactions.push(tr); rf.refundTxnRef = tr.ref;
      [['Opened automatically', 'approved', 'system', t0], ['Sent to ' + GB.PAY_METHOD[p.method] + ' (simulated)', 'processing', A.ken, t0 + 2 * 3600000], ['Refund completed (simulated)', 'refunded', A.ken, t0 + 3 * 3600000]].forEach(([action, st, by, at]) => S.refundRecords.push({ id: I.nid('RR'), refundId: rf.id, action, status: st, by, at, note: rf.reason }));
    });
    // older online payments were paid out to vendors two days ago
    const stlAt = today - 2 * DAY + 18 * 3600000;
    Object.values(V).forEach((vid) => {
      const ps = S.payments.filter((p) => p.vendorId === vid && p.method !== 'cash' && ['paid', 'refunded'].includes(p.status) && p.paidAt && p.paidAt < today - 2 * DAY);
      if (!ps.length) return; ps.forEach((p) => { p.settled = true; p.settledAt = stlAt; });
      const net = U.round2(U.sum(ps, (p) => p.amount - (p.refunded || 0)) * 0.95);
      S.transactions.push({ id: I.nid('TX'), ref: 'SIM-STL-' + U.pad(I.nextSeq('stlref'), 5), paymentId: null, orderId: null, vendorId: vid, type: 'settlement', method: 'bank', amount: net, status: 'success', at: stlAt, note: `Settled ${ps.length} e-payments after 5% platform fee (simulated)` });
    });
    S.auditLogs.push({ id: I.nid('AL'), at: stlAt, actorId: A.carla, actorName: 'Carla Mendoza', actorRole: 'super_admin', action: 'Ran settlement (simulated)', entity: 'transactions', entityId: '-', details: 'Weekly payout of online payments' });

    // ratings
    const comments = { 5: ['Sarap! Fast pickup too.', 'Ready exactly on time, no line.', 'Perfect between classes.', ''], 4: ['Good, a bit salty today.', 'Nice! Wish the serving was bigger.', ''], 3: ['Okay lang. Waited 10 minutes past the slot.', 'Food fine, packaging leaked a little.'], 2: ['Part of my order was missing.'] };
    const vComments = { [V.nena]: { 5: ['Best adobo on campus.', 'Sinigang tastes like home.'], 4: ['Tasty, rice was slightly cold.'] }, [V.silog]: { 5: ['Tapa was tender, garlic rice on point.'], 4: ['Egg was overcooked but still good.'] }, [V.kape]: { 5: ['Barako is strong, just how I like it.'], 4: ['Pandesal was warm, coffee a bit bitter.'] }, [V.fresh]: { 5: ['Mango shake hits the spot.'], 4: ['Fresh salad, dressing could be lighter.'] } };
    completedHist.forEach((o) => { if (r() > 0.45) return; const ov = r() < 0.55 ? 5 : r() < 0.75 ? 4 : r() < 0.9 ? 3 : 2; const cm = pick(comments[ov].concat((vComments[o.vendorId] || {})[ov] || [])); S.customerRatings.push({ id: I.nid('R'), orderId: o.id, customerId: o.customerId, vendorId: o.vendorId, food: Math.min(5, ov + (r() < 0.3 ? 1 : 0)), accuracy: ov, pickup: Math.max(1, ov - (r() < 0.25 ? 1 : 0)), overall: ov, comment: cm, hidden: false, hiddenReason: '', flagged: false, at: o.completedAt + 20 * 60000 }); });
    const flagO = completedHist.find((o) => o.vendorId === V.silog && !S.customerRatings.some((x) => x.orderId === o.id));
    if (flagO) S.customerRatings.push({ id: I.nid('R'), orderId: flagO.id, customerId: flagO.customerId, vendorId: flagO.vendorId, food: 2, accuracy: 3, pickup: 2, overall: 2, comment: 'Parang scam yung serving, ang liit! Stupid wait.', hidden: false, hiddenReason: '', flagged: true, at: flagO.completedAt + 30 * 60000 });

    // today, before 11:20 — completed morning orders
    const T0 = today; const at = (h, m) => T0 + (h * 60 + m) * 60000;
    const openDayBack = (n, days) => { let d = today - n * DAY; while (!days.includes(new Date(d).getDay())) d -= DAY; return d; }; // most recent day the store was open
    [['silog', 'kyla', [['tapsilog', 1]], 7, 5, 'cash'], ['silog', 'nico', [['longsilog', 1], ['choco', 1]], 7, 42, 'gcash'], ['kape', 'elena', [['brew', 1], ['pandesal', 1]], 7, 50, 'cash'], ['kape', 'mark', [['latte', 1]], 8, 15, 'maya'], ['silog', 'jerome', [['tocilog', 1]], 8, 31, 'cash'],
      ['kape', 'trisha', [['hamcheese', 1], ['brew', 1]], 9, 2, 'gcash'], ['nena', 'bianca', [['adobo', 1]], 9, 40, 'cash'], ['nena', 'marco', [['pancit', 2]], 10, 5, 'gcash'], ['fresh', 'elena', [['salad', 1], ['mango', 1]], 10, 12, 'bank'], ['nena', 'reyes', [['kalabasa', 1]], 10, 28, 'cash'], ['kape', 'andrea', [['latte', 1]], 9, 55, 'gcash']]
      .forEach(([vk, ck, lines, h, m, method]) => rawOrder({ cust: C[ck], vk, lines, at: at(h, m), method, final: 'completed', readyAfter: 6 }));
    // today, active
    const oReady = rawOrder({ cust: C.reyes, vk: 'nena', lines: [['sinigang', 1], ['icedtea', 1]], at: at(10, 58), method: 'maya', final: 'ready', readyAfter: 9 });
    const oAndrea = rawOrder({ cust: C.andrea, vk: 'nena', lines: [['adobo', 1], ['flan', 1]], at: at(11, 2), method: 'cash', final: 'preparing' });
    oAndrea.notes = 'Extra sauce please'; oAndrea.slotStart = at(11, 30); oAndrea.slotKey = I.slotKeyOf(oAndrea.slotStart); oAndrea.eta = oAndrea.slotStart; S.pickupReservations.find((x) => x.orderId === oAndrea.id).slotKey = oAndrea.slotKey;
    const oJoy = rawOrder({ cust: C.joy, vk: 'nena', lines: [['pancit', 2]], at: at(11, 14), method: 'cash', final: 'awaiting_acceptance' });
    const oPaolo = rawOrder({ cust: C.paolo, vk: 'nena', lines: [['adoboCombo', 1]], at: at(11, 17), method: 'gcash', final: 'awaiting_acceptance' });
    const oKyla = rawOrder({ cust: C.kyla, vk: 'silog', lines: [['tapsilog', 1], ['chili', 1]], at: at(11, 9), method: 'gcash', final: 'received' });
    void oKyla;

    // ---- support tickets ----
    const msg = (t, sender, role, body, at, readC = true, readA = true) => S.supportMessages.push({ id: I.nid('M'), ticketId: t.id, senderId: sender, senderRole: role, body, at, readByCustomer: readC, readByAdmin: readA });
    const mkT = (cust, o, cat, desc, status, at, assigned) => { const t = { id: I.nid('T'), ref: 'TKT-' + U.pad(I.nextSeq('tktref'), 4), customerId: cust, orderId: o ? o.id : null, vendorId: o ? o.vendorId : null, category: cat, description: desc, attachments: [], status, createdAt: at, updatedAt: at, assignedTo: assigned || null }; S.supportTickets.push(t); msg(t, cust, 'customer', desc, at); return t; };
    const andreaPast = rawOrder({ cust: C.andrea, vk: 'nena', lines: [['adobo', 1], ['flan', 1]], at: openDayBack(3, [1, 2, 3, 4, 5, 6]) + 12 * 3600000 + 10 * 60000, method: 'cash', final: 'completed', readyAfter: 8 });
    const t1 = mkT(C.andrea, andreaPast, 'missing', 'My order was missing the leche flan. I only noticed when I got back to class.', 'resolved', andreaPast.completedAt + 40 * 60000, A.ken);
    msg(t1, A.ken, 'admin', 'Sorry about that, Andrea! I checked with Lola Nena’s Kitchen and they confirmed the flan was left on the counter. They’ve set one aside for you — just show this ticket number at Stall 3.', t1.createdAt + 50 * 60000);
    msg(t1, C.andrea, 'customer', 'Got it, thank you po!', t1.createdAt + 90 * 60000);
    msg(t1, A.ken, 'system', 'Status: Under Review → Resolved · Vendor replaced the missing item', t1.createdAt + 95 * 60000);
    t1.updatedAt = t1.createdAt + 95 * 60000;
    const reyesO = rawOrder({ cust: C.reyes, vk: 'fresh', lines: [['caesar', 1], ['mango', 1]], at: openDayBack(1, [1, 2, 3, 4, 5]) + 12 * 3600000 + 5 * 60000, method: 'gcash', final: 'completed', readyAfter: 7 });
    const t2 = mkT(C.reyes, reyesO, 'refund', 'The chicken in my Caesar bowl was undercooked in the middle. I couldn’t eat it. Requesting a refund for the bowl.', 'under_review', reyesO.completedAt + 40 * 60000, A.ken);
    msg(t2, A.ken, 'system', 'Status: Submitted → Under Review', t2.createdAt + 20 * 60000);
    const rp = S.payments.find((p) => p.id === reyesO.paymentId);
    const rf2 = { id: I.nid('RF'), ref: 'RF-' + U.pad(I.nextSeq('refref'), 4), orderId: reyesO.id, paymentId: rp.id, ticketId: t2.id, customerId: C.reyes, vendorId: V.fresh, amount: 120, reason: t2.description, method: 'gcash', status: 'under_review', origin: 'customer', createdAt: t2.createdAt, updatedAt: t2.createdAt + 20 * 60000 };
    S.refundRequests.push(rf2); t2.refundId = rf2.id;
    S.refundRecords.push({ id: I.nid('RR'), refundId: rf2.id, action: 'Requested by customer', status: 'requested', by: C.reyes, at: t2.createdAt, note: t2.description }, { id: I.nid('RR'), refundId: rf2.id, action: 'Started review', status: 'under_review', by: A.ken, at: t2.createdAt + 20 * 60000, note: '' });
    const joyPast = rawOrder({ cust: C.joy, vk: 'silog', lines: [['tocilog', 1]], at: openDayBack(1, [1, 2, 3, 4, 5, 6]) + 12 * 3600000 + 20 * 60000, method: 'cash', final: 'completed', readyAfter: 25 });
    const t3 = mkT(C.joy, joyPast, 'delayed', 'My last pickup was 15 minutes late and I nearly missed my 1 PM class. Please remind vendors to update the time.', 'submitted', now - 35 * 60000);
    S.supportMessages.find((m) => m.ticketId === t3.id).readByAdmin = false;

    // ---- favorites, vouchers, notifications ----
    S.favorites.push({ id: I.nid('F'), userId: C.andrea, kind: 'vendor', refId: V.nena, at: today - 10 * DAY }, { id: I.nid('F'), userId: C.andrea, kind: 'product', refId: P.latte, at: today - 6 * DAY }, { id: I.nid('F'), userId: C.andrea, kind: 'product', refId: P.adobo, at: today - 9 * DAY });
    S.loyaltyRewards.push({ id: I.nid('LR'), vendorId: V.silog, customerId: C.andrea, amount: 20, status: 'available', issuedAt: today - 3 * DAY, usedOrderId: null, note: 'Reward for 5 completed orders' });
    const N = (uid, title, body, kind, link, atT, read) => S.notifications.push({ id: I.nid('N'), userId: uid, title, body, kind, link, read: !!read, at: atT });
    N(C.andrea, 'Order received', `Lola Nena’s Kitchen accepted ${oAndrea.ref}. Estimated ready by ${U.time(oAndrea.eta)}.`, 'info', { app: 'customer', route: 'order', id: oAndrea.id }, at(11, 5), true);
    N(C.andrea, 'Preparing your order', `Lola Nena’s Kitchen is cooking ${oAndrea.ref}.`, 'info', { app: 'customer', route: 'order', id: oAndrea.id }, at(11, 10));
    N(C.andrea, 'Longsilog Week: 15% off', 'Silog Station’s Longsilog is 15% off until the weekend.', 'promo', { app: 'customer', route: 'store', id: V.silog }, today - 2 * DAY + 8 * 3600000, true);
    N(C.reyes, 'Ding! Your order is ready', `Pick up ${oReady.ref} at Lola Nena’s Kitchen. Pickup code ${oReady.pickupCode}.`, 'ready', { app: 'customer', route: 'order', id: oReady.id }, at(11, 16));
    [VU.nena, VU.nena_staff].forEach((uid) => { N(uid, 'New order ' + oJoy.ref, `Joy Dela Cruz · ${U.money(oJoy.total)} · cash on pickup`, 'new', { app: 'vendor', route: 'queue', id: oJoy.id }, at(11, 14)); N(uid, 'New order ' + oPaolo.ref, `Paolo Garcia · ${U.money(oPaolo.total)} · paid via GCash (simulated)`, 'new', { app: 'vendor', route: 'queue', id: oPaolo.id }, at(11, 17)); N(uid, 'Low stock: Leche Flan', 'Only 6 left in stock. Restock soon.', 'warn', { app: 'vendor', route: 'inventory' }, at(9, 45), true); });
    N(VU.kape, 'Sold out: Turon', 'This item is now sold out. Restock it to keep selling.', 'warn', { app: 'vendor', route: 'inventory' }, at(10, 40));
    [A.carla, A.liza].forEach((uid) => N(uid, 'New vendor application VA-0005', 'Mang Ben’s Merienda · Gym Food Court, Stall 2', 'new', { app: 'admin', route: 'vendors', id: V.benApp }, today - DAY + 15 * 3600000));
    [A.carla, A.ken].forEach((uid) => N(uid, `New ticket ${t3.ref} · Delayed order`, 'Joy Dela Cruz: My last pickup was 15 minutes late…', 'new', { app: 'admin', route: 'support', id: t3.id }, now - 35 * 60000));
    S.auditLogs.push({ id: I.nid('AL'), at: t1.updatedAt, actorId: A.ken, actorName: 'Ken Villanueva', actorRole: 'support_admin', action: 'Ticket Under Review → Resolved', entity: 'supportTickets', entityId: t1.id, details: 'Vendor replaced the missing item' });
    S.auditLogs.sort(U.by('at'));
    S.meta.ids = { C, A, V, VU, P, orders: { andrea: oAndrea.id, ready: oReady.id, joy: oJoy.id, paolo: oPaolo.id }, tickets: { t1: t1.id, t2: t2.id, t3: t3.id }, refund2: rf2.id };
    return S;
  };
})(typeof window !== 'undefined' ? window : globalThis);
