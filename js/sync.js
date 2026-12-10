/* GrubBell — LAN sync bridge (demo).
   Hooks the one commit path: after every persist() the new state is pushed to
   the sync server, which is the authority: it assigns a monotonically
   increasing rev on every accepted push and broadcasts {state, rev} to ALL
   clients (sender included). Clients apply any broadcast whose rev is newer
   than the last rev they applied — meta.version is informational only, so a
   laptop that has been idle (its local version ticking up) still applies
   incoming orders. Server unreachable → localStorage mode + badge. */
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
  let lastRev = -Infinity;           // newest server rev this client applied
  let pushedRev = -1;                // newest rev the server confirmed from us (informational)
  let inFlight = false, retry = null, pollTimer = null;
  let pushSentFor = null;            // JSON snapshot last sent/being sent
  let pendingPush = false;

  function adopt(s, rev, why) { // load a server state through the normal remote path
    if (!s || !s.meta || s.meta.schema !== GB.SCHEMA) { console.log('ignored rev ' + rev + ' (bad state or schema)'); return; }
    if (rev <= lastRev) { console.log('ignored rev ' + rev + ' (already applied ' + lastRev + ')'); return; }
    if (s === GB.store.S || JSON.stringify(s) === JSON.stringify(GB.store.S)) { // our own push echoed back
      console.log('applied rev ' + rev + ' (identical to local, no re-render)');
      lastRev = rev;
      return;
    }
    console.log('applied rev ' + rev + ' (' + why + ')');
    lastRev = rev;
    pushSentFor = JSON.stringify(s); // already the server's copy: don't push it back
    GB.store.resetFrom(s);           // swap + persist + emit(true) to the UI and other tabs
  }

  function sendPush() {
    if (!connected || inFlight || !sock) return;
    const s = GB.store.S;
    if (!s) return;
    if (s === pushSentFor || JSON.stringify(s) === pushSentFor) return; // only push when the state actually changed
    inFlight = true; pushSentFor = JSON.stringify(s);
    sock.emit('push', { state: s }, (ack) => {
      inFlight = false;
      if (ack && ack.ok) { pushedRev = Math.max(pushedRev, ack.rev); lastRev = Math.max(lastRev, ack.rev); console.log('pushed rev ' + ack.rev); paint('', false); }
      else if (ack && ack.rev) { // refused: server is authoritative, take its copy
        console.log('push refused, adopting server rev ' + ack.rev);
        if (ack.state) adopt(ack.state, ack.rev, 'push refused');
        else lastRev = Math.max(lastRev, ack.rev);
        pushedRev = Math.max(pushedRev, ack.rev);
      }
      if (retry) { clearTimeout(retry); retry = null; }
      if (pendingPush) { pendingPush = false; sendPush(); } // a tx landed mid-push: push the new state now
    });
  }

  function queuePush() { // called after every persist(); coalesce with a short timer
    pendingPush = true;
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
        if (ack) {
          console.log('hello: server rev ' + ack.rev);
          // Server is the authority: if it has a newer rev than we ever applied,
          // take its full state. adopt() sets pushSentFor when it applies, so the
          // sendPush() below only fires if we differ from the server afterwards.
          if (ack.state) adopt(ack.state, ack.rev, 'hello');
          if (ack.rev > lastRev) lastRev = ack.rev;
        }
        sendPush();
      });
    });
    sock.on('state', (m) => adopt(m && m.state, m && m.rev, 'broadcast'));
    sock.on('reset', (m) => { // server was reset: take the new seed even though versions look unrelated
      if (!m || !m.state) return;
      console.log('applied rev ' + m.rev + ' (server reset)');
      lastRev = m.rev;
      pushedRev = m.rev;
      pushSentFor = JSON.stringify(m.state);
      GB.store.resetFrom(m.state);
    });
    sock.on('disconnect', () => { connected = false; paint('Offline mode', true); });
    sock.on('connect_error', () => { if (!connected) paint('Offline mode', true); });
  }

  /* Safety net: every 2s ask the server for its rev (cheap GET equivalent) and
     pull the full state when we've missed something — covers any dropped or
     missed socket event. Also drives the badge. */
  function startPoll() {
    if (pollTimer) return;
    pollTimer = setInterval(() => {
      if (!connected || !sock || inFlight) return;
      sock.emit('poll', {}, (ack) => {
        if (!ack) return;
        if (ack.rev > lastRev) {
          console.log('poll: missed rev ' + ack.rev + ' (have ' + lastRev + '), loading full state');
          sock.emit('hello', {}, (h) => { if (h && h.state) { adopt(h.state, h.rev, 'poll'); if (h.rev > lastRev) lastRev = h.rev; } });
        }
      });
    }, 2000);
  }

  /* Only attach when this page really came from the sync server (not Live Server
     or file://): probe the Socket.IO client route that only server.js serves.
     ?demo=1 always connects — those URLs are only handed out by the server. */
  const demoQ = new URLSearchParams(location.search).get('demo') === '1';
  startPoll();
  if (demoQ) connect();
  else fetch(url + '/socket.io/socket.io.js', { method: 'HEAD' })
    .then((r) => { if (r.ok) connect(); })
    .catch(() => { }); // plain local mode: stay silent, no badge, no reconnect noise

  GB.store.onPush(queuePush);
  // expose the socket so the shell's Reset data button can reset the whole demo
  Object.defineProperty(GB, 'syncSocket', { get: () => sock, configurable: true });
})(typeof window !== 'undefined' ? window : globalThis);
