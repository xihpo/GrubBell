// On narrow screens, wide tables collapse into stacked rows (class "stack").
// This gives each cell a data-l label copied from its column header so the
// stacked layout can show "Status: Ready" instead of a bare value.
new MutationObserver(() => {
  for (const c of document.querySelectorAll('.stack td:not([data-l])')) {
    let i = 0, p = c;
    while ((p = p.previousElementSibling)) i += p.colSpan;
    const h = c.closest('table').querySelector('thead tr');
    c.dataset.l = h && h.cells[i] ? h.cells[i].textContent : '';
  }
}).observe(document, { childList: true, subtree: true });
