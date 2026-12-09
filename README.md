# Needle Drop – music quiz

A party music quiz for the browser. A song plays, nobody sees what it is. First to name the
**artist or title** and the right **decade** wins the card and fills that decade on their board.
Every correct answer also earns a token; 5 tokens unlock any empty decade. First to fill every decade wins.

Plain HTML/CSS/JS, no build step, no server, no tracking. Everything (players, game, saved playlists)
is stored in the browser's `localStorage`.

## Files

```
index.html          The quiz (setup + game)
play.html           Hidden phone player that the QR code opens (preview mode)
css/                Styles (fonts.css = self-hosted Barlow)
js/app.js           Game logic and screens
js/songs.js         Built-in deck: [year, artist, title] – edit freely
js/preview.js       30-second previews from Apple Music / Deezer (no login)
js/spotify.js       Spotify login (PKCE), search, playback, playlists
js/config.js        Optional: your Spotify Client ID
js/vendor/qrcode.js QR code generator (MIT, Kazuhiko Arase)
fonts/              Barlow + Barlow Condensed (SIL Open Font License)
```

## Ways to play

| Music source | Where it plays | Spoiler-free? |
|---|---|---|
| Quick previews (no login) | On the quiz device, and/or a phone via QR | Yes, the phone page never shows the title |
| Spotify – in this browser | The quiz page itself is a Spotify speaker | Yes |
| Spotify – a Spotify device | Phone / PC / speaker running Spotify | Keep that screen hidden |
| Spotify – QR only | Opens the song in the Spotify app | No: whoever scans keeps the phone face down |

The QR button is always available while a song plays, so you can switch to a phone at any time.

## Spotify setup (one time, host only)

Spotify requires the app owner to have **Premium**, and a "Development mode" app allows up to 5 users.

1. Open <https://developer.spotify.com/dashboard> → **Create app** (any name/description).
2. **Redirect URI**: the exact address of the page, e.g. `https://ttias24.github.io/music-quiz/`
   (the setup screen shows the right value with a Copy button). For local testing also add `http://127.0.0.1:8123/`.
3. Tick **Web API** and **Web Playback SDK**, save.
4. Copy the **Client ID** into the setup screen, or into `js/config.js` so it works on every device.

### Playlists

In setup → **Songs** you can save any number of your Spotify playlists and tick which to use per game,
together with or instead of the built-in deck. Spotify only lets this kind of app read playlists you
**own or collaborate on**: copy other playlists into one of your own first.

Years come from the album, which can be a remaster/compilation year. When a playlist song is drawn the quiz
looks up the earliest release of the same song, and on the revealed card the host can press **✎ Fix year**.
Corrected years are remembered in the saved list.

## Run locally

```
python -m http.server 8123 --bind 127.0.0.1
```

Then open <http://127.0.0.1:8123/> (Spotify does not accept `localhost`, only `127.0.0.1`).

## Publish (GitHub Pages)

Settings → Pages → **Deploy from a branch** → `main` / `(root)`. Every push to `main` updates the site.
