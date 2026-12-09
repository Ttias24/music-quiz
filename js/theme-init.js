// Runs before the page draws, so light mode doesn't flash dark first.
try { if (localStorage.getItem('nd_theme') === 'light') document.documentElement.dataset.theme = 'light'; } catch (e) { /* ignore */ }
