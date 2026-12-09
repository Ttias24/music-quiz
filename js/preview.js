// 30-second previews without any login: Apple (iTunes Search) first, Deezer as backup.
// Both are fetched with JSONP (a <script> tag), since neither allows cross-site fetch().
window.Preview = (() => {
  'use strict';

  function jsonp(url, timeout = 8000) {
    return new Promise((resolve, reject) => {
      const cb = 'ndcb_' + Math.random().toString(36).slice(2);
      const s = document.createElement('script');
      const timer = setTimeout(() => { cleanup(); reject(new Error('timeout')); }, timeout);
      function cleanup() { clearTimeout(timer); delete window[cb]; s.remove(); }
      window[cb] = data => { cleanup(); resolve(data); };
      s.onerror = () => { cleanup(); reject(new Error('load failed')); };
      s.src = url + (url.includes('?') ? '&' : '?') + 'callback=' + cb;
      document.head.appendChild(s);
    });
  }

  const norm = s => String(s || '').toLowerCase()
    .normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/\(.*?\)|\[.*?\]/g, ' ')
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
  const mainArtist = a => norm(String(a).split(/\s+(?:&|feat\.?|ft\.?|x|with|and)\s+|,/i)[0]);
  const BAD = /\b(live|karaoke|instrumental|tribute|cover|remix|acoustic|re-?recorded|8-bit|lullaby)\b/i;

  function score(song, artist, title) {
    const a = mainArtist(song.artist), ra = norm(artist);
    const t = norm(song.title), rt = norm(title);
    let s = 0;
    if (ra.includes(a) || a.includes(ra)) s += 3;
    if (rt === t) s += 3; else if (rt.startsWith(t) || t.startsWith(rt)) s += 2;
    if (BAD.test(title) && !BAD.test(song.title)) s -= 3;
    return s;
  }

  async function itunes(song) {
    const term = encodeURIComponent(`${song.artist} ${song.title}`.replace(/[()]/g, ''));
    const d = await jsonp(`https://itunes.apple.com/search?term=${term}&media=music&entity=song&limit=15${song.se ? '&country=SE' : ''}`);
    const best = (d.results || []).filter(r => r.previewUrl)
      .map(r => ({ r, s: score(song, r.artistName, r.trackName) }))
      .sort((x, y) => y.s - x.s)[0];
    if (!best || best.s < 4) return null;
    return { url: best.r.previewUrl, art: (best.r.artworkUrl100 || '').replace('100x100bb', '300x300bb'), source: 'Apple Music' };
  }

  async function deezer(song) {
    const q = encodeURIComponent(`${mainArtist(song.artist)} ${norm(song.title)}`);
    const d = await jsonp(`https://api.deezer.com/search?q=${q}&output=jsonp&limit=15`);
    const best = (d.data || []).filter(r => r.preview)
      .map(r => ({ r, s: score(song, r.artist && r.artist.name, r.title) }))
      .sort((x, y) => y.s - x.s)[0];
    if (!best || best.s < 4) return null;
    return { url: best.r.preview, art: best.r.album && best.r.album.cover_medium, source: 'Deezer' };
  }

  async function find(song) {
    for (const fn of [itunes, deezer]) {
      try { const r = await fn(song); if (r) return r; } catch (e) { /* try next */ }
    }
    return null;
  }

  return { find };
})();
