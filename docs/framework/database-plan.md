# The database plan: how the Data layer stores everything

This plan covers the whole store of a project: every kind of storage (paradigm) and every schema. It also covers how
they reference each other, and how one query reaches all of them. The class directory and class templates are one
part of it.

Like the site map, the plan is data, initialized completely and top-down. The curator owns it, the Auditor checks it,
and the manager sees its gaps.

## 0. General framework, per-project configuration

The framework supports every paradigm in full, big data included: rasters, large files, very large series, dedicated
engines. A project only chooses what it switches on and how much it may store. Nothing in the framework assumes small
data.

- **Store adapters.** Each paradigm is reached through one adapter contract: write, read, query, delete, size, describe.
  - The relational, series, graph, document, vector, keyword and spatial adapters have a default engine: Postgres with pgvector and PostGIS.
  - The file adapter defaults to local disk.
  - Another engine plugs in behind the same contract, with no change for callers. Examples: object storage for files, a column store for huge series, a graph or search engine, a raster store.
- **Project profile.** Each project declares:
  - its stores and engines;
  - its namespace;
  - its budget: total, per store, and per raw item;
  - its retention: how long raw items are kept, and fingerprint or full copy;
  - which paradigms are switched on.

  Agents and recipes read the profile. A write beyond the budget is refused with the reason, and the owner is told.
- **Raw zone policy is a parameter.** Keep everything, keep up to N MB, or keep fingerprints only. Lineage works in every case, because a fingerprint keeps the source, parameters and checksum.

### RankWiki's profile (decided 2026-11-29)

RankWiki is about rankings, so it switches on small data only. The server disk is shared and 85% full.

- **Raw zone.** Items up to 5 MB are kept. A larger item is kept until its curated values are verified, then only its fingerprint remains.
- **Rasters.** Off. No satellite scenes, elevation grids or land cover. Values derived from them come in as ordinary measures from sources that publish them.
- **Spatial.** Off for now. Later: simplified vector shapes for places, for maps.
- **Files.** Referenced by source address. A file is stored only when it is small and a page needs it.
- **Size watch.** Each store's size is watched. Growth beyond the budget goes to the owner, never solved by deleting curated data.

## 1. The storage paradigms: what each holds, where it lives today, what is missing

| Paradigm | Holds | Today | Missing |
|---|---|---|---|
| **Relational** | Entities (name, identifiers, attributes); the class directory and templates; rankings and their members; recipes; source profiles | Postgres: `entities`, `entity_types`, `rankings`, `ranking_members`, `recipes`, `source_profiles` | Datasets kept as tables (they are files today) |
| **Time series** | Measured values: value, unit, period, source | Postgres: `observations`, `metrics` | Partitioning by period once volume requires it |
| **Knowledge graph** | Relations between entities (member of, located in, made by); external identifiers | Postgres: `relations`, `entities.ids` | Relations to non-entities (documents, files, datasets) |
| **Documents / knowledge base** | Knowledge articles; their versions and links; notes on papers and sources; future: laws, manuals, reports as text | SQLite page database: `pages`, `page_versions`, `page_revisions`, `internal_links`, `page_aliases`, `paper_notes`, `source_notes` | Links from articles to the entities they are about; passages for search; documents that are not pages |
| **Files** | Raw tables a source returned; downloaded files; page files; images | File storage (`FILES`): `datasets/…`, `sources/…`, page files | Raw datasets expire after 24 hours (the raw zone is not kept); no catalog of files |
| **Vector index** | Meaning of entities, topics, rankings, ranking passages | pgvector (HNSW) on `entities`, `topics`, `rankings`, `ranking_vectors` | Articles, document passages, datasets, files |
| **Keyword index** | Full-text search over entities, other sites' pages, the data map | Postgres full text on `entities.tsv`, `site_pages.tsv`, `source_index` | Articles, documents, datasets — one index over everything |
| **Spatial** | Boundaries, points, tracks, raster scenes | None of our own (ArcGIS, Earth Engine outside) | Shapes for places; raster as files with a footprint |
| **Precomputed** | What readers get: page data, rendered caches | Postgres: `page_data`; `extract_cache` | — |
| **Operations** (not project data) | Work queue, model jobs, checks, issues, usage | Postgres: `work_tasks`, `llm_jobs`, `checks`, `issues`; SQLite: agent state | Kept apart from the data plan |

So there are three physical stores today:

- Postgres: relational, series, graph, vectors and keyword index;
- SQLite: knowledge articles;
- file storage: files.

Each paradigm is a logical store. It moves to a dedicated engine only when measured load requires it. The catalog and
the interpreters hide where data lives, so moving a store changes no caller.

## 2. One catalog over all paradigms

The catalog lists everything the project stores, by domain. Domains are the top division and the unit of ownership,
priority and coverage. Examples: places, economy and society, people, organizations, products, works and media,
sports, nature and science, technology, health, transport.

Every catalog entry is one of these kinds:

| Entry kind | Example | Template describes | Primary store |
|---|---|---|---|
| Class | country, lake, smartphone | fields (section 3) | relational + series + graph |
| Dataset | ILO unemployment by sex and age | columns: meaning, unit, dimensions | files (raw) → relational table (curated) |
| Document set | knowledge articles, laws, manuals | parts of a document; which entities it is about | documents |
| File set | satellite scenes, annual reports, product images | format, coverage (place, time), what a file shows | files |
| Shape set | country boundaries, river courses | geometry type, accuracy, period | spatial |
| Ranking / view | "largest lakes", a composite index | criteria, members' class, filters | relational (derived) |

