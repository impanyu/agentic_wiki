# The Data layer: indexes over storage

The problem is simple: store the outside world's varied data in our Data layer, in the form that is best to read. The
layer has two tiers, and the storages reference each other.

```
        Users of the Data layer (presentation, agents, readers) — the query language
                                   │
   ┌──────────── Indexes: one per angle of looking ─────────────┐
   │ name/identifier · keyword · meaning (vector) · attributes   │
   │ time · place (spatial) · relations (graph walk) · …         │
   └──────┬──────────────┬──────────────┬──────────────┬────────┘
          ▼              ▼              ▼              ▼
     Relational      Document      Time series      Graph       Files      (Spatial, others)
          └──────── references between them (addresses) ────────┘
```

## Storage (the data itself)

The framework provides every basic kind of storage:

| Storage | Good for | Engine (default) |
|---|---|---|
| Relational | things with fields; tables | Postgres |
| Document | nested or irregular records | Postgres (jsonb) |
| Time series | values over time, sparse or dense | Postgres; a time-series engine when dense |
| Graph | relations between things | Postgres (edges) |
| Spatial | shapes and places | PostGIS |
| Files | files, raw downloads, media | local disk; object storage when large |

- Every stored item has an **address**: storage + key. Items in one storage reference items in another by address. Examples:
  - a row references a file;
  - a document references rows;
  - a series references the entity it measures.
- Storage is the truth. Indexes can always be rebuilt from it.

## Indexes (how data is found)

Each index serves one angle of looking:

- name and identifier;
- keyword;
- meaning (vectors);
- attribute filters;
- time;
- place;
- relations.

Rules:

- An index may cover items in any storage. An index entry points to an address.
- Indexes are updated on every write, through the storage tools, so they never drift. They can be rebuilt from storage at any time.
- Readers and agents ask through the query language. The interpreter picks the indexes, follows the addresses into the storages and returns the data. Nobody needs to know where it lives.

## Tools

Every storage and every index is a set of tools:

- create or change its schema;
- create, read, update and delete;
- query;
- report its size.

Recipes call them as steps. An engine can be swapped behind the same tools.

## The curator's job

The curator designs the whole thing for a project:

- which storages hold what;
- how they reference each other;
- which indexes serve which angles.

Then the curator creates it with the tools, fills it with recipes (Sources layer → tools → storage, indexes follow),
and keeps it current and correct. Each step passes the Auditor before the next one starts.

## Rules the framework enforces

1. **Addresses resolve.** A reference must point to an item that exists. Content no item or index references is cleaned up.
2. **Provenance.** Every value records its source and the recipe run that wrote it.
3. **Budget.** Each project's profile says which storages and indexes are on and how much they may store. Writes beyond it are refused, and the owner is told.

RankWiki's current design, and patterns for other products, are in `planner/rankwiki-data-design.md`.
