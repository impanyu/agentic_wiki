# Autonomous Data Platform

An agent-native data platform. It runs on its own; an application is what is written on it.

- **Layers** — the way in and the way out (`io_in`, `io_out`), the data layer (`data`), the refinery (`refine`), the auditor (`audit`) and the manager (`work`). A layer writes its own classes. The way in, the way out and the refinery reach each other only through the data layer; every layer may read the auditor's and the manager's.
- **Classes and objects** — everything is an object of a class; every class, the platform's own included, is a row of one table. Every write names its reason and leaves a change record; an object, a class or everything one task did can be taken back.
- **The language** — the one way to talk to the platform, for a person, a program or an agent: define classes with fields and methods, make and change objects, write jobs. Nothing of any host language exists in it: no files, no network, no imports — only the methods of classes.
- **Jobs and messages** — a job is a stored script started by a timer, a message or by hand; every change to an object sends a message.
- **Users and keys** — a user has a role (admin, a layer, or member); a key proves who is calling.

With no agent it is a data management system a person runs through the shell. An agent is one more user of the same shell.

## Run it

```
npm install
npm run build
PLATFORM_DB_URL=postgres://… PLATFORM_PORT=8080 npm start
```

Without `PLATFORM_DB_URL` it runs on a database in memory. The first start prints the first administrator's key, once.

```
POST /run    {"source": "…", "args": {…}}      a text in the platform's language
POST /call   {"method": "city.list", "args": {…}}
GET  /classes[?name=city]
GET  /health
```

each with `Authorization: Bearer <key>`.

## Three ways in, one set of rights

- **The console** (`GET /`) — a page for people: a shell to write and run the language, and forms for the same things (define a class, make and change objects, see their history and put a version back; write, run, pause and delete jobs; watch the queues, messages and change records, undo a piece of work; add users, give and take back keys). Every form shows the line of the language it runs.
- **The shell** (`POST /run`) — a text in the language, for a person or a program.
- **The API** (`POST /call`, `GET /classes`, `GET /me`) — one method at a time.

All three run as the user whose key is given, through the same check: an administrator works in every layer and alone manages users and keys; a layer's user writes that layer; a member reads what it may.

## An application

An application installs what the language cannot do for itself (`application.ts`): native classes whose objects live in its own tables, native operations, the jobs it brings. Everything else it writes in the language. The platform never reads an application's files.
