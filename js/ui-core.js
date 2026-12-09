/* GrubBell — tiny UI framework shared by the three interfaces.
   Each interface is an "app instance" with its own login, route, modal and toast; all of them read the one shared store. */
(function (G) {
  const GB = G.GB, U = GB.util, UI = (GB.ui = {});
  const SKEY = 'grubbell.sessions.v1';
  UI.defs = {}; UI.instances = [];
  const loadSessions = () => { try { return JSON.parse(localStorage.getItem(SKEY) || '{}'); } catch (e) { return {}; } };
  const saveSessions = () => { try { const o = {}; UI.instances.forEach((a) => (o[a.key] = { userId: a.userId, route: a.route, params: a.params })); localStorage.setItem(SKEY, JSON.stringify(o)); } catch (e) { } };

  UI.define = (name, def) => (UI.defs[name] = def);
  UI.mount = (name, el, key) => {
    const def = UI.defs[name]; const saved = loadSessions()[key] || {};
    const app = { name, key, def, el, userId: saved.userId || null, route: saved.route || def.home, params: saved.params || {}, stack: [], modal: null, toast: null, draft: {}, seenNotif: null, err: null };
    if (app.userId && !GB.q.user(app.userId)) app.userId = null;
    UI.instances.push(app);
    el.addEventListener('click', (e) => onEvt(app, e, 'click'));
    el.addEventListener('submit', (e) => onEvt(app, e, 'submit'));
    el.addEventListener('input', (e) => onEvt(app, e, 'input'));
    el.addEventListener('change', (e) => onEvt(app, e, 'change'));
    el.addEventListener('keydown', (e) => { if (e.key === 'Escape' && app.modal) { app.modal = null; UI.render(app); } });
    UI.render(app); return app;
  };
  UI.unmountAll = () => { UI.instances.forEach((a) => (a.el.innerHTML = '')); UI.instances = []; };

  function onEvt(app, e, kind) {
    if (kind === 'submit') { const f = e.target.closest('form[data-f]'); if (!f) return; e.preventDefault(); const h = app.def.forms[f.dataset.f]; if (h) h(app, formData(f), f); return; }
    if (kind === 'input') { const t = e.target.closest('[data-i]'); if (t && app.def.inputs && app.def.inputs[t.dataset.i]) app.def.inputs[t.dataset.i](app, t.value, t); return; }
    if (kind === 'change') { const t = e.target.closest('[data-c]'); if (t && app.def.changes && app.def.changes[t.dataset.c]) app.def.changes[t.dataset.c](app, t.type === 'checkbox' ? t.checked : t.value, t, e); return; }
    const t = e.target.closest('[data-a]'); if (!t || !app.el.contains(t)) return;
    if (t.tagName === 'A') e.preventDefault();
    const a = t.dataset.a;
    if (a === 'close') { app.modal = null; return UI.render(app); }
    if (a === 'backdrop') { if (e.target === t) { app.modal = null; UI.render(app); } return; }
    if (a === 'go') return UI.go(app, t.dataset.r, t.dataset.id ? { id: t.dataset.id, tab: t.dataset.tab } : t.dataset.tab ? { tab: t.dataset.tab } : {});
    if (a === 'back') return UI.back(app);
    if (a === 'dismissToast') { app.toast = null; return UI.render(app); }
    if (a === 'openNotif') return UI.openNotif(app, t.dataset.id);
    if (a === 'readAll') { try { GB.api.markNotifs(UI.actor(app), 'all'); } catch (er) { } return UI.render(app); }
    if (a === 'logout') { app.userId = null; app.route = app.def.home; app.params = {}; app.stack = []; app.modal = null; saveSessions(); return UI.render(app); }
    const h = app.def.actions[a]; if (h) h(app, t.dataset, t, e);
  }
  function formData(f) {
    const o = {}; new FormData(f).forEach((v, k) => { if (k.endsWith('[]')) { const kk = k.slice(0, -2); (o[kk] = o[kk] || []).push(v); } else o[k] = v; });
    f.querySelectorAll('input[type=checkbox][name]:not([name$="[]"])').forEach((c) => (o[c.name] = c.checked)); return o;
  }

  UI.go = (app, route, params = {}) => { app.stack.push({ route: app.route, params: app.params }); if (app.stack.length > 30) app.stack.shift(); app.route = route; app.params = params; app.modal = null; app.err = null; app.resetScroll = true; saveSessions(); UI.render(app); };
  UI.back = (app) => { const p = app.stack.pop(); if (p) { app.route = p.route; app.params = p.params; } else { app.route = app.def.home; app.params = {}; } app.modal = null; app.resetScroll = true; saveSessions(); UI.render(app); };
  UI.login = (app, userId) => { app.userId = userId; app.route = app.def.home; app.params = {}; app.stack = []; app.seenNotif = null; saveSessions(); UI.render(app); };
  UI.actor = (app) => ({ id: app.userId });
  UI.me = (app) => GB.q.user(app.userId);
  UI.toast = (app, msg, tone = 'good', title) => { app.toast = { msg, tone, title, id: Math.random() }; const id = app.toast.id; UI.render(app); setTimeout(() => { if (app.toast && app.toast.id === id) { app.toast = null; UI.render(app); } }, tone === 'bad' ? 5200 : 3600); };
  UI.modal = (app, kind, data = {}) => { app.modal = { kind, data }; UI.render(app); };
  UI.closeModal = (app) => { app.modal = null; UI.render(app); };
  /* Run an API call; show the system's own message if it refuses. */
  UI.act = (app, fn, okMsg, opts = {}) => {
    try { const r = fn(); if (opts.close !== false) app.modal = null; if (okMsg) UI.toast(app, typeof okMsg === 'function' ? okMsg(r) : okMsg, 'good'); else UI.render(app); return r; }
    catch (e) { if (!(e instanceof GB.GBError)) console.error(e); if (opts.inline) { app.err = e.message; UI.render(app); } else UI.toast(app, e.message, 'bad', 'Not done'); return undefined; }
  };

  /* ---------- render with focus + scroll preservation ---------- */
  UI.render = (app) => {
    if (!app.el.isConnected) return;
    const act = document.activeElement; let focus = null;
    if (act && app.el.contains(act) && act.id) focus = { id: act.id, s: act.selectionStart, e: act.selectionEnd };
    const scrolls = {}; app.el.querySelectorAll('[data-scroll]').forEach((s) => (scrolls[s.dataset.scroll] = s.scrollTop));
    let html; try { html = app.def.render(app); } catch (e) { console.error(e); html = `<div class="crash">${U.icon('alert', 28)}<b>Something went wrong showing this screen.</b><p>${U.esc(e.message)}</p><button class="btn" data-a="logout">Start over</button></div>`; }
    app.el.innerHTML = html;
    app.el.querySelectorAll('[data-scroll]').forEach((s) => { if (app.resetScroll && s.dataset.scroll === 'main') s.scrollTop = 0; else if (scrolls[s.dataset.scroll] != null) s.scrollTop = scrolls[s.dataset.scroll]; });
    app.resetScroll = false;
    if (focus) { const f = document.getElementById(focus.id); if (f) { f.focus({ preventScroll: true }); try { if (focus.s != null) f.setSelectionRange(focus.s, focus.e); } catch (e) { } } }
    else if (app.modal) { const f = app.el.querySelector('.modal [autofocus]'); if (f) f.focus({ preventScroll: true }); }
  };
  UI.renderAll = () => UI.instances.forEach((a) => { checkNotifs(a); UI.render(a); });

  /* New notifications for the logged-in user pop up as a toast (the "bell"). */
  function checkNotifs(app) {
    if (!app.userId) return; const list = GB.q.notifs(app.userId); const top = list[0];
    if (app.seenNotif == null) { app.seenNotif = top ? top.id : ''; return; }
    if (top && top.id !== app.seenNotif && !top.read) {
      const fresh = []; for (const n of list) { if (n.id === app.seenNotif) break; if (!n.read) fresh.push(n); }
      app.seenNotif = top.id; if (fresh.length) { app.toast = { msg: fresh[0].body, title: fresh[0].title, tone: fresh[0].kind === 'bad' ? 'bad' : 'ding', id: Math.random(), ding: true }; const id = app.toast.id; setTimeout(() => { if (app.toast && app.toast.id === id) { app.toast = null; UI.render(app); } }, 4200); }
    } else if (top) app.seenNotif = top.id;
  }

  /* ---------- shared bits of markup ---------- */
  const TONE = { good: 'good', done: 'done', bad: 'bad', warn: 'warn', info: 'info', warm: 'warm', muted: 'muted' };
  UI.chip = (text, tone = 'muted', ic) => `<span class="chip ${TONE[tone] || tone}">${ic ? U.icon(ic, 13) : ''}${U.esc(text)}</span>`;
  UI.ostatus = (o) => { const s = GB.ORDER_STATUS[o.status]; return UI.chip(s.label, s.tone) + (o.delayed && ['received', 'preparing'].includes(o.status) ? UI.chip('Delayed', 'warn', 'clock') : ''); };
  const PT = { unpaid: 'warn', pending: 'warn', paid: 'good', failed: 'bad', void: 'muted', refund_pending: 'warn', partially_refunded: 'info', refunded: 'info' };
  UI.pstatus = (p) => UI.chip(GB.PAY_STATUS[p.status], PT[p.status]);
  const RT = { requested: 'warn', under_review: 'info', info_requested: 'warn', approved: 'good', processing: 'warm', refunded: 'done', rejected: 'bad' };
  UI.rstatus = (r) => UI.chip(GB.REFUND_STATUS[r.status], RT[r.status]);
  const TT = { submitted: 'warn', under_review: 'info', awaiting_customer: 'warn', awaiting_vendor: 'warm', approved: 'good', rejected: 'bad', resolved: 'done', closed: 'muted' };
  UI.tstatus = (t) => UI.chip(GB.TICKET_STATUS[t.status], TT[t.status]);
  const AT = { pending: 'warn', under_review: 'info', info_required: 'warm', approved: 'good', rejected: 'bad' };
  UI.astatus = (a) => UI.chip(GB.APP_STATUS[a.status], AT[a.status]);
  UI.vstatus = (v) => UI.chip({ approved: 'Active', suspended: 'Suspended', pending: 'Pending approval', rejected: 'Rejected', deactivated: 'Deactivated' }[v.status], { approved: 'good', suspended: 'bad', pending: 'warn', rejected: 'muted', deactivated: 'muted' }[v.status]);
  UI.methodIcon = (m) => ({ cash: 'cash', gcash: 'wallet', maya: 'wallet', bank: 'bank' }[m] || 'wallet');
  UI.empty = (ic, title, text, btn) => `<div class="empty">${U.icon(ic, 30)}<b>${U.esc(title)}</b>${text ? `<p>${U.esc(text)}</p>` : ''}${btn || ''}</div>`;
  UI.stars = (n, size = 14) => `<span class="stars" aria-label="${n} out of 5">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= Math.round(n) ? 'on' : ''}">${U.icon('star', size)}</i>`).join('')}</span>`;
  UI.avatar = (name, cls = '') => `<span class="avatar ${cls}">${U.esc(U.initials(name))}</span>`;
  UI.foodPic = (p, cls = '') => p && p.image ? `<span class="pic ${cls}"><img src="${p.image}" alt=""></span>` : `<span class="pic ${cls}" style="--h:${p ? p.art.hue : 20}">${U.foodArt(p ? p.art.kind : 'rice', p ? p.art.hue : 20)}</span>`;
  UI.price = (p) => { const pr = GB.q.priceOf(p); return pr.original ? `<span class="price"><b>${U.money(pr.unit)}</b> <s>${U.money(pr.original)}</s></span>` : `<span class="price"><b>${U.money(pr.unit)}</b></span>`; };
  UI.toastHtml = (app) => app.toast ? `<div class="toast ${app.toast.tone}${app.toast.ding ? ' ding' : ''}" role="status">${U.icon(app.toast.ding ? 'bell' : app.toast.tone === 'bad' || app.toast.tone === 'warn' ? 'alert' : 'checkCircle', 18)}<div>${app.toast.title ? `<b>${U.esc(app.toast.title)}</b>` : ''}<span>${U.esc(app.toast.msg)}</span></div><button class="x" data-a="dismissToast" aria-label="Dismiss">${U.icon('x', 14)}</button></div>` : '';
  UI.modalHtml = (app) => { if (!app.modal) return ''; const f = app.def.modals[app.modal.kind]; if (!f) return ''; const m = f(app, app.modal.data); return `<div class="modal-layer" data-a="backdrop"><div class="modal ${m.cls || ''}" role="dialog" aria-modal="true" aria-label="${U.esc(m.title)}"><div class="modal-head"><h3>${U.esc(m.title)}</h3><button class="iconbtn" data-a="close" aria-label="Close">${U.icon('x', 18)}</button></div><div class="modal-body">${m.body}</div></div></div>`; };
  UI.field = (label, inner, hint) => `<label class="field"><span>${label}</span>${inner}${hint ? `<small>${hint}</small>` : ''}</label>`;
  UI.input = (name, value = '', attrs = '') => `<input name="${name}" value="${U.esc(value)}" ${attrs}>`;
  UI.select = (name, opts, value, attrs = '') => `<select name="${name}" ${attrs}>${opts.map(([v, l]) => `<option value="${U.esc(v)}" ${String(v) === String(value) ? 'selected' : ''}>${U.esc(l)}</option>`).join('')}</select>`;
  UI.err = (app) => app.err ? `<div class="alert bad">${U.icon('alert', 16)}<span>${U.esc(app.err)}</span></div>` : '';
  UI.kv = (rows) => `<dl class="kv">${rows.filter(Boolean).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
  UI.bars = (rows, fmt = (x) => x) => { const max = Math.max(1, ...rows.map((r) => r.v)); return `<div class="bars">${rows.map((r) => `<div class="bar-row"><span class="bl">${U.esc(r.l)}</span><span class="bt"><i style="width:${(r.v / max) * 100}%" class="${r.hi ? 'hi' : ''}"></i></span><span class="bv">${fmt(r.v)}</span></div>`).join('')}</div>`; };
  UI.timeline = (history) => `<ol class="hist">${history.map((h) => { const u = GB.q.user(h.by); return `<li><b>${U.esc((GB.ORDER_STATUS[h.status] || { label: h.status === 'placed' ? 'Order Placed' : h.status }).label)}</b><span>${U.dt(h.at)}${u ? ' · ' + U.esc(u.name) : ''}${h.note ? ' · ' + U.esc(h.note) : ''}</span></li>`; }).join('')}</ol>`;
  UI.notifList = (app, list) => list.length ? `<ul class="notifs">${list.map((n) => `<li class="${n.read ? '' : 'unread'} k-${n.kind}"><button data-a="openNotif" data-id="${n.id}">${U.icon({ new: 'bell', ready: 'serviceBell', good: 'checkCircle', bad: 'alert', warn: 'alert', promo: 'tag' }[n.kind] || 'info', 18)}<span><b>${U.esc(n.title)}</b><span>${U.esc(n.body)}</span><small>${U.ago(n.at, GB.clock.now())}</small></span></button></li>`).join('')}</ul>` : UI.empty('bell', 'No notifications yet', 'Order updates and replies will show up here.');
  UI.openNotif = (app, id) => {
    const n = GB.store.S.notifications.find((x) => x.id === id); if (!n) return;
    try { GB.api.markNotifs(UI.actor(app), id); } catch (e) { }
    if (n.link && n.link.app === app.name) UI.go(app, n.link.route, n.link.id ? { id: n.link.id } : {}); else UI.render(app);
  };
  UI.demoChips = (list) => `<div class="demo-acc"><span>Sample accounts · password <code>demo1234</code></span><div>${list.map((u) => `<button type="button" class="dchip" data-a="demo" data-id="${u.id}">${UI.avatar(u.name)}<span><b>${U.esc(u.name)}</b><small>${U.esc(u.label)}</small></span></button>`).join('')}</div></div>`;
  UI.copy = (text, app) => { try { navigator.clipboard.writeText(text).then(() => UI.toast(app, 'Copied to the clipboard.'), () => UI.toast(app, 'Copy was blocked by the browser. Select the text and copy it instead.', 'bad')); } catch (e) { UI.toast(app, 'Copy isn’t available here.', 'bad'); } };
  /* Read an uploaded photo and shrink it to a small JPEG so it fits in browser storage. */
  UI.readImage = (file, cb) => {
    if (!file || !/^image\//.test(file.type)) return cb(null, 'Choose an image file (JPG, PNG or WebP).');
    const fr = new FileReader(); fr.onload = () => { const img = new Image(); img.onload = () => { const s = 320 / Math.max(img.width, img.height); const c = document.createElement('canvas'); c.width = Math.round(img.width * Math.min(1, s)); c.height = Math.round(img.height * Math.min(1, s)); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); cb(c.toDataURL('image/jpeg', 0.72)); }; img.onerror = () => cb(null, 'That image could not be read.'); img.src = fr.result; }; fr.readAsDataURL(file);
  };
})(window);
