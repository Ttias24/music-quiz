# Needle Drop – music quiz

A party music quiz for the browser. A song plays, nobody sees what it is. First to name the
**artist or title** and the right **decade** wins the card and fills that decade on their board.
Everyone starts with 1 token. A correct answer that does not fill a new decade earns a token instead. First to fill every decade wins.

A right answer to a bonus question earns 2 tokens. Spend tokens on power-ups (the **Spend tokens** button on
each board; online players have their own). Every cost can be changed or turned off under House rules:

- **♪ Choose the next decade** (3 tokens): the next 3 songs (adjustable) come from a decade you need.
  Everyone sees which decade it is, so it's a race to name the song, and you still have to win it.
  If your chosen lists have nothing left from that decade, songs are pulled in from the built-in hits.
- **🚫 Block a player** (2 tokens): that player can't answer the next song (online they can't buzz).
- **⏭ Force skip** (3 tokens): called it first? Skip the song so nobody gets it.
- **🎚 Pick the playlist** (1 token): choose which of the ticked lists (built-in, Svenska, a genre, a Spotify
  playlist, your own songs) the next song comes from.
- **★ Unlock a decade** (off by default): fill any empty decade straight away.

A block lasts exactly one song, even if that song is skipped.

Plain HTML/CSS/JS, no build step, no server, no tracking. Everything (players, game, saved playlists)
is stored in the browser's `localStorage`.

## Files

```
index.html          The quiz (setup + game)
play.html           Hidden phone player that the QR code opens (preview mode)
css/                Styles (fonts.css = self-hosted Barlow)
js/app.js           Game logic and screens
js/songs.js         Built-in deck, ~1400 international hits (2020s lean on radio hits, not TikTok): [year, artist, title] – edit freely
js/songs-se.js      Built-in Swedish deck ("Svenska hits", listed with the genres in setup), ~300 songs
js/songs-genres.js  Genre decks: Hard rock, Alt rock, Metal, Punk rock, Disco, Dance, Soul & Motown, Country
                    (~300 each), Eurovision (~140), Christmas hits (~200), Svensk jul (~145), Summer hits (~150).
                    Tick them in setup → Songs
js/songs-screen.js  Film & games deck (~300): film songs, film scores and music made for games (no licensed songs).
                    The card shows which film or game it is; naming that instead of the composer is a fair house rule
js/trivia.js        Bonus questions after the reveal, keyed by "Artist|Title" – add your own
js/preview.js       30-second previews from Apple Music / Deezer (no login)
js/spotify.js       Spotify login (PKCE), search, playback, playlists
js/years.js         Finds each song's first-release year (MusicBrainz + Spotify)
js/config.js        Optional: your Spotify Client ID
js/online.js        Online play: host lobby, invite links, player screen, buzzing
js/chars.js         Characters: builder, animations, the strip at the bottom
tools/stamp.py      Version stamps for the file links (run before committing css/js changes)
js/vendor/qrcode.js QR code generator (MIT, Kazuhiko Arase)
js/vendor/supabase/ supabase-js 2.49.4 (MIT), loaded only for online play
fonts/              Barlow + Barlow Condensed (SIL Open Font License)
```

## Game modes

- **Collect decades**: first to call the song (and its decade) wins the card. Fill every decade to win.
  House rules: 1–3 cards needed per decade, and whether artist *or* title is enough, or *both* are needed
  (calling only one first earns a token, and nobody else can win that card).
- **Points**: random songs, everyone writes down artist, title and year. 1 point each (3 for all of them),
  the year counted exactly or ±1. Set 10–40 songs or play until you press End quiz.
- **Pick a decade**: like Points, but the players take turns choosing the decade of the next song.

In every mode: max 1–3 songs by the same artist per game (default 2), and optional **bonus questions** for about
120 famous songs (2 tokens in Collect, a point in the points modes). **History** lists every finished game;
click one for its full scoreboard and song list.

## Playing in the room