Every entry states these things:

- what it is;
- its template;
- its stores;
- its sources;
- its recipe and refresh schedule;
- its quality status;
- its links to other entries.

## 3. Fields say where they live

| Field kind | Store |
|---|---|
| measure | series (value, unit, period, source) |
| attribute | relational (the entity's row) |
| relation | graph |
| text | documents |
| file | files, plus its own catalog entry |
| shape | spatial |
| identifier | graph (external identifiers) |

Template line:

`key|kind|unit|order|aspect|store`

If the store column is empty, the default for the field kind applies.

## 4. The main database is the entry point; other stores serve it

The stores are not peers. The **main database** holds the project's entries and is where every lookup starts. Its own
indexes are enough to find anything:

- keyword (full text);
- meaning (vectors);
- identifiers;
- attributes;
- periods.

All other storage serves the main database.

- **Every entry lives in the main database.** This covers entities, measured values, relations, rankings, and the records of articles, documents, datasets and files. A record holds what is needed to find and use the item:
  - title;
  - description;
  - kind;
  - what it is about;
  - period and place;
  - size, checksum and retrieval time;
  - its text vector;
  - **a reference to where the content is.**
- **A reference points to one of three places:**
  1. inside the main database itself (small content: attributes, values, short texts);
  2. a store of the Data layer: local file storage for files, raw tables and article bodies when large, plus any engine a project's profile adds;
  3. an external address: the source's own URL, for content not kept (RankWiki's large files, images).
- **No separate global index.** Search runs on the main database's own indexes over its entries. A store only answers "give me the content at this reference".
- **Links between entries** are rows in the main database:
  - relations among entities (the graph);
  - and `(from, relation, to)` for the rest. Examples: an article is about an entity; an entity has a file; a value comes from a dataset.
- **References are checked.** A local reference must exist. An external one is rechecked on a schedule; when it breaks, the fingerprint (source, parameters, checksum) says how to fetch it again.
- **Lineage.** Every curated or derived entry links to the raw entry it came from and the recipe that made it. Any number on a page traces back to the source's own data.

## 5. Zones: how far data has been processed

| Zone | Holds | Written by | Kept |
|---|---|---|---|
| Raw | Tables, files, texts as the source returned them; never edited | Sources layer | Small items always. Large items until the next verified version. Raw datasets are no longer temporary. |
| Curated | Data fitted to the plan, in its stores | Curator's recipes | Always, with history |
| Derived | Composites, aggregates, rankings, vectors | Curator's recipes | Recomputed when inputs change |
| Published | Page data | Presentation layer | Rebuilt |

## 6. Shared dimensions

| Dimension | Standard |
|---|---|
| Time | period notation (year, quarter, month, day, range); "latest" per entity |
| Place | ISO 3166 countries and subdivisions, Wikidata/GeoNames for cities, continents; aggregates ("World", "High income") kept apart |
| Units | one registry: canonical unit per quantity, conversions, physical bounds |
| Currency | ISO 4217, with the conversion year |
| Categories | fixed value lists in templates; shared lists such as sex, age groups, ISIC, HS |

Recipes map a source's codes to these on the way from raw to curated. A value that cannot be mapped is not curated.

## 7. Namespaces

- Each project has its own namespace in every store.
- The raw zone of public sources is shared by all projects: the same file is fetched once.
- Operations data (queues, jobs, checks) is kept apart from project data.

## 8. Lifecycle and quality

- **Refresh:** schedules follow the sources' rhythm.
- **History:** measures keep every period. Attributes keep their previous value and when it changed. Articles keep versions.
- **Retirement:** a retired or merged item points to its successor. Nothing that is referenced is deleted.
- **Quality:** each entry is audited until it passes. Checks cover completeness, bounds, sources agreeing, membership, links and lineage. Status shows in the catalog.

## 9. Who writes where

| Role | Writes |
|---|---|
| Source maintainer | source configurations, the data map; the raw zone (through source requests) |
| Curator | the plan (catalog, templates, stores, links); curated and derived zones (through recipes) |
| Editor | published zone and knowledge articles; reads everything through the data query |
| Auditor | quality status, issues |
| Manager | priorities, assignments |

## 10. One query over all of it

The data query (`find, fields, where, period, sort, limit, related, like`) reaches every paradigm:

- `find` may name a class, a dataset, a document set, a file set or a ranking.
- `fields` of kind file, text or shape return references (addresses on our servers).
- `related` follows the graph and the links table.
- `like` searches by meaning.
- `search` (added) searches the main database's entries by keyword.
- File, text and shape fields come back as references. The asker reads the content through the reference only when needed.

## 11. Getting there (in order)

1. Keep the raw zone within the size budget (the project profile, section 0): small items permanent, large ones as a fingerprint after curation. All of them become catalog items, not 24-hour scratch.
2. Give every stored item a record in the main database, with a reference to its content (local store or external address), plus the links rows. Backfill from what exists: articles, source files, raw datasets.
3. Link knowledge articles to their entities. Split articles into passages with vectors.
4. Turn the class directory into the catalog: domains, the entry kinds above, stores per field. Fill stores for the current templates by field kind.
5. Add the shared dimension registries: units (exists in code; move to data), places, periods, categories.
6. (Later) PostGIS and simplified place shapes.
7. Extend both interpreters to the new entry kinds, the links and references.
8. Initialize the plan top-down for the project. It is complete when the Auditor accepts it and every entry has:
   - a template;
   - a store for each field;
   - sources, or a recorded "no source";
   - a recipe and a schedule.
