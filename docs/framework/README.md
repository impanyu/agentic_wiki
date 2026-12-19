# Autonomous Data Platform — the framework RankWiki is built on

A user says what data they want ("every electric car, to compare performance and price"). The platform plans it
(what entities, which fields, which sources, how to show it), collects it, checks it, shows it — and keeps growing
it on its own. Unlike a database, which stores what it is given and answers what it is asked, the platform is
**autonomous**: it acts on its own, bottom-up: it keeps producing new data products (fields filled, new measures and
indices computed from existing data) and new presentation products (new rankings, comparisons, topics designed
from the reader's point of view). New presentations need new data, which drives collection again.

RankWiki (rankwiki.aisoup.net) is the first project on it. Further data projects follow on the same framework;
what is project-specific (class tree, templates, site map, look) is configuration, the rest is the framework.

## Parts

| Part | Kind | Does |
|---|---|---|
| **I/O, the way in** (`io_in`; was Raw data) | one side of the I/O layer | The outside world's data as it comes, both ways: reading from public APIs (keys managed centrally), search, own site index, web extraction, open data dumps, and from a user's own connected stores (Drive, Dropbox, OneDrive, their APIs); writing back to stores where allowed. |
| **Data** | layer (collectors: collection, processing, analysis, derived data incl. composite indices) | Collect, store, index. Owns the data standards (templates, member admission, units, identity, sources per class). Zones: raw → curated → derived; every value has source, period and retrieval time. |
| **Refinery** (analysis) | layer | Analysis with native and third-party tools: statistics, derived measures and composite indices, time series, clustering, outliers, entity merging, unit and definition normalisation, geographic analysis. Reads the Data layer and writes its results back to it (new classes, new members of existing classes, new measures), each with its method, inputs, version and run; recomputed when inputs change. Readers never read the Refinery directly. |
| **I/O, the way out** (`io_out`; was Presentation) | the other side of the I/O layer | Editors design what readers see: rankings as stored queries, levels of narrowing down, entity pages, comparisons, new views. Owns the presentation standards. |
| **Auditor** | module across layers | One engine with data, refinery and presentation checkers. Only enforces the layers' standards: continuous checks, publication gates, patrols, reviewer agents. Hands problems to the Orchestrator. |
| **Orchestrator** (the manager) | module | Talks to the user: turns a request into a plan by having collectors research scope, templates and sources and editors design the presentation (methods in `planner/`), confirms it (with cost) with the user. Then runs everything: work queue and priorities (reader impact first), which agent pool does what, model capacity and budget, hand-offs between layers, arbitration, escalation to humans. |

**The I/O layer and the hub (2026-12-18).** Sources and presentation are the two sides of one layer, the system's interface with the outside (people, programs, agents): what comes in (`io_in`) and what goes out (`io_out`). Layers meet only in the Data layer: the way in stores into it, the refinery reads and writes it, the way out reads it. No method connects the way in to the way out; the platform refuses the read or the call (see platform.md, rights). Below, "Raw data layer" means the way in and "Presentation layer" the way out.

Loop: the manager plans with the user; collectors and editors set the standards → layers do the work → Auditor checks → Orchestrator routes fixes → Auditor re-checks.

## Fixed by the framework, designed by each project

The rule: whatever every database application needs is fixed in the framework, once, and the same everywhere. Only
what differs between applications is designed by that project's agents, and it is data (rows made through the
framework's tools), not code. RankWiki is the test of whether the framework is general and easy to use: whatever
RankWiki needs that is not project-specific belongs in the framework.

**The manifest is the one statement of the boundary** (`app/framework/manifest.ts`, served at `/api/framework`):

- `FRAMEWORK`: every fixed part, by layer, with what it does, its code, and its internal and external entry points.
- `PROJECT_DESIGNS`: what each project designs, which agent designs it, and the table it is stored in.
- `PROJECT_CONFIG`: the few files a project provides (its name, edition, look) that the framework reads.
- `BOUNDARY_DEBT`: framework code that still imports code of the earlier wiki product sharing this repository, each
  group with why and where it goes.

Inside the framework the layers keep to their entry points too: Presentation code never names another layer's tables
in a query (`PRESENTATION_CODE`, `OTHER_LAYERS_TABLES`); it reads members, classes and names through the Data layer's
internal API (`data-internal.ts`), sources through the Raw data layer's (`source-catalog.ts`), work through the
Orchestrator's (`app/work/queue.ts`). Remaining exceptions are `LAYER_DEBT`, each with why.

`tests/framework-boundary.test.mjs` holds the code to it: every named part exists; every file of the framework-only
folders has its layer; framework code imports only framework code and project configuration; a new import across the
boundary fails, and so does a debt entry that has been paid (the list only shrinks).

| Layer | Fixed by the framework (every application) | Designed by each project's agents |
|---|---|---|
| Raw data | Hundreds to thousands of ready sources (public APIs, statistics agencies, registries, open data, search, web extraction), each exposed on its own and returning named, meaningful, stable data; a searchable catalog of what each offers, how to call it and what it returns (`source_catalog`, `source_describe`, `source_profile`); source health. The layer never chooses or combines sources | Which sources serve which class (the collector searches the catalog, chooses, and fixes it in recipes); new sources the catalog lacks |
| Data | The stores (main database, files, vector, keyword, graph, place) and their create/read/update/delete tools; the system classes (`system-classes.ts`); the common class templates (`common-classes.ts`); the write door, alignment and the database's enforcement of templates; the query language and its interpreter (a program); the data APIs and their address grammar (`data-api.ts`, `rest-params.ts`), all exact | The domain classes and their templates (collector); named queries for questions the raw addresses do not answer simply |
| Presentation | The combining: page classes name the data APIs their parts read; the question translator (`ask.ts`, `/api/question`: words → one or more exact Data reads, combined — the only smart part of reading); page components (tables, rankings, charts, cards, maps, `app/workflows/viz`); the framework's page classes (home, directory, ranking, member, search) and assemblies; the page address grammar (path broad to narrow, query string for the view); languages, search engines' needs (sitemaps, structured data), caching | The project's own page classes; the site map (which pages exist, where); the look |
| Refinery | The analysis tools (built-in and third-party behind one tool contract); the system class `method` (an analysis: tool, inputs, parameters, outputs, version, schedule); recomputation when inputs change | Which analyses to run: new indices, new classes (designed by the project's analyst, checked by the Auditor) |
| Auditor | The general checks (template fit, empty classes, unit jumps, outliers, rankings filtering on fields members lack, thin pages…) and the check engine | Checks for the project's own kinds of problem (`propose_check`) |
| Orchestrator | Work queue, pools, scheduling, budget, model capacity | The project's plan and priorities |

**Simple layers, smart in one place.** The Raw data layer exposes sources and a catalog; it does not choose or combine.
The Data layer answers exact queries only (a program). The Presentation layer combines: its pages read the Data
layer's APIs (the same ones outside programs use, inside the server), and its question translator is the one place a
model turns words into a query.

## Each layer is a product

Each layer stands on its own and could be offered alone. It has two entry points:

- **Internal**: functions in the server, for the layer above and for programs and agents (no network). A collector's
  recipe calls the Raw data layer's functions; pages and the question translator call the Data layer's.
- **External**: a REST service, for outside programs.

| Layer | Internal | External (REST) |
|---|---|---|
| Raw data | `searchCatalog` (`source-catalog.ts`), `describeSource`, `sourceGet` (`app/sources/get.ts`) | `/api/raw/v1`: the catalog, a source's description (operations, parameters, formats, native fields), health. Fetching stays internal: we are not an open relay to other sites |
| Data | `dataApi(name, params)` (`data-api.ts`); richer reads for programs in the server (`data-internal.ts`: a table of members by measures, a member's full facts, class and measure definitions, a member by its address) | `/api/data/v1` (also `/api/v1`): exact reads by class path, member, measure; templates; keyword search; named queries |
| Refinery | the analysis tools; methods (`analysis_methods`) run by recipes | none yet (running an analysis costs compute); its results are read through the Data layer |
| Presentation | `ask(question)` (`ask.ts`), page assemblies (`presentation.ts`) | `/api/question?q=…`: a question in words → one or more exact Data reads, combined |

**Connections, both ways, for every layer.** Any layer may need an outside system: the Raw data layer reads (and may
write) outside stores, including a user's own (Drive, Dropbox, OneDrive); the Data layer may export to an outside
database or sheet; the Refinery sends data to third-party analysis tools (Earth Engine, ArcGIS…) and takes results back;
the Presentation layer may publish to third-party services. The framework has one connections component for all of
them (`app/connectors`, `app/storage`): each connection states what it may do (read, write), on whose authority (the
platform's key, or a user's own sign-in), and its terms. Rules:

- Every transfer out is recorded: what data, to where, by whom, on what authority.
- A user's private data stays in that user's scope: it is never mixed into public pages or other users' answers.
- Writing to a user's store needs that user's own authorization for that connection.
- RankWiki uses public data only (its edition has no user connections); the framework keeps them for other projects.

**What each layer owns.** Domain data (members, values, class templates, measure definitions) is the Data layer's:
the layers above read it only through its entry points. The Presentation layer owns its own records (page
definitions, the site map, stored page copies, visit and search logs) and reads them itself.

**Access to the data point.** Permissions are kept as an operating system keeps them for files, one level finer:
the guarded unit is each data point (a member, one value, a relation, one attribute value, a dataset, a file). Each
holds the number of an access descriptor (owner; who reads; who writes), stored once and shared, as Windows stores
security descriptors; no number means public. Data derived from several inputs is readable only by those who may read
every input (`app/entity-db/access.ts`, `docs/framework/database-plan.md` §2b).

**Each layer understands the one below.** The Data layer's collector reads the Raw data catalog to know what each
source means before choosing it. The Presentation layer reads the Data layer's templates (every field's meaning) to
translate a question into exact reads. Only the Presentation layer's translator uses a model to read; the layers below
answer by program.

## What readers never see (Presentation guards, every project)

Pages are assembled from data written by agents and sources, so the Presentation layer holds a few rules that keep
the platform's workings off the page (`app/seo/assemble.ts`, `app/entity-db/topic-text.ts`):

- **Placeholders**: a sentence or title whose placeholder cannot be filled is dropped, never shown with braces.
- **Sources** are named by their publisher: our own calculations as "RankWiki calculation", Wikidata as Wikidata;
  query codes, file names and internal keys are removed; addresses stay as links.
- **Internal names** (field keys, paths) in definitions, methods and formulas are written as their labels or words.
- **Notes about our own work** (the collector, coverage being improved, what will be added) and instructions to agents
  are dropped from descriptions; a description keeps only its sentences for readers.
- **Identifiers** are a page's links, not facts; a value still written as an identifier is not shown.
- **Members without a page** (no real name yet, or nothing to read) are neither listed nor ranked on readers' pages.
- **Dates and periods** read as dates and words ("21 Nov 1956", "all time"); dates are never shown as ranks.

## Refinery rules every project gets

- **Unit scale, value by value** (`app/framework/unit-scale.ts`): one member's value from two sources a power of ten
  apart (100, 1,000, 10,000, 1,000,000, as the unit allows) keeps the value that fits the class; the other is archived.
- **Unit scale, source by source**: a source consistently a power of ten off the class's other sources on shared
  members is rescaled (the source covering fewer members), originals archived. Daily.
- **Isolated extremes are flagged, never removed by rule**: a class's largest value over five times the next, from one
  source, goes to the collectors to verify (real records exist: the largest national park, the most-viewed channel).
- **A measure keeps its dimension**: a unit of another dimension is another measure, never a new version.
- **Derived measures declare themselves**: a measure the Refinery computes for a class is a field of that class and its
  subclasses (the template check counts it as declared).

## In RankWiki's code

| Part | Where |
|---|---|
| Raw data | `app/public-data/`, `app/sources/`, `app/connectors/`, `app/storage/`, `app/data-tools/`, `app/search/site-index.ts`, recipes (`app/teams/recipes`) |
| Data | `app/entity-db/` (entities, observations, class tree, dedup, units) |
| Refinery | derived metrics and composites (`repo.ts`), `dedup.ts`, `units.ts`, `country-subsets.ts` |
| Raw data API | `app/framework/source-catalog.ts`, `sources-api.ts`, `app/api/raw/v1` (REST) |
| Data APIs | `app/framework/data-api.ts`, `rest-params.ts` (address grammar), `app/api/data/v1` and `app/api/v1` (REST) |
| Question API | `app/framework/ask.ts`, `app/api/question` (REST) |
| Presentation | `app/framework/presentation.ts` (page classes, assemblies), rankings, `pages.ts`, `app/rankings/`, `app/e/`, `app/seo/`, components in `app/workflows/viz` |
| Auditor | `app/work/checks.ts`, `completeness.ts`, gates in `app/work/kinds.ts`, reviewer pool |
| Orchestrator | manager pool; `app/work/queue.ts`, `runner.ts`, `triggers.ts`; planning imports `site-map.ts`, `class-specs.ts`; methods in `docs/framework/planner/` |

See `playbook.md` for the lessons each project turns into rules, and `tools.md` for every layer's toolkit and the contract its tools follow.

## Who fixes what
- **Agents** (collectors, editors, reviewers/Auditor, manager) fix instances inside the framework with its tools:
  a wrong value, a missing member, a page defect. Their loop: work → audit → rework until accepted.
- **Framework designers** (operators) fix patterns the agents cannot fix from inside: a missing tool, a standard or
  check the framework lacks, a generator bug, the platform (workers, deploys, memory). They do not fight fires one by
  one; every intervention changes the framework or the workflow so the kind cannot recur.
- **The channel between them** is admin → issues: `framework` (hourly, `app/ops/framework-signals.ts`: a task kind
  failing ≥25 %, an audit check failing in ≥5 classes, repeated interruptions) and `escape` (defects readers found that
  no check caught). Agents' capability gaps arrive through `report_issue` / `request_access`.
- **Agents do not write code.** They compose fixed tools into recipes (declarative, re-runnable, audited). A missing
  capability becomes a new built-in tool, built by the framework designers.

## How many agents build one large structure
The class tree and the site map are each built by many collectors and editors at once. They never negotiate with
each other directly; they coordinate through four rules:
1. **One owner per unit at a time.** The unit is a class (collectors) or a page (editors). The work queue holds at
   most one open task per kind and unit; a second request joins it. Writes to one class's data are serialized.
2. **Top down.** A class's template builds on its parent's (inherited fields first, its own added); the queue sends
   a subclass's template work to its parent first and the subclass follows. Pages hang under the page of their
   nearest ancestor class, so the site map grows with the tree.
3. **Shared structure changes by proposal.** Splitting, merging or moving classes (class_evolution) and adding pages
   (create_page under a parent) follow the program's rules (one attribute per split, complete and non-overlapping
   subclasses, one main ranking per class); disputes go to the manager.
4. **Hand-offs are requests.** An editor needing data or an index requests it (class_fields, class_index); the
   Auditor returns issues to their owners; finished work queues its follow-up (template → collection → audit → page
   review). The manager orders all of it by reader demand.
The shared state — class schemas, site map nodes, the source register, the queue — is the only channel; every agent
reads the current state before it works (team_state).

## Building from scratch: the manager is the hub, with lateral links
- **Hub.** Every finished task reports (its summary) to the manager; every 6 hours the manager gets the digest of the
  whole build (`app/work/plan.ts`: classes per lifecycle stage, idle high-demand classes, queues, the last day's done /
  returned / failed, framework issues) and assigns work to any pool (`manager_plan`, up to 25 requests).
- **Lateral links.** Collectors, editors and the Auditor also give each other work directly (MAY_REQUEST): an editor
  asks a collector for data or an index, the Auditor returns issues to their owners, a collector asks an editor to
  refresh a page. The manager does not sit in every hand-off; it watches the flow and fixes what is stuck.
- **Lifecycle of every class:** template → members → fields → audit → page → live. **Growth of the tree:** from the
  root down — a class whose template is done and that is broad or large is split by one attribute into subclasses
  (class_evolution, manager approves); each new class enters the lifecycle, its template building on its parent's;
  its page hangs under its parent's page. The manager orders all of it by reader demand.

## Raw data and data are decoupled
- **Raw data layer (the platform's, shared by every project):** one *source profile* per source — how to reach it
  (api, bulk download, page, rendered page; key, rate limits, terms), how to fetch it (the steps, paging), what it
  holds in its own terms (its native fields with types and units, coverage, update frequency) and a verified sample.
  Profiles are made once by the platform's onboarding (it fetches a real sample and checks it), kept current by the
  source health monitor (a change or block re-onboards the source), and reused by every project.
  The Raw data layer also does the first tidy-up of what it returns, so the Data layer receives clean, named data in a
  stable shape:
  - every column has a name that says what it is, with its meaning and its unit;
  - a bare value column is named after what it measures (a statistics agency's "OBS_VALUE" takes the dataset's name);
  - standard columns get standard names: `place` for an area code, `period` for a time;
  - numbers are numbers, empty cells are empty, and constant bookkeeping columns are dropped;
  - one source and operation always returns the same shape.

  It does not align to any project's template. That is the Data layer's mapping.
- **Data layer (the collectors'):** which sources each class and field uses (choice and order), the class template
  (what our data looks like: fields, units, definitions), and the *mapping* between them (source field → our field,
  unit conversion). A collection rule is a profile plus a mapping, not hand-written fetching.
- A source that changes is fixed once in its profile; a template that changes only touches mappings.

## Roles (names fixed 2026-11-29)
| Layer | Role | Owns |
|---|---|---|
| Raw data | **Source maintainer** (数据源维护员) | the toolkit itself: repairs sources the program cannot fix, describes what each source's fields mean (unit, definition, coverage, reliability), adds sources when a data need has none. Configuration only (profiles, crawl and extraction specs, the data map), never code; event-driven, not resident. A need configuration cannot express goes to the framework designers as a capability gap (a new adapter). |
| Data | **Curator** (数据管理员) | the project's whole data, from design to delivery: designs the database schema across every kind of store (domains, classes, fields with kinds and stores, dimensions, questions to answer fast; `docs/framework/database-plan.md`), implements it with the schema tools, fills it with recipes that take data from the Raw data layer into the stores, keeps it current (schedules), reconciles sources that disagree, derives data, and evolves the design. Each stage passes the Auditor before the next. Internally the `collector` pool. |
| Presentation | **Editor** (编辑) | what readers see: says what data it needs and how to show it. |
| Across | **Auditor**, **Manager** | acceptance; planning and flow. |
The Raw data layer runs no collection: it is a toolkit with one interface; the Data layer calls it, on its own schedules.
