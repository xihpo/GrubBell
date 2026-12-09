/* GrubBell — build one runnable single-file demo: dist/grubbell-single.html.
   Inlines every script, both stylesheets and the fonts (woff2 → base64 data:).
   Local mode only: no Socket.IO, localStorage state, exactly like opening pages/index.html.
   Run: npm run build:single */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const ROOT = __dirname;

const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const b64 = (p) => fs.readFileSync(path.join(ROOT, p)).toString('base64');

let fonts = read('css/fonts.css');
fonts = fonts.replace(/url\(\.\.\/(assets\/fonts\/[^)]+\.woff2)\)/g, (_, p) => `url(data:font/woff2;base64,${b64(p)})`);

let css = read('css/app.css');
// strip the LAN-demo sync badge block (local mode has no sync)
css = css.replace(/\n\/\* ---- LAN demo mode[\s\S]*$/, '\n');

let html = read('pages/index.html');
// local mode: drop the socket.io + sync scripts
html = html.replace(/<script src="\/socket\.io\/socket\.io\.js"><\/script>\s*/, '');
html = html.replace(/<script src="\.\.\/js\/sync\.js"><\/script>\s*/, '');
// inline styles
html = html.replace('<link rel="stylesheet" href="../css/fonts.css">', () => `<style>\n${fonts}\n</style>`);
html = html.replace('<link rel="stylesheet" href="../css/app.css">', () => `<style>\n${css}\n</style>`);
// inline scripts in original order
html = html.replace(/<script src="\.\.\/(js\/[^"]+)"><\/script>/g, (_, p) => `<script>\n${read(p)}\n</script>`);
// inline images the page references
html = html.replace(/href="\.\.\/assets\/images\/favicon\.svg"/, `href="data:image/svg+xml;base64,${b64('assets/images/favicon.svg')}"`);
html = html.replace(/href="\.\.\/assets\/images\/app-icon\.png"/, `href="data:image/png;base64,${b64('assets/images/app-icon.png')}"`);
html = html.replace(/src="\.\.\/assets\/images\/grubbell-logo\.svg"/, `src="data:image/svg+xml;base64,${b64('assets/images/grubbell-logo.svg')}"`);

fs.mkdirSync(path.join(ROOT, 'dist'), { recursive: true });
const out = path.join(ROOT, 'dist', 'grubbell-single.html');
fs.writeFileSync(out, html);
console.log('Wrote', out, (fs.statSync(out).size / 1024).toFixed(0) + ' KB');
