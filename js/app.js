(() => {
  'use strict';

  // ---------- helpers ----------
  const $ = (s, r = document) => r.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ALL_DECADES = [1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020];
  const decadeOf = y => Math.floor(y / 10) * 10;
  const dLabel = d => (d < 2000 ? `${String(d).slice(2)}s` : `${d}s`);
  const dVar = d => `var(--d${d})`;
  const COLORS = ['#ff3d7f', '#39c6f4', '#f2c14e', '#8bd450', '#9d8cff', '#ff8a3d', '#2ee6b6', '#ff5ad1', '#d4a373', '#e9eef5'];
  const keyOf = s => `${s.artist}|${s.title}`.toLowerCase();
  const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* full */ } };
  const rand = n => Math.floor(Math.random() * n);
  const SONGS = (window.ND_SONGS || []).map(([year, artist, title]) => ({ year, artist, title }));
  const ITUNES = 'https://audio-ssl.itunes.apple.com/itunes-assets/';

  // ---------- state ----------
  const DEFAULTS = {
    players: ['', ''],
    decades: [1960, 1970, 1980, 1990, 2000, 2010, 2020],
    source: 'preview',        // 'preview' | 'spotify'
    previewOut: 'here',       // 'here' | 'qr'
    spotifyOut: 'browser',    // 'browser' | 'device' | 'qr'
    deviceId: '',
    start: 'start',           // 'start' | 'skip' | 'random'
    stopAfter: 0,             // seconds, 0 = off
    tokenMode: 'unlock',      // 'unlock' = spend tokens to fill a decade, 'request' = spend tokens to choose upcoming songs' decade
    tokenCost: 5,             // unlock: tokens needed to fill any empty decade, 0 = off
    requestCost: 3,           // request: tokens per request
    requestSongs: 3,          // request: how many songs come from the chosen decade
    useBuiltIn: true,
    customText: '',
    lists: [],                // saved Spotify playlists: { id, name, songs, on }
  };
  const S = Object.assign({}, DEFAULTS, load('nd_settings', {}));
  if (S.imported && S.imported.length) { S.lists = [...(S.lists || []), { id: 'imported', name: 'Imported songs', songs: S.imported, on: true }]; }
  delete S.imported; delete S.exactBonus; delete S.wildCost;
  let G = load('nd_game', null);
  const ui = {
    screen: G ? 'game' : 'setup',
    modal: null, spUser: null, devices: [], wildFor: null, justRevealed: false,
    showQR: false, playing: false, busy: false, newSlot: null, myPlaylists: null, checking: null,
  };
  let undoStack = [];
  let media = null;          // how to play the current round's song
  let stopTimer = null;
  let sdkDevice = null, sdkPromise = null;
  const audio = $('#audio');
  const saveS = () => save('nd_settings', S);
  const saveG = () => save('nd_game', G);
  const player = id => G.players.find(p => p.id === id);

  function flash(msg, kind = '') {
    const t = $('#toast');
    t.textContent = msg; t.className = kind; t.hidden = false;
    clearTimeout(flash.t); flash.t = setTimeout(() => { t.hidden = true; }, kind === 'bad' ? 7000 : 3500);
  }

  // ---------- deck ----------
  function parseCustom(text) {
    const out = [];
    for (const raw of String(text || '').split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const parts = line.split(/\s*[;\t|]\s*|\s+[-–—]\s+/).map(p => p.trim()).filter(Boolean);
      const yi = parts.findIndex(p => /^(19|20)\d{2}$/.test(p));
      if (yi < 0 || parts.length < 3) continue;
      const rest = parts.filter((_, i) => i !== yi);
      out.push({ year: +parts[yi], artist: rest[0], title: rest.slice(1).join(' - ') });
    }
    return out;
  }
  function fullDeck() {
    const map = new Map();
    const fromLists = (S.lists || []).filter(l => l.on).flatMap(l => l.songs.map(x => ({ ...x, list: l.id })));
    for (const s of [...(S.useBuiltIn ? SONGS : []), ...parseCustom(S.customText), ...fromLists]) {
      const k = keyOf(s);
      if (!map.has(k)) map.set(k, { ...s });
      else if (s.uri && !map.get(k).uri) Object.assign(map.get(k), { uri: s.uri });
    }
    return [...map.values()];
  }
  function deckCounts() {
    const c = {};
    for (const s of fullDeck()) { const d = decadeOf(s.year); c[d] = (c[d] || 0) + 1; }
    return c;
  }
  function draw(pool) {
    const by = {};
    for (const s of pool) (by[decadeOf(s.year)] = by[decadeOf(s.year)] || []).push(s);
    const ds = Object.keys(by);
    if (!ds.length) return null;
    const list = by[ds[rand(ds.length)]];   // pick a decade first, so rare decades still come up
    return list[rand(list.length)];
  }

  // ---------- game ----------
  function startGame(samePlayers) {
    const names = samePlayers ? G.players.map(p => p.name) : S.players.map(n => n.trim()).filter(Boolean);
    if (!names.length) return flash('Add at least one player.', 'bad');
    if (!S.decades.length) return flash('Pick at least one decade.', 'bad');
    const counts = deckCounts();
    const empty = S.decades.filter(d => !counts[d]);
    if (empty.length) {
      const names = empty.map(dLabel).join(', ');
      if (S.tokenMode === 'request') {
        if (!confirm(`Your lists have no songs from the ${names}. Players can still request that decade with tokens, and songs will be pulled in from the built-in hits. Start anyway?`)) return;
      } else if (+S.tokenCost) {
        if (!confirm(`Your lists have no songs from the ${names}. That decade can then only be unlocked with tokens. Start anyway?`)) return;
      } else return flash(`No songs for ${names}. Untick it or add songs.`, 'bad');
    }
    if (S.source === 'spotify' && !SpotifyApi.isConnected()) return flash('Connect Spotify first, or switch to Quick previews.', 'bad');
    stopPlayback();
    G = {
      players: names.map((name, i) => ({ id: 'p' + i, name, color: COLORS[i % COLORS.length], cards: {}, tokens: 0 })),
      decades: [...S.decades].sort((a, b) => a - b),
      tokenMode: S.tokenMode === 'request' ? 'request' : 'unlock',
      wildCost: S.tokenMode === 'request' ? +S.requestCost : +S.tokenCost,
      reqSongs: +S.requestSongs || 3,
      queue: [],
      used: [], round: null, roundNo: 0, log: [], over: null,
    };
    undoStack = []; media = null; ui.screen = 'game'; ui.modal = null;
    saveG(); render(); window.scrollTo(0, 0);
  }

  function log(text) { G.log.unshift({ n: G.roundNo, text }); G.log = G.log.slice(0, 60); }
  function pushUndo() { undoStack.push(JSON.stringify(G)); if (undoStack.length > 60) undoStack.shift(); }
  function undo() {
    if (!undoStack.length) return;
    G = JSON.parse(undoStack.pop());
    ui.wildFor = null; ui.newSlot = null;
    if (G.round && G.round.song && (!media || media.key !== keyOf(G.round.song))) { stopPlayback(); media = null; }
    saveG(); render();
  }

  async function newSong() {
    if (!G || G.over || ui.busy) return;
    unlockAudio();
    if (S.source === 'spotify' && S.spotifyOut === 'browser') SpotifyApi.activate();
    await stopPlayback();
    pushUndo();
    G.queue = G.queue || [];
    let pool = fullDeck().filter(s => G.decades.includes(decadeOf(s.year)) && !G.used.includes(keyOf(s)));
    let req = G.queue[0] || null;
    if (req) {
      let sub = pool.filter(s => decadeOf(s.year) === req.d);
      // Nothing left from that decade in the chosen lists? Bring in songs from the built-in hits.
      if (!sub.length) sub = SONGS.filter(s => decadeOf(s.year) === req.d && !G.used.includes(keyOf(s))).map(s => ({ ...s, added: true }));
      if (sub.length) pool = sub;
      else {
        const who = player(req.by);
        if (who) who.tokens += G.wildCost;
        log(`No songs left from the ${dLabel(req.d)}: ${who ? who.name + ' gets the tokens back' : 'request dropped'}`);
        flash(`No songs left from the ${dLabel(req.d)}. Tokens refunded.`, 'bad');
        G.queue.shift(); req = null;
      }
    }
    if (!pool.length) { undoStack.pop(); return flash('Out of songs! Add more songs in setup.', 'bad'); }
    ui.busy = true; ui.showQR = false; ui.newSlot = null; ui.wildFor = null;
    G.round = { status: 'loading' }; render();
    let lastErr = null;
    try {
      for (let attempt = 0; attempt < 6 && pool.length; attempt++) {
        const song = draw(pool);
        pool.splice(pool.indexOf(song), 1);
        G.used.push(keyOf(song));
        if (song.list && !song.checked) {
          await checkYear(song);
          if (!G.decades.includes(decadeOf(song.year)) || (req && decadeOf(song.year) !== req.d)) { attempt--; continue; }
        }
        let m = null;
        try { m = await resolveMedia(song); } catch (e) { lastErr = e; if (e.status === 401 || /connect again|Not connected/.test(e.message)) break; }
        if (m) {
          media = m; G.roundNo++;
          G.round = { status: 'playing', song, winner: undefined };
          if (req) {
            req.left--;
            G.round.req = { d: req.d, by: req.by, left: req.left };
            if (req.left <= 0) G.queue.shift();
          }
          saveG(); ui.busy = false; render();
          await startPlayback();
          return;
        }
      }
      G.round = null; saveG();
      flash(lastErr ? 'Could not load a song: ' + lastErr.message : 'Could not find playable songs. Try again.', 'bad');
    } finally { ui.busy = false; render(); }
  }

  // Write a corrected year back into the saved playlist, so it is right next time too.
  function rememberSong(song) {
    const k = keyOf(song);
    for (const l of (S.lists || [])) for (const x of l.songs) {
      if (keyOf(x) === k) Object.assign(x, { year: song.year, checked: true, albumYear: song.albumYear, yearSrc: song.yearSrc });
    }
    saveS();
  }

  // Find the first-release year of a playlist song (see years.js) and remember it.
  async function checkYear(song) {
    try {
      const r = await Years.find(song);
      if (!song.albumYear) song.albumYear = song.year;
      song.year = r.year; song.yearSrc = r.source;
    } catch (e) { /* keep album year */ }
    song.checked = true;
    rememberSong(song);
  }

  // Check every saved playlist song in the background (~1–2 s per song), so years are right before you play.
  let checkerRunning = false;
  async function checkAllYears() {
    if (checkerRunning) return;
    checkerRunning = true;
    try {
      for (;;) {
        const l = (S.lists || []).find(x => x.songs.some(y => !y.checked));
        if (!l) break;
        const song = l.songs.find(y => !y.checked);
        const done = l.songs.filter(y => y.checked).length;
        ui.checking = { id: l.id, done, total: l.songs.length };
        const el = document.getElementById('chk-' + l.id);
        if (el) el.textContent = `Checking years ${done}/${l.songs.length}…`;
        await checkYear(song);
      }
    } finally {
      checkerRunning = false; ui.checking = null;
      if (ui.screen === 'setup' && !document.activeElement.closest('input, textarea')) render();
    }
  }

  function fixYear() {
    const r = G.round;
    if (!r || r.status !== 'revealed' || r.winner !== undefined) return;
    const v = prompt(`Correct release year for “${r.song.title}”:`, r.song.year);
    const y = parseInt(v, 10);
    if (!y || y < 1900 || y > new Date().getFullYear() + 1) return;
    pushUndo();
    if (!r.song.albumYear) r.song.albumYear = r.song.year;
    r.song.year = y; r.song.checked = true; r.song.yearSrc = 'host'; rememberSong(r.song);
    saveG(); render();
  }

  function reveal() {
    const r = G && G.round;
    if (!r || r.status !== 'playing') return;
    pushUndo();
    r.status = 'revealed'; ui.justRevealed = true; ui.showQR = false;
    saveG(); render();
  }

  function award(pid) {
    const r = G.round;
    if (!r || r.status !== 'revealed' || r.winner !== undefined) return;
    pushUndo();
    r.winner = pid;
    const d = decadeOf(r.song.year);
    if (pid && !G.decades.includes(d)) {
      const p = player(pid); p.tokens++; r.result = 'outside';
      log(`${p.name} got “${r.song.title}” (${r.song.year}), not a decade in this game: +1 token`);
    } else if (pid) {
      const p = player(pid);
      p.tokens++;
      if (!p.cards[d]) {
        p.cards[d] = { year: r.song.year, artist: r.song.artist, title: r.song.title };
        r.result = 'filled'; ui.newSlot = pid + d;
        log(`${p.name} claims the ${dLabel(d)} with “${r.song.title}” (${r.song.year}) +1 token`);
      } else {
        r.result = 'dupe';
        log(`${p.name} got “${r.song.title}”, already had the ${dLabel(d)}: +1 token`);
      }
    } else {
      r.result = 'nobody';
      log(`Nobody got “${r.song.title}” (${r.song.year})`);
    }
    checkWin(); saveG(); render();
  }

  function placeWild(pid, d) {
    const p = player(pid);
    if (!p || p.tokens < G.wildCost || p.cards[d]) return;
    if (G.tokenMode === 'request') {
      pushUndo();
      p.tokens -= G.wildCost;
      G.queue = G.queue || [];
      G.queue.push({ d, by: pid, left: G.reqSongs });
      ui.wildFor = null;
      log(`${p.name} spends ${G.wildCost} tokens: ${G.reqSongs === 1 ? 'a song' : G.reqSongs + ' songs'} from the ${dLabel(d)} coming up`);
      saveG(); render();
      return;
    }
    pushUndo();
    p.tokens -= G.wildCost; p.cards[d] = { wild: true };
    ui.wildFor = null; ui.newSlot = pid + d;
    log(`${p.name} spends ${G.wildCost} tokens to unlock the ${dLabel(d)}`);
    checkWin(); saveG(); render();
  }

  function checkWin() {
    const w = G.players.find(p => G.decades.every(d => p.cards[d]));
    if (w && !G.over) { G.over = { id: w.id }; log(`${w.name} completed the collection!`); setTimeout(confetti, 250); }
  }

  // ---------- playback ----------
  async function resolveMedia(song) {
    if (S.source === 'spotify') {
      if (song.uri) return { kind: 'spotify', key: keyOf(song), uri: song.uri, id: song.uri.split(':').pop() };
      const r = await SpotifyApi.search(song);
      return r && { kind: 'spotify', key: keyOf(song), ...r };
    }
    const p = await Preview.find(song);
    return p && { kind: 'preview', key: keyOf(song), ...p };
  }

  function ensureSdk() {
    if (sdkDevice) return Promise.resolve(sdkDevice);
    if (!sdkPromise) sdkPromise = SpotifyApi.initPlayer('Needle Drop').then(id => (sdkDevice = id)).catch(e => { sdkPromise = null; throw e; });
    return sdkPromise;
  }

  function startPos() {
    if (S.start === 'skip') return 30000;
    if (S.start === 'random' && media && media.duration) return Math.floor(media.duration * (0.2 + Math.random() * 0.3));
    return 0;
  }

  const qrMode = () => (S.source === 'spotify' ? S.spotifyOut === 'qr' : S.previewOut === 'qr');

  async function startPlayback() {
    if (!media && G.round && G.round.song) {
      try { media = await resolveMedia(G.round.song); } catch (e) { return flash(playError(e), 'bad'); }
      if (!media) return flash('Could not find that song again. Skip it.', 'bad');
    }
    if (!media || qrMode()) { render(); return; }
    clearTimeout(stopTimer);
    try {
      if (media.kind === 'preview') {
        audio.src = media.url; audio.currentTime = 0;
        await audio.play();
      } else {
        const dev = S.spotifyOut === 'browser' ? await ensureSdk() : (S.deviceId || undefined);
        await SpotifyApi.play(media.uri, dev, startPos());
        media.dev = dev; media.started = true;
      }
      ui.playing = true;
      if (+S.stopAfter) stopTimer = setTimeout(pausePlayback, +S.stopAfter * 1000);
    } catch (e) {
      ui.playing = false;
      flash(playError(e), 'bad');
    }
    render();
  }

  function playError(e) {
    if (e && e.name === 'NotAllowedError') return 'The browser blocked autoplay. Press Play.';
    if (e && (e.reason === 'NO_ACTIVE_DEVICE' || e.status === 404)) return 'No active Spotify device. Open Spotify on the device, play anything for a second, then refresh devices in setup.';
    if (e && (e.reason === 'PREMIUM_REQUIRED' || e.status === 403)) return 'Spotify said no: playback control needs Premium (' + e.message + ').';
    return (e && e.message) || 'Playback failed.';
  }

  async function pausePlayback() {
    clearTimeout(stopTimer);
    ui.playing = false;
    if (media && media.kind === 'preview') audio.pause();
    else if (media && media.started) await SpotifyApi.pause(media.dev).catch(() => {});
    render();
  }
  async function resumePlayback() {
    if (!media || (media.kind === 'spotify' && !media.started)) return startPlayback();
    try {
      if (media.kind === 'preview') { if (!audio.src) return startPlayback(); await audio.play(); }
      else await SpotifyApi.resume(media.dev);
      ui.playing = true;
    } catch (e) { flash(playError(e), 'bad'); }
    render();
  }
  async function stopPlayback() {
    clearTimeout(stopTimer);
    const was = ui.playing; ui.playing = false;
    audio.pause();
    if (was && media && media.kind === 'spotify' && media.started) await SpotifyApi.pause(media.dev).catch(() => {});
  }
  audio.addEventListener('ended', () => { ui.playing = false; render(); });

  let unlocked = false;
  function unlockAudio() {
    if (unlocked) return; unlocked = true;
    // Safari only lets audio start from a tap; "touch" the element during the first tap.
    try { audio.muted = true; const p = audio.play(); if (p) p.catch(() => {}); audio.pause(); audio.muted = false; } catch { /* ignore */ }
  }

  function b64url(str) { return btoa(unescape(encodeURIComponent(str))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function shareUrl() {
    if (!media) return '';
    if (media.kind === 'spotify') return 'https://open.spotify.com/track/' + media.id;
    const payload = media.url.startsWith(ITUNES) ? { a: media.url.slice(ITUNES.length) } : { u: media.url };
    return new URL('play.html', location.href).href.split('#')[0] + '#' + b64url(JSON.stringify(payload));
  }
  function qrSvg(text) {
    const qr = qrcode(0, 'L'); qr.addData(text); qr.make();
    return qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  }

  // ---------- Spotify setup actions ----------
  async function spRefresh() {
    if (!SpotifyApi.isConnected()) { ui.spUser = null; ui.devices = []; render(); return; }
    try {
      ui.spUser = await SpotifyApi.me();
      ui.devices = await SpotifyApi.devices().catch(() => []);
      if (!ui.myPlaylists) loadMyPlaylists();
    } catch (e) { flash(e.message, 'bad'); if (!SpotifyApi.isConnected()) ui.spUser = null; }
    render();
  }
  async function loadMyPlaylists() {
    try { ui.myPlaylists = await SpotifyApi.myPlaylists(); } catch (e) { ui.myPlaylists = []; }
    render();
  }
  function playlistError(e) {
    return e.status === 403 || e.status === 404
      ? 'Spotify only lets this app read playlists you own or collaborate on. Copy it into a playlist of your own (or ask to be a collaborator) and try again.'
      : e.message;
  }
  async function addPlaylist(input, refreshId) {
    if (!input) return flash('Pick a playlist or paste a link first.', 'bad');
    ui.busy = true; render();
    try {
      const pl = await SpotifyApi.playlist(input);
      if (!pl.songs.length) throw new Error('That playlist has no songs Spotify will share.');
      const old = (S.lists || []).find(l => l.id === pl.id);
      if (old) {
        // keep corrected years from earlier games
        const fixed = new Map(old.songs.filter(x => x.checked).map(x => [keyOf(x), x.year]));
        old.songs = pl.songs.map(x => fixed.has(keyOf(x)) ? { ...x, year: fixed.get(keyOf(x)), checked: true } : x);
        old.name = pl.name;
        flash(`Updated “${pl.name}”: ${pl.songs.length} songs.`, 'ok');
      } else {
        S.lists = [...(S.lists || []), { id: pl.id, name: pl.name, songs: pl.songs, on: true }];
        flash(`Added “${pl.name}”: ${pl.songs.length} songs.`, 'ok');
      }
      saveS();
      setTimeout(checkAllYears, 0);
    } catch (e) { flash(playlistError(e), 'bad'); }
    ui.busy = false; render();
  }
  function listSummary(l) {
    const ys = l.songs.map(x => x.year).sort((a, b) => a - b);
    const done = l.songs.filter(x => x.checked).length;
    const fixed = l.songs.filter(x => x.albumYear && x.albumYear !== x.year).length;
    const status = done < l.songs.length
      ? `<span id="chk-${esc(l.id)}">Checking years ${done}/${l.songs.length}…</span>`
      : `years checked${fixed ? `, ${fixed} corrected` : ''}`;
    return ys.length ? `${ys.length} songs · ${ys[0]}–${ys[ys.length - 1]} · ${status}` : 'empty';
  }

  // ---------- rendering ----------
  const ICON_SUN = '<svg class="sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/></svg>';
  const ICON_MOON = '<svg class="moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>';

  function topbar(extra = '') {
    return `<header class="topbar"><div class="topbar-inner">
      <a class="brand" href="./" data-act="home"><img class="brand-icon" src="icon.svg" alt="" width="30" height="30"><span>Needle Drop</span><span class="brand-sub">quiz</span></a>
      <span class="spacer"></span>${extra}
      <button class="btn tiny ghost" data-act="rules">How to play</button>
      <button class="icon-btn" data-act="theme" title="Light / dark" aria-label="Light / dark">${ICON_SUN}${ICON_MOON}</button>
    </div></header>`;
  }

  function rulesHTML() {
    const mode = G ? G.tokenMode : S.tokenMode;
    const cost = G ? G.wildCost : mode === 'request' ? +S.requestCost : +S.tokenCost;
    const n = G ? G.reqSongs : +S.requestSongs;
    return `<div class="overlay" data-act="closeModal"><div class="modal" data-stop>
      <h2>How to play</h2>
      <ol>
        <li><b>The host presses “New song”.</b> The music plays but the screen only shows a spinning record. No peeking!</li>
        <li><b>Everyone guesses.</b> First to shout the <b>artist or title</b> <i>and</i> the right <b>decade</b> wins the round. The host has the final say. Agree on house rules before you start!</li>
        <li><b>Reveal</b>, and the host taps the winner. The card goes into that player's slot for its decade.</li>
        <li><b>Every correct answer earns a token</b>, even when you already have that decade.</li>
        ${mode === 'request'
          ? `<li><b>Spend ${cost} tokens to request a decade:</b> the next ${n === 1 ? 'song comes' : n + ' songs come'} from a decade you still need. Everyone hears that decade, so it's a race to name the song. You still have to win it!</li>`
          : cost ? `<li><b>Collect ${cost} tokens</b> to unlock any empty decade. Great for the decade you keep missing!</li>` : ''}
        <li><b>First to fill every decade wins.</b></li>
      </ol>
      <p class="muted small">Keyboard for the host: <b>Enter</b> = new song / reveal / next, <b>Space</b> = play/pause, <b>U</b> = undo.</p>
      <div class="close-row"><button class="btn primary" data-act="closeModal">Got it</button></div>
    </div></div>`;
  }

  function setupHTML() {
    const counts = deckCounts();
    const total = fullDeck().length;
    const sp = SpotifyApi.isConnected();
    const players = S.players.map((n, i) => `<div class="prow">
        <span class="dot" style="--c:${COLORS[i % COLORS.length]}"></span>
        <input data-field="player" data-i="${i}" value="${esc(n)}" placeholder="Player ${i + 1}" maxlength="24" autocomplete="off">
        <button class="btn tiny ghost danger" data-act="rmPlayer" data-i="${i}" aria-label="Remove" ${S.players.length < 2 ? 'disabled' : ''}>✕</button>
      </div>`).join('');
    const chips = ALL_DECADES.map(d => `<button class="chip" style="--c:${dVar(d)}" data-act="toggleDecade" data-d="${d}" aria-pressed="${S.decades.includes(d)}">
        <b>${dLabel(d)}</b><small>${counts[d] || 0} songs</small></button>`).join('');
    const radio = (name, val, cur, title, desc) => `<label class="option"><input type="radio" name="${name}" value="${val}" data-field="${name}" ${cur === val ? 'checked' : ''}><span><b>${title}</b><small>${desc}</small></span></label>`;

    const previewPanel = `<div class="sub">
      <div class="field"><span>Where does the music play?</span></div>
      <div class="options">
        ${radio('previewOut', 'here', S.previewOut, 'Play here + QR', 'Plays on this device right away. A QR button is there too if a phone should play it instead.')}
        ${radio('previewOut', 'qr', S.previewOut, 'QR only', 'Nothing plays here. A phone scans the code and plays the clip. The title stays hidden there too.')}
      </div>
      <p class="note">Clips are about 30 seconds long and come from Apple Music (Deezer as backup). No account needed.</p>
    </div>`;

    const devOpts = ui.devices.map(d => `<option value="${esc(d.id)}" ${d.id === S.deviceId ? 'selected' : ''}>${esc(d.name)} (${esc(d.type)})${d.is_active ? ' • active' : ''}</option>`).join('');
    const spotifyPanel = `<div class="sub">
      ${sp ? `<div class="row"><div class="status-line ok"><span class="led"></span>Connected${ui.spUser ? ' as ' + esc(ui.spUser.display_name || ui.spUser.id) : ''}</div>
             <button class="btn tiny ghost" data-act="spLogout">Disconnect</button></div>`
           : `<div class="status-line"><span class="led"></span>Not connected</div>
              <div class="field"><span>Spotify Client ID</span>
                <div class="row"><input id="sp-cid" value="${esc(SpotifyApi.clientId())}" placeholder="32 characters from developer.spotify.com" autocomplete="off" spellcheck="false">
                <button class="btn primary" data-act="spLogin">Connect Spotify</button></div></div>
              <details class="help"><summary>One-time setup (5 minutes)</summary><ol>
                <li>Go to <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noopener">developer.spotify.com/dashboard</a> and log in with your <b>Premium</b> account.</li>
                <li>Click <b>Create app</b>. Any name and description works. <b>Website</b> can be left empty.</li>
                <li>Under <b>Redirect URIs</b>, paste exactly <code>${esc(SpotifyApi.redirectUri())}</code> <button class="btn tiny" data-act="copyRedirect">Copy</button> and press <b>Add</b>. It should then appear as a line under the box.</li>
                <li>Tick the terms box and press <b>Save</b>.</li>
                <li>If your app page has an <b>APIs used</b> setting, tick <b>Web API</b> and <b>Web Playback SDK</b>. No such setting? Skip this step.</li>
                <li>Copy the <b>Client ID</b> (under Basic Information) into the box above and press <b>Connect Spotify</b>.</li>
                <li>Friends with their own Spotify account? Add them under <b>User Management</b> (max 5). You only need it for the host.</li>
              </ol></details>`}
      <div class="field" style="margin-top:14px"><span>Where does the music play?</span></div>
      <div class="options">
        ${radio('spotifyOut', 'browser', S.spotifyOut, 'In this browser', 'This page becomes a Spotify speaker. Nothing gives the song away. Premium.')}
        ${radio('spotifyOut', 'device', S.spotifyOut, 'On a Spotify device', 'Phone, PC or smart speaker running Spotify. Keep its screen out of sight!')}
        ${radio('spotifyOut', 'qr', S.spotifyOut, 'QR only', 'Nothing plays here; the code opens the song in the Spotify app. That screen shows the title, so whoever scans keeps the phone face down.')}
      </div>
      ${S.spotifyOut === 'device' ? `<div class="field"><span>Device</span><div class="row">
          <select data-field="deviceId"><option value="">Whatever is active</option>${devOpts}</select>
          <button class="btn" data-act="spDevices" ${sp ? '' : 'disabled'}>⟳ Refresh</button></div>
          <p class="note">Device missing? Open Spotify on it and play anything for a second, then refresh.</p></div>` : ''}
      ${S.spotifyOut !== 'qr' ? `<div class="row" style="margin-top:10px">
        <label class="field" style="flex:1"><span>Start the song</span><select data-field="start">
          <option value="start" ${S.start === 'start' ? 'selected' : ''}>From the beginning</option>
          <option value="skip" ${S.start === 'skip' ? 'selected' : ''}>Skip the intro (30 s in)</option>
          <option value="random" ${S.start === 'random' ? 'selected' : ''}>Random point (harder)</option></select></label>
        <label class="field" style="flex:1"><span>Auto-pause after</span><select data-field="stopAfter">
          ${[0, 15, 30, 45, 60].map(v => `<option value="${v}" ${+S.stopAfter === v ? 'selected' : ''}>${v ? v + ' seconds' : 'Never'}</option>`).join('')}</select></label></div>` : ''}
    </div>`;

    return `${topbar()}<main class="main">
      <div class="hero"><h1>Name the tune. <em>Collect the decades.</em></h1>
        <p>A song plays, nobody sees what it is. First to name it and its decade claims the card. Fill a card for every decade to win.</p></div>
      <div class="setup-grid">
        <section class="card"><h2><span class="step">1</span>Players</h2>
          ${players}
          <button class="btn ghost" data-act="addPlayer" ${S.players.length >= 10 ? 'disabled' : ''}>+ Add player</button>
        </section>
        <section class="card"><h2><span class="step">2</span>Songs <span class="pill">${total} in the deck</span></h2>
          <p class="note" style="margin-top:-6px">Tick the lists to draw from this game. Mix as many as you like.</p>
          <label class="check"><input type="checkbox" data-field="useBuiltIn" ${S.useBuiltIn ? 'checked' : ''}><span><b>Built-in hits</b> <span class="muted small">${SONGS.length} songs · 1951–2025</span></span></label>
          ${(S.lists || []).map(l => `<div class="listrow">
            <label class="check"><input type="checkbox" data-field="listOn" data-id="${esc(l.id)}" ${l.on ? 'checked' : ''}><span><b>${esc(l.name)}</b> <span class="muted small">${listSummary(l)}</span></span></label>
            ${l.id !== 'imported' ? `<button class="btn tiny ghost" data-act="refreshList" data-id="${esc(l.id)}" title="Fetch the latest songs from Spotify" ${sp && !ui.busy ? '' : 'disabled'}>⟳</button>` : ''}
            <button class="btn tiny ghost danger" data-act="rmList" data-id="${esc(l.id)}" title="Remove this list">✕</button></div>`).join('')}
          <div class="sub">
            <div class="field"><span>Add a Spotify playlist</span></div>
            ${sp ? `${ui.myPlaylists && ui.myPlaylists.length ? `<div class="row"><select id="pl-pick"><option value="">Your playlists…</option>${ui.myPlaylists.filter(p => !(S.lists || []).some(l => l.id === p.id)).map(p => `<option value="${esc(p.id)}">${esc(p.name)}${p.total != null ? ` (${p.total})` : ''}</option>`).join('')}</select>
                <button class="btn" data-act="addPick" ${ui.busy ? 'disabled' : ''}>Add</button></div>` : ui.myPlaylists ? '' : '<p class="note">Loading your playlists…</p>'}
              <div class="row" style="margin-top:8px"><input id="pl-url" placeholder="…or paste a playlist link" autocomplete="off"><button class="btn" data-act="addUrl" ${ui.busy ? 'disabled' : ''}>Add</button></div>
              <p class="note">Only playlists you own or collaborate on (a Spotify rule). Years come from the album. Re-releases get corrected when a song is drawn, and the host can fix a year on the revealed card.</p>`
            : `<p class="note">Connect Spotify under <b>3 · Music</b> to add your own playlists. You can still play them as Quick previews afterwards.</p>
               ${S.source !== 'spotify' ? '<button class="btn tiny" data-act="goSpotify">Set up Spotify</button>' : ''}`}
          </div>
          <details class="help" ${S.customText ? 'open' : ''}><summary>Type in your own songs</summary>
            <p class="note">One per line: <code>Artist - Title - Year</code> (use the original release year).</p>
            <textarea data-field="customText" placeholder="Kent - Musik non stop - 2000&#10;Lisa Ekdahl - Vem vet - 1994">${esc(S.customText)}</textarea>
          </details>
        </section>
        <section class="card span-all"><h2><span class="step">3</span>Music</h2>
          <div class="options">
            ${radio('source', 'preview', S.source, 'Quick previews', '30-second clips, no login. Works right away.')}
            ${radio('source', 'spotify', S.source, 'Spotify', 'Full songs from Spotify. Needs Premium and a one-time setup.')}
          </div>
          ${S.source === 'spotify' ? spotifyPanel : previewPanel}
        </section>
        <section class="card"><h2><span class="step">4</span>Decades to collect</h2>
          <div class="chips">${chips}</div>
          <p class="note">You need one card from each chosen decade to win. More decades = longer game (7 decades ≈ 45 min with 4 players).</p>
        </section>
        <section class="card"><h2><span class="step">5</span>House rules</h2>
          <p class="note" style="margin-top:-4px">Every correct answer earns a token. What are tokens for?</p>
          <div class="options">
            ${radio('tokenMode', 'unlock', S.tokenMode, 'Unlock a decade', 'Spend tokens to fill any empty decade straight away.')}
            ${radio('tokenMode', 'request', S.tokenMode, 'Request a decade', 'Spend tokens so the next songs come from a decade you need. You still have to win them!')}
          </div>
          ${S.tokenMode === 'request'
            ? `<div class="row" style="margin-top:10px">
                <label class="field" style="flex:1"><span>Cost</span><select data-field="requestCost">
                  ${[2, 3, 4, 5].map(v => `<option value="${v}" ${+S.requestCost === v ? 'selected' : ''}>${v} tokens</option>`).join('')}</select></label>
                <label class="field" style="flex:1"><span>Songs per request</span><select data-field="requestSongs">
                  ${[1, 2, 3, 5].map(v => `<option value="${v}" ${+S.requestSongs === v ? 'selected' : ''}>${v} song${v > 1 ? 's' : ''}</option>`).join('')}</select></label></div>`
            : `<label class="field"><span>Cost</span><select data-field="tokenCost">
                ${[3, 4, 5, 6, 8, 0].map(v => `<option value="${v}" ${+S.tokenCost === v ? 'selected' : ''}>${v ? `${v} tokens unlock any empty decade` : 'Off (no unlocking)'}</option>`).join('')}</select></label>`}
        </section>
      </div>
      <div class="startbar">
        <button class="btn primary big" data-act="start">Start game ▶</button>
        ${G && !G.over ? '<button class="btn" data-act="resume">Back to current game</button>' : ''}
      </div>
    </main>`;
  }

  function stageHTML() {
    const r = G.round;
    const st = r ? r.status : 'idle';
    const revealed = st === 'revealed';
    const d = revealed ? decadeOf(r.song.year) : null;
    const spin = st === 'loading' ? 'loading' : (ui.playing || (st === 'playing' && qrMode())) ? 'spin' : '';
    let card;
    if (revealed) {
      card = `<div class="songcard front ${ui.justRevealed ? 'flip' : ''}" style="--c:${dVar(d)}">
        ${media && media.art && media.key === keyOf(r.song) ? `<img class="art" src="${esc(media.art)}" alt="">` : ''}
        <div class="year">${r.song.year}</div>
        <div class="title">${esc(r.song.title)}</div>
        <div class="artist">${esc(r.song.artist)}</div>
        <span class="dbadge">${dLabel(d)}</span>
        ${r.song.albumYear && r.song.albumYear !== r.song.year ? `<div class="yearnote">First released ${r.song.year}${r.song.yearSrc && r.song.yearSrc !== 'host' ? ` (${esc(r.song.yearSrc)})` : ''}. Spotify album says ${r.song.albumYear}.</div>` : ''}
        ${r.song.added ? '<div class="yearnote">Added from the built-in hits</div>' : ''}</div>`;
    } else {
      const rq = st === 'playing' && r.req;
      card = `<div class="songcard back"><div class="q ${st === 'playing' ? '' : 'dim'}">?</div>
        <div class="cap">${st === 'loading' ? 'Shuffling…' : st === 'playing' ? 'Mystery track #' + G.roundNo : 'Ready'}</div>
        ${rq ? `<span class="dbadge" style="--c:${dVar(rq.d)}">${dLabel(rq.d)}</span><div class="cap" style="margin-top:4px">Requested by ${esc((player(rq.by) || {}).name || '?')}</div>` : ''}</div>`;
    }
    const deck = `<div class="deck"><div class="turntable ${spin}"><div class="vinyl"><div class="vinyl-label" style="--c:${revealed ? dVar(d) : 'var(--accent)'}"></div></div></div>${card}</div>`;

    let status = '', controls = '', main = '', qr = '', award = '';
    const link = shareUrl();
    const showQr = st === 'playing' && (qrMode() || ui.showQR) && link;
    if (st === 'idle') {
      status = G.roundNo ? '' : 'Everyone ready? Eyes off the screen!';
      main = `<button class="btn primary big" data-act="newSong">▶ New song <kbd>Enter</kbd></button>`;
    } else if (st === 'loading') {
      status = 'Finding a song…';
      main = `<button class="btn primary big" disabled>Shuffling…</button>`;
    } else if (st === 'playing') {
      status = qrMode() ? 'Scan the code to play the song' : ui.playing ? 'Now playing… who knows it?' : 'Paused';
      const canCtl = !qrMode();
      controls = `${canCtl ? `<button class="btn" data-act="togglePlay">${ui.playing ? '❚❚ Pause' : '▶ Play'}</button>
          <button class="btn" data-act="replay">⟲ Replay</button>` : ''}
        <button class="btn" data-act="toggleQR" ${link ? '' : 'disabled'}>${showQr && !qrMode() ? 'Hide QR' : 'QR code'}</button>
        ${link ? `<a class="btn" href="${esc(link)}" target="_blank" rel="noopener" title="${media && media.kind === 'spotify' ? 'Opens Spotify, which shows the title' : 'Opens a hidden player'}">↗ Link</a>` : ''}
        <button class="btn ghost" data-act="skip" title="Skip this song without scoring">Skip</button>`;
      main = `<button class="btn primary big" data-act="reveal">Reveal <kbd>Enter</kbd></button>`;
      if (showQr) {
        qr = `<div class="qr-box"><div class="qr">${qrSvg(link)}</div>
          <p class="small muted">${media.kind === 'spotify' ? 'Opens Spotify, which <b>shows the title</b>. Scanner: put the phone face down!' : 'Opens a player that never shows the title.'}</p></div>`;
      }
    } else if (revealed) {
      const done = r.winner !== undefined;
      status = '';
      controls = `<button class="btn" data-act="togglePlay">${ui.playing ? '❚❚ Pause' : '▶ Play'}</button>
        ${done ? '' : '<button class="btn ghost" data-act="fixYear" title="Wrong year? Correct it before scoring">✎ Fix year</button>'}`;
      const who = G.players.map(p => `<button class="btn pbtn" style="--c:${p.color}" data-act="award" data-p="${p.id}" aria-pressed="${r.winner === p.id}" ${done ? 'disabled' : ''}>${esc(p.name)}</button>`).join('');
      let result = '';
      if (done) {
        const p = r.winner && player(r.winner);
        result = r.result === 'filled' ? `<div class="result big-win" style="--c:${p.color}">${esc(p.name)} fills the ${dLabel(d)}! +1 token</div>`
          : r.result === 'dupe' ? `<div class="result" style="--c:${p.color}">${esc(p.name)} already had the ${dLabel(d)}, so just +1 token.</div>`
          : r.result === 'outside' ? `<div class="result" style="--c:${p.color}">The ${dLabel(d)} aren't in this game: ${esc(p.name)} gets +1 token.</div>`
          : `<div class="result">Nobody gets this one.</div>`;
      }
      award = `<div class="award"><h3>Who won the card?</h3>
        <div class="who">${who}<button class="btn ghost" data-act="award" data-p="" ${done ? 'disabled' : ''}>Nobody</button></div>
        ${result}</div>`;
      main = done && !G.over ? `<button class="btn primary big" data-act="newSong">Next song ▶ <kbd>Enter</kbd></button>` : '';
    }
    return `<section class="stage card">${deck}
      <div class="stage-status">${status}</div>
      ${(G.queue || []).length ? `<div class="queue-note">Coming up: ${G.queue.map(q => `<span class="dbadge" style="--c:${dVar(q.d)}">${dLabel(q.d)} ×${q.left}</span> ${esc((player(q.by) || {}).name || '')}`).join(', ')}</div>` : ''}
      ${controls ? `<div class="controls">${controls}</div>` : ''}
      ${qr}
      ${revealed ? award : ''}
      ${main ? `<div class="main-action">${main}</div>` : ''}
    </section>`;
  }

  function boardsHTML() {
    const r = G.round;
    const target = r && r.status === 'revealed' ? decadeOf(r.song.year) : null;
    const best = Math.max(...G.players.map(p => Object.keys(p.cards).length));
    return `<section class="boards ${G.players.length > 4 ? 'many' : ''}">${G.players.map(p => {
      const n = G.decades.filter(d => p.cards[d]).length;
      const picking = ui.wildFor === p.id;
      const slots = G.decades.map(d => {
        const c = p.cards[d];
        const isNew = ui.newSlot === p.id + d ? ' new' : '';
        if (c && c.wild) return `<div class="slot wild${isNew}" style="--d:${dVar(d)}" title="Unlocked with tokens"><b>★</b>${dLabel(d)}</div>`;
        if (c) return `<div class="slot filled${isNew}" style="--d:${dVar(d)}" title="${esc(c.artist)} – ${esc(c.title)} (${c.year})"><b>${c.year}</b><span>${esc(c.title)}</span></div>`;
        if (picking) return `<button class="slot pick" style="--d:${dVar(d)}" data-act="placeWild" data-p="${p.id}" data-d="${d}"><span class="dl">${dLabel(d)}</span>${G.tokenMode === 'request' ? 'Request' : 'Unlock ★'}</button>`;
        return `<div class="slot${target === d ? ' target' : ''}" style="--d:${dVar(d)}"><span class="dl">${dLabel(d)}</span></div>`;
      }).join('');
      const coins = (p.tokens ? Array.from({ length: Math.min(p.tokens, 10) }, () => '<span class="coin"></span>').join('') : '')
        + `<span class="${p.tokens ? '' : 'muted '}small">&nbsp;${p.tokens}${G.wildCost ? ` / ${G.wildCost}` : ''} tokens</span>`;
      const canWild = G.wildCost && p.tokens >= G.wildCost && n < G.decades.length && !G.over;
      return `<div class="board ${n === best && n > 0 ? 'leader' : ''}" style="--c:${p.color}">
        <div class="board-head"><span class="pname">${esc(p.name)}</span>${n === best && n > 0 ? '<span class="crown" title="Leading">♛</span>' : ''}
          <span class="progress">${n}<small> / ${G.decades.length}</small></span></div>
        <div class="bar"><i style="width:${(100 * n) / G.decades.length}%"></i></div>
        <div class="slots" style="--n:${G.decades.length}">${slots}</div>
        <div class="board-foot"><span class="coins" title="Tokens">${coins}</span>
          ${G.wildCost ? `<button class="btn tiny ${picking ? 'primary' : ''}" data-act="wild" data-p="${p.id}" ${canWild || picking ? '' : 'disabled'}>${picking ? 'Cancel' : G.tokenMode === 'request' ? `♪ Request a decade (${G.wildCost})` : `★ Unlock a decade (${G.wildCost})`}</button>` : ''}</div>
      </div>`;
    }).join('')}</section>`;
  }

  function winnerHTML() {
    const w = player(G.over.id);
    const standings = [...G.players].sort((a, b) => Object.keys(b.cards).length - Object.keys(a.cards).length || b.tokens - a.tokens)
      .map(p => `<div><span class="dot" style="--c:${p.color}"></span>${esc(p.name)}<b>${Object.keys(p.cards).filter(k => G.decades.includes(+k)).length} / ${G.decades.length}</b></div>`).join('');
    return `<div class="overlay"><div class="modal winner" style="--c:${w.color}">
      <div class="trophy">🏆</div><h2>${esc(w.name)} wins!</h2>
      <p class="muted">Every decade collected after ${G.roundNo} songs.</p>
      <div class="standings">${standings}</div>
      <div class="close-row" style="justify-content:center">
        <button class="btn" data-act="undo">Undo</button>
        <button class="btn" data-act="toSetup">New setup</button>
        <button class="btn primary" data-act="rematch">Rematch ▶</button></div>
    </div></div>`;
  }

  function gameHTML() {
    const extra = `<span class="pill">Song ${G.roundNo}</span>
      <button class="btn tiny" data-act="undo" ${undoStack.length ? '' : 'disabled'} title="Undo (U)">↶ Undo</button>
      <button class="btn tiny ghost" data-act="toSetup">Setup</button>`;
    const logItems = G.log.slice(0, 10).map(l => `<li><span class="n">#${l.n}</span>${esc(l.text)}</li>`).join('');
    return `${topbar(extra)}<main class="main"><div class="game-grid">
        ${stageHTML()}
        <div>${boardsHTML()}
          ${logItems ? `<section class="card log"><h2>Latest</h2><ol>${logItems}</ol></section>` : ''}
        </div>
      </div></main>
      ${G.over ? winnerHTML() : ''}`;
  }

  function render() {
    const app = $('#app');
    app.innerHTML = (ui.screen === 'setup' || !G ? setupHTML() : gameHTML()) + (ui.modal === 'rules' ? rulesHTML() : '');
    ui.justRevealed = false;
  }

  // ---------- events ----------
  document.addEventListener('click', async e => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    if (el.dataset.act === 'closeModal' && e.target.closest('[data-stop]') && !e.target.closest('button')) return;
    const act = el.dataset.act;
    if (el.tagName === 'A' && act !== 'home') return;
    e.preventDefault();
    const pid = el.dataset.p;
    switch (act) {
      case 'home': ui.screen = G ? ui.screen : 'setup'; render(); break;
      case 'rules': ui.modal = 'rules'; render(); break;
      case 'closeModal': ui.modal = null; render(); break;
      case 'theme': {
        const light = document.documentElement.dataset.theme !== 'light';
        if (light) document.documentElement.dataset.theme = 'light'; else delete document.documentElement.dataset.theme;
        localStorage.setItem('nd_theme', light ? 'light' : 'dark');
        break;
      }
      case 'addPlayer': S.players.push(''); saveS(); render(); { const ins = document.querySelectorAll('[data-field="player"]'); ins[ins.length - 1].focus(); } break;
      case 'rmPlayer': S.players.splice(+el.dataset.i, 1); saveS(); render(); break;
      case 'toggleDecade': {
        const d = +el.dataset.d;
        S.decades = S.decades.includes(d) ? S.decades.filter(x => x !== d) : [...S.decades, d].sort((a, b) => a - b);
        saveS(); render(); break;
      }
      case 'spLogin': {
        SpotifyApi.setClientId($('#sp-cid').value);
        try { await SpotifyApi.login(); } catch (err) { flash(err.message, 'bad'); }
        break;
      }
      case 'spLogout': SpotifyApi.logout(); sdkDevice = null; sdkPromise = null; ui.spUser = null; render(); break;
      case 'spDevices': await spRefresh(); break;
      case 'copyRedirect': navigator.clipboard.writeText(SpotifyApi.redirectUri()).then(() => flash('Copied!', 'ok')); break;
      case 'addPick': await addPlaylist($('#pl-pick') && $('#pl-pick').value); break;
      case 'addUrl': await addPlaylist($('#pl-url') && $('#pl-url').value.trim()); break;
      case 'refreshList': await addPlaylist(el.dataset.id); break;
      case 'rmList': {
        const l = S.lists.find(x => x.id === el.dataset.id);
        if (l && confirm(`Remove “${l.name}” from your saved lists?`)) { S.lists = S.lists.filter(x => x !== l); saveS(); render(); }
        break;
      }
      case 'goSpotify': S.source = 'spotify'; saveS(); render(); document.querySelector('[value="spotify"]').scrollIntoView({ block: 'center' }); break;
      case 'fixYear': fixYear(); break;
      case 'start':
        if (G && !G.over && G.roundNo > 0 && !confirm('Start a new game? The current game will be lost.')) return;
        startGame(false); break;
      case 'resume': ui.screen = 'game'; render(); break;
      case 'toSetup': ui.screen = 'setup'; render(); window.scrollTo(0, 0); break;
      case 'rematch': startGame(true); break;
      case 'newSong': await newSong(); break;
      case 'skip': if (G.round && G.round.song) log(`Skipped “${G.round.song.title}”`); await newSong(); break;
      case 'reveal': reveal(); break;
      case 'togglePlay': ui.playing ? await pausePlayback() : await resumePlayback(); break;
      case 'replay': await startPlayback(); break;
      case 'toggleQR': ui.showQR = !ui.showQR; render(); break;
      case 'award': award(pid || null); break;
      case 'wild': ui.wildFor = ui.wildFor === pid ? null : pid; render(); break;
      case 'placeWild': placeWild(pid, +el.dataset.d); break;
      case 'undo': undo(); break;
    }
  });

  document.addEventListener('input', e => {
    const f = e.target.dataset && e.target.dataset.field;
    if (!f) return;
    const t = e.target;
    if (f === 'player') { S.players[+t.dataset.i] = t.value; saveS(); return; }
    if (f === 'customText') { S.customText = t.value; saveS(); clearTimeout(window.__ct); window.__ct = setTimeout(() => { if (document.activeElement !== t) render(); }, 400); return; }
  });
  document.addEventListener('change', e => {
    const f = e.target.dataset && e.target.dataset.field;
    if (!f || f === 'player') return;
    const t = e.target;
    if (f === 'listOn') { const l = S.lists.find(x => x.id === t.dataset.id); if (l) l.on = t.checked; }
    else if (t.type === 'checkbox') S[f] = t.checked;
    else if (f === 'customText') S.customText = t.value;
    else S[f] = t.value;
    saveS();
    render();
    if (f === 'source' && S.source === 'spotify') spRefresh();
    if (f === 'spotifyOut' && S.spotifyOut === 'device') spRefresh();
  });

  document.addEventListener('keydown', e => {
    if (ui.screen !== 'game' || !G) return;
    if (e.target.closest('input, textarea, select') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (ui.modal && e.key === 'Escape') { ui.modal = null; render(); return; }
    const st = G.round ? G.round.status : 'idle';
    if (e.key === 'Enter') {
      e.preventDefault();
      if (G.over) return;
      if (st === 'idle' || (st === 'revealed' && G.round.winner !== undefined)) newSong();
      else if (st === 'playing') reveal();
    } else if (e.key === ' ') {
      if (st === 'playing' || st === 'revealed') { e.preventDefault(); ui.playing ? pausePlayback() : resumePlayback(); }
    } else if (e.key.toLowerCase() === 'u') undo();
  });

  // ---------- confetti ----------
  function confetti() {
    const c = $('#confetti'); c.hidden = false;
    const ctx = c.getContext('2d');
    const W = c.width = innerWidth, H = c.height = innerHeight;
    const cols = ['#ff3d7f', '#39c6f4', '#f2c14e', '#8bd450', '#9d8cff', '#ff8a3d', '#2ee6b6'];
    const parts = Array.from({ length: 180 }, () => ({
      x: W / 2 + (Math.random() - .5) * 200, y: H * .35, vx: (Math.random() - .5) * 16, vy: -Math.random() * 16 - 4,
      s: 5 + Math.random() * 7, r: Math.random() * 6, vr: (Math.random() - .5) * .3, c: cols[rand(cols.length)],
    }));
    const t0 = performance.now();
    (function frame(t) {
      ctx.clearRect(0, 0, W, H);
      for (const p of parts) {
        p.vy += .38; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore();
      }
      if (t - t0 < 4500) requestAnimationFrame(frame); else { ctx.clearRect(0, 0, W, H); c.hidden = true; }
    })(t0);
  }

  // ---------- start ----------
  (async () => {
    if (G && G.round && G.round.status === 'loading') G.round = null;
    render();
    try {
      if (await SpotifyApi.handleRedirect()) { S.source = 'spotify'; saveS(); flash('Spotify connected!', 'ok'); ui.screen = 'setup'; }
    } catch (e) { flash(e.message, 'bad'); }
    if (SpotifyApi.isConnected()) await spRefresh(); else render();
    checkAllYears();
  })();
})();
