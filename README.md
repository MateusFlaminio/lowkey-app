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

pnpm start
```

## API

<!-- TODO: describe API endpoints and usage -->

## Contributions

Guilherme Gonçalves:
<!-- TODO: add entry for each task done -->

Mateus Flamínio:
<!-- TODO: add entry for each task done -->


## Use of generative AI
<!-- TODO: documentation for the use of generative AI in the project -->