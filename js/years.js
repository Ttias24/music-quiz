// Finds the year a song was FIRST released (album or single, whichever came first),
// so remasters, compilations and "Greatest Hits" re-releases don't fool the quiz.
//
// 1. ISRC (the recording's ID, from Spotify) → MusicBrainz recording → its first release date.
//    Most reliable: MusicBrainz links remasters to the original recording.
// 2. Otherwise the earliest of: the song's single on MusicBrainz, the earliest matching
//    release on Spotify, and the album year we already have.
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

  async function bySingle(song) {
    const a = mainArtist(song.artist);
    const t = norm(song.title);
    const q = `releasegroup:"${t}" AND artist:"${a}" AND (primarytype:single OR primarytype:ep)`;
    const j = await mb('release-group?limit=50&query=' + encodeURIComponent(q));
    const ys = ((j && j['release-groups']) || [])
      .filter(g => titleMatch(g.title, song.title))
      .filter(g => mainArtist((g['artist-credit'] || []).map(c => c.name + (c.joinphrase || '')).join('')) === a)
      .filter(g => !(g['secondary-types'] || []).some(x => x === 'Live' || x === 'Remix'))
      .map(g => yearOf(g['first-release-date'])).filter(Boolean);
    return ys.length ? Math.min(...ys) : null;
  }

  // Returns { year, source } – never later than the year we started with.
  async function find(song) {
    if (song.isrc) {
      try {
        const y = await byIsrc(song);
        if (y) return { year: Math.min(y, song.year), source: 'MusicBrainz' };
      } catch (e) { /* fall through */ }
    }
    const found = [];
    try { const y = await bySingle(song); if (y) found.push([y, 'MusicBrainz']); } catch (e) { /* ignore */ }
    if (window.SpotifyApi && SpotifyApi.isConnected()) {
      try { const y = await SpotifyApi.earliestYear(song); if (y) found.push([y, 'Spotify']); } catch (e) { /* ignore */ }
    }
    found.push([song.year, 'Spotify album']);
    found.sort((x, y) => x[0] - y[0]);
    return { year: found[0][0], source: found[0][1] };
  }

  return { find };
})();
