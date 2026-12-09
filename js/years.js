// Finds the year a song was FIRST released (album or single, whichever came first),
// so remasters, compilations, re-recordings and "Greatest Hits" re-releases don't fool the quiz.
//
// 1. ISRC (the recording's ID, from Spotify) → MusicBrainz recording → its first release date.
//    Fast (many songs per request) and reliable, but a remaster or a later re-recording can have
//    its own ISRC and therefore its own, later, date.
// 2. The song's original single on MusicBrainz ("double-check"): catches those remasters and re-recordings.
// 3. If MusicBrainz knows nothing: the earliest matching release on Spotify, then the album year.
// MusicBrainz asks for at most ~1 request per second, so requests queue up.
window.Years = (() => {
  'use strict';
  const MB = 'https://musicbrainz.org/ws/2/';
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/\s+-\s+.*$/, ' ')
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
  const mainArtist = a => norm(String(a).split(/\s+(?:&|feat\.?|ft\.?|x|with|and)\s+|,/i)[0]);
  const yearOf = d => { const y = parseInt(String(d || '').slice(0, 4), 10); return y >= 1900 ? y : null; };
  const BAD = /\b(live|demo|remix|karaoke|instrumental|rehearsal|cover|acoustic|alternate)\b/i;
  const titleMatch = (a, b) => { a = norm(a); b = norm(b); return a === b || a.startsWith(b + ' ') || b.startsWith(a + ' '); };
  // Titles that hint at a later version of an older song.
  const VERSIONED = /remaster|re-?record|version|mono|stereo|edit\b|mix\b|anniversary|deluxe/i;

  let last = 0;
  let chain = Promise.resolve();
  function mb(path) {
    const run = async () => {
      for (let attempt = 0; attempt < 4; attempt++) {
        const wait = Math.max(0, last + 1150 - Date.now());
        if (wait) await new Promise(r => setTimeout(r, wait));
        last = Date.now();
        const r = await fetch(MB + path + (path.includes('?') ? '&' : '?') + 'fmt=json', { headers: { Accept: 'application/json' } });
        if (r.status === 404) return null;
        if (r.status === 503 || r.status === 429) { last = Date.now() + 2500 * (attempt + 1); continue; } // busy: back off and retry
        if (!r.ok) throw new Error('MusicBrainz ' + r.status);
        return r.json();
      }
      throw new Error('MusicBrainz busy');
    };
    const p = chain.then(run, run);
    chain = p.catch(() => {});
    return p;
  }

  async function byIsrc(song) {
    const j = await mb('isrc/' + encodeURIComponent(song.isrc));
    const ys = ((j && j.recordings) || [])
      .filter(r => titleMatch(r.title, song.title) && !BAD.test(r.disambiguation || ''))
      .map(r => yearOf(r['first-release-date'])).filter(Boolean);
    return ys.length ? Math.min(...ys) : null;
  }

  // Earliest single/EP of this song by this artist.
  async function bySingle(song) {
    const a = mainArtist(song.artist);
    const t = norm(song.title);
    if (!a || !t) return null;
    // Title words without quotes, so "Pt. 2" still finds "(Part II)"; results are filtered strictly below.
    const q = `releasegroup:(${t}) AND artist:"${a}" AND (primarytype:single OR primarytype:ep)`;
    const j = await mb('release-group?limit=50&query=' + encodeURIComponent(q));
    const ys = ((j && j['release-groups']) || [])
      .filter(g => titleMatch(g.title, song.title))
      .filter(g => mainArtist((g['artist-credit'] || []).map(c => c.name + (c.joinphrase || '')).join('')) === a)
      .filter(g => !(g['secondary-types'] || []).some(x => x === 'Live' || x === 'Remix'))
      .map(g => yearOf(g['first-release-date'])).filter(Boolean);
    return ys.length ? Math.min(...ys) : null;
  }

  // Many songs at once: one MusicBrainz search looks up ~25 ISRCs. Returns Map isrc → first-release year.
  async function byIsrcBatch(songs) {
    const out = new Map();
    const want = new Map(songs.filter(s => s.isrc).map(s => [s.isrc.toUpperCase(), s]));
    if (!want.size) return out;
    const q = encodeURIComponent([...want.keys()].map(i => 'isrc:' + i).join(' OR '));
    for (let offset = 0; offset < 400; offset += 100) {
      const j = await mb(`recording?limit=100&offset=${offset}&query=${q}`);
      const recs = (j && j.recordings) || [];
      for (const r of recs) {
        const y = yearOf(r['first-release-date']);
        if (!y || BAD.test(r.disambiguation || '')) continue;
        for (const i of (r.isrcs || [])) {
          const s = want.get(String(i).toUpperCase());
          if (!s || !titleMatch(r.title, s.title)) continue;
          if (!out.has(s.isrc) || y < out.get(s.isrc)) out.set(s.isrc, y);
        }
      }
      if (!j || offset + recs.length >= (j.count || 0) || !recs.length) break;   // more pages only if needed
    }
    return out;
  }

  const pick = found => found.sort((x, y) => x[0] - y[0] || x[2] - y[2])[0];

  // Full check of one song. Returns { year, source }, never later than the year we started with.
  // Sources starting with "MusicBrainz" are confirmed; "Spotify…" ones are best guesses.
  async function find(song) {
    const found = [[song.year, 'Spotify album', 9]];
    if (song.isrc && !song.isrcTried) {
      try { const y = await byIsrc(song); if (y) found.push([y, 'MusicBrainz', 0]); } catch (e) { /* ignore */ }
    }
    try { const y = await bySingle(song); if (y) found.push([y, 'MusicBrainz single', 1]); } catch (e) { /* ignore */ }
    if (found.length === 1 && window.SpotifyApi && SpotifyApi.isConnected()) {
      try { const y = await SpotifyApi.earliestYear(song); if (y) found.push([y, 'Spotify', 2]); } catch (e) { /* ignore */ }
    }
    const [year, source] = pick(found);
    return { year, source };
  }

  // Double-check a song already dated by ISRC: is there an earlier original single?
  async function refine(song) {
    const y = await bySingle(song);
    return y && y < song.year ? y : null;
  }

  // Which ISRC-dated songs most likely need the double-check (higher = sooner).
  function refinePriority(song) {
    let p = 0;
    if (VERSIONED.test(song.title)) p += 4;
    if (song.albumYear && song.year >= song.albumYear) p += 2;   // the ISRC date didn't improve on the album
    if (song.year < 1980) p += 1;                                  // old hits are often re-recorded
    return p;
  }

  return { find, refine, byIsrcBatch, refinePriority };
})();
