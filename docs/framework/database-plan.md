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
  | Production | recipe, run, task, method (an analysis of the Refinery) |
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

**Keyed by shape, not by source name.** The Data layer asks the Raw data layer by query and may not choose the source.
Every answer from the Raw data layer still carries its provenance (source, operation, parameters) and its schema
(columns and types). A mapping is keyed by:

- the provenance (source and operation, plus the parameters that carry meaning, such as a statistics dataflow or
  indicator: there the meaning is in the query, and the value column is only "value");
- the class;
- the shape fingerprint (the columns and their types).

The Raw data layer's contract is a stable shape per source and operation. It reduces protocol formats to a few standard
shapes (a statistics flow becomes long form: place, period, value, unit), and its health checks report shape changes.

The flow:

1. **Design time.** For each class, the curator pulls a sample through the Raw data layer, aligns it (program first,
   model for the rest), reviews it, and saves the mapping as a recipe step.
2. **Runs.** The program pulls, checks the fingerprint, and applies the mapping mechanically.
3. **A new shape** (a changed source, or a source the interpreter chose for the first time) is aligned once, by program
   then model, and checked (values fit, agreement with other sources). If it passes, it is saved and used. If it fails,
   the batch is held, not guessed, and the curator gets a task.

A model never aligns batch by batch. Its cost grows with the number of distinct shapes, not with the data.

A column that maps to no field is not stored under an improvised name. The curator either maps it to an existing field
or adds a defined field to the template, and the Auditor checks the addition.

## 2b. Access to the data point

The platform serves many users and tenants. Besides the world's open data, a tenant may bring its own: uploads, and
stores it connects (Drive, Dropbox, its own APIs). Who may read and write is kept to the **data point**: each member,
each value of a measure, each relation, each attribute value, each dataset and file.

**How operating systems do it, and what we take.**

| System | How it guards a file | What we take |
|---|---|---|
| Unix | An owner, a group, and read/write bits for owner, group and everyone; access control lists add named users and groups; a folder's default list is inherited by what is created in it. | Owner; readers and writers as lists of users and groups; "everyone" for public data; inheritance from where data comes from. |
| Windows (NTFS) | A security descriptor (owner + list of who may do what) per file; each distinct descriptor is stored once and files hold only its number. | Descriptors stored once (`acls`), each data point holds a number (`acl`): millions of values share a few descriptors. |
| Both | Only the owner changes the permissions. | Only a descriptor's owner shares or withdraws. |

Here the unit is finer than a file: one row. Since almost every row is open data, a row without a number is public
(everyone reads, only the platform writes), and costs nothing.

