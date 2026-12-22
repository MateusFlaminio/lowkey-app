# LowKey App
A typing trainer that learns your struggles.

**Guilherme Gonçalves - 2022214538**<br>
**Mateus Flamínio  - 2022214881**

## Description

<!-- TODO: project description -->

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

<!-- TODO: describe API endpoints and usage -->

## Contributions

Guilherme Gonçalves:
<!-- TODO: add entry for each task done -->

Mateus Flamínio:
- Database seed script
- Accounts and login endpoints
- API calls through the Electron main process
- App shell and client router
- Login and profile views, protected routes
- Adaptive drills endpoint
- Ghost races: recorded runs, race screen and results
<!-- TODO: add entry for each task done -->


## Use of generative AI
AI tools were used to help with the development of this project (Claude Code and GitHub Copilot). Usage of AI tools was limited to generating code snippets, seeding data, planning, and suggestions, which were then reviewed and adapted by the developers. The authors of this project take full responsibility for the generated content.
