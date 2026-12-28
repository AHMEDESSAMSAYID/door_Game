# الأبواب والمفاتيح — Doors & Keys

A real-time browser game for 4–16 players about bidding, bluffing and hidden information. Arabic, right-to-left, designed for phones. No accounts.

React + TypeScript · Node.js + Express · Socket.IO · server-authoritative rules

## The game in short

Keys are the only currency, and whoever holds the most at the end wins. Each round:

1. **Information.** Behind every door is a hidden event. Pay to see one, or buy a look from another player.
2. **Doors and bids.** Each door shows a percentage. The highest bidder puts the bid into the door; everyone else gets theirs back.
3. **Negotiation.** Players tied for the highest bid talk, then secretly choose Split or Take All.
4. **Reveal.** The bid comes back larger or smaller.

| Event | A 40% door returns | Cards |
| --- | --- | --- |
| Boom | +80% (double) | 4 |
| Subsidy | +50% (10 more) | 2 |
| Stability | +40% | 6 |
| Tax | +30% (10 less) | 2 |
| Recession | −40% (becomes a loss) | 8 |
| Collapse | −80% (double loss, at most −100%) | 2 |

| Tied players choose | Result |
| --- | --- |
| All Split | Each gets the result of their own bid |
| One Take All | That player gets the result of all the tied bids, gain or loss, and can lose no more than their own bid. The others get their bids back unchanged |
| Two or more Take All | Each of them loses the whole bid. Anyone who chose Split gets theirs back |

## Run it

Needs Node.js 22 or newer.

```bash
npm install
npm run dev        # client on http://localhost:5173, server on :3000
```

Production build:

```bash
npm run build
npm start          # everything on http://localhost:3000
```

To play from phones on the same Wi-Fi, open `http://<your computer's IP>:3000`.

### Fill a room with simulated players

You need four players to start. Create a room, then:

```bash
npm run bots -- --room 123456 --count 3                 # add --delay 4000 for slower players
npm run bots -- --room 123456 --count 3 --url https://your-app.up.railway.app
```

## Test it

```bash
npm run typecheck
npm test
```

| File | Covers |
| --- | --- |
| `tests/engine.test.ts` | Each rule: deck, fees, reserve, bidding, switching, negotiation, information market, pauses, special keys, trades, timeouts |
| `tests/simulation.test.ts` | 15 complete games each with 4, 6, 8 and 16 players; key conservation, privacy and scores checked after every action |
| `tests/full-games.test.ts` | A complete game over real Socket.IO connections with 4, 6, 8 and 16 clients, including dropped connections |
| `tests/server.test.ts` | Room access, repeated and malformed messages, rate limits, kicking, server restart |

## Deploy to Railway

1. In Railway choose **New Project → Deploy from GitHub repo** and pick this repository.
2. If the game is in a subfolder, set **Settings → Root Directory** to it (`/doors-and-keys`). For Railway to read `railway.json` there, set **Config-as-code path** to `/doors-and-keys/railway.json`.
3. Under **Variables** add `TRUST_PROXY=1`. `PORT` is set by Railway.
4. Under **Settings → Networking** choose **Generate Domain**, then share that address.
5. Optional: to keep running games through restarts and deployments, attach a **Volume** mounted at `/data` and add `DATA_DIR=/data`.

Keep it at **one replica**: rooms live in the memory of one process.

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `3000` | Port to listen on |
| `DATA_DIR` | none | Folder for saving rooms. Without it, a restart ends all games |
| `TRUST_PROXY` | off | Set to `1` only behind a proxy that appends the visitor's address to `X-Forwarded-For` |

Any Docker host works too:

```bash
docker build -t doors-and-keys .
docker run -p 3000:3000 -v doors-data:/data -e DATA_DIR=/data doors-and-keys
```

## How it is organised

| Path | Role |
| --- | --- |
| `shared/` | Types, configuration and its validation, event effects, deck, error texts |
| `server/engine.ts` | All rules, as a state machine with no network or timers of its own |
| `server/rooms.ts` | Rooms, timers, duplicate-action protection, saving |
| `server/app.ts` | Express and Socket.IO, access checks, rate limits |
| `client/src/` | The interface. It shows what the server sends and decides nothing |
| `scripts/` | Simulated players |

Each player receives a view built for them by `Game.viewFor`. Hidden cards, other players' keys, private chats, unrevealed decisions and trades between others are left out of it, so they never reach the browser.

## Rules the brief left open

These are the choices made. They are good things to question while playtesting.

| Question | Choice |
| --- | --- |
| Which cards carry special keys? | Stability: Block, Information. Boom: Information. Recession: Protection, Free Entry, Block. Tax: Free Entry. Collapse: Protection. Weak events carry more keys (`shared/economy.ts`) |
| Default setup | Special keys are off, and information is a market. Both can be changed in the room settings |
| Price of information | The first look at a door costs 5 keys, and every look adds 5 (10, 15, …). Players buy in turns, at most one look each per round. The price is public, so everyone can tell how many looks a door has had. Set the increase to 0 for the original fixed price, bought simultaneously, with the number of looks kept secret |
| Selling information | Anyone who has seen a card may sell a look at it, for any price, until bidding ends. The buyer sees the real card, may buy any number of looks, and may resell them. Offers are private and sales do not move the market price |
| Pause between phases | 3 seconds, adjustable from 0 to 5. No moves are accepted during it and no time is lost |
| What does an inspection show? | The whole card: the event and any special key |
| Information key and the one-per-round limit | The key gives an extra inspection on top of the paid one |
| Can a bid be zero? | Yes: it means sitting the round out. It gains and loses nothing, wins no special key, and a tie at zero is not negotiated |
| Bid size | Multiples of 10, adjustable, so percentages stay whole and ties are common. Otherwise results round towards zero |
| Whose keys are visible? | Totals are updated for everyone at the end of each round. During a round each player sees only their own |
| Turn order | Buying information, door choice and bidding go turn by turn. The first player rotates each round |
| Entry fee above one | The reserve is one entry fee per remaining round |
| Block | Played during the information phase and visible to all. It cannot take away a player's last open door |
| Protection | Usable until bidding ends |
| Trades | Must include at least one special key. Terms are visible only to the two players until the game ends |
| Special key after two or more Take All | Nobody receives it |
| Voting on the special key | Every group that splits votes, even when there is no key, so the question gives nothing away |
| Tie for first place | Shared win |

### Absent players

- A disconnected player, or one who missed two turns in a row, gets 10-second turns until they act again.
- Missed information turn: nothing is bought. Missed door choice: a random door among the least crowded, with a zero bid. Missed bid: pass. Missed decision: Split.
- If everybody disconnects, the clock stops until someone returns. Empty rooms are deleted after six hours.
- If the host is away for 20 seconds, the role moves to another connected player.
