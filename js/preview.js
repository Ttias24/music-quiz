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

  // The same song from the other service: often a different part of it, so online play can alternate the two.
  async function other(song, source) {
    try { return await (source === 'Deezer' ? itunes : deezer)(song); } catch (e) { return null; }
  }

  return { find, other };
})();

// Online play (host and players): one song's clips in turn, round and round, until the room moves on.
window.Clips = (() => {
  'use strict';
  const audio = document.getElementById('audio');
  let list = [], i = 0;
  const load = pos => { audio.loop = list.length < 2; audio.src = list[i]; audio.currentTime = pos || 0; return audio.play(); };
  function start(urls, at, pos) {
    list = urls.filter(Boolean); i = list[at] ? at : 0;
    list.slice(1).forEach(warm);
    return load(pos);
  }
  function add(url) {
    if (!url || !list.length || list.includes(url)) return;
    list.push(url); audio.loop = false; warm(url);
  }
  // Fetch the next clip ahead of time, so the switch has no gap.
  function warm(url) { const a = new Audio(); a.preload = 'auto'; a.src = url; }
  audio.addEventListener('ended', () => {
    if (!list.length) return;
    i = (i + 1) % list.length;
    load().catch(err => {
      if (!err || err.name !== 'NotSupportedError' || list.length < 2) return;
      list.splice(i, 1); i = 0; load().catch(() => {});   // that clip won't load: keep looping the other one
    });
  });
  return { start, add, clear: () => { list = []; i = 0; }, index: () => i, active: () => list.length > 0 };
})();
