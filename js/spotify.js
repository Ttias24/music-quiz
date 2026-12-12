// Spotify: login (Authorization Code with PKCE, no server needed), search, playback control.
// Named SpotifyApi because the Web Playback SDK claims window.Spotify.
window.SpotifyApi = (() => {
  'use strict';
  const SCOPES = [
    'streaming', 'user-read-email', 'user-read-private',
    'user-read-playback-state', 'user-modify-playback-state',
    'playlist-read-private', 'playlist-read-collaborative',
  ].join(' ');
  const K = { cid: 'nd_sp_client', tok: 'nd_sp_token', ver: 'nd_sp_verifier' };
  const API = 'https://api.spotify.com/v1';

  const redirectUri = () => location.origin + location.pathname.replace(/index\.html$/, '');
  const clientId = () => localStorage.getItem(K.cid) || (window.ND_CONFIG && window.ND_CONFIG.spotifyClientId) || '';
  const setClientId = id => { id = String(id || '').trim(); id ? localStorage.setItem(K.cid, id) : localStorage.removeItem(K.cid); };
  const getTok = () => { try { return JSON.parse(localStorage.getItem(K.tok)); } catch { return null; } };
  const setTok = t => t ? localStorage.setItem(K.tok, JSON.stringify(t)) : localStorage.removeItem(K.tok);
  const isConnected = () => !!(getTok() && getTok().refresh_token);

  const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

  async function login() {
    const cid = clientId();
    if (!cid) throw new Error('Add your Spotify Client ID first.');
    const verifier = b64url(crypto.getRandomValues(new Uint8Array(64)));
    const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    sessionStorage.setItem(K.ver, verifier);
    const p = new URLSearchParams({
      client_id: cid, response_type: 'code', redirect_uri: redirectUri(),
      scope: SCOPES, code_challenge_method: 'S256', code_challenge: challenge,
    });
    location.href = 'https://accounts.spotify.com/authorize?' + p;
  }

  function saveTokenResponse(j) {
    const old = getTok() || {};
    setTok({
      access_token: j.access_token,
      refresh_token: j.refresh_token || old.refresh_token,
      expires_at: Date.now() + (j.expires_in - 60) * 1000,
    });
  }

  async function tokenRequest(params) {
    const r = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(params),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error_description || j.error || 'Spotify login failed');
    saveTokenResponse(j);
  }

  // Call on page load: finishes the login if Spotify just sent us back with ?code=…
  async function handleRedirect() {
    const q = new URLSearchParams(location.search);
    if (!q.has('code') && !q.has('error')) return false;
    history.replaceState(null, '', redirectUri() + location.hash);
    if (q.get('error')) throw new Error('Spotify login was cancelled (' + q.get('error') + ').');
    const verifier = sessionStorage.getItem(K.ver);
    sessionStorage.removeItem(K.ver);
    if (!verifier) throw new Error('Login expired, try again.');
    await tokenRequest({
      client_id: clientId(), grant_type: 'authorization_code',
      code: q.get('code'), redirect_uri: redirectUri(), code_verifier: verifier,
    });
    return true;
  }

  let refreshing = null;
  async function accessToken(force) {
    const t = getTok();
    if (!t) throw new Error('Not connected to Spotify.');
    if (!force && t.access_token && Date.now() < t.expires_at) return t.access_token;
    refreshing = refreshing || tokenRequest({
      client_id: clientId(), grant_type: 'refresh_token', refresh_token: t.refresh_token,
    }).finally(() => { refreshing = null; });
    try { await refreshing; } catch (e) { setTok(null); throw new Error('Spotify session expired, connect again.'); }
    return getTok().access_token;
  }

  async function api(path, opts = {}, retried) {
    const r = await fetch(path.startsWith('http') ? path : API + path, {
      ...opts,
      headers: { Authorization: 'Bearer ' + await accessToken(), 'Content-Type': 'application/json', ...(opts.headers || {}) },
    });
    if (r.status === 401 && !retried) { await accessToken(true); return api(path, opts, true); }
    if (r.status === 429 && (opts._tries || 0) < 4) {
      const wait = Math.min(30, parseInt(r.headers.get('Retry-After') || '2', 10) || 2);
      await new Promise(res => setTimeout(res, wait * 1000));
      return api(path, { ...opts, _tries: (opts._tries || 0) + 1 }, retried);
    }
    if (r.status === 204 || r.status === 202) return null;
    const text = await r.text();
    let j = null; try { j = text ? JSON.parse(text) : null; } catch { /* not json */ }
    if (!r.ok) {
      const msg = (j && j.error && (j.error.message || j.error)) || r.statusText;
      const err = new Error(typeof msg === 'string' ? msg : 'Spotify error ' + r.status);
      err.status = r.status; err.reason = j && j.error && j.error.reason;
      throw err;
    }
    return j;
  }

  const logout = () => setTok(null);
  const me = () => api('/me');

  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
  const mainArtist = a => norm(String(a).split(/\s+(?:&|feat\.?|ft\.?|x|with|and)\s+|,/i)[0]);
  const BAD = /\b(live|karaoke|instrumental|tribute|cover|remix|acoustic|re-?recorded|sped up|slowed)\b/i;

  async function search(song) {
    const a = mainArtist(song.artist), t = norm(song.title);
    const tries = [`track:${t} artist:${a}`, `${a} ${t}`];
    for (const q of tries) {
      const j = await api('/search?type=track&limit=10&q=' + encodeURIComponent(q));
      const items = (j && j.tracks && j.tracks.items) || [];
      const best = items.map(it => {
        let s = 0;
        const ra = norm(it.artists.map(x => x.name).join(' '));
        const rt = norm(it.name);
        if (ra.includes(a)) s += 3;
        if (rt === t) s += 3; else if (rt.startsWith(t) || t.startsWith(rt)) s += 2;
        if (BAD.test(it.name) && !BAD.test(song.title)) s -= 3;
        return { it, s };
      }).sort((x, y) => y.s - x.s)[0];
      if (best && best.s >= 4) {
        const it = best.it;
        return { uri: it.uri, id: it.id, duration: it.duration_ms, art: it.album && it.album.images && it.album.images[1] && it.album.images[1].url };
      }
    }
    return null;
  }

  async function devices() {
    const j = await api('/me/player/devices');
    return (j && j.devices) || [];
  }

  // Make a device the one Spotify plays on (wakes up an app that's open but idle).
  async function transfer(deviceId) {
    await api('/me/player', { method: 'PUT', body: JSON.stringify({ device_ids: [deviceId], play: false }) });
  }

  // Which device to play on: the chosen one (by id, or by name since ids can change),
  // else whatever is playing now, else a computer, else any device Spotify can control.
  async function pickDevice(preferId, preferName) {
    const list = (await devices()).filter(d => !d.is_restricted);
    return list.find(d => d.id === preferId) || (preferName && list.find(d => d.name === preferName))
      || list.find(d => d.is_active) || list.find(d => d.type === 'Computer') || list[0] || null;
  }

  // Spotify answers 404 when a device is open but idle, or (in-browser player) not registered yet:
  // hand playback to it and try again.
  async function play(uri, deviceId, positionMs) {
    const qs = deviceId ? '?device_id=' + encodeURIComponent(deviceId) : '';
    const body = JSON.stringify({ uris: [uri], position_ms: positionMs || 0 });
    for (let attempt = 0; ; attempt++) {
      try { return await api('/me/player/play' + qs, { method: 'PUT', body }); }
      catch (e) {
        if (e.status !== 404 || !deviceId || attempt >= 3) throw e;
        try { await transfer(deviceId); } catch (_) { /* retry anyway */ }
        await new Promise(r => setTimeout(r, 700 * (attempt + 1)));
      }
    }
  }
  async function pause(deviceId) {
    const qs = deviceId ? '?device_id=' + encodeURIComponent(deviceId) : '';
    try { await api('/me/player/pause' + qs, { method: 'PUT' }); } catch (e) { /* already paused */ }
  }
  async function resume(deviceId) {
    const qs = deviceId ? '?device_id=' + encodeURIComponent(deviceId) : '';
    await api('/me/player/play' + qs, { method: 'PUT' });
  }

  // ---- Playlists ----
  // Since Feb 2026 a Development-mode app can only read playlists the user owns or collaborates on.
  const playlistId = input => {
    const m = String(input).match(/playlist[/:]([A-Za-z0-9]+)/) || String(input).trim().match(/^([A-Za-z0-9]{22})$/);
    return m && m[1];
  };

  // Your own (and collaborative) playlists, for the picker.
  async function myPlaylists() {
    const user = await me();
    const out = [];
    let url = `${API}/me/playlists?limit=50`;
    while (url && out.length < 500) {
      const j = await api(url);
      for (const p of (j.items || [])) {
        if (!p) continue;
        if ((p.owner && p.owner.id === user.id) || p.collaborative) {
          const total = (p.items && p.items.total) ?? (p.tracks && p.tracks.total) ?? null;
          out.push({ id: p.id, name: p.name, total });
        }
      }
      url = j.next;
    }
    return out;
  }

  // Name + songs of one playlist. Years come from the album (can be a remaster year; see earliestYear).
  async function playlist(input) {
    const id = playlistId(input);
    if (!id) throw new Error('Paste a Spotify playlist link.');
    let name = 'Spotify playlist';
    try { const info = await api(`/playlists/${id}?fields=name`); if (info && info.name) name = info.name; } catch (e) { if (e.status === 403 || e.status === 404) throw e; }
    const songs = [];
    let url = `${API}/playlists/${id}/items?limit=50`;
    try { await api(url); } catch (e) { if (e.status === 404 || e.status === 400) url = `${API}/playlists/${id}/tracks?limit=50`; else throw e; }
    while (url) {
      const j = await api(url);
      for (const row of (j.items || [])) {
        const tr = (row && (row.item || row.track));
        if (!tr || (tr.type && tr.type !== 'track') || !tr.album || tr.is_local) continue;
        const year = parseInt(String(tr.album.release_date || '').slice(0, 4), 10);
        if (!year) continue;
        songs.push({ year, artist: tr.artists.map(a => a.name).join(' & '), title: tr.name, uri: tr.uri, isrc: (tr.external_ids && tr.external_ids.isrc) || undefined });
      }
      url = j.next;
    }
    return { id, name, songs };
  }

  // Remasters and compilations carry a later album year. Look for the earliest release of the same song.
  async function earliestYear(song) {
    const a = mainArtist(song.artist);
    const t = norm(String(song.title).replace(/\s+-\s+.*(remaster|version|edit|mono|stereo|mix).*$/i, ''));
    const j = await api('/search?type=track&limit=10&q=' + encodeURIComponent(`track:${t} artist:${a}`));
    let best = song.year;
    for (const it of ((j && j.tracks && j.tracks.items) || [])) {
      const rt = norm(String(it.name).replace(/\s+-\s+.*$/, ''));
      if (rt !== t || !norm(it.artists.map(x => x.name).join(' ')).includes(a) || BAD.test(it.name)) continue;
      const y = parseInt(String(it.album && it.album.release_date || '').slice(0, 4), 10);
      if (y && y >= 1900 && y < best) best = y;
    }
    return best;
  }

  // In-browser player (Web Playback SDK). Needs Premium; may be unavailable for some developer apps.
  let player = null;
  function initPlayer(name, volume) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('The in-browser Spotify player did not start. Pick "A Spotify device" instead.')), 15000);
      const fail = msg => e => { clearTimeout(timer); reject(new Error(msg + (e && e.message ? ': ' + e.message : ''))); };
      const create = () => {
        player = new window.Spotify.Player({ name, getOAuthToken: cb => accessToken().then(cb), volume: volume == null ? 0.7 : volume });
        player.addListener('ready', ({ device_id }) => { clearTimeout(timer); resolve(device_id); });
        player.addListener('initialization_error', fail('This browser cannot run the Spotify player'));
        player.addListener('authentication_error', fail('Spotify login problem'));
        player.addListener('account_error', fail('Spotify Premium is needed to play in the browser'));
        player.connect();
      };
      if (window.Spotify && window.Spotify.Player) return create();
      window.onSpotifyWebPlaybackSDKReady = create;
      const s = document.createElement('script');
      s.src = 'https://sdk.scdn.co/spotify-player.js';
      s.onerror = fail('Could not load the Spotify player');
      document.head.appendChild(s);
    });
  }
  async function setVolume(pct, deviceId, inBrowser) {
    if (inBrowser && player) return player.setVolume(Math.max(0, Math.min(1, pct / 100)));
    const qs = `?volume_percent=${Math.round(pct)}` + (deviceId ? '&device_id=' + encodeURIComponent(deviceId) : '');
    await api('/me/player/volume' + qs, { method: 'PUT' });
  }
  const activate = () => { try { player && player.activateElement && player.activateElement(); } catch { /* ignore */ } };

  return {
    redirectUri, clientId, setClientId, isConnected, login, handleRedirect, logout, me,
    search, devices, pickDevice, transfer, play, pause, setVolume, resume, myPlaylists, playlist, earliestYear, initPlayer, activate,
  };
})();
