// The Autonomous Data Platform's manifest: what is fixed by the framework (the same in every project, never designed
// again) and what each project designs. The rule: whatever every data application needs is fixed here once; only what
// differs between applications is designed by that project's agents, and it is data (rows), not code.
// tests/framework-boundary.test.mjs holds the code to it: every file named here exists, and framework code imports only
// framework code and the project's configuration files — each remaining exception is listed in BOUNDARY_DEBT with why,
// so the list can only shrink. GET /api/framework serves this manifest.
export type Layer='raw'|'data'|'refinery'|'presentation'|'auditor'|'orchestrator'|'base';
export type Part={layer:Layer;name:string;does:string;code:string[];internal?:string;external?:string};

export const FRAMEWORK:Part[]=[
 // ── Raw data: the outside world's data as it comes, both ways; each source on its own; no choosing, no combining.
 {layer:'raw',name:'sources',does:'Hundreds of ready sources (public APIs, statistics agencies, registries, open data, search, web extraction), each exposed on its own with stable named output, and their health.',code:['app/public-data','app/sources','app/data-tools','app/url-content'],internal:'sourceGet (app/sources/get.ts)'},
 {layer:'raw',name:'catalog',does:'A searchable catalog of what each source holds, its formats and how to call it.',code:['app/framework/source-catalog.ts','app/framework/sources-api.ts','app/api/sources','app/api/raw','app/raw'],internal:'searchCatalog, describeSource',external:'/api/raw/v1'},
 {layer:'raw',name:'connections',does:'Outside systems both ways (a user\'s Drive, Dropbox, OneDrive, own APIs; third-party tools): what each may do, on whose authority, every transfer recorded.',code:['app/connectors','app/connections','app/storage']},
 // ── Data: store, index and answer exact queries; owns the data standards.
 {layer:'data',name:'stores',does:'The main database and its client (Postgres, or PGlite in tests), migrations, files, vector, keyword and graph indexes; create, read, update, delete.',code:['app/entity-db/index.ts','app/entity-db/client.ts','app/entity-db/schema.ts','app/entity-db/history.ts','app/entity-db/embeddings.ts','app/entity-db/repo.ts','app/entity-db/bulk.ts','app/entity-db/tools.ts']},
 {layer:'data',name:'classes',does:'System classes, common class templates, the class tree and inheritance, units, identity and duplicates.',code:['app/framework/system-classes.ts','app/framework/common-classes.ts','app/entity-db/inherit.ts','app/entity-db/class-tree.ts','app/entity-db/tree-index.ts','app/entity-db/country-subsets.ts','app/entity-db/units.ts','app/entity-db/dedup.ts','app/entity-db/metrics.ts']},
 {layer:'data',name:'write door',does:'Every write checked against its class template; outside fields aligned to template fields by program first, a model only for what the program cannot decide, decisions stored.',code:['app/framework/alignment.ts','app/framework/data-align.ts','app/framework/class-fields.ts','app/framework/template-clean.ts']},
 {layer:'data',name:'access',does:'Access to the data point: an owner and who reads and writes each member, value, relation, attribute, dataset and file; descriptors stored once; derived data readable only by those who read every input; row-level security for tenant connections.',code:['app/entity-db/access.ts','app/entity-db/scope.ts','app/framework/tenancy.ts']},
 {layer:'data',name:'data APIs',does:'Exact reads only, by a program: the address grammar (class path broad to narrow; filters, sort and ranking in the query string), members, a member, a measure over time, templates, keyword search, named queries; cached.',code:['app/framework/query.ts','app/entity-db/members.ts','app/framework/data-api.ts','app/framework/rest-params.ts','app/framework/data-internal.ts','app/framework/data-interpreter.ts','app/api/data','app/api/v1'],internal:'dataApi(name, params)',external:'/api/data/v1'},
 // ── Refinery: analyses that read the Data layer and write their results back to it.
 {layer:'refinery',name:'analyses',does:'Derived measures and composite indices (methods, versions, sensitivity; in the store\'s computeDerivedMetric), recomputed when inputs change; third-party analysis tools behind one contract.',code:['app/framework/unit-scale.ts','app/earth-engine','app/arcgis-connector','app/geo']},
 // ── Presentation: combines the Data layer\'s reads into pages; its one smart part translates questions.
 {layer:'presentation',name:'page classes and assemblies',does:'Home, directory, ranking, member and search pages; each part names the data API it reads; stored page copies rebuilt when data changes.',code:['app/framework/presentation.ts','app/entity-db/pages.ts','app/entity-db/snapshots.ts','app/entity-db/snapshot-refresh.ts','app/entity-db/fresh.ts','app/entity-db/ttl-cache.ts','app/entity-db/reserved.ts','app/entity-db/topic-text.ts','app/e','app/rankings','app/search']},
 {layer:'presentation',name:'components',does:'Tables, rankings, charts, cards, maps.',code:['app/workflows/viz']},
 {layer:'presentation',name:'reading the web',does:'Page text, addresses, languages, search engines\' needs (sitemaps, structured data).',code:['app/seo','app/i18n']},
 {layer:'presentation',name:'guide',does:'The agent readers\' words go through: words → a page that exists, with the parameters its page class declares; no page → a request to the editors; a reported problem → a request to the manager. What it decided is kept (class asked) and reused.',code:['app/framework/front.ts'],internal:'receive(words)',external:'/search'},
 {layer:'presentation',name:'question translator',does:'Words → one or more exact Data layer reads, combined; the only place a model reads.',code:['app/framework/ask.ts','app/api/question'],internal:'ask(question)',external:'/api/question'},
 // ── Auditor: enforces the layers\' standards.
 {layer:'auditor',name:'checks and gates',does:'General checks (template fit, empty classes, outliers, units, thin pages, placement), the check engine, publication gates, link checks.',code:['app/work/checks.ts','app/work/placement.ts','app/teams/qa.ts','app/ops','app/audit']},
 // ── Orchestrator: plans with the user and runs everything.
 {layer:'orchestrator',name:'work',does:'The work queue, task kinds and their gates, pools, scheduling, the agents\' tools; planning imports (class specifications, site map); this manifest.',code:['app/work','app/teams','app/api/teams','app/api/framework','app/entity-db/class-specs.ts','app/entity-db/site-map.ts','app/framework/manifest.ts']},
 {layer:'data',name:'objects',does:'The object model: every class (the platform\'s own and those agents add) with its fields, the general actions (get, list, create, update, delete, history, restore), a class\'s own actions, and the change record of every write.',code:['app/objects']},
 {layer:'orchestrator',name:'administrators\' pages',does:'Pages for the site\'s administrators, kept by the manager as data (class admin_page: a title and blocks, each one read of a class); drawn as tabs of the admin page, read as the administrator who opens them.',code:['app/framework/admin-pages.ts']},
 {layer:'orchestrator',name:'administrators\' inbox',does:'What the manager puts before the people who administer the site: requests sent to "admin" (a queue no agent takes; only the manager may write to it), shown on the admin page; an administrator\'s answer goes back to the manager as a request.',code:['app/framework/admin-inbox.ts','app/api/admin/inbox']},
 {layer:'orchestrator',name:'jobs',does:'The job script language, stored jobs and their triggers (timer, event, by hand), run reports, the event log; every background program of the platform as a job.',code:['app/jobs']},
 // ── Base: what every layer runs on.
 {layer:'base',name:'models and agents',does:'Model calls, capacity and budget; the agent loop; sandboxes; sign-in.',code:['app/llm','app/agents/loop.ts','app/agents/session.ts','app/agents/runtime.ts','app/agents/reasoning.ts','app/api/ask/ai.ts','app/sandboxes','app/components-registry/registry.ts','app/components-registry/contracts.ts','app/components-registry/chart-contracts.ts','app/components-registry/api-discovery.ts','app/components-registry/http-contracts.ts','app/chatgpt-auth.ts','app/event-stream.ts']},
 {layer:'base',name:'shared helpers',does:'Small modules with no product logic, shared by every product on the platform: file and resource contracts, the file browser, the workflow schema and its rendering preview, image and ranking helpers of the answer pipeline, streamed replies, the map publisher.',
  code:['app/resources/contracts.ts','app/resources/binary.ts','app/resources/actions.tsx','app/resources/picker.tsx','app/context-files/tree.ts','app/templates/file-browser.tsx',
   'app/workflows/schema.ts','app/workflows/component-block.ts','app/workflows/render.ts','app/workflows/preview-store.ts','app/api/ask/images.ts','app/api/ask/ranking.ts','app/chat/stream-reply.ts','app/arcgis-publisher/publish.ts','app/edition.ts','app/page-permissions.ts','app/tools/sources.ts']},
];

