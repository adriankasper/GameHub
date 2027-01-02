# Game Hub

Browser multiplayer games on one page. Plain HTML, CSS and ES modules: no build step, no framework, no server.
Multiplayer is peer to peer with Trystero 0.27.0 (imported from esm.run). 3D games use three.js 0.170.0 (jsdelivr).
Live at https://adriankasper.github.io/GameHub/

## Style
- Indent with tabs (shown 4 wide). No semicolons, single quotes, camelCase.
- Comments are short and say why.
- Do not change other games or the lobby unless the task needs it.

## Layout
- `index.html`, `style.css`: lobby and room page. Hub styles are scoped under `main`.
- `app.js`: game registry (`const games = {...}`), lobby UI, mounting games.
- `net.js`: room connection, host authority, propose/ready, seats, kick, reorder.
- `directory.js`: list of public lobbies.
- `games/<name>.js` or `games/<name>/index.js`: one game each. Card pictures are in `games/covers/`.
- `.github/workflows/pages.yml`: deploys on push to `main` and writes the version (commit count) into the footer. It also adds `?v=<version>` to the address of every js, css and svg file, so browsers never mix old and new files. This needs relative addresses in single quotes.
- The branch `wargame-legacy` holds the first playable War Industry. The same workflow puts it at `/GameHub/wargame-legacy/`. It has its own `APP_ID`, so its rooms don't mix with the current ones. Leave it as it is.

## Adding a game
Export an object, then import it and add it to `games` in `app.js`.

```js
export default {
	name: 'Name',
	cover: new URL('./covers/name.svg', import.meta.url).href, // adjust the path for folder games
	maxPlayers: 2, // leave out for any number
	createState(seats, hostId) {}, // JSON only; seats are the playing peer ids
	onAction(state, playerId, action, players) {}, // host only: validate here, mutate state
	tick(state, dt, players) {}, // optional, host only, for real-time games
	view(state, playerId) {}, // optional: what this player may know. Render and mount get this instead of the state
	// then ONE of:
	render(el, state, {players, selfId, send}) {}, // simple games, redrawn on each update
	mount(el, ctx) {} // returns {update(state, players, spectators), destroy(), debug}
}
```

`ctx` for `mount`: `state, players, spectators, selfId, send(action), broadcast(data), onBroadcast(fn(data, peerId)), endGame (null unless host), leave()`.

## Rules of the architecture
- The host owns the state. Clients only send actions; the host publishes the whole state back.
- `players` passed to games are the seated ones, in lobby order. Everyone else spectates and their actions are dropped.
- Games with hidden information need `view`: `net.js` then sends every player only their own view. The host's browser still holds everything.
- `broadcast` is for fast data that isn't authoritative, such as positions.
- Full screen games append their own root to `document.body`, load their own CSS and offer "Back to lobby" and "Leave".
- Keep rules separate from rendering (see `games/quoridor/rules.js`).

## Testing
- Run locally: `python -m http.server`, then open http://localhost:8000 in two tabs.
- Quoridor rules: `node --test games/quoridor/rules.test.mjs`
- War Industry rules: `node --test games/warindustry/*.test.mjs`. All balance values are in `games/warindustry/data.js`
- Keep the host tab visible: hidden tabs are throttled.
