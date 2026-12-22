# LowKey App
A typing trainer that learns your struggles.

**Guilherme Gonçalves - 2022214538**<br>
**Mateus Flamínio  - 2022214881**

## Description

LowKey is a desktop typing trainer built with Electron, a Node.js server (native `http`) and MongoDB. It records the keys and letter pairs you miss, and builds practice drills from them.

- **Chapters:** fifteen levels, from the home row to longer texts, some of them timed, with up to three stars each
- **Drills:** practice text built from your weakest keys and letter pairs
- **Text packs:** create, share and fork packs in English or Portuguese, where accented letters count as keys
- **Ghost races:** race a replay of your own run or of another writer's
- **Stats:** speed and accuracy over time, keyboard heatmap and most common slips
- **Leaderboards:** weekly, monthly and all time, global or per pack
- **Accounts and preferences:** typewriter sounds, finger hints and background music

![Chapter map](docs/chapters.png)

![Typing test](docs/typing.png)

## Requirements

- Node.js 22.12 or later
- pnpm
- MongoDB (only to run the server locally)

## Running the Electron app

```bash
cd client
pnpm install   # only needed the first time

pnpm start
```

By default, the app connects to a server at `http://10.17.0.223:3000`, inside the department's network. Set the `SERVER_URL` environment variable to use another server.

```bash
# macOS and Linux
SERVER_URL=http://localhost:3000 pnpm start

# Windows (PowerShell)
$env:SERVER_URL="http://localhost:3000"; pnpm start

# Windows (Command Prompt)
set SERVER_URL=http://localhost:3000&& pnpm start
```

## Running MongoDB and the server locally

1. Start MongoDB:
```bash
mongod --port 6000 --dbpath ./data
```

`--dbpath` is optional, but recommended to avoid polluting your system's default database path. Make sure to create the folder where you want to store the database before running the command.
`--port` is also optional and can be changed to any port you want.

2. In another terminal, set up and start the server:
```bash
cd server
cp .env.example .env # edit the .env file if needed
pnpm install         # only needed the first time
pnpm seed            # adds the demo data, creates db and collections if they don't exist

pnpm start
```

The seed script creates the users `demo` and `ana` (password `lowkey123` for both, or `SEED_PASSWORD` if set in `.env`), with English and Portuguese text packs.

## API

The live server is at <http://10.17.0.223:3000>, reachable from inside the department's network ([health check](http://10.17.0.223:3000/api/health)).

Request and response bodies are JSON. Register or log in to get a token, and send it as `Authorization: Bearer <token>` on every endpoint with "Yes" in the Auth column. Errors are returned as `{ "error": "message" }`.

| Method | Endpoint | Auth | Description |
| --- | --- | :---: | --- |
| GET | `/api/health` | No | Check that the server is up |
| POST | `/api/auth/register` | No | Create an account from `{ name, username, password }`, returns `{ token, user }` |
| POST | `/api/auth/login` | No | Log in with `{ username, password }`, returns `{ token, user }` |
| POST | `/api/auth/logout` | Yes | End the current session |
| GET | `/api/auth/me` | Yes | The logged in user |
| GET | `/api/packs` | Yes | Public packs and your own |
| POST | `/api/packs` | Yes | Create a pack from `{ name, language, isPublic, texts }`, where `language` is `en` or `pt` and `texts` is a list of strings |
| GET | `/api/packs/:id` | Yes | A pack and its texts |
| PUT | `/api/packs/:id` | Yes | Edit one of your packs, same body as create |
| DELETE | `/api/packs/:id` | Yes | Delete one of your packs |
| POST | `/api/packs/:id/fork` | Yes | Copy a pack into a private one of your own |
| GET | `/api/texts?pack=&mode=` | Yes | A text from a pack: `mode` is `text` (default) or `words` (random words) |
| GET | `/api/texts/level?level=` | Yes | The text of an unlocked level |
| GET | `/api/levels` | Yes | All levels, with your progress on each |
| POST | `/api/results` | Yes | Save a test (see below) |
| GET | `/api/results/summary` | Yes | Your totals, stars and day streak |
| GET | `/api/results/:id` | Yes | One of your results |
| GET | `/api/drills?language=` | Yes | A practice text built from your weakest keys and pairs |
| GET | `/api/keystats?limit=` | Yes | Your most missed keys, letter pairs and slips (`limit` 1 to 50, default 5) |
| GET | `/api/stats?range=&timeZone=` | Yes | Progress data for the stats page: `range` is `week` (default) or `all` |
| GET | `/api/leaderboard?range=&page=&timeZone=&pack=` | Yes | Ranking by best run: `range` is `week` (default), `month` or `all`, `pack` is optional |
| GET | `/api/leaderboard/packs` | Yes | The most raced packs, to pick a leaderboard |
| GET | `/api/races?level=` or `?pack=` | Yes | The default run to race on a level or pack |
| GET | `/api/races/:id` | Yes | A recorded run and the other runs on the same text |

The body of `POST /api/results` takes:

- `durationMs`, `keystrokes`, `mistakes`, `correctChars`: whole numbers, from which the server computes WPM and accuracy
- `level`, or `pack` with an optional `mode`: where the text came from
- `keyStats` (optional): `{ keys, pairs, slips }`, the hits and misses of the test
- `replay` and `text` (optional): the keystrokes with their timings and the text typed, so the run can be raced
- `ghostId` (optional): the run that was raced against

## Contributions

Guilherme Gonçalves:
- Typing test screen, typewriter and on-screen keyboard
- Text pack browsing and texts endpoint
- Saving results, level goals and completion
- Chapter map and timed levels
- Profile page and preferences
- Per-key stats
- Stats page
- Leaderboards, global and per pack
- Animations, sounds and music

Mateus Flamínio:
- Database seed script
- Accounts and login endpoints
- API calls through the Electron main process
- App shell and client router
- Login and profile views, protected routes
- Adaptive drills endpoint
- Drill mode in the app
- Portuguese keyboard and accented letter input
- Pack creation, editing, forking and search
- Result page and history URLs
- Ghost races: recorded runs, race screen and results


## Use of generative AI
AI tools were used to help with the development of this project (Claude Code and GitHub Copilot). Usage of AI tools was limited to generating code snippets, seeding data, planning, and suggestions, which were then reviewed and adapted by the developers. The authors of this project take full responsibility for the generated content.
