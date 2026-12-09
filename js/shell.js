/* GrubBell — simulator shell: views, simulation clock, database viewer, test runner, boot */
(function (G) {
  const GB = G.GB, U = GB.util, UI = GB.ui; const ic = U.icon, esc = U.esc;
  const $ = (s, r = document) => r.querySelector(s);
  const VIEWS = ['live', 'customer', 'vendor', 'admin', 'database', 'tests'];
  const shell = { view: 'live', liveTab: 'customer', db: { table: 'orders', text: '' }, tests: { results: {}, live: false, running: false }, dialog: null };
  let hosts = {};

  const RULES = [
    ['Each order has a unique reference', 'orders.ref · GB-YYMMDD-#### from a sequence'], ['Each transaction has a unique reference', 'payments.txnRef / transactions.ref · SIM-TXN-######'],
    ['An order belongs to the correct vendor', 'orders.vendorId set from the cart; one store per cart'], ['Vendors only see their own orders and sales', 'Every vendor call checks users.vendorId'],
    ['Admins need the right permission', 'roles.permissions checked on every admin call'], ['Customers only see their own orders and tickets', 'Lookups check customerId'],
    ['Payment status and order status are separate', 'payments.status vs orders.status'], ['Cash is unpaid until the vendor confirms it', 'Only “cash received” at pickup or “Mark cash paid” sets Paid'],
    ['Inventory stays consistent', 'Held at checkout → deducted on accept → returned if released'], ['Pickup capacity is never exceeded', 'Slot count re-checked inside the same transaction as the booking'],
    ['Refunds trace back to the original transaction', 'refundRequests.paymentId; refunds are new transactions, originals are never deleted'], ['No duplicate payment, refund or pickup', 'State checks refuse repeats (e.g. “Already released at 11:42”)'],
    ['Support messages stay on their ticket', 'supportMessages.ticketId'], ['Important admin actions are recorded', 'auditLogs: who, role, action, when'],
  ];

  function frameLabel(kind) {
    const a = UI.instances.find((x) => x.key === kind); const u = a && a.userId && GB.q.user(a.userId);
    const t = { customer: ['phone', 'Customer app'], vendor: ['tablet', 'Vendor app'], admin: ['monitor', 'Admin portal'] }[kind];
    return `<div class="flabel">${ic(t[0], 16)}<b>${t[1]}</b><span>${u ? esc(u.name) + ' · ' + esc(GB.q.role(u).name) : 'Not logged in'}</span></div>`;
  }
  function placeHosts() {
    ['customer', 'vendor', 'admin'].forEach((k) => { const slot = document.querySelector(`[data-slot="${k}"]`); if (slot && hosts[k].parentNode !== slot) slot.appendChild(hosts[k]); else if (!slot && hosts[k].parentNode) $('#parking').appendChild(hosts[k]); });
  }
  const GUIDE = {
    live: ['Log in as <b>Andrea</b> on the phone and order from <b>Lola Nena’s Kitchen</b>.', 'Watch it appear in <b>Nena</b>’s queue with a ding. Accept it, start it, mark it ready.', 'Andrea’s tracker moves at every step. Confirm pickup with her 4-digit code.', 'Open the admin portal as <b>Ken</b> to see the order, refunds and tickets.'],
    customer: ['Start with a sample account, or register a new one (the verification email is simulated on screen).', 'Order with GCash and try <b>Simulate failed payment</b>: stock and the pickup slot are released.', 'Open <b>Help</b> to request a refund on a completed paid order.'],
    vendor: ['Log in as <b>Nena</b>. Two orders are waiting in <b>New</b>.', 'Change a price, then check a customer cart that has that item: it warns them.', 'Log in as <b>Ben</b> (pending applicant) to see what unapproved vendors can do.'],
    admin: ['<b>Carla</b> sees everything. <b>Ken</b> handles support and refunds. <b>Liza</b> manages vendors.', 'Approve Mang Ben’s Merienda as Liza, then log in as Ben in the vendor app.', 'Try suspending a vendor as Ken: his role isn’t allowed to.'],
  };
  const guide = (k) => `<aside class="guide"><h3>${ic('sparkle', 16)} Try this</h3><ol>${GUIDE[k].map((x) => `<li>${x}</li>`).join('')}</ol></aside>`;

  function renderView() {
    const v = shell.view; const main = $('#view');
    document.querySelectorAll('.vtab').forEach((b) => { b.classList.toggle('on', b.dataset.v === v); b.setAttribute('aria-current', b.dataset.v === v ? 'page' : 'false'); });
    if (v === 'live') {
      main.innerHTML = `<div class="live-top"><p>${ic('split', 16)} <b>Live view.</b> Three apps on one shared database: act in one and the others update instantly.</p><div class="seg live-seg">${['customer', 'vendor', 'admin'].map((k) => `<button class="${shell.liveTab === k ? 'on' : ''}" data-sh="liveTab" data-k="${k}">${{ customer: 'Customer', vendor: 'Vendor', admin: 'Admin' }[k]}</button>`).join('')}</div></div>
        <div class="live show-${shell.liveTab}">${['customer', 'vendor', 'admin'].map((k) => `<section class="lane lane-${k}">${frameLabel(k)}<div data-slot="${k}"></div></section>`).join('')}</div>${guide('live')}`;
    } else if (['customer', 'vendor', 'admin'].includes(v)) {
      main.innerHTML = `<div class="single single-${v}"><section class="lane">${frameLabel(v)}<div data-slot="${v}"></div></section>${guide(v)}</div>`;
    } else if (v === 'database') main.innerHTML = dbView();
    else if (v === 'tests') main.innerHTML = testsView();
    placeHosts(); renderDialog();
  }
  function refreshLabels() { document.querySelectorAll('.lane .flabel').forEach((el) => { const k = el.parentNode.querySelector('[data-slot]'); if (k) el.outerHTML = frameLabel(k.dataset.slot); }); }

  /* ---------- database viewer ---------- */
  function cell(v) {
    if (v == null || v === '') return '<span class="nil">—</span>';
    if (typeof v === 'number' && v > 1e12 && v < 3e12) return U.dt(v);
    if (typeof v === 'boolean') return v ? 'true' : 'false';
    if (typeof v === 'string' && v.startsWith('data:image')) return '[photo]';
    if (typeof v === 'object') { const s = JSON.stringify(v); return esc(s.length > 70 ? s.slice(0, 70) + '…' : s); }
    const s = String(v); return esc(s.length > 60 ? s.slice(0, 60) + '…' : s);
  }
  function dbView() {
    const S = GB.store.S; const t = shell.db.table; const rows0 = S[t] || []; const f = shell.db.text.toLowerCase();
    const rows = (f ? rows0.filter((r) => JSON.stringify(r).toLowerCase().includes(f)) : rows0).slice().reverse();
    const hidden = ['pwHash', 'salt', 'verifyCode', 'resetCode', 'image'];
    const cols = [...new Set(rows0.slice(0, 50).flatMap((r) => Object.keys(r)))].filter((c) => !hidden.includes(c)).slice(0, 12);
    return `<div class="dbv"><aside class="dbl"><h2>${ic('db', 18)} Database</h2><p>${GB.TABLES.length} tables · one shared store for all three apps · version ${S.meta.version}</p><ul>${GB.TABLES.map((n) => `<li><button class="${n === t ? 'on' : ''}" data-sh="dbt" data-k="${n}"><b>${n}</b><i>${S[n].length}</i></button></li>`).join('')}</ul></aside>
      <section class="dbr"><div class="ph"><div><h1 class="mono">${t}</h1><p>${esc(GB.TABLE_INFO[t])}</p></div><button class="btn ghost" data-sh="dbcopy">${ic('copy', 16)} Copy table as JSON</button></div>
        <div class="searchbox">${ic('search', 16)}<input id="db-q" data-shi="dbq" value="${esc(shell.db.text)}" placeholder="Filter rows" aria-label="Filter rows"></div>
        <div class="tblwrap dbtbl"><table class="tbl"><thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows.slice(0, 60).map((r) => `<tr>${cols.map((c) => `<td>${cell(r[c])}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${cols.length || 1}">No rows</td></tr>`}</tbody></table></div>
        <p class="fine">Most recently added first · showing ${Math.min(60, rows.length)} of ${rows.length} rows${cols.length === 12 ? ' · first 12 columns' : ''}. Passwords are stored as salted hashes and never shown.</p>
        <h3 class="sec">System rules and where they’re enforced</h3><div class="rules">${RULES.map(([a, b], i) => `<div><b>${i + 1}. ${esc(a)}</b><span>${esc(b)}</span></div>`).join('')}</div></section></div>`;
  }

  /* ---------- test runner ---------- */
  function testsView() {
    const R = shell.tests.results; const done = Object.values(R); const passed = done.filter((r) => r.pass).length;
    return `<div class="tests"><div class="ph"><div><h1>Required test scenarios</h1><p>Each scenario drives the real backend through the same calls the apps make, and checks the result.</p></div><div class="btnrow"><label class="check"><input type="checkbox" data-shc="tlive" ${shell.tests.live ? 'checked' : ''}> <span>Run on live data (results show up in the apps)</span></label><button class="btn gold" data-sh="runall">${ic('play', 16)} Run all 10</button></div></div>
      ${done.length ? `<div class="alert ${passed === done.length ? 'good' : 'bad'}">${ic(passed === done.length ? 'checkCircle' : 'alert', 16)}<span><b>${passed} of ${done.length} passed.</b> ${shell.tests.live ? 'Ran on live data.' : 'Ran on a copy, so your demo data is unchanged.'}</span></div>` : ''}
      <ol class="tlist">${GB.scenarios.map((s) => { const r = R[s.id]; return `<li class="${r ? (r.pass ? 'pass' : 'fail') : ''}"><div class="t-head"><span class="t-n">${s.id}</span><span><b>${esc(s.title)}</b><small>${esc(s.who)}</small></span>${r ? (r.pass ? UI.chip('Passed · ' + r.steps.length + ' checks', 'good', 'check') : UI.chip('Failed', 'bad', 'x')) : ''}<button class="btn sm ghost" data-sh="run" data-k="${s.id}">${ic('play', 14)} Run</button></div>
        ${r ? `<ul class="steps">${r.steps.map((x) => `<li class="${x.ok ? 'ok' : 'no'}">${ic(x.ok ? 'check' : 'x', 15)}<span>${esc(x.label)}${x.detail ? `<small>${esc(x.detail)}</small>` : ''}</span></li>`).join('')}</ul>` : ''}</li>`; }).join('')}</ol></div>`;
  }
  function runTest(id) { const r = GB.runScenario(+id, shell.tests.live); shell.tests.results[id] = r; return r; }

  /* ---------- clock + dialogs ---------- */
  function renderClock() {
    const t = GB.clock.now(), sim = GB.store.S.meta.clock.mode === 'sim';
    $('#clock').innerHTML = `<button class="clockbtn" data-sh="clockmenu" aria-haspopup="true">${ic('clock', 16)}<span><b>${U.weekday(t)} ${U.time(t)}</b><small>${sim ? 'Simulated time' : 'Real time'}</small></span></button><button class="btn sm" data-sh="adv" data-k="15">+15 min</button>`;
  }
  function renderDialog() {
    let el = $('#shdlg'); if (!shell.dialog) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement('div'); el.id = 'shdlg'; document.body.appendChild(el); }
    if (shell.dialog === 'reset') el.innerHTML = `<div class="modal-layer fixed" data-sh="dlgx"><div class="modal" role="dialog" aria-modal="true" aria-label="Reset demo data"><div class="modal-head"><h3>Reset the demo data?</h3><button class="iconbtn" data-sh="dlgclose" aria-label="Close">${ic('x', 18)}</button></div><div class="modal-body"><p>Every order, ticket and change you made goes back to the original sample data. Logins in the three apps stay.</p><div class="btnrow"><button class="btn ghost" data-sh="dlgclose">Keep my data</button><button class="btn danger" data-sh="doreset">Reset data</button></div></div></div></div>`;
    if (shell.dialog === 'clock') { const d0 = U.startOfDay(GB.clock.now()); const at = (h, m) => d0 + (h * 60 + m) * 60000;
      el.innerHTML = `<div class="modal-layer fixed" data-sh="dlgx"><div class="modal" role="dialog" aria-modal="true" aria-label="Simulation clock"><div class="modal-head"><h3>Simulation clock</h3><button class="iconbtn" data-sh="dlgclose" aria-label="Close">${ic('x', 18)}</button></div><div class="modal-body"><p>Move time to show opening hours, cut-offs and expiring payment holds. Time keeps running from wherever you set it.</p><div class="clockgrid">${[[6, 0, 'Before opening'], [7, 30, 'Breakfast'], [11, 20, 'Lunch rush'], [14, 45, 'Silog Station closing'], [17, 45, 'After cut-off']].map(([h, m, l]) => `<button class="btn ghost" data-sh="setclock" data-k="${at(h, m)}"><b>${U.time(at(h, m))}</b><small>${l}</small></button>`).join('')}</div><div class="btnrow"><button class="btn ghost" data-sh="adv" data-k="60">+1 hour</button><button class="btn ghost" data-sh="adv" data-k="1440">Next day</button><button class="btn ghost" data-sh="real">Use real time</button></div></div></div></div>`; }
  }

  function onShellClick(e) {
    const t = e.target.closest('[data-sh]'); if (!t) return; const a = t.dataset.sh, k = t.dataset.k;
    if (a === 'dlgx' && e.target !== t) return;
    if (a === 'view') { location.hash = k; return; }
    if (a === 'liveTab') { shell.liveTab = k; const l = $('.live'); if (l) { l.className = 'live show-' + k; document.querySelectorAll('.live-seg button').forEach((b) => b.classList.toggle('on', b.dataset.k === k)); } return; }
    if (a === 'dbt') { shell.db.table = k; shell.db.text = ''; renderView(); return; }
    if (a === 'dbcopy') { try { navigator.clipboard.writeText(JSON.stringify(GB.store.S[shell.db.table].map((r) => { const x = Object.assign({}, r); delete x.pwHash; delete x.salt; delete x.image; return x; }), null, 2)).then(() => flash('Table copied as JSON.'), () => flash('Copy was blocked by the browser.')); } catch (er) { flash('Copy isn’t available here.'); } return; }
    if (a === 'run') { runTest(k); renderView(); return; }
    if (a === 'runall') { shell.tests.results = {}; GB.scenarios.forEach((s) => runTest(s.id)); renderView(); return; }
    if (a === 'reset') { shell.dialog = 'reset'; renderDialog(); return; }
    if (a === 'doreset') {
      shell.dialog = null;
      const done = () => { UI.instances.forEach((x) => { x.draft = {}; x.route = x.def.home; x.params = {}; x.stack = []; x.modal = null; x.seenNotif = null; if (x.userId && !GB.q.user(x.userId)) x.userId = null; }); shell.tests.results = {}; renderDialog(); renderView(); UI.renderAll(); flash('Demo data reset.'); };
      if (GB.demoReset) { flash('Resetting the server database…'); GB.demoReset(done); } // LAN demo: server resets itself + every laptop
      else { GB.store.reset(); done(); }
      return;
    }
    if (a === 'clockmenu') { shell.dialog = 'clock'; renderDialog(); return; }
    if (a === 'setclock') { GB.clock.set(+k); shell.dialog = null; renderDialog(); return; }
    if (a === 'adv') { GB.clock.advance(+k); if (shell.dialog) { shell.dialog = null; renderDialog(); } return; }
    if (a === 'real') { GB.clock.real(); shell.dialog = null; renderDialog(); return; }
    if (a === 'dlgclose' || a === 'dlgx') { shell.dialog = null; renderDialog(); }
  }
  function flash(msg) { const el = $('#flash'); el.textContent = msg; el.classList.add('on'); clearTimeout(flash.t); flash.t = setTimeout(() => el.classList.remove('on'), 2600); }

  function boot() {
    /* ?demo=1: full-screen single-app mode for the two-laptop demo — hides the
       simulator top bar and tips, keeps only the app whose hash is set (#customer or #vendor). */
    const demoQ = new URLSearchParams(location.search);
    shell.demo = demoQ.get('demo') === '1';
    if (shell.demo) {
      document.body.classList.add('demo');
      const h = location.hash.replace('#', '');
      if (VIEWS.includes(h) && h !== 'live') shell.view = h; else location.hash = '#customer';
    }
    try { GB.store.init(); } catch (e) { console.error(e); localStorage.removeItem('grubbell.state.v1'); GB.store.init(); }
    hosts = { customer: $('#host-customer'), vendor: $('#host-vendor'), admin: $('#host-admin') };
    let firstVisit = true; try { firstVisit = !localStorage.getItem('grubbell.sessions.v1'); } catch (e) { }
    const ids = GB.store.S.meta.ids; const start = { customer: ids.C.andrea, vendor: ids.VU.nena, admin: ids.A.carla };
    ['customer', 'vendor', 'admin'].forEach((k) => { const a = UI.mount(k, hosts[k], k); if (firstVisit && !a.userId) UI.login(a, start[k]); });
    document.addEventListener('click', onShellClick);
    document.addEventListener('input', (e) => { const t = e.target.closest('[data-shi]'); if (t && t.dataset.shi === 'dbq') { shell.db.text = t.value; renderView(); const i = $('#db-q'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } } });
    document.addEventListener('change', (e) => { const t = e.target.closest('[data-shc]'); if (t && t.dataset.shc === 'tlive') shell.tests.live = t.checked; });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && shell.dialog) { shell.dialog = null; renderDialog(); } });
    GB.store.on(() => { UI.renderAll(); renderClock(); refreshLabels(); if (shell.view === 'database') { const y = ($('.dbtbl') || {}).scrollTop; renderView(); if ($('.dbtbl') && y) $('.dbtbl').scrollTop = y; } });
    const route = () => { const h = location.hash.replace('#', ''); shell.view = VIEWS.includes(h) ? h : 'live'; renderView(); };
    if (shell.demo) { // LAN demo sync: reset button resets the server + all laptops
      GB.demoReset = (done) => { try { const s = GB.syncSocket; if (s && s.connected) s.emit('reset', {}, (ack) => { flash(ack && ack.ok ? 'Server database reset — all laptops updated.' : 'Reset failed: server refused.'); done(); }); else { GB.store.reset(); done(); } } catch (e) { GB.store.reset(); done(); } };
    }
    window.addEventListener('hashchange', route); route(); renderClock();
    setInterval(() => { GB.store.tick(); renderClock(); }, 10000);
    setInterval(() => UI.renderAll(), 45000);
    $('#storage-note').textContent = GB.store.storageOk ? (GB.store.liveSync ? 'Saved in this browser · open another tab to see live sync' : 'Saved in this browser') : 'Browser storage is off, so data resets on reload';
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})(window);
