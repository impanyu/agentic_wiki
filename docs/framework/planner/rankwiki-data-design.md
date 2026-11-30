# RankWiki data design (the curator's working design; patterns for other products)

This is the schema design of a project's data. It is an extended schema: it spans several kinds of database (relational,
time series, graph, vectors, full text, spatial) and file storage. It is designed as one whole, so that:

- all information is stored where it fits;
- every common question has a fast path;
- the parts stay consistent.

The class directory and templates (the plan of *what* is known about each kind of thing) are one part of it.

## 0. Who designs a project's database: the curator, through the framework

This document is the framework's design. It is not a design made by hand for one project. Every project's database is
designed and kept up by the **curator** (the Data layer's agent) using it. RankWiki is the first project designed this way.

**Fixed by the framework** (code, the same for every project):

- the physical core: the tables of section 3, the field kinds of section 4, the reference format, the store adapters, the integrity rules of section 7;
- the principles of section 1, which are the curator's guidance;
- the checks the Auditor runs on a design.

**Decided by the curator, as data** (configuration, no code, no table definitions):

| Decision | Where it lives |
|---|---|
| Domains and the class tree | `domains`, `entity_types` |
| Each class's fields: kind, unit, order, allowed values, where content goes | `fields` |
| Shared dimensions | which units, code lists and place levels the project uses |
| Questions the project must answer fast (from the site map and readers' searches) | the framework derives index requests from them, e.g. an index on an attribute often filtered |
| Which stores and engines are on, within the project profile | profile |
| Retention of raw data, within the budget | profile |
| Changes over time: new fields, split or merged classes, retired measures | plan rows with their successor; values move by recipe, nothing is dropped |

**The curator's job runs from design to delivery.** It designs the schema across all stores, implements it (the
schema tools create the storage), fills it (recipes take data from the Raw data layer and write it through the store
tools), and keeps it current and correct. The source maintainer supplies the sources, and the curator never writes
code. Each stage passes the Auditor before the next starts: design, then storage, then data.

**How it runs** (work queue kinds; the curator's pool):

| Kind | When | Output |
|---|---|---|
| `data_design` | a project starts, or a domain is added | the plan for a domain: classes, fields, dimensions, question list, profile choices |
| `class_spec` (exists) | per class, top-down | template with field kinds and stores |
| `design_change` | a field, class or store must change (audit finding, new reader demand, a source offering new data) | the change, with how existing data moves |
| `design_tuning` | weekly, from slow queries, sizes and store growth | index requests, hot/cold moves, partitioning, budget warnings |
| design audit (Auditor) | after each of the above | pass, or issues routed back to the curator |

The Auditor checks a design before it is accepted:

- every field has a kind and a store allowed by the profile;
- every frequent question has an index path;
- dimensions are shared, not copied;
- no class duplicates another;
- the budget holds.

The manager sees designs waiting and gaps. I (the platform) only change the fixed part when a pattern of findings
shows the framework is missing something.

## The products it must serve (AI Soup)

The design is checked against every product planned on aisoup.net. RankWiki is Entity Wiki.

| Product | Main things | What it needs beyond entities with values |
|---|---|---|
| Entity Wiki (RankWiki) | entities, attributes, relations | measures over time, rankings |
| Event Wiki | happenings, participants, places, connections | **events**: a time span, a place, participants with roles, causes and consequences |
| Geo Wiki | places, buildings, roads, features | **geometry** at scale (millions of features), spatial queries, map tiles |
| Niche Wiki | market segments, needs, opportunities | derived scores, **evidence**: passages from posts and reviews linked to a need |
| Video Wiki | videos and segments across platforms | **media** referenced on its platform, **segments** (time ranges) with transcripts and vectors, recomposition |
| Course Wiki | courses, concepts, learning materials | **documents** split into parts, a concept graph (prerequisites), materials |
| Trading Wiki | stock events, price movements | **dense time series** (daily to tick prices, billions of points), events aligned to them |
| Device Wiki | devices, interfaces, specifications, procedures | specifications as fields, manuals as documents, **procedures** as ordered steps |

Five general constructs cover all of them. They are added to the core once, not per product.

1. **Events are entities of event classes.** An event has:
   - a time span (start, end, precision);
   - a place (a relation to a place entity, or a geometry);
   - participants: relations with a role qualifier, e.g. "acquirer", "speaker", "affected".

   Causes and consequences are relations between events. Any number of participants is supported through the event itself, with no special tables. Serves Event Wiki and Trading Wiki.
2. **Parts with anchors.** A segment of a video, a section of a course, a step of a procedure, a passage of a review or a page of a manual is an entity of its own. It has:
   - a `part_of` relation to its whole;
   - an order;
   - an **anchor**: where it is inside the whole's content.

   The anchor is a selector on the reference: a time range for media, a character or page range for text, a region for images.

   A part has its own fields: transcript, summary, vectors, the concepts it teaches, the needs it shows. So search finds the exact minute of a video or the exact step of a manual. Serves Video, Course, Device and Niche Wiki.
3. **References carry a selector.** A reference looks like:

   `{store | external, key or url, selector?, mime, bytes, checksum}`

   Content stays where it is (a platform video, a publisher's PDF), and we keep only the reference and our derived fields. Serves Video Wiki under any budget.
4. **Dense series is a store of its own.** Measures with many points per entity (prices, sensor readings) go to the dense-series store through its adapter: a time-series or column engine, partitioned by time. Ordinary measures (a yearly value) stay in `observations`. The field kind `measure` gets a density, `sparse` or `dense`, which picks the store. Serves Trading Wiki.
5. **Geometry is a field kind backed by the spatial store.** Features (buildings, roads) are entities with a `shape` field. The spatial store is PostGIS, with simplified levels and tiles for maps. A project with millions of features switches it on in its profile. Serves Geo Wiki, and maps everywhere.

Everything else is shared by all products:

- the class tree and templates;
- identifiers;
- relations;
- vectors;
- lineage;
- the query language;
- the curator's tasks;
- the Auditor's checks.

## 1. Principles

1. **One system of record.** The main database holds the project's information and is the only entry point. Other
   stores hold content it references (files, long texts, shapes) and serve it. They are never consulted to find
   something. A serving store may keep its own index for its own work, separate from the main database.
2. **Designed from the questions.** Every frequent question (look up, list, filter, rank, compare over time, follow
   relations, find similar, trace a number to its source) has an index path (section 6). Nothing frequent scans.
3. **Facts and dimensions.** Measured values form one long fact table: entity × measure × period × source. Time,
   place, unit, currency and category are shared dimensions. One table therefore serves every class (countries and
   smartphones alike), and values from different sources line up.
4. **Two time axes.** A value has the period it describes and the time we recorded it. History is never overwritten.
   A new reading is a new row, and "latest" is a query, not an update.
5. **Write model and read model.** The core is normalized and written by recipes. What readers get (page data,
   ranking tables) is precomputed from it, may be rebuilt at any time, and is never edited by hand.
6. **Raw is immutable.** What a source returned is kept as it came, within the project's budget, or as a
   fingerprint. Curated values point to it.
7. **Hot and cold apart.** Columns read on every request are kept narrow. Bulky or rarely read data (vectors, caches,
   long texts) live in side tables or serving stores, so the hot tables stay small in memory.

## 2. The conceptual model

```
Domain ─┬─ Class (tree) ── Template: Field definitions (measure | attribute | relation | identifier | text | file | shape)
        │       │
        │    Entity ──┬── Identifier (scheme, value)                ← joins with the outside world
        │       │     ├── Attribute value (current + history)
        │       │     ├── Observation (measure, period, value, unit, source) ──→ Recipe run (lineage)
        │       │     ├── Relation (predicate) ──→ Entity            ← the knowledge graph
        │       │     ├── Content reference (text | file | shape) ──→ serving store or external address
        │       │     └── Vector (meaning)
        │       └── Ranking (class, criterion, scope) ── Members (derived)
        └─ Article (knowledge text) ── about ──→ Entity / Class / Domain
Shared dimensions: Period · Place · Unit · Currency · Category lists
Lineage: Source ── Profile ── Recipe ── Run (references to what it fetched)
```

## 3. The main database (Postgres), area by area

The tables are grouped by area. Today they share one schema; the areas become Postgres schemas when moved.
"(new)" marks a table that does not exist yet.

### Plan — what the project knows about each kind of thing
| Table | Holds | Key |
|---|---|---|
| `domains` (new) | top divisions: owner, demand, coverage | slug |
| `entity_types` | the class tree, label, definition, parent, template, demand, status | type |
| `metrics` | measure definitions: label, unit, order, methodology, derived formula, version | key, version |
| `fields` (new; today inside the template) | every field of a class: kind, unit, order, aspect, allowed values, where its content goes | type, key |

### Core — the information itself
| Table | Holds | Key |
|---|---|---|
| `entities` | identity: class (plus also-types), name, aliases, description, attributes (current values, JSON indexed) | id (uuid) |
| `entity_ids` (new; today `entities.ids`) | external identifiers: Wikidata, ISO, registry numbers… | scheme, value → entity |
| `observations` | measured values: entity, measure, period, value, source, recorded at | entity, measure, period, source |
| `attribute_history` (new) | previous attribute values and when they changed | entity, field, until |
| `relations` | the graph: subject, predicate, object, period, qualifiers, source | subject, predicate, object, period |
| `contents` (new) | references from an entity's text, file or shape fields: store, key or URL, type, size, checksum, retrieved | entity, field, position |
| `articles` (new; today in the SQLite page database) | knowledge articles: title, summary, language, body (inline, or a reference when large), version | id |
| `article_about` (new; today `internal_links`) | which entities, classes or domains an article is about | article, target |

### Dimensions — shared reference data
| Table | Holds |
|---|---|
| `units` (new; today in code) | canonical unit per quantity, conversions, physical bounds |
| `places` | not a separate table: places are entities of place classes, joined by ISO and Wikidata identifiers; aggregates ("World", "High income") are a class of their own |
| `periods` | notation rules only (year, quarter, month, day, range); stored as text, sortable |
| `code_lists` (new) | shared category lists: sex, age groups, ISIC, HS, currencies |

### Derived — computed from the core
| Table | Holds |
|---|---|
| `rankings`, `ranking_members` | rankings: class, criterion, scope; their members |
| derived measures | composite indices are measures of kind "derived", stored as observations with their formula in `metrics` |
| `entity_vectors` (new; today a column of `entities`) | meaning vectors of entities, articles and article passages |
| `ranking_vectors` | ranking passages for search |

### Read model — what readers get
| Table | Holds |
|---|---|
| `page_data` | precomputed page payloads, rebuilt when their inputs change |
| latest-values cache | the newest value per entity and measure, for ranking tables (today inside `entities`; moves to its own table) |

### Lineage — where data comes from
| Table | Holds |
|---|---|
| `source_registry`, `source_profiles`, `source_index` | sources, how to use them, the data map |
| `recipes` | how a class's data is produced |
| `recipe_runs` (new) | every run, with references to what it fetched: a key in the file store (when kept) or a fingerprint (source, operation, parameters, checksum, size, time) |

An observation records its source and the run that wrote it, and through the run reaches the raw table it came from.
Raw files get no records of their own: they are reached through the run that fetched them.

### Operations — not project data
Work queue, model jobs, checks, issues, usage, translations cache. They live in the same database for convenience but
are never part of the data plan or its budget.

## 4. Field kinds and where the value goes

| Field kind | Stored in | Notes |
|---|---|---|
| measure | `observations` (sparse) or the dense-series store (dense) | numeric, with unit, period, source; comparable and rankable |
| attribute | `entities.attributes` (current), `attribute_history` | values from the template's allowed list where one exists |
| relation | `relations` | the object is another entity; the predicate comes from the template |
| identifier | `entity_ids` | unique per scheme |
| text | inline when short; else `contents` → text in the file store | |
| file | `contents` → the file store, or an external URL (per the project profile) | |
| shape | `contents` → the spatial store (PostGIS) when switched on | |
| part | an entity with `part_of` its whole, an order and an anchor (selector on the whole's content) | segments, sections, steps, passages |
| event span | start, end, precision on an event entity; participants as relations with a role | |

**A reference** in `contents` has this form:

`{store: files | spatial | external, key or url, mime, bytes, checksum, retrieved_at}`

- The entity → field → reference row is the only way to reach content.
- Content that no row references any more is removed.

## 5. Serving stores

| Store | Layout | Its own index (separate from the main database) |
|---|---|---|
| **File store** (local disk; object storage when a project needs it) | Content-addressed: `<project>/<first two hex of checksum>/<checksum>`. A file is stored once however often it is referenced. Raw tables are kept compressed. | path, type, size, checksum, time, reference count: for direct lookup, duplicates, size against budget, cleanup |
| **Spatial** (PostGIS in the same Postgres; off for RankWiki) | shapes keyed by entity and period, simplified levels for maps | spatial index (GiST) on geometry |
| **Others** a project adds (column store, raster store, search engine…) | behind the store adapter contract | their own |

Vectors and full text are not serving stores. They are indexes of the main database (pgvector, Postgres full text),
because they are how entries are found.

## 6. Questions and their index paths

| Question | Path |
|---|---|
| find a thing by name or alias | `entities.name_keys` (GIN), full text `entities.tsv` |
| find by external identifier | `entity_ids` unique (scheme, value) |
| members of a class with conditions | `entities(type)`, `also_types` (GIN), `attributes` (GIN) |
| rank a class by a measure (latest) | latest-values cache; `observations(metric, entity, period desc)` |
| one entity's history of a measure | `observations` primary key (entity, metric, period) |
| a measure across entities for one period | `observations(metric, period)` |
| what an entity is related to, both directions | `relations` primary key (subject, predicate), `relations(object, predicate)` |
| similar things / search by meaning | HNSW on `entity_vectors`, `ranking_vectors` |
| articles about a thing; text search in articles | `article_about(target)`; full text on article title and passages |
| where a number came from | `observations` (source, run) → `recipe_runs` → raw table reference |
| an entity's files and texts | `contents(entity, field)` |
| which sources offer a field | `source_index` full text; profiles by class |

## 7. Integrity

- **Inside the main database:** foreign keys; unique identifiers per scheme; one value per (entity, measure, period, source).
- **Physical bounds and declared ranges** are checked on write. Impossible values are refused.
- **Write order** across stores:
  1. store the content first;
  2. then write the reference;
  3. clean up later.

  A reference never points to nothing. Orphan content is only ever garbage, and cleanup removes it.
- **References are checked on a schedule.** A broken local one is an error. A broken external one is fetched again from its fingerprint, or reported.
- **Retirement:** merged or retired entities, classes and measures point to their successor (`entity_redirects`, `retiredInto`). Nothing referenced is deleted.

## 8. Volume and physical layout (RankWiki today)

| Item | Size |
|---|---|
| Main database total | 35 GB |
| `entities` | 1.7 million rows, **23 GB** |
| `observations` | 5.6 million rows, 2.6 GB |
| `page_data` | 4.8 GB |
| `translations` | 2.0 GB |
| `ranking_vectors` | 0.9 GB |
| `relations` | 0.36 million rows |

- **`entities` is too large per row: about 13 KB.** It carries the vector, the latest-values cache and wide attribute JSON in the hot table. Moving vectors and the latest-values cache to their own tables (principle 7) makes the table that every lookup touches several times smaller.
- **`observations` stays one table.** Once it passes roughly 100 million rows, it is partitioned by measure group.
- **Other projects** may put any store on a dedicated engine behind its adapter (section 9). Nothing above changes for callers.

## 9. Per-project configuration

The framework supports every paradigm in full, big data included: rasters, large files, very large series, dedicated
engines. A project's profile chooses:

- its stores and engines (each behind one adapter contract: write, read, query, delete, size, describe);
- its namespace;
- its budget: total, per store, per raw item;
- its raw retention: everything, up to N MB, or fingerprints only;
- which field kinds are on.

A write beyond the budget is refused with the reason, and the owner is told.

**RankWiki's profile (2026-11-29).** RankWiki is about rankings, so it switches on small data only. The server disk is
85% full.

- Raw items up to 5 MB are kept. Larger ones are kept until their values are verified, then only as a fingerprint.
- Rasters are off.
- Spatial is off for now (later: simplified place shapes).
- Files are referenced by source URL unless small and needed by a page.
- Growth beyond budget goes to the owner, never solved by deleting curated data.

## 10. Zones, roles, lifecycle

**Zones:**

| Zone | Where it lives |
|---|---|
| raw | the file store, referenced by `recipe_runs` |
| curated | the core area |
| derived | the derived area |
| published | the read model |

**Who writes what:**

| Role | Writes |
|---|---|
| Source maintainer | lineage area (sources, profiles, data map); raw tables enter the file store through source requests |
| Curator | plan area; core and derived areas, through recipes |
| Editor | articles; pages are built from the read model |
| Auditor | quality status of classes and entries |

**Refresh** follows the sources' rhythm. Each class is audited until it passes on these points:

- completeness;
- bounds;
- agreement between sources;
- membership;
- references;
- lineage.

## 11. Building the framework part, then letting the curator design RankWiki (in order)

1. The content-addressed file store within the budget, and `recipe_runs` referencing what each run fetched; observations record their run. This ends the 24-hour expiry of raw tables.
2. `contents` for text, file and shape fields, with reference counting and cleanup.
3. Hot and cold split of `entities`: `entity_vectors` and the latest-values cache move to their own tables.
4. `entity_ids` out of `entities.ids`; `attribute_history`.
5. `fields` out of the template JSON; `domains` above the class tree; `units` and `code_lists` as data.
6. Articles into the main database (`articles`, `article_about`, passages with vectors) from the SQLite page database.
7. Both interpreters over the new tables; `data_query` returns references for text, file and shape fields.
8. The curator's kinds (`data_design`, `design_change`, `design_tuning`) and the Auditor's design checks; the curator then reviews and completes RankWiki's design domain by domain, using the tables above.
9. (When a project needs it) PostGIS and other engines behind adapters.
