# The database plan — one plan for everything a project stores

The class directory and class templates were one part of this plan: the part for entities. A project's database also
holds raw tables, documents, files, shapes and derived data, in several kinds of store. Like the site map, the database
plan is data, initialized completely, top-down, before collection starts.

The curator owns the plan, the Auditor checks it, and the manager sees its gaps.

## 1. Zones: how far the data has been processed

| Zone | Holds | Written by | Kept |
|---|---|---|---|
| Raw | What sources returned, as returned: tables, files, documents. Never edited. | Sources layer (on a request) | Small items always. Large items until the newer version is verified. |
| Curated | Data fitted to the plan: entities, measured values (unit, period, source), attributes, relations, documents, files, shapes. | Curator's recipes | Always, with history (periods, versions). |
| Derived | Computed from curated data: composite indices, aggregates, rankings, embeddings. | Curator's recipes | Recomputed when inputs change. |
| Published | Precomputed for readers: page data, search index. | Presentation layer | Rebuilt from derived and curated data. |

Every item records where it came from: what in the zone before it, and which recipe, source and parameters produced it.
Any number on a page traces back to the raw table or file it came from.

## 2. Domains: the top division of the plan

The plan is divided into domains. Examples:

- places
- economy and society
- people
- organizations
- products
- works and media
- sports
- nature and science
- technology
- health
- transport
- …

A domain is three things:

- the unit of ownership (a curator works in a domain);
- the unit of priority (reader demand, summed);
- the unit of coverage (which sources serve it, by region).

Each domain holds the catalog entries below. The class tree hangs under the domains.

## 3. Catalog entries: four kinds

| Kind | Example | Its template describes |
|---|---|---|
| Class (entities) | country, lake, smartphone | fields (below) |
| Dataset | ILO unemployment by sex and age, a city's crime records | columns with meaning, unit, dimensions |
| Document set | laws, product manuals, paper abstracts | the parts of a document, the entities it is about |
| File set | satellite scenes, annual-report PDFs, product images | format, coverage (place, time), what each file shows |

Every entry states seven things:

- what it is;
- its template;
- where it is stored;
- its sources;
- its recipe and refresh schedule;
- its quality status;
- the entries it links to.

## 4. Fields say where they live

Each template field has a kind, and each kind has a default store. The curator overrides the default only when needed.

| Field kind | Store |
|---|---|
| measure (numeric, comparable) | series: value, unit, period, source |
| attribute (describes, filters) | relational: the entity's row |
| relation (member of, located in, made by) | graph |
| text (long descriptions, full texts) | documents |
| file (images, scenes, reports) | file system, plus its catalog entry |
| shape (boundary, track, point) | spatial |
| similarity | vectors |

The template line therefore gets one more column:

`key|kind|unit|order|aspect|store`

When the store column is empty, the field kind's default applies.

## 5. Identity and links across stores

- **One address for everything stored:** `kind:id`. Examples:
  - `entity:…`
  - `dataset:…`
  - `doc:…`
  - `file:…`
  - `shape:…`
  - `obs:…`
- **One links table:** `(from, relation, to, source, at)`. Examples:
  - Germany has file "annual report 2024".
  - This value comes from dataset "ILO DF_UNE…".
  - This law is about Germany.

  Lineage (section 1) uses the same table. So does every cross-store question: start anywhere, follow the links.
- **External identifiers** stay on entities. They are how outside data joins ours: Wikidata, ISO codes, registry numbers.

## 6. Shared dimensions: every entry uses the same reference data

Data from many sources only combines when they agree on these:

| Dimension | Standard |
|---|---|
| Time | Period notation: year, quarter, month, day, a range. "Latest" means the newest period per entity. |
| Place | Countries (ISO 3166), regions (ISO 3166-2, statistical regions), cities (Wikidata/GeoNames), continents. Aggregates such as "World" or "High income" are kept apart from countries. |
| Units | One unit registry: canonical unit per quantity, conversions, physical bounds. |
| Currency | ISO 4217. The conversion year is stated for money values. |
| Categories | Each attribute with fixed values lists them in the template. Common lists are shared, e.g. sex, age groups, industry (ISIC), products (HS). |

Recipes map a source's codes to these on the way from raw to curated. A value that cannot be mapped is not curated.

## 7. Storage: separate logically, few engines physically

- Logical stores: relational, series, graph, vectors, documents, spatial, files.
- Today they map to one database plus object storage. The database already does relational, series, graph (link tables), vectors, documents (JSON) and spatial.
- A store moves to a dedicated engine only when measured load requires it. The catalog and the two interpreters hide where data lives, so callers never change.
- Each project has its own namespace in every store. The raw zone of public sources is shared by all projects.

## 8. Lifecycle and quality

- **Refresh:** each entry's schedule follows its sources' update rhythm (yearly statistics, daily prices).
- **History:** measured values keep every period. Attributes keep their previous value and the time it changed.
- **Retirement:** an entry or class that is merged or retired points to its successor. Nothing referenced is deleted.
- **Quality:** each entry is audited until it passes. Checks cover completeness, bounds, agreement between sources, membership and links. Its status shows in the catalog.

## 9. Who writes where

| Role | Writes |
|---|---|
| Source maintainer | source configurations, the data map (raw zone through source requests) |
| Curator | the plan (catalog, templates, stores, links), curated and derived zones (through recipes) |
| Editor | published zone (pages); reads everything else through the data query |
| Auditor | quality status, issues |
| Manager | priorities, assignments |

## 10. Initialization (top-down, like the site map)

1. Domains, with reader demand and owners.
2. Catalog entries per domain: the class tree (exists), plus datasets, document sets and file sets wanted by the classes' fields and pages.
3. Templates with stores. Current class templates get stores by field kind automatically.
4. Shared dimensions: units, places, periods and categories registered once.
5. Sources per entry, from the data map. Gaps go to the source maintainer.
6. Recipes and schedules.
7. Collection begins, highest demand first.

The plan is complete when every entry has these, and the Auditor accepts it:

- a template;
- a store for each field;
- a source for each field, or a recorded "no source";
- a recipe and a schedule.
