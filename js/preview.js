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

  // Film and game music (song.from): soundtrack titles are often alike and the artist may be the composer, an orchestra
  // or the cast, so the title has to match, and either the artist or the film/game name (in the title or album).
  // 6 or more = the right artist; less = another recording of the same tune.
  const COVER = /\b(covers?|tribute|piano\w*|guitar|violin|ukulele|otama\w+|marimba|ringtones?|music box|lullaby|lo-?fi|jazz|metal|synthwave|8[- ]?bit|remix|mariachi|kazoo|trap|dubstep|a ?cappella)\b/i;
  function scoreFrom(song, artist, title, album) {
    const rt = norm(title), t = norm(song.find || song.title), ra = norm(artist);
    if (!rt || !(rt === t || rt.startsWith(t) || t.startsWith(rt) || rt.includes(t))) return 0;
    const from = norm(song.from.split(':')[0]);
    const byArtist = !!ra && String(song.artist).split(/\s+&\s+/).some(a => ra.includes(norm(a)));
    // A track that only shares its name with the film (title = film) doesn't count: then the album or a "(From …)" has to say it.
    const where = t === from ? (String(title).match(/[([].*/) || [''])[0] : String(title);
    const byFrom = ` ${norm(where.replace(/[()[\]]/g, ' '))} ${norm(String(album || '').replace(/[()[\]]/g, ' '))} `.includes(` ${from} `);
    if (!byFrom && (song.find || !(byArtist && rt === t))) return 0;
    if (!byArtist && COVER.test(`${title} ${album} ${artist}`)) return 0;
    return (rt === t ? 3 : 2) + (byArtist ? 4 : 0) + (byFrom ? 2 : 0) - (BAD.test(title + ' ' + album) && !BAD.test(song.title) ? 4 : 0)
      + (/soundtrack|motion picture|original score/i.test(album) ? .5 : 0) - (/\bversion|\bjazz\b|\bmix\b|\bpiano\b|lo-?fi|\bepic\b|\bedit\b/i.test(title) ? 1 : 0);
  }
  const best = (song, list) => list.filter(r => r.url)
    .map(r => ({ ...r, s: song.from ? scoreFrom(song, r.artist, r.title, r.album) : score(song, r.artist, r.title) }))
    .sort((x, y) => y.s - x.s)[0];
  // What to search for: artist + title; for film and game music also title + film/game when that finds too little.
  async function search(song, get, byArtist) {
    let b = await get(byArtist).then(l => best(song, l));
    if (song.from && (!b || b.s < 6)) {
      const c = await get(`${norm(song.from.split(':')[0])} ${norm(song.find || song.title)}`).then(l => best(song, l));
      if (c && (!b || c.s > b.s)) b = c;
    }
    return b && b.s >= 4 ? { url: b.url, art: b.art, source: b.source, s: b.s } : null;
  }

  const itunes = song => search(song, async q => {
    const d = await jsonp(`https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=music&entity=song&limit=${song.from ? 40 : 15}${song.se ? '&country=SE' : ''}`);
    return (d.results || []).map(r => ({ url: r.previewUrl, artist: r.artistName, title: r.trackName, album: r.collectionName, art: (r.artworkUrl100 || '').replace('100x100bb', '300x300bb'), source: 'Apple Music' }));
  }, `${song.artist} ${song.find || song.title}`.replace(/[()]/g, ''));

  const deezer = song => search(song, async q => {
    const d = await jsonp(`https://api.deezer.com/search?q=${encodeURIComponent(q)}&output=jsonp&limit=${song.from ? 40 : 15}`);
    return (d.data || []).map(r => ({ url: r.preview, artist: r.artist && r.artist.name, title: r.title, album: r.album && r.album.title, art: r.album && r.album.cover_medium, source: 'Deezer' }));
  }, `${mainArtist(song.artist)} ${norm(song.find || song.title)}`);

  async function find(song) {
    let have = null;
    for (const fn of [itunes, deezer]) {
      try {
        const r = await fn(song);
        if (r && (!song.from || r.s >= 6)) return r;   // film/game music: another recording only if neither has the original
        if (r && (!have || r.s > have.s)) have = r;
      } catch (e) { /* try next */ }
    }
    return have;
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
