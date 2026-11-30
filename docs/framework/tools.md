# Tools by layer — the framework's toolkit

Every layer offers a toolkit; the layer above works by calling it. Agents never write free code: a role's work is a
*rule* (a collection rule, a page rule, a check) that composes tools of the layers it may use. Rules are declarative,
re-runnable, audited and reusable across projects.

## The contract every tool follows
- **name** `layer.verb_object` (e.g. `source.fetch`, `store.write`, `present.ranking`), one purpose.
- **parameters** with a JSON schema; queries, filters and selectors are parameters (SQL, JSONata, SPARQL, a URL template's
  values), never code.
- **effect** declared: `read` or `write`; a write names the store and namespace it touches.
- **result** a handle (a dataset id, an entity id, a page path) plus a short summary — large data stays in the layer.
- **provenance** every write carries source, period and retrieval time; the Auditor's checks run at the layer's door.
- **idempotent** running a rule twice gives the same state (upserts by identity, not appends).

## Who may call what
| Role | Raw data layer | Data layer | Presentation layer | Writes |
|---|---|---|---|---|
| Source maintainer | read + write (profiles, the data map) | — | — | source configurations, field descriptions |
| Curator | read | read + write | — | collection rules (recipes), templates, mappings, derived data |
| Editor | — | read | read + write | page rules, rankings, the site map |
| Auditor | read | read | read | checks, verdicts |
| Manager | — | read | read | plans, task assignments |
| Platform (system jobs) | write (profiles, onboarding) | write (refinery jobs) | write (page builds) | — |

