// Phone player opened from the QR code: plays the clip, never shows what it is.
(() => {
  'use strict';
  const ITUNES = 'https://audio-ssl.itunes.apple.com/itunes-assets/';
  const a = document.getElementById('a');
  const tt = document.getElementById('tt');
  const hint = document.getElementById('hint');
  const prog = document.getElementById('prog');
  let url = '';
  try {
    const b = location.hash.slice(1).replace(/-/g, '+').replace(/_/g, '/');
    const j = JSON.parse(decodeURIComponent(escape(atob(b))));
    url = j.a ? ITUNES + j.a : j.u || '';
    if (!/^https:\/\/[a-z0-9.-]+\.(itunes\.apple\.com|dzcdn\.net)\//.test(url)) url = '';
  } catch (e) { url = ''; }
  if (!url) { hint.textContent = 'This code has no song in it'; tt.disabled = true; return; }
  a.src = url;
  const set = playing => { tt.classList.toggle('spin', playing); hint.textContent = playing ? 'Who knows it?' : 'Tap the record to play'; };
  tt.addEventListener('click', () => { a.paused ? a.play().catch(() => {}) : a.pause(); });
  document.getElementById('replay').addEventListener('click', () => { a.currentTime = 0; a.play().catch(() => {}); });
  a.addEventListener('play', () => set(true));
  a.addEventListener('pause', () => set(false));
  a.addEventListener('ended', () => set(false));
  a.addEventListener('timeupdate', () => { if (a.duration) prog.style.width = (100 * a.currentTime / a.duration) + '%'; });
  a.addEventListener('error', () => { hint.textContent = 'Could not load the clip. Ask for a new code.'; });
})();