// The files a project provides and the framework reads (its name, edition, look, front-page links).
export const PROJECT_CONFIG=['app/site.ts','app/theme.tsx','app/explore.tsx','app/search-box.tsx','app/components/report-problem.tsx','app/use-dismiss-floating.ts'];

// What each project designs. All of it is data, made by the project's agents through the framework's tools.
export const PROJECT_DESIGNS:{layer:Layer;what:string;by:string;stored:string}[]=[
 {layer:'raw',what:'Which sources serve which class, and new sources the catalog lacks',by:'collector',stored:'recipes, source registry'},
 {layer:'data',what:'Domain classes and their templates (fields, units, match words)',by:'collector',stored:'entity_types'},
 {layer:'data',what:'Named queries for questions the raw addresses do not answer simply',by:'collector',stored:'presentation_defs (api)'},
 {layer:'data',what:'Who reads and writes a tenant\'s data',by:'the data\'s owner',stored:'acls, memberships'},
 {layer:'refinery',what:'Which analyses to run: indices, derived measures, new classes',by:'analyst (collector)',stored:'metrics (derived), analysis_methods'},
 {layer:'presentation',what:'The project\'s own page classes',by:'editor',stored:'presentation_defs (page_class)'},
 {layer:'presentation',what:'The site map: which pages exist and where',by:'editor, manager',stored:'topics'},
 {layer:'presentation',what:'Rankings: members, criteria, views',by:'editor',stored:'rankings'},
 {layer:'auditor',what:'Checks for the project\'s own kinds of problem',by:'reviewer',stored:'checks'},
 {layer:'orchestrator',what:'The plan and its priorities',by:'manager',stored:'work_tasks, platform_state'},
];

