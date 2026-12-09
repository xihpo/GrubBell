// Draws the line icons in the simulator's top bar. Loaded last, after shell.js.
{
  const U = GB.util;
  [['ic-live', 'split'], ['ic-cust', 'phone'], ['ic-vend', 'tablet'], ['ic-adm', 'monitor'], ['ic-db', 'db'], ['ic-test', 'flask']]
    .forEach(([id, name]) => { document.getElementById(id).outerHTML = U.icon(name, 17); });
}
