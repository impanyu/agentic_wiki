# Autonomous Data Platform

An agent-native data platform. Three parts, each in its own folder:

- `platform/` — the platform itself: layers, classes and objects, the language and its shell, sources and feeds,
  files, search and relations, jobs and messages, users and keys, connections to a user's own accounts, the console,
  and the agent that comes with it. It runs alone, with no library and no agent.
- `sources/` — the source library: sources studied one by one and written in code. It reaches only the platform.
- `classes/` — the class library: classes that come ready-made, with the feeds that fill them from the source library.

This folder holds what starts them together.

    npm install
    npm run build
    PLATFORM_DB_URL=postgres://…  PLATFORM_PORT=8080  npm start

Without `PLATFORM_DB_URL` it runs on a database in memory, to try it out. The first start prints the first
administrator's key once; open `http://localhost:8080/` and enter it.

Set where it is started, as needed: `PLATFORM_FILES_DIR` or `PLATFORM_FILES_BUCKET` (where files are kept),
`PLATFORM_SECRET_KEY` (to keep users' own keys, sealed), `PLATFORM_URL` (its public address, for signing in at
sources), `PLATFORM_AGENTS=on` (agents take work; needs a model resource that serves "think").

    npm test          # the three suites
    npm run typecheck