## 1. Raw data layer (the platform's, shared by every project)
**The interface to the Data layer** (`app/sources/get.ts`): `source_describe {source}` lists a source's operations
and their parameters; `source_get {source, operation, params, select}` runs one and returns one envelope for every kind of
source, as **one JSON object**: `{shape, data, ref, count, schema, columns, provenance, paging}` — a *shape* (records — objects of any nesting, a table being flat records; a document; a graph; files; text), its
content in `data` when small (any JSON) or a sample with `ref` to the dataset or file holding all of it (large or binary), a *schema* that can describe any nesting
(object, array, types, units, meanings), provenance {source, adapter, operation, params, url, retrievedAt} and paging
(complete, next). Not only RankWiki's tables: every project's data fits.
**Everything returned is already on our servers:** `ref.dataset` is a dataset in our store, `ref.file` a file
downloaded into our file store (`download` on any source, its own site only); paging is done inside the layer (what
could not be fetched within limits is said, never left as an outside address). `provenance.url` only records origin.
The Data layer then decides, with its own tools (stores, file system), how our copy is organised. A source is a built-in connector, an MCP server (its tools are its operations) or a
profiled source of the catalogue (its address template's parameters). Parameters an operation does not take are an error.
**Granularity: tools per access protocol, sources as configurations.** A source is a *profile* (which protocol tool,
which parameters, what it provides, its native fields, a verified sample), not a tool of its own. A new source is a new
profile, no code. Dedicated connectors only for large, complex sources.

| Tool | What | Now |
|---|---|---|
| `source.fetch` | JSON / CSV / TSV / XML / JSONL from a URL, paging, selection | `fetch_data` |
| `source.tables` | HTML tables of a page (rendered when built by JavaScript) | `extract_tables` |
| `source.page` | a page as a reader sees it (rendered), its facts | `browse_page`, `inspect_page`, `page_facts` |
| `source.crawl` | many pages of a site by pattern | `crawl_pages` |
| `source.fields` | fields from pages by rules; by a model when rules cannot | `extract_fields`, `llm_extract` |
| `source.bulk` | large downloads (zip, gz, xlsx) straight into the data layer | `bulk_import` (fetch part) |
| `source.archive` | archived copies (Wayback, Common Crawl) | `wayback_fetch`, `commoncrawl_index` |
| `source.sdmx` | SDMX statistics APIs (UN, OECD, Eurostat, IMF, ECB, many offices) | to build |
| `source.pxweb` | PX-Web statistics APIs (Nordic offices, Switzerland …) | to build |
| `source.ckan` / `source.socrata` | open-data portals' catalogues and datasets | to build |
| `source.sparql` | SPARQL endpoints (Wikidata and others) | `wikidata.sparql` |
| `source.arcgis` | ArcGIS feature services | `arcgis.*` |
| `source.call` | the dedicated connectors (World Bank, Wikidata, OpenAlex, YouTube, GBIF, MusicBrainz, Steam, App Store …) | `call_public_source` (18 providers) |
| `source.from` | a profiled source by name and parameters (the profile says which tool and how) | `from_source` |
| `source.profile` / `source.find` / `source.status` | read the catalogue: a source's profile, search by subject/country/kind, health | `source_profile`, `find_sources`, `source_status` |
| `source.search` | discover sources: the web, inside one site | `web_search`, `site_search` |

## 2. Data layer (a project's database: many stores, one toolkit)
**Each project has its own namespace** (RankWiki is one); the tools are the same for every project. Stores:

| Store | Holds | Now |
|---|---|---|
| `table` | entities (identity, names, ids, attributes) | `entities` |
| `series` | measured values over time with source and period | `observations` |
| `graph` | relations between entities (subject, predicate, object) | `relations` |
| `vector` | embeddings for semantic search | pgvector columns |
| `doc` | JSON documents (built pages, snapshots, notes) | `page_data` |
| `file` | raw files and fetched datasets | datasets in object storage |
| `schema` | class templates, the class tree, metric definitions | `entity_types`, `metrics` |

Every store is a tool. The curator uses the tools directly in tasks and as steps in recipes (`RECIPE_TOOLS`). Each tool
is a create, read, update or delete operation behind the store's adapter, scoped to the project's namespace and checked
against its profile and budget. Nobody writes SQL or table definitions: the schema is data, and the framework turns it
into storage.

**Schema (the plan): create and change the database**

| Tool | Operation |
|---|---|
| `schema.domain` | create, rename, retire a domain |
| `schema.class` | create a class under a parent; rename, split, merge, retire (with successor) |
| `schema.field` | add, change, retire a field: kind (measure sparse/dense, attribute, relation, identifier, text, file, shape, part, event span), unit, order, allowed values, store |
| `schema.dimension` | register units, code lists, place levels the project uses |
| `schema.question` | declare a question the project must answer fast; the framework derives the index |
| `schema.describe` | the plan as it stands: classes, fields, stores, sizes, open design issues |

**Data: create, read, update, delete in every store**

| Tool | Operation | Store |
|---|---|---|
| `entity.upsert` / `entity.get` / `entity.retire` / `entity.merge` | identity, names, identifiers, attributes (history kept) | table |
| `value.write` / `value.retract` | measured values with unit, period, source, run (sparse) | series |
| `series.write` / `series.read` / `series.delete` | dense points by entity, measure, time range | dense series |
| `relation.add` / `relation.remove` | subject, predicate, object, period, role qualifiers | graph |
| `part.add` / `part.update` / `part.remove` | a part of a whole, with order and anchor | table + graph |
| `content.put` / `content.get` / `content.link` / `content.unlink` | files and long texts: store (deduplicated by checksum) or reference externally; attach to an entity's field; detach (cleanup follows) | files |
| `shape.put` / `shape.get` / `shape.near` / `shape.within` | geometries and spatial queries | spatial |
| `vector.embed` / `vector.search` | vectors for entities and parts; nearest neighbours | vectors |
| `data_query` | the query language over all of it (find, fields, where, period, related, like, search) | all |
| `derive.metric` / `derive.compute` | derived measures: composite indices, aggregates | series |

**At the door of every write:**

- identity resolution;
- units converted to the field's unit;
- physical bounds and allowed values;
- the field's kind and store, per the plan;
- the budget;
- provenance (source and run).

A write that fails a check is refused with the reason.

**Today's tools map onto these:**

| Today | Becomes |
|---|---|
| `entity_upsert`, `bulk_import` | `entity.upsert` + `value.write` + `relation.add` |
| `retract_observations` | `value.retract` |
| `set_entity_schema`, `define_metric`, `promote_attribute` | `schema.*` |
| `compute_metric` | `derive.compute` |
| datasets in object storage | `content.put` |

## 3. Presentation layer (pages readers see)
| Tool | What | Now |
|---|---|---|
| `present.ranking` | a ranking: class, filters, criteria, default, views | `save_ranking` |
| `present.page` | a page in the site map (under a parent, showing a class or a view) | `create_page`, `propose_subtopics` |
| `present.entity` | the entity page template (sections and components) | `set_entity_template` |
| `present.group` | cross-cutting groups and tags (interfaces) | `define_interface`, `set_interfaces`, `tag_entities` |
| `present.view` | open a page as a reader or crawler sees it | `view_page`, `preview_page` |
| components | ranking table, ranking chart and map, entity charts, compare, criteria picker, media, diagrams | `app/workflows/viz/*` |

A page rule binds components to `store.query` calls (read-only).

## One query language, one interpreter

A query says what is wanted: `{find, fields, where, period, sort, limit, related, like}` (`app/framework/query.ts`).

- **Data layer** (`data_query`, `app/framework/data-interpreter.ts`, served as exact addresses by `data-api.ts`): a
  program answers from our own stores. No model.
- **Raw data layer**: no interpreter. It exposes each source on its own and a searchable catalog (`source_catalog`,
  `app/framework/source-catalog.ts`: every connector operation, verified profile and statistics-agency dataflow, ranked
  by match and recent health). The collector chooses a source, reads its operations and formats (`source_describe`,
  `source_profile`), fetches it (`source_get`) and fixes the choice in a recipe.
- **Presentation layer**: the question translator (`app/framework/ask.ts`) turns words into an exact Data layer address.
- The catalog is rebuilt after each onboarding run that verifies sources.
- Statistics agencies whose site address does not reveal their SDMX service are listed in `SDMX_ENDPOINTS` (each checked to list its dataflows).

## Across layers
- **Auditor:** `audit.class`, `audit.page`, `audit.propose_check` (now `audit_class`, `quality_check`, `propose_check`, the link check).
- **Orchestrator:** `plan.state`, `plan.coverage`, `plan.decide`, `plan.request` (now `coverage`, `record_decision`, `save_plan`, `request_access`, `report_issue`).

## Migration (in order)
1. This inventory and contract (done here).
2. Sources: protocol tools (SDMX, PX-Web, CKAN/Socrata) so most "no data found" sources become profiles; profiles as
   protocol + parameters.
3. Data: one `store.*` toolkit over the existing stores, project namespaces, the write door for every store.
4. Presentation: page rules (components bound to queries) as the editors' unit of work.
Old tool names stay as aliases until every rule uses the new ones.
