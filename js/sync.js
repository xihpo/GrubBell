/* GrubBell — LAN sync bridge (demo).
   Hooks the one commit path: after every persist() the new state + version are
   pushed to the sync server, which broadcasts to the other laptops. Incoming
   state loads through the existing remote path (S = state, emit(true)).
   Highest version wins. Server unreachable → localStorage mode + badge. */
(function (G) {
  const GB = G.GB; if (!GB || !GB.store) return;
  const Q = new URLSearchParams(location.search);
  if (Q.get('demo') === 'local') return; // ?demo=local keeps a laptop offline on purpose
  const url = location.protocol === 'file:' ? null : location.origin;
  if (!url || !G.io) return;

  const el = document.createElement('div');
  el.className = 'syncbadge'; el.style.display = 'none';
  document.body.appendChild(el);
  const paint = (t, bad) => { el.textContent = t; el.style.display = t ? '' : 'none'; el.classList.toggle('bad', !!bad); };

  let sock = null, connected = false;
  let lastLoaded = -Infinity;        // newest version applied from the network
  let pushedVersion = -1;            // newest version the server confirmed
  let inFlight = false, retry = null;

  function adopt(s, force) { // load a server state through the normal remote path
    if (!s || !s.meta || s.meta.schema !== GB.SCHEMA) return;
    if (!force && (s.meta.version <= GB.store.S.meta.version || s.meta.version <= lastLoaded)) return;
    if (s.meta.version === GB.store.S.meta.version && JSON.stringify(s) === JSON.stringify(GB.store.S)) { lastLoaded = s.meta.version; return; }
    lastLoaded = s.meta.version;
    GB.store.resetFrom(s);           // swap + persist + emit(true) to the UI and other tabs
  }

  function sendPush() {
    if (!connected || inFlight || !sock) return;
    const s = GB.store.S;
    if (!s || s.meta.version <= pushedVersion) return;
    inFlight = true; const v = s.meta.version;
    sock.emit('push', { version: v, state: s }, (ack) => {
      inFlight = false;
      if (ack && ack.ok) { pushedVersion = Math.max(pushedVersion, v); paint('', false); }
      else if (ack && ack.state) { // server has newer (or equal) state: adopt it unless it's byte-identical to ours
        pushedVersion = Math.max(pushedVersion, ack.version);
        const same = ack.state.meta.version === GB.store.S.meta.version && JSON.stringify(ack.state) === JSON.stringify(GB.store.S);
        if (!same) adopt(ack.state, true); // tie-break: server copy wins even at equal version
      }
      if (retry) { clearTimeout(retry); retry = null; }
    });
  }

  function queuePush() { // called after every persist(); coalesce with a short timer
    if (retry) return;
    retry = setTimeout(() => { retry = null; sendPush(); }, 80);
  }

  function connect() {
    try { sock = G.io(url, { reconnection: true, reconnectionDelay: 1000, reconnectionDelayMax: 3000, timeout: 4000 }); }
    catch (e) { paint('Offline mode', true); return; }
    sock.on('connect', () => {
      connected = true; paint('', false);
      sock.emit('hello', {}, (ack) => {
        if (!sock || sock.disconnected) return;
        if (ack && ack.state) {
          if (ack.state.meta.version > GB.store.S.meta.version) adopt(ack.state);
          else pushedVersion = ack.version; // ours is newer or equal; it will be pushed below
        }
        sendPush();
      });
    });
    sock.on('state', (s) => adopt(s));
    sock.on('reset', (s) => { // server was reset: take the new seed even if versions look older
      lastLoaded = (s && s.state ? s.state.meta.version : 0) - 1;
      if (s && s.state) { GB.store.resetFrom(s.state); }
      pushedVersion = s ? s.version : 0;
    });
    sock.on('disconnect', () => { connected = false; paint('Offline mode', true); });
    sock.on('connect_error', () => { if (!connected) paint('Offline mode', true); });
  }

  /* Only attach when this page really came from the sync server (not Live Server
     or file://): probe the Socket.IO client route that only server.js serves.
     ?demo=1 always connects — those URLs are only handed out by the server. */
  const demoQ = new URLSearchParams(location.search).get('demo') === '1';
  if (demoQ) connect();
  else fetch(url + '/socket.io/socket.io.js', { method: 'HEAD' })
    .then((r) => { if (r.ok) connect(); })
    .catch(() => { }); // plain local mode: stay silent, no badge, no reconnect noise

  GB.store.onPush(queuePush);
  connect();
  // expose the socket so the shell's Reset data button can reset the whole demo
  Object.defineProperty(GB, 'syncSocket', { get: () => sock, configurable: true });
})(typeof window !== 'undefined' ? window : globalThis);
