# The Data layer: base databases as tools

The problem is simple: store the outside world's varied data in our Data layer, in the form that is best to read. The
framework provides every basic kind of database as a set of tools. The curator designs the schema on them and fills
them with recipes.

## The base databases

| Database | Good for | Engine (default) |
|---|---|---|
| Relational | things with fields; tables | Postgres |
| Document | nested or irregular records (JSON) | Postgres (jsonb) |
| Time series | values over time, sparse or dense | Postgres; a time-series engine when dense |
| Graph | relations between things | Postgres (edges) |
| Vector | search by meaning | pgvector |
| Full text | search by words | Postgres full text |
| Spatial | shapes, places, nearness | PostGIS |
| File storage | files, raw downloads, media | local disk; object storage when large |

Each one has the same set of tools:

- create or change its schema (tables, collections, indexes);
- create, read, update and delete;
- query;
- report its size.

Recipes can call them as steps. An engine can be swapped behind the same tools without callers noticing.

## The curator's job

1. Design the schema across these databases for the project: what goes where, and how the parts reference each other.
2. Create it with the schema tools.
3. Fill it with recipes: data from the Sources layer, through the tools, into the databases.
4. Keep it current, correct and evolving.

Each step passes the Auditor before the next one starts.

## Three rules the framework enforces

1. **One entry point.** The main database holds the project's entries and their indexes. Other stores hold content that entries reference: files, long texts, shapes, dense series. Unreferenced content is cleaned up.
2. **Provenance.** Every value records its source and the recipe run that wrote it.
3. **Budget.** Each project's profile says which databases are on and how much they may store. Writes beyond it are refused, and the owner is told.

Everything else is the curator's design. For RankWiki's current design, and patterns for other products (events, parts
of media and documents, dense series, geometry), see `planner/rankwiki-data-design.md`.
