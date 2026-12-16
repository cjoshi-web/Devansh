export function initCapabilities() {
  document.querySelectorAll('[data-ct-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const filter = btn.getAttribute('data-ct-filter');
      document.querySelectorAll('[data-ct-filter]').forEach((b) => {
        const active = b.getAttribute('data-ct-filter') === filter;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      document.querySelectorAll('#lp-ct-list [data-ct-cat]').forEach((item) => {
        item.classList.toggle('hidden', filter !== 'all' && item.getAttribute('data-ct-cat') !== filter);
      });
    });
  });

  document.querySelectorAll('[data-ind-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const filter = btn.getAttribute('data-ind-filter');
      document.querySelectorAll('[data-ind-filter]').forEach((b) => {
        const active = b.getAttribute('data-ind-filter') === filter;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      document.querySelectorAll('#lp-ind-list [data-ind-cat]').forEach((item) => {
        item.classList.toggle('hidden', item.getAttribute('data-ind-cat') !== filter);
      });
    });
  });

  const layoutGrid = document.getElementById('lp-layout-preview');
  document.querySelectorAll('[data-lp-layout]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const layout = btn.getAttribute('data-lp-layout');
      if (!layout || !layoutGrid) return;
      layoutGrid.setAttribute('data-layout', layout);
      document.querySelectorAll('[data-lp-layout]').forEach((b) => {
        const active = b.getAttribute('data-lp-layout') === layout;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    });
  });
}
