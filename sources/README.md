# The source library

Sources studied one by one and written in code, for a platform that installs this library.

Each source has two parts:

- **a specification** (`specs/`): who publishes it, under what licence, how often it changes, what it covers, its
  operations with their parameters and returned fields, worked examples, the pitfalls found while studying it, and a
  live check (one small real call and what it must give);
- **its code** (`providers/`): one function per operation.

The code never makes a request of its own. It is handed an `Http` and uses that. Installed into the platform, the
`Http` is the platform's one door: public addresses only, paced per host as each publisher asks (`paces.ts`), sized,
retried when the source is busy, and with only the key the source names. The few helpers that work deep inside a
source's code (a large file fetched to disk, a question sent as a body, a listing page read to find this month's
file) find the same door through `door.ts`.

## Installing it

```ts
import {install} from '../platform/application';
import {sourceLibrary} from './index';
install({sources: sourceLibrary()});
```

Nothing is written to a platform's database by this. An administrator, or the agent of the way in, brings in the
sources the platform will use:

```
source.library({q: "weather"})          // what the library offers
source.install({ids: ["openmeteo"]})    // bring one here (or {all: true})
source.ask({id: "openmeteo", operation: "forecast", params: {…}})
source.check({id: "openmeteo"})         // is it still as described
```

A few sources hold what belongs to a user — their Stripe account, their Shopify or WooCommerce shop. Their
specification says so (`access.perUser`, and a `base` that may name settings of the account, as in
`https://{shop}.myshopify.com`), the platform asks them only through a connection the user made with their own key
(`connection.connect`), and their code is handed that key under the name the source says, with the connection's
settings (`ToolCtx.settings`). Their tests run against a stand-in door only (`tests/per-user.test.mjs`).

A source says nothing of where its rows go. The data layer writes a `feed` for that: which class, which column is
which field, which column names the object, how often.

## What it needs

The platform (`../platform`), `zod`, and for a few file formats `exceljs`, `jszip` and `yauzl`. Nothing else: the
tests hold it to that.

## Adding a source

Write its specification and its code side by side, add both to `registry.ts` and `providers/index.ts`, and run the
tests: every specification must have its code and every code its specification. A source that needs no code — one
whose operations are plain addresses — is not written here at all: it is made in the platform as a `source` object.
