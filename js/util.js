/* GrubBell — shared utilities, icons and illustrations (runs in browser and Node) */
(function (G) {
  const GB = (G.GB = G.GB || {});
  const U = (GB.util = {});

  U.esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  U.money = (n) => '₱' + (Math.round((+n || 0) * 100) / 100).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  U.money0 = (n) => '₱' + Math.round(+n || 0).toLocaleString('en-PH');
  U.round2 = (n) => Math.round((+n || 0) * 100) / 100;
  U.pad = (n, w = 2) => String(n).padStart(w, '0');
  U.dayKey = (ms) => { const d = new Date(ms); return d.getFullYear() + '-' + U.pad(d.getMonth() + 1) + '-' + U.pad(d.getDate()); };
  U.startOfDay = (ms) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };
  U.minOfDay = (ms) => { const d = new Date(ms); return d.getHours() * 60 + d.getMinutes(); };
  U.parseHM = (s) => { const [h, m] = String(s || '0:0').split(':').map(Number); return h * 60 + (m || 0); };
  U.hmStr = (mins) => U.pad(Math.floor(mins / 60)) + ':' + U.pad(mins % 60);
  U.atMin = (dayMs, mins) => U.startOfDay(dayMs) + mins * 60000;
  U.time = (ms) => new Date(ms).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' });
  U.date = (ms) => new Date(ms).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
  U.dateShort = (ms) => new Date(ms).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });
  U.weekday = (ms) => new Date(ms).toLocaleDateString('en-PH', { weekday: 'short' });
  U.dt = (ms) => U.dateShort(ms) + ', ' + U.time(ms);
  U.ago = (ms, now) => {
    const s = Math.round((now - ms) / 1000);
    if (s < 45) return 'just now';
    const m = Math.round(s / 60); if (m < 60) return m + ' min ago';
    const h = Math.round(m / 60); if (h < 24) return h + (h === 1 ? ' hr ago' : ' hrs ago');
    const d = Math.round(h / 24); return d === 1 ? 'yesterday' : d + ' days ago';
  };
  U.clone = (o) => JSON.parse(JSON.stringify(o));
  U.sum = (arr, f) => arr.reduce((a, x) => a + (f ? f(x) : x), 0);
  U.by = (k, dir = 1) => (a, b) => (a[k] > b[k] ? dir : a[k] < b[k] ? -dir : 0);
  U.rng = (seed) => { let s = seed % 2147483647; if (s <= 0) s += 2147483646; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
  // Prototype-only password hashing (FNV-1a, salted, iterated). Not production-grade; real systems use bcrypt/argon2 on a server.
  U.demoHash = (pw, salt) => {
    let h = 0x811c9dc5, out = '';
    for (let r = 0; r < 4; r++) {
      const str = salt + '|' + pw + '|' + r + out;
      for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
      out += h.toString(16).padStart(8, '0');
    }
    return out;
  };
  U.code = (rand, len = 6) => { let s = ''; for (let i = 0; i < len; i++) s += Math.floor(rand() * 10); return s; };
  U.firstName = (name) => { const w = String(name || '').split(/\s+/).filter(Boolean); return (/^(prof|dr|engr|atty)\.?$/i.test(w[0] || '') ? w[1] : w[0]) || ''; };
  U.initials = (name) => String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

  /* ---------- icons (24px line icons, drawn for GrubBell) ---------- */
  const P = {
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    bag: '<path d="M5.5 7.5h13l-1 12.5h-11l-1-12.5Z"/><path d="M9 7.5a3 3 0 0 1 6 0"/>',
    receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
    chat: '<path d="M4 5h16v11H9l-5 4V5Z"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
    bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4l2-2Z"/><path d="M10 21h4"/>',
    store: '<path d="M4 9 5.5 4h13L20 9"/><path d="M4 9h16v1.5a3 3 0 0 1-5.4 1.8 3 3 0 0 1-5.2 0A3 3 0 0 1 4 10.5V9Z"/><path d="M5.5 13v8h13v-8"/><path d="M10 21v-4h4v4"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    checkCircle: '<circle cx="12" cy="12" r="9"/><path d="m8 12.5 3 3 5-6"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    flame: '<path d="M12 3c1 3.2 5 5 5 10a5 5 0 0 1-10 0c0-2.2 1-3.6 2-4.6.3 1.8 1.2 2.8 2 3.1 0-3-1-5.2 1-8.5Z"/>',
    serviceBell: '<path d="M3.5 18.5h17"/><path d="M5 18.5a7 7 0 0 1 14 0"/><path d="M12 11.5V9"/><path d="M10 9h4"/>',
    bagCheck: '<path d="M5.5 7.5h13l-1 12.5h-11l-1-12.5Z"/><path d="M9 7.5a3 3 0 0 1 6 0"/><path d="m9.5 13.5 2 2 3.5-4"/>',
    cash: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6.5 9.5h.01M17.5 14.5h.01"/>',
    wallet: '<path d="M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4V7Z"/><path d="M4 7l10-3v3"/><path d="M16 13.5h.01"/>',
    bank: '<path d="M3 10 12 4l9 6"/><path d="M5.5 10v8M10 10v8M14 10v8M18.5 10v8"/><path d="M3 20.5h18"/>',
    star: '<path d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8 6.6 19.7l1.1-6.1L3.2 9.4l6.1-.8L12 3Z"/>',
    heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z"/>',
    refresh: '<path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v5h-5"/>',
    alert: '<path d="M12 3.5 2.5 20h19L12 3.5Z"/><path d="M12 10v4.5M12 17.5h.01"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>',
    chart: '<path d="M4 20V11M10 20V5M16 20v-7M2.5 20.5h19"/>',
    shield: '<path d="M12 3 4.5 6v6c0 4.4 3.2 7.6 7.5 9 4.3-1.4 7.5-4.6 7.5-9V6L12 3Z"/>',
    sliders: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
    db: '<ellipse cx="12" cy="5.5" rx="8" ry="3"/><path d="M4 5.5v13c0 1.7 3.6 3 8 3s8-1.3 8-3v-13"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
    list: '<path d="M8.5 6H21M8.5 12H21M8.5 18H21M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
    trash: '<path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/>',
    back: '<path d="M19 12H5M11 18l-6-6 6-6"/>',
    chev: '<path d="m9 6 6 6-6 6"/>',
    logout: '<path d="M9.5 21H5V3h4.5"/><path d="m15.5 16.5 4.5-4.5-4.5-4.5M20 12H9.5"/>',
    box: '<path d="M3.5 7.5 12 3.5l8.5 4v9L12 20.5l-8.5-4v-9Z"/><path d="m3.5 7.5 8.5 4 8.5-4M12 11.5v9"/>',
    tag: '<path d="M3.5 12.5V3.5h9l8 8-9 9-8-8Z"/><circle cx="8" cy="8" r="1.5"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c1-3.5 3.5-5 6.5-5s5.5 1.5 6.5 5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 15c2 .6 3.2 2.2 3.8 5"/>',
    file: '<path d="M6 3h8l4 4v14H6V3Z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
    play: '<path d="M7 4.5v15l12.5-7.5L7 4.5Z"/>',
    lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
    gift: '<rect x="3.5" y="8.5" width="17" height="4" rx="1"/><path d="M5 12.5v8h14v-8M12 8.5v12"/><path d="M12 8.5C10 4 6.5 5 7.5 7.5c.6 1.3 4.5 1 4.5 1Zm0 0c2-4.5 5.5-3.5 4.5-1-.6 1.3-4.5 1-4.5 1Z"/>',
    leaf: '<path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14Z"/><path d="M5 19 13 11"/>',
    send: '<path d="M4 12 20.5 4l-6 16.5-3.2-7.3L4 12Z"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>',
    ban: '<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>',
    timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9.5 2.5h5"/>',
    split: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M15 4v16"/>',
    phone: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
    tablet: '<rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M11 18h2"/>',
    monitor: '<rect x="2.5" y="4" width="19" height="12.5" rx="2"/><path d="M8.5 20.5h7M12 16.5v4"/>',
    flask: '<path d="M9.5 3h5M10.5 3v6L5 19a1.5 1.5 0 0 0 1.3 2h11.4A1.5 1.5 0 0 0 19 19l-5.5-10V3"/><path d="M7.5 15h9"/>',
    upload: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v4h16v-4"/>',
    ticket: '<path d="M3.5 7.5h17v3a2 2 0 0 0 0 4v3h-17v-3a2 2 0 0 0 0-4v-3Z"/><path d="M14 7.5v10" stroke-dasharray="2 2"/>',
    hash: '<path d="M5 9h15M4 15h15M10 3.5 8 20.5M16 3.5l-2 17"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    qr: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><path d="M14 14h2v2h-2zM18 18h2v2h-2zM14 18h2M18 14h2"/>',
    sparkle: '<path d="M12 3c.8 4.2 3.8 7.2 8 8-4.2.8-7.2 3.8-8 8-.8-4.2-3.8-7.2-8-8 4.2-.8 7.2-3.8 8-8Z"/>',
    filter: '<path d="M4 5h16l-6 7.5V19l-4 1.5v-8L4 5Z"/>',
    pause: '<path d="M8.5 5v14M15.5 5v14"/>',
  };
  U.icon = (name, size = 20, extra = '') =>
    `<svg class="ic ${extra}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || P.info}</svg>`;

  /* ---------- logo: a counter service bell whose knob is a fork ---------- */
  U.logo = (size = 34) => `<svg width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true">
    <rect x="8" y="46" width="48" height="9" rx="4.5" fill="#2A1E16"/>
    <path d="M12 46a20 20 0 0 1 40 0Z" fill="#FFC531"/>
    <path d="M12 46a20 20 0 0 1 40 0h-6a16 16 0 0 0-28 0Z" fill="#F2A900"/>
    <path d="M20 37a13 13 0 0 1 8-8" stroke="#FFE7A3" stroke-width="3.5" stroke-linecap="round" fill="none"/>
    <path d="M32 26V18" stroke="#2A1E16" stroke-width="3.5" stroke-linecap="round"/>
    <path d="M26.5 9v5.5a5.5 5.5 0 0 0 11 0V9M32 9v7" stroke="#2A1E16" stroke-width="3" stroke-linecap="round" fill="none"/>
  </svg>`;

  /* ---------- food illustrations (flat, lit from top-left) ---------- */
  const art = {
    plate: (c) => `<ellipse cx="50" cy="72" rx="40" ry="10" fill="#000" opacity=".08"/><ellipse cx="50" cy="62" rx="40" ry="16" fill="#fff"/><ellipse cx="50" cy="60" rx="30" ry="11" fill="#F4EFE6"/>`,
    bowl: (c) => `<ellipse cx="50" cy="80" rx="34" ry="7" fill="#000" opacity=".08"/><path d="M14 50h72c0 18-16 30-36 30S14 68 14 50Z" fill="${c}"/><path d="M14 50h72c0 4-1 8-3 11H17c-2-3-3-7-3-11Z" fill="#fff" opacity=".18"/><ellipse cx="50" cy="50" rx="36" ry="9" fill="#F7F1E7"/>`,
  };
  const kinds = {
    rice: (h) => art.bowl(`hsl(${h},55%,42%)`) + `<ellipse cx="42" cy="47" rx="18" ry="8" fill="#fff"/><circle cx="35" cy="44" r="2" fill="#F0E9DC"/><circle cx="45" cy="42" r="2" fill="#F0E9DC"/><path d="M56 40c6-3 14-1 16 4 1 4-5 7-11 6-6-1-9-7-5-10Z" fill="hsl(${h},55%,30%)"/><path d="M60 41c3-1 7 0 8 2" stroke="hsl(${h},50%,55%)" stroke-width="2" fill="none" stroke-linecap="round"/><circle cx="66" cy="48" r="2.5" fill="#6BA548"/>`,
    soup: (h) => art.bowl(`hsl(${h},50%,40%)`) + `<ellipse cx="50" cy="50" rx="32" ry="7.5" fill="hsl(${h},65%,62%)"/><ellipse cx="40" cy="48" rx="7" ry="3" fill="#6BA548"/><circle cx="58" cy="50" r="4" fill="#E8543A"/><ellipse cx="66" cy="47" rx="6" ry="2.5" fill="#F2D6B0"/><path d="M38 34c-3-4 3-6 0-10M50 32c-3-4 3-6 0-10M62 34c-3-4 3-6 0-10" stroke="#C9BBA6" stroke-width="2" fill="none" stroke-linecap="round"/>`,
    silog: (h) => art.plate() + `<ellipse cx="36" cy="58" rx="15" ry="7" fill="#fff"/><path d="M24 56c3-5 20-5 24 0" stroke="#EEE5D6" stroke-width="2" fill="none"/><ellipse cx="62" cy="62" rx="12" ry="6" fill="#FFFDF7"/><circle cx="62" cy="61" r="4.5" fill="#FFB000"/><circle cx="60.5" cy="59.5" r="1.4" fill="#FFE08A"/><path d="M44 66c6-4 18-4 22 1-4 4-16 5-22-1Z" fill="hsl(${h},55%,32%)"/>`,
    noodle: (h) => art.bowl(`hsl(${h},55%,40%)`) + `<path d="M24 49c6-4 10 4 16 0s10 4 16 0 10 4 16 0" stroke="#E7B65A" stroke-width="3.2" fill="none" stroke-linecap="round"/><path d="M26 46c6-4 10 4 16 0s10 4 16 0 10 4 14 0" stroke="#F3C877" stroke-width="2.6" fill="none" stroke-linecap="round"/><circle cx="40" cy="44" r="3" fill="#6BA548"/><rect x="56" y="42" width="8" height="4" rx="2" fill="#E8543A"/>`,
    drink: (h) => `<ellipse cx="50" cy="84" rx="20" ry="5" fill="#000" opacity=".08"/><path d="M33 30h34l-4 52H37Z" fill="hsl(${h},70%,58%)"/><path d="M33 30h34l-1 10H34Z" fill="#fff" opacity=".55"/><rect x="38" y="46" width="9" height="9" rx="2" fill="#fff" opacity=".6"/><rect x="51" y="54" width="8" height="8" rx="2" fill="#fff" opacity=".5"/><path d="M37 34 35 80" stroke="#fff" stroke-width="2.5" opacity=".45"/><path d="M56 30 64 10" stroke="#2A1E16" stroke-width="3.5" stroke-linecap="round"/>`,
    coffee: (h) => `<ellipse cx="48" cy="80" rx="26" ry="6" fill="#000" opacity=".08"/><path d="M28 40h40v26a14 14 0 0 1-14 14H42a14 14 0 0 1-14-14Z" fill="#fff"/><path d="M68 46h4a8 8 0 0 1 0 16h-5" stroke="#fff" stroke-width="5" fill="none"/><ellipse cx="48" cy="40" rx="20" ry="5" fill="hsl(${h},45%,28%)"/><path d="M28 40h40v6H28Z" fill="#000" opacity=".04"/><path d="M40 30c-3-4 3-6 0-10M50 28c-3-4 3-6 0-10M60 30c-3-4 3-6 0-10" stroke="#C9BBA6" stroke-width="2" fill="none" stroke-linecap="round"/>`,
    bread: (h) => art.plate() + `<ellipse cx="38" cy="54" rx="13" ry="9" fill="hsl(${h},62%,52%)"/><ellipse cx="36" cy="51" rx="8" ry="4" fill="hsl(${h},70%,66%)"/><ellipse cx="60" cy="55" rx="13" ry="9" fill="hsl(${h},62%,48%)"/><ellipse cx="58" cy="52" rx="8" ry="4" fill="hsl(${h},70%,64%)"/><ellipse cx="49" cy="64" rx="13" ry="8" fill="hsl(${h},60%,45%)"/><ellipse cx="47" cy="61" rx="8" ry="3.5" fill="hsl(${h},70%,62%)"/>`,
    dessert: (h) => `<ellipse cx="50" cy="84" rx="20" ry="5" fill="#000" opacity=".08"/><path d="M30 40h40l-6 40H36Z" fill="#fff" opacity=".9"/><path d="M33 62h34l-3 18H36Z" fill="hsl(${h},60%,62%)"/><path d="M32 52h36l-1 10H33Z" fill="#E9D8F4"/><path d="M31 44h38l-1 8H32Z" fill="#FFF4D6"/><circle cx="50" cy="38" r="10" fill="hsl(${(h + 260) % 360},45%,55%)"/><circle cx="46" cy="35" r="3" fill="#fff" opacity=".5"/><circle cx="62" cy="40" r="4" fill="#FFB000"/>`,
    salad: (h) => art.bowl(`hsl(${h},45%,45%)`) + `<circle cx="34" cy="46" r="8" fill="#6BA548"/><circle cx="46" cy="42" r="9" fill="#86C05A"/><circle cx="60" cy="44" r="8" fill="#5A9A3C"/><circle cx="68" cy="48" r="5" fill="#E8543A"/><circle cx="40" cy="50" r="4" fill="#E8543A"/><ellipse cx="54" cy="51" rx="6" ry="3" fill="#FFE08A"/>`,
    snack: (h) => art.plate() + `<g transform="rotate(-18 50 58)"><rect x="24" y="50" width="52" height="12" rx="6" fill="hsl(${h},70%,48%)"/><path d="M30 53h40" stroke="hsl(${h},80%,66%)" stroke-width="2.5" stroke-linecap="round"/><path d="M34 59h32" stroke="hsl(${h},60%,38%)" stroke-width="2" stroke-linecap="round"/></g><g transform="rotate(10 52 66)"><rect x="30" y="62" width="44" height="10" rx="5" fill="hsl(${h},70%,44%)"/><path d="M36 65h32" stroke="hsl(${h},80%,62%)" stroke-width="2" stroke-linecap="round"/></g>`,
    sandwich: (h) => art.plate() + `<path d="M26 58c0-10 48-10 48 0Z" fill="hsl(${h},60%,52%)"/><rect x="25" y="57" width="50" height="5" rx="2.5" fill="#86C05A"/><rect x="26" y="61" width="48" height="4" rx="2" fill="#F2A6A0"/><rect x="26" y="64" width="48" height="4" rx="2" fill="#FFD25E"/><path d="M26 67h48c0 4-6 6-24 6s-24-2-24-6Z" fill="hsl(${h},60%,48%)"/>`,
    combo: (h) => `<g transform="translate(-10 6) scale(.9)">${kinds.rice(h)}</g><g transform="translate(46 8) scale(.62)">${kinds.drink((h + 140) % 360)}</g>`,
  };
  U.foodKinds = Object.keys(kinds);
  U.foodArt = (kind, hue = 20, bg) => {
    const f = kinds[kind] || kinds.rice;
    return `<svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${bg ? `<rect width="100" height="100" fill="${bg}"/>` : ''}${f(hue)}</svg>`;
  };
  U.storeArt = (hue, kind) => `<svg viewBox="0 0 160 90" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <rect width="160" height="90" fill="hsl(${hue},70%,86%)"/><circle cx="130" cy="18" r="34" fill="hsl(${hue},75%,78%)"/>
    <rect x="0" y="62" width="160" height="28" fill="hsl(${hue},40%,32%)"/>
    <path d="M0 20h160v14l-10 6-10-6-10 6-10-6-10 6-10-6-10 6-10-6-10 6-10-6-10 6-10-6-10 6-10-6-10 6-10-6Z" fill="hsl(${hue},68%,50%)"/>
    <path d="M10 20h10v14l-5 3-5-3ZM40 20h10v14l-5 3-5-3ZM70 20h10v14l-5 3-5-3ZM100 20h10v14l-5 3-5-3ZM130 20h10v14l-5 3-5-3Z" fill="#fff" opacity=".85"/>
    <g transform="translate(46 16) scale(.7)">${(kinds[kind] || kinds.rice)(hue)}</g></svg>`;
  /* A decorative pickup "code" grid generated from the order reference (not a scannable QR). */
  U.codeGrid = (seedStr, size = 120) => {
    let s = 7; for (const c of seedStr) s = (s * 31 + c.charCodeAt(0)) % 2147483647;
    const r = U.rng(s), n = 13, cell = size / n; let cells = '';
    const finder = (x, y) => `<rect x="${x * cell}" y="${y * cell}" width="${cell * 3}" height="${cell * 3}" fill="none" stroke="#2A1E16" stroke-width="${cell * .8}"/><rect x="${(x + 1) * cell}" y="${(y + 1) * cell}" width="${cell}" height="${cell}" fill="#2A1E16"/>`;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const inF = (x < 4 && y < 4) || (x > n - 5 && y < 4) || (x < 4 && y > n - 5);
      if (!inF && r() > 0.52) cells += `<rect x="${x * cell}" y="${y * cell}" width="${cell}" height="${cell}" fill="#2A1E16"/>`;
    }
    return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true"><rect width="${size}" height="${size}" fill="#fff"/>${cells}${finder(0.4, 0.4)}${finder(n - 3.4, 0.4)}${finder(0.4, n - 3.4)}</svg>`;
  };
})(typeof window !== 'undefined' ? window : globalThis);