Every player has their own **character**, shown next to their name in setup. Press it to edit that one: colour (it's their
board colour too), eyes, hat, clothing, held item and so on. During the game they all stand at the bottom of the
screen; click one to change its mood, or its held item to use it (not on a phone, where they'd be in the way of the buttons).

In Collect decades, buzzing follows the online rules. Press **BUZZ** (or **Space**): the song stops and the host picks
**who buzzed**. Right? Reveal and give them the card. Wrong, or no answer? Press "Wrong, keep playing": that player loses
a token (down to -3), is locked out for the round, and the song goes on. Buzzed by mistake? "Nobody, keep playing".
**Force skip** can only be used by the player who buzzed. Picked the wrong player? Undo goes back to the choice.

## Online play (Discord nights)

In setup → Players, press **Online**. You become the host: type your name and send the **invite link** to your friends.
They open it, type a name and they're in. Everyone's browser, the host's too, plays the same 30-second clips
until the room moves on, so nobody hears a delayed stream and nobody's song runs out early. Most songs have two
clips, one from Apple Music and one from Deezer, which take turns; about half the time they are clearly different
parts of the song. (Spotify full songs are for playing in the room.) Whoever knows the song taps **BUZZ** (or presses **Space**; the host has a BUZZ button too): the song stops
for everyone and their name pops up. Wrong, or no answer at all? The host presses "Wrong, keep playing": that player
loses a token (down to -3) and is locked out for the round. Too-late buzzes don't cost anything.

**Reveal**, **Skip** and **Next song** are votes, and the host votes like everyone else. Once more than half of
the room has voted, it happens after 5 seconds (15 seconds while someone who buzzed is answering), so anyone can
untick to wait a bit; if everyone votes it happens right away. Skipping waits longer: the 10-second countdown
only starts once the song has played 20 seconds, so every song gets at least 30 seconds unless the whole room
votes to skip. A buzz stops any countdown and clears the votes. A skipped song is shown, nobody scores it, then you vote for the next one. Scoring (who got it) stays
with the host. Everyone can tap an emoji (😍 🔥 😂 😱 👏 🥲 💃 🤯) to react to the song, or to the guess of
whoever buzzed or won it.

**Characters.** (Also in local play, see below.) In the lobby everyone builds a little character: colour (one per player, and it's their board
colour too), accent, eye shape and look, hat, neckwear, hands and button. Click your character to set its mood.
Once the game starts the whole room stands at the bottom of every screen. Buzzing first makes yours press its
button (each button has its own effect: confetti, pixels, paint, spores, money, a siren or an explosion);
buzzing just too late gets a sad, facepalm or grumpy reaction; winning a decade card has it eat a star with the
decade on it; a token gets a cheer; emojis rise from the sender's head. Its eyes follow its player's pointer.
Clothing and neckwear are separate slots, so both can be worn. The free hand can hold an item (wand, sword, lollipop,
microphone, teddy and more): click your own to use it, and everyone sees the animation.
Messages go through a temporary
[Supabase](https://supabase.com) Realtime channel (free plan); nothing is stored, and the room is gone when everyone
leaves. The project's address and publishable key are in `js/config.js`.

## Where the music plays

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
3. Press **Add** so the address appears under the box, then **Save**. If the app page has an "APIs used" setting, tick **Web API** and **Web Playback SDK** (newer dashboards may not ask).
4. Copy the **Client ID** into the setup screen, or into `js/config.js` so it works on every device.

### Playlists

In setup → **Songs** you can save any number of your Spotify playlists and tick which to use per game,
together with or instead of the built-in deck. Spotify only lets this kind of app read playlists you
**own or collaborate on**: copy other playlists into one of your own first.

### Release years

Spotify dates a track by its album, so a remaster or "Greatest Hits" copy shows the wrong year (for example
Hotel California as 2017). Spotify's "added to playlist" date is never used. When you save a playlist, the
quiz checks every song in the background, in three passes (progress is saved, so it carries on next time):

1. **Fast pass**: the tracks' **ISRCs** (recording IDs) are looked up on [MusicBrainz](https://musicbrainz.org),
   about 25 songs per request. A 3,000-song list takes about 3–5 minutes. MusicBrainz links remasters to the
   original recording and knows its first release date.
2. Songs MusicBrainz didn't match: the earliest of the song's single on MusicBrainz, the earliest matching
   release on Spotify, and the album year (2–3 seconds per song).
3. **Double-check**: some remasters and re-recordings have their own ISRC, so every song is also checked
   against its original single, most suspicious first (titles with "Remastered", "Version", old songs).
   About 1–2 seconds per song. Each song that's drawn in a game is double-checked before it plays,
   even if the background pass hasn't reached it yet.

A song that's in several lists, or in a list twice as different versions, is checked once and counted once.

"First released" means the album or the single, whichever came out first (Billie Jean = 1982, the *Thriller* album).
In a test with 311 well-known songs, Spotify's album year was in the wrong decade for 171 of them; after checking,
about 15. The **Years** button on each saved list shows the songs MusicBrainz couldn't confirm and the corrected
ones, and you can type a better year there. The host can also press **✎ Fix year** on a revealed card.

A year with a small **\*** on the revealed card is not confirmed: MusicBrainz had no date for that song (for a
playlist song, the year is Spotify's alone). In the built-in decks these songs have a 4th value of `1`.
A year the host fixes with ✎ Fix year loses the star.

### Past songs, scores

- Every song that comes up goes into **Past songs** and won't come up again in later sessions. Tick
  "Past songs" in setup to allow them again, or remove single songs with **View**.
- Decades are drawn from a **marble bag**: two marbles per decade, drawn without putting back, so each decade
  comes up about equally often however many songs it has. Within the decade a random year is picked first, then a song.
- Each player's board shows the years of every song they got right. **Scores** shows this game's songs per player
  and an all-time table (games, wins, songs right) that counts finished games by player name.

## Run locally

```
python -m http.server 8123 --bind 127.0.0.1
```

Then open <http://127.0.0.1:8123/> (Spotify does not accept `localhost`, only `127.0.0.1`).

## Publish (GitHub Pages)

Settings → Pages → **Deploy from a branch** → `main` / `(root)`. Every push to `main` updates the site.

GitHub Pages lets browsers keep files for 10 minutes, so after changing anything in `css/` or `js/`, run
`python tools/stamp.py` before committing. It puts a new `?v=` stamp on every file link in `index.html`, and a
normal reload then picks up the new files.
