/* GrubBell — Customer app (students, faculty, staff) */
(function (G) {
  const GB = G.GB, U = GB.util, UI = GB.ui, q = GB.q, api = GB.api;
  const ic = U.icon, esc = U.esc;
  const ACTIVE = ['pending_payment', 'awaiting_acceptance', 'received', 'preparing', 'ready', 'cancel_requested'];
  const TYPE = { student: 'Student', faculty: 'Faculty', staff: 'School staff' };
  const S = () => GB.store.S;
  const now = () => GB.clock.now();

  function header(app, me, title, opts = {}) {
    const cart = q.cart(me.id); const unread = q.unread(me.id);
    const left = opts.top ? `<span class="c-brand">${U.logo(28)}<b>GrubBell</b></span>` : `<button class="iconbtn" data-a="back" aria-label="Back">${ic('back', 20)}</button><h2>${esc(title)}</h2>`;
    return `<header class="c-head">${left}<span class="sp"></span>
      <button class="iconbtn badge-host" data-a="go" data-r="notifs" aria-label="Notifications">${ic('bell', 20)}${unread ? `<i class="badge">${unread}</i>` : ''}</button>
      <button class="iconbtn badge-host" data-a="go" data-r="cart" aria-label="Cart">${ic('bag', 20)}${cart.count ? `<i class="badge">${cart.count}</i>` : ''}</button></header>`;
  }
  function tabbar(app, me) {
    const t = [['home', 'home', 'Home'], ['browse', 'search', 'Browse'], ['orders', 'receipt', 'Orders'], ['help', 'chat', 'Help'], ['profile', 'user', 'Profile']];
    const act = q.ordersOfCustomer(me).filter((o) => ACTIVE.includes(o.status)).length; const tk = q.ticketsOfCustomer(me).filter((x) => q.unreadTicket(x, 'customer')).length;
    const cur = { store: 'home', product: 'home', cart: 'home', checkout: 'home', order: 'orders', ticket: 'help', newticket: 'help', notifs: 'home' }[app.route] || app.route;
    return `<nav class="c-tabs">${t.map(([r, i, l]) => `<button data-a="go" data-r="${r}" class="${cur === r ? 'on' : ''}" ${cur === r ? 'aria-current="page"' : ''}>${ic(i, 21)}<span>${l}</span>${r === 'orders' && act ? `<i class="dot"></i>` : ''}${r === 'help' && tk ? `<i class="dot"></i>` : ''}</button>`).join('')}</nav>`;
  }
  const phone = (app, inner) => `<div class="phone"><div class="phone-in"><div class="statusbar"><b>${U.time(now()).replace(/\s?[AP]M/, '')}</b><span class="notch"></span><span class="sb-ic">${ic('sliders', 13)}<i class="batt"></i></span></div>${inner}${UI.modalHtml(app)}${UI.toastHtml(app)}</div></div>`;

  const stageMini = (o) => { const st = GB.stageOf(o); return `<div class="mini-stages">${GB.STAGES.map((s, i) => `<i class="${i < st ? 'done' : i === st ? 'cur' : ''}"></i>`).join('')}</div>`; };
  function orderCard(o) {
    const v = q.vendor(o.vendorId); const items = q.items(o.id);
    return `<button class="o-card" data-a="go" data-r="order" data-id="${o.id}"><span class="o-top"><b>${esc(v.name)}</b>${UI.ostatus(o)}</span><span class="o-items">${esc(items.map((i) => i.qty + '× ' + i.name).join(', '))}</span>${ACTIVE.includes(o.status) ? stageMini(o) : ''}<span class="o-meta"><span>${o.ref}</span><span>${ACTIVE.includes(o.status) ? 'Pickup ~' + U.time(o.eta) : U.dt(o.placedAt)}</span><b>${U.money(o.total)}</b></span></button>`;
  }
  function foodCard(p, me) {
    const v = q.vendor(p.vendorId), a = q.avail(p), inCart = (q.cart(me.id).items.find((i) => i.productId === p.id) || {}).qty;
    return `<div class="f-card"><button class="f-open" data-a="product" data-id="${p.id}">${UI.foodPic(p)}<b>${esc(p.name)}</b><small>${esc(v.name)}</small>${UI.price(p)}</button>${a ? `<button class="addbtn" data-a="add" data-id="${p.id}" aria-label="Add ${esc(p.name)}">${inCart ? `<i>${inCart}</i>` : ic('plus', 18)}</button>` : '<span class="soldout">Sold out</span>'}</div>`;
  }
  function foodRow(p, me, showStore) {
    const v = q.vendor(p.vendorId), a = q.avail(p); const line = q.cart(me.id).items.find((i) => i.productId === p.id);
    const tags = [p.tags.includes('vegetarian') && UI.chip('Veg', 'good', 'leaf'), p.tags.includes('spicy') && UI.chip('Spicy', 'bad', 'flame'), p.tags.includes('bestseller') && UI.chip('Bestseller', 'warm', 'star'), p.isCombo && UI.chip('Combo', 'warm')].filter(Boolean).join('');
    return `<div class="f-row ${a ? '' : 'out'}"><button class="f-open" data-a="product" data-id="${p.id}">${UI.foodPic(p, 'sm')}<span class="f-txt"><b>${esc(p.name)}</b><small>${showStore ? esc(v.name) + ' · ' : ''}${esc(p.description)}</small><span class="tags">${tags}</span><span class="f-bottom">${UI.price(p)}<em>${a === 0 ? 'Sold out' : a <= 5 ? 'Only ' + a + ' left' : '~' + p.prepMins + ' min'}</em></span></span></button>
      ${a ? (line ? `<div class="stepper sm"><button data-a="qty" data-id="${p.id}" data-d="-1" aria-label="Fewer">${ic('minus', 16)}</button><b>${line.qty}</b><button data-a="qty" data-id="${p.id}" data-d="1" aria-label="More">${ic('plus', 16)}</button></div>` : `<button class="addbtn" data-a="add" data-id="${p.id}" aria-label="Add ${esc(p.name)}">${ic('plus', 18)}</button>`) : ''}</div>`;
  }
  function storeCard(v, me) {
    const st = q.vendorState(v), r = q.ratingAvg(v.id), fav = q.isFav(me.id, 'vendor', v.id);
    return `<div class="s-card"><button class="s-open" data-a="go" data-r="store" data-id="${v.id}"><span class="s-art">${U.storeArt(v.hue, v.artKind)}</span><span class="s-txt"><b>${esc(v.name)}</b><small>${esc(v.location)}</small><span class="s-meta">${st.open ? UI.chip('Open', 'good') : UI.chip(st.reason, 'muted')}${r.n ? `<span>${ic('star', 13)} ${r.avg} (${r.n})</span>` : ''}</span></span></button><button class="favbtn ${fav ? 'on' : ''}" data-a="fav" data-k="vendor" data-id="${v.id}" aria-label="${fav ? 'Remove from favorites' : 'Save store'}">${ic('heart', 18)}</button></div>`;
  }

  /* ---------------- screens ---------------- */
  const screens = {};
  screens.home = (app, me) => {
    const h = new Date(now()).getHours(); const hi = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
    const active = q.ordersOfCustomer(me).filter((o) => ACTIVE.includes(o.status));
    const promos = S().promotions.filter((p) => p.active && now() >= p.startsAt && now() <= p.endsAt && q.vendor(p.vendorId).status === 'approved').map((p) => ({ pr: p, p: q.product(p.productId) })).filter((x) => x.p && q.listed(x.p));
    const recent = q.ordersOfCustomer(me).filter((o) => o.status === 'completed').slice(0, 3);
    return header(app, me, '', { top: true }) + `<main class="c-main" data-scroll="main">
      <section class="hello"><h1>${hi}, ${esc(U.firstName(me.name))}</h1><p>What are you craving today?</p>
        <form data-f="homeSearch" class="searchbox">${ic('search', 18)}<input id="c-home-q" name="q" placeholder="Search adobo, coffee, silog…" autocomplete="off" aria-label="Search food"></form></section>
      ${active.length ? `<section><h3 class="sec">Ongoing orders</h3>${active.map(orderCard).join('')}</section>` : ''}
      ${promos.length ? `<section><h3 class="sec">Deals today</h3><div class="hscroll">${promos.map((x) => `<button class="promo" data-a="product" data-id="${x.p.id}">${UI.foodPic(x.p)}<span><b>${esc(x.pr.title)}</b><small>${esc(q.vendor(x.p.vendorId).name)}</small>${UI.price(x.p)}</span></button>`).join('')}</div></section>` : ''}
      <section><h3 class="sec">Categories</h3><div class="cats">${S().productCategories.map((c) => `<button class="cat" data-a="cat" data-id="${c.id}">${esc(c.name)}</button>`).join('')}</div></section>
      <section><h3 class="sec">Campus stores</h3>${q.vendorsPublic().map((v) => storeCard(v, me)).join('')}</section>
      <section><h3 class="sec">Popular this week</h3><div class="f-grid">${q.popular(6).map((p) => foodCard(p, me)).join('')}</div></section>
      ${recent.length ? `<section><h3 class="sec">Order again</h3>${recent.map((o) => `<div class="again"><span><b>${esc(q.vendor(o.vendorId).name)}</b><small>${esc(q.items(o.id).map((i) => i.name).join(', '))}</small></span><button class="btn sm ghost" data-a="reorder" data-id="${o.id}">${ic('refresh', 15)} Reorder</button></div>`).join('')}</section>` : ''}
      <p class="fine">Sample campus data for a prototype. Payments are simulated.</p></main>` + tabbar(app, me);
  };
  screens.browse = (app, me) => {
    const f = app.draft.filter || (app.draft.filter = { text: '', categoryId: '', vendorId: '', min: '', max: '', veg: false, spicy: false });
    const res = q.search(f);
    return header(app, me, 'Browse') + `<main class="c-main" data-scroll="main"><div class="searchbox big">${ic('search', 18)}<input id="c-q" data-i="q" value="${esc(f.text)}" placeholder="Food, drink or store" autocomplete="off" aria-label="Search"></div>
      <div class="filters">${UI.select('cat', [['', 'All categories'], ...S().productCategories.map((c) => [c.id, c.name])], f.categoryId, 'data-c="fcat" aria-label="Category"')}${UI.select('ven', [['', 'All stores'], ...q.vendorsPublic().map((v) => [v.id, v.name])], f.vendorId, 'data-c="fven" aria-label="Store"')}
        <span class="range"><input id="c-min" data-i="min" inputmode="numeric" placeholder="₱ min" value="${esc(f.min)}" aria-label="Minimum price"><input id="c-max" data-i="max" inputmode="numeric" placeholder="₱ max" value="${esc(f.max)}" aria-label="Maximum price"></span>
        <button class="tog ${f.veg ? 'on' : ''}" data-a="ftog" data-k="veg">${ic('leaf', 14)} Vegetarian</button><button class="tog ${f.spicy ? 'on' : ''}" data-a="ftog" data-k="spicy">${ic('flame', 14)} Spicy</button></div>
      <p class="count">${res.length} ${res.length === 1 ? 'item' : 'items'}</p>${res.length ? res.map((p) => foodRow(p, me, true)).join('') : UI.empty('search', 'Nothing matches', 'Try a different word or clear the filters.', '<button class="btn sm ghost" data-a="fclear">Clear filters</button>')}</main>` + tabbar(app, me);
  };
  screens.store = (app, me) => {
    const v = q.vendor(app.params.id); if (!v) return screens.home(app, me);
    const st = q.vendorState(v), sc = q.sched(v.id), r = q.ratingAvg(v.id), fav = q.isFav(me.id, 'vendor', v.id);
    const menu = S().products.filter((p) => p.vendorId === v.id && !p.archived && q.listed(p)); const cats = S().productCategories.filter((c) => menu.some((p) => p.categoryId === c.id));
    const vouchers = q.vouchers(me.id, v.id); const promos = S().promotions.filter((p) => p.vendorId === v.id && p.active && now() <= p.endsAt);
    const days = 'SMTWTFS'.split('').map((d, i) => sc.days.includes(i) ? d : '·').join(' ');
    return header(app, me, v.name) + `<main class="c-main" data-scroll="main"><div class="store-hero">${U.storeArt(v.hue, v.artKind)}<button class="favbtn on-img ${fav ? 'on' : ''}" data-a="fav" data-k="vendor" data-id="${v.id}" aria-label="Save store">${ic('heart', 18)}</button></div>
      <section class="store-info"><h1>${esc(v.name)}</h1><p>${esc(v.description)}</p><div class="meta-row">${st.open ? UI.chip('Open · order ahead', 'good') : UI.chip(st.reason, 'bad')}${r.n ? UI.chip(r.avg + ' ★ · ' + r.n + ' ratings', 'warm') : ''}</div>
      ${UI.kv([['Where', esc(v.location)], ['Hours', `${U.time(U.atMin(now(), U.parseHM(sc.open)))}–${U.time(U.atMin(now(), U.parseHM(sc.close)))} <small class="mono">${days}</small>`], ['Ordering', `Stops ${sc.cutoffMins} min before closing · pickup every ${sc.slotMins} min`], v.restrictions.payments && v.status === 'suspended' ? ['Payments', 'Cash only for now'] : null])}</section>
      ${vouchers.length ? `<div class="alert good">${ic('gift', 16)}<span>You have a ${U.money0(vouchers[0].amount)} voucher here. Apply it at checkout.</span></div>` : ''}
      ${promos.length ? `<div class="hscroll">${promos.map((pr) => `<button class="promo slim" data-a="product" data-id="${pr.productId}">${ic('tag', 16)}<b>${esc(pr.title)}</b></button>`).join('')}</div>` : ''}
      ${cats.map((c) => `<h3 class="sec">${esc(c.name)}</h3>${menu.filter((p) => p.categoryId === c.id).map((p) => foodRow(p, me, false)).join('')}`).join('') || UI.empty('store', 'No menu yet', 'This store hasn’t published items.')}
      <p class="fine">Allergen and ingredient notes come from the vendor. Ask at the counter if you’re unsure.</p></main>` + tabbar(app, me);
  };
  screens.cart = (app, me) => {
    const c = q.cart(me.id); if (!c.items.length) return header(app, me, 'Your cart') + `<main class="c-main" data-scroll="main">${UI.empty('bag', 'Your cart is empty', 'Add something from a campus store.', '<button class="btn" data-a="go" data-r="home">Find food</button>')}</main>` + tabbar(app, me);
    const st = q.vendorState(c.vendor); const fee = q.settings().serviceFee;
    return header(app, me, 'Your cart') + `<main class="c-main" data-scroll="main"><div class="cart-store"><b>${esc(c.vendor.name)}</b><small>${esc(c.vendor.location)}</small>${st.open ? '' : `<div class="alert bad">${ic('clock', 16)}<span>${esc(st.reason)}. You can keep your cart, but you can’t check out yet.</span></div>`}</div>
      ${c.blocking ? `<div class="alert warn">${ic('alert', 16)}<span>Some items changed since you added them. Review them, then update your cart.</span><button class="btn sm" data-a="cartFix">Update cart</button></div>` : ''}
      <ul class="cart-list">${c.items.map((i) => `<li class="${i.warnings.length ? 'warn' : ''}">${UI.foodPic(i.product, 'sm')}<span class="ci"><b>${esc(i.product ? i.product.name : 'Item')}</b><span>${U.money(i.unit)}${i.original ? ` <s>${U.money(i.original)}</s>` : ''}</span>${i.warnings.map((w) => `<em>${ic('alert', 13)} ${esc(w.text)}</em>`).join('')}</span>
        <span class="ci-r"><div class="stepper sm"><button data-a="qty" data-id="${i.productId}" data-d="-1" aria-label="Fewer">${ic(i.qty === 1 ? 'trash' : 'minus', 16)}</button><b>${i.qty}</b><button data-a="qty" data-id="${i.productId}" data-d="1" aria-label="More">${ic('plus', 16)}</button></div><b>${U.money(i.line)}</b></span></li>`).join('')}</ul>
      <div class="totals">${UI.kv([['Subtotal', U.money(c.subtotal)], c.savings ? ['Discounts applied', '−' + U.money(c.savings)] : null, ['Service fee', fee ? U.money(fee) : U.money(0) + ' <small>waived</small>'], ['<b>Total before vouchers</b>', '<b>' + U.money(c.subtotal + fee) + '</b>']])}</div>
      <button class="btn block big" data-a="go" data-r="checkout" ${c.blocking || !st.open ? 'disabled' : ''}>Continue to checkout</button>
      <button class="btn block ghost" data-a="clearCart">Clear cart</button></main>` + tabbar(app, me);
  };
  screens.checkout = (app, me) => {
    const c = q.cart(me.id); if (!c.items.length) return screens.cart(app, me);
    const v = c.vendor, st = q.vendorState(v), raw = S().shoppingCarts.find((x) => x.userId === me.id).items;
    const slots = q.slotsFor(v.id, now(), q.maxPrep(raw) + 5); const d = app.draft.co || (app.draft.co = { method: 'cash', bank: GB.BANKS[0], slot: '', voucher: '', notes: '' });
    if (!slots.some((s) => s.key === d.slot && !s.full)) d.slot = (slots.find((s) => !s.full) || {}).key || '';
    const vouchers = q.vouchers(me.id, v.id); const vou = vouchers.find((x) => x.id === d.voucher); const fee = q.settings().serviceFee;
    const disc = vou ? Math.min(vou.amount, c.subtotal) : 0; const total = U.round2(c.subtotal - disc + fee); const noE = v.restrictions && v.restrictions.payments;
    const methods = [['cash', 'Cash on pickup', 'Pay at the counter. Your order shows Unpaid until then.'], ['gcash', 'GCash', 'Simulated e-wallet payment'], ['maya', 'Maya', 'Simulated e-wallet payment'], ['bank', 'Bank transfer', 'Simulated online banking']];
    return header(app, me, 'Checkout') + `<main class="c-main" data-scroll="main"><form data-f="checkout" class="co">
      <section class="co-sec"><h3>1 · Review</h3><div class="co-vendor">${ic('store', 18)}<span><b>Pick up at ${esc(v.name)}</b><small>${esc(v.location)}</small></span></div><ul class="co-items">${c.items.map((i) => `<li><span>${i.qty}× ${esc(i.product.name)}</span><b>${U.money(i.line)}</b></li>`).join('')}</ul></section>
      <section class="co-sec"><h3>2 · Pickup time</h3><p class="hint">Times are estimates. We’ll tell you if the vendor runs late.</p>${!st.open ? `<div class="alert bad">${esc(st.reason)}</div>` : slots.length ? `<div class="slots">${slots.slice(0, 16).map((s) => `<label class="slot ${s.full ? 'full' : ''}"><input type="radio" name="slot" value="${s.key}" ${s.key === d.slot ? 'checked' : ''} ${s.full ? 'disabled' : ''} data-c="coSlot"><b>${s.label}</b><small>${s.full ? 'Fully booked' : (s.capacity - s.used) + ' left'}</small></label>`).join('')}</div>` : `<div class="alert bad">No pickup times left today.</div>`}</section>
      <section class="co-sec"><h3>3 · Payment</h3><div class="methods">${methods.map(([k, l, s]) => `<label class="method ${k !== 'cash' && noE ? 'dis' : ''}"><input type="radio" name="method" value="${k}" ${d.method === k ? 'checked' : ''} ${k !== 'cash' && noE ? 'disabled' : ''} data-c="coMethod">${ic(UI.methodIcon(k), 22)}<span><b>${l}</b><small>${k !== 'cash' && noE ? 'Not available at this store right now' : s}</small></span>${k !== 'cash' ? '<em>SIM</em>' : ''}</label>`).join('')}</div>
        ${d.method === 'bank' ? UI.field('Bank', UI.select('bank', GB.BANKS.map((b) => [b, b]), d.bank, 'data-c="coBank"')) : ''}
        <p class="hint">${ic('lock', 13)} GrubBell never asks for your PIN, OTP or bank password. In this prototype no money moves.</p></section>
      ${vouchers.length ? `<section class="co-sec"><h3>Voucher</h3>${UI.select('voucher', [['', 'Don’t use a voucher'], ...vouchers.map((x) => [x.id, U.money0(x.amount) + ' loyalty voucher'])], d.voucher, 'data-c="coVoucher"')}</section>` : ''}
      <section class="co-sec"><h3>Note for the vendor</h3><textarea id="c-notes" name="notes" data-i="coNotes" maxlength="200" rows="2" placeholder="e.g. no onions, extra sauce">${esc(d.notes)}</textarea></section>
      <div class="totals">${UI.kv([['Subtotal', U.money(c.subtotal)], c.savings ? ['Discounts', '−' + U.money(c.savings) + ' <small>included</small>'] : null, disc ? ['Voucher', '−' + U.money(disc)] : null, ['Service fee', U.money(fee)], ['<b>Total</b>', '<b>' + U.money(total) + '</b>']])}</div>
      ${UI.err(app)}<button class="btn block big gold" ${!st.open || !d.slot ? 'disabled' : ''}>${d.method === 'cash' ? 'Place order · ' + U.money(total) : 'Continue to payment · ' + U.money(total)}</button></form></main>`;
  };
  screens.order = (app, me) => {
    let D; try { D = q.orderDetail(UI.actor(app), app.params.id); } catch (e) { return header(app, me, 'Order') + `<main class="c-main">${UI.empty('alert', 'Order not available', e.message)}</main>` + tabbar(app, me); }
    const { o, items, history, pay, refunds, rating, vendor: v } = D; const st = GB.stageOf(o);
    const when = (key) => { const h = history.filter((x) => x.status === (key === 'placed' ? 'placed' : key)).pop(); return h ? U.time(h.at) : ''; };
    const exc = { pending_payment: ['warn', 'Waiting for payment', `Your food and pickup slot are held until ${pay.holdUntil ? U.time(pay.holdUntil) : 'soon'}.`], payment_failed: ['bad', 'Payment failed', 'Nothing was charged. Try again or switch to cash.'], rejected: ['bad', 'The vendor couldn’t take this order', o.rejectReason], cancel_requested: ['warn', 'Cancellation requested', 'Waiting for the vendor to approve.'], cancelled: ['muted', 'Order cancelled', o.cancelReason] }[o.status];
    const stopped = ['rejected', 'cancelled', 'payment_failed'].includes(o.status);
    const canCancel = ['pending_payment', 'awaiting_acceptance', 'received'].includes(o.status);
    const openRefund = refunds.find((r) => !['refunded', 'rejected'].includes(r.status));
    return header(app, me, o.ref) + `<main class="c-main" data-scroll="main">
      ${app.params.fresh ? `<div class="alert good">${ic('checkCircle', 16)}<span><b>Order placed!</b> ${o.paymentMethod === 'cash' ? 'Pay ' + U.money(o.total) + ' in cash at pickup.' : ''}</span></div>` : ''}
      <div class="tr-head"><span>${esc(v.name)}</span>${UI.ostatus(o)}</div>
      ${exc ? `<div class="alert ${exc[0]}">${ic(exc[0] === 'bad' ? 'alert' : 'info', 16)}<span><b>${exc[1]}</b>${exc[2] ? ' · ' + esc(exc[2]) : ''}</span></div>` : ''}
      ${o.status === 'ready' ? `<div class="pickup"><div>${U.codeGrid(o.ref, 112)}</div><div><small>Pickup code</small><b class="code">${o.pickupCode}</b><span>Show this at ${esc(v.name)}${o.paymentMethod === 'cash' && pay.status === 'unpaid' ? ' and pay ' + U.money(o.total) + ' in cash' : ''}.</span></div></div>` : ''}
      <ol class="tracker ${stopped ? 'stopped' : ''}">${GB.STAGES.map((s, i) => { const state = stopped ? (i < st || (i === 0) ? 'done' : '') : i < st ? 'done' : i === st ? 'cur' : ''; return `<li class="${state}"><span class="ti">${ic(state === 'done' && i !== st ? 'check' : s.icon, 18)}</span><span class="tt"><b>${s.label}</b><small>${state ? (when(s.key) || '') : ''}${state === 'cur' ? ' · ' + esc(s.note) : ''}</small></span></li>`; }).join('')}</ol>
      ${['awaiting_acceptance', 'received', 'preparing'].includes(o.status) ? `<div class="eta ${o.delayed ? 'late' : ''}">${ic('clock', 20)}<span><b>${o.delayed ? 'Delayed · new estimate ' : 'Estimated ready by '}${U.time(o.eta)}</b><small>${o.delayed ? esc(o.delayReason) + ' · ' : ''}An estimate, not a guaranteed time.</small></span></div>` : ''}
      <div class="actions">
        ${o.status === 'pending_payment' ? `<button class="btn gold" data-a="payNow" data-id="${o.id}">${ic('wallet', 16)} Complete payment</button>` : ''}
        ${o.status === 'payment_failed' ? `<button class="btn gold" data-a="retry" data-id="${o.id}">${ic('refresh', 16)} Try payment again</button>` : ''}
        ${o.status === 'completed' && !rating ? `<button class="btn gold" data-a="rate" data-id="${o.id}">${ic('star', 16)} Rate this order</button>` : ''}
        ${canCancel ? `<button class="btn ghost" data-a="cancel" data-id="${o.id}">${o.status === 'received' ? 'Request cancellation' : 'Cancel order'}</button>` : ''}
        ${['completed', 'cancelled', 'rejected', 'payment_failed'].includes(o.status) ? `<button class="btn ghost" data-a="reorder" data-id="${o.id}">${ic('refresh', 16)} Reorder</button>` : ''}
        ${['paid', 'partially_refunded'].includes(pay.status) && o.status === 'completed' && !openRefund ? `<button class="btn ghost" data-a="refund" data-id="${o.id}">Request a refund</button>` : ''}
        <button class="btn ghost" data-a="help" data-id="${o.id}">${ic('chat', 16)} Get help</button></div>
      ${rating ? `<div class="rated">${UI.stars(rating.overall)}<span>You rated this ${rating.overall}/5${rating.comment ? ': “' + esc(rating.comment) + '”' : ''}</span></div>` : ''}
      <section class="card"><h3>Items</h3><ul class="co-items">${items.map((i) => `<li><span>${i.qty}× ${esc(i.name)}</span><b>${U.money(i.lineTotal)}</b></li>`).join('')}</ul>${o.notes ? `<p class="note">“${esc(o.notes)}”</p>` : ''}
      ${UI.kv([['Subtotal', U.money(o.subtotal)], o.discount ? ['Voucher', '−' + U.money(o.discount)] : null, ['Service fee', U.money(o.serviceFee)], ['<b>Total</b>', '<b>' + U.money(o.total) + '</b>']])}</section>
      <section class="card"><h3>Payment</h3>${UI.kv([['Method', ic(UI.methodIcon(pay.method), 14) + ' ' + esc(GB.PAY_METHOD[pay.method]) + (pay.bank ? ' · ' + esc(pay.bank) : '')], ['Status', UI.pstatus(pay)], ['Reference', `<span class="mono">${pay.txnRef}</span>`], pay.paidAt ? ['Paid', U.dt(pay.paidAt)] : null, ['Pickup slot', U.time(o.slotStart)]])}
        ${refunds.map((r) => `<div class="refund-line">${UI.rstatus(r)}<span>${r.ref} · ${U.money(r.amount)}${r.refundTxnRef ? ' · ' + r.refundTxnRef : ''}</span></div>`).join('')}</section>
      <details class="card"><summary>Full history</summary>${UI.timeline(history)}</details></main>` + tabbar(app, me);
  };
  screens.orders = (app, me) => {
    const tab = app.params.tab || 'active'; const all = q.ordersOfCustomer(me); const list = tab === 'active' ? all.filter((o) => ACTIVE.includes(o.status)) : all.filter((o) => !ACTIVE.includes(o.status));
    return header(app, me, 'Orders', { top: true }) + `<main class="c-main" data-scroll="main"><h1 class="ptitle">Your orders</h1><div class="seg"><button data-a="go" data-r="orders" data-tab="active" class="${tab === 'active' ? 'on' : ''}">Active</button><button data-a="go" data-r="orders" data-tab="past" class="${tab === 'past' ? 'on' : ''}">Past</button></div>
      ${list.length ? list.slice(0, 40).map(orderCard).join('') : UI.empty('receipt', tab === 'active' ? 'No active orders' : 'No past orders', tab === 'active' ? 'Your next order will show its live progress here.' : '', '<button class="btn sm" data-a="go" data-r="home">Order food</button>')}</main>` + tabbar(app, me);
  };
  screens.help = (app, me) => {
    const list = q.ticketsOfCustomer(me);
    return header(app, me, 'Help', { top: true }) + `<main class="c-main" data-scroll="main"><h1 class="ptitle">Help &amp; Support</h1><p class="lead">Problem with an order, a payment or a vendor? Our support team replies here.</p>
      <button class="btn block gold" data-a="go" data-r="newticket">${ic('plus', 16)} New request</button>
      <h3 class="sec">Your requests</h3>${list.length ? `<ul class="tickets">${list.map((t) => `<li><button data-a="go" data-r="ticket" data-id="${t.id}"><span class="tk-top"><b>${esc(GB.TICKET_CATS[t.category])}</b>${UI.tstatus(t)}</span><span class="tk-desc">${esc(t.description)}</span><small>${t.ref} · ${U.ago(t.updatedAt, now())}${q.unreadTicket(t, 'customer') ? ' · <b class="newmsg">New reply</b>' : ''}</small></button></li>`).join('')}</ul>` : UI.empty('chat', 'No requests yet', 'If something goes wrong, start a request and we’ll help.')}</main>` + tabbar(app, me);
  };
  screens.newticket = (app, me) => {
    const d = app.draft.tk || (app.draft.tk = { category: app.params.cat || 'other', orderId: app.params.id || '' });
    const orders = q.ordersOfCustomer(me).slice(0, 15);
    return header(app, me, 'New request') + `<main class="c-main" data-scroll="main"><form data-f="ticket" class="stack-form">
      ${UI.field('What is it about?', UI.select('category', Object.entries(GB.TICKET_CATS), d.category, 'data-c="tkCat" id="c-tk-cat"'))}
      ${UI.field('Related order', UI.select('orderId', [['', 'Not about a specific order'], ...orders.map((o) => [o.id, `${o.ref} · ${q.vendor(o.vendorId).name} · ${U.dateShort(o.placedAt)}`])], d.orderId, 'id="c-tk-order"'), d.category === 'refund' ? 'Refunds need the order. Paid orders only.' : '')}
      ${UI.field('Describe what happened', `<textarea id="c-tk-desc" name="description" rows="5" required minlength="10" placeholder="What went wrong, and what would fix it?"></textarea>`)}
      ${UI.field('Attach a photo (optional)', `<input type="file" name="file" accept="image/*" id="c-tk-file">`, 'We keep the file name only in this prototype.')}
      ${UI.err(app)}<button class="btn block gold">Send request</button></form></main>` + tabbar(app, me);
  };
  screens.ticket = (app, me) => {
    let D; try { D = q.ticket(UI.actor(app), app.params.id); } catch (e) { return header(app, me, 'Request') + `<main class="c-main">${UI.empty('alert', 'Not available', e.message)}</main>`; }
    const { t, msgs, refund, order: o } = D; if (q.unreadTicket(t, 'customer')) setTimeout(() => { try { api.markTicketRead(UI.actor(app), t.id); } catch (e) { } }, 0);
    return header(app, me, t.ref) + `<main class="c-main chatpage" data-scroll="main"><div class="tk-head"><b>${esc(GB.TICKET_CATS[t.category])}</b>${UI.tstatus(t)}${o ? `<button class="link" data-a="go" data-r="order" data-id="${o.id}">${o.ref}</button>` : ''}</div>
      ${refund ? `<div class="refund-card">${ic('refresh', 18)}<span><b>Refund ${refund.ref}</b><small>${U.money(refund.amount)} · ${esc(GB.PAY_METHOD[refund.method])}</small></span>${UI.rstatus(refund)}</div>` : ''}
      ${t.attachments.length ? `<p class="att">${ic('file', 14)} ${t.attachments.map(esc).join(', ')}</p>` : ''}
      <div class="thread">${msgs.map((m) => m.senderRole === 'system' ? `<p class="sys">${esc(m.body)} · ${U.time(m.at)}</p>` : `<div class="bubble ${m.senderRole === 'customer' ? 'me' : 'them'}"><small>${m.senderRole === 'customer' ? 'You' : m.senderRole === 'vendor' ? esc(q.vendor(t.vendorId).name) : 'GrubBell Support · ' + esc((q.user(m.senderId) || {}).name || '')}</small><p>${esc(m.body)}</p><time>${U.dt(m.at)}</time></div>`).join('')}</div>
      ${t.status === 'closed' ? `<p class="fine">This request is closed.</p>` : `<form data-f="msg" class="composer"><textarea id="c-msg" name="body" rows="1" placeholder="Write a reply" aria-label="Reply"></textarea><button class="btn gold" aria-label="Send">${ic('send', 18)}</button></form>`}</main>`;
  };
  screens.notifs = (app, me) => header(app, me, 'Notifications') + `<main class="c-main" data-scroll="main"><div class="row-end"><button class="btn sm ghost" data-a="readAll">Mark all as read</button></div>${UI.notifList(app, q.notifs(me.id).slice(0, 40))}</main>` + tabbar(app, me);
  screens.profile = (app, me) => {
    const pr = q.profile(me.id) || {}; const favV = S().favorites.filter((f) => f.userId === me.id && f.kind === 'vendor').map((f) => q.vendor(f.refId)).filter(Boolean);
    const favP = S().favorites.filter((f) => f.userId === me.id && f.kind === 'product').map((f) => q.product(f.refId)).filter((p) => p && q.listed(p));
    const vouchers = S().loyaltyRewards.filter((r) => r.customerId === me.id);
    const loyalty = q.vendorsPublic().filter((v) => v.loyalty.enabled).map((v) => { const n = S().orders.filter((o) => o.customerId === me.id && o.vendorId === v.id && o.status === 'completed').length; return { v, n, left: v.loyalty.everyN - (n % v.loyalty.everyN) }; });
    return header(app, me, 'Profile', { top: true }) + `<main class="c-main" data-scroll="main"><div class="me-card">${UI.avatar(me.name, 'lg')}<span><b>${esc(me.name)}</b><small>${esc(TYPE[pr.accountType] || 'Customer')} · ID ${esc(pr.idNumber || '—')}</small><small>${esc(me.email)} · ${esc(pr.contact || '')}</small></span></div>
      ${me.status === 'restricted' ? `<div class="alert bad">${ic('ban', 16)}<span><b>Ordering is paused on your account.</b> ${esc(me.restrictionReason)}</span></div>` : ''}
      <h3 class="sec">Vouchers</h3>${vouchers.length ? vouchers.map((r) => `<div class="voucher ${r.status}">${ic('gift', 20)}<span><b>${U.money0(r.amount)} at ${esc(q.vendor(r.vendorId).name)}</b><small>${esc(r.note)} · ${r.status === 'available' ? 'Ready to use' : 'Used'}</small></span></div>`).join('') : '<p class="muted">No vouchers yet.</p>'}
      <h3 class="sec">Loyalty progress</h3><div class="loyal">${loyalty.map((x) => `<div><b>${esc(x.v.name)}</b><span class="dots">${Array.from({ length: x.v.loyalty.everyN }, (_, i) => `<i class="${i < x.v.loyalty.everyN - x.left ? 'on' : ''}"></i>`).join('')}</span><small>${x.left} more ${x.left === 1 ? 'order' : 'orders'} for ${U.money0(x.v.loyalty.amount)} off</small></div>`).join('')}</div>
      <h3 class="sec">Saved stores</h3>${favV.length ? favV.map((v) => storeCard(v, me)).join('') : '<p class="muted">Tap the heart on a store to save it.</p>'}
      <h3 class="sec">Saved dishes</h3>${favP.length ? favP.map((p) => foodRow(p, me, true)).join('') : '<p class="muted">Tap the heart on a dish to save it.</p>'}
      <button class="btn block ghost" data-a="logout">${ic('logout', 16)} Log out</button></main>` + tabbar(app, me);
  };

  /* ---------------- auth ---------------- */
  function auth(app) {
    const d = app.draft.auth || (app.draft.auth = { mode: 'login' });
    const demo = ['andrea', 'reyes', 'joy', 'paolo'].map((k) => { const u = q.user(S().meta.ids.C[k]); const p = q.profile(u.id); return { id: u.id, name: u.name, label: TYPE[p.accountType] }; });
    const mail = (subject, code) => `<div class="sim-mail">${ic('file', 16)}<span><small>Simulated email to ${esc(d.email)}</small><b>${subject}</b><span>Your code is <b class="mono">${code}</b></span></span></div>`;
    let body = '';
    if (d.mode === 'login') body = `<form data-f="login" class="stack-form">${UI.field('Email', '<input id="c-email" name="email" type="email" autocomplete="username" required>')}${UI.field('Password', '<input id="c-pw" name="password" type="password" autocomplete="current-password" required>')}${UI.err(app)}<button class="btn block gold big">Log in</button></form>
      <div class="auth-links"><button class="link" data-a="authMode" data-m="register">Create an account</button><button class="link" data-a="authMode" data-m="forgot">Forgot password?</button></div>${UI.demoChips(demo)}`;
    if (d.mode === 'register') body = `<form data-f="register" class="stack-form"><h3>Create your account</h3>${UI.field('Full name', '<input id="c-r-name" name="name" required autocomplete="name">')}${UI.field('School email', '<input id="c-r-email" name="email" type="email" required>')}
      ${UI.field('I am a', UI.select('accountType', [['student', 'Student'], ['faculty', 'Faculty member'], ['staff', 'School staff']], 'student', 'id="c-r-type"'))}${UI.field('Student or employee ID', '<input id="c-r-id" name="idNumber" required placeholder="2025-12345">')}
      ${UI.field('Mobile number', '<input id="c-r-contact" name="contact" inputmode="tel" required placeholder="0917 123 4567">')}${UI.field('Password', '<input id="c-r-pw" name="password" type="password" minlength="8" required autocomplete="new-password">', 'At least 8 characters. Don’t reuse a real password in this prototype.')}
      ${UI.field('Confirm password', '<input id="c-r-pw2" name="password2" type="password" required autocomplete="new-password">')}<label class="check"><input type="checkbox" name="consent" id="c-r-consent"> <span>I agree that GrubBell keeps these details to run my orders (sample privacy notice).</span></label>
      ${UI.err(app)}<button class="btn block gold big">Create account</button></form><div class="auth-links"><button class="link" data-a="authMode" data-m="login">I already have an account</button></div>`;
    if (d.mode === 'verify') body = `<form data-f="verify" class="stack-form"><h3>Verify your email</h3><p class="lead">We sent a 6-digit code to ${esc(d.email)}.</p>${mail('Verify your GrubBell account', d.code)}${UI.field('Verification code', '<input id="c-v-code" name="code" inputmode="numeric" maxlength="6" required>')}${UI.err(app)}<button class="btn block gold big">Verify</button></form>`;
    if (d.mode === 'forgot') body = `<form data-f="forgot" class="stack-form"><h3>Reset your password</h3>${UI.field('Account email', '<input id="c-f-email" name="email" type="email" required>')}${UI.err(app)}<button class="btn block gold">Send reset code</button></form><div class="auth-links"><button class="link" data-a="authMode" data-m="login">Back to log in</button></div>`;
    if (d.mode === 'reset') body = `<form data-f="reset" class="stack-form"><h3>Choose a new password</h3>${mail('Your password reset code', d.code)}${UI.field('Reset code', '<input id="c-x-code" name="code" inputmode="numeric" required>')}${UI.field('New password', '<input id="c-x-pw" name="password" type="password" minlength="8" required>')}${UI.err(app)}<button class="btn block gold">Save password</button></form>`;
    return `<main class="c-main auth" data-scroll="main"><div class="auth-hero">${U.logo(64)}<h1>GrubBell</h1><p>Order ahead. Skip the line.</p></div>${body}</main>`;
  }

  /* ---------------- definition ---------------- */
  UI.define('customer', {
    home: 'home',
    render(app) {
      const me = UI.me(app);
      if (!me) return phone(app, `<div class="c-app">${auth(app)}</div>`);
      return phone(app, `<div class="c-app">${(screens[app.route] || screens.home)(app, me)}</div>`);
    },
    actions: {
      demo: (app, d) => UI.login(app, d.id),
      authMode: (app, d) => { app.draft.auth = { mode: d.m }; app.err = null; UI.render(app); },
      cat: (app, d) => { app.draft.filter = { text: '', categoryId: d.id, vendorId: '', min: '', max: '', veg: false, spicy: false }; UI.go(app, 'browse'); },
      ftog: (app, d) => { app.draft.filter[d.k] = !app.draft.filter[d.k]; UI.render(app); },
      fclear: (app) => { app.draft.filter = null; UI.render(app); },
      fav: (app, d) => UI.act(app, () => api.toggleFavorite(UI.actor(app), d.k, d.id), (on) => on ? 'Saved to favorites.' : 'Removed from favorites.'),
      product: (app, d) => { app.draft.qty = 1; UI.modal(app, 'product', { id: d.id }); },
      add: (app, d) => addToCart(app, d.id, 1),
      qty: (app, d) => { const line = q.cart(app.userId).items.find((i) => i.productId === d.id); UI.act(app, () => api.cartSetQty(UI.actor(app), d.id, (line ? line.qty : 0) + (+d.d))); },
      cartFix: (app) => UI.act(app, () => api.cartRefresh(UI.actor(app)), (r) => r && r.removed.length ? 'Removed: ' + r.removed.join(', ') + '. Prices updated.' : 'Cart updated with current prices and stock.'),
      clearCart: (app) => UI.act(app, () => api.cartClear(UI.actor(app)), 'Cart cleared.'),
      sheetQty: (app, d) => { const p = q.product(app.modal.data.id); app.draft.qty = Math.max(1, Math.min(q.avail(p), (app.draft.qty || 1) + (+d.d))); UI.render(app); },
      sheetAdd: (app) => { const id = app.modal.data.id; addToCart(app, id, app.draft.qty || 1); },
      replaceCart: (app, d) => UI.act(app, () => api.cartAdd(UI.actor(app), d.id, +d.q, true), 'New cart started.'),
      payNow: (app, d) => UI.modal(app, 'pay', { id: d.id }),
      pay: (app, d) => { const id = app.modal.data.id; const r = UI.act(app, () => api.simulatePayment(UI.actor(app), id, d.o), { success: 'Payment successful (simulated).', failed: 'Payment failed (simulated). Nothing was charged.', pending: 'Payment pending (simulated). Waiting for the bank.' }[d.o]); if (r) { app.route = 'order'; app.params = { id }; if (d.o !== 'success') UI.toast(app, d.o === 'failed' ? 'Payment failed (simulated). Nothing was charged.' : 'Payment pending (simulated). Waiting for the bank.', d.o === 'failed' ? 'bad' : 'warn'); else UI.render(app); } },
      retry: (app, d) => UI.modal(app, 'retry', { id: d.id }),
      cancel: (app, d) => UI.modal(app, 'cancel', { id: d.id }),
      rate: (app, d) => { app.draft.rate = { food: 5, accuracy: 5, pickup: 5, overall: 5 }; UI.modal(app, 'rate', { id: d.id }); },
      star: (app, d) => { app.draft.rate[d.k] = +d.v; UI.render(app); },
      refund: (app, d) => { app.draft.tk = { category: 'refund', orderId: d.id }; UI.go(app, 'newticket', { id: d.id, cat: 'refund' }); },
      help: (app, d) => { app.draft.tk = { category: 'other', orderId: d.id }; UI.go(app, 'newticket', { id: d.id }); },
      reorder: (app, d) => { const r = UI.act(app, () => api.reorder(UI.actor(app), d.id), (x) => x.skipped.length ? 'Added to cart. Not available now: ' + x.skipped.join(', ') : 'Added to your cart.'); if (r) UI.go(app, 'cart'); },
      openNotif: (app, d) => UI.openNotif(app, d.id),
      readAll: (app) => UI.act(app, () => api.markNotifs(UI.actor(app), 'all')),
      dismissToast: (app) => { app.toast = null; UI.render(app); },
    },
    inputs: {
      q: (app, v) => { app.draft.filter.text = v; UI.render(app); }, min: (app, v) => { app.draft.filter.min = v.replace(/\D/g, ''); UI.render(app); }, max: (app, v) => { app.draft.filter.max = v.replace(/\D/g, ''); UI.render(app); },
      coNotes: (app, v) => { app.draft.co.notes = v; },
    },
    changes: {
      fcat: (app, v) => { app.draft.filter.categoryId = v; UI.render(app); }, fven: (app, v) => { app.draft.filter.vendorId = v; UI.render(app); },
      coSlot: (app, v) => { app.draft.co.slot = v; UI.render(app); }, coMethod: (app, v) => { app.draft.co.method = v; UI.render(app); }, coBank: (app, v) => { app.draft.co.bank = v; }, coVoucher: (app, v) => { app.draft.co.voucher = v; UI.render(app); },
      tkCat: (app, v) => { app.draft.tk.category = v; UI.render(app); },
      retryMethod: (app, v) => { app.draft.retry = v; UI.render(app); },
    },
    forms: {
      login: (app, f) => { try { const r = api.login(f.email, f.password, 'customer'); app.err = null; UI.login(app, r.id); } catch (e) { app.err = e.message; UI.render(app); } },
      register: (app, f) => {
        if (f.password !== f.password2) { app.err = 'The passwords don’t match.'; return UI.render(app); } if (!f.consent) { app.err = 'Please agree to the privacy notice to continue.'; return UI.render(app); }
        const r = UI.act(app, () => api.register(f), null, { inline: true }); if (r) { app.err = null; app.draft.auth = { mode: 'verify', email: f.email.trim().toLowerCase(), code: r.code }; UI.render(app); }
      },
      verify: (app, f) => { const r = UI.act(app, () => api.verify(app.draft.auth.email, f.code), null, { inline: true }); if (r) { app.err = null; UI.login(app, r.id); } },
      forgot: (app, f) => { const r = UI.act(app, () => api.requestReset(f.email), null, { inline: true }); if (r) { app.err = null; app.draft.auth = { mode: 'reset', email: f.email.trim().toLowerCase(), code: r.code }; UI.render(app); } },
      reset: (app, f) => { const r = UI.act(app, () => api.resetPassword(app.draft.auth.email, f.code, f.password), null, { inline: true }); if (r) { app.err = null; app.draft.auth = { mode: 'login' }; UI.toast(app, 'Password updated. Log in with your new password.'); } },
      homeSearch: (app, f) => { app.draft.filter = { text: f.q || '', categoryId: '', vendorId: '', min: '', max: '', veg: false, spicy: false }; UI.go(app, 'browse'); },
      checkout: (app, f) => {
        const d = app.draft.co; d.slot = f.slot || d.slot; d.method = f.method || d.method; d.notes = f.notes || ''; if (f.bank) d.bank = f.bank;
        const r = UI.act(app, () => api.placeOrder(UI.actor(app), { slotKey: d.slot, method: d.method, bank: d.bank, notes: d.notes, voucherId: f.voucher || '' }), null, { inline: true });
        if (!r) return; app.err = null; app.draft.co = null; app.stack = [{ route: 'home', params: {} }]; app.route = 'order'; app.params = { id: r.orderId, fresh: 1 }; app.resetScroll = true;
        if (d.method !== 'cash') app.modal = { kind: 'pay', data: { id: r.orderId } }; UI.render(app);
      },
      cancel: (app, f) => UI.act(app, () => api.cancelOrder(UI.actor(app), app.modal.data.id, f.reason), (r) => r === 'cancelled' ? 'Order cancelled.' : 'Cancellation requested. The vendor will decide.'),
      retry: (app, f) => { const id = app.modal.data.id; const r = UI.act(app, () => api.retryPayment(UI.actor(app), id, f.method, f.bank), null, { close: false }); if (r) { app.modal = f.method === 'cash' ? null : { kind: 'pay', data: { id } }; UI.toast(app, f.method === 'cash' ? 'Switched to cash on pickup. Order sent to the vendor.' : 'Stock and pickup time held again. Complete the payment.'); } },
      rate: (app, f) => UI.act(app, () => api.rateOrder(UI.actor(app), app.modal.data.id, Object.assign({}, app.draft.rate, { comment: f.comment })), 'Thanks for rating!'),
      ticket: (app, f, el) => {
        const file = el.querySelector('input[type=file]'); const att = file && file.files[0] ? [file.files[0].name] : [];
        const r = UI.act(app, () => api.createTicket(UI.actor(app), { category: f.category, orderId: f.orderId, description: f.description, attachments: att }), null, { inline: true });
        if (r) { app.err = null; app.draft.tk = null; app.stack.pop(); UI.go(app, 'ticket', { id: r.ticketId }); UI.toast(app, `Request ${r.ref} sent.${r.refundId ? ' Refund requested.' : ''}`); }
      },
      msg: (app, f) => UI.act(app, () => api.postMessage(UI.actor(app), app.params.id, f.body)),
    },
    modals: {
      product: (app, d) => {
        const p = q.product(d.id); const v = q.vendor(p.vendorId); const a = q.avail(p); const fav = q.isFav(app.userId, 'product', p.id); const st = q.vendorState(v);
        const comps = p.isCombo ? p.components.map((c) => c.qty + '× ' + q.product(c.productId).name).join(' + ') : '';
        return { title: p.name, cls: 'sheet', body: `<div class="sheet-pic">${UI.foodPic(p, 'xl')}<button class="favbtn on-img ${fav ? 'on' : ''}" data-a="fav" data-k="product" data-id="${p.id}" aria-label="Save dish">${ic('heart', 18)}</button></div>
          <div class="sheet-main"><div class="sh-top">${UI.price(p)}<span>${esc(v.name)}</span></div><p>${esc(p.description)}</p>${comps ? `<p class="muted">Includes ${esc(comps)}</p>` : ''}
          ${UI.kv([p.ingredients ? ['Ingredients', esc(p.ingredients)] : null, ['Allergens', p.allergens.length ? 'Contains ' + esc(p.allergens.join(', ')) : 'None listed by the vendor'], ['Ready in', '~' + p.prepMins + ' min after the vendor starts'], ['Availability', a === 0 ? 'Sold out' : a <= 5 ? 'Only ' + a + ' left' : 'Available']])}
          ${p.tags.length ? `<div class="tags">${p.tags.map((t) => UI.chip(t === 'vegetarian' ? 'Vegetarian' : t === 'spicy' ? 'Spicy' : 'Bestseller', t === 'vegetarian' ? 'good' : t === 'spicy' ? 'bad' : 'warm')).join('')}</div>` : ''}
          ${!st.open ? `<div class="alert warn">${ic('clock', 16)}<span>${esc(v.name)}: ${esc(st.reason)}. You can add to your cart but can’t check out yet.</span></div>` : ''}
          ${a ? `<div class="sh-add"><div class="stepper"><button data-a="sheetQty" data-d="-1" aria-label="Fewer">${ic('minus', 18)}</button><b>${app.draft.qty || 1}</b><button data-a="sheetQty" data-d="1" aria-label="More">${ic('plus', 18)}</button></div><button class="btn gold grow" data-a="sheetAdd" autofocus>Add · ${U.money(q.priceOf(p).unit * (app.draft.qty || 1))}</button></div>` : '<button class="btn block" disabled>Sold out</button>'}</div>` };
      },
      otherVendor: (app, d) => ({ title: 'Start a new cart?', body: `<p>Your cart has items from <b>${esc(d.from)}</b>. Orders go to one store at a time.</p><div class="btnrow"><button class="btn ghost" data-a="close">Keep my cart</button><button class="btn gold" data-a="replaceCart" data-id="${d.id}" data-q="${d.q}">Start new cart</button></div>` }),
      pay: (app, d) => {
        const o = q.order(d.id); const p = q.paymentOf(o); const v = q.vendor(o.vendorId);
        return { title: 'Payment simulator', cls: 'sheet pay', body: `<div class="paysim"><div class="ps-amt"><small>${esc(GB.PAY_METHOD[p.method])}${p.bank ? ' · ' + esc(p.bank) : ''}</small><b>${U.money(p.amount)}</b><span>to GrubBell · ${esc(v.name)} · ${o.ref}</span></div>
          <div class="alert info">${ic('flask', 16)}<span><b>This is a simulation.</b> No money moves and no wallet or bank app opens. Choose what the payment provider would answer.</span></div>
          <div class="ps-btns"><button class="btn gold big" data-a="pay" data-o="success" autofocus>${ic('checkCircle', 18)} Simulate successful payment</button><button class="btn danger-o" data-a="pay" data-o="failed">${ic('x', 18)} Simulate failed payment</button><button class="btn ghost" data-a="pay" data-o="pending">${ic('clock', 18)} Simulate pending (bank delay)</button></div>
          <p class="hint">${ic('lock', 13)} GrubBell never asks for a PIN, OTP or bank password. Your food and pickup time stay held until ${p.holdUntil ? U.time(p.holdUntil) : 'the window ends'}.</p></div>` };
      },
      cancel: (app, d) => { const o = q.order(d.id); return { title: o.status === 'received' ? 'Request cancellation' : 'Cancel this order?', body: `<form data-f="cancel" class="stack-form"><p>${o.status === 'received' ? 'The vendor already accepted. They’ll approve or decline your request.' : 'The vendor hasn’t accepted yet, so it cancels right away.'}${q.paymentOf(o).status === 'paid' ? ' Your payment will be refunded.' : ''}</p>${UI.field('Reason', UI.select('reason', [['Changed my mind', 'Changed my mind'], ['Ordered by mistake', 'Ordered by mistake'], ['Can’t make it to pickup', 'Can’t make it to pickup'], ['Other', 'Other']], ''))}<div class="btnrow"><button type="button" class="btn ghost" data-a="close">Keep order</button><button class="btn danger">${o.status === 'received' ? 'Send request' : 'Cancel order'}</button></div></form>` }; },
      retry: (app, d) => { const m = app.draft.retry || 'gcash'; return { title: 'Try payment again', body: `<form data-f="retry" class="stack-form"><p>We’ll hold your food and pickup time again if they’re still available.</p><div class="methods">${[['gcash', 'GCash (simulated)'], ['maya', 'Maya (simulated)'], ['bank', 'Bank transfer (simulated)'], ['cash', 'Switch to cash on pickup']].map(([k, l]) => `<label class="method"><input type="radio" name="method" value="${k}" ${m === k ? 'checked' : ''} data-c="retryMethod">${ic(UI.methodIcon(k), 20)}<span><b>${l}</b></span></label>`).join('')}</div>${m === 'bank' ? UI.field('Bank', UI.select('bank', GB.BANKS.map((b) => [b, b]), GB.BANKS[0])) : ''}<button class="btn block gold">Continue</button></form>` }; },
      rate: (app, d) => { const r = app.draft.rate; const row = (k, l) => `<div class="rate-row"><span>${l}</span><span class="rate-stars">${[1, 2, 3, 4, 5].map((i) => `<button type="button" class="${i <= r[k] ? 'on' : ''}" data-a="star" data-k="${k}" data-v="${i}" aria-label="${i} star">${ic('star', 22)}</button>`).join('')}</span></div>`; return { title: 'Rate your order', body: `<form data-f="rate" class="stack-form">${row('food', 'Food quality')}${row('accuracy', 'Order accuracy')}${row('pickup', 'Prep &amp; pickup')}${row('overall', 'Overall')}${UI.field('Comment (optional)', '<textarea id="c-rate-c" name="comment" rows="3" maxlength="400" placeholder="What did you like? What could be better?"></textarea>', 'Keep it respectful. Honest negative reviews stay up.')}<button class="btn block gold">Submit rating</button></form>` }; },
    },
  });
  function addToCart(app, id, n) {
    try { api.cartAdd(UI.actor(app), id, n); app.modal = null; UI.toast(app, `Added ${n > 1 ? n + '× ' : ''}${q.product(id).name}.`); }
    catch (e) { if (e.code === 'OTHER_VENDOR') { const c = S().shoppingCarts.find((x) => x.userId === app.userId); UI.modal(app, 'otherVendor', { id, q: n, from: q.vendor(c.vendorId).name }); } else UI.toast(app, e.message, 'bad', 'Not added'); }
  }
})(window);