// Inside the framework, each layer reads another only through its entry points: Presentation code never names another
// layer's tables in a query. Its files, the tables it may not name, and the remaining exceptions (with why):
export const PRESENTATION_CODE=['app/framework/presentation.ts','app/framework/ask.ts','app/framework/front.ts','app/entity-db/pages.ts','app/entity-db/snapshots.ts','app/entity-db/snapshot-refresh.ts','app/entity-db/topic-text.ts','app/e','app/rankings','app/topics','app/seo','app/search'];
export const OTHER_LAYERS_TABLES=['entities','observations','relations','entity_types','metrics','sources','team_queue','work_tasks','class_counts','class_measures','field_mappings','acls','tenant_attributes','datasets','files','recipes','metric_ranks','ranking_members'];
export const LAYER_DEBT:{why:string;files:string[]}[]=[];

// Framework code that still imports code of the earlier wiki product sharing this repository. Each group says why and
// where it goes; tests fail on any import across the boundary that is not listed, and on a listed one that is gone.
export const BOUNDARY_DEBT:{why:string;edges:string[]}[]=[
 {why:"The agents' general tool set belongs to the wiki; the framework's tools are app/teams/tools.ts.",edges:[
  "app/agents/runtime.ts -> app/agents/tools.ts"]},
 {why:"The earlier wiki product's pages and generated apps (page types, component blocks, page programs, chat). To move behind the Presentation layer's component interface.",edges:[
  "app/agents/session.ts -> app/chat/session.ts",
  "app/api/ask/ai.ts -> app/dynamic/units.ts",
  "app/api/ask/ai.ts -> app/page-programs/generation-intent.ts",
  "app/components-registry/registry.ts -> app/page-programs/generation-intent.ts",
  "app/connections/google-drive/composer.ts -> app/dynamic/units.ts",
  "app/sandboxes/backend-composer.ts -> app/dynamic/units.ts",]},
 {why:"The wiki's user files and resources. To become the Raw data layer's user stores (connections).",edges:[
  "app/agents/runtime.ts -> app/context-files/server.ts",
  "app/arcgis-connector/execute.ts -> app/resources/service.ts",
  "app/arcgis-connector/shapefile.ts -> app/context-files/server.ts",
  "app/arcgis-connector/shapefile.ts -> app/resources/service.ts",
  "app/data-tools/save.ts -> app/context-files/store.ts",]},
 {why:"The wiki's answer pipeline helpers. Framework code calls models through app/llm.",edges:[
  "app/api/ask/ai.ts -> app/api/ask/answer-quality.ts",]},
];
