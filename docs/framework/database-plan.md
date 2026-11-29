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

## The Presentation layer works the same way

What readers see is stored the same way as the data: as classes, templates and instances, in the same main database,
behind the same write door.

- **Page classes** are system classes. Each has one fixed page template: its parts, and which query fills each part.
  For RankWiki:
  - category: its subcategories and an overview of their members;
  - ranking: the members of a class, ordered by a measure;
  - entity: everything about one member;
  - article: a knowledge article;
  - answer: a reader's question and its answer.
- **A page is an instance of a page class.** It fixes its own query in the query language. For example, "GDP of Asian
  countries" is class country, where continent = Asia, sort GDP descending.
- **One entity template for every class.** The data templates are uniform, so the entity page template lays out any
  member from its class's fields. No class needs a page template of its own.
- **Rendering.** A page is rendered by running its query through the Data layer's interpreter and filling the page
  class's template. Prebuilt page data is a cache, rebuilt from the query at any time, like an index.
- **Outputs.** A page class declares its outputs: a web page, an API, or both. Both run the same fixed query.
  - The API returns the query's envelope: data, structure, provenance and paging. It is versioned and stable, so
    outside programs can rely on it.
  - The web page fills the template.
  - Classes that only help readers move around (category, home) have no API. Classes that are data have one: in
    RankWiki, ranking and entity. A product may also have API-only classes, such as a time series or a comparison.
  - API addresses follow the class: `/api/v1/<class>/<key>`.
- **The editor's job** mirrors the curator's: design the page classes and their templates for the product, create the
  pages with their queries, and keep them current. Each step passes the Auditor.
