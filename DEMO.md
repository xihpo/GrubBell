# GrubBell — two-laptop demo (tomorrow)

One laptop is the customer, one is the vendor. Orders and status changes appear on the other laptop in about a second, with the ding.

## One-time setup (host laptop, tonight — ~5 minutes)

1. Install Node.js 22.5 or newer (the built-in `node:sqlite` is used; check with `node --version`).
2. In this folder run:

   ```
   npm install
   npm start
   ```

3. The startup banner prints two URLs. Note the **LAN** one, e.g. `http://192.168.1.42:3000`.
   First run seeds `grubbell.db` automatically from `GB.seed()`.

## Demo steps (tomorrow, ~2 minutes)

1. **Laptop A (host):** open `http://localhost:3000/?demo=1#customer` — full-screen customer app.
2. **Laptop B:** open `http://<LAN-IP>:3000/?demo=1#vendor` — full-screen vendor app (use the exact URL from the banner).
3. Both laptops are now on the same live data. Log in as **Andrea** (customer) and **Nena** (vendor) — passwords `demo1234`.
4. Andrea orders from **Lola Nena's Kitchen** (add to cart → checkout → place order, GCash or cash).
5. Nena's queue shows the order within ~1 second, with the ding.
6. Nena: **Accept → Start → Ready**. Each step updates Andrea's tracker live with a notification.
7. Andrea reads her 4-digit pickup code; Nena enters it (tick "cash received" if cash) → **Confirm pickup** → completed on both screens.

## During the demo: show the SQL

The vendor laptop's browser or a second tab on the host:

```
http://localhost:3000/demo-query
```

Runs a real `SELECT ref, status, customer_id, total, placed_at FROM orders …` against `grubbell.db`. Re-refresh it after each order to show the row appear/change.

## Reset between runs

"Reset data" (top bar, non-demo mode) resets the **server database and every connected laptop** — orders, tickets, everything back to seed. Logins on each laptop stay.

## If something goes wrong

- **Badge says "Offline mode"** on a laptop → it can't reach the server. Check both are on the same Wi-Fi and that Windows Firewall allows Node (first start may prompt — allow on **Private networks**). It reconnects by itself; nothing to re-install.
- **Firewall prompt never appeared / still blocked:** run once as admin:
  `netsh advfirewall firewall add rule name="GrubBell" dir=in action=allow protocol=TCP localport=3000`
- **Server closed mid-demo:** everything already on each laptop keeps working (localStorage mode); reconnect when it's back. Restart with `npm start`.
- **Totally offline fallback:** double-click `dist/grubbell-single.html` on each laptop — full app, local data only (the two laptops will NOT share data in this mode).
- **?demo=local** flag keeps one laptop out of the sync on purpose.

## What runs where

- `server.js` — Express + Socket.IO + SQLite (`grubbell.db`, one table per app table, 30; orders also get `ref, status, customer_id, vendor_id, total, placed_at` columns). Serves the site, prints LAN URLs, relays each `tx()` commit; **highest version wins**.
- `js/sync.js` — pushes after every commit (hook on `persist()` in `js/backend.js`), loads incoming states through the existing remote path. Sessions (`grubbell.sessions.v1`) never sync — each laptop keeps its own role.
- `GB.api` / `tx()` untouched — the app logic is byte-for-byte the same as before.
- `node test-sync.js` (while the server runs) — automated two-client check: order as Andrea → appears for Nena → accept → start → ready → pickup → reset. All 9 checks should print PASS.
