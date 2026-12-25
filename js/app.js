(() => {
  'use strict';
  if (window.NDOnline && NDOnline.isGuest()) { NDOnline.startGuest(); return; }
  if (window.NDChars) NDChars.onChange(() => render());   // your character changed: redraw, and the players get it with the state

  // ---------- helpers ----------
  const $ = (s, r = document) => r.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ALL_DECADES = [1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020];
  const decadeOf = y => Math.floor(y / 10) * 10;
  const dLabel = d => (d < 2000 ? `${String(d).slice(2)}s` : `${d}s`);
  const dVar = d => `var(--d${d})`;
  const COLORS = ['#ff3d7f', '#39c6f4', '#f2c14e', '#8bd450', '#9d8cff', '#ff8a3d', '#2ee6b6', '#ff5ad1', '#d4a373', '#e9eef5'];
  // Same song = same main artist + title, ignoring "- Remastered 2011", "(feat. …)", accents and punctuation.
  const normT = s => String(s || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/\s+-\s+.*$/, ' ').replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
  const mainA = a => normT(String(a || '').split(/\s+(?:&|feat\.?|ft\.?|x|with|and)\s+|,/i)[0]);
  const keyOf = s => s._k || `${mainA(s.artist)}|${normT(s.title)}`;
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
  const save = (k, v) => {
    try { localStorage.setItem(k, JSON.stringify(v)); }
    catch (e) { if (!save.warned) { save.warned = true; setTimeout(() => flash('This browser\'s storage is full. Remove a saved playlist you no longer use.', 'bad'), 0); } }
  };
  const rand = n => Math.floor(Math.random() * n);
  // A 4th value of 1 in a deck entry means MusicBrainz couldn't confirm the year (shown with a * on the card).
  // Film & games songs also say which film or game they're from, and which of the two it is.
  const deckSong = ([year, artist, title, u, from, kind, find], more) => ({ year, artist, title, ...(u ? { unsure: true } : {}), ...(from ? { from, kind, ...(find ? { find } : {}) } : {}), ...more });
  const fromText = s => s.from ? `${s.kind === 'game' ? '🎮 From the game' : '🎬 From the film'} ${s.from}` : '';
  const SONGS = (window.ND_SONGS || []).map(x => deckSong(x));
  const SONGS_SE = (window.ND_SONGS_SE || []).map(x => deckSong(x, { se: true }));
  const GENRES = (window.ND_GENRES || []).map(g => ({ ...g, songs: g.songs.map(x => deckSong(x, { genre: g.id })) }));
  const builtIn = () => [...(S.useBuiltIn ? SONGS : []), ...(S.useSwedish ? SONGS_SE : []), ...GENRES.filter(g => (S.genres || {})[g.id]).flatMap(g => g.songs)];
  const yearSpan = list => list.length ? `${Math.min(...list.map(s => s.year))}–${Math.max(...list.map(s => s.year))}` : '';
  const ITUNES = 'https://audio-ssl.itunes.apple.com/itunes-assets/';

  // ---------- state ----------
  const DEFAULTS = {
    players: ['', ''],
    chars: [],                // local play: each player's character, same order as players: { id, cfg, mood }
    decades: [1960, 1970, 1980, 1990, 2000, 2010, 2020],
    source: 'preview',        // 'preview' | 'spotify'
    previewOut: 'here',       // 'here' | 'qr'
    spotifyOut: 'browser',    // 'browser' | 'device' | 'qr'
    deviceId: '',
    start: 'start',           // 'start' | 'skip' | 'random'
    stopAfter: 0,             // seconds, 0 = off
    powers: { request: 3, block: 2, skip: 3, list: 1, unlock: 0 },   // token cost of each power-up (collect mode), 0 = off
    requestSongs: 3,          // "choose the next decade": how many songs come from that decade
    useBuiltIn: true,
    useSwedish: false,        // the built-in Swedish hits
    genres: {},               // built-in genre decks that are ticked, e.g. { metal: true }
    customText: '',
    lists: [],                // saved Spotify playlists: { id, name, songs, on }
    usePast: false,           // false = never draw past songs again
    records: {},              // all-time stats per player name: { games, wins, correct }
    mode: 'cards',            // 'cards' = collect decades, 'points' = everyone writes answers, 'turns' = players take turns picking the decade
    need: 1,                  // cards needed per decade (cards mode)
    answerRule: 'either',     // 'either' = artist or title is enough, 'both' = artist and title (only one of them = a token)
    artistMax: 2,             // max songs by the same artist per game, 0 = no limit
    pointSongs: 20,           // songs per game in the points modes, 0 = until you end it
    yearRule: 'exact',        // points modes: 'exact' or 'one' (a year off still counts)
    bonusQ: true,             // bonus questions after the reveal, when we have one for the song
    volume: 70,
    online: false,            // host an online game (players join with an invite link)
    onlineName: '',           // the host's own name online
    onlineId: '',             // keeps the invite link the same between visits
  };
  const S = Object.assign({}, DEFAULTS, load('nd_settings', {}));
  if (S.imported && S.imported.length) { S.lists = [...(S.lists || []), { id: 'imported', name: 'Imported songs', songs: S.imported, on: true }]; }
  delete S.imported; delete S.exactBonus; delete S.wildCost;
  {   // older saves had a single token rule: unlock a decade OR request one
    const old = load('nd_settings', {});
    S.powers = { ...DEFAULTS.powers, ...(old.powers || {}) };
    if (!old.powers && old.tokenMode) S.powers.unlock = old.tokenMode === 'unlock' ? (+old.tokenCost || 0) : 0;
    delete S.tokenMode; delete S.tokenCost; delete S.requestCost;
  }
  let G = load('nd_game', null);
  if (G && G.players) for (const p of G.players) for (const d of Object.keys(p.cards || {})) if (!Array.isArray(p.cards[d])) p.cards[d] = [p.cards[d]];
  if (G && !G.costs) G.costs = { unlock: G.tokenMode === 'request' ? 0 : +G.wildCost || 0, request: G.tokenMode === 'request' ? +G.wildCost || 0 : 0, block: 0, skip: 0, list: 0 };
  const ui = {
    screen: G && !G.over ? 'game' : 'setup',   // a finished game stays in History; opening the page again starts at setup
    modal: null, spUser: null, devices: [], spend: null, justRevealed: false,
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
  // A player's cards for a decade, as a list (older saved games stored a single card).
  const cardsOf = (p, d) => { const c = p.cards && p.cards[d]; return !c ? [] : Array.isArray(c) ? c : [c]; };
  const needN = () => (G && +G.need) || 1;
  const decDone = (p, d) => cardsOf(p, d).length >= needN();
  const nDone = p => G.decades.filter(d => decDone(p, d)).length;
  const nCards = p => G.decades.reduce((n, d) => n + Math.min(needN(), cardsOf(p, d).length), 0);
  const isPoints = () => !!(G && G.mode && G.mode !== 'cards');
  const MODES = { cards: 'Collect decades', points: 'Points', turns: 'Pick a decade' };
  const artistOk = s => !G.artistMax || ((G.artists || {})[mainA(s.artist)] || 0) < G.artistMax;
  const turnPlayer = () => G.players[(G.turn || 0) % G.players.length];
  const ptSum = x => (x ? ['a', 't', 'y', 'b'].filter(k => x[k]).length : 0);
  // Year not confirmed: a deck song MusicBrainz didn't know, or a playlist song dated by Spotify alone.
  // A year the host fixed counts as confirmed.
  const isSure = x => /^(MusicBrainz|host)/.test(x.yearSrc || '');
  const yearUnsure = x => !!x && x.yearSrc !== 'host' && (!!x.unsure || (!!x.list && !!x.checked && !isSure(x)));
  const UNSURE_TIP = 'Year not confirmed: MusicBrainz has no date for this song, so it may be off';
  const star = x => x && x.unsure ? `<sup class="ystar" title="${UNSURE_TIP}">*</sup>` : '';
  const chip = (w, extra = '') => `<span class="ychip${w.half ? ' half' : ''}" style="--d:${dVar(Math.min(2020, Math.max(1950, decadeOf(w.year))))}" title="${esc(w.title)} – ${esc(w.artist)}${w.half ? ' (half)' : ''}${w.pts ? ` · ${w.pts} p` : ''}${w.unsure ? ' · year not confirmed' : ''}">${w.year}${w.unsure ? '*' : ''}${extra}</span>`;
  // Bonus questions, matched to songs the same way songs are matched to each other.
  const TRIVIA = new Map(Object.entries(window.ND_TRIVIA || {}).map(([k, v]) => { const [artist, title] = k.split('|'); return [keyOf({ artist, title }), v]; }));
  const triviaFor = song => TRIVIA.get(keyOf(song)) || null;
  const HIST = 'nd_history';
  const loadHist = () => load(HIST, []);
  const saveHist = h => save(HIST, h.slice(-100));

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
  // Past songs live in their own small storage entry, read fresh every time, so a second tab or a full
  // playlist store can't lose them. A song counts as past if its name, Spotify track or ISRC matches.
  const PAST = 'nd_past';
  function loadPast() { try { return JSON.parse(localStorage.getItem(PAST)) || []; } catch (e) { return []; } }
  function savePast(list) { try { localStorage.setItem(PAST, JSON.stringify(list)); } catch (e) { flash('Could not save Past songs: browser storage is full.', 'bad'); } }
  function pastSet() {
    const set = new Set();
    for (const x of loadPast()) {
      set.add('k:' + x.k);
      if (x.uri) set.add('u:' + x.uri);
      if (x.isrc) set.add('i:' + String(x.isrc).toUpperCase());
    }
    return set;
  }
  const isPast = (song, set) => set.has('k:' + keyOf(song))
    || (!!song.uri && set.has('u:' + song.uri)) || (!!song.isrc && set.has('i:' + String(song.isrc).toUpperCase()));
  if (Array.isArray(S.past) && S.past.length) {   // move the old list over
    const have = loadPast(); const ks = new Set(have.map(x => x.k));
    savePast([...have, ...S.past.filter(x => !ks.has(x.k))]);
  }
  delete S.past;
  // All songs you can draw: ticked lists merged, each song once (even if it's in several lists),
  // minus songs that have come up before (unless "Past songs" is ticked).
  let deckMemo = null;   // only while render() runs
  function fullDeck() {
    const mk = S.usePast ? 'all' : 'new';
    if (deckMemo && deckMemo[mk]) return deckMemo[mk];
    const out = fullDeckRaw();
    if (deckMemo) deckMemo[mk] = out;
    return out;
  }
  function fullDeckRaw() {
    const map = new Map();
    const fromLists = (S.lists || []).filter(l => l.on).flatMap(l => l.songs.map(x => ({ ...x, list: l.id })));
    for (const s of [...builtIn(), ...parseCustom(S.customText).map(x => ({ ...x, custom: true })), ...fromLists]) {
      const k = keyOf(s);
      const have = map.get(k);
      if (!have) map.set(k, { ...s, _k: k, srcs: [srcOf(s)] });
      else {
        if (s.uri && !have.uri) have.uri = s.uri;
        if (s.isrc && !have.isrc) have.isrc = s.isrc;
        if (s.from && !have.from) { have.from = s.from; have.kind = s.kind; have.find = s.find; }
        if (!have.srcs.includes(srcOf(s))) have.srcs.push(srcOf(s));
      }
    }
    const past = S.usePast ? null : pastSet();
    return [...map.values()].filter(x => !past || !isPast(x, past));
  }
  // Which ticked list a song comes from, for the "Pick the playlist" power-up.
  const srcOf = s => s.list ? 'l:' + s.list : s.genre ? 'g:' + s.genre : s.se ? 'se' : s.custom ? 'custom' : 'hits';
  function activeLists() {
    if (deckMemo && deckMemo.lists) return deckMemo.lists;
    const out = [];
    if (S.useBuiltIn) out.push({ src: 'hits', name: 'Built-in hits' });
    if (S.useSwedish) out.push({ src: 'se', name: 'Svenska hits' });
    for (const g of GENRES) if ((S.genres || {})[g.id]) out.push({ src: 'g:' + g.id, name: g.name });
    for (const l of (S.lists || [])) if (l.on) out.push({ src: 'l:' + l.id, name: l.name });
    if (parseCustom(S.customText).length) out.push({ src: 'custom', name: 'Your own songs' });
    if (G) {   // how many songs each list still has for this game
      const used = new Set(G.used);
      const left = fullDeck().filter(s => G.decades.includes(decadeOf(s.year)) && !used.has(keyOf(s)) && artistOk(s));
      for (const l of out) l.left = left.filter(s => (s.srcs || []).includes(l.src)).length;
    }
    if (deckMemo) deckMemo.lists = out;
    return out;
  }
  function deckCounts() {
    const c = {};
    for (const s of fullDeck()) { const d = decadeOf(s.year); c[d] = (c[d] || 0) + 1; }
    return c;
  }
  // Marble bag: two marbles per decade, drawn without putting back, so every decade comes up about equally
  // often no matter how many songs it has. The bag is topped up before it runs empty, so nobody can work out
  // the last decade. Then a random YEAR inside that decade, then a song, so one busy year doesn't dominate.
  function draw(pool, useBag) {
    const by = {};
    for (const s of pool) (by[decadeOf(s.year)] = by[decadeOf(s.year)] || []).push(s);
    const ds = Object.keys(by).map(Number);
    if (!ds.length) return null;
    let d;
    if (useBag && G) {
      G.bag = (G.bag || []).filter(x => by[x]);
      if (G.bag.length <= 2) G.bag = shuffle([...G.bag, ...ds, ...ds]);
      d = G.bag.pop();
    } else d = ds[rand(ds.length)];
    const byYear = {};
    for (const s of by[d]) (byYear[s.year] = byYear[s.year] || []).push(s);
    const ys = Object.keys(byYear);
    const list = byYear[ys[rand(ys.length)]];
    return list[rand(list.length)];
  }

  // ---------- game ----------
  function startGame(samePlayers) {
    finalizeGame();
    const roster = isOnline() ? onlineRoster() : null;
    ensureChars(); if (samePlayers) ensureLooks();
    const local = roster ? null : samePlayers ? G.players.map(p => ({ name: p.name, cid: p.cid, look: localLook(p) }))
      : S.players.map((n, i) => ({ name: n.trim(), cid: (S.chars[i] || {}).id, look: S.chars[i] })).filter(x => x.name);
    const names = (roster || local).map(x => x.name);
    if (roster && roster.length < 2 && !confirm('Nobody has joined yet. Start anyway?')) return;
    if (!names.length) return flash('Add at least one player.', 'bad');
    if (!S.decades.length) return flash('Pick at least one decade.', 'bad');
    const counts = deckCounts();
    const empty = S.decades.filter(d => !counts[d]);
    if (S.mode === 'points' && !S.decades.some(d => counts[d])) return flash('No songs in the chosen decades. Tick more lists or decades.', 'bad');
    if (S.mode === 'turns' && empty.length) {
      if (!confirm(`Your lists have no songs from the ${empty.map(dLabel).join(', ')}. Picking that decade will pull in songs from the built-in hits. Start anyway?`)) return;
    } else if (S.mode === 'cards' && empty.length) {
      const names = empty.map(dLabel).join(', ');
      if (+S.powers.request) {
        if (!confirm(`Your lists have no songs from the ${names}. Players can still choose that decade with tokens, and songs will be pulled in from the built-in hits. Start anyway?`)) return;
      } else if (+S.powers.unlock) {
        if (!confirm(`Your lists have no songs from the ${names}. That decade can then only be unlocked with tokens. Start anyway?`)) return;
      } else return flash(`No songs for ${names}. Untick it or add songs.`, 'bad');
    }
    if (S.source === 'spotify' && !isOnline() && !SpotifyApi.isConnected()) return flash('Connect Spotify first, or switch to Quick previews.', 'bad');
    stopPlayback();
    // Each player keeps their character's colour on the board too (if two picked the same, the later one gets a free colour).
    const usedC = new Set();
    const colorFor = i => {
      const c = window.NDChars ? ((roster ? lookOf(roster[i].gid) : local[i].look || {}).cfg || {}).color : null;
      const pickC = c && !usedC.has(c) ? c : COLORS.find(x => !usedC.has(x)) || COLORS[i % COLORS.length];
      usedC.add(pickC); return pickC;
    };
    G = {
      players: names.map((name, i) => ({ id: 'p' + i, name, color: colorFor(i), cards: {}, tokens: START_TOKENS, points: 0, won: [], gid: roster ? roster[i].gid : undefined,
        ...(local && local[i].look ? { cid: local[i].cid, look: { cfg: local[i].look.cfg, mood: local[i].look.mood } } : {}) })),
      mode: MODES[S.mode] ? S.mode : 'cards',
      need: +S.need || 1,
      answerRule: S.answerRule === 'both' ? 'both' : 'either',
      artistMax: +S.artistMax || 0, artists: {},
      pointSongs: +S.pointSongs || 0, yearRule: S.yearRule, bonusQ: !!S.bonusQ,
      turn: 0, songs: [], started: Date.now(),
      decades: [...S.decades].sort((a, b) => a - b),
      costs: Object.fromEntries(Object.keys(DEFAULTS.powers).map(k => [k, +S.powers[k] || 0])),
      reqSongs: +S.requestSongs || 3,
      queue: [], blocks: [], listQueue: [],
      used: [], round: null, roundNo: 0, log: [], over: null,
    };
    undoStack = []; media = null; ui.screen = 'game'; ui.modal = null;
    saveG(); render(); window.scrollTo(0, 0);
  }

  // ---------- online (host side) ----------
  const isOnline = () => !!S.online;
  function onlineRoster() {
    return [{ name: (S.onlineName || '').trim() || 'Host', gid: 'host' }, ...NDOnline.guests()];
  }
  async function goOnline() {
    if (!NDOnline.configured()) { ui.onlineStatus = 'error'; ui.onlineErr = 'not set up in js/config.js'; render(); return; }
    if (!S.onlineId) S.onlineId = NDOnline.rid();
    S.online = true; saveS();
    ui.onlineStatus = 'starting'; render();
    try {
      await NDOnline.host(S.onlineId, {
        hostName: () => (S.onlineName || '').trim() || 'Host',
        onGuests: () => checkVotes(),   // someone joined or left: the majority may have changed
        onMessage: (c, m) => {
          if (m.t === 'buzz') onlineBuzz(c.gid, c.name, m.n);
          else if (m.t === 'vote' && VOTE_KINDS[m.k]) castVote(c.gid, m.k, !!m.on, m.n);
          else if (m.t === 'skip') castVote(c.gid, 'skip', !!m.on, m.n);   // older player pages
          else if (m.t === 'react') onlineReact(c.gid, c.name, m.e);
          else if (m.t === 'power') onlinePower(c.gid, c.name, m);
          else if (m.t === 'item') onlineItem(c.gid);
          else if (m.t === 'ch' && window.NDChars) { looks[c.gid] = { cfg: NDChars.valid(m.cfg), mood: NDChars.validMood(m.mood) }; render(); }
        },
        onHello: gid => {   // someone (re)joined mid-song: start the song for them too
          const lp = ui.lastPlay;
          if (lp && G && G.round && G.round.status !== 'idle' && lp.n === G.roundNo) {
            const pos = media && media.kind === 'preview' ? audio.currentTime : Math.max(0, (Date.now() - lp.at) / 1000);
            NDOnline.send({ t: 'play', url: lp.url, alt: (media && media.alt) || undefined, i: Clips.index(), n: lp.n, pos: Math.min(29, pos) }, gid);
            if (!ui.playing) setTimeout(() => NDOnline.send({ t: 'pause' }, gid), 300);
          }
        },
        onError: e => { ui.onlineStatus = 'error'; ui.onlineErr = e.type || e.message; render(); },
      });
      ui.onlineStatus = 'on';
    } catch (e) {
      ui.onlineStatus = 'error'; ui.onlineErr = (e && (e.type || e.message)) || 'unknown';
    }
    render();
  }
  function stopOnline() {
    NDOnline.stop(); S.online = false; saveS(); ui.onlineStatus = null; render();
  }
  // Characters (online): each player's look, the strip at the bottom, and the animations every screen plays.
  const looks = {};   // gid -> { cfg, mood } (the host's own comes from NDChars.mine())
  const lookOf = gid => gid === 'host' && window.NDChars ? NDChars.mine() : looks[gid] || {};
  function fx(k, p, a, w) {   // p = the player it happens to
    if (!window.NDChars) return;
    const who = isOnline() ? p.name : p.id;   // the strip's keys: names online, ids in local play (two players may share a name)
    if (isOnline()) NDOnline.send({ t: 'fx', k, who, a, w });
    NDChars.play(who, k, a, w);
  }
  // A player used their held item: everyone else plays it too (at most about once a second per player).
  const itemAt = {};
  function onlineItem(gid) {
    if (!G || ui.screen !== 'game') return;
    const p = G.players.find(x => x.gid === gid), now = Date.now();
    if (!p || now - (itemAt[gid] || 0) < 1000) return;
    itemAt[gid] = now; fx('item', p);
  }
  if (window.NDChars) NDChars.onItem(() => onlineItem('host'));
  function charsMap() {
    const out = {};
    for (const x of onlineRoster()) out[x.name] = lookOf(x.gid);
    if (G) for (const p of G.players) if (p.gid && !out[p.name]) out[p.name] = lookOf(p.gid);
    return out;
  }
  function hostStrip() {
    if (!window.NDChars) return;
    if (!isOnline()) return localStrip();
    NDChars.setMinis([]);
    if (!NDOnline.isHosting()) return NDChars.setStrip([]);
    const taken = {};
    for (const x of onlineRoster()) if (x.gid !== 'host' && (lookOf(x.gid).cfg || {}).color) taken[lookOf(x.gid).cfg.color] = x.name;
    NDChars.setTaken(taken);
    if (!(G && ui.screen === 'game')) return NDChars.setStrip([]);   // the strip only shows once the game is on
    NDChars.setStrip(G.players.filter(p => p.gid).map(p => ({ key: p.name, name: p.name, color: p.color, ...lookOf(p.gid), you: p.gid === 'host' })));
  }

  // ---------- local play: characters and buzzing ----------
  // Every player in setup has a character of their own, kept in S.chars in the same order as S.players.
  function ensureChars() {
    if (!window.NDChars) return;
    S.chars = S.chars || [];
    let added = false;
    S.players.forEach((_, i) => {
      if (S.chars[i]) return;
      const used = S.chars.filter(Boolean).map(c => c.cfg.color);
      const color = NDChars.COLORS.find(c => !used.includes(c)) || NDChars.COLORS[i % NDChars.COLORS.length];
      S.chars[i] = { id: NDOnline.rid(), cfg: NDChars.valid({ color }), mood: 'normal' };
      added = true;
    });
    if (added) saveS();
  }
  // Players of a game that has no characters yet (saved before they existed, or started online) get one.
  function ensureLooks() {
    if (!G || !window.NDChars) return;
    for (const p of G.players) if (!p.look) {
      const l = p.gid ? lookOf(p.gid) : {};
      p.look = { cfg: NDChars.valid(l.cfg || { color: p.color }), mood: NDChars.validMood(l.mood) };
    }
  }
  const localLook = p => (p.cid && (S.chars || []).find(c => c && c.id === p.cid)) || p.look || {};
  function localStrip() {
    if (ui.screen !== 'game' || !G) {
      ensureChars(); NDChars.setStrip([]);
      return NDChars.setMinis(S.players.map((_, i) => ({ key: S.chars[i].id, cfg: S.chars[i].cfg, mood: S.chars[i].mood })));
    }
    ensureLooks();
    const cfgOf = p => ({ ...localLook(p).cfg, color: p.color });
    NDChars.setStrip(G.players.map(p => ({ key: p.id, name: p.name, color: p.color, cfg: cfgOf(p), mood: localLook(p).mood,
      onMood: m => { localLook(player(p.id)).mood = m; saveS(); saveG(); localStrip(); } })));
    NDChars.setMinis(G.round && G.round.asking ? G.players.map(p => ({ key: p.id, cfg: cfgOf(p), mood: localLook(p).mood })) : []);
  }
  // The designer for one player. Only colours nobody else in the list has can be picked.
  function editChar(i) {
    const c = S.chars[i]; if (!c) return;
    const nameOf = j => (S.players[j] || '').trim() || `Player ${j + 1}`;
    const taken = {};
    S.chars.forEach((x, j) => { if (x && j !== i && j < S.players.length) taken[x.cfg.color] = nameOf(j); });
    NDChars.edit({
      title: `${nameOf(i)}'s character`, cfg: c.cfg, mood: c.mood, taken,
      onChange: (cfg, mood) => {
        c.cfg = cfg; c.mood = mood; saveS();
        const p = G && !G.over && G.players.find(x => x.cid === c.id);   // a game is waiting behind setup: its board follows
        if (p && !G.players.some(x => x !== p && x.color === cfg.color)) { p.color = cfg.color; if (G.round && G.round.buzz && G.round.buzz.pid === p.id) G.round.buzz.color = p.color; saveG(); }
        localStrip();
      },
      onClose: () => { const b = document.querySelector(`[data-act="editChar"][data-i="${i}"]`); if (b) b.focus({ preventScroll: true }); },
    });
  }
  // Buzzing in the room: BUZZ stops the song, then the host picks who it was. From there it's the online rules:
  // a wrong answer costs a token and locks that player out for the round, and the song goes on.
  const held = () => !!(G && G.round && G.round.status === 'playing' && (G.round.asking || G.round.buzz));
  const canAnswer = p => !blockedNow(p.id) && !((G.round && G.round.locked) || []).includes(p.name);
  function localBuzz() {
    const r = G && G.round;
    if (isOnline() || isPoints() || !r || r.status !== 'playing' || held() || G.over || !G.players.some(canAnswer)) return;
    ui.askResume = ui.playing;
    r.asking = true; saveG(); pausePlayback();
  }
  function buzzBy(pid) {
    const r = G && G.round, p = player(pid);
    if (!r || !r.asking || !p || !canAnswer(p)) return;
    pushUndo();   // undo = back to picking who buzzed
    r.asking = false; r.buzz = { pid: p.id, name: p.name, color: p.color, at: Date.now() };
    log(`${p.name} buzzed`);
    saveG(); render(); fx('buzz', p);
  }
  function buzzCancel() {
    const r = G && G.round;
    if (!r || !r.asking) return;
    r.asking = false; saveG();
    if (ui.askResume) resumePlayback(); else render();
  }
  function localBuzzHTML() {
    const r = G.round, st = r ? r.status : 'idle';
    if (st === 'playing' && r.asking) {
      return `<div class="whobuzz"><h3>Who buzzed?</h3>${qrMode() ? '<p class="muted small">Pause the song on the phone too.</p>' : ''}
        <div class="who">${G.players.map(p => {
          const why = blockedNow(p.id) ? '🚫 blocked' : canAnswer(p) ? '' : 'locked out';
          return `<button class="btn pbtn" data-key="wb-${p.id}" style="--c:${p.color}" data-act="buzzBy" data-p="${p.id}" ${why ? 'disabled' : ''}><span class="chspot" data-key="${p.id}" data-own></span><span>${esc(p.name)}${why ? `<small>${why}</small>` : ''}</span></button>`;
        }).join('')}</div>
        <button class="btn tiny ghost" data-act="buzzCancel">Nobody, keep playing</button></div>`;
    }
    const open = st === 'playing' && !r.buzz, any = open && G.players.some(canAnswer);
    const why = open ? (any ? 'or press Space' : 'nobody left who can answer') : st === 'playing' ? 'someone is answering' : st === 'revealed' ? 'wait for the next song' : 'wait for the song';
    return `<button class="buzz host" data-act="localBuzz" ${any ? '' : 'disabled'}>BUZZ<small>${why}</small></button>`;
  }

  function onlinePlayer(gid, name) {
    return G && (G.players.find(p => p.gid === gid) || G.players.find(p => p.name === name));
  }
  function onlineBuzz(gid, name, n) {
    const r = G && G.round;
    if (!r || r.status !== 'playing' || (G.mode || 'cards') !== 'cards' || (n && n !== G.roundNo)) return;
    const p = onlinePlayer(gid, name);
    if (r.buzz) {   // just too late: a disappointed character (once per player, within 2.5 seconds)
      ui.late = ui.late && ui.late.n === G.roundNo && ui.late.pid === r.buzz.pid ? ui.late : { n: G.roundNo, pid: r.buzz.pid, who: {} };
      if (p && p.id !== r.buzz.pid && !ui.late.who[p.id] && Date.now() - (r.buzz.at || 0) < 2500) { ui.late.who[p.id] = 1; fx('late', p, ['sad', 'palm', 'grump'][Math.floor(Math.random() * 3)], r.buzz.name); }
      return;
    }
    if (!p || (r.locked || []).includes(p.name) || blockedNow(p.id)) return;
    r.buzz = { pid: p.id, name: p.name, color: p.color, at: Date.now() };
    fx('buzz', p);
    setTimeout(render, 2100);   // the 2-second "too late" window closes
    log(`${p.name} buzzed`);
    saveG(); voteReset(); pausePlayback(); render();   // a buzz stops any countdown and starts the votes over
  }
  const hostName = () => (S.onlineName || '').trim() || 'Host';
  const hostBuzz = () => onlineBuzz('host', hostName());
  // The host's own BUZZ button (online, cards mode, when the host is one of the players).
  // It stays in place all game, greyed out between songs, so nothing jumps.
  function hostBuzzHTML() {
    if (isPoints()) return '';
    if (!isOnline()) return localBuzzHTML();
    const me = onlinePlayer('host', hostName());
    if (!me) return '';
    const r = G.round, st = r ? r.status : 'idle';
    const playing = st === 'playing' && !r.buzz;
    const locked = playing && (r.locked || []).includes(me.name), blocked = playing && blockedNow(me.id);
    const late = st === 'playing' && r.buzz && r.buzz.pid !== me.id && Date.now() - (r.buzz.at || 0) < 2000;   // just too late still counts: a disappointed character
    const ok = (playing && !locked && !blocked) || late;
    const why = blocked ? "someone spent tokens: you can't answer this one" : locked ? 'wrong answer this round'
      : st === 'playing' ? (r.buzz ? 'someone is answering' : 'or press Space') : st === 'revealed' ? 'wait for the next song' : 'wait for the song';
    return `<button class="buzz host" data-act="hostBuzz" ${ok ? '' : 'disabled'}>${blocked ? 'Blocked' : locked ? 'Locked out' : 'BUZZ'}<small>${why}</small></button>`;
  }
  const START_TOKENS = 1, MIN_TOKENS = -3;   // everyone starts with a token; wrong buzzes can take you into debt
  function buzzWrong() {
    const r = G && G.round;
    if (!r || !r.buzz) return;
    pushUndo();
    r.locked = [...(r.locked || []), r.buzz.name];
    // Guessing wildly costs: buzzing and then giving a wrong answer (or none) loses a token, down to MIN_TOKENS.
    const p = player(r.buzz.pid), had = p ? p.tokens || 0 : 0;
    if (p) p.tokens = Math.max(MIN_TOKENS, had - 1);
    log(`${r.buzz.name} was wrong${p ? had > MIN_TOKENS ? `: -1 token (${p.tokens})` : ` (already at ${MIN_TOKENS} tokens)` : ''}, the song goes on`);
    r.buzz = null; saveG(); voteReset(); resumePlayback(); render();
  }
  // Room votes (online): Reveal, Skip and Next song. Everyone votes, the host too, one vote each.
  // A majority starts a 5-second countdown (15 seconds while someone is answering; untick your vote to stop it).
  // If everyone votes it goes right away.
  const VOTE_WAIT = 5000, VOTE_WAIT_GUESS = 15000;
  // Skip: every song gets at least 30 seconds unless the whole room votes. The 10-second countdown can only
  // start once the song has played for 20 seconds (15 seconds while someone is answering).
  const SKIP_MIN_PLAY = 20000, SKIP_WAIT = 10000;
  const voteWait = k => {
    const r = G && G.round;
    if (k !== 'skip') return r && r.buzz ? VOTE_WAIT_GUESS : VOTE_WAIT;
    const played = r && r.startedAt ? Date.now() - r.startedAt : Infinity;
    return Math.max(0, SKIP_MIN_PLAY - played) + (r && r.buzz ? VOTE_WAIT_GUESS : SKIP_WAIT);
  };
  const VOTE_KINDS = { reveal: 'Reveal', skip: 'Skip', next: 'Next song' };
  const VOTE_GO = { reveal: 'Revealing', skip: 'Skipping', next: 'Next song' };
  const vote = { key: '', on: {}, go: null, timer: null, tick: null };
  const voters = () => ['host', ...NDOnline.guests().map(x => x.gid)];
  const voteNeed = () => Math.floor(voters().length / 2) + 1;
  const voterName = id => id === 'host' ? (S.onlineName || '').trim() || 'Host' : (NDOnline.guests().find(x => x.gid === id) || {}).name || '?';
  function voteOpen() {
    if (!isOnline() || !G || G.over || ui.busy || ui.screen !== 'game') return [];
    const r = G.round, st = r ? r.status : 'idle';
    if (st === 'playing') return ['reveal', 'skip'];
    if (G.mode === 'turns') return [];   // the player whose turn it is picks a decade instead
    if (st === 'idle' || (st === 'revealed' && r.winner !== undefined)) return ['next'];
    return [];
  }
  function voteStop() { clearTimeout(vote.timer); clearInterval(vote.tick); vote.go = null; }
  function voteReset() {   // a new song, or a new step of the same song, starts with no votes
    const r = G && G.round;
    const k = G ? `${G.roundNo}:${r ? r.status : 'idle'}:${r && r.winner !== undefined ? 1 : 0}:${r && r.buzz ? r.buzz.pid : ''}` : '';
    if (k !== vote.key) { vote.key = k; vote.on = {}; voteStop(); }
  }
  function votesFor(k) {
    voteReset();
    const here = new Set(voters());
    return [...(vote.on[k] || [])].filter(id => here.has(id));   // votes of players who left don't count
  }
  function castVote(id, k, on, n) {
    voteReset();
    if (!voteOpen().includes(k) || (n && n !== G.roundNo)) return;
    const set = vote.on[k] = vote.on[k] || new Set();
    if (on === undefined) on = !set.has(id);
    if (on) { set.add(id); for (const o of Object.keys(vote.on)) if (o !== k) vote.on[o].delete(id); }
    else set.delete(id);
    checkVotes();
  }
  function checkVotes() {
    voteReset();
    const all = voters().length, need = voteNeed();
    const best = voteOpen().map(k => ({ k, n: votesFor(k).length })).filter(x => x.n >= need).sort((x, y) => y.n - x.n)[0];
    if (!best) { if (vote.go) voteStop(); render(); return; }
    if (best.n >= all) { voteDo(best.k); return; }
    if (!vote.go || vote.go.k !== best.k) {
      voteStop();
      const wait = voteWait(best.k);
      vote.go = { k: best.k, at: Date.now() + wait };
      vote.timer = setTimeout(() => {
        const g = vote.go;
        if (g && voteOpen().includes(g.k) && votesFor(g.k).length >= voteNeed()) voteDo(g.k);
        else { voteStop(); render(); }
      }, wait);
      vote.tick = setInterval(render, 1000);
    }
    render();
  }
  function voteDo(k) {
    voteStop(); vote.on = {};
    if (k === 'reveal') reveal();
    else if (k === 'skip') skipSong('room');
    else if (k === 'next') newSong();
  }
  const voteLeft = () => vote.go ? Math.max(1, Math.ceil((vote.go.at - Date.now()) / 1000)) : 0;
  function voteBtn(k, cls, label) {
    const v = votesFor(k), mine = v.includes('host'), many = NDOnline.guests().length > 0;
    return `<button class="${cls} vote" data-act="vote" data-k="${k}" aria-pressed="${mine}" title="${mine ? 'Tap again to take your vote back' : k === 'skip' ? 'Everyone votes. With a majority the song skips 10 seconds after it has played 20 seconds. If everyone votes, it skips right away' : 'Everyone votes. A majority goes after 5 seconds (15 while someone answers)'}"><span class="vchk" aria-hidden="true">✓</span>${label}${many ? ` <span class="vcount">${v.length}/${voteNeed()}</span>` : ''}</button>`;
  }
  // The vote line under the buttons: always there online, so nothing moves when a countdown starts.
  function voteNoteHTML() {
    if (!isOnline()) return '';
    const open = voteOpen(), r = G && G.round;
    const who = open.map(k => { const v = votesFor(k); return v.length ? `${VOTE_KINDS[k]}: ${v.map(id => esc(voterName(id))).join(', ')}` : ''; }).filter(Boolean);
    const guess = r && r.buzz ? ` · ${esc(r.buzz.name)} is answering` : '';
    const go = vote.go ? `⏳ ${VOTE_GO[vote.go.k]} in ${voteLeft()} s${guess || ' · untick to wait'}` : '';
    const hint = open.length && voters().length > 1 ? `🗳 ${who.length ? who.join(' · ') : `${voteNeed()} of ${voters().length} votes start a countdown`}` : '';
    return NDOnline.voteLineHTML(go, hint);
  }

  // Reactions (online): everyone can send an emoji to the song, or to the guess of whoever buzzed or won it.
  const REACTS = ['😍', '🔥', '😂', '😱', '👏', '🥲', '💃', '🤯'];
  const reactAt = {};
  function reactTarget() {
    const r = G && G.round;
    if (!r) return null;
    if (r.buzz) return r.buzz.pid;
    if (r.status === 'revealed' && r.winner) return r.winner;
    return null;
  }
  function onlineReact(id, name, e) {
    const r = G && G.round;
    if (!REACTS.includes(e) || !r || (r.status !== 'playing' && r.status !== 'revealed')) return;
    if (Date.now() - (reactAt[id] || 0) < 350) return;   // no emoji floods
    reactAt[id] = Date.now();
    const to = reactTarget(), toName = to ? (player(to) || {}).name : null;
    r.reacts = r.reacts || {};
    const t = r.reacts[to || 'song'] = r.reacts[to || 'song'] || {};
    t[e] = (t[e] || 0) + 1;
    NDOnline.send({ t: 'react', e, from: name, at: toName });   // not "to": that field sends a message to one player only
    if (!(window.NDChars && NDChars.play(name, 'emoji', e))) NDOnline.floatReact(e, name, toName);
    saveG(); render();
  }
  function reactSummary() {   // the tallies, for the host's screen and the players'
    const r = G && G.round;
    if (!r || !r.reacts) return null;
    const out = { song: r.reacts.song || null, guesses: [] };
    for (const [pid, t] of Object.entries(r.reacts)) if (pid !== 'song' && player(pid)) out.guesses.push({ name: player(pid).name, color: player(pid).color, t });
    return out;
  }
  function reactHTML() {   // always there online (greyed out between songs), so it never pushes things around
    const r = G && G.round;
    if (!isOnline()) return '';
    const on = r && (r.status === 'playing' || r.status === 'revealed'), to = on && reactTarget();
    return NDOnline.reactBarHTML(to ? `${(player(to) || {}).name}'s guess` : 'the song', 'data-act="react"', on ? reactSummary() : null, !on);
  }

  function onlinePower(gid, name, m) {
    const p = onlinePlayer(gid, name), r = G && G.round;
    if (!p || !G || G.over) return;
    if (m.k === 'request' || m.k === 'unlock') placeWild(p.id, +m.arg, m.k);
    else if (m.k === 'block') { const t = G.players.find(x => x.name === m.arg); if (t) powerBlock(p.id, t.id); }
    else if (m.k === 'list') powerList(p.id, String(m.arg || ''));
    else if (m.k === 'skip' && r && r.buzz && r.buzz.pid === p.id && m.n === G.roundNo) powerSkip(p.id);   // online: only after buzzing
  }
  // Skip: the song is shown and nobody scores. Then it's the next song as usual (in "Take turns" the same player picks again).
  // why: undefined = the host's Skip button, 'room' = the room voted, true = already logged (force skip).
  async function skipSong(why) {
    const r = G && G.round;
    if (!r || r.status !== 'playing' || ui.busy) return;
    if (why !== true) pushUndo();
    if (why !== true) log(`${why === 'room' ? 'The room skipped' : 'Skipped'} “${r.song.title}” (${r.song.year}): nobody gets it`);
    // A block lasts exactly one song, skipped or not. (It used to move on to the next song after a skip,
    // and since blocked players tend to vote Skip, it could go on forever.)
    r.status = 'revealed'; r.skipped = true; r.winner = null; r.result = 'skipped'; r.buzz = null; r.asking = false;
    if (isPoints()) r.scored = true;
    ui.justRevealed = true; ui.showQR = false;
    recordRound(r);
    if (isPoints() && G.pointSongs && G.roundNo >= G.pointSongs) finishPoints(false);
    saveG(); render();
  }
  // Each player's browser plays the 30-second preview itself, even when the host plays Spotify.
  async function onlinePlay() {
    if (!isOnline() || !G || !G.round || !G.round.song) return;
    const n = G.roundNo, song = G.round.song;
    let url = media && media.kind === 'preview' ? media.url : null;
    if (!url) { try { const pv = await Preview.find(song); url = pv && pv.url; if (pv && media && !media.art) media.art = pv.art; } catch { /* ignore */ } }
    if (G.roundNo !== n) return;
    if (url) {
      const m = media;
      ui.lastPlay = { url, n, at: Date.now() };
      NDOnline.send({ t: 'play', url, alt: (m && m.alt) || undefined, n });
      if (!m || m.alt !== undefined) return;
      // The song starts at once; a second clip (the other service's, often another part) joins when it's found.
      const alt = await Preview.other(song, m.source);
      m.alt = alt ? alt.url : null;
      if (alt && media === m && G && G.roundNo === n) { Clips.add(m.alt); NDOnline.send({ t: 'alt', url: m.alt, n }); }
    } else flash('No preview found for the online players. Skip this one.', 'bad');
  }
  function onlineState() {
    const host = (S.onlineName || '').trim() || 'Host';
    const you = Object.fromEntries(NDOnline.guests().map(x => [x.gid, x.name]));
    const chars = window.NDChars ? charsMap() : undefined;
    if (!G || ui.screen !== 'game') return { phase: 'lobby', host, lobby: onlineRoster().map(x => x.name), you, chars };
    const r = G.round, st = r ? r.status : 'idle', pts = isPoints();
    const players = G.players.map(p => ({
      name: p.name, color: p.color,
      score: pts ? (p.points || 0) : nDone(p), of: G.decades.length, tokens: p.tokens || 0,
      done: pts ? [] : G.decades.filter(d => decDone(p, d)),
      cards: !pts && needN() > 1 ? `${nCards(p)} cards` : '',
      years: (p.won || []).map(w => w.year).sort((a, b) => a - b),
    }));
    let over = null;
    if (G.over) {
      const sn = snapshot(), w = G.over.id ? player(G.over.id) : null;
      over = { winner: w ? w.name : null, color: w ? w.color : null, rows: rankSnap(sn).map(x => ({ name: x.name, color: x.color, score: pts ? x.points : x.done, unit: pts ? 'points' : 'decades' })) };
    }
    return {
      phase: 'game', host, you, chars, mode: G.mode || 'cards', modeLabel: MODES[G.mode || 'cards'], roundNo: G.roundNo, total: pts ? G.pointSongs : 0, status: st,
      buzz: r && r.buzz ? { name: r.buzz.name, color: r.buzz.color } : null, locked: (r && r.locked) || [],
      votes: voteOpen().length ? { open: voteOpen(), need: voteNeed(), all: voters().length, by: Object.fromEntries(voteOpen().map(k => [k, votesFor(k)])),
        names: Object.fromEntries(voteOpen().map(k => [k, votesFor(k).map(voterName)])), go: vote.go ? { k: vote.go.k, left: voteLeft() } : null } : null,
      skipped: !!(r && r.skipped),
      react: r && (st === 'playing' || st === 'revealed') ? { to: reactTarget() ? (player(reactTarget()) || {}).name : null, sum: reactSummary() } : null,
      blocked: r && st !== 'idle' ? (r.blocked || []).map(b => (player(b.id) || {}).name) : [],
      notes: powerNotes(true),
      powers: anyPower() && !G.over ? {
        costs: G.costs, decades: G.decades, need: needN(), reqSongs: G.reqSongs,
        lists: cost('list') ? activeLists().map(l => ({ src: l.src, name: l.name, left: l.left })) : [],
        listBusy: !!(G.listQueue || []).length, blocksNext: (G.blocks || []).map(b => (player(b.target) || {}).name),
      } : null,
      song: st === 'revealed' ? { year: r.song.year, artist: r.song.artist, title: r.song.title, from: fromText(r.song) || undefined, unsure: yearUnsure(r.song) || undefined, art: media && media.key === keyOf(r.song) ? media.art || null : null } : null,
      pick: st === 'playing' && r.pick ? { d: r.pick.d, by: (player(r.pick.by) || {}).name } : null,
      turn: G.mode === 'turns' && !G.over ? turnPlayer().name : null,
      bonus: st === 'revealed' && r.q ? { q: r.q.q[0], a: r.q.open ? r.q.q[1] : null } : null,
      log: G.log.slice(0, 4).map(l => l.text), players, over,
    };
  }

  function log(text) { G.log.unshift({ n: G.roundNo, text }); G.log = G.log.slice(0, 60); }
  function pushUndo() { undoStack.push(JSON.stringify(G)); if (undoStack.length > 60) undoStack.shift(); }
  function undo() {
    if (G && G.round && G.round.asking) return buzzCancel();
    if (!undoStack.length) return;
    G = JSON.parse(undoStack.pop());
    ui.spend = null; ui.newSlot = null;
    if (G.round && G.round.song && (!media || media.key !== keyOf(G.round.song))) { stopPlayback(); media = null; }
    if (!isOnline() && held() && ui.playing) pausePlayback();   // back to someone answering: the song waits again
    saveG(); render();
  }

  async function newSong(forced) {
    if (!G || G.over || ui.busy) return;
    if (G.mode === 'turns' && !forced) return;   // the player whose turn it is picks a decade first
    unlockAudio();
    if (S.source === 'spotify' && S.spotifyOut === 'browser' && !isOnline()) SpotifyApi.activate();
    await stopPlayback();
    pushUndo();
    G.queue = G.queue || [];
    let pool = fullDeck().filter(s => G.decades.includes(decadeOf(s.year)) && !G.used.includes(keyOf(s)) && artistOk(s));
    let lp = !forced && (G.listQueue || [])[0] || null;   // "Pick the playlist": the next song comes from that list
    if (lp) {
      const sub = pool.filter(s => (s.srcs || []).includes(lp.src));
      if (sub.length) pool = sub;
      else {
        const who = player(lp.by);
        if (who) who.tokens += lp.paid || 0;
        log(`No songs left in ${lp.name}: ${who ? who.name + ' gets the tokens back' : 'pick dropped'}`);
        flash(`No songs left in ${lp.name}. Tokens refunded.`, 'bad');
        G.listQueue.shift(); lp = null;
      }
    }
    let req = forced ? { d: forced, by: turnPlayer().id, left: 1, turn: true } : (G.queue[0] || null);
    if (req) {
      let sub = pool.filter(s => decadeOf(s.year) === req.d);
      // Nothing left from that decade in the chosen lists? Bring in songs from the built-in hits.
      if (!sub.length) {
        const past = S.usePast ? new Set() : pastSet();
        sub = (builtIn().length ? builtIn() : SONGS).filter(s => decadeOf(s.year) === req.d && !G.used.includes(keyOf(s)) && !isPast(s, past) && artistOk(s)).map(s => ({ ...s, _k: keyOf(s), added: true }));
      }
      if (sub.length) pool = sub;
      else if (req.turn) { undoStack.pop(); return flash(`No songs left from the ${dLabel(req.d)}. Pick another decade.`, 'bad'); }
      else {
        const who = player(req.by);
        if (who) who.tokens += req.paid != null ? req.paid : cost('request');
        log(`No songs left from the ${dLabel(req.d)}: ${who ? who.name + ' gets the tokens back' : 'request dropped'}`);
        flash(`No songs left from the ${dLabel(req.d)}. Tokens refunded.`, 'bad');
        G.queue.shift(); req = null;
      }
    }
    if (!pool.length) { undoStack.pop(); return flash('Out of songs! Tick more lists, or tick “Past songs” in setup to allow songs you have heard before.', 'bad'); }
    ui.busy = true; ui.showQR = false; ui.newSlot = null; ui.spend = null;
    G.round = { status: 'loading' }; render();
    let lastErr = null;
    try {
      for (let attempt = 0; attempt < 6 && pool.length; attempt++) {
        const song = draw(pool, !req);
        pool.splice(pool.indexOf(song), 1);
        G.used.push(keyOf(song));
        if (!S.usePast && isPast(song, pastSet())) { attempt--; continue; }   // played meanwhile (e.g. in another tab)
        if (song.list && (!song.checked || !song.refined)) {
          await checkYear(song);
          if (!G.decades.includes(decadeOf(song.year)) || (req && decadeOf(song.year) !== req.d)) { attempt--; continue; }
        }
        let m = null;
        try { m = await resolveMedia(song); } catch (e) { lastErr = e; if (e.status === 401 || /connect again|Not connected/.test(e.message)) break; }
        if (m) {
          media = m; G.roundNo++;
          G.round = { status: 'playing', song, winner: undefined, startedAt: Date.now() };
          addPast(song);
          G.artists = G.artists || {}; G.artists[mainA(song.artist)] = (G.artists[mainA(song.artist)] || 0) + 1;
          if (lp) { G.listQueue.shift(); G.round.list = { name: lp.name, by: lp.by }; }
          if ((G.blocks || []).length) { G.round.blocked = G.blocks.map(b => ({ id: b.target, by: b.by })); G.blocks = []; }
          if (req && req.turn) G.round.pick = { d: req.d, by: req.by };
          else if (req) {
            req.left--;
            G.round.req = { d: req.d, by: req.by, left: req.left };
            if (req.left <= 0) G.queue.shift();
          }
          saveG(); ui.busy = false; render();
          onlinePlay();
          await startPlayback();
          return;
        }
      }
      G.round = null; saveG();
      flash(lastErr ? 'Could not load a song: ' + lastErr.message : 'Could not find playable songs. Try again.', 'bad');
    } finally { ui.busy = false; render(); }
  }

  // Every song that comes up goes into "Past songs", so it won't come up again in later sessions.
  function addPast(song) {
    const list = loadPast();
    const k = keyOf(song);
    const old = list.find(x => x.k === k);
    if (old) { if (song.uri) old.uri = song.uri; if (song.isrc) old.isrc = song.isrc; }
    else list.push({ k, artist: song.artist, title: song.title, year: song.year, uri: song.uri || undefined, isrc: song.isrc || undefined, at: Date.now() });
    savePast(list);
  }

  // Write a corrected year back into the saved playlist, so it is right next time too.
  function rememberSong(song) {
    const k = keyOf(song);
    for (const l of (S.lists || [])) for (const x of l.songs) {
      if (keyOf(x) !== k || (x.yearSrc === 'host' && song.yearSrc !== 'host')) continue;
      Object.assign(x, { albumYear: x.albumYear || x.year, year: song.year, checked: true, refined: !!song.refined, yearSrc: song.yearSrc });
    }
    saveS();
  }

  // Find the first-release year of a playlist song (see years.js) and remember it.
  async function checkYear(song) {
    try {
      if (!song.albumYear) song.albumYear = song.year;
      if (song.checked && song.yearSrc === 'MusicBrainz') {
        const y = await Years.refine(song);
        if (y) { song.year = y; song.yearSrc = 'MusicBrainz single'; }
      } else if (!song.checked) {
        const r = await Years.find(song);
        song.year = Math.min(r.year, song.albumYear); song.yearSrc = r.source;
      }
    } catch (e) { /* keep what we have */ }
    song.checked = true; song.refined = true;
    rememberSong(song);
  }

  // Check every saved playlist song in the background, so years are right before you play.
  // Pass 1: ~25 songs per MusicBrainz request by ISRC (3000 songs ≈ 5 minutes). Songs are playable after this.
  // Pass 2: songs pass 1 couldn't match get the full per-song lookup (~2–3 s each).
  // Pass 3: "double-check" ISRC-dated songs for an earlier original single (remasters, re-recordings), ~1 s each,
  //         most suspicious first. Progress is saved, so it carries on next time the page is open.
  let checkerRunning = false;
  function showProgress(l, label, done, total) {
    ui.checking = { id: l.id, done, total };
    const el = document.getElementById('chk-' + l.id);
    if (el) el.textContent = `${label} ${done}/${total}…`;
  }
  function markChecked(x, year, source, refined) {
    if (!x.albumYear) x.albumYear = x.year;
    x.year = Math.min(year, x.albumYear); x.yearSrc = source; x.checked = true;
    if (refined) x.refined = true;
  }
  // Songs that are in several lists (or several versions of one song) share one check.
  function buildIndex() {
    const idx = new Map();
    for (const l of (S.lists || [])) for (const x of l.songs) { const k = keyOf(x); (idx.get(k) || idx.set(k, []).get(k)).push(x); }
    return idx;
  }
  function share(x, idx) {
    for (const y of (idx.get(keyOf(x)) || [])) {
      if (y === x || y.yearSrc === 'host') continue;
      if (!y.albumYear) y.albumYear = y.year;
      Object.assign(y, { year: x.year, yearSrc: x.yearSrc, checked: x.checked, refined: !!x.refined });
    }
  }
  async function checkAllYears() {
    if (checkerRunning) return;
    checkerRunning = true;
    const idx = buildIndex();
    // Songs already checked in another list (or as another version) are copied, not looked up again.
    for (const group of idx.values()) {
      if (group.length < 2) continue;
      const best = group.find(y => y.yearSrc === 'host') || group.find(y => y.refined && y.checked) || group.find(y => y.checked);
      if (best) for (const y of group) if (y !== best && y.yearSrc !== 'host' && (!y.checked || (best.refined && !y.refined))) {
        if (!y.albumYear) y.albumYear = y.year;
        Object.assign(y, { year: best.year, yearSrc: best.yearSrc, checked: true, refined: !!best.refined });
      }
    }
    saveS();
    if (ui.screen === 'setup' && !(document.activeElement && document.activeElement.closest('input, textarea'))) render();
    try {
      // Pass 1
      let fails = 0;
      for (const l of (S.lists || [])) {
        let batch;
        const pick25 = () => {
          const seen = new Set(), out = [];
          for (const y of l.songs) {
            if (out.length >= 25) break;
            if (y.checked || !y.isrc || y.isrcTried || seen.has(keyOf(y))) continue;
            seen.add(keyOf(y)); out.push(y);
          }
          return out;
        };
        while ((batch = pick25()).length) {
          showProgress(l, 'Checking years', l.songs.filter(y => y.checked).length, l.songs.length);
          let found;
          try { found = await Years.byIsrcBatch(batch); fails = 0; }
          catch (e) { if (++fails >= 5) return; await new Promise(r => setTimeout(r, 5000)); continue; }
          for (const x of batch) {
            if (found.has(x.isrc)) { markChecked(x, found.get(x.isrc), 'MusicBrainz', false); share(x, idx); }
            else x.isrcTried = true;
          }
          saveS();
        }
      }
      // Pass 2
      let n = 0;
      for (;;) {
        const l = (S.lists || []).find(x => x.songs.some(y => !y.checked));
        if (!l) break;
        const x = l.songs.find(y => !y.checked);
        showProgress(l, 'Checking years', l.songs.filter(y => y.checked).length, l.songs.length);
        try { const r = await Years.find(x); markChecked(x, r.year, r.source, true); }
        catch (e) { x.checked = true; x.refined = true; }
        share(x, idx);
        if (++n % 10 === 0) saveS();
      }
      saveS();
      // Pass 3
      for (const l of (S.lists || [])) {
        const todo = l.songs.filter(y => y.checked && !y.refined && y.yearSrc === 'MusicBrainz')
          .sort((a, b) => Years.refinePriority(b) - Years.refinePriority(a));
        const total = l.songs.filter(y => y.yearSrc === 'MusicBrainz' || y.refined).length;
        for (const x of todo) {
          if (x.refined) continue;   // done meanwhile (drawn in a game)
          showProgress(l, 'Double-checking', l.songs.filter(y => y.refined).length, total);
          try { const y = await Years.refine(x); if (y) { x.year = y; x.yearSrc = 'MusicBrainz single'; } x.refined = true; share(x, idx); }
          catch (e) { await new Promise(r => setTimeout(r, 5000)); }
          if (++n % 10 === 0) saveS();
        }
      }
      saveS();
    } finally {
      checkerRunning = false; ui.checking = null;
      if (ui.screen === 'setup' && !(document.activeElement && document.activeElement.closest('input, textarea'))) render();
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
    r.song.year = y; r.song.checked = true; r.song.refined = true; r.song.yearSrc = 'host'; rememberSong(r.song);
    saveG(); render();
  }

  function reveal() {
    const r = G && G.round;
    if (!r || r.status !== 'playing' || r.asking) return;
    pushUndo();
    r.status = 'revealed'; ui.justRevealed = true; ui.showQR = false;
    if (G.bonusQ !== false) { const t = triviaFor(r.song); if (t && t.length) r.q = { q: t[rand(t.length)], open: false }; }
    saveG(); render();
  }

  function award(pid, half) {
    const r = G.round;
    if (!r || r.status !== 'revealed' || r.winner !== undefined) return;
    if (pid && blockedNow(pid)) return flash(`${player(pid).name} is blocked this song.`, 'bad');
    pushUndo();
    r.winner = pid; r.half = !!(pid && half);
    const d = decadeOf(r.song.year);
    const p = pid && player(pid);
    if (p) (p.won = p.won || []).push({ year: r.song.year, artist: r.song.artist, title: r.song.title, n: G.roundNo, half: r.half || undefined, unsure: yearUnsure(r.song) || undefined });
    if (p && r.half) {   // only artist or only title: a token, and the card is gone for everyone
      p.tokens++; r.result = 'half';
      log(`${p.name} got half of “${r.song.title}”: +1 token`);
    } else if (p && !G.decades.includes(d)) {
      p.tokens++; r.result = 'outside';
      log(`${p.name} got “${r.song.title}” (${r.song.year}), not a decade in this game: +1 token`);
    } else if (p) {
      if (!decDone(p, d)) {   // a card towards an unfinished decade is the reward: no token
        p.cards[d] = [...cardsOf(p, d), { year: r.song.year, artist: r.song.artist, title: r.song.title, unsure: yearUnsure(r.song) || undefined }];
        r.result = decDone(p, d) ? 'filled' : 'partial'; ui.newSlot = pid + d;
        log(needN() > 1
          ? `${p.name} gets a ${dLabel(d)} card with “${r.song.title}” (${r.song.year}): ${cardsOf(p, d).length}/${needN()}`
          : `${p.name} claims the ${dLabel(d)} with “${r.song.title}” (${r.song.year})`);
      } else {
        p.tokens++; r.result = 'dupe';
        log(`${p.name} got “${r.song.title}”, the ${dLabel(d)} were already done: +1 token`);
      }
    } else {
      r.result = 'nobody';
      log(`Nobody got “${r.song.title}” (${r.song.year})`);
    }
    recordRound(r);
    if (p && (r.result === 'filled' || r.result === 'partial')) fx('decade', p, dLabel(d));
    else if (p && r.result !== 'nobody') fx('token', p);
    checkWin(); saveG(); render();
  }

  // Points modes: the host ticks what each player wrote down correctly.
  function togglePt(pid, k) {
    const r = G.round;
    if (!r || r.status !== 'revealed' || r.scored) return;
    r.pts = r.pts || {};
    const x = r.pts[pid] = r.pts[pid] || {};
    x[k] = !x[k];
    saveG(); render();
  }
  function savePoints() {
    const r = G.round;
    if (!r || r.status !== 'revealed' || r.scored) return;
    pushUndo();
    r.scored = true; r.winner = null;
    const got = [];
    for (const p of G.players) {
      const x = (r.pts || {})[p.id];
      const n = ptSum(x);
      if (!n) continue;
      p.points = (p.points || 0) + n;
      (p.won = p.won || []).push({ year: r.song.year, artist: r.song.artist, title: r.song.title, n: G.roundNo, pts: n, perfect: !!(x.a && x.t && x.y) || undefined, unsure: yearUnsure(r.song) || undefined });
      got.push(`${p.name} +${n}`);
    }
    log(`“${r.song.title}” (${r.song.year}): ${got.length ? got.join(', ') : 'no points'}`);
    recordRound(r);
    if (G.mode === 'turns') G.turn = ((G.turn || 0) + 1) % G.players.length;
    if (G.pointSongs && G.roundNo >= G.pointSongs) finishPoints(false);
    saveG(); render();
  }
  function finishPoints(ended) {
    const rank = [...G.players].sort((a, b) => (b.points || 0) - (a.points || 0) || perfects(b) - perfects(a));
    const tie = rank[1] && (rank[0].points || 0) === (rank[1].points || 0) && perfects(rank[0]) === perfects(rank[1]);
    G.over = { id: tie ? null : rank[0].id, ended };
    log(`Quiz over after ${G.roundNo} songs${tie ? ': a tie' : `: ${rank[0].name} wins with ${rank[0].points || 0} points`}`);
    if (!tie) setTimeout(confetti, 250);
  }
  const perfects = p => (p.won || []).filter(w => w.perfect).length;

  // Bonus question: in collect mode one player can win tokens; in points modes it's a column in the score table.
  const BONUS_TOKENS = 2;
  function bonusToken(pid) {
    const r = G.round;
    if (!r || !r.q || r.q.by !== undefined) return;
    pushUndo();
    r.q.by = pid || null;
    const p = pid && player(pid);
    if (p) { p.tokens += BONUS_TOKENS; log(`${p.name} answered the bonus question: +${BONUS_TOKENS} tokens`); }
    saveG(); render();
  }

  // Every finished round goes into the game's song list (shown in History).
  function recordRound(r) {
    G.songs = G.songs || [];
    const who = isPoints()
      ? G.players.filter(p => ptSum((r.pts || {})[p.id])).map(p => ({ name: p.name, pts: ptSum(r.pts[p.id]) }))
      : r.winner ? [{ name: player(r.winner).name, half: r.half || undefined }] : [];
    G.songs.push({ n: G.roundNo, year: r.song.year, artist: r.song.artist, title: r.song.title, who, skipped: r.skipped || undefined });
  }

  // ---------- power-ups: what tokens buy (collect mode) ----------
  const POWERS = [
    { k: 'request', icon: '♪', name: 'Choose the next decade', costs: [1, 2, 3, 4, 5], desc: 'the next songs come from a decade you need' },
    { k: 'block', icon: '🚫', name: 'Block a player', costs: [1, 2, 3, 4], desc: "they can't answer the next song" },
    { k: 'skip', icon: '⏭', name: 'Force skip', costs: [1, 2, 3, 4, 5], desc: 'buzzed first? skip the song, nobody gets it' },
    { k: 'list', icon: '🎚', name: 'Pick the playlist', costs: [1, 2, 3], desc: 'the next song comes from a list you choose' },
    { k: 'unlock', icon: '★', name: 'Unlock a decade', costs: [3, 4, 5, 6, 8], desc: 'fill any empty decade straight away' },
  ];
  const cost = k => (G && (G.mode || 'cards') === 'cards' && G.costs ? +G.costs[k] || 0 : 0);
  const anyPower = () => POWERS.some(pw => cost(pw.k));
  const powName = k => k === 'unlock' && needN() > 1 ? 'Buy a decade card' : POWERS.find(pw => pw.k === k).name;
  const blockedNow = pid => !!(G && G.round && (G.round.blocked || []).some(b => b.id === pid));
  // Can this player use that power-up right now? Returns '' if yes, else the reason.
  function powerWhyNot(p, k) {
    const c = cost(k);
    if (!c || G.over) return 'off';
    if (p.tokens < c) return `needs ${c} tokens`;
    if ((k === 'request' || k === 'unlock') && nDone(p) >= G.decades.length) return 'all decades done';
    if (k === 'skip' && !(G.round && G.round.status === 'playing')) return 'only while a song plays';
    if (k === 'skip' && !isOnline() && !(G.round.buzz && G.round.buzz.pid === p.id)) return 'buzz first';
    if (k === 'skip' && blockedNow(p.id)) return 'blocked this song';
    if (k === 'block' && !G.players.some(x => x !== p && !(G.blocks || []).some(b => b.target === x.id))) return 'nobody left to block';
    if (k === 'list' && activeLists().filter(l => l.left).length < 2) return 'needs 2 or more ticked lists';
    if (k === 'list' && (G.listQueue || []).length) return 'a playlist is already picked';
    return '';
  }
  function spend(p, k, text) {
    pushUndo();
    const c = cost(k);
    p.tokens -= c; ui.spend = null;
    log(`${p.name} spends ${c} token${c > 1 ? 's' : ''}: ${text}`);
    return c;
  }
  function placeWild(pid, d, kind) {
    const p = player(pid);
    kind = kind || (ui.spend && ui.spend.step) || 'request';
    if (!p || powerWhyNot(p, kind) || decDone(p, d) || !G.decades.includes(d)) return;
    if (kind === 'request') {
      const paid = spend(p, 'request', `${G.reqSongs === 1 ? 'a song' : G.reqSongs + ' songs'} from the ${dLabel(d)} coming up`);
      (G.queue = G.queue || []).push({ d, by: pid, left: G.reqSongs, paid });
      saveG(); render();
      return;
    }
    spend(p, 'unlock', needN() > 1 ? `a ${dLabel(d)} card (${cardsOf(p, d).length + 1}/${needN()})` : `unlocks the ${dLabel(d)}`);
    p.cards[d] = [...cardsOf(p, d), { wild: true }];
    ui.newSlot = pid + d;
    checkWin(); saveG(); render();
  }
  function powerBlock(pid, target) {
    const p = player(pid), t = player(target);
    if (!p || !t || p === t || powerWhyNot(p, 'block') || (G.blocks || []).some(b => b.target === target)) return;
    const paid = spend(p, 'block', `${t.name} can't answer the next song`);
    (G.blocks = G.blocks || []).push({ target, by: pid, paid });
    saveG(); render();
  }
  function powerList(pid, src) {
    const p = player(pid), l = activeLists().find(x => x.src === src);
    if (!p || !l || !l.left || powerWhyNot(p, 'list')) return;
    const paid = spend(p, 'list', `the next song comes from ${l.name}`);
    (G.listQueue = G.listQueue || []).push({ src, name: l.name, by: pid, paid });
    saveG(); render();
  }
  async function powerSkip(pid) {
    const p = player(pid), r = G.round;
    if (!p || ui.busy || powerWhyNot(p, 'skip')) return;
    spend(p, 'skip', `force-skips “${r.song.title}”, nobody gets it`);
    flash(`${p.name} force-skipped the song.`, 'ok');
    await skipSong(true);
  }
  // What's waiting: requested decades, blocks, a picked playlist. Plain text, for the host and the players.
  function powerNotes(withQueue) {
    if (!G) return [];
    const nm = id => (player(id) || {}).name || '?';
    const out = [];
    const r = G.round;
    if (r && r.status === 'playing' && (r.blocked || []).length) out.push(`🚫 Can't answer this song: ${r.blocked.map(b => `${nm(b.id)} (blocked by ${nm(b.by)})`).join(', ')}`);
    if (r && r.status === 'playing' && r.list) out.push(`🎚 This song is from ${r.list.name}, picked by ${nm(r.list.by)}`);
    if (withQueue && (G.queue || []).length) out.push(`♪ Coming up: ${G.queue.map(q => `${dLabel(q.d)} ×${q.left} (${nm(q.by)})`).join(', ')}`);
    if ((G.blocks || []).length) out.push(`🚫 Next song: ${G.blocks.map(b => `${nm(b.target)} can't answer (${nm(b.by)})`).join(', ')}`);
    if ((G.listQueue || []).length) out.push(`🎚 Next song from ${G.listQueue[0].name} (${nm(G.listQueue[0].by)})`);
    return out;
  }
  // The "Spend tokens" panel under a player's board.
  function spendHTML(p) {
    const sp = ui.spend;
    if (!sp || sp.pid !== p.id) return '';
    let body;
    if (sp.step === 'block') {
      body = `<p>Who can't answer the next song?</p>${G.players.filter(x => x !== p).map(x => `<button class="btn tiny pbtn" style="--c:${x.color}" data-act="powBlock" data-p="${p.id}" data-t="${x.id}" ${(G.blocks || []).some(b => b.target === x.id) ? 'disabled' : ''}>${esc(x.name)}</button>`).join('')}`;
    } else if (sp.step === 'list') {
      body = `<p>Which list should the next song come from?</p>${activeLists().map(l => `<button class="btn tiny" data-act="powList" data-p="${p.id}" data-src="${esc(l.src)}" ${l.left ? '' : 'disabled'}>${esc(l.name)} <span class="muted small">${l.left}</span></button>`).join('')}`;
    } else if (sp.step === 'request' || sp.step === 'unlock') {
      body = `<p>${sp.step === 'request' ? 'Tap the decade the next songs should come from' : 'Tap the decade to fill'}, in the slots above.</p>`;
    } else {
      body = POWERS.filter(pw => cost(pw.k)).map(pw => {
        const why = powerWhyNot(p, pw.k);
        return `<button class="btn tiny pw" data-act="${pw.k === 'skip' ? 'powSkip' : 'powStep'}" data-p="${p.id}" data-k="${pw.k}" ${why ? `disabled title="${esc(why)}"` : ''}>${pw.icon} ${esc(powName(pw.k))} <span class="cost">${cost(pw.k)}</span></button>`;
      }).join('');
    }
    return `<div class="powers">${body}${sp.step !== 'menu' ? `<button class="btn tiny ghost" data-act="powBack" data-p="${p.id}">← Back</button>` : ''}</div>`;
  }

  // A summary of the game: what History stores and what the final scoreboard shows.
  function snapshot() {
    const pts = isPoints();
    return {
      id: (G.started || Date.now()).toString(36), at: Date.now(), mode: G.mode || 'cards', need: needN(),
      decades: G.decades.length, rounds: G.roundNo, ended: !!(G.over && G.over.ended),
      winner: G.over && G.over.id ? player(G.over.id).name : null,
      players: G.players.map(p => ({ name: p.name, color: p.color, done: pts ? 0 : nDone(p), cards: pts ? 0 : nCards(p), tokens: p.tokens || 0, points: p.points || 0, won: p.won || [] })),
      songs: G.songs || [],
    };
  }
  function finalizeGame() {
    if (!G || !G.over || G.recorded) return;
    const h = loadHist(); h.push(snapshot()); saveHist(h);
    S.records = S.records || {};
    for (const p of G.players) {
      const r = S.records[p.name] = S.records[p.name] || { games: 0, wins: 0, correct: 0 };
      r.games++; r.correct += (p.won || []).length;
      if (G.over.id && p.id === G.over.id) r.wins++;
    }
    G.recorded = true; saveS(); saveG();
  }

  // Ending early: whoever has the most decades (then most songs right) is the winner; a tie has no winner.
  function endQuiz() {
    if (!G || G.over) return;
    if (!confirm('End the quiz now and show the final scores?')) return;
    pushUndo(); stopPlayback();
    if (isPoints()) {
      if (G.round && !(G.round.status === 'revealed' && G.round.scored)) G.round = null;
      finishPoints(true); saveG(); render(); return;
    }
    const score = p => [nDone(p), nCards(p) * 1000 + (p.won || []).length];
    const rank = [...G.players].sort((a, b) => score(b)[0] - score(a)[0] || score(b)[1] - score(a)[1]);
    const tie = rank[1] && score(rank[0]).join() === score(rank[1]).join();
    G.over = { id: tie ? null : rank[0].id, ended: true };
    if (G.round && G.round.status !== 'revealed') G.round = null;
    log(`Quiz ended after ${G.roundNo} songs${tie ? ': a tie' : `: ${rank[0].name} wins`}`);
    saveG(); render();
    if (!tie) setTimeout(confetti, 250);
  }

  function checkWin() {
    if (isPoints()) return;
    const w = G.players.find(p => G.decades.every(d => decDone(p, d)));
    if (w && !G.over) { G.over = { id: w.id }; log(`${w.name} completed the collection!`); setTimeout(confetti, 250); }
  }

  // ---------- playback ----------
  async function resolveMedia(song) {
    if (S.source === 'spotify' && !isOnline()) {   // online, the host plays the same 30-second clip as the players
      if (song.uri) return { kind: 'spotify', key: keyOf(song), uri: song.uri, id: song.uri.split(':').pop() };
      const r = await SpotifyApi.search(song);
      return r && { kind: 'spotify', key: keyOf(song), ...r };
    }
    const p = await Preview.find(song);
    return p && { kind: 'preview', key: keyOf(song), ...p };
  }

  function ensureSdk() {
    if (sdkDevice) return Promise.resolve(sdkDevice);
    if (!sdkPromise) sdkPromise = SpotifyApi.initPlayer('Needle Drop', (+S.volume) / 100).then(id => (sdkDevice = id)).catch(e => { sdkPromise = null; throw e; });
    return sdkPromise;
  }

  function startPos() {
    if (S.start === 'skip') return 30000;
    if (S.start === 'random' && media && media.duration) return Math.floor(media.duration * (0.2 + Math.random() * 0.3));
    return 0;
  }

  const qrMode = () => !isOnline() && (S.source === 'spotify' ? S.spotifyOut === 'qr' : S.previewOut === 'qr');

  let playSeq = 0;   // a newer start (or a stop) cancels an older start that is still loading
  async function startPlayback() {
    const seq = ++playSeq, wasHeld = held();
    if (!media && G.round && G.round.song) {
      try { media = await resolveMedia(G.round.song); } catch (e) { return flash(playError(e), 'bad'); }
      if (!media) return flash('Could not find that song again. Skip it.', 'bad');
    }
    if (!media || qrMode()) { render(); return; }
    clearTimeout(stopTimer);
    try {
      if (media.kind === 'preview') {
        if (isOnline()) await Clips.start([media.url, media.alt]);   // online the clips go round, so nobody's song stops after 30 seconds
        else { Clips.clear(); audio.loop = false; audio.src = media.url; audio.currentTime = 0; await audio.play(); }
        if (seq !== playSeq) return;
      } else {
        let dev;
        if (S.spotifyOut === 'browser') dev = await ensureSdk();
        else {
          const d = await SpotifyApi.pickDevice(S.deviceId, S.deviceName);
          if (!d) throw Object.assign(new Error('nodevice'), { noDevice: true });
          dev = d.id; media.devName = d.name;
        }
        await SpotifyApi.play(media.uri, dev, startPos());
        media.dev = dev; media.started = true;
        if (!wasHeld && held()) { await SpotifyApi.pause(dev).catch(() => {}); render(); return; }   // someone buzzed while Spotify was still starting
      }
      ui.playing = true;
      if (+S.stopAfter) stopTimer = setTimeout(pausePlayback, +S.stopAfter * 1000);
    } catch (e) {
      if (seq !== playSeq || (e && e.name === 'AbortError')) return;   // replaced by a newer song, not an error
      ui.playing = false;
      flash(playError(e), 'bad');
    }
    render();
  }

  function playError(e) {
    if (e && e.name === 'NotAllowedError') return 'The browser blocked autoplay. Press Play.';
    const who = ui.spUser ? ` as ${ui.spUser.display_name || ui.spUser.id}` : '';
    if (e && e.noDevice) return `Spotify can't see any device signed in${who}. Open the Spotify app on your phone or computer, check it's the same account, then press Play.`;
    if (e && (e.reason === 'NO_ACTIVE_DEVICE' || e.status === 404)) {
      if (S.spotifyOut === 'browser') return 'The in-browser Spotify player is not answering. In setup → Music, pick "On a Spotify device" instead.';
      return `Spotify couldn't reach ${media && media.devName ? '“' + media.devName + '”' : 'the device'}. Play any song on it for a second, then press Play here.`;
    }
    if (e && (e.reason === 'PREMIUM_REQUIRED' || e.status === 403)) return 'Spotify said no: playback control needs Premium (' + e.message + ').';
    return (e && e.message) || 'Playback failed.';
  }

  async function pausePlayback() {
    clearTimeout(stopTimer);
    if (isOnline()) NDOnline.send({ t: 'pause' });
    ui.playing = false;
    if (media && media.kind === 'preview') audio.pause();
    else if (media && media.started) await SpotifyApi.pause(media.dev).catch(() => {});
    render();
  }
  async function resumePlayback() {
    if (isOnline() && G) NDOnline.send({ t: 'resume', n: G.roundNo });
    if (!media || qrMode() || (media.kind === 'spotify' && !media.started)) return startPlayback();
    try {
      if (media.kind === 'preview') { if (!audio.src) return startPlayback(); await audio.play(); }
      else await SpotifyApi.resume(media.dev);
      ui.playing = true;
    } catch (e) { flash(playError(e), 'bad'); }
    render();
  }
  // Volume: the preview player directly; Spotify via the in-browser player or the device (debounced).
  let volTimer = null;
  function applyVolume(fromSlider) {
    audio.volume = Math.max(0, Math.min(1, (+S.volume) / 100));
    if (!fromSlider || S.source !== 'spotify' || !SpotifyApi.isConnected()) return;
    clearTimeout(volTimer);
    volTimer = setTimeout(() => {
      const inBrowser = S.spotifyOut === 'browser';
      SpotifyApi.setVolume(+S.volume, inBrowser ? null : (S.deviceId || null), inBrowser).catch(() => {});
    }, 250);
  }

  async function stopPlayback() {
    clearTimeout(stopTimer); playSeq++;
    if (isOnline()) NDOnline.send({ t: 'stop' });
    const was = ui.playing; ui.playing = false;
    audio.pause(); Clips.clear();
    if (was && media && media.kind === 'spotify' && media.started) await SpotifyApi.pause(media.dev).catch(() => {});
  }
  audio.addEventListener('ended', () => { if (Clips.active()) return; ui.playing = false; render(); });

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
  function scoresHTML() {
    const rec = Object.entries(S.records || {}).sort((a, b) => b[1].wins - a[1].wins || b[1].correct - a[1].correct);
    const game = G ? [...G.players].sort(isPoints() ? (a, b) => (b.points || 0) - (a.points || 0) : (a, b) => (b.won || []).length - (a.won || []).length) : [];
    return `<div class="overlay" data-act="closeModal"><div class="modal wide" data-stop>
      ${G ? `<h2>This game</h2>
      <div class="scoregrid">${game.map(p => {
        const pts = isPoints();
        return `<div class="scorecard" style="--c:${p.color}">
          <div class="board-head"><span class="pname">${esc(p.name)}</span><span class="progress">${pts ? (p.points || 0) : (p.won || []).length}<small> ${pts ? 'pts' : 'right'}</small></span></div>
          <p class="muted small" style="margin:0 0 6px">${pts ? `${perfects(p)} perfect · ${(p.won || []).length} songs scored` : `${nDone(p)}/${G.decades.length} decades${needN() > 1 ? ` (${nCards(p)} cards)` : ''} · ${p.tokens} tokens`}</p>
          <ol class="wonlist">${(p.won || []).map(w => `<li>${chip(w)} ${esc(w.title)} <span class="muted">${esc(w.artist)}</span>${w.pts ? ` <b>+${w.pts}</b>` : w.half ? ' <span class="muted">½</span>' : ''}</li>`).join('') || '<li class="muted">No songs yet</li>'}</ol>
        </div>`;
      }).join('')}</div>` : ''}
      <h2 style="margin-top:18px">All-time</h2>
      ${rec.length ? `<table class="rectable"><thead><tr><th>Player</th><th>Games</th><th>Wins</th><th>Songs right</th><th>Per game</th></tr></thead><tbody>
        ${rec.map(([name, r]) => `<tr><td>${esc(name)}</td><td>${r.games}</td><td>${r.wins}</td><td>${r.correct}</td><td>${r.games ? (r.correct / r.games).toFixed(1) : '–'}</td></tr>`).join('')}</tbody></table>`
        : '<p class="note">Finished games are counted here (by player name).</p>'}
      <div class="close-row">${rec.length ? '<button class="btn ghost danger" data-act="resetRecords">Reset all-time</button>' : ''}<button class="btn primary" data-act="closeModal">Close</button></div>
    </div></div>`;
  }

  function pastHTML() {
    const list = loadPast().reverse();
    return `<div class="overlay" data-act="closeModal"><div class="modal wide" data-stop>
      <h2>Past songs (<span id="past-n">${list.length}</span>)</h2>
      <p class="note">Songs that have already come up. While “Past songs” is unticked in setup, none of these will be drawn again. Remove a song to allow it again.</p>
      <div class="revlist">${list.slice(0, 400).map(x => `<div class="revrow"><span class="ychip" style="--d:${dVar(Math.min(2020, Math.max(1950, decadeOf(x.year))))}">${x.year}</span>
        <span style="flex:1"><b>${esc(x.title)}</b> <span class="muted">${esc(x.artist)}</span></span>
        <button class="btn tiny ghost" data-act="pastRm" data-k="${esc(x.k)}" title="Allow this song again">✕</button></div>`).join('') || '<p class="note">Nothing yet.</p>'}</div>
      ${list.length > 400 ? `<p class="note">Showing the 400 most recent.</p>` : ''}
      <div class="close-row">${list.length ? '<button class="btn ghost danger" data-act="pastClear">Clear all</button>' : ''}<button class="btn primary" data-act="closeModal">Done</button></div>
    </div></div>`;
  }


  function reviewHTML() {
    const m = ui.modal;
    const l = (S.lists || []).find(x => x.id === m.id);
    if (!l) return '';
    const q = (m.q || '').toLowerCase();
    const groups = {
      unsure: l.songs.filter(x => x.checked && !isSure(x)),
      fixed: l.songs.filter(x => x.albumYear && x.albumYear !== x.year),
      all: l.songs,
    };
    let rows = groups[m.filter] || groups.unsure;
    if (q) rows = rows.filter(x => (x.artist + ' ' + x.title + ' ' + x.year).toLowerCase().includes(q));
    const shown = rows.slice(0, 200);
    const tab = (k, label) => `<button class="btn tiny ${m.filter === k ? 'primary' : ''}" data-act="revTab" data-k="${k}">${label} (${groups[k].length})</button>`;
    return `<div class="overlay" data-act="closeModal"><div class="modal wide" data-stop>
      <h2>Release years: ${esc(l.name)}</h2>
      <p class="note">“Unconfirmed” means MusicBrainz didn't know the song, so the year is Spotify's best guess. Change a year and it's saved right away.</p>
      <div class="row">${tab('unsure', 'Unconfirmed')}${tab('fixed', 'Corrected')}${tab('all', 'All')}
        <input id="rev-q" data-field="revQ" value="${esc(m.q || '')}" placeholder="Search artist or title" autocomplete="off" style="flex:1;min-width:160px"></div>
      <div class="revlist">${shown.map(x => {
        const i = l.songs.indexOf(x);
        return `<div class="revrow"><input type="number" min="1900" max="2100" value="${x.year}" data-field="revYear" data-i="${i}" aria-label="Year">
          <span><b>${esc(x.title)}</b> <span class="muted">${esc(x.artist)}</span><br>
          <small class="muted">${x.yearSrc === 'host' ? 'set by you' : x.yearSrc ? esc(x.yearSrc) : 'not checked yet'}${x.albumYear && x.albumYear !== x.year ? ` · Spotify album ${x.albumYear}` : ''}</small></span></div>`;
      }).join('') || '<p class="note">Nothing here.</p>'}</div>
      ${rows.length > shown.length ? `<p class="note">Showing 200 of ${rows.length}. Search to narrow it down.</p>` : ''}
      <div class="close-row"><button class="btn primary" data-act="closeModal">Done</button></div>
    </div></div>`;
  }

  // "In play: 3 280 songs (120 in more than one list, 45 already played)"
  function deckNote() {
    const all = (S.lists || []).filter(l => l.on).reduce((n, l) => n + l.songs.length, 0)
      + builtIn().length + parseCustom(S.customText).length;
    if (!all) return '';
    const savedPast = S.usePast;
    S.usePast = true; const uniq = fullDeck().length; S.usePast = savedPast;
    const play = S.usePast ? uniq : fullDeck().length;
    const bits = [];
    if (all > uniq) bits.push(`${all - uniq} duplicates merged`);
    if (uniq > play) bits.push(`${uniq - play} already played`);
    return `<b>In play: ${play} songs</b>${bits.length ? ` (${bits.join(', ')})` : ''}.`;
  }

  function listSummary(l) {
    const ys = l.songs.map(x => x.year).sort((a, b) => a - b);
    const done = l.songs.filter(x => x.checked).length;
    const fixed = l.songs.filter(x => x.albumYear && x.albumYear !== x.year).length;
    const unsure = l.songs.filter(x => x.checked && !isSure(x)).length;
    const toRefine = l.songs.filter(x => x.yearSrc === 'MusicBrainz' && !x.refined).length;
    const status = done < l.songs.length
      ? `<span id="chk-${esc(l.id)}">Checking years ${done}/${l.songs.length}…</span>`
      : `${fixed} corrected, ${unsure} unconfirmed${toRefine ? ` · <span id="chk-${esc(l.id)}">double-checking, ${toRefine} to go…</span>` : ''}`;
    return ys.length ? `${ys.length} songs · ${ys[0]}–${ys[ys.length - 1]} · ${status}` : 'empty';
  }

  // ---------- rendering ----------
  const ICON_SUN = '<svg class="sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/></svg>';
  const ICON_MOON = '<svg class="moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>';

  function topbar(extra = '') {
    return `<header class="topbar"><div class="topbar-inner">
      <a class="brand" href="./" data-act="home"><img class="brand-icon" src="icon.svg" alt="" width="30" height="30"><span>Needle Drop</span><span class="brand-sub">quiz</span></a>
      <span class="spacer"></span>${extra}
      <button class="btn tiny ghost" data-act="history">History</button>
      <button class="btn tiny ghost" data-act="rules">How to play</button>
      <button class="icon-btn" data-act="theme" title="Light / dark" aria-label="Light / dark">${ICON_SUN}${ICON_MOON}</button>
    </div></header>`;
  }

  function rulesHTML() {
    const gm = G ? (G.mode || 'cards') : S.mode;
    if (gm !== 'cards') {
      const songs = G ? G.pointSongs : +S.pointSongs;
      const one = (G ? G.yearRule : S.yearRule) === 'one';
      return `<div class="overlay" data-act="closeModal"><div class="modal" data-stop>
      <h2>How to play: ${MODES[gm]}</h2>
      <ol>
        ${gm === 'turns' ? '<li><b>Take turns picking a decade.</b> The player whose turn it is picks, and a song from that decade plays.</li>' : '<li><b>A random song plays.</b> The screen only shows a spinning record. No peeking!</li>'}
        <li><b>Everyone writes down</b> the artist, the title and the year on paper. No shouting!</li>
        <li><b>Reveal</b>, and the host ticks what each player got right: <b>1 point each</b> for artist, title and ${one ? 'year (one year off still counts)' : 'the exact year'}. Nail all three for 3 points.</li>
        <li>Some songs come with a <b>bonus question</b> worth 1 more point.</li>
        <li><b>${songs ? `After ${songs} songs` : 'When you end the quiz'}</b>, most points wins.</li>
      </ol>
      <div class="close-row"><button class="btn primary" data-act="closeModal">Got it</button></div>
    </div></div>`;
    }
    const need = G ? needN() : +S.need || 1;
    const both = (G ? G.answerRule : S.answerRule) === 'both';
    const pc = k => G ? cost(k) : +S.powers[k] || 0;
    const n = G ? G.reqSongs : +S.requestSongs;
    const tk = c => `${c} token${c > 1 ? 's' : ''}`;
    const powerLis = [
      pc('request') && `<li><b>♪ Choose the next decade (${tk(pc('request'))}):</b> the next ${n === 1 ? 'song comes' : n + ' songs come'} from a decade you still need. Everyone hears it, so you still have to win the race.</li>`,
      pc('block') && `<li><b>🚫 Block a player (${tk(pc('block'))}):</b> they can't answer the next song.</li>`,
      pc('skip') && `<li><b>⏭ Force skip (${tk(pc('skip'))}):</b> called it first but don't want anyone to score it? Skip the song: nobody gets it.</li>`,
      pc('list') && `<li><b>🎚 Pick the playlist (${tk(pc('list'))}):</b> choose which of the ticked lists the next song comes from.</li>`,
      pc('unlock') && `<li><b>★ ${need > 1 ? 'Buy a decade card' : 'Unlock a decade'} (${tk(pc('unlock'))}):</b> ${need > 1 ? 'a card for any unfinished decade' : 'fill any empty decade straight away'}.</li>`,
    ].filter(Boolean);
    return `<div class="overlay" data-act="closeModal"><div class="modal" data-stop>
      <h2>How to play</h2>
      <ol>
        <li><b>The host presses “New song”.</b> The music plays but the screen only shows a spinning record. No peeking!</li>
        <li><b>Know it? BUZZ!</b> The song stops${isOnline() ? '' : ' and the host picks who buzzed'}. That player says the ${both ? '<b>artist and title</b>' : '<b>artist or title</b>'} <i>and</i> the right <b>decade</b>. The host has the final say.</li>
        <li><b>Wrong, or no answer?</b> That player loses a token (down to ${MIN_TOKENS}) and is locked out for the round, and the song goes on.</li>
        ${both ? '<li><b>Only got one of them?</b> Calling just the artist or just the title earns a token, and because you called first, nobody else can win that card.</li>' : ''}
        <li><b>Reveal</b>, and the host taps the winner. The card goes into that player's slot for its decade${need > 1 ? `. You need <b>${need} cards</b> in a decade to complete it` : ''}.</li>
        <li><b>A correct answer earns a token</b> when it doesn't add a card to an unfinished decade.</li>
        ${(G ? G.bonusQ !== false : S.bonusQ) ? `<li>Some songs come with a <b>bonus question</b>: the first right answer earns <b>${BONUS_TOKENS} tokens</b>.</li>` : ''}
        ${powerLis.length ? `<li><b>Spend tokens on power-ups</b> (the “Spend tokens” button on your board):<ul>${powerLis.join('')}</ul></li>` : ''}
        <li><b>First to complete every decade wins.</b></li>
      </ol>
      <p class="muted small">Keyboard for the host: <b>Enter</b> = new song / reveal / next, <b>Space</b> = BUZZ while a song plays, <b>U</b> = undo.</p>
      <div class="close-row"><button class="btn primary" data-act="closeModal">Got it</button></div>
    </div></div>`;
  }

  function onlineSetupHTML() {
    const st = ui.onlineStatus;
    const link = NDOnline.inviteUrl(S.onlineId);
    const roster = onlineRoster();
    return `<label class="field"><span>Your name (you're the host)</span><input data-field="onlineName" value="${esc(S.onlineName)}" maxlength="24" placeholder="Host" autocomplete="off"></label>
      ${st === 'on' ? `<div class="field"><span>Invite link: send it to your friends</span>
          <div class="row"><input readonly value="${esc(link)}"><button class="btn primary" data-act="copyInvite">Copy</button></div></div>
        <div class="field"><span>In the game (${roster.length})</span></div>
        <ul class="glist">${roster.map((x, i) => `<li><span class="dot" style="--c:${COLORS[i % COLORS.length]}"></span>${esc(x.name)}${x.gid === 'host' ? ' <span class="muted small">host</span>' : ''}</li>`).join('')}</ul>
        <p class="note">Everyone, you included, hears the same 30-second clips in their own browser, so there's no stream delay. Most songs have two clips (Apple Music and Deezer), often from different parts of the song; they take turns until you move on. Whoever knows it taps <b>BUZZ</b> (or presses <b>Space</b>): the song stops for everyone and their name pops up. <b>Reveal</b>, <b>Skip</b> and <b>Next song</b> are votes: when most of the room has voted it goes after 5 seconds, or 15 while someone is answering (untick to wait). A skip waits until the song has played 20 seconds, then counts down 10, unless everyone votes. A buzz stops any countdown. Everyone starts with 1 token. Buzzing and then answering wrong (or not at all) costs a token, down to -3. Scoring stays with you. Tap an emoji to react to the song or someone's guess.</p>`
      : st === 'error' ? `<p class="note bad">Could not start online play (${esc(ui.onlineErr || '')}). <button class="btn tiny" data-act="goOnline">Try again</button></p>`
      : '<p class="note">Starting online play…</p>'}
      <button class="btn tiny ghost danger" data-act="stopOnline">Stop hosting</button>`;
  }

  function setupHTML() {
    const counts = deckCounts();
    const total = fullDeck().length;
    const sp = SpotifyApi.isConnected();
    ensureChars();
    const players = S.players.map((n, i) => `<div class="prow">
        ${window.NDChars ? `<button class="chbtn" data-act="editChar" data-i="${i}" title="Edit this character" aria-label="Edit player ${i + 1}'s character"><span class="chspot" data-key="${S.chars[i].id}" data-own></span></button>` : `<span class="dot" style="--c:${COLORS[i % COLORS.length]}"></span>`}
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
          <select data-field="deviceId"><option value="">Automatic (the one playing, else a computer)</option>${devOpts}</select>
          <button class="btn" data-act="spDevices" ${sp ? '' : 'disabled'}>⟳ Refresh</button></div>
          <p class="note">${sp && ui.spUser ? (ui.devices.length ? `Spotify sees ${ui.devices.length === 1 ? 'one device' : ui.devices.length + ' devices'} on ${esc(ui.spUser.display_name || ui.spUser.id)}'s account.` : `Spotify sees no devices on ${esc(ui.spUser.display_name || ui.spUser.id)}'s account right now.`) + ' ' : ''}Device missing? Open the Spotify app on it, signed in to the same account, then press Refresh. It doesn't have to be playing.</p></div>` : ''}
      ${S.spotifyOut !== 'qr' ? `<div class="row" style="margin-top:10px">
        <label class="field" style="flex:1"><span>Start the song</span><select data-field="start">
          <option value="start" ${S.start === 'start' ? 'selected' : ''}>From the beginning</option>
          <option value="skip" ${S.start === 'skip' ? 'selected' : ''}>Skip the intro (30 s in)</option>
          <option value="random" ${S.start === 'random' ? 'selected' : ''}>Random point (harder)</option></select></label>
        <label class="field" style="flex:1"><span>Auto-pause after</span><select data-field="stopAfter">
          ${[0, 15, 30, 45, 60].map(v => `<option value="${v}" ${+S.stopAfter === v ? 'selected' : ''}>${v ? v + ' seconds' : 'Never'}</option>`).join('')}</select></label></div>` : ''}
    </div>`;

    return `${topbar()}<main class="main">
      <div class="hero"><h1>Name the tune. <em>${S.mode === 'cards' ? 'Collect the decades.' : 'Score the points.'}</em></h1>
        <p>${S.mode === 'cards' ? 'A song plays, nobody sees what it is. First to name it and its decade claims the card. Fill a card for every decade to win.' : 'A song plays, nobody sees what it is. Everyone writes down artist, title and year. One point for each one you get right.'}</p></div>
      ${S.online && ui.onlineStatus === 'on' && window.NDChars ? '<section class="card chcard"><h2>Your character</h2><div id="chbuild"></div></section>' : ''}
      <div class="setup-grid">
        <section class="card"><h2><span class="step">1</span>Players</h2>
          <div class="seg" role="group" aria-label="Where are the players?">
            <button class="btn ${S.online ? 'ghost' : 'primary'}" data-act="setLocal" aria-pressed="${!S.online}">In the room</button>
            <button class="btn ${S.online ? 'primary' : 'ghost'}" data-act="goOnline" aria-pressed="${!!S.online}" ${S.online ? 'disabled' : ''}>Online</button></div>
          ${S.online ? onlineSetupHTML() : `${players}
          <button class="btn ghost" data-act="addPlayer" ${S.players.length >= 10 ? 'disabled' : ''}>+ Add player</button>
          ${window.NDChars ? '<p class="note">Tap a character to change how it looks. They all stand at the bottom of the screen during the game.</p>' : ''}`}
        </section>
        <section class="card"><h2><span class="step">2</span>Songs <span class="pill">${total} in the deck</span></h2>
          <p class="note" style="margin-top:-6px">Tick the lists to draw from this game. Mix as many as you like. ${deckNote()}</p>
          <label class="check"><input type="checkbox" data-field="useBuiltIn" ${S.useBuiltIn ? 'checked' : ''}><span><b>Built-in hits</b> <span class="muted small">${SONGS.length} songs · ${yearSpan(SONGS)}</span></span></label>
          ${`<div class="genres"><span class="muted small">Genres</span><label class="check"><input type="checkbox" data-field="useSwedish" ${S.useSwedish ? 'checked' : ''}><span><b>Svenska hits</b> <span class="muted small">${SONGS_SE.length} songs · ${yearSpan(SONGS_SE)}</span></span></label>${GENRES.map(g => `<label class="check"><input type="checkbox" data-field="genre" data-id="${esc(g.id)}" ${(S.genres || {})[g.id] ? 'checked' : ''}><span><b>${esc(g.name)}</b> <span class="muted small">${g.songs.length} songs · ${yearSpan(g.songs)}</span></span></label>`).join('')}</div>`}
          <div class="listrow">
            <label class="check"><input type="checkbox" data-field="usePast" ${S.usePast ? 'checked' : ''}><span><b>Past songs</b> <span class="muted small">${loadPast().length} already played · ${S.usePast ? 'can come up again' : 'skipped'}</span></span></label>
            <button class="btn tiny ghost" data-act="pastView" ${loadPast().length ? '' : 'disabled'}>View</button></div>
          ${(S.lists || []).map(l => `<div class="listrow">
            <label class="check"><input type="checkbox" data-field="listOn" data-id="${esc(l.id)}" ${l.on ? 'checked' : ''}><span><b>${esc(l.name)}</b> <span class="muted small">${listSummary(l)}</span></span></label>
            <button class="btn tiny ghost" data-act="review" data-id="${esc(l.id)}" title="Review release years">Years</button>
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
          ${isOnline() && S.source === 'spotify' ? '<p class="note"><b>Online games always use 30-second clips, even with Spotify connected.</b> Your Spotify login only plays on your own devices, so your friends could not hear it. Spotify full songs play when you are all in the same room.</p>' : ''}
          <div class="options">
            ${radio('source', 'preview', S.source, 'Quick previews', '30-second clips, no login. Works right away.')}
            ${radio('source', 'spotify', S.source, 'Spotify', 'Full songs from Spotify. Needs Premium and a one-time setup.')}
          </div>
          ${S.source === 'spotify' ? spotifyPanel : previewPanel}
        </section>
        <section class="card"><h2><span class="step">4</span>Game mode</h2>
          <div class="options">
            ${radio('mode', 'cards', S.mode, 'Collect decades', 'First to call the song wins its card. Fill every decade to win.')}
            ${radio('mode', 'points', S.mode, 'Points', 'Random songs. Everyone writes artist, title and year. 1 point each.')}
            ${radio('mode', 'turns', S.mode, 'Pick a decade', 'Like Points, but players take turns choosing the decade.')}
          </div>
          <div class="field" style="margin-top:12px"><span>${S.mode === 'cards' ? 'Decades to collect' : 'Songs come from'}</span></div>
          <div class="chips">${chips}</div>
          ${S.mode === 'cards'
            ? `<label class="field" style="margin-top:10px"><span>Cards needed per decade</span><select data-field="need">
                ${[1, 2, 3].map(v => `<option value="${v}" ${+S.need === v ? 'selected' : ''}>${v === 1 ? '1 card (about 45 min with 4 players)' : `${v} cards (a longer game)`}</option>`).join('')}</select></label>`
            : `<div class="row" style="margin-top:10px">
                <label class="field" style="flex:1"><span>Songs per game</span><select data-field="pointSongs">
                  ${[10, 15, 20, 30, 40, 0].map(v => `<option value="${v}" ${+S.pointSongs === v ? 'selected' : ''}>${v ? v + ' songs' : 'Until we end it'}</option>`).join('')}</select></label>
                <label class="field" style="flex:1"><span>Year point</span><select data-field="yearRule">
                  <option value="exact" ${S.yearRule !== 'one' ? 'selected' : ''}>Exact year</option>
                  <option value="one" ${S.yearRule === 'one' ? 'selected' : ''}>One year off counts</option></select></label></div>`}
        </section>
        <section class="card"><h2><span class="step">5</span>House rules</h2>
          <label class="field"><span>Same artist</span><select data-field="artistMax">
            ${[1, 2, 3, 0].map(v => `<option value="${v}" ${+S.artistMax === v ? 'selected' : ''}>${v ? `Max ${v} song${v > 1 ? 's' : ''} per game` : 'No limit'}</option>`).join('')}</select></label>
          <label class="check"><input type="checkbox" data-field="bonusQ" ${S.bonusQ ? 'checked' : ''}><span><b>Bonus questions</b> <span class="muted small">${TRIVIA.size} famous songs have a follow-up question</span></span></label>
          ${S.mode !== 'cards' ? '' : `
          <div class="field" style="margin-top:10px"><span>What counts as a correct answer?</span></div>
          <div class="options">
            ${radio('answerRule', 'either', S.answerRule, 'Artist or title', 'Either one, plus the right decade, wins the card.')}
            ${radio('answerRule', 'both', S.answerRule, 'Artist and title', 'Both are needed for the card. Only one = a token, and nobody else can win that card.')}
          </div>
          <p class="note">A correct answer that doesn't add a card to an unfinished decade earns a token${S.bonusQ ? ', a bonus question 2' : ''}. Power-ups to spend them on (Off leaves one out):</p>
          <div class="powers-setup">
            ${POWERS.map(pw => `<label class="field"><span>${pw.icon} <b>${pw.k === 'unlock' && +S.need > 1 ? 'Buy a decade card' : pw.name}</b> <span class="muted small">${pw.desc}</span></span><select data-field="power" data-k="${pw.k}">
              ${[0, ...pw.costs].map(v => `<option value="${v}" ${+S.powers[pw.k] === v ? 'selected' : ''}>${v ? `${v} token${v > 1 ? 's' : ''}` : 'Off'}</option>`).join('')}</select></label>`).join('')}
            ${+S.powers.request ? `<label class="field"><span>Songs per decade choice</span><select data-field="requestSongs">
              ${[1, 2, 3, 5].map(v => `<option value="${v}" ${+S.requestSongs === v ? 'selected' : ''}>${v} song${v > 1 ? 's' : ''}</option>`).join('')}</select></label>` : ''}
          </div>`}
        </section>
      </div>
      <div class="startbar">
        <button class="btn primary big" data-act="start">Start game ▶</button>
        ${G && !G.over ? '<button class="btn" data-act="resume">Back to current game</button>' : ''}
        ${Object.keys(S.records || {}).length ? '<button class="btn ghost" data-act="scores">All-time scores</button>' : ''}
      </div>
    </main>`;
  }

  function volHTML() {
    if (qrMode()) return '';
    return `<label class="vol" title="Volume"><span aria-hidden="true">${+S.volume ? '🔊' : '🔇'}</span><input type="range" min="0" max="100" step="5" value="${+S.volume}" data-field="volume" aria-label="Volume"></label>`;
  }
  function pickerHTML() {
    const p = turnPlayer();
    return `<div class="picker" style="--c:${p.color}"><h3><span class="dot" style="--c:${p.color}"></span>${esc(p.name)}, pick a decade</h3>
      <div class="chips">${G.decades.map(d => `<button class="chip" style="--c:${dVar(d)}" data-act="pickDecade" data-d="${d}" ${ui.busy ? 'disabled' : ''}><b>${dLabel(d)}</b></button>`).join('')}</div></div>`;
  }
  function bonusHTML(r) {
    if (!r.q) return '';
    const [q, a] = r.q.q;
    const pts = isPoints();
    const given = r.q.by !== undefined;
    return `<div class="bonus"><h3>Bonus question</h3><p class="bq">${esc(q)}</p>
      ${r.q.open ? `<p class="ba">${esc(a)}</p>` : `<button class="btn tiny" data-act="bonusOpen">Show answer</button>`}
      ${!pts && r.q.open ? `<div class="who">${G.players.map(p => `<button class="btn tiny pbtn" style="--c:${p.color}" data-act="bonusToken" data-p="${p.id}" aria-pressed="${r.q.by === p.id}" ${given ? 'disabled' : ''}>${esc(p.name)} +${BONUS_TOKENS} tokens</button>`).join('')}
        <button class="btn tiny ghost" data-act="bonusToken" data-p="" ${given ? 'disabled' : ''}>Nobody</button></div>` : ''}
      ${pts && r.q.open && !r.scored ? '<p class="muted small">Tick “Bonus” below for everyone who got it.</p>' : ''}</div>`;
  }
  function pointsHTML(r) {
    const done = !!r.scored;
    const cols = [['a', 'Artist'], ['t', 'Title'], ['y', G.yearRule === 'one' ? 'Year ±1' : 'Year'], ...(r.q ? [['b', 'Bonus']] : [])];
    const rows = G.players.map(p => {
      const x = (r.pts || {})[p.id] || {};
      return `<tr><td class="pn"><span class="dot" style="--c:${p.color}"></span>${esc(p.name)}</td>
        ${cols.map(([k, label]) => `<td><button class="tick" data-act="pt" data-p="${p.id}" data-k="${k}" aria-pressed="${!!x[k]}" ${done ? 'disabled' : ''} aria-label="${esc(p.name)}: ${label}">✓</button></td>`).join('')}
        <td class="pts">${ptSum(x) ? '+' + ptSum(x) : ''}</td></tr>`;
    }).join('');
    const last = G.pointSongs && G.roundNo >= G.pointSongs;
    return `<div class="award"><h3>${done ? 'Points saved' : 'Tick what each player wrote down right'}</h3>
      <table class="ptable"><thead><tr><th></th>${cols.map(c => `<th>${c[1]}</th>`).join('')}<th></th></tr></thead><tbody>${rows}</tbody></table>
      ${done ? '' : `<div class="main-action"><button class="btn primary" data-act="savePts">${last ? 'Save points and finish' : 'Save points'} <kbd>Enter</kbd></button></div>`}</div>`;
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
        <div class="year">${r.song.year}${star({ unsure: yearUnsure(r.song) })}</div>
        <div class="title">${esc(r.song.title)}</div>
        <div class="artist">${esc(r.song.artist)}</div>
        ${r.song.from ? `<div class="fromnote">${esc(fromText(r.song))}</div>` : ''}
        <span class="dbadge">${dLabel(d)}</span>
        ${r.song.albumYear && r.song.albumYear !== r.song.year ? `<div class="yearnote">First released ${r.song.year}${r.song.yearSrc && r.song.yearSrc !== 'host' ? ` (${esc(r.song.yearSrc)})` : ''}. Spotify album says ${r.song.albumYear}.</div>` : ''}
        ${yearUnsure(r.song) ? `<div class="yearnote">* ${r.song.list ? "Year from Spotify only: MusicBrainz couldn't confirm it" : 'Year not confirmed by MusicBrainz'}</div>` : ''}
        ${r.song.added ? '<div class="yearnote">Added from the built-in hits</div>' : ''}</div>`;
    } else {
      const rq = st === 'playing' && r.req;
      card = `<div class="songcard back"><div class="q ${st === 'playing' ? '' : 'dim'}">?</div>
        <div class="cap">${st === 'loading' ? 'Shuffling…' : st === 'playing' ? 'Mystery track #' + G.roundNo : 'Ready'}</div>
        ${rq ? `<span class="dbadge" style="--c:${dVar(rq.d)}">${dLabel(rq.d)}</span><div class="cap" style="margin-top:4px">Requested by ${esc((player(rq.by) || {}).name || '?')}</div>` : ''}
        ${st === 'playing' && r.pick ? `<span class="dbadge" style="--c:${dVar(r.pick.d)}">${dLabel(r.pick.d)}</span><div class="cap" style="margin-top:4px">Picked by ${esc((player(r.pick.by) || {}).name || '?')}</div>` : ''}</div>`;
    }
    const deck = `<div class="deck"><div class="turntable ${spin}"><div class="vinyl"><div class="vinyl-label" style="--c:${revealed ? dVar(d) : 'var(--accent)'}"></div></div></div>${card}</div>`;

    let status = '', controls = '', extra = '', main = '', qr = '', award = '';
    const link = shareUrl();
    const showQr = st === 'playing' && (qrMode() || ui.showQR) && link;
    if (st === 'idle') {
      status = G.roundNo ? '' : isPoints() ? 'Pens and paper ready? Eyes off the screen!' : 'Everyone ready? Eyes off the screen!';
      main = G.mode === 'turns' ? pickerHTML() : isOnline() ? voteBtn('next', 'btn primary big', '▶ New song') : `<button class="btn primary big" data-act="newSong">▶ New song <kbd>Enter</kbd></button>`;
    } else if (st === 'loading') {
      status = 'Finding a song…';
      main = `<button class="btn primary big" disabled>Shuffling…</button>`;
    } else if (st === 'playing') {
      status = r.asking ? 'The song is stopped' : qrMode() ? 'Scan the code to play the song' : ui.playing ? (!isPoints() ? 'Now playing… buzz if you know it' : 'Now playing… who knows it?') : 'Paused';
      const canCtl = !qrMode();
      const qrBtns = isOnline() ? '' : `<button class="btn${canCtl ? ' tiny' : ''}" data-act="toggleQR" ${link ? '' : 'disabled'}>${showQr && !qrMode() ? 'Hide QR' : 'QR code'}</button>
        ${link ? `<a class="btn${canCtl ? ' tiny' : ''}" href="${esc(link)}" target="_blank" rel="noopener" title="${media && media.kind === 'spotify' ? 'Opens Spotify, which shows the title' : 'Opens a hidden player'}">↗ Link</a>` : ''}`;
      controls = `${canCtl ? `<button class="btn" data-act="togglePlay" ${r.asking ? 'disabled' : ''}>${ui.playing ? '❚❚ Pause' : '▶ Play'}</button>
          <button class="btn" data-act="replay" ${r.asking ? 'disabled' : ''}>⟲ Replay</button>` : qrBtns}
        ${isOnline() ? voteBtn('skip', 'btn ghost', '⏭ Skip') : '<button class="btn ghost" data-act="skip" title="Show the song, nobody scores">Skip</button>'}`;
      if (canCtl) extra = qrBtns;
      main = isOnline() ? voteBtn('reveal', 'btn primary big', 'Reveal') : `<button class="btn primary big" data-act="reveal" ${r.asking ? 'disabled title="Pick who buzzed first"' : ''}>Reveal <kbd>Enter</kbd></button>`;
      if (showQr) {
        qr = `<div class="qr-box"><div class="qr">${qrSvg(link)}</div>
          <p class="small muted">${media.kind === 'spotify' ? 'Opens Spotify, which <b>shows the title</b>. Scanner: put the phone face down!' : 'Opens a player that never shows the title.'}</p></div>`;
      }
    } else if (revealed) {
      const done = r.winner !== undefined;
      status = r.skipped ? `Skipped: nobody ${isPoints() ? 'scores' : 'gets'} this one.` : done ? '' : isPoints() ? 'Tick the points below' : 'Who got it? Pick below';
      controls = `<button class="btn" data-act="togglePlay">${ui.playing ? '❚❚ Pause' : '▶ Play'}</button>
        <button class="btn" data-act="replay">⟲ Replay</button>
        ${done ? '' : '<button class="btn ghost" data-act="fixYear" title="Wrong year? Correct it before scoring">✎ Fix year</button>'}`;
      const waitNext = why => `<button class="btn primary big" disabled title="${why}">Next song ▶</button>`;
      const nextBtn = isOnline() ? voteBtn('next', 'btn primary big', 'Next song ▶') : `<button class="btn primary big" data-act="newSong">Next song ▶ <kbd>Enter</kbd></button>`;
      if (r.skipped) {
        award = '';
        main = G.over ? '' : G.mode === 'turns' ? pickerHTML() : nextBtn;
      } else if (isPoints()) {
        award = pointsHTML(r);
        main = done && !G.over ? (G.mode === 'turns' ? pickerHTML() : nextBtn) : G.over ? '' : waitNext('Save the points first');
      } else {
      const both = G.answerRule === 'both';
      const who = G.players.map(p => blockedNow(p.id)
        ? `<button class="btn pbtn" style="--c:${p.color}" disabled title="Blocked this song">🚫 ${esc(p.name)}</button>`
        : both
        ? `<span class="pgroup"><button class="btn pbtn" style="--c:${p.color}" data-act="award" data-p="${p.id}" aria-pressed="${r.winner === p.id && !r.half}" ${done ? 'disabled' : ''}>${esc(p.name)}</button><button class="btn pbtn half" style="--c:${p.color}" data-act="award" data-p="${p.id}" data-half="1" aria-pressed="${r.winner === p.id && !!r.half}" title="Only the artist or only the title: a token, and nobody else can win this card" ${done ? 'disabled' : ''}>½</button></span>`
        : `<button class="btn pbtn" style="--c:${p.color}" data-act="award" data-p="${p.id}" aria-pressed="${r.winner === p.id}" ${done ? 'disabled' : ''}>${esc(p.name)}</button>`).join('');
      let result = '<div class="result placeholder" aria-hidden="true">&nbsp;</div>';
      if (done) {
        const p = r.winner && player(r.winner);
        result = r.result === 'filled' ? `<div class="result big-win" style="--c:${p.color}">${esc(p.name)} ${needN() > 1 ? 'completes' : 'fills'} the ${dLabel(d)}!</div>`
          : r.result === 'partial' ? `<div class="result big-win" style="--c:${p.color}">${esc(p.name)} gets a ${dLabel(d)} card: ${cardsOf(p, d).length} of ${needN()}.</div>`
          : r.result === 'half' ? `<div class="result" style="--c:${p.color}">${esc(p.name)} got half: +1 token. Nobody else can win this card.</div>`
          : r.result === 'dupe' ? `<div class="result" style="--c:${p.color}">${esc(p.name)} already had the ${dLabel(d)}, so just +1 token.</div>`
          : r.result === 'outside' ? `<div class="result" style="--c:${p.color}">The ${dLabel(d)} aren't in this game: ${esc(p.name)} gets +1 token.</div>`
          : `<div class="result">Nobody gets this one.</div>`;
      }
      award = `<div class="award"><h3>${both ? 'Who called artist and title first?' : 'Who won the card?'}</h3>
        ${both && !done ? '<p class="muted small" style="margin:-4px 0 8px">½ = called only one of them first: a token, and the card is gone.</p>' : ''}
        <div class="who">${who}<button class="btn ghost" data-act="award" data-p="" ${done ? 'disabled' : ''}>Nobody</button></div>
        ${result}</div>`;
      main = done && !G.over ? nextBtn : G.over ? '' : waitNext('Pick who got it first');
      }
    }
    const buzz = G.round && G.round.buzz;
    const line = buzz ? `<div class="buzzbanner" style="--c:${buzz.color}">🔔 <b>${esc(buzz.name)}</b> buzzed first!
        ${G.round.status === 'playing' ? '<button class="btn tiny" data-act="buzzWrong" title="Wrong or no answer: that player loses a token (down to -3) and is locked out this round, and the song goes on">✗ Wrong, keep playing</button>' : ''}
        ${G.round.status === 'playing' && cost('skip') && player(buzz.pid) && !powerWhyNot(player(buzz.pid), 'skip') ? `<button class="btn tiny" data-act="powSkip" data-p="${buzz.pid}" title="${esc(buzz.name)} spends ${cost('skip')} tokens: the song is skipped and nobody gets it">⏭ Force skip (${cost('skip')})</button>` : ''}</div>`
      : `<span>${status}</span>`;
    // Fixed order, with room kept for the parts that come and go, so buttons stay where they are:
    // who won the card right under the volume, then notes and the bonus question, and the emojis always last.
    return `<section class="stage card">${deck}
      <div class="stage-line">${line}</div>
      ${hostBuzzHTML()}
      <div class="main-action">${main}</div>
      ${voteNoteHTML()}
      <div class="controls">${controls || '<button class="btn" disabled>▶ Play</button><button class="btn" disabled>⟲ Replay</button>'}</div>
      <div class="controls sub">${extra}${volHTML()}</div>
      ${revealed ? award : ''}
      ${qr}
      ${powerNotes(false).map(t => `<div class="queue-note">${esc(t)}</div>`).join('')}
      ${G.round && G.round.status === 'playing' && (G.round.locked || []).length ? `<div class="queue-note">Locked out this round: ${G.round.locked.map(esc).join(', ')}</div>` : ''}
      ${(G.queue || []).length ? `<div class="queue-note">Coming up: ${G.queue.map(q => `<span class="dbadge" style="--c:${dVar(q.d)}">${dLabel(q.d)} ×${q.left}</span> ${esc((player(q.by) || {}).name || '')}`).join(', ')}</div>` : ''}
      ${revealed && G.round.q ? bonusHTML(G.round) : ''}
      ${reactHTML()}
    </section>`;
  }

  function pointBoardsHTML() {
    const best = Math.max(...G.players.map(p => p.points || 0));
    const next = G.mode === 'turns' && !G.over ? turnPlayer().id : null;
    return `<section class="boards ${G.players.length > 4 ? 'many' : ''}${G.players.length > 2 ? ' some' : ''}">${G.players.map(p => {
      const lead = best > 0 && (p.points || 0) === best;
      return `<div class="board ${lead ? 'leader' : ''}" style="--c:${p.color}">
        <div class="board-head"><span class="pname">${esc(p.name)}</span>${lead ? '<span class="crown" title="Leading">♛</span>' : ''}
          ${next === p.id ? '<span class="pill turn">picks next</span>' : ''}
          <span class="progress">${p.points || 0}<small> pts</small></span></div>
        ${(p.won || []).length ? `<div class="wonrow">${(p.won || []).map(w => chip(w, `<sup>${w.pts}</sup>`)).join('')}<span class="muted small">&nbsp;${perfects(p)} perfect</span></div>` : '<p class="muted small" style="margin:8px 0 0">No points yet</p>'}
      </div>`;
    }).join('')}</section>`;
  }

  function boardsHTML() {
    if (isPoints()) return pointBoardsHTML();
    const r = G.round;
    const target = r && r.status === 'revealed' ? decadeOf(r.song.year) : null;
    const N = needN();
    const best = Math.max(...G.players.map(p => nCards(p)));
    return `<section class="boards ${G.players.length > 4 ? 'many' : ''}${G.players.length > 2 ? ' some' : ''}">${G.players.map(p => {
      const n = nDone(p);
      const picking = ui.spend && ui.spend.pid === p.id && (ui.spend.step === 'request' || ui.spend.step === 'unlock');
      const slots = G.decades.map(d => {
        const cs = cardsOf(p, d), k = cs.length;
        const last = [...cs].reverse().find(c => !c.wild);
        const pips = N > 1 ? `<i class="pips">${Array.from({ length: N }, (_, i) => `<i class="${i < k ? 'on' : ''}"></i>`).join('')}</i>` : '';
        const tip = esc(cs.map(c => c.wild ? '★ bought with tokens' : `${c.artist} – ${c.title} (${c.year}${c.unsure ? ', year not confirmed' : ''})`).join('\n'));
        const isNew = ui.newSlot === p.id + d ? ' new' : '';
        if (k >= N && !last) return `<div class="slot wild${isNew}" style="--d:${dVar(d)}" title="Unlocked with tokens"><b>★</b>${dLabel(d)}${pips}</div>`;
        if (k >= N) return `<div class="slot filled${isNew}" style="--d:${dVar(d)}" title="${tip}"><b>${last.year}${last.unsure ? '*' : ''}</b><span>${esc(last.title)}</span>${pips}</div>`;
        if (picking) return `<button class="slot pick" style="--d:${dVar(d)}" data-act="placeWild" data-p="${p.id}" data-d="${d}"><span class="dl">${dLabel(d)}</span>${ui.spend.step === 'request' ? 'Choose ♪' : N > 1 ? '+1 card' : 'Unlock ★'}${pips}</button>`;
        if (k) return `<div class="slot partial${isNew}${target === d ? ' target' : ''}" style="--d:${dVar(d)}" title="${tip}"><span class="dl">${dLabel(d)}</span>${pips}</div>`;
        return `<div class="slot${target === d ? ' target' : ''}" style="--d:${dVar(d)}"><span class="dl">${dLabel(d)}</span>${pips}</div>`;
      }).join('');
      const coins = (p.tokens ? Array.from({ length: Math.min(p.tokens, 10) }, () => '<span class="coin"></span>').join('') : '')
        + `<span class="${p.tokens < 0 ? 'neg ' : p.tokens ? '' : 'muted '}small">&nbsp;${p.tokens} token${p.tokens === 1 ? '' : 's'}</span>`;
      const open = ui.spend && ui.spend.pid === p.id;
      const canSpend = anyPower() && !G.over && POWERS.some(pw => cost(pw.k) && !powerWhyNot(p, pw.k));
      const blocked = (blockedNow(p.id) && r && r.status === 'playing') || (G.blocks || []).some(b => b.target === p.id);
      const lead = best > 0 && nCards(p) === best;
      return `<div class="board ${lead ? 'leader' : ''}" style="--c:${p.color}">
        <div class="board-head"><span class="pname">${esc(p.name)}</span>${lead ? '<span class="crown" title="Leading">♛</span>' : ''}${blocked ? `<span class="pill" title="${blockedNow(p.id) && r.status === 'playing' ? "Can't answer this song" : "Can't answer the next song"}">🚫 blocked</span>` : ''}
          <span class="progress">${n}<small> / ${G.decades.length}</small></span></div>
        <div class="bar"><i style="width:${(100 * nCards(p)) / (N * G.decades.length)}%"></i></div>
        <div class="slots" style="--n:${G.decades.length}">${slots}</div>
        ${(p.won || []).length ? `<div class="wonrow" title="Songs ${esc(p.name)} got right">${[...p.won].sort((a, b) => a.year - b.year).map(w => chip(w)).join('')}<span class="muted small">&nbsp;${p.won.length} right</span></div>` : ''}
        <div class="board-foot"><span class="coins" title="Tokens">${coins}</span>
          ${anyPower() && !G.over ? `<button class="btn tiny ${open ? 'primary' : ''}" data-act="spend" data-p="${p.id}" ${canSpend || open ? '' : 'disabled'}>${open ? 'Close' : '🪙 Spend tokens'}</button>` : ''}</div>
        ${spendHTML(p)}
      </div>`;
    }).join('')}</section>`;
  }

  function rankSnap(sn) {
    const perf = p => p.won.filter(w => w.perfect).length;
    return [...sn.players].sort(sn.mode === 'cards'
      ? (a, b) => b.done - a.done || b.cards - a.cards || b.won.length - a.won.length
      : (a, b) => b.points - a.points || perf(b) - perf(a));
  }
  function finalRowsHTML(sn) {
    const medal = ['🥇', '🥈', '🥉'];
    const pts = sn.mode !== 'cards';
    return `<div class="finallist">${rankSnap(sn).map((p, i) => `<div class="finalrow" style="--c:${p.color}">
        <span class="place">${medal[i] || i + 1}</span>
        <span class="fname">${esc(p.name)}</span>
        ${pts
          ? `<span class="fstat"><b>${p.points}</b><small>points</small></span>
             <span class="fstat"><b>${p.won.filter(w => w.perfect).length}</b><small>perfect</small></span>
             <span class="fstat"><b>${p.won.length}</b><small>scored</small></span>`
          : `<span class="fstat"><b>${p.done}</b>/${sn.decades}<small>decades</small></span>
             <span class="fstat"><b>${p.won.length}</b><small>right</small></span>
             <span class="fstat"><b>${p.tokens}</b><small>tokens</small></span>`}
        ${p.won.length ? `<div class="wonrow">${[...p.won].sort((a, b) => a.year - b.year).map(w => chip(w, pts ? `<sup>${w.pts}</sup>` : '')).join('')}</div>` : ''}
      </div>`).join('')}</div>`;
  }
  function songListHTML(sn) {
    if (!sn.songs.length) return '';
    return `<details class="help"><summary>Songs played (${sn.songs.length})</summary>
      <ol class="songlist">${sn.songs.map(x => `<li>${chip(x)} <b>${esc(x.title)}</b> <span class="muted">${esc(x.artist)}</span>
        <span class="who-got">${x.who.length ? x.who.map(w => esc(w.name) + (w.pts ? ` +${w.pts}` : w.half ? ' ½' : '')).join(', ') : '<span class="muted">nobody</span>'}</span></li>`).join('')}</ol></details>`;
  }
  function winnerHTML() {
    const sn = snapshot();
    const w = G.over.id ? player(G.over.id) : null;
    const title = w ? `${esc(w.name)} wins!` : 'It is a tie!';
    const sub = isPoints() ? `${G.roundNo} songs played.` : G.over.ended ? `Quiz ended after ${G.roundNo} songs.` : `Every decade collected after ${G.roundNo} songs.`;
    return `<div class="overlay"><div class="modal winner wide" style="--c:${w ? w.color : 'var(--accent)'}">
      <div class="trophy">🏆</div><h2>${title}</h2>
      <p class="muted">${sub}</p>
      ${finalRowsHTML(sn)}
      ${songListHTML(sn)}
      <div class="close-row" style="justify-content:center">
        <button class="btn" data-act="undo">${G.over.ended ? 'Keep playing' : 'Undo'}</button>
        <button class="btn" data-act="rematch">Rematch</button>
        <button class="btn primary" data-act="toSetup">Back to setup ▶</button></div>
    </div></div>`;
  }

  const fmtDate = t => new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  function historyHTML() {
    const h = loadHist();
    const sel = ui.modal.id && h.find(x => x.id === ui.modal.id);
    if (sel) {
      const w = sel.players.find(p => p.name === sel.winner);
      return `<div class="overlay" data-act="closeModal"><div class="modal wide winner" data-stop style="--c:${w ? w.color : 'var(--accent)'}">
        <h2>${sel.winner ? `${esc(sel.winner)} won` : 'A tie'}</h2>
        <p class="muted">${fmtDate(sel.at)} · ${MODES[sel.mode] || ''}${sel.mode === 'cards' && sel.need > 1 ? ` (${sel.need} cards per decade)` : ''} · ${sel.rounds} songs · ${sel.players.length} players</p>
        ${finalRowsHTML(sel)}
        ${songListHTML(sel)}
        <div class="close-row"><button class="btn ghost danger" data-act="histDel" data-id="${esc(sel.id)}">Delete</button>
          <button class="btn" data-act="histBack">◀ All games</button><button class="btn primary" data-act="closeModal">Close</button></div>
      </div></div>`;
    }
    const rows = [...h].reverse().map(x => `<button class="histrow" data-act="histOpen" data-id="${esc(x.id)}">
        <span class="hdate">${fmtDate(x.at)}</span>
        <span class="hmode muted small">${MODES[x.mode] || ''}</span>
        <span class="hplayers"><b>${x.players.length} players</b> <span class="muted small">${esc(x.players.map(p => p.name).join(', '))}</span></span>
        <span class="hsongs">${x.rounds} songs</span>
        <span class="hwin">${x.winner ? '🏆 ' + esc(x.winner) : 'Tie'}</span></button>`).join('');
    return `<div class="overlay" data-act="closeModal"><div class="modal wide" data-stop>
      <h2>History</h2>
      ${rows ? `<p class="note">Finished games, newest first. Click one for the full scoreboard.</p><div class="histlist">${rows}</div>`
        : '<p class="note">Finished games show up here. A game counts as finished when someone wins or you press End quiz.</p>'}
      <div class="close-row"><button class="btn primary" data-act="closeModal">Close</button></div>
    </div></div>`;
  }

  function gameHTML() {
    const extra = `<span class="pill">Song ${G.roundNo}${isPoints() && G.pointSongs ? ' / ' + G.pointSongs : ''}</span>
      <button class="btn tiny" data-act="scores">Scores</button>
      <button class="btn tiny" data-act="undo" ${undoStack.length ? '' : 'disabled'} title="Undo (U)">↶ Undo</button>
      <button class="btn tiny ghost" data-act="toSetup">Setup</button>
      ${G.over ? '' : '<button class="btn tiny ghost danger" data-act="endQuiz">End quiz</button>'}`;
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
    deckMemo = {};
    try { renderInner(app); } finally { deckMemo = null; }
    if (isOnline() && NDOnline.isHosting()) NDOnline.sync(onlineState());
    if (window.NDChars) { NDChars.mount(); hostStrip(); }
    fitLog();
  }
  // With the characters at the bottom, the Latest list stops above them and scrolls inside instead.
  function fitLog() {
    const ol = document.querySelector('.card.log ol');
    if (!ol) return;
    const card = ol.closest('.card'); card.hidden = false;
    const bar = document.body.classList.contains('has-chbar') ? parseFloat(getComputedStyle(document.body).getPropertyValue('--chbar-h')) || 0 : 0;
    if (!bar) { ol.style.maxHeight = ''; ol.style.overflowY = ''; return; }
    const top = ol.getBoundingClientRect().top + window.scrollY;
    const room = innerHeight - bar - 28 - top, small = matchMedia('(min-width: 901px) and (max-height: 1060px)').matches;
    if (small && room < 56) { card.hidden = true; return; }   // small monitor: the boards need the space
    ol.style.maxHeight = Math.max(small ? 56 : 110, room) + 'px';
    ol.style.overflowY = 'auto';
  }
  window.addEventListener('resize', fitLog);
  let shown = '';
  function renderInner(app) {
    const scr = ui.screen === 'setup' || !G ? 'setup' : 'game';
    const html = (scr === 'setup' ? setupHTML() : gameHTML())
      + (ui.modal === 'rules' ? rulesHTML()
        : ui.modal && ui.modal.type === 'review' ? reviewHTML()
        : ui.modal && ui.modal.type === 'scores' ? scoresHTML()
        : ui.modal && ui.modal.type === 'past' ? pastHTML()
        : ui.modal && ui.modal.type === 'history' ? historyHTML() : '');
    if (scr === 'game' && shown === 'game') NDMorph.morph(app, html);   // in place: no blinking, nothing restarts
    else app.innerHTML = html;
    shown = scr;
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
      case 'editChar': editChar(+el.dataset.i); break;
      case 'rmPlayer': S.players.splice(+el.dataset.i, 1); (S.chars || []).splice(+el.dataset.i, 1); saveS(); render(); break;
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
      case 'review': ui.modal = { type: 'review', id: el.dataset.id, filter: 'unsure', q: '' }; render(); break;
      case 'revTab': ui.modal.filter = el.dataset.k; render(); break;
      case 'start':
        if (G && !G.over && G.roundNo > 0 && !confirm('Start a new game? The current game will be lost.')) return;
        startGame(false); break;
      case 'resume': ui.screen = 'game'; render(); break;
      case 'toSetup': finalizeGame(); ui.screen = 'setup'; render(); window.scrollTo(0, 0); break;
      case 'scores': ui.modal = { type: 'scores' }; render(); break;
      case 'endQuiz': endQuiz(); break;
      case 'pastView': ui.modal = { type: 'past' }; render(); break;
      case 'pastRm': {   // update the popup in place instead of redrawing the whole page
        const left = loadPast().filter(x => x.k !== el.dataset.k);
        savePast(left);
        const row = el.closest('.revrow'); if (row) row.remove();
        const n = document.getElementById('past-n'); if (n) n.textContent = left.length;
        break;
      }
      case 'pastClear': if (confirm('Clear the whole Past songs list? All those songs can come up again.')) { savePast([]); render(); } break;
      case 'resetRecords': if (confirm('Reset all-time stats for every player?')) { S.records = {}; saveS(); render(); } break;
      case 'rematch': startGame(true); break;
      case 'newSong': await newSong(); break;
      case 'skip': await skipSong(); break;
      case 'reveal': reveal(); break;
      case 'vote': castVote('host', el.dataset.k); break;
      case 'react': onlineReact('host', (S.onlineName || '').trim() || 'Host', el.dataset.e); break;
      case 'togglePlay': ui.playing ? await pausePlayback() : await resumePlayback(); break;
      case 'replay': onlinePlay(); await startPlayback(); break;
      case 'toggleQR': ui.showQR = !ui.showQR; render(); break;
      case 'award': award(pid || null, !!el.dataset.half); break;
      case 'goOnline': if (!(S.onlineName || '').trim()) { S.onlineName = (S.players[0] || '').trim(); } saveS(); await goOnline(); break;
      case 'stopOnline': if (confirm('Stop hosting? Players who joined will be disconnected.')) stopOnline(); break;
      case 'copyInvite': navigator.clipboard.writeText(NDOnline.inviteUrl(S.onlineId)).then(() => flash('Invite link copied!', 'ok')); break;
      case 'buzzWrong': buzzWrong(); break;
      case 'localBuzz': localBuzz(); break;
      case 'buzzBy': buzzBy(pid); break;
      case 'buzzCancel': buzzCancel(); break;
      case 'hostBuzz': hostBuzz(); break;
      case 'setLocal': if (S.online) { if (confirm('Switch to local play? Players who joined will be disconnected.')) stopOnline(); } break;
      case 'pt': togglePt(pid, el.dataset.k); break;
      case 'savePts': savePoints(); break;
      case 'pickDecade': await newSong(+el.dataset.d); break;
      case 'bonusOpen': if (G.round && G.round.q) { G.round.q.open = true; saveG(); render(); } break;
      case 'bonusToken': bonusToken(pid || null); break;
      case 'history': ui.modal = { type: 'history' }; render(); break;
      case 'histOpen': ui.modal = { type: 'history', id: el.dataset.id }; render(); break;
      case 'histBack': ui.modal = { type: 'history' }; render(); break;
      case 'histDel': if (confirm('Delete this game from History?')) { saveHist(loadHist().filter(x => x.id !== el.dataset.id)); ui.modal = { type: 'history' }; render(); } break;
      case 'spend': ui.spend = ui.spend && ui.spend.pid === pid ? null : { pid, step: 'menu' }; render(); break;
      case 'powStep': ui.spend = { pid, step: el.dataset.k }; render(); break;
      case 'powBack': ui.spend = { pid, step: 'menu' }; render(); break;
      case 'powBlock': powerBlock(pid, el.dataset.t); break;
      case 'powList': powerList(pid, el.dataset.src); break;
      case 'powSkip': await powerSkip(pid); break;
      case 'placeWild': placeWild(pid, +el.dataset.d); break;
      case 'undo': undo(); break;
    }
  });

  document.addEventListener('input', e => {
    const f = e.target.dataset && e.target.dataset.field;
    if (!f) return;
    const t = e.target;
    if (f === 'player') { S.players[+t.dataset.i] = t.value; saveS(); return; }
    if (f === 'onlineName') { S.onlineName = t.value; saveS(); clearTimeout(window.__on); window.__on = setTimeout(() => NDOnline.isHosting() && NDOnline.sync(onlineState()), 500); return; }
    if (f === 'volume') {
      S.volume = +t.value; applyVolume(true);
      const ic = t.previousElementSibling; if (ic) ic.textContent = S.volume ? '🔊' : '🔇';
      clearTimeout(window.__vs); window.__vs = setTimeout(saveS, 400);
      return;
    }
    if (f === 'revQ') {
      ui.modal.q = t.value; const pos = t.selectionStart; render();
      const n = $('#rev-q'); if (n) { n.focus(); n.setSelectionRange(pos, pos); }
      return;
    }
    if (f === 'customText') { S.customText = t.value; saveS(); clearTimeout(window.__ct); window.__ct = setTimeout(() => { if (document.activeElement !== t) render(); }, 400); return; }
  });
  document.addEventListener('change', e => {
    const f = e.target.dataset && e.target.dataset.field;
    if (!f || f === 'player' || f === 'revQ' || f === 'volume' || f === 'onlineName') return;
    const t = e.target;
    if (f === 'revYear') {
      const l = S.lists.find(x => x.id === ui.modal.id); const x = l && l.songs[+t.dataset.i];
      const y = parseInt(t.value, 10);
      if (x && y >= 1900 && y <= 2100) { if (!x.albumYear) x.albumYear = x.year; x.year = y; x.yearSrc = 'host'; x.checked = true; x.refined = true; rememberSong(x); }
      return;
    }
    if (f === 'listOn') { const l = S.lists.find(x => x.id === t.dataset.id); if (l) l.on = t.checked; }
    else if (f === 'genre') { S.genres = { ...(S.genres || {}), [t.dataset.id]: t.checked }; }
    else if (f === 'power') { S.powers = { ...S.powers, [t.dataset.k]: +t.value || 0 }; }
    else if (f === 'deviceId') { S.deviceId = t.value; S.deviceName = ((ui.devices || []).find(d => d.id === t.value) || {}).name || ''; }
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
      if (st === 'revealed' && isPoints() && !G.round.scored) { savePoints(); return; }
      if (G.mode === 'turns' && st !== 'playing') return;
      if (isOnline()) { const k = st === 'playing' ? 'reveal' : 'next'; if (voteOpen().includes(k)) castVote('host', k); return; }
      if (st === 'idle' || (st === 'revealed' && G.round.winner !== undefined)) newSong();
      else if (st === 'playing') reveal();
    } else if (e.key === ' ') {
      if (isOnline() && st === 'playing' && (G.mode || 'cards') === 'cards' && (!G.round.buzz || Date.now() - (G.round.buzz.at || 0) < 2000)) { e.preventDefault(); hostBuzz(); return; }
      if (!isOnline() && !isPoints() && st === 'playing') { e.preventDefault(); if (!e.repeat) localBuzz(); return; }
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
    finalizeGame();   // closed on the final scoreboard: put that game in History
    applyVolume(false);
    if (S.online) goOnline();
    render();
    try {
      if (await SpotifyApi.handleRedirect()) { S.source = 'spotify'; saveS(); flash('Spotify connected!', 'ok'); ui.screen = 'setup'; }
    } catch (e) { flash(e.message, 'bad'); }
    if (SpotifyApi.isConnected()) await spRefresh(); else render();
    checkAllYears();
  })();
})();