**Principals.** Users (`u_…`), groups (`g_…`: a team, an organization), tenants (`t_…`, a customer, itself a group of
users), `public` (everyone) and `platform` (the system's own writers). Memberships (`memberships`) nest.

**A descriptor** (`acls`): owner; readers; writers. The owner always reads and writes; writers read; public data is
never written by readers.

| Rule | What it means |
|---|---|
| Writing | Data from public sources has no descriptor (public). Data from a tenant's uploads and connections takes the descriptor of where it came from — by default the tenant alone, like a file in a private folder. Its sources carry the tenant (`tenant:<id>/…`), so a private value never overwrites a public one. |
| Reading | A reader's principals (itself, its groups and tenants, everyone) give the descriptor numbers it may read; its queries keep rows with no number or one of those. Public pages, rankings, ranks, snapshots and the public APIs read rows with no number only. |
| A tenant's facts about a public member | Never enter the public record. Values go in under the tenant's descriptor; attributes go to `tenant_attributes`, each with its descriptor. |
| Sharing | The owner changes the descriptor of its data: adds a partner's group as reader, a colleague as writer, or makes it public. |
| Derived data | Readable only by those who may read every input: readers are the intersection of the inputs' readers (public inputs restrict nothing), the one deriving owns it and must itself read every input, and if no one could read them all nothing is stored. Mixing public with private data stays private; two tenants' data meets only for a principal both have shared with. This holds for the Refinery's measures and for every tool that combines data. |
| The database | Row-level security on every guarded table for every connection other than the platform's own: a tenant-facing connection carries the descriptor numbers it may read and write (`app.acls`, `app.write_acls`), so a program's mistake cannot show one tenant's data to another. |

Code: `app/entity-db/access.ts` (descriptors, readers, writers, combination), migration 50 (`principals`,
`memberships`, `acls`, the `acl` column, the policies), the write door in `repo.ts`.

## 3. The main database

All data points of all classes live in one main database: PostgreSQL. It is the truth, and every data point and every
value is there. Its model is **relational and document at once**:

| Part | Stored as | Why |
|---|---|---|
| A member (a country, a film) | one row; its class's own fields (capital, director, ISBN) as one JSON document (JSONB, indexed) | Classes differ in their fields: each class is a collection of documents, and a new field needs no table change. The class's template, not the table, says which fields exist and what they hold, checked at the write door (schema on write). |
| A value of a measure | one row of a long, narrow table: member, measure, period, value, source, access | Values over time and from several sources side by side; ranking, comparing and aggregating them is what relational engines do best. |
| A relation | one row: subject, predicate, object | Followed step by step (located in → part of → …). |
| Classes, rankings, pages, access, work | ordinary tables | Platform records. |

A pure document database (Firestore, MongoDB) would give the documents but not ranking, aggregation over time and
joins across classes, nor vectors and full text in the same place; PostgreSQL's JSONB gives both. The same model runs
on our own server, on Cloud SQL for PostgreSQL or on AlloyDB: moving between them changes only the connection.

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
4. The curator creates the design with the tools, fills it with recipes (Raw data layer → write door → main database,
   indexes follow), and keeps it current. Each step passes the Auditor.
5. Demand that the design cannot answer goes back to the curator as a design change.

## Rules the framework enforces

1. **Templates.** A write must match its class's template (section 2).
2. **Addresses resolve.** A reference must point to an item that exists. Content no data point or index references is cleaned up.
3. **Provenance.** Every value records its source and the run that wrote it.
4. **Budget.** Each project's profile says which stores are on and how much they may hold. Writes beyond it are refused,
   and the owner is told.

RankWiki's current design, and patterns for other products, are in `planner/rankwiki-data-design.md`.

## The Data layer's APIs, and pages that read them

Reading data is the Data layer's interface. Its APIs are the one way anything outside the layer reads data: pages,
agents and outside programs. Internally they are a function (`dataApi`), externally a REST service (`/api/data/v1`).

**Address grammar** (the same for data addresses and page addresses). The path names classes from broad to narrow (any
ancestor may be left out), then a member, then a measure. The query string holds everything else:

```
/api/data/v1/place/water_body/lake?country=Canada&area[gte]=1000&sort=-area&fields=area,depth&limit=10
/api/data/v1/place/country/china                  one member
/api/data/v1/place/country/china/population       one measure over time
/api/data/v1/schema/place/country                 the template and the subclasses
/api/data/v1/schema?q=lakes                       classes by name
/api/data/v1/search?q=…                           keyword, every class
```

Reserved words: `fields sort limit offset period ranking q like related by`. Any other parameter is a condition on a
field: `field=value`, `field=a,b` (any of), `field[gt|gte|lt|lte|ne]=value`.

**Exact only.** The address is the query, read by the interpreter, a program. No agent is involved; a field that is not
in the template is an error, not a guess. A question in words belongs to the Presentation layer: its translator
(`app/framework/ask.ts`, `/api/question?q=largest lakes in Canada`) finds the classes by name (`/api/data/v1/schema?q=`),
reads their templates (what every field means), has a model write one to four reads (a composite query: "compare China
and India" is two), and runs each as an exact address. The answer lists the parts with their addresses, so the caller
can reuse them without the model.

**Named queries.** A project adds query templates with `{parameters}` for questions the raw addresses do not answer
simply, served at `/api/data/v1/{name}/…`. The collector defines them (`define_api`); they are records of the system class
`api`.

**Caching.** Answers are cached by API and parameters, shared by pages and outside callers.

### Pages

A page class is a template. The Presentation layer does the combining: each part names where its data comes from, a
data API, or one of the framework's page assemblies, which combine several reads into a page's shape and keep a stored copy (page_data) rebuilt when the data
under it changes (`ranking_view`, `entity_view`, `nav`, `topic`). A page holds only its class and its parameters.

| | Framework (every project) | Project |
|---|---|---|
| Page classes | home, directory, ranking, member, search | its own (editor: `define_page_class`) |
| Components | tables, rankings, charts, cards, maps (`app/workflows/viz`) | its look |
| Addresses | the grammar above | the site map (which pages exist, where) |

The editor's tools: `presentation` (read what exists), `define_page_class`. A project part that duplicates a framework
part is refused.
