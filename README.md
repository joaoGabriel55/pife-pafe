# Pife-Pafe Sunset

Pife, a Brazilian card game, in 3D for 2 to 4 players on a seaside veranda. Built with React Three Fiber and WebSocket.

**Play: https://pife-pafe.vercel.app**

![Card table on the veranda at sunset](docs/sunset.jpg)

| Noon | Night |
| --- | --- |
| ![The table at noon](docs/noon.jpg) | ![The table at night, under the moon](docs/night.jpg) |

| Character editor | Phone |
| --- | --- |
| ![Character editor](docs/character.jpg) | <img src="docs/mobile.jpg" alt="The game on a phone" width="260"> |

- Each match starts at noon and runs through sunset, night and dawn, then loops. Players can turn this off.
- Play against friends, bots (easy, medium or hard) or both: the table owner adds bots in the lobby.
- The table owner can turn off the turn timer.
- Every player builds their own character before the game starts.
- Works on desktop and on phones, upright or sideways.
- Available in English, Spanish and Brazilian Portuguese.
- Background music that each player can mute.

## Rules in short

Everyone starts with 30 matchsticks and sees their nine cards before betting. Each round, the player to the dealer's right sets the stake (from 1 up to what the poorest player can pay) and everyone pays the same. With three or more players, the table owner can allow sitting a round out for free. Players then take turns drawing (from the deck or the last discard, which cannot be thrown back in the same turn) and discarding. The first to arrange nine cards into three melds (three of a kind in different suits, or a run of three in one suit) takes the pot. Run out of matchsticks and you are out. A match lasts 10 rounds (the table owner can pick 5, 10, 20 or no limit) and the player with the most matchsticks wins; a tie for first place is settled with extra rounds. The match ends early if only one player is left.

## Run locally

    npm install
    npm run dev      # http://localhost:5173
    npm test

To play against yourself, open `?p=1`, `?p=2`… in separate tabs: each `p` is a different player.

## Deploy to Vercel

    npm i -g vercel
    vercel link
    vercel integration add upstash   # or any Redis that provides REDIS_URL (rediss://…)
    vercel deploy --prod

`REDIS_URL` (or `KV_URL`) is required in production, because function instances do not share memory.
Without it, only the local setup works (state is kept in memory).

Tables clean up after themselves: one is deleted as soon as everyone leaves, 5 minutes after a finished game, after 10 idle minutes mid-game (an hour if the turn timer is off), or after an hour in the lobby.

Once the GitHub repository is connected (`vercel git connect`), every push to `main` deploys to production.

## Where things are

- `shared/cards.ts`: cards, melds and win checking
- `server/engine.ts`: game rules and phases, with no networking
- `server/bot.ts`: how bots decide, using only what a player can see
- `server/store.ts`: Redis (versioned writes + pub/sub) or in-memory store
- `api/ws.ts`: Vercel WebSocket function
- `src/i18n.ts`: every text in the interface, per language
- `src/scene/`: veranda, sea, characters and table
- `rive/beachhouse/`: the beach house, drawn in Rive. After editing, `npm run scene` rebuilds `public/beachhouse.riv` (needs the [Rive CLI](https://rive.app/cli) and `rive login`)

## Credits

Music: "Bossa Antigua" by Kevin MacLeod ([incompetech.com](https://incompetech.com)), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Volume lowered and re-encoded.
