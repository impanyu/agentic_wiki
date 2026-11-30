# The Data layer: one main database of classes, auxiliary stores around it

The problem is simple: store the outside world's varied data in our Data layer, in the form that is best to read.

```
        Users of the Data layer (presentation, agents, readers) — the query language
                                   │
   ┌──────────────── Main database (the truth) ────────────────┐
   │ the class catalog: classes, their templates, their fields │
   │ every data point of every class, checked against its class │
   └──────┬──────────────┬──────────────┬──────────────┬────────┘
          ▼              ▼              ▼              ▼
     Vector index   Keyword index   Graph index   Spatial index      Files (content store)
          └─────────── references between them (addresses) ───────────┘
```

## 1. Classes first

Everything the layer stores is a data point of a class. Before anything is stored, the curator defines the classes,
and each class's template.

There are two tiers of classes:

- **System classes**, defined by the framework and the same in every project (`app/framework/system-classes.ts`).
  Their templates are fixed: a project never changes them. Each one names its storage (its own table, whose columns
  the database enforces), and a storage check reports any table that drifts from its class.

  | Group | Classes |
  |---|---|
  | Structure | class, field, measure, mapping |
  | Sources | source, dataset, file |
  | Production | recipe, run, task |
  | Audit | check, issue |
  | Presentation | page, translation |
  | Usage | question, reader report, user |

- **Common domain classes**, also from the framework (`app/framework/common-classes.ts`): thing, place,
  organization, person, event, product and creative work, after schema.org. Their fields are fixed and carry meanings
  and match rules. A project's classes may extend them.
- **Domain classes**, designed by the curator for each product. Examples: country, lake, phone, video segment, event, trade.

The class catalog is itself data. Classes and fields are data points of the system classes "class" and "field", so the
layer describes itself and is queried like everything else.

Some things are not classes of their own. A field's value (China's population in 2023) and a relation between two data
points (BYD is headquartered in Shenzhen) belong to the data point. Each value records its source and run, which point
to data points of the system classes.

## 2. The template is the schema, and it is enforced

Each field of a template states:

- **type**: number, text, date, yes/no, one of a list, a data point of another class, or a file;
- **unit**, and the allowed range or values;
- **one value or many**;
- **over time or not**: a measure has a value per period, an attribute has none;
- **level**: required, expected or optional.

A subclass inherits every field of its parent and only adds fields.

Every write goes through one door, which checks it against the class's template:

| Case | What happens |
|---|---|
| A field the template does not have | Refused. The writer uses the template's field, or asks the curator to add the field (the Auditor checks the change). |
| A wrong type, unit or value | Refused. |
| A required field missing | Stored, but marked incomplete and not published. Data arrives from many sources in turn, so the first source rarely has everything. |

The fill rate of each field in each class is counted. Missing fields become the curator's collection tasks, and the
Auditor uses the fill rates to decide whether a class is ready to publish.

## 2a. Aligning outside data to the template

Outside sources name and shape their fields their own way. Alignment is done once per source, by a program, and
fixed. It is never done record by record by a model.

1. **Field definitions with match rules.** For each template field, the curator writes in advance:
   - its meaning (one or two sentences);
   - its type, unit and range;
   - match words: names and phrases that mean this field;
   - exclusion words that block a false match ("population density" is not "population");
   - one or two example values.
2. **Program matching.** When a source is onboarded, the program matches each source column against the class's
   fields by these checks:
   - match words, with the longest match winning and exclusion words applied;
   - unit compatibility;
   - whether the values look like the field's values (type and range).
3. **Model fallback.** Only the columns the program cannot decide go to a model, once per source, with the field
   definitions.
4. **Validation.** A mapping passes the Auditor before use:
   - sample values match the field's type and range;
   - values for entities that other sources already cover agree.
5. **Fixed mapping.** The mapping (column → field, plus conversions of units, codes and names) is stored with the
   source's recipe. Every later fetch applies it mechanically.
6. **Learning.** Each confirmed decision made by the model adds the column's name to the field's match words, so the
   program decides more by itself over time.
7. **Change.** A source whose columns change is mapped again.

**Keyed by shape, not by source name.** The Data layer asks the Sources layer by query and may not choose the source.
Every answer from the Sources layer still carries its provenance (source, operation, parameters) and its schema
(columns and types). A mapping is keyed by:

- the provenance (source and operation, plus the parameters that carry meaning, such as a statistics dataflow or
  indicator: there the meaning is in the query, and the value column is only "value");
- the class;
- the shape fingerprint (the columns and their types).

The Sources layer's contract is a stable shape per source and operation. It reduces protocol formats to a few standard
shapes (a statistics flow becomes long form: place, period, value, unit), and its health checks report shape changes.

The flow:

1. **Design time.** For each class, the curator pulls a sample through the Sources layer, aligns it (program first,
   model for the rest), reviews it, and saves the mapping as a recipe step.
2. **Runs.** The program pulls, checks the fingerprint, and applies the mapping mechanically.
3. **A new shape** (a changed source, or a source the interpreter chose for the first time) is aligned once, by program
   then model, and checked (values fit, agreement with other sources). If it passes, it is saved and used. If it fails,
   the batch is held, not guessed, and the curator gets a task.

