// Online play: the host's page talks directly to each player's browser (WebRTC via PeerJS).
// PeerJS's free public broker (0.peerjs.com) is only used to introduce the browsers to each other.
// Each player's browser plays the song itself, so nobody hears a delayed Discord stream.
window.NDOnline = (() => {
  'use strict';
  const PREFIX = 'needledrop-';
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clean = s => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 24);
  const rid = () => Math.random().toString(36).slice(2, 7) + Math.random().toString(36).slice(2, 7);
  const joinId = () => { const m = location.hash.match(/join=([a-z0-9]+)/i); return m ? m[1] : null; };
  const inviteUrl = id => location.origin + location.pathname + '#join=' + id;
  const decadeOf = y => Math.floor(y / 10) * 10;
  const dVar = y => `var(--d${Math.min(2020, Math.max(1950, decadeOf(y)))})`;
  const dLabel = d => (d >= 2000 ? d + 's' : String(d).slice(2) + 's');

  // ---------------- host ----------------
  let peer = null, h = null, lastSync = '', lastState = null, retries = 0;
  const conns = new Map();   // peerId -> { conn, name, gid }

  function host(id, handlers) {
    h = handlers;
    stop();
    return new Promise((resolve, reject) => {
      peer = new window.Peer(PREFIX + id, { debug: 0 });
      peer.on('open', () => { retries = 0; resolve(id); });
      peer.on('error', e => {
        // After a reload the broker may still hold our old id for a few seconds: try again.
        if (e.type === 'unavailable-id' && retries < 6) { retries++; stop(); setTimeout(() => host(id, handlers).then(resolve, reject), 2500); return; }
        if (e.type === 'peer-unavailable' || e.type === 'network' || e.type === 'disconnected') return;
        reject(e); h.onError && h.onError(e);
      });
      peer.on('disconnected', () => { try { peer && !peer.destroyed && peer.reconnect(); } catch { /* ignore */ } });
      peer.on('connection', conn => {
        conn.on('data', msg => {
          if (!msg || typeof msg !== 'object') return;
          if (msg.t === 'hello') {
            const gid = String(msg.gid || conn.peer).slice(0, 20);
            for (const [k, c] of conns) if (c.gid === gid && k !== conn.peer) { try { c.conn.close(); } catch { /* ignore */ } conns.delete(k); }
            conns.set(conn.peer, { conn, name: uniqueName(clean(msg.name) || 'Player', conn.peer), gid });
            h.onGuests();
            if (lastState) conn.send({ t: 'state', s: lastState });
            h.onHello && h.onHello(gid);
          } else if (conns.has(conn.peer)) h.onMessage(conns.get(conn.peer), msg);
        });
        const gone = () => { if (conns.delete(conn.peer)) h.onGuests(); };
        conn.on('close', gone);
        conn.on('error', gone);
      });
    });
  }
  function uniqueName(name, self) {
    const taken = new Set([...(h.hostName ? [h.hostName()] : []), ...[...conns].filter(([k]) => k !== self).map(([, c]) => c.name)].map(n => n.toLowerCase()));
    let n = name, i = 2;
    while (taken.has(n.toLowerCase())) n = `${name} ${i++}`;
    return n;
  }
  const guests = () => [...conns.values()].map(c => ({ name: c.name, gid: c.gid }));
  function send(msg, toGid) {
    for (const c of conns.values()) if (!toGid || c.gid === toGid) { try { c.conn.open && c.conn.send(msg); } catch { /* ignore */ } }
  }
  function sync(state) {
    const j = JSON.stringify(state);
    if (j === lastSync) return;
    lastSync = j; lastState = state;
    send({ t: 'state', s: state });
  }
  function stop() {
    for (const c of conns.values()) { try { c.conn.close(); } catch { /* ignore */ } }
    conns.clear();
    if (peer) { try { peer.destroy(); } catch { /* ignore */ } }
    peer = null; lastSync = '';
  }
  const isHosting = () => !!(peer && !peer.destroyed && peer.open);

  // ---------------- guest ----------------
  const g = { status: 'name', name: localStorage.getItem('nd_guest_name') || '', s: null, buzzSent: 0, playing: false, needTap: false, conn: null, timer: null };
  const gid = localStorage.getItem('nd_guest_id') || (() => { const x = rid(); localStorage.setItem('nd_guest_id', x); return x; })();
  let gpeer = null, audio = null;

  function startGuest() {
    audio = $('#audio');
    audio.volume = (+(localStorage.getItem('nd_guest_vol') || 70)) / 100;
    audio.addEventListener('playing', () => { g.playing = true; g.needTap = false; renderGuest(); });
    audio.addEventListener('pause', () => { g.playing = false; renderGuest(); });
    audio.addEventListener('ended', () => { g.playing = false; renderGuest(); });
    document.addEventListener('click', onGuestClick);
    document.addEventListener('keydown', e => {
      if (e.key !== ' ' || (e.target.closest && e.target.closest('input, textarea, select, button'))) return;
      e.preventDefault(); buzz();
    });
    document.addEventListener('input', e => {
      if (e.target.dataset.field === 'gvol') { audio.volume = (+e.target.value) / 100; localStorage.setItem('nd_guest_vol', e.target.value); }
    });
    if (g.name) connect(); else renderGuest();
  }

  function connect() {
    clearTimeout(g.timer);
    g.status = g.s ? 'reconnecting' : 'connecting'; renderGuest();
    if (!gpeer || gpeer.destroyed) {
      gpeer = new window.Peer({ debug: 0 });
      gpeer.on('open', openConn);
      gpeer.on('error', e => { if (e.type === 'peer-unavailable') lost('The host is not online right now. Trying again…'); else lost('Connection problem (' + e.type + '). Trying again…'); });
      gpeer.on('disconnected', () => { try { gpeer.reconnect(); } catch { /* ignore */ } });
    } else if (gpeer.open) openConn();
  }
  function openConn() {
    try { g.conn && g.conn.close(); } catch { /* ignore */ }
    const c = g.conn = gpeer.connect(PREFIX + joinId(), { reliable: true });
    c.on('open', () => { c.send({ t: 'hello', name: g.name, gid }); g.status = 'in'; renderGuest(); });
    c.on('data', onHostMsg);
    c.on('close', () => { if (g.conn === c) lost('Lost the connection to the host. Reconnecting…'); });
    c.on('error', () => { if (g.conn === c) lost('Lost the connection to the host. Reconnecting…'); });
  }
  function lost(msg) {
    g.status = 'lost'; g.err = msg; renderGuest();
    clearTimeout(g.timer); g.timer = setTimeout(connect, 3000);
  }

  let curRound = -1;
  function onHostMsg(m) {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'state') {
      const prev = g.s; g.s = m.s;
      if (!prev || prev.roundNo !== g.s.roundNo || (prev.buzz && !g.s.buzz)) g.buzzSent = 0;
      if (g.s.phase !== 'game' || g.s.status === 'idle' || g.s.status === 'loading') { if (!audio.paused) audio.pause(); }
      renderGuest();
    } else if (m.t === 'play') {
      curRound = m.n;
      audio.src = m.url; audio.currentTime = 0;
      audio.play().catch(err => { if (err && err.name === 'NotAllowedError') { g.needTap = true; renderGuest(); } });
    } else if (m.t === 'pause') audio.pause();
    else if (m.t === 'resume') { if (audio.src && m.n === curRound) audio.play().catch(() => { g.needTap = true; renderGuest(); }); }
    else if (m.t === 'stop') { audio.pause(); audio.removeAttribute('src'); }
  }

  function canBuzz() {
    const s = g.s;
    return s && s.phase === 'game' && s.mode === 'cards' && s.status === 'playing' && !s.buzz && !g.buzzSent && !(s.locked || []).includes(myName());
  }
  const myName = () => (g.s && g.s.you && g.s.you[gid]) || g.name;
  function buzz() {
    if (!canBuzz() || !g.conn || !g.conn.open) return;
    g.buzzSent = Date.now();
    g.conn.send({ t: 'buzz', n: g.s.roundNo });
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
    } else if (a === 'rename') { g.status = 'name'; try { g.conn && g.conn.close(); } catch { /* ignore */ } g.conn = null; clearTimeout(g.timer); renderGuest(); }
    else if (a === 'buzz') buzz();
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
      return;
    }
    const s = g.s;
    let body;
    if (g.status !== 'in' || !s) {
      body = `<section class="card join-card"><div class="stage-status">${esc(g.status === 'lost' ? g.err : 'Connecting to the host…')}</div></section>`;
    } else if (s.phase !== 'game') {
      body = `<section class="card join-card">
        <h1>You're in!</h1>
        <p class="muted">Waiting for ${esc(s.host || 'the host')} to start the game.</p>
        <h3>Players</h3><ul class="glist">${(s.lobby || []).map(n => `<li>${esc(n)}</li>`).join('')}</ul></section>`;
    } else body = guestGameHTML(s);
    app.innerHTML = `${top}<main class="main">${body}</main>${s && s.over && g.status === 'in' && s.phase === 'game' ? guestOverHTML(s) : ''}`;
    if (focused) { const i = $('#g-name'); if (i) i.focus(); }
  }

  function guestGameHTML(s) {
    const pts = s.mode !== 'cards';
    const st = s.status;
    const rev = st === 'revealed' && s.song;
    const card = rev
      ? `<div class="songcard front" style="--c:${dVar(s.song.year)}">${s.song.art ? `<img class="art" src="${esc(s.song.art)}" alt="">` : ''}
          <div class="year">${s.song.year}</div><div class="title">${esc(s.song.title)}</div><div class="artist">${esc(s.song.artist)}</div>
          <span class="dbadge">${dLabel(decadeOf(s.song.year))}</span></div>`
      : `<div class="songcard back"><div class="q ${st === 'playing' ? '' : 'dim'}">?</div>
          <div class="cap">${st === 'loading' ? 'Shuffling…' : st === 'playing' ? 'Mystery track #' + s.roundNo : 'Ready'}</div>
          ${st === 'playing' && s.pick ? `<span class="dbadge" style="--c:var(--d${s.pick.d})">${dLabel(s.pick.d)}</span><div class="cap" style="margin-top:4px">Picked by ${esc(s.pick.by)}</div>` : ''}</div>`;
    const deck = `<div class="deck"><div class="turntable ${g.playing ? 'spin' : ''}"><div class="vinyl"><div class="vinyl-label" style="--c:${rev ? dVar(s.song.year) : 'var(--accent)'}"></div></div></div>${card}</div>`;
    let status = '';
    if (st === 'idle') status = s.turn ? `${esc(s.turn)} is picking a decade…` : `Waiting for ${esc(s.host)} to play the next song…`;
    else if (st === 'loading') status = 'Finding a song…';
    else if (st === 'playing') status = pts ? 'Write down the artist, the title and the year!' : g.playing ? 'Know it? Press Space or tap BUZZ!' : 'Paused';
    else if (rev) status = '';
    const buzzBanner = s.buzz ? `<div class="buzzbanner" style="--c:${s.buzz.color}">🔔 <b>${esc(s.buzz.name)}</b> buzzed first!${s.buzz.name === myName() ? ' Say the answer!' : ''}</div>` : '';
    const locked = (s.locked || []).includes(myName()) && st === 'playing' && !s.buzz;
    const buzzBtn = !pts && st === 'playing'
      ? `<button class="buzz" data-g="buzz" ${canBuzz() ? '' : 'disabled'}>${g.buzzSent && !s.buzz ? 'Sent…' : locked ? 'Locked out' : 'BUZZ'}<small>${locked ? 'wrong answer this round' : 'or press Space'}</small></button>` : '';
    const vol = `<label class="vol" title="Volume"><span aria-hidden="true">🔊</span><input type="range" min="0" max="100" step="5" value="${Math.round(audio.volume * 100)}" data-field="gvol" aria-label="Volume"></label>`;
    const tap = g.needTap ? '<button class="btn primary" data-g="tap">▶ Tap to hear the song</button>' : '';
    const rows = [...s.players].sort((a, b) => b.score - a.score).map(p => `<div class="board" style="--c:${p.color}">
        <div class="board-head"><span class="pname">${esc(p.name)}</span>${p.name === s.turn ? '<span class="pill turn">picks next</span>' : ''}
          <span class="progress">${p.score}<small> ${pts ? 'pts' : `/ ${p.of}`}</small></span></div>
        ${!pts ? `<p class="muted small" style="margin:2px 0 0">${p.tokens} tokens${p.cards ? ` · ${p.cards}` : ''}</p>` : ''}
        ${p.years.length ? `<div class="wonrow">${p.years.map(y => `<span class="ychip" style="--d:${dVar(y)}">${y}</span>`).join('')}</div>` : ''}</div>`).join('');
    return `<div class="game-grid">
      <section class="stage card">${deck}
        <div class="stage-status">${status}</div>
        ${buzzBanner}${buzzBtn}
        ${s.bonus ? `<div class="bonus"><h3>Bonus question</h3><p class="bq">${esc(s.bonus.q)}</p>${s.bonus.a ? `<p class="ba">${esc(s.bonus.a)}</p>` : ''}</div>` : ''}
        <div class="controls">${tap}${vol}</div>
        ${s.log && s.log.length ? `<ol class="glog">${s.log.map(l => `<li>${esc(l)}</li>`).join('')}</ol>` : ''}
      </section>
      <div><section class="boards">${rows}</section>
        <p class="muted small" style="margin-top:8px">${esc(s.modeLabel)} · Song ${s.roundNo}${s.total ? ' / ' + s.total : ''} · host: ${esc(s.host)}</p></div></div>`;
  }
  function guestOverHTML(s) {
    const o = s.over;
    const medal = ['🥇', '🥈', '🥉'];
    return `<div class="overlay"><div class="modal winner wide" style="--c:${o.color || 'var(--accent)'}">
      <div class="trophy">🏆</div><h2>${o.winner ? esc(o.winner) + ' wins!' : 'It is a tie!'}</h2>
      <div class="finallist">${o.rows.map((p, i) => `<div class="finalrow" style="--c:${p.color}"><span class="place">${medal[i] || i + 1}</span><span class="fname">${esc(p.name)}</span><span class="fstat"><b>${p.score}</b><small>${esc(p.unit)}</small></span></div>`).join('')}</div>
      <p class="muted small">Waiting for the host…</p></div></div>`;
  }

  return { host, stop, send, sync, guests, isHosting, inviteUrl, rid, joinId, isGuest: () => !!joinId(), startGuest, gidLabel: () => gid };
})();
