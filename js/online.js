// Online play: the host and the players meet in a temporary Supabase Realtime channel.
// Nothing is stored: the room exists only while people are connected to it.
// Each player's browser plays the song itself, so nobody hears a delayed Discord stream.
window.NDOnline = (() => {
  'use strict';
  const CFG = window.ND_CONFIG || {};
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clean = s => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 24);
  const rid = () => Math.random().toString(36).slice(2, 7) + Math.random().toString(36).slice(2, 7);
  const joinId = () => { const m = location.hash.match(/join=([a-z0-9]+)/i); return m ? m[1] : null; };
  const inviteUrl = id => location.origin + location.pathname + '#join=' + id;
  const decadeOf = y => Math.floor(y / 10) * 10;
  const dVar = y => `var(--d${Math.min(2020, Math.max(1950, decadeOf(y)))})`;
  const dLabel = d => (d >= 2000 ? d + 's' : String(d).slice(2) + 's');
  const roomName = id => 'quiz-' + id;
  const configured = () => !!(CFG.supabaseUrl && CFG.supabaseKey);

  // Reactions: the emoji bar and the emojis that float up the screen (host and players use the same ones).
  const REACTS = ['😍', '🔥', '😂', '😱', '👏', '🥲', '💃', '🤯'];
  const tally = t => Object.entries(t || {}).sort((a, b) => b[1] - a[1]).map(([e, n]) => `<span class="rt">${e}${n > 1 ? `<small>${n}</small>` : ''}</span>`).join('');
  // Always drawn the same size (greyed out between songs), with a line kept free for the tallies.
  function reactBarHTML(label, attr, sum, off) {
    const rows = sum ? [
      sum.song && Object.keys(sum.song).length ? `<span class="rt-l">Song</span>${tally(sum.song)}` : '',
      ...(sum.guesses || []).map(x => `<span class="rt-l" style="color:${x.color}">${esc(x.name)}</span>${tally(x.t)}`),
    ].filter(Boolean) : [];
    return `<div class="react-bar${off ? ' off' : ''}"><span class="muted small">${off ? 'Reactions open when the song plays' : `React to ${esc(label)}`}</span>
      <div class="react-btns">${REACTS.map(e => `<button class="react-btn" ${attr} data-e="${e}" aria-label="React with ${e}" ${off ? 'disabled' : ''}>${e}</button>`).join('')}</div>
      <div class="react-tally">${rows.join('<span class="rt-sep"></span>')}</div></div>`;
  }
    // One short line: the countdown (when one runs) and who voted, so no big empty box sits under the buttons.
  const voteLineHTML = (go, hint) => `<div class="vote-line"><div class="vote-who${go ? ' go' : ''}">${go ? go + (hint ? `<span class="vote-sep"> · </span>${hint}` : '') : hint || '&nbsp;'}</div></div>`;
  let floats = 0;
  function floatReact(e, from, to) {
    if (!REACTS.includes(e) || floats > 24) return;
    floats++;
    const d = document.createElement('div');
    d.className = 'react-float';
    d.style.left = (6 + Math.random() * 82) + '%';
    d.innerHTML = `<span class="re">${e}</span><small>${esc(from)}${to ? ' → ' + esc(to) : ''}</small>`;
    document.body.appendChild(d);
    setTimeout(() => { d.remove(); floats--; }, 2700);
  }
  const VOTE_LABEL = { reveal: 'Reveal', skip: '⏭ Skip', next: 'Next song ▶' };
  const VOTE_GO = { reveal: 'Revealing', skip: 'Skipping', next: 'Next song' };

  // The Supabase library is only loaded when someone hosts or joins.
  let sbPromise = null;
  function sb() {
    if (!configured()) return Promise.reject(new Error('Online play is not set up (js/config.js).'));
    sbPromise = sbPromise || new Promise((resolve, reject) => {
      const done = () => (window.supabase && window.supabase.createClient
        ? resolve(window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }))
        : reject(new Error('Could not load the online library.')));
      if (window.supabase) return done();
      const s = document.createElement('script');
      s.src = 'js/vendor/supabase/supabase.js';
      s.onload = done;
      s.onerror = () => { sbPromise = null; reject(new Error('Could not load the online library. Check your connection.')); };
      document.head.appendChild(s);
    });
    return sbPromise;
  }

  // ---------------- host ----------------
  // Host → players: broadcast event "h" ({ t, ..., to? }). Players → host: event "g" ({ t, from }).
  // Who is in the room comes from presence (key "host" or the player's id).
  let ch = null, h = null, lastSync = '', lastState = null, hosting = false, syncTimer = null;
  let roster = new Map();   // player id -> { gid, name, base }

  async function host(id, handlers) {
    h = handlers;
    await stop();
    const client = await sb();
    return new Promise((resolve, reject) => {
      const c = ch = client.channel(roomName(id), { config: { broadcast: { self: false }, presence: { key: 'host' } } });
      let settled = false;
      c.on('presence', { event: 'sync' }, () => { if (c === ch) rebuild(); });
      c.on('presence', { event: 'join' }, ({ key }) => {
        if (c !== ch || key === 'host') return;
        setTimeout(() => { if (c !== ch) return; rebuild(); if (lastState) post({ t: 'state', s: lastState }, key); h.onHello && h.onHello(key); }, 300);
      });
      c.on('broadcast', { event: 'p' }, ({ payload }) => { if (c === ch && payload && window.NDChars) NDChars.pointer(payload.n, +payload.x, +payload.y); });
      c.on('broadcast', { event: 'g' }, ({ payload }) => {
        if (c !== ch || !payload || typeof payload !== 'object') return;
        if (payload.t === 'hi') { rebuild(); if (lastState) post({ t: 'state', s: lastState }, payload.from); return; }
        const p = roster.get(payload.from);
        if (p) h.onMessage(p, payload);
      });
      c.subscribe(async status => {
        if (c !== ch) return;
        if (status === 'SUBSCRIBED') {
          hosting = true;
          await c.track({ role: 'host', name: h.hostName() });
          if (!settled) { settled = true; resolve(id); }
          h.onGuests();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          hosting = false;
          if (!settled) { settled = true; reject(new Error('Could not reach the online server (' + status + ')')); }
          else h.onGuests();   // Supabase keeps retrying by itself
        } else if (status === 'CLOSED') hosting = false;
      });
    });
  }
  function rebuild() {
    if (!ch) return;
    const st = ch.presenceState();
    const next = new Map();
    const taken = new Set([String(h.hostName()).toLowerCase()]);
    for (const [key, metas] of Object.entries(st)) {
      const m = metas[metas.length - 1] || {};
      if (key === 'host' || m.role !== 'guest') continue;
      const base = clean(m.name) || 'Player';
      const prev = roster.get(key);
      let n = prev && prev.base === base && !taken.has(prev.name.toLowerCase()) ? prev.name : base, i = 2;
      while (taken.has(n.toLowerCase())) n = `${base} ${i++}`;
      taken.add(n.toLowerCase());
      next.set(key, { gid: key, name: n, base });
    }
    const changed = JSON.stringify([...next.values()]) !== JSON.stringify([...roster.values()]);
    roster = next;
    if (changed) h.onGuests();
  }
  const guests = () => [...roster.values()].map(({ gid, name }) => ({ gid, name }));
  function post(msg, toGid) {
    if (!ch || !hosting) return;
    ch.send({ type: 'broadcast', event: 'h', payload: toGid ? { ...msg, to: toGid } : msg }).catch(() => {});
  }
  const send = (msg, toGid) => post(msg, toGid);
  // Called after every redraw on the host: only real changes go out, a few at most per second.
  function sync(state) {
    lastState = state;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      const j = JSON.stringify(lastState);
      if (j === lastSync) return;
      lastSync = j;
      post({ t: 'state', s: lastState });
    }, 80);
  }
  async function stop() {
    clearTimeout(syncTimer);
    const c = ch; ch = null; hosting = false; roster = new Map(); lastSync = '';
    if (c) { try { (await sb()).removeChannel(c); } catch { /* ignore */ } }
  }
  const isHosting = () => hosting;

  // ---------------- guest ----------------
  const g = { status: 'name', name: localStorage.getItem('nd_guest_name') || '', s: null, buzzSent: 0, playing: false, needTap: false, timer: null, hostHere: undefined };
  // One id per tab, kept across reloads, so a reload puts you back in as the same player.
  const gid = sessionStorage.getItem('nd_guest_id') || (() => { const x = rid(); sessionStorage.setItem('nd_guest_id', x); return x; })();
  let gch = null, audio = null;

  function startGuest() {
    audio = $('#audio');
    audio.volume = (+(localStorage.getItem('nd_guest_vol') || 70)) / 100;
    audio.addEventListener('playing', () => { g.playing = true; g.needTap = false; renderGuest(); });
    audio.addEventListener('pause', () => { if (audio.ended && Clips.active()) return; g.playing = false; renderGuest(); });   // not between two clips
    audio.addEventListener('ended', () => { if (Clips.active()) return; g.playing = false; renderGuest(); });
    document.addEventListener('click', onGuestClick);
    document.addEventListener('keydown', e => {
      if (e.key !== ' ' || (e.target.closest && e.target.closest('input, textarea, select, button'))) return;
      e.preventDefault(); buzz();
    });
    document.addEventListener('input', e => {
      if (e.target.dataset.field === 'gvol') { audio.volume = (+e.target.value) / 100; localStorage.setItem('nd_guest_vol', e.target.value); }
    });
    if (window.NDChars) NDChars.onChange(sendLook);
    if (g.name) connect(); else renderGuest();
  }

  async function connect() {
    clearTimeout(g.timer);
    g.status = g.s ? 'reconnecting' : 'connecting'; renderGuest();
    let client;
    try { client = await sb(); } catch (e) { return lost(e.message); }
    await leave(client);
    const c = gch = client.channel(roomName(joinId()), { config: { broadcast: { self: false }, presence: { key: gid } } });
    c.on('broadcast', { event: 'p' }, ({ payload }) => { if (c === gch && payload && window.NDChars) NDChars.pointer(payload.n, +payload.x, +payload.y); });
    c.on('broadcast', { event: 'h' }, ({ payload }) => { if (c === gch && payload && (!payload.to || payload.to === gid)) onHostMsg(payload); });
    c.on('presence', { event: 'sync' }, () => {
      if (c !== gch) return;
      const here = !!c.presenceState().host;
      if (here !== g.hostHere) { g.hostHere = here; renderGuest(); }
    });
    c.subscribe(async status => {
      if (c !== gch) return;
      if (status === 'SUBSCRIBED') {
        await c.track({ role: 'guest', name: g.name });
        g.status = 'in'; renderGuest();
        c.send({ type: 'broadcast', event: 'g', payload: { from: gid, t: 'hi' } }).catch(() => {});
        sendLook();
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') lost('Connection problem. Trying again…');
    });
  }
  async function leave(client) {
    const c = gch; gch = null;
    if (c) { try { (client || await sb()).removeChannel(c); } catch { /* ignore */ } }
  }
  function lost(msg) {
    g.status = 'lost'; g.err = msg; renderGuest();
    clearTimeout(g.timer); g.timer = setTimeout(connect, 3000);
  }
  // Your character's look and mood go to the host, who passes them on to everyone in the state.
  let lookTimer = null;
  function sendLook() { clearTimeout(lookTimer); lookTimer = setTimeout(() => { const m = window.NDChars && NDChars.mine(); if (m) toHost({ t: 'ch', cfg: m.cfg, mood: m.mood }); }, 250); }
  // Characters in the strip: everyone in the lobby or the game, keyed by name. Yours follows your own pointer.
  function guestStrip() {
    if (!window.NDChars) return;
    const s = g.s;
    const ch = (s && s.chars) || {};
    const taken = {};
    for (const [n, x] of Object.entries(ch)) if (n !== myName() && x && x.cfg && x.cfg.color) taken[x.cfg.color] = n;
    NDChars.setTaken(taken);
    if (g.status !== 'in' || !s || s.phase !== 'game') return NDChars.setStrip([]);   // the strip only shows once the game is on
    NDChars.setStrip(s.players.map(p => ({ key: p.name, name: p.name, color: p.color, cfg: (ch[p.name] || {}).cfg, mood: (ch[p.name] || {}).mood, you: p.name === myName() })));
  }
  const toHostItem = () => toHost({ t: 'item' });
  const toHost = payload => { if (gch && g.status === 'in') gch.send({ type: 'broadcast', event: 'g', payload: { ...payload, from: gid } }).catch(() => {}); };

  let curRound = -1;
  function onHostMsg(m) {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'state') {
      const prev = g.s; g.s = m.s;
      if (g.s.buzz && !(prev && prev.buzz)) { g.buzzSeen = Date.now(); setTimeout(renderGuest, 2100); }
      if (!prev || prev.roundNo !== g.s.roundNo || (prev.buzz && !g.s.buzz)) g.buzzSent = 0;
      if (g.s.phase !== 'game' || g.s.status === 'idle' || g.s.status === 'loading') { if (!audio.paused) audio.pause(); }
      renderGuest();
    } else if (m.t === 'play') {
      if (m.n < curRound) return;   // an older song arriving late: ignore it
      curRound = m.n;
      // The clips go round until the host moves on. Someone rejoining mid-song jumps to where the others are.
      Clips.start([m.url, m.alt], +m.i || 0, +m.pos || 0).catch(err => { if (err && err.name === 'NotAllowedError') { g.needTap = true; renderGuest(); } });
    } else if (m.t === 'alt') { if (m.n === curRound) Clips.add(m.url); }   // a second clip of the same song
    else if (m.t === 'pause') audio.pause();
    else if (m.t === 'resume') { if (audio.src && m.n === curRound) audio.play().catch(() => { g.needTap = true; renderGuest(); }); }
    else if (m.t === 'stop') { audio.pause(); Clips.clear(); audio.removeAttribute('src'); }
    else if (m.t === 'react') { if (!(window.NDChars && NDChars.play(m.from, 'emoji', m.e))) floatReact(m.e, m.from, m.at); }
    else if (m.t === 'fx' && window.NDChars) NDChars.play(m.who, m.k, m.a, m.w);
  }

  function canBuzz() {
    const s = g.s;
    return s && s.phase === 'game' && s.mode === 'cards' && s.status === 'playing' && !s.buzz && s.players.some(p => p.name === myName()) && !g.buzzSent && !(s.locked || []).includes(myName()) && !(s.blocked || []).includes(myName());
  }
  // Pressing BUZZ just after someone else (within 2 seconds) still counts: your character looks disappointed.
  const lateOk = () => { const s = g.s; return !!(s && s.buzz && s.buzz.name !== myName() && !g.buzzSent && Date.now() - (g.buzzSeen || 0) < 2000 && s.players.some(p => p.name === myName())); };
  const myName = () => (g.s && g.s.you && g.s.you[gid]) || g.name;
  function buzz() {
    if (!gch || g.status !== 'in') return;
    if (!canBuzz()) { if (lateOk()) { g.buzzSent = Date.now(); toHost({ t: 'buzz', n: g.s.roundNo }); renderGuest(); } return; }
    g.buzzSent = Date.now();
    toHost({ t: 'buzz', n: g.s.roundNo });
    audio.pause();
    renderGuest();
  }

  function onGuestClick(e) {
    const el = e.target.closest('[data-g]');
    if (!el) return;
    e.preventDefault();
    const a = el.dataset.g;
    if (a === 'join') {
      const n = clean($('#g-name').value);
      if (!n) { $('#g-name').focus(); return; }
      g.name = n; localStorage.setItem('nd_guest_name', n);
      audio.play().catch(() => {});   // counts as the click that lets this page play sound later
      connect();
    } else if (a === 'rename') { g.status = 'name'; clearTimeout(g.timer); leave(); renderGuest(); }
    else if (a === 'buzz') buzz();
    else if (a === 'spend') { g.spend = g.spend ? null : 'menu'; renderGuest(); }
    else if (a === 'pwStep') { g.spend = el.dataset.k; renderGuest(); }
    else if (a === 'pw') {   // ask the host to use a power-up; the host checks it and the log shows it
      const s = g.s;
      if (!s || !s.powers) return;
      toHost({ t: 'power', k: el.dataset.k, arg: el.dataset.v, n: s.roundNo });
      g.spend = null; renderGuest();
    }
    else if (a === 'vote') {   // Reveal / Skip / Next song: tap again to take the vote back
      const s = g.s, k = el.dataset.k, v = s && s.votes;
      if (!v || !v.open.includes(k)) return;
      const on = !(v.by[k] || []).includes(gid);
      toHost({ t: 'vote', k, n: s.roundNo, on });
      for (const o of v.open) v.by[o] = (v.by[o] || []).filter(x => x !== gid);   // show it now; the host confirms
      if (on) v.by[k].push(gid);
      renderGuest();
    }
    else if (a === 'react') {
      const now = Date.now();
      if (now - (g.reactAt || 0) < 350) return;
      g.reactAt = now;
      toHost({ t: 'react', e: el.dataset.e });
    }
    else if (a === 'tap') { audio.play().catch(() => {}); }
    else if (a === 'theme') {
      const light = document.documentElement.dataset.theme !== 'light';
      if (light) document.documentElement.dataset.theme = 'light'; else delete document.documentElement.dataset.theme;
      localStorage.setItem('nd_theme', light ? 'light' : 'dark');
    }
  }

  function renderGuest() {
    const app = $('#app');
    const focused = document.activeElement && document.activeElement.id === 'g-name';
    const top = `<header class="topbar"><div class="topbar-inner">
      <span class="brand"><img class="brand-icon" src="icon.svg" alt="" width="30" height="30"><span>Needle Drop</span><span class="brand-sub">online</span></span>
      <span class="spacer"></span>${g.status !== 'name' ? `<span class="pill">${esc(myName())}</span><button class="btn tiny ghost" data-g="rename">Change name</button>` : ''}
      <button class="icon-btn" data-g="theme" title="Light / dark" aria-label="Light / dark">◐</button></div></header>`;
    if (g.status === 'name') {
      app.innerHTML = `${top}<main class="main"><section class="card join-card">
        <h1>Join the quiz</h1>
        <p class="muted">The music plays right here in your browser. Keep this tab open and the sound on.</p>
        <label class="field"><span>Your name</span><input id="g-name" value="${esc(g.name)}" maxlength="24" autocomplete="off" placeholder="Name"></label>
        <button class="btn primary big" data-g="join">Join ▶</button></section></main>`;
      const i = $('#g-name'); i.focus(); i.onkeydown = e => { if (e.key === 'Enter') $('[data-g="join"]').click(); };
      if (window.NDChars) NDChars.setStrip([]);   // changing your name takes you out of the room for a moment
      return;
    }
    const s = g.s;
    let body;
    if (g.status === 'in' && g.hostHere === false && !(s && s.over)) {
      body = `<section class="card join-card"><h1>Hi ${esc(g.name)}!</h1><div class="stage-status">The host isn't online right now. You'll join as soon as they are.</div></section>`;
    } else if (g.status !== 'in' || !s) {
      body = `<section class="card join-card"><div class="stage-status">${esc(g.status === 'lost' ? g.err : 'Connecting to the host…')}</div></section>`;
    } else if (s.phase !== 'game') {
      body = `<section class="card join-card">
        <h1>You're in!</h1>
        <p class="muted">Waiting for ${esc(s.host || 'the host')} to start the game.</p>
        <h3>Players</h3><ul class="glist">${(s.lobby || []).map(n => `<li>${esc(n)}</li>`).join('')}</ul></section>
        ${window.NDChars ? '<section class="card chcard"><h2>Your character</h2><div id="chbuild"></div></section>' : ''}`;
    } else body = guestGameHTML(s);
    window.NDMorph.morph(app, `${top}<main class="main">${body}</main>${s && s.over && g.status === 'in' && s.phase === 'game' ? guestOverHTML(s) : ''}`);   // in place: no blinking
    if (focused) { const i = $('#g-name'); if (i) i.focus(); }
    if (window.NDChars) { NDChars.mount(); guestStrip(); }
  }

  function guestGameHTML(s) {
    const pts = s.mode !== 'cards';
    const st = s.status;
    const rev = st === 'revealed' && s.song;
    const card = rev
      ? `<div class="songcard front" style="--c:${dVar(s.song.year)}">${s.song.art ? `<img class="art" src="${esc(s.song.art)}" alt="">` : ''}
          <div class="year">${s.song.year}${s.song.unsure ? '<sup class="ystar" title="Year not confirmed by MusicBrainz, so it may be off">*</sup>' : ''}</div><div class="title">${esc(s.song.title)}</div><div class="artist">${esc(s.song.artist)}</div>${s.song.from ? `<div class="fromnote">${esc(s.song.from)}</div>` : ''}
          <span class="dbadge">${dLabel(decadeOf(s.song.year))}</span>${s.song.unsure ? '<div class="yearnote">* Year not confirmed by MusicBrainz</div>' : ''}</div>`
      : `<div class="songcard back"><div class="q ${st === 'playing' ? '' : 'dim'}">?</div>
          <div class="cap">${st === 'loading' ? 'Shuffling…' : st === 'playing' ? 'Mystery track #' + s.roundNo : 'Ready'}</div>
          ${st === 'playing' && s.pick ? `<span class="dbadge" style="--c:var(--d${s.pick.d})">${dLabel(s.pick.d)}</span><div class="cap" style="margin-top:4px">Picked by ${esc(s.pick.by)}</div>` : ''}</div>`;
    const deck = `<div class="deck"><div class="turntable ${g.playing ? 'spin' : ''}"><div class="vinyl"><div class="vinyl-label" style="--c:${rev ? dVar(s.song.year) : 'var(--accent)'}"></div></div></div>${card}</div>`;
    let status = '';
    if (st === 'idle') status = s.turn ? `${esc(s.turn)} is picking a decade…` : s.votes ? 'Ready? Vote to start the song.' : `Waiting for ${esc(s.host)} to play the next song…`;
    else if (st === 'loading') status = 'Finding a song…';
    else if (st === 'playing') status = pts ? 'Write down the artist, the title and the year!' : g.playing ? 'Know it? Press Space or tap BUZZ!' : 'Paused';
    else if (rev) status = s.skipped ? 'Skipped: nobody gets this one.' : s.buzz ? '' : 'The host is checking who got it…';
    const buzzBanner = s.buzz ? `<div class="buzzbanner" style="--c:${s.buzz.color}">🔔 <b>${esc(s.buzz.name)}</b> buzzed first!${s.buzz.name === myName() ? ' Say the answer!' : ''}</div>` : '';
    const locked = (s.locked || []).includes(myName()) && st === 'playing' && !s.buzz;
    const blocked = (s.blocked || []).includes(myName()) && st === 'playing' && !s.buzz;
    // The BUZZ button stays in place all game (greyed out between songs), so nothing jumps.
    const waitWhy = !s.players.some(p => p.name === myName()) ? "you're watching: not a player in this game" : st === 'playing' ? (s.buzz ? 'someone is answering' : 'or press Space') : st === 'revealed' ? 'wait for the next song' : 'wait for the song';
    const buzzBtn = !pts
      ? `<button class="buzz" data-g="buzz" ${canBuzz() || lateOk() ? '' : 'disabled'}>${g.buzzSent && !s.buzz && st === 'playing' ? 'Sent…' : blocked ? 'Blocked' : locked ? 'Locked out' : 'BUZZ'}<small>${blocked ? "someone spent tokens: you can't answer this one" : locked ? 'wrong answer this round' : waitWhy}</small></button>` : '';
    const me = s.players.find(p => p.name === myName());
    const pw = s.powers;
    const fskip = pw && pw.costs.skip && st === 'playing' && s.buzz && s.buzz.name === myName() && me && me.tokens >= pw.costs.skip
      ? `<button class="btn" data-g="pw" data-k="skip" title="Nobody gets this song">⏭ Force skip (${pw.costs.skip} tokens)</button>` : '';
    const vol = `<label class="vol" title="Volume"><span aria-hidden="true">🔊</span><input type="range" min="0" max="100" step="5" value="${Math.round(audio.volume * 100)}" data-field="gvol" aria-label="Volume"></label>`;
    const tap = g.needTap ? '<button class="btn primary" data-g="tap">▶ Tap to hear the song</button>' : '';
    const v = s.votes;
    const voteBtns = v ? v.open.map(k => {
      const mine = (v.by[k] || []).includes(gid);
      const label = k === 'next' && st === 'idle' && !s.roundNo ? '▶ Start' : VOTE_LABEL[k];
      return `<button class="btn ${k === 'skip' ? 'ghost' : 'primary'} vote" data-g="vote" data-k="${k}" aria-pressed="${mine}" title="${mine ? 'Tap again to take your vote back' : k === 'skip' ? 'With a majority the song skips 10 seconds after it has played 20 seconds. If everyone votes, it skips right away' : 'A majority goes after 5 seconds (15 while someone answers)'}"><span class="vchk" aria-hidden="true">✓</span>${label} <span class="vcount">${(v.by[k] || []).length}/${v.need}</span></button>`;
    }).join('') : '';
    const voteWho = v ? v.open.filter(k => (v.names[k] || []).length).map(k => `${VOTE_LABEL[k].replace(/[▶⏭ ]+/g, ' ').trim()}: ${v.names[k].map(esc).join(', ')}`) : [];
    const voteNote = voteLineHTML(v && v.go ? `⏳ ${VOTE_GO[v.go.k]} in ${v.go.left} s${s.buzz ? ` · ${esc(s.buzz.name)} is answering` : ' · untick to wait'}` : '',
      v ? `🗳 ${voteWho.length ? voteWho.join(' · ') : `${v.need} of ${v.all} votes start a countdown`}` : '');
    const react = s.react ? reactBarHTML(s.react.to ? `${s.react.to}'s guess` : 'the song', 'data-g="react"', s.react.sum) : reactBarHTML('the song', 'data-g="react"', null, true);
    const rows = [...s.players].sort((a, b) => b.score - a.score).map(p => `<div class="board" style="--c:${p.color}">
        <div class="board-head"><span class="pname">${esc(p.name)}</span>${p.name === s.turn ? '<span class="pill turn">picks next</span>' : ''}
          <span class="progress">${p.score}<small> ${pts ? 'pts' : `/ ${p.of}`}</small></span></div>
        ${!pts ? `<p class="muted small${p.tokens < 0 ? ' neg' : ''}" style="margin:2px 0 0">${p.tokens} tokens${p.cards ? ` · ${p.cards}` : ''}</p>` : ''}
        ${p.years.length ? `<div class="wonrow">${p.years.map(y => `<span class="ychip" style="--d:${dVar(y)}">${y}</span>`).join('')}</div>` : ''}</div>`).join('');
    return `<div class="game-grid">
      <section class="stage card">${deck}
        <div class="stage-line">${buzzBanner || `<span>${status}</span>`}</div>
        ${buzzBtn}
        <div class="controls votes">${voteBtns}</div>
        ${voteNote}
        <div class="controls">${tap}${fskip}${vol}</div>
        ${s.log && s.log.length ? `<ol class="glog">${s.log.map(l => `<li>${esc(l)}</li>`).join('')}</ol>` : ''}
        ${(s.notes || []).map(t => `<div class="queue-note">${esc(t)}</div>`).join('')}
        ${s.bonus ? `<div class="bonus"><h3>Bonus question</h3><p class="bq">${esc(s.bonus.q)}</p>${s.bonus.a ? `<p class="ba">${esc(s.bonus.a)}</p>` : ''}</div>` : ''}
        ${react}
      </section>
      <div>${spendPanel(s, me)}<section class="boards${s.players.length > 2 ? ' some' : ''}">${rows}</section>
        <p class="muted small" style="margin-top:8px">${esc(s.modeLabel)} · Song ${s.roundNo}${s.total ? ' / ' + s.total : ''} · host: ${esc(s.host)}</p></div></div>`;
  }
  // The player's own "Spend tokens" panel. The host checks every request again before using it.
  function spendPanel(s, me) {
    const pw = s.powers;
    if (!pw || !me || s.mode !== 'cards') return '';
    const c = pw.costs;
    const all = [
      { k: 'request', icon: '♪', name: 'Choose the next decade' }, { k: 'block', icon: '🚫', name: 'Block a player' },
      { k: 'list', icon: '🎚', name: 'Pick the playlist' }, { k: 'unlock', icon: '★', name: pw.need > 1 ? 'Buy a decade card' : 'Unlock a decade' },
    ].filter(x => c[x.k]);
    if (!all.length && !c.skip) return '';
    const open = g.spend;
    const todo = pw.decades.filter(d => !me.done.includes(d));
    let body = '';
    if (open === 'request' || open === 'unlock') {
      body = `<p>${open === 'request' ? `The next ${pw.reqSongs === 1 ? 'song comes' : pw.reqSongs + ' songs come'} from:` : 'Fill which decade?'}</p>${todo.map(d => `<button class="btn tiny" data-g="pw" data-k="${open}" data-v="${d}">${dLabel(d)}</button>`).join('')}`;
    } else if (open === 'block') {
      body = `<p>Who can't answer the next song?</p>${s.players.filter(p => p.name !== me.name).map(p => `<button class="btn tiny pbtn" style="--c:${p.color}" data-g="pw" data-k="block" data-v="${esc(p.name)}" ${(pw.blocksNext || []).includes(p.name) ? 'disabled' : ''}>${esc(p.name)}</button>`).join('')}`;
    } else if (open === 'list') {
      body = `<p>Which list should the next song come from?</p>${pw.lists.map(l => `<button class="btn tiny" data-g="pw" data-k="list" data-v="${esc(l.src)}" ${l.left ? '' : 'disabled'}>${esc(l.name)} <span class="muted small">${l.left}</span></button>`).join('')}`;
    } else if (open) {
      body = all.map(x => {
        const why = me.tokens < c[x.k] ? `needs ${c[x.k]} tokens`
          : (x.k === 'request' || x.k === 'unlock') && !todo.length ? 'all decades done'
          : x.k === 'list' && (pw.listBusy || pw.lists.filter(l => l.left).length < 2) ? (pw.listBusy ? 'a playlist is already picked' : 'needs 2 or more ticked lists') : '';
        return `<button class="btn tiny pw" data-g="pwStep" data-k="${x.k}" ${why ? `disabled title="${esc(why)}"` : ''}>${x.icon} ${esc(x.name)} <span class="cost">${c[x.k]}</span></button>`;
      }).join('') + (c.skip ? `<p class="muted small">⏭ Force skip (${c.skip}): buzz first, then skip the song so nobody gets it.</p>` : '');
    }
    return `<section class="card spend-card"><div class="row"><b>🪙 ${me.tokens} token${me.tokens === 1 ? '' : 's'}</b><span class="spacer"></span>
      ${all.length ? `<button class="btn tiny ${open ? 'primary' : ''}" data-g="spend">${open ? 'Close' : 'Spend tokens'}</button>` : ''}</div>
      ${open ? `<div class="powers">${body}${open !== 'menu' ? '<button class="btn tiny ghost" data-g="pwStep" data-k="menu">← Back</button>' : ''}</div>` : ''}</section>`;
  }
  function guestOverHTML(s) {
    const o = s.over;
    const medal = ['🥇', '🥈', '🥉'];
    return `<div class="overlay"><div class="modal winner wide" style="--c:${o.color || 'var(--accent)'}">
      <div class="trophy">🏆</div><h2>${o.winner ? esc(o.winner) + ' wins!' : 'It is a tie!'}</h2>
      <div class="finallist">${o.rows.map((p, i) => `<div class="finalrow" style="--c:${p.color}"><span class="place">${medal[i] || i + 1}</span><span class="fname">${esc(p.name)}</span><span class="fstat"><b>${p.score}</b><small>${esc(p.unit)}</small></span></div>`).join('')}</div>
      <p class="muted small">Waiting for the host…</p></div></div>`;
  }

  // Your pointer, so the others see where your character looks (NDChars decides how often).
  function sendPointer(x, y) {
    const c = hosting ? ch : g.status === 'in' ? gch : null;
    if (!c) return;
    c.send({ type: 'broadcast', event: 'p', payload: { n: hosting ? h.hostName() : myName(), x, y } }).catch(() => {});
  }
  if (window.NDChars) NDChars.onPointer(sendPointer);
  if (window.NDChars) NDChars.onItem(() => { if (!hosting && joinId()) toHostItem(); });

  return { host, stop, send, sync, guests, isHosting, configured, inviteUrl, rid, joinId, isGuest: () => !!joinId(), startGuest, reactBarHTML, floatReact, voteLineHTML };
})();