A model never aligns batch by batch. Its cost grows with the number of distinct shapes, not with the data.

A column that maps to no field is not stored under an improvised name. The curator either maps it to an existing field
or adds a defined field to the template, and the Auditor checks the addition.

## 3. The main database

All data points of all classes live in one main database: Postgres by default, or a document database if a product
needs one. It is the truth, and every data point and every value is there.

## 4. Auxiliary stores

Auxiliary stores serve the main database. There are two kinds:

- **Indexes**: meaning (vectors), keyword, graph and place. Each index entry points to a data point's address in the
  main database. An index is updated on every write and can be rebuilt from the main database at any time.
- **Content stores**, such as the file system and object storage. They hold bodies too large or too raw for a row:
  downloads, documents, media.
  - A data point refers to a stored body by its address.
  - A content store may keep its own index for its own lookups; that index is separate from the main database.

References may cross between stores in any direction. For example:

- a data point refers to a file;
- a passage's vector refers to a file and an offset;
- a graph edge refers to two data points.

**Engines.** An auxiliary store is a role, not necessarily a separate engine. The vector, keyword and graph indexes can
sit inside the main Postgres (pgvector, full text, edge tables) until scale needs a dedicated engine. The engine is
swapped behind the same tools.

## 5. Tools

The main database, every index and every content store is a set of tools:

- create or change a class, a template or a field;
- create, read, update and delete data points;
- query;
- report size.

Recipes call them as steps. The query language is read by one interpreter, which:

1. splits a query into lookups, one per index it needs;
2. combines the lookups;
3. reads the fields from the main database;
4. returns one envelope.

## 6. The curator's job, from design to delivery

1. The owner states the product's purpose and budget.
2. The curator turns the purpose into the questions readers will ask, and from them designs the domain classes, their
   templates and the indexes that serve the questions. The design rests on the system classes.
3. The Auditor checks the design: can it answer the questions, is it led by needs rather than by available sources,
   will it extend without a rebuild, and does it fit the budget? The owner approves the top level once.
4. The curator creates the design with the tools, fills it with recipes (Sources layer → write door → main database,
   indexes follow), and keeps it current. Each step passes the Auditor.
5. Demand that the design cannot answer goes back to the curator as a design change.

## Rules the framework enforces

1. **Templates.** A write must match its class's template (section 2).
2. **Addresses resolve.** A reference must point to an item that exists. Content no data point or index references is cleaned up.
3. **Provenance.** Every value records its source and the run that wrote it.
4. **Budget.** Each project's profile says which stores are on and how much they may hold. Writes beyond it are refused,
   and the owner is told.

RankWiki's current design, and patterns for other products, are in `planner/rankwiki-data-design.md`.

## The Presentation layer: data APIs first, pages wrap them

The Presentation layer stores two things, in the main database, as system classes.

1. **Data APIs.** A data API is a named, versioned query with parameters, written in the query language. For example:
   - ranking(class, conditions, order);
   - entity(id);
   - members(class);
   - subcategories(category).

   Each data API states its parameters, its output structure and how long its answers may be cached. It is marked
   public (served to outside programs at `/api/v1/<name>`) or internal (used only by pages). A few dozen APIs serve
   every page, because parameters do the work: one ranking API serves every ranking.
2. **Pages.** A page class has one template. Each part of the template names the data API that fills it and how the
   page's parameters feed it. A page holds only its class and its parameter values. For example, "GDP of Asian
   countries" is the ranking page class with class = country, continent = Asia, order = GDP descending.

**Rendering.** A page calls its APIs inside the server (no network round trip), one or several in parallel, and fills
its template. Outside programs call the public APIs with the same parameters and get the same data.

**One door** (`app/framework/api-call.ts`). Every API, framework or project, public or internal, is answered by one
function by name and parameters. The REST endpoint maps an address to a name and parameters and calls it; pages call it
for each of their parts. Besides the public APIs, the framework has internal page-part APIs that give a page its data
in the page's shape: `ranking_view`, `entity_view`, `nav` (what an address is) and `topic` (a directory's children).
They are never served at an outside address.

**Caching.** Answers are cached by API and parameters. A page and an outside caller asking the same thing share one
cached answer. The prebuilt page data becomes this cache, rebuilt from the API at any time.

**Navigation pages** (home, category) use internal APIs and expose no public one. Data pages (ranking, entity) use
public ones.

**Framework parts and project parts** (`app/framework/presentation.ts`). The framework fixes what every project has,
and a project's editor designs only what is its own.

| | Framework (every project) | Project (its editor) |
|---|---|---|
| Data APIs | classes, class (template), members (conditions, order, fields, keyword, meaning, relations), entity, series, ranking, search, similar, subclasses (internal) | a stored query template with parameters, served at `/api/v1/{name}`; no code |
| Page classes | home, category, entity (one template for every class), ranking, series, search | a template whose parts each name an API (framework or project) |

- The editor's tools: `presentation` (read what exists), `define_api`, `define_page_class`. A project part that
  duplicates a framework part is refused.
- Both kinds are records of system classes (`api`, `page_class`), in the main database.

**The editor's job** mirrors the curator's: add the project's own data APIs and page classes where the framework's
are not enough, create pages by choosing their parameters, and keep them current. Each step passes the Auditor.
