import {looseJson,normalizeArgs} from '@/app/data-tools/args';
import type {AgentContext} from '@/app/components-registry/registry';
import {entityDb} from '@/app/entity-db/client';
import {entityTools,entityToolNames,runEntityTool} from '@/app/entity-db/tools';
import {listMetrics,normalizeType,retractObservations,createEditor,addRoadmapItem,listRoadmap,updateRoadmapItem,listInbox,triageInbox,type RoadmapKind} from '@/app/entity-db/repo';
import type {Queryable} from '@/app/entity-db/client';
import {dataTools,runDataTool} from '@/app/data-tools';
import {publicSourceTools,listPublicSources,callPublicSource} from '@/app/public-data/service';
import {siteUrl} from '@/app/site';
import {seenFrom,noReach} from '@/app/jobs/programs';
import {requireCurated,curatedUrl,notCurated,uncuratedSteps} from '@/app/raw/curated';
import {saveEntityType,getEntityType,listEntityTypes,saveRankingDef,listRankingDefs,saveRecipe,getRecipe,listRecipes,topicBrief,recordDecision,setTopicBrief} from './config';
import {runRecipe,parseSteps,checkRecipe,RECIPE_TOOLS} from './recipes';
import {embedRankings} from './config';
import {getEmbedder,setEmbedder} from '@/app/entity-db/embeddings';
import {storedEmbedDim} from '@/app/entity-db/schema';
import {embedder as llmEmbedder} from '@/app/llm';
async function embedNow(rankingId:string){const db=await entityDb();if(!getEmbedder())setEmbedder(t=>llmEmbedder()(t));const e=getEmbedder();if(e)await embedRankings(db,e,await storedEmbedDim(db),1,rankingId);}
// Tools of a topic team. Everyone explores with the public sources, data tools and entity database;
// the collector writes schemas and recipes and runs them, the editor writes templates and ranking
// definitions, the reviewer reads everything and opens rendered pages. Strict schemas: every property
// is required; JSON values are passed as JSON strings; "" means not given.
export type Role='editor'|'collector'|'reviewer'|'manager'|'keeper';
const tool=(name:string,description:string,properties:Record<string,unknown>)=>({type:'function' as const,name,description,strict:true,parameters:{type:'object',additionalProperties:false,properties,required:Object.keys(properties)}});
const string={type:'string'},integer={type:'integer'},boolean={type:'boolean'};
const FORMAT='Format: docs/rankwiki-templates.md (also returned by team_state as "formats").';

const teamTools={
 team_state:tool('team_state','The topic\'s current state: entity types (schema, template, status, entity count), ranking definitions, recipes with their last run, metrics (key, label, unit, entities with a value, periods covered) and the formats of templates, schemas, rankings and recipes. Call it first. type: "" for all types of the topic.',{type:string}),
 coverage:tool('coverage','Check the data of one entity type: entity count against expected (the universe), and for each metric how many entities have a value, the latest period, the range of periods, and sample entities that lack it; possible duplicates (same normalized name); and whether the data refreshes by itself — metrics no recipe loads, recipes that never ran or failed (recipeProblems must be empty). metrics: comma list ("" = every metric with data for the type). expected: the size of the universe (0 unknown).',{type:string,metrics:string,expected:integer}),
 set_entity_schema:tool('set_entity_schema','Collector: record the schema of an entity type — identity rules, metrics (key, label, unit in base units, order, format, source, history), attributes, relations, the universe (authoritative membership list and expected count). '+FORMAT+' schemaJson: JSON object string.',{type:string,label:string,plural:string,description:string,schemaJson:string}),
 save_recipe:tool('save_recipe','Collector: save a recipe — the ordered tool calls that fetch, clean and load one source into the entity database; the crawler runs it on its schedule with no model. stepsJson: JSON array string of {id, tool, args}; tools: '+RECIPE_TOOLS.join(', ')+'; get data from any source with {tool:"source_get", args:{source, operation, params:{…}}} (the same call for connectors, MCP sources and profiled sources; source_describe lists their operations and parameters); for a profiled source you may also use {tool:"from_source", args:{source:<its url>, params:{…the parameters of its tool_spec: country, indicator, year…}, …select/tableIndex/pages to narrow}} (the profile holds how to fetch it, so the recipe keeps working when the source changes); args are the same as when you call the tool (object values allowed); "$<step id>" passes that step\'s dataset id. Build and test the calls yourself first, then save the working sequence. schedule: daily | weekly | monthly | yearly.',{type:string,name:string,description:string,stepsJson:string,schedule:string}),
 run_recipe:tool('run_recipe','Collector: run a saved recipe now (as the crawler does) and return each step\'s result (row counts, entities inserted/merged, observations, errors).',{type:string,name:string}),
 set_entity_template:tool('set_entity_template','Editor: save the page template of an entity type — lead sentence patterns, card items, sections. Every page of the type is rendered from it by the platform. '+FORMAT+' templateJson: JSON object string.',{type:string,label:string,plural:string,templateJson:string}),
 save_ranking:tool('save_ranking','Editor: save a ranking definition (create or update by slug) on a page of the site map (configJson "page": its slug; default: the page you work on). Rendered at /rankings/<slug> from the entity database. title: "<scope as a singular noun> Rankings" (never "Top…", no criterion). scopeJson: {"type": "...", "filters": {...}} (filters as for entity_search, e.g. {"region":"Europe & Central Asia"}). criteria: comma list of metric keys (every measure of the class, must have data). configJson: {"default": key, "themes": {metric: theme} (groups criteria in the picker, e.g. "Economy"), "views": "auto", "period": "all", "group": attribute, "lead": pattern, "about": [patterns], "related": [slugs]}. '+FORMAT,{slug:string,title:string,scopeJson:string,criteria:string,configJson:string}),
 save_plan:tool('save_plan','Editor: add items to the topic plan (roadmap) — what the team does next. kind: "ranking" (a ranking to create or extend), "entity_pages" (a set of entities that must have pages, e.g. every country, or the cities over 1 million), "ingest" (entities or data the collector must collect next — the collector works from these), "refresh" (data to update on a cadence). Decide from the topic\'s scope, coverage gaps and readers\' queries (read_inbox). itemsJson: JSON array string of {kind, title, spec: object with the details (type, filters, metrics, sources, why), priority 0–100, cadence: "" | daily | weekly | monthly | yearly}.',{itemsJson:string}),
 close_plan_items:tool('close_plan_items','Mark plan items done or cancelled (editor: any item; collector: ingest/refresh items it has completed). idsJson: JSON array string of item ids. status: done | cancelled. note: what was done or why not.',{idsJson:string,status:string,note:string}),
 missing_pages:tool('missing_pages','Editor: entities that other pages mention (as related entities: capital, brand, located in…) but that have no page yet, because their type has no published template or has not been collected — grouped by type with how often they are mentioned and the most-mentioned names. Each new page here is linked from every page that mentions it at once. Plan them (save_plan: "ingest" for the collector, then a template) by how much they connect. type: "" for all types.',{type:string}),
 read_inbox:tool('read_inbox','Editor: readers\' queries the router could not serve and sent to this topic (no page and no data yet), newest first, with how often each was asked. Turn the worthwhile ones into plan items (save_plan), then mark them read with triage_queries.',{limit:integer}),
 triage_queries:tool('triage_queries','Editor: mark inbox queries as read. idsJson: JSON array string of inbox ids. note: the decision (e.g. "planned: ingest every perfume of Chanel" or "out of scope").',{idsJson:string,note:string}),
 record_decision:tool('record_decision','Record how a conflict was resolved — between the brief and the platform rules, between the brief and what the data allows, or between team members — so the reviewer judges the work against it. conflict: what clashed. decision: what was done. why: the reason readers are served best this way.',{conflict:string,decision:string,why:string}),
 set_topic_brief:tool('set_topic_brief','Manager: rewrite the topic brief (what the topic covers and what its pages must offer). The team works from it from the next step on.',{brief:string}),
 retract_observations:tool('retract_observations','Collector: withdraw observations the team has ruled out, e.g. a metric loaded from a less authoritative or superseded source. Removes every observation of one metric for one entity type whose source starts with source, or (keepSource) every one whose source does NOT start with keepSource; period limits it to one period. Snapshots, ranks and pages update at once. Read the source names with entity_get first, and fix the recipe that loaded them or they return on its next run. Use empty strings for unused fields.',{type:string,metric:string,source:string,keepSource:string,period:string}),
 create_page:tool('create_page','Editor: add a page to the site map (the presentation layer, separate from the class tree): under the page parentSlug, showing a class of the class tree (classKey) or a view of it (filtersJson: attribute conditions, "{}" for the whole class). The page holds rankings you then save with save_ranking (its topic). A class gets one page of its own; a view may sit anywhere readers look for it.',{slug:string,name:string,description:string,parentSlug:string,classKey:string,filtersJson:string}),
 propose_subtopics:tool('propose_subtopics','Editor: propose subtopics of this node — each ONE value of the node\'s split attribute (team_state → trunk.split; e.g. football players split by league → Premier League players, La Liga players), with its own team. Subtopics of a node never overlap: every entity sits at exactly one place in the tree. A grouping by any other criterion is a view, not a subtopic: save_ranking with filters on attributes (ask the collector for the attribute when the data lacks it). The manager approves, rejects or asks for a revision in its daily review; the decision appears in team_state → topic.decisions. itemsJson: JSON array string of {slug, name, division (the split attribute — the same for all items and this node\'s existing subtopics), basis (the value and the classification it comes from), brief (what it ranks, its universe, criteria and likely sources), why (data and demand)}.',{itemsJson:string}),
 define_interface:tool('define_interface','Editor: define an interface for this topic\'s class — a class-level grouping by any criterion other than the tree\'s division, which classes implement (set_interfaces: the class and all its subclasses are members) or single entities implement (tag_entities) (gaming laptops, research universities, budget phones, Ivy League, EU member states). Its members get its ranking pages: save_ranking with scope {"type": "<the tag>"} (filters allowed too). It may add attributes and metrics its members need (the collector loads them for the members). type: lower_case name ("gaming_laptop"). appliesTo: the class it marks ("" = this topic\'s main type). rule: exactly what makes an entity one, checkable, with its source (40+ characters). attributesJson / metricsJson: JSON arrays as in set_entity_schema ("[]" for none). Calling again with the same type updates it (adds only).',{type:string,label:string,plural:string,appliesTo:string,rule:string,attributesJson:string,metricsJson:string,why:string}),
 tag_entities:tool('tag_entities','Editor or collector: put entities of the tag\'s class into a tag (or take them out with remove=true), following the tag\'s rule. entitiesJson: JSON array of entity names, numbers or ids ("[]" when using filters). filtersJson: entity filters as for entity_search that select every member at once (e.g. {"gpu_class":"dedicated"}), or "{}". evidence: the source URL or the attribute values that put them in the tag. Returns how many were tagged and the names not found.',{iface:string,entitiesJson:string,filtersJson:string,evidence:string,remove:boolean}),
 set_interfaces:tool('set_interfaces','Editor: declare the interfaces an entity type has besides its parent (mixins): sets of attributes, metrics, indices, sections and sources it also needs — e.g. a military drone (under military equipment) also has the aircraft interface; a smartwatch (under wearables) also the watch interface. Interfaces are inherited by every subtype. Only existing interfaces (list_interfaces); the type keeps its parent. interfacesJson: JSON array string of interface type names (the full list for this type).',{type:string,interfacesJson:string,why:string}),
 list_interfaces:tool('list_interfaces','List the interfaces (mixins) a type can declare with set_interfaces: their names, what they cover.',{}),
 request_access:tool('request_access','Ask the operators for access you need to collect data well: an API key or token (free registration), an account, a paid plan, a data licence, or a raised quota (web search, a rate-limited API). One request per service; requests from different teams for the same service are merged, so the operators see how many topics need it. service: the provider name ("YouTube Data API", "Kakaku.com"). url: its sign-up or API docs page. need: key | account | paid_plan | licence | quota. why: what data it gives this topic and for which markets. alternatives: what you tried instead and why it falls short. Keep working with what is available meanwhile. When a key is granted it appears in team_state → keys as SOURCE_KEY_<SERVICE> (e.g. SOURCE_KEY_KAKAKU): use it as {{secret:SOURCE_KEY_KAKAKU}} in fetch_data urls/headers and bulk_import urls; you never see the value.',{service:string,url:string,need:string,why:string,alternatives:string}),
 propose_check:tool('propose_check','Add a check: a kind of problem that can recur, found everywhere by one read-only SQL query (SELECT or WITH … SELECT, no semicolons) that returns a column target (a class key for object "class" — "class:<key>" when the kind is page_build — or a page slug for object "page") and optionally detail (what is wrong there). Tables: entity_types (type, schema jsonb: kind, extends, splitBy, metrics, attributes), entities (id, type, name, attributes jsonb), observations (entity_id, metric, value, period, source), topics (slug, parent_id, scope, status), rankings (slug, topic_id, scope, criteria text[], status), recipes (type, name, status, last_result), work_tasks. The check runs on trial (counted, no tasks) until a reviewer confirms its findings; then every failing class or page gets a task of the kind you name. object: "class" or "page". kind: the task that fixes a failing object (class_fields, class_members, data_verify, source_repair, page_fix, page_refresh, page_view…). why: the problem and why it matters to readers. severity: 0–60, how bad one failure is.',{title:string,object:string,kind:string,sql:string,why:string,severity:integer}),
 report_issue:tool('report_issue','Report a problem you cannot solve yourself. It goes to the manager, who settles it or has another layer do so; only the manager puts a matter before the people who administer the site, and only what a person must do (then tried, cannot and needed are required). Typical: a source that needs a login, payment or a key; a site that blocks automated reading; a platform feature or tool that is missing or broken; rules that contradict each other. Say what you tried. Do not report what you can fix yourself; keep working on the rest. severity: blocker (the topic cannot progress), major, minor.',{title:string,detail:string,severity:string,tried:{type:'string',description:'The manager only (others: ""): what you and the other agents did about it.'},cannot:{type:'string',description:'The manager only (others: ""): why no agent can do the rest.'},needed:{type:'string',description:'The manager only (others: ""): the one thing a person must do.'}}),
 site_search:tool('site_search','Search inside one website with our own index — use it whenever you know (or web_search found) the site that holds the data: statistics offices, registries, data portals, federations. It lists the site\'s pages (sitemaps, the Internet Archive\'s index, links), reads them politely in the background, and finds pages and data files by words in their address, title, text and linked files. Free and unlimited, unlike web_search: find the site once with web_search, then search inside it with site_search. site: a domain or an address on it. Returns pages with snippets and the data files they link to.',{site:string,query:string,count:integer}),
 web_search:tool('web_search','Search the web (any language) to discover data sources: statistics offices, regulators, industry associations, registries, official catalogs, retailers and spec sites, open data dumps. Search in English AND in the local languages of the main markets (e.g. "拖拉机 销量 数据", "ट्रैक्टर बिक्री आंकड़े", "トラクター 出荷 統計"). Returns titles, URLs and snippets; open promising ones with fetch_data / browse_page. count: 1–10.',{query:string,count:integer}),
 source_catalog:tool('source_catalog','The Raw data layer\'s catalog: search every ready source on its own — connector operations, verified sources (what they hold, native fields, how to call them) and every statistics-agency dataflow — ranked by how well they offer what you want and by their recent health. what: the fields wanted, comma-separated ("unemployment rate, labour force"); kind: the kind of thing ("country"); country: a country the data must cover, or "". Then read the chosen source\'s operations and formats (source_describe, source_profile) and fetch it (source_get). The catalog never chooses or combines for you.',{what:string,kind:string,country:string}),
 presentation:tool('presentation','What pages and programs can read and show: the Data layer\'s APIs (the framework\'s raw APIs and ask, and this project\'s named queries), the framework\'s page assemblies, and the page classes (framework and this project\'s). Read it before designing: add only what the framework does not already give.',{}),
 define_api:tool('define_api','Collector (the Data layer): add (or change) one of this project\'s named queries in the Data layer — a query template with parameters, served at /api/v1/{name}, for a question the raw addresses (/api/v1/data/{class path}?conditions) do not answer simply. defJson: {"name": "tallest-in-country", "means": "what it answers", "params": {"country": "country name"}, "query": {"find": "building", "where": {"country": "{country}"}, "sort": "height desc", "fields": ["height"], "limit": 20}, "public": true, "cacheSeconds": 300}. {param} placeholders are filled from the call. Use the raw addresses when they already answer it.',{defJson:string}),
 define_page_class:tool('define_page_class','Editor: add (or change) one of this project\'s page classes — a template whose parts each name the data API (or framework assembly) that fills them. defJson: {"name": "head-to-head", "means": "two members side by side", "path": "/compare/{a}/{b}", "outputs": ["web"], "parts": [{"part": "left", "api": "member", "params": {"class": "{class}", "member": "{a}"}, "means": "first member"}, {"part": "right", "api": "member", "params": {"class": "{class}", "member": "{b}"}, "means": "second member"}]}. Every api must exist: a data API (framework or this project) or a framework assembly.',{defJson:string}),
 data_query:tool('data_query','The Data layer\'s interface: ask our own stores for data in the framework\'s query language — never name a table or store. queryJson: {"find": a class ("country", "smartphone"), "fields": [measures and attributes], "where": {field: value | [values] | {">": n}}, "period": "latest" | a year | "all", "sort": "field desc", "limit": n, "related": {"to": an entity name, "by": a predicate}, "like": an entity name or a description (similar in meaning), "search": words (keyword match); where.name finds by name or alias; find "*" for any kind}. The query is split into lookups on the indexes it needs and combined (all must hold). Returns one JSON object: shape, data (records; each measured value as {value, unit, period, source}), count, schema, plan (each index used and what it found), provenance, paging.',{queryJson:string}),
 source_describe:tool('source_describe','The Raw data layer\'s interface, step 1: what a source offers — its operations and each operation\'s parameters, what it provides and its native fields. source: a studied source id (raw_spec lists them: openalex, sdmx, "portal:data.gov.uk", "private:notion" — a platform read through the user\'s own connection; its spec is the contract: parameters it does not describe are refused, required ones must be given), a built-in or MCP source id, a catalogue id, or a profiled source\'s address or site.',{source:string}),
 source_get:tool('source_get','The Raw data layer\'s interface, step 2: get data from any source the same way — an API, a file, a page, a crawl, a statistics standard, an MCP server or a built-in connector. Returns one JSON object: shape (records, document, graph, files, text), data (the content when small; a sample when large), ref (the dataset or file holding all of it), count, schema (any nesting), columns (name, type, unit, meaning), provenance and paging. Map the fields to the class template and load them (entity_upsert with datasetId = ref.dataset). paramsJson: the operation\'s parameters as a JSON object ("{}" for none); select: an optional JSONata selection; operation: "" for a profiled source\'s default. A studied source (raw_spec) is called with exactly its spec\'s parameters; a portal source has its portal fixed.',{source:string,operation:string,paramsJson:string,select:string}),
 source_profile:tool('source_profile','The platform\'s profile of a source (Raw data layer, shared by every project): what it provides and how to call it as a tool (method.tool_spec: provides, url_template and its params — country, indicator, year …), how to fetch it (method: the tool and its arguments, render or not), what it holds in its own terms (native fields with meaning, unit and an example; rows; a sample), coverage, update frequency and terms; or the profiles of every source a class uses (type), or search the platform\'s catalog of profiled sources by subject, country or kind (q, e.g. "population China", "company registry", "retail electronics"). Read it before collecting from a source, use its method as it is and map its native fields to the class template — do not research fetching again. Give one of source, type or q ("" for the others).',{source:string,type:string,q:string}),
 audit_class:tool('audit_class','The Auditor\'s program checks on a class\'s data (binding: a blocker fails acceptance): sources 3× apart on one member\'s measure, values no real thing can have (by unit: an area beyond the Earth\'s, a height above Everest), values outside the field\'s declared range, values 1,000× the class median, twin members (Lake X / X), and the top 15 of the main ranking with values and sources for your independent check. Run it first when auditing, and as a collector before you finish.',{type:string}),
 raw_spec:tool('raw_spec','A studied source of the Raw data layer: who publishes it, its terms and access, each operation\'s parameters (meaning, values), returned fields (meaning, unit), examples and pitfalls; its live check state and the keeper\'s notes. Read it before writing a recipe on the source: it tells exactly which operation and parameters get the data wanted. id: the source id (e.g. "openalex", "portal:data.gov.uk"); "" lists the studied sources — filter that list with query (words in name, publisher or coverage) and country (ISO2), since there are hundreds (every open data portal is one); "" for no filter.',{id:string,query:{type:'string'},country:{type:'string'}}),
 raw_note:tool('raw_note','Record a finding about a studied source (keeper): what you saw, the call that shows it, and what its spec should say now (a field renamed, a unit changed, an endpoint moved, access refused, a better first-hand source).',{id:string,saw:string,call:string,specShouldSay:string}),
 source_status:tool('source_status','The Sources register: whether a source is open (ok), refuses automated access (blocked), is rate limited, down, or its rules fail, over the last 7 days of every collector\'s requests, with how it is reached (api, bulk, page, render, archive) and the open backups that already feed the same classes. Check it before building on a source, and when a fetch fails. source: an address or host ("" for none); type: a class key to list every source of that class ("" for none).',{source:string,type:string}),
 find_sources:tool('find_sources','Search the world directory of public data sources (international bodies, the statistics office of every large country, regulators, registries, stock exchanges, local retailers and spec sites, bulk dumps) by subject words and country. query: e.g. "tractors sales", "drug approvals", "company registry". country: ISO code or name ("IN", "Japan") or "" for all. Entries are leads: open them before relying on them.',{query:string,country:string}),
 quality_check:tool('quality_check','The program\'s quality gate for this topic\'s rankings (binding: a ranking with a finding is not published): too few entities, criteria measured for too few of them, one country\'s data under a worldwide title. Run it before reporting.',{}),
 declare_no_history:tool('declare_no_history','Collector: declare that a metric has no history anywhere — only after you looked for earlier years in its source and in other sources. Clears it from coverage.historyGaps. sourcesTried: the sources you checked for earlier years and what each offers (at least two, with addresses).',{type:string,metric:string,sourcesTried:string}),
 record_universe_check:tool('record_universe_check','Collector: record one cross-check of a class\'s membership against an independent list (a registry, an official directory, a federation\'s roster, Wikidata, an industry database): how many entities that list has (listed), how many of them the class already holds (matched, after loading the missing ones), and a sample of those still missing with why (not eligible under the admission standard, defunct, not findable). A class\'s member list is complete only when at least two independent lists agree with it (matched ≥ 90% of listed).',{type:string,source:string,url:string,listed:integer,matched:integer,missingSample:string}),
 record_sources:tool('record_sources','Collector: record your source survey in the topic\'s source register — every candidate source you examined, chosen or not, so later runs and reviews build on it. itemsJson: JSON array string of {url, name, kind (statistics|regulator|registry|association|catalog|retail|spec_site|dataset|api|other), countries (e.g. "CN, IN" or "world"), covers (what entities and fields, how many, which years), format (api|bulk|csv|html), decision (chosen|rejected|candidate), reason}.',{itemsJson:string}),
 view_page:tool('view_page','Open a page of this site in a real browser, as a reader sees it: screenshots on a desktop (1280px) and a phone (390px) come back as images, with script errors and whether anything is wider than the screen. Look at every part a reader sees — the title and lead, the podium, the table, the charts, the year and criterion pickers, the about text — and judge it as a reader. It also returns the page\'s full text (with every table row, also those on later pages) and each chart\'s words (axes, legend): read both, the pictures for how it looks and the text for what it says. path: e.g. "/geography/countries" or "/rankings/country-rankings?rank=gdp". textFrom: 0, or where to continue a long text (24,000 characters a call).',{path:string,textFrom:integer}),
 preview_page:tool('preview_page','Open a page of this site as a reader or crawler sees it (server-rendered HTML, no scripts): returns status, title, the visible text (first 8,000 characters), the number of table rows, charts and links. path: e.g. "/rankings/country-rankings", "/rankings/country-rankings?year=2005", "/e/country/france".',{path:string}),
 // ── Shared by every layer (app/jobs): the tool index, messages, jobs. ──
 tool_get:tool('tool_get','The index of the tools a job script may call from your layer (the operations of your own layer and those open to all; every tool is an action of a class, called as <class>.<action>({…}), e.g. entity.merge_duplicates({limit: 300}) or source.check({})). name: "" lists them by layer with one line each; a tool name returns its description; any other word searches names and descriptions.',{name:string}),
 msg_send:tool('msg_send','Send a message — the one way to ask anything of another part of the platform. topic: what it is about (lowercase, dots or underscores: a kind of work such as page_fix, or a fact such as data.changed). to: "" publishes it (the router delivers it to whoever is subscribed to the topic: the layer that does that work, the jobs listening); or name one layer to receive it: source, data, refine, present, audit, work. target: the object it concerns (a class key, a page, a source, a job). bodyJson: JSON object with the content. You do not wait for an answer: the outcome comes back as a message.',{topic:string,to:string,target:string,bodyJson:string,priority:integer}),
 msg_queue:tool('msg_queue','Your layer\'s message queue: what waits (highest priority first, with how many requests merged into each) and what is being processed now.',{limit:integer}),
 job_get:tool('job_get','Jobs: the background programs of the platform and the ones agents wrote — each a script of tool calls with triggers (a timer, a message, by hand). id: "" lists the jobs you can read (what each does, its triggers, how its last run ended); a job id returns its script, triggers, waiting messages and the reports of its last runs (result, returned value, failing line, every tool call).',{id:string}),
 job_set:tool('job_set','Write or change a job of your layer. id: "<layer>.<name>". script: the job script (only tool calls have effects; let, if/else, for, while, try/catch, fn, return, stop(reason, evidence), run("other.job", args); see tool_get for the tools). triggersJson: JSON array, e.g. [{"every":"1h"}] or [{"on":"data.changed"}] ([] = by hand only); a message job gets args.message = {topic, target, targets, merged, items}. status: active | paused. restore: true puts a built-in job back to its default (other fields ignored). Leave script or triggersJson empty ("") to keep what is stored. The script is checked before it is saved; problems come back as errors.',{id:string,title:string,script:string,triggersJson:string,status:string,restore:boolean,reason:string}),
 job_run:tool('job_run','Run a job of your layer now and get its report: ok, returned value, the failing line and message, stop reason and evidence, every tool call. argsJson: JSON object passed to the script as args ("{}" for none).',{id:string,argsJson:string}),
 // ── Objects (app/objects): everything the platform holds is an object of a class; one set of actions for every class. ──
 obj_class:tool('obj_class','The classes of the platform. Everything it holds is an object of a class: a class has fields (data), general actions (get, list, create, update, delete, history, restore) and its own actions. name: "" lists the classes you can read (layer, meaning, own actions); a class name returns its fields, what you may do to its objects, and its own actions. A class belongs to a layer: that layer writes it (the manager writes every layer). Layers meet only in the data layer: the way in (io_in), the way out (io_out) and the refinery read themselves and the data layer, not each other. To add a class of your layer, obj_create an object of class "class": dataJson {"name","layer","title","means","fields":[{"key","type":"text|number|date|flag|list|json|ref","means","required","unique","ref"}],"history":"full|limited|none"}. A class\'s methods are written in the class: "methods":[{"name":"scale","means":"…","script":"<script>","static":false}] — called as <class>.scale({id, …}), the script runs at once and returns its value (it gets args.id, args.this = the object\'s fields, and the other arguments); called by its own layer a method may write; called from another layer it only reads (a method that writes is refused there — send a message instead). A job is a different thing: a background program of a layer (obj_create class "job"). The message queue holds the parts together. The kinds of message are fixed (obj_class with name "" lists them): "<class>.changed" on every write of a class, job.done / job.failed / task.done / task.failed when work ends, the timers, and a request to another layer (msg_send; in a script: emit request({to, about, body})). Nobody defines new kinds: to announce something, change a field or create an object that records it, and others listen to that class\'s changes. Any layer may listen to any class. The agents themselves are objects of class "agent" (kept by the manager, who may add one: its id, the layers it works in, what it is there for; a request may be sent to an agent by its id): each one\'s "listens" names the messages that are put in its queue when sent. The layers are objects of class "layer". A job that should react has triggers [{"on":"<class>.changed"}], optionally narrowed with "action":"create|update|delete" and "field":"<a field that changed>" (it runs once for a burst and gets the objects in args.message.targets). obj_act on class "message", action "map", shows which jobs listen to what.',{name:string}),
 obj_get:tool('obj_get','One object of a class, by id.',{class:string,id:string}),
 obj_list:tool('obj_list','Objects of a class. queryJson: JSON object, all parts optional — where: {"field": value} or {"field": {"gt"|"gte"|"lt"|"lte"|"ne"|"in"|"contains"|"prefix"|"empty": …}}, {"or": [{…},{…}]} for alternatives; q: words to find in the text fields; sort: ["-field"] (minus = descending); fields: the fields to return; limit (50, at most 500), offset; count: true adds the total. Statistics instead of rows: group: ["field"], agg: {"n": "count", "total": "sum:field"} (count, sum, avg, min, max). "{}" lists the latest.',{class:string,queryJson:string}),
 obj_create:tool('obj_create','Add an object to a class of your layer. id: "" lets the platform assign one. dataJson: JSON object of field values (obj_class names the fields); or a JSON array of up to 500 {"id","data"} items to add many at once. reason: why (kept in the change record).',{class:string,id:string,dataJson:string,reason:string}),
 obj_update:tool('obj_update','Change fields of an object of your layer. dataJson: JSON object with only the fields to change (null removes a field). reason: why (kept in the change record). A class may have a yes/no field your layer fills in on another layer\'s objects (obj_class shows it: by: "<your layer>"), an approval for example: set it here with {"approved": true}; it is cleared when the object changes, and the platform refuses the actions that need it while it is not true. Your layer may add such a field to any class you can read: obj_update on class "class", the full fields list plus {"key","type":"flag","by":"<your layer>","means","needed_for":["<action>"]}.',{class:string,id:string,dataJson:string,reason:string}),
 obj_delete:tool('obj_delete','Delete an object of your layer. reason: why (kept in the change record; obj_history with restoreVersion brings it back while its history is kept).',{class:string,id:string,reason:string}),
 obj_history:tool('obj_history','The versions of an object: which fields changed from what to what, who, why. restoreVersion: 0 to only read; a version number puts the object back to how it was at that version (needs reason).',{class:string,id:string,restoreVersion:integer,reason:string}),
 call:tool('call','Call a method of a class or of an object — the one way to do anything on the platform. method: "<class>.<action>". argsJson: a JSON object of its arguments ("{}" for none). Start with class.list {} (the classes, the kinds of message, what you may write) and class.get {"id":"<class>"} (a class\'s fields and methods). On every class: <class>.get {"id"}, <class>.list {"where":{…},"sort","limit","fields"}, <class>.history {"id"}; on the classes of your own layer also <class>.create {"id","data":{…},"reason"}, <class>.update {"id","data","reason"}, <class>.delete {"id","reason"}, <class>.restore {"id","version","reason"}. A method of an object names the object: <class>.<method> {"id":"…", …}. To add classes and jobs: class.define {"source":"<text in the platform\'s language>","reason"} — e.g. source "class note {\\n  text: text, required\\n  method shout() { return upper(this.text) }\\n}\\njob data.note_watch on changed where class = note { return args.message.targets }" (a field is "<name>: <type>", a method "method <name>(<parameters>) { … }" with this = the object\'s fields and self = the class). To run a job of your layer: job.run {"id"}. To ask another layer or agent for something: request.emit {"to":"<layer or agent>","about":"<an object>","body":{…}}. What waits for you: task.list {"where":{"pool":"<your id>","status":"queued"}}. Data comes in from the studied sources: source.find {"what"}, source.spec {"id"}, source.fetch {"id","operation","params"}; what is stored is asked with entity.query; what pages can show and how a class of pages is defined: page.offer, page.define_class, page.define_api.',{method:string,argsJson:string}),
 obj_act:tool('obj_act','Run one of a class\'s own actions (obj_class lists them): a platform operation or a method written in the class. id: the object it acts on ("" when the action is about the whole class). argsJson: JSON object of arguments ("{}" for none).',{class:string,action:string,id:string,argsJson:string}),
};
const ROLE_TOOLS:Record<Role,string[]>={
 collector:['team_state','coverage','data_query','presentation','define_api','source_catalog','raw_spec','quality_check','audit_class','source_describe','source_get','source_profile','site_search','web_search','find_sources','source_status','record_sources','record_universe_check','declare_no_history','set_entity_schema','save_recipe','run_recipe','retract_observations','close_plan_items','request_access','propose_check','report_issue'],
 editor:['team_state','coverage','data_query','presentation','define_page_class','quality_check','set_entity_template','save_ranking','save_plan','close_plan_items','missing_pages','read_inbox','triage_queries','record_decision','view_page','preview_page','propose_subtopics','create_page','propose_check','report_issue'],
 // The source keeper looks after the Raw data layer: each source's spec, its live checks, its changes and alternatives.
 keeper:['source_catalog','source_describe','source_get','source_profile','source_status','find_sources','web_search','site_search','raw_spec','raw_note'],
 reviewer:['team_state','coverage','data_query','quality_check','audit_class','web_search','site_search','view_page','preview_page','propose_check','report_issue'],
 manager:['team_state','coverage','data_query','audit_class','preview_page','record_decision','set_topic_brief','propose_check','report_issue'],
};
// Data tools without save_data (that writes Page files); the reviewer reads, never writes.
const EXPLORE=[...publicSourceTools,...dataTools.filter(t=>t.name!=='save_data')];
const ENTITY_READ=['entity_search','entity_get','metric_table','metric_sensitivity'];
// All data is the collector's: measured metrics and derived data (composite indices, analyses); the editor reads and presents them.
// Curated sources only (app/raw/curated.ts): outside the source maintainer, nobody gets the raw fetching tools, the
// legacy connector calls or the catalogue of uncurated leads; data comes in through source_get on curated sources.
const CURATED_EXPLORE=['query_data','describe_data'],UNCURATED_TOOLS=['source_profile','find_sources'];
const COMMON_TOOLS=['tool_get','msg_send','msg_queue','job_get','job_set','job_run','obj_class','obj_get','obj_list','obj_create','obj_update','obj_delete','obj_history','obj_act','call'];
// The layers each role writes jobs in, and the layers whose jobs it may see (its own and those below).
const ALL_LAYERS=['io_in','data','refine','io_out','audit','work'];
// Every agent reads every layer and writes its own; the manager writes every layer.
const ROLE_WRITES:Record<Role,string[]>={keeper:['io_in'],collector:['data','refine'],editor:['io_out'],reviewer:['audit'],manager:ALL_LAYERS};
// What each reads: a spoke (the way in, the way out) reaches itself and the data layer, not the other spokes.
const ROLE_SEES=Object.fromEntries(Object.entries(ROLE_WRITES).map(([r,w])=>[r,seenFrom(w)])) as Record<Role,string[]>;
export function teamToolDefs(role:Role){
 const explore=role!=='keeper'?EXPLORE.filter(t=>CURATED_EXPLORE.includes(t.name)):EXPLORE;
 const own=role!=='keeper'?ROLE_TOOLS[role].filter(n=>!UNCURATED_TOOLS.includes(n)):ROLE_TOOLS[role];
 const entity=entityTools.filter(t=>role==='reviewer'||role==='manager'?ENTITY_READ.includes(t.name):role==='editor'?ENTITY_READ.includes(t.name):true);
 return [...explore,...entity,...[...own,...(process.env.JOBS!=='0'?COMMON_TOOLS:[])].map(n=>teamTools[n as keyof typeof teamTools])];
}

// The work a role does, by name (without the general tools of the platform).
export const roleWork=(role:Role)=>teamToolDefs(role).map(t=>t.name).filter(n=>!COMMON_TOOLS.includes(n));
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const json=(v:unknown,what:string):any=>{try{const o=looseJson(v);if(o===undefined)throw 0;return o;}catch{throw Error(what+' must be valid JSON (a JSON '+(/steps|items/i.test(what)?'array':'object')+' written as text; inside strings, escape quotes as \\" and line breaks as \\n).');}};
// The topic's editor record (owner of the plan and the inbox), created on first use.
export async function topicEditorId(db:Queryable,topicId:string|null):Promise<string|null>{
 if(!topicId)return null;
 const r=await db.query<{id:string}>('select id from editors where topic_id=$1::uuid order by created_at limit 1',[topicId]);
 return r.rows[0]?.id??(await createEditor(db,{topicId})).id;
}
async function teamState(type:string,topicId:string|null){
 const db=await entityDb();
 const editorId=await topicEditorId(db,topicId);
 const types=(await listEntityTypes(db,topicId)).filter(t=>!type||t.type===normalizeType(type));
 const counts=await typeCounts(db);
 // From the measures summary (refreshed in the background), not a scan of every value on each call.
 const {classMeasures}=await import('@/app/framework/data-internal');
 const cm=await classMeasures(db,type?[normalizeType(type)]:types.map(t=>t.type));
 const byMetric=new Map<string,{metric:string;entities:number;first:string;last:string}>();
 for(const r of cm){const x=byMetric.get(r.metric);if(!x)byMetric.set(r.metric,{metric:r.metric,entities:r.entities,first:r.first,last:r.last});else{x.entities+=r.entities;if(r.first<x.first)x.first=r.first;if(r.last>x.last)x.last=r.last;}}
 const defs=new Map((await db.query<{key:string;label:string;unit:string;kind:string}>(`select key, label, unit, kind from metrics where version=1 and key = any($1::text[])`,[[...byMetric.keys()]])).rows.map(r=>[r.key,r]));
 const metrics=[...byMetric.values()].slice(0,200).map(x=>({...x,label:defs.get(x.metric)?.label??null,unit:defs.get(x.metric)?.unit??null,kind:defs.get(x.metric)?.kind??null}));
 return {
  topic:topicId?await topicBrief(db,topicId):null,
  // The trunk at this node (its one division criterion and its subtopics) and this topic's tags (interfaces) with members.
  trunk:topicId?await (async()=>{const t=(await db.query<{slug:string;d:string|null}>(`select slug, scope->>'division' d from topics where id=$1::uuid`,[topicId])).rows[0];
   const subs=(await db.query<{slug:string;name:string}>(`select slug, name from topics where parent_id=$1::uuid and status<>'archived' order by name`,[topicId])).rows;
   const tags=(await db.query<{type:string;label:string;rule:string;members:number}>(`select et.type, et.label, et.schema->>'rule' rule, (select count(*)::int from entities e where et.type = any(e.also_types)) members from entity_types et where et.topic_id=$1::uuid and et.schema->>'kind'='interface' order by et.type`,[topicId])).rows;
   const {nodeIndex}=await import('@/app/entity-db/tree-index');const ix=await nodeIndex(db,topicId).catch(()=>({}));void tags;void subs;
   return {division:t?.d||'',...ix,note:'The tree is the index: this node divides its entities by split.key; each subtopic is one value (children[].value). unplaced = entities here without a value for split.key (the collector fills it). Any other grouping is a view: save_ranking with filters on attributes.'};})():null,
  // Each type with what it inherits (extends: its ancestors) and its effective schema (inherited + own).
  types:await Promise.all(types.map(async t=>{const {effectiveType}=await import('@/app/entity-db/inherit');const e=await effectiveType(db,t.type).catch(()=>null);return {...t,entities:counts.get(t.type)??0,...(e?{extends:e.extends,effectiveSchema:e.schema}:{})};})),
  untypedEntities:[...counts].filter(([t])=>!types.some(x=>x.type===t)).map(([t,n])=>({type:t,entities:n})),
  rankings:await listRankingDefs(db,{type:type||undefined,topicId:type?undefined:topicId}),
  recipes:(await listRecipes(db,type||undefined)).map(r=>({type:r.type,name:r.name,description:r.description,schedule:r.schedule,status:r.status,steps:r.steps.length,lastRunAt:r.lastRunAt,lastResult:r.lastResult})),
  metrics,
  sources:topicId?await (await import('./sources')).listSources(db,topicId):[],
  // Keys the operators configured for sources that need one (names only; use {{secret:NAME}} in fetch_data / bulk_import).
  keys:(await import('@/app/data-tools/secrets')).secretNames(),
  plan:editorId?(await listRoadmap(db,editorId)).filter(i=>i.status==='pending'||i.status==='running'||i.status==='failed').map(i=>({id:i.id,kind:i.kind,title:i.title,spec:i.spec,priority:i.priority,cadence:i.cadence,status:i.status,origin:i.origin})):[],
  inboxWaiting:editorId?(await listInbox(db,editorId,{limit:200})).length:0,
  formats:'See docs/rankwiki-templates.md: template {lead:[patterns], card:[keys], sections:[{kind, …}]} with values metric.<key> period.<key> rank.<key> of.<key> change.<key> attr.<name> rel.<predicate> name type.label; schema {identity, metrics:[{key,label,unit,order,format,source,history}], attributes, relations, universe:{source, expected}}; ranking {slug,title,scope:{type,filters},criteria,config:{default,views,period,group,lead,about,related}}; recipe steps [{id, tool, args}] with "$<step id>".',
 };
}
// Observation checks of a type, cached until its data changes: kept while computed more than a minute after the
// type's last noted change (data_changes notes at most one change per minute) and the entity count is the same.
type ObsChecks={depth:{metric:string;med:number;mx:number}[];rows:Record<string,unknown>[];latest:{metric:string;period:string;n:number}[];lacking:{metric:string;names:string[]}[];
 zeroMetrics:{metric:string;zeros:number;n:number}[];allZero:string[];extremes:{metric:string;name:string;value:number;med:number}[]};
const obsCache=new Map<string,{at:number;value:Promise<ObsChecks>}>();
async function observationChecks(db:Awaited<ReturnType<typeof entityDb>>,type:string,keys:string[],total:number):Promise<ObsChecks>{
 const changed=(await db.query<{at:unknown}>('select max(at) at from data_changes where type = $1::text',[type]).catch(()=>({rows:[]as {at:unknown}[]}))).rows[0]?.at;
 const changedAt=changed?new Date(String(changed)).getTime():0;
 const key=type+'|'+keys.join(',')+'|'+total;const hit=obsCache.get(key);
 if(hit&&hit.at>changedAt+60_000&&Date.now()-hit.at<6*3600_000)return hit.value;
 const value=(async():Promise<ObsChecks>=>{
  const zeroMetrics=(await db.query<{metric:string;zeros:number;n:number}>(`select o.metric, count(*) filter (where o.value=0)::int zeros, count(*)::int n from observations o join entities e on e.id=o.entity_id
   where e.type=$1::text group by o.metric having count(*) filter (where o.value=0) >= greatest(5, count(*)/2)`,[type])).rows;
  const allZero=(await db.query<{name:string}>(`select e.name from entities e where e.type=$1::text and exists (select 1 from observations o where o.entity_id=e.id)
   and not exists (select 1 from observations o where o.entity_id=e.id and o.value<>0) order by e.name limit 10`,[type])).rows.map(r=>r.name);
  const extremes=(await db.query<{metric:string;name:string;value:number;med:number}>(`with v as (select o.metric, e.name, o.value, row_number() over (partition by o.metric order by o.value desc) rn
   from (select distinct on (o.entity_id, o.metric) o.entity_id, o.metric, o.value from observations o join entities t on t.id=o.entity_id where t.type=$1::text order by o.entity_id, o.metric, o.period desc) o join entities e on e.id=o.entity_id where o.value>0),
  m as (select metric, percentile_cont(0.5) within group (order by value) med from v where rn<=20 group by metric having count(*)>=10)
  select v.metric, v.name, v.value, m.med from v join m using (metric) where v.rn<=5 and v.value > 20*m.med order by v.metric, v.value desc limit 15`,[type])).rows;
  const {classMeasures}=await import('@/app/framework/data-internal');
  const rows=(await classMeasures(db,[type])).filter(r=>!keys.length||keys.includes(r.metric));
  const ms=rows.map(r=>String(r.metric)),partial=rows.filter(r=>Number(r.entities)<total).map(r=>String(r.metric));
  const latest=ms.length?(await db.query<{metric:string;period:string;n:number}>(`select metric, period, count(*)::int n from (select distinct on (o.entity_id, o.metric) o.metric, o.period
   from observations o join entities e on e.id=o.entity_id where e.type=$1::text and o.metric=any($2::text[]) order by o.entity_id, o.metric, o.period desc) x group by metric, period`,[type,ms])).rows:[];
  const lacking=partial.length?(await db.query<{metric:string;names:string[]}>(`select m.metric, coalesce(l.names,'{}') names from unnest($2::text[]) m(metric) cross join lateral
   (select array_agg(name order by name) names from (select e.name from entities e where e.type=$1::text and not exists (select 1 from observations o where o.entity_id=e.id and o.metric=m.metric) order by e.name limit 12) z) l`,[type,partial])).rows:[];
  // History per entity: periods each entity has (median and best) — one entity with a long history does not hide
  // hundreds loaded with only their latest year.
  const depth=ms.length?(await db.query<{metric:string;med:number;mx:number}>(`select metric, percentile_disc(0.5) within group (order by k)::int med, max(k)::int mx
   from (select o.metric, o.entity_id, count(distinct o.period)::int k from observations o join entities e on e.id=o.entity_id where e.type=$1::text and o.metric=any($2::text[]) group by 1,2) x group by metric`,[type,ms])).rows:[];
  return {depth,rows,latest,lacking,zeroMetrics,allZero,extremes};
 })();
 obsCache.set(key,{at:Date.now(),value});value.catch(()=>{if(obsCache.get(key)?.value===value)obsCache.delete(key);});
 while(obsCache.size>300)obsCache.delete(obsCache.keys().next().value!);
 return value;
}
export async function coverage(typeRaw:string,metricsCsv:string,expected:number){
 const db=await entityDb(),type=normalizeType(typeRaw);
 const total=Number((await db.query<{n:number}>('select count(*)::int n from entities where type=$1::text',[type])).rows[0]?.n||0);
 const keys=metricsCsv.split(',').map(s=>s.trim()).filter(Boolean);
 // The observation checks read every value of the type: computed once per change of the type's data (data_changes),
 // not on every call (an editor's or collector's run calls coverage many times; a country type has ~1M values).
 const obs=await observationChecks(db,type,keys,total);const rows=obs.rows;
 const perMetric=rows.map(r=>({...r,coverage:total?Math.round(Number(r.entities)/total*1000)/10+'%':'0%',
  latestPeriods:obs.latest.filter(x=>x.metric===r.metric).sort((a,b)=>a.period<b.period?1:-1).slice(0,5).map(x=>({period:x.period,n:x.n})),
  lacking:obs.lacking.find(x=>x.metric===r.metric)?.names||[]}));
 // Metrics of the type that no recipe loads (they would never be refreshed), and recipes that never ran or failed.
 const recipes=await listRecipes(db,type);
 const loaded=new Set<string>();
 for(const r of recipes)for(const st of r.steps as {tool?:string;args?:Record<string,unknown>}[]){
  if(st.tool!=='entity_upsert')continue;let mc=st.args?.metricColumns;if(typeof mc==='string'){try{mc=JSON.parse(mc);}catch{mc={};}}
  for(const v of Object.values((mc||{}) as Record<string,{metric?:string}>))if(v?.metric)loaded.add(String(v.metric).split('@')[0]);}
 const notInRecipes=rows.map(r=>String(r.metric)).filter(m=>!loaded.has(m));
 const recipeHealth=recipes.map(r=>({name:r.name,steps:r.steps.length,status:r.status,lastRunAt:r.lastRunAt,lastOk:(r.lastResult as {ok?:boolean}|null)?.ok??null,problems:checkRecipe(r.steps as never)}));
 const dupes=(await db.query(`select ent_norm(name) k, array_agg(name order by name) names, count(*)::int n from entities where type=$1::text group by ent_norm(name) having count(*)>1 limit 20`,[type])).rows;
 const noIds=Number((await db.query<{n:number}>(`select count(*)::int n from entities where type=$1::text and ids='{}'::jsonb`,[type])).rows[0]?.n||0);
 // Data checks (the collector's responsibility): a measure mostly zero (a wrong field or a failed parse), entities
 // whose every value is zero, and names that are not names (no letters, a web address, a sentence, very long).
 const zeroMetrics=obs.zeroMetrics,allZero=obs.allZero,extremes=obs.extremes;
 const oddNames=(await db.query<{name:string}>(`select name from entities where type=$1::text and (name !~ '[[:alpha:]]' or length(name)>120 or name ~* '^https?://|www\\.' or array_length(regexp_split_to_array(trim(name),'\\s+'),1)>9) order by name limit 10`,[type])).rows.map(r=>r.name);
 const dataProblems=[...zeroMetrics.map(z=>`Metric ${z.metric}: ${z.zeros} of ${z.n} values are 0 — check the field mapping or the parse (remove the wrong values and reload).`),
  ...(allZero.length?[`Entities whose every value is 0 (probably not real members, or loaded from a broken probe): ${allZero.join('; ')} — fix or remove them.`]:[]),
  ...(oddNames.length?[`Names that do not look like ${type} names: ${oddNames.join('; ')} — fix the name column or drop these rows.`]:[])];
 // Values far above the rest of the top (more than 20× the median of the top 20) are often a source's typo or wrong
 // unit: each must be checked against a second source before the ranking is published.
 const toVerify=extremes.map(x=>`${x.name}: ${x.metric} = ${x.value} (the top 20's median is ${Math.round(x.med)}) — confirm with a second source, or correct it.`);
 // Measured data with one or two periods: most statistical sources publish years of history (ACS since 2005, BEA
 // since 1997, World Bank since 1960) that pages show as trends and rankings over time. Each one is either loaded
 // with its history or recorded as having none (record_sources, why) — derived indices follow their inputs.
 const declared=new Set((await db.query<{key:string}>(`select key from platform_state where key like $1::text`,['nohistory:'+type+':%']).catch(()=>({rows:[] as {key:string}[]}))).rows.map(r=>r.key.slice(('nohistory:'+type+':').length)));
 const depthOf=(m:string)=>obs.depth.find(d=>d.metric===m);
 const historyGaps=rows.filter(r=>!r.derived&&!declared.has(String(r.metric))).flatMap(r=>{const m=String(r.metric),d=depthOf(m);
  if(Number(r.periods)<=2)return [`Metric ${m}: only ${r.periods===1?'one period ('+r.last+')':'2 periods ('+r.first+', '+r.last+')'} — load every earlier year the source (or another source) offers, in its recipe; if no source anywhere has history, declare_no_history with the sources you checked.`];
  if(d&&d.mx>=5&&d.med<=2&&d.med<d.mx/3)return [`Metric ${m}: most entities have only ${d.med} period(s) while some have ${d.mx} — the history was loaded for a few entities only; load every entity's earlier years (or declare_no_history if the source truly has none for them).`];
  return [];});
 return {type,entities:total,expected:expected||null,universeCoverage:expected?Math.round(total/expected*1000)/10+'%':null,entitiesWithoutStandardId:noIds,possibleDuplicates:dupes,metrics:perMetric,
  // Data must stay fresh by itself: every metric needs a recipe that loads it, and every recipe must have run successfully.
  metricsWithoutRecipe:notInRecipes,recipes:recipeHealth,dataProblems,historyGaps,toVerify,
  recipeProblems:[...notInRecipes.map(m=>'No recipe loads metric '+m+': it will never be refreshed.'),...recipeHealth.filter(r=>r.lastOk!==true).map(r=>'Recipe '+r.name+(r.lastRunAt?' failed its last run.':' has never been run (run_recipe).')),...recipeHealth.flatMap(r=>r.problems.map(p=>r.name+': '+p))]};
}
// Entities per type (a full count of the entities table): shared by the teams' calls for a few minutes.
let countsAt=0,countsP:Promise<Map<string,number>>|null=null;
function typeCounts(db:{query:<T>(sql:string,params?:unknown[])=>Promise<{rows:T[]}>}):Promise<Map<string,number>>{
 if(!countsP||Date.now()-countsAt>5*60_000){countsAt=Date.now();
  countsP=import('@/app/framework/data-internal').then(m=>m.classMemberCounts(db));
  countsP.catch(()=>{countsP=null;});}
 return countsP;
}
async function previewPage(path:string){
 const p=String(path||'').trim();if(!/^\/[\w\-./?=&%]*$/.test(p)||p.startsWith('//'))throw Error('Give a site path such as /rankings/country-rankings.');
 const base=process.env.TEAM_PREVIEW_ORIGIN||siteUrl()||'http://127.0.0.1:'+(process.env.PORT||'3000');
 // Rebuilt from the database for this request (x-rankwiki-fresh), so the agent sees its own change, not the stored page.
 const r=await fetch(base+p,{redirect:'follow',signal:AbortSignal.timeout(60_000),headers:{'user-agent':'RankWiki-reviewer',...(process.env.TEAM_ADMIN_TOKEN?{'x-rankwiki-fresh':process.env.TEAM_ADMIN_TOKEN}:{})}});
 const html=await r.text();
 const title=/<title>([^<]*)<\/title>/.exec(html)?.[1]||'';
 const body=html.replace(/<script[\s\S]*?<\/script>/g,'').replace(/<style[\s\S]*?<\/style>/g,'');
 const text=body.replace(/<svg[\s\S]*?<\/svg>/g,' ').replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/&#x27;|&#39;/g,"'").replace(/&quot;/g,'"').replace(/\s+/g,' ').trim();
 // Each server-drawn chart as text (its labels, axis ticks and series names), so the reviewer can judge it: repeated
 // tick labels, two units on one chart, an empty or near-empty chart.
 const chartTexts=[...body.matchAll(/<svg[\s\S]*?<\/svg>/g)].map(m=>[...m[0].matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map(t=>t[1].replace(/&amp;/g,'&').trim()).filter(Boolean)).filter(l=>l.length).slice(0,12).map(l=>l.slice(0,60).join(' | '));
 return {status:r.status,url:siteUrl()+p,title,rows:(body.match(/<tr[\s>]/g)||[]).length,charts:(body.match(/wf-rank-svg|role="img"/g)||[]).length,chartTexts,links:(body.match(/<a\s/g)||[]).length,text:text.slice(0,8000)};
}

export async function runTeamTool(role:Role,name:string,args:Record<string,unknown>,ctx:AgentContext,topicId:string|null,signal?:AbortSignal):Promise<{data:unknown}>{
 args=normalizeArgs(args);
 if(!teamToolDefs(role).some(t=>t.name===name))throw Error(name+' is not one of the '+role+'\'s tools.');
 // An agent the manager added works in the layers its object names; the five built-in ones in their role's.
 const layers=(ctx as {layers?:string[]}).layers||ROLE_WRITES[role];
 const db=await entityDb(),who=((ctx as {actor?:string}).actor||role)+':'+(ctx.agent?.id||'');const caller={writes:layers,sees:(ctx as {layers?:string[]}).layers?seenFrom(layers):ROLE_SEES[role],by:who,task:(ctx as {task?:string}).task,seen:((ctx as {seen?:{readers:string[]|null}}).seen??={readers:null})}; // what this piece of work has read bounds who may read what it writes
 // Layers meet only in the data layer: a tool of a layer this one does not reach is refused, whatever the tool list says.
 {const {OPS}=await import('@/app/jobs/programs');const {METHOD_OF}=await import('@/app/jobs/project-tools');const op=OPS[METHOD_OF[name]];if(op&&!caller.sees.includes(op.layer))throw Error(name+': '+noReach(op.layer,layers));}
 switch(name){
  case 'list_public_sources':return {data:await listPublicSources(signal,String(args.source??''))};
  case 'call_public_source':{const data=await callPublicSource(String(args.sourceId),String(args.tool),json(args.argumentsJson||'{}','argumentsJson'),ctx,signal);
   if(topicId&&(role==='collector'||role==='editor')){const src=(data as {source?:string})?.source;void autoRecordSource(db,topicId,'call_public_source',{url:typeof src==='string'&&/^https?:/.test(src)?src.split(/[\s;]/)[0]:'https://rankwiki.aisoup.net/sources/'+encodeURIComponent(String(args.sourceId))}).catch(()=>{});}
   return {data};}
  case 'team_state':return {data:await teamState(String(args.type||''),topicId)};
  case 'tool_get':{const {OPS,toolsFor,isProjectOp}=await import('@/app/jobs/programs');const q=String(args.name||'').trim().toLowerCase();
   // Every tool is an action of a class: "<class>.<action>". The general actions are on every class (obj_class).
   const mine=[...new Set(layers.flatMap(l=>toolsFor(l as 'data')))].sort();const line=(k:string)=>({tool:k,class:k.split('.')[0],layer:OPS[k].layer,does:OPS[k].title,on:OPS[k].id?'one object ({id})':'the whole class',...(isProjectOp(k)?{project:true}:{})});
   if(OPS[q]&&mine.includes(q))return {data:{...line(q),call:q+'({…}) inside a job script; arguments in braces are named in the description',usedBy:(await (await import('@/app/jobs/store')).listJobs(db)).filter(j=>j.script.includes(q+'(')).map(j=>j.id)}};
   const found=mine.filter(k=>!q||k.includes(q)||OPS[k].title.toLowerCase().includes(q)).map(line);
   return {data:{tools:found,general:'Besides these, every class has the general actions: <class>.get, .list, .history, and on classes of your layer .create, .update, .delete, .restore (obj_class lists the classes and their fields).',note:found.length?undefined:'Nothing matches "'+q+'"; call tool_get with name "" for the whole list.'}};}
  case 'msg_send':{const {send}=await import('@/app/jobs/store');const body=String(args.bodyJson||'').trim()?json(args.bodyJson,'bodyJson'):{};
   return {data:await send(db,{topic:String(args.topic||''),to:String(args.to||'').trim()||undefined,target:String(args.target||''),body,priority:Number(args.priority)||undefined,from:who})};}
  case 'msg_queue':{const pool=role;const lim=Math.min(100,Math.max(1,Number(args.limit)||30));
   const rows=(await db.query(`select kind topic, target, status, priority, requested_by "from", jsonb_array_length(coalesce(payload->'requests','[]'::jsonb)) merged, created_at, started_at
    from work_tasks where pool=$1 and status in ('queued','running') order by (status='running') desc, priority desc, created_at limit $2`,[pool,lim])).rows;
   const n=(await db.query<{status:string;n:number}>(`select status, count(*)::int n from work_tasks where pool=$1 and status in ('queued','running') group by 1`,[pool])).rows;
   return {data:{waiting:n.find(x=>x.status==='queued')?.n||0,processing:n.find(x=>x.status==='running')?.n||0,messages:rows}};}
  case 'job_get':{const m=await import('@/app/jobs/store');const id=String(args.id||'').trim();
   if(!id)return {data:{jobs:(await m.jobBoard(db)).filter(j=>ROLE_SEES[role].includes(j.layer)),yours:layers}};
   const job=await m.getJob(db,id);if(!job||!ROLE_SEES[role].includes(job.layer))throw Error('No job "'+id+'" in your layer or below (job_get with id "" lists them).');
   return {data:{job,queue:await m.jobQueue(db,id),runs:(await m.jobRuns(db,id,3)).map(r=>({...r,report:r.report?{...(r.report as Record<string,unknown>),log:((r.report as {log?:unknown[]}).log||[]).slice(-30)}:null}))}};}
  case 'job_set':{const m=await import('@/app/jobs/store');const id=String(args.id||'').trim();const cur=await m.getJob(db,id);const layer=cur?.layer||id.split('.')[0];
   if(!layers.includes(layer))throw Error('You write jobs of '+layers.join(' and ')+' only ("'+layers[0]+'.<name>"); for another layer, send it a message (msg_send).');
   if(args.restore===true){const r=await m.setJob(db,{id,restore:true,by:who});if(!r.ok)throw Error('The job was not restored. '+(r.problems||[]).join(' '));return {data:{saved:id,triggers:r.job!.triggers,status:r.job!.status}};}
   // A job is an object of class "job": the change goes through the object store, which keeps its history.
   const data:Record<string,unknown>={};if(String(args.title||''))data.title=String(args.title);if(String(args.script||'').trim())data.script=String(args.script);
   if(String(args.triggersJson||'').trim())data.triggers=json(args.triggersJson,'triggersJson');if(String(args.status||''))data.status=String(args.status);
   await (await import('@/app/objects/store')).save(db,caller,{class:'job',id,data,reason:String(args.reason||'').trim()||'job_set by '+who});
   const job=(await m.getJob(db,id))!;return {data:{saved:id,triggers:job.triggers,status:job.status}};}
  case 'job_run':{const m=await import('@/app/jobs/store');const id=String(args.id||'').trim();const job=await m.getJob(db,id);
   if(!job||!layers.includes(job.layer))throw Error('No job "'+id+'" of your layer (job_get with id "" lists the jobs; you run those of '+layers.join(' and ')+').');
   const a=String(args.argsJson||'').trim()?json(args.argsJson,'argsJson'):{};
   const r=await m.runJob(db,job,{trigger:'manual',args:{trigger:'manual',message:null,...a},by:who});
   if(!r)return {data:{running:true,note:'The job is already running; see job_get for its report when it ends.'}};
   return {data:{...r,log:r.log.slice(-40)}};}
  case 'obj_class':return {data:await (await import('@/app/objects/store')).describe(db,caller,{name:String(args.name||'').trim()||undefined})};
  case 'obj_get':return {data:await (await import('@/app/objects/store')).get(db,caller,{class:String(args.class||''),id:String(args.id||'')})};
  case 'obj_list':return {data:await (await import('@/app/objects/store')).list(db,caller,{...(String(args.queryJson||'').trim()?json(args.queryJson,'queryJson'):{}),class:String(args.class||'')})};
  case 'obj_create':{const d=json(args.dataJson,'dataJson');return {data:await (await import('@/app/objects/store')).create(db,caller,{class:String(args.class||''),id:String(args.id||'').trim()||undefined,...(Array.isArray(d)?{items:d}:{data:d}),reason:String(args.reason||'')})};}
  case 'obj_update':return {data:await (await import('@/app/objects/store')).update(db,caller,{class:String(args.class||''),id:String(args.id||''),data:json(args.dataJson,'dataJson'),reason:String(args.reason||'')})};
  case 'obj_delete':return {data:await (await import('@/app/objects/store')).remove(db,caller,{class:String(args.class||''),id:String(args.id||''),reason:String(args.reason||'')})};
  case 'obj_history':{const o=await import('@/app/objects/store');const v=Number(args.restoreVersion)||0;
   return {data:v>0?await o.restore(db,caller,{class:String(args.class||''),id:String(args.id||''),version:v,reason:String(args.reason||'')}):await o.history(db,caller,{class:String(args.class||''),id:String(args.id||'')})};}
  case 'call':{const m=String(args.method||'').trim();if(!/^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/.test(m))throw Error('method is "<class>.<action>", for example city.list or class.get.');
   const a=String(args.argsJson||'').trim()?json(args.argsJson,'argsJson'):{};if(!a||typeof a!=='object'||Array.isArray(a))throw Error('argsJson is a JSON object of arguments.');
   // A working method is about a page: the task's own, unless the call names another.
   const {isToolMethod}=await import('@/app/jobs/project-tools');
   if(topicId&&isToolMethod(m)&&!a.page){const slug=(await db.query<{slug:string}>('select slug from topics where id=$1::uuid',[topicId])).rows[0]?.slug;if(slug)a.page=slug;}
   return {data:await (await import('@/app/objects/store')).callTool(db,caller,m,a)};}
  case 'obj_act':return {data:await (await import('@/app/objects/store')).act(db,caller,{class:String(args.class||''),action:String(args.action||''),id:String(args.id||'').trim()||undefined,args:String(args.argsJson||'').trim()?json(args.argsJson,'argsJson'):{}})};
  case 'site_search':{const {siteSearch}=await import('@/app/search/site-index');return {data:await siteSearch(db,String(args.site||''),String(args.query||''),Number(args.count)||10)};}
  case 'web_search':{const {searchWeb}=await import('./sources');return {data:await searchWeb(String(args.query||''),Number(args.count)||8,signal)};}
  case 'source_catalog':{const {searchCatalog}=await import('@/app/framework/source-catalog');return {data:await searchCatalog(db,{what:String(args.what||''),kind:String(args.kind||''),country:String(args.country||''),curated:role!=='keeper'},20)};}
  case 'presentation':{const p=await import('@/app/framework/presentation');const d=await import('@/app/framework/data-api');
   return {data:{dataApis:d.DATA_APIS,projectApis:await d.projectApis(db),assemblies:p.ASSEMBLIES,frameworkPages:p.FRAMEWORK_PAGES,projectPages:await p.projectPages(db)}};}
  case 'define_api':case 'define_page_class':{let d:unknown;try{d=JSON.parse(String(args.defJson||''));}catch{throw Error('defJson must be a JSON object.');}
   const by=ctx.agent?.id||String(ctx.agent?.role||'agent');
   const r=name==='define_api'?await (await import('@/app/framework/data-api')).saveProjectApi(db,d as never,by):await (await import('@/app/framework/presentation')).savePageClass(db,d as never,by);
   if(r.problems.length)throw Error(r.problems.join(' '));return {data:{saved:r.name,...(name==='define_api'?{address:'/api/v1/'+r.name}:{})}};}
  case 'data_query':{const {queryProblem}=await import('@/app/framework/query');let q:unknown;try{q=JSON.parse(String(args.queryJson||''));}catch{throw Error('queryJson must be a JSON object.');}
   const bad=queryProblem(q);if(bad)throw Error(bad);const {answerFromStore}=await import('@/app/framework/data-interpreter');return {data:await answerFromStore(db,q as never)};}
  case 'source_describe':{if(role!=='keeper')await requireCurated(String(args.source||''));const {describeSource}=await import('@/app/sources/get');return {data:await describeSource(String(args.source||'').trim())};}
  case 'source_get':{if(role!=='keeper')await requireCurated(String(args.source||''));const {sourceGet}=await import('@/app/sources/get');let params:Record<string,unknown>={};try{params=args.paramsJson?JSON.parse(String(args.paramsJson)):{};}catch{throw Error('paramsJson must be a JSON object.');}
   return {data:await sourceGet({source:String(args.source||'').trim(),operation:String(args.operation||'').trim(),params,select:String(args.select||'')},ctx)};}
  case 'source_profile':{const {sourceProfiles}=await import('@/app/sources/profiles');return {data:await sourceProfiles(db,{source:String(args.source||'').trim(),type:String(args.type||'').trim(),q:String(args.q||'').trim()})};}
  case 'audit_class':{const t=normalizeType(String(args.type||''));if(!t)throw Error('type is required.');const {auditClass}=await import('@/app/audit/data');return {data:await auditClass(db,t)};}
  case 'raw_spec':{const r=await import('@/app/raw/registry');const id=String(args.id||'').trim();
   if(!id)return {data:await r.listStudied(db,{query:String(args.query||''),country:String(args.country||''),...(role!=='keeper'?{kind:'provider'}:{})})};
   return {data:await r.rawSpec(db,id)};}
  case 'raw_note':{const r=await import('@/app/raw/registry');return {data:await r.rawNote(db,String(args.id||''),{saw:String(args.saw||''),call:String(args.call||''),specShouldSay:String(args.specShouldSay||'')},'keeper')};}
  case 'source_status':{const {sourceStatus}=await import('@/app/sources/registry');return {data:await sourceStatus(db,{source:String(args.source||'').trim(),type:String(args.type||'').trim()})};}
  case 'find_sources':{const {findSources}=await import('./sources');return {data:await findSources(String(args.query||''),String(args.country||''))};}
  case 'record_universe_check':{const {recordUniverseCheck}=await import('@/app/work/completeness');return {data:await recordUniverseCheck(db,{type:String(args.type),source:String(args.source||''),url:String(args.url||''),listed:Number(args.listed)||0,matched:Number(args.matched)||0,missingSample:String(args.missingSample||''),by:'agent:'+role})};}
 case 'record_sources':{const {recordSources}=await import('./sources');const items=json(args.itemsJson,'itemsJson');if(!Array.isArray(items)||!items.length)throw Error('itemsJson: a JSON array of sources.');return {data:await recordSources(db,topicId,items)};}
  case 'quality_check':{if(!topicId)throw Error('This team has no topic.');const {checkTopic}=await import('./qa');return {data:await checkTopic(db,topicId)};}
  case 'declare_no_history':{const tried=String(args.sourcesTried||'').trim();const type=normalizeType(String(args.type||''));const metric=String(args.metric||'').trim();
   if(!type||!metric)throw Error('type and metric are required.');
   if(tried.length<80||(tried.match(/https?:\/\//g)||[]).length<2)throw Error('sourcesTried: name at least two sources (with addresses) you checked for earlier years, and what each offers.');
   const {setState}=await import('./manager');await setState(db,'nohistory:'+type+':'+metric,{sourcesTried:tried.slice(0,2000),at:new Date().toISOString()});
   return {data:{declared:true,type,metric}};}
  case 'coverage':return {data:await coverage(String(args.type),String(args.metrics||''),Number(args.expected)||0)};
  case 'set_entity_schema':return {data:await saveEntityType(db,{type:String(args.type),label:String(args.label||''),plural:String(args.plural||''),description:String(args.description||''),schema:json(args.schemaJson,'schemaJson'),topicId,updatedBy:who})};
  case 'set_entity_template':return {data:await saveEntityType(db,{type:String(args.type),label:String(args.label||''),plural:String(args.plural||''),template:json(args.templateJson,'templateJson'),topicId,updatedBy:who})};
  case 'save_recipe':{const steps=json(args.stepsJson,'stepsJson');const parsed=parseSteps(steps);const problems=checkRecipe(parsed);if(problems.length)throw Error('Recipe not saved: '+problems.join(' '));
   {const bad=await uncuratedSteps(parsed);if(bad.length)throw Error('Recipe not saved: '+bad.join('; ')+'. Collection rules read curated sources only (source_get, then query_data / entity_upsert).');}
   const r=await saveRecipe(db,{type:String(args.type),name:String(args.name),description:String(args.description||''),steps,schedule:String(args.schedule||''),createdBy:who});
   return {data:{saved:true,type:r.type,name:r.name,steps:r.steps.length,schedule:r.schedule}};}
  case 'retract_observations':return {data:await retractObservations(db,{type:String(args.type||''),metric:String(args.metric||''),source:String(args.source||'')||undefined,keepSource:String(args.keepSource||'')||undefined,period:String(args.period||'')||undefined})};
  case 'create_page':{const {createTopic,getTopic}=await import('@/app/entity-db/repo');
   const slug=String(args.slug||'').toLowerCase().trim();if(!/^[a-z0-9][a-z0-9-]{1,80}$/.test(slug))throw Error('slug: lower-case words joined by hyphens.');
   if(await getTopic(db,slug))throw Error('A page '+slug+' exists already.');
   const parent=await getTopic(db,String(args.parentSlug||''));if(!parent)throw Error('No parent page '+args.parentSlug+'.');
   const cls=normalizeType(String(args.classKey||''));const et=(await db.query<{topic_id:string|null;kind:string|null}>(`select topic_id, schema->>'kind' kind from entity_types where type=$1::text`,[cls])).rows[0];
   if(!et||et.kind!=='class')throw Error('classKey: a class of the class tree.');
   const filters=json(args.filtersJson||'{}','filtersJson');
   const t=await createTopic(db,{slug,name:String(args.name).slice(0,120),description:String(args.description||'').slice(0,2000),parentId:parent.id,scope:{shows:{class:cls,filters}}});
   if(!et.topic_id&&!Object.keys(filters).length)await db.query('update entity_types set topic_id=$2::uuid where type=$1::text',[cls,t.id]);
   return {data:{slug,topicId:t.id,next:'save_ranking with scope {"type":"'+cls+'","filters":'+JSON.stringify(filters)+'} on this page'}};}
  case 'propose_subtopics':{const {proposeSubtopics}=await import('./manager');const items=json(args.itemsJson,'itemsJson');if(!Array.isArray(items)||!items.length)throw Error('itemsJson: a JSON array of proposals.');
   const slug=topicId?(await db.query<{slug:string}>('select slug from topics where id=$1::uuid',[topicId])).rows[0]?.slug:null;if(!slug)throw Error('This team has no topic.');
   return {data:await proposeSubtopics(db,slug,items)};}
  case 'define_interface':{if(!topicId)throw Error('This team has no topic.');const {defineInterface}=await import('./trunk');
   const arr=(v:unknown,n:string)=>{const x=json(String(v||'[]'),n);if(!Array.isArray(x))throw Error(n+': a JSON array.');return x;};
   const r=await defineInterface(db,topicId,{type:String(args.type||''),label:String(args.label||''),plural:String(args.plural||''),appliesTo:String(args.appliesTo||''),rule:String(args.rule||''),attributes:arr(args.attributesJson,'attributesJson'),metrics:arr(args.metricsJson,'metricsJson')});
   const {recordDecision}=await import('./config');await recordDecision(db,topicId,{by:role,conflict:'Tag '+r.type+' of '+r.appliesTo,decision:String(args.rule||'').slice(0,500),why:String(args.why||'').slice(0,1000)});
   return {data:{...r,next:'tag_entities, then save_ranking with scope {"type":"'+r.type+'"}'}};}
  case 'tag_entities':{if(!topicId)throw Error('This team has no topic.');const {tagEntities}=await import('./trunk');
   const list=json(String(args.entitiesJson||'[]'),'entitiesJson');const filters=json(String(args.filtersJson||'{}'),'filtersJson');
   return {data:await tagEntities(db,topicId,{iface:String(args.iface||''),entities:Array.isArray(list)?list.map(String):[],filters:filters&&typeof filters==='object'&&!Array.isArray(filters)?filters as Record<string,unknown>:{},evidence:String(args.evidence||''),remove:args.remove===true})};}
  case 'view_page':{const {viewPage}=await import('./view-page');const from=Math.max(0,Number(args.textFrom)||0);const v=await viewPage(String(args.path||''),signal,from);
   return {data:{path:v.path,status:v.status,title:v.title,text:v.text,textFrom:from,textChars:v.textChars,...(v.textChars>from+24000?{moreText:'call again with textFrom '+(from+24000)}:{}),tableRows:v.tableRows,charts:v.charts,screens:v.shots.map(s=>({viewport:s.viewport,errors:s.errors,widerThanScreen:s.overflow,pageHeight:s.height})),note:'The screenshots follow as images (desktop first, then phone).'},
    parts:[{type:'input_text',text:'Screenshots of '+v.path+' (desktop, then phone):'},...v.shots.map(s=>({type:'input_image',image_url:'data:image/jpeg;base64,'+s.image,detail:'high'}))]} as {data:unknown};}
  case 'list_interfaces':{const {listInterfaces}=await import('@/app/entity-db/inherit');return {data:{interfaces:await listInterfaces(db)}};}
  case 'set_interfaces':{
   const type=normalizeType(String(args.type||''));const list=json(args.interfacesJson,'interfacesJson');if(!Array.isArray(list))throw Error('interfacesJson: a JSON array of interface names.');
   const names=[...new Set(list.map(x=>normalizeType(String(x))))];
   const known=new Set((await (await import('@/app/entity-db/inherit')).listInterfaces(db)).map(i=>i.type));
   const bad=names.filter(n=>!known.has(n));if(bad.length)throw Error('Not interfaces: '+bad.join(', ')+'. See list_interfaces.');
   const r=await db.query(`update entity_types set schema=jsonb_set(coalesce(schema,'{}'::jsonb),'{interfaces}',$2::jsonb), updated_at=now() where type=$1::text returning type`,[type,JSON.stringify(names)]);
   if(!r.rows.length)throw Error('No entity type '+type+'.');
   if(topicId)await recordDecision(db,topicId,{by:role,conflict:'Interfaces of '+type,decision:names.join(', ')||'none',why:String(args.why||'').slice(0,1000)});
   (await import('@/app/entity-db/inherit')).clearTypeCache();
   return {data:{type,interfaces:names}};}
  case 'request_access':{const {raiseIssue}=await import('@/app/ops/issues');const t=topicId?(await db.query<{slug:string}>('select slug from topics where id=$1::uuid',[topicId])).rows[0]?.slug??'':'';
   const service=String(args.service||'').trim().slice(0,120);if(!service)throw Error('service: the provider name.');
   const need=['key','account','paid_plan','licence','quota'].includes(String(args.need))?String(args.need):'key';
   let host='';try{host=new URL(String(args.url||'')).hostname.replace(/^www\./,'');}catch{}
   // One issue per service (fingerprint), so repeated requests from many topics add up on the admin page.
   const r=await raiseIssue(db,{source:'access',topic:t,severity:'major',title:'Access needed: '+service+' ('+need.replace('_',' ')+')',
    detail:['Topic: '+t,'Service: '+service,'URL: '+String(args.url||''),'Need: '+need,'Why: '+String(args.why||''),'Alternatives tried: '+String(args.alternatives||'')].join('\n').slice(0,4000),
    fingerprint:'access:'+(host||service.toLowerCase().replace(/[^a-z0-9]+/g,'-'))+':'+need});
   return {data:{requested:true,id:r.issue.id,alreadyRequested:!r.isNew,note:'The manager is told and decides whether people must act; keep working with the sources available meanwhile.'}};}
  case 'propose_check':{const {proposeCheck}=await import('@/app/work/checks');return {data:await proposeCheck(db,args as {title:string;object:string;kind:string;sql:string;why:string;severity?:number},'agent:'+role)};}
 // Only the manager writes to the people who administer the site; every other agent's report goes to the manager.
 case 'report_issue':{const {send}=await import('@/app/jobs/store');const t=topicId?(await db.query<{slug:string}>('select slug from topics where id=$1::uuid',[topicId])).rows[0]?.slug??'':'';
   const sev=['blocker','major','minor'].includes(String(args.severity))?String(args.severity):'major';const title=String(args.title||'').slice(0,300);if(!title.trim())throw Error('title: the problem in one line.');
   const about=t||title.toLowerCase().replace(/[^a-z0-9]+/g,'-').slice(0,60);const mine=role==='manager';
   const r=await send(db,{topic:'request',to:mine?'admin':'work',target:about,from:'agent:'+role,priority:sev==='blocker'?80:sev==='major'?60:40,
    body:{title,detail:String(args.detail||'').slice(0,6000),severity:sev,...(mine?{tried:String(args.tried||''),cannot:String(args.cannot||''),needed:String(args.needed||'')}:{what:'An agent reports a problem it cannot solve. Settle it yourself or with another layer; only what people must do (a key, a payment, a legal question, the platform itself) goes to the administrators (report_issue).'})}});
   return {data:{reported:true,to:mine?'the administrators (shown on the admin page; their answer comes back to you as a request)':'the manager, who decides whether people must see it',repeat:!r.queued.created}};}
  case 'run_recipe':{const r=await getRecipe(db,String(args.type),String(args.name));if(!r)throw Error('No recipe '+args.type+'/'+args.name+'.');return {data:await runRecipe(db,r,signal)};}
  case 'save_ranking':{const cfg=json(args.configJson||'{}','configJson');
   // The page it belongs to: config.page (a page slug, e.g. one just made with create_page), else the task's page.
   const onPage=typeof cfg.page==='string'&&cfg.page?(await db.query<{id:string}>('select id from topics where slug=$1::text',[cfg.page])).rows[0]?.id:undefined;if(cfg.page&&!onPage)throw Error('No page '+cfg.page+'.');delete cfg.page;
   const def=await saveRankingDef(db,{slug:String(args.slug),title:String(args.title),scope:json(args.scopeJson,'scopeJson'),criteria:String(args.criteria||'').split(','),config:cfg,topicId:onPage||topicId});
   // The ranking's view vectors are ready before anyone searches for it (the heartbeat retries a failure).
   await embedNow(def.id).catch(e=>console.warn('ranking vectors deferred',(e as Error).message));
   // Checked at once: a ranking with a quality-gate finding is held from readers until it passes (the sweep releases it).
   const {checkRanking}=await import('./qa');const qa=await checkRanking(db,def).catch(()=>[]);
   const block=qa.some(i=>i.severity==='blocker');
   if(block&&def.status!=='published')await db.query(`update rankings set status='held', config=config||jsonb_build_object('heldFrom',$2::text), updated_at=now() where slug=$1::text`,[def.slug,def.status==='held'?'draft':def.status]);
   return {data:{...def,...(qa.length?{status:block&&def.status!=='published'?'held':def.status,qualityGate:qa}:{})}};}
  case 'save_plan':{
   const editorId=await topicEditorId(db,topicId);if(!editorId)throw Error('No topic.');
   const items=json(args.itemsJson,'itemsJson');if(!Array.isArray(items)||!items.length||items.length>50)throw Error('itemsJson: a list of 1–50 items.');
   const saved=[];for(const it of items as Record<string,unknown>[]){
    const kind=String(it.kind);if(!['ranking','entity_pages','ingest','refresh'].includes(kind))throw Error('kind: ranking | entity_pages | ingest | refresh.');
    saved.push(await addRoadmapItem(db,{editorId,kind:kind as RoadmapKind,title:String(it.title||'').slice(0,300),spec:it.spec&&typeof it.spec==='object'?it.spec as Record<string,unknown>:{},priority:Number(it.priority)||50,cadence:String(it.cadence||''),origin:'plan'}));}
   return {data:{saved:saved.map(i=>({id:i.id,kind:i.kind,title:i.title,priority:i.priority,dueAt:i.dueAt}))}};}
  case 'close_plan_items':{
   const ids=json(args.idsJson,'idsJson');const status=String(args.status)==='cancelled'?'cancelled':'done';if(!Array.isArray(ids))throw Error('idsJson: a list of ids.');
   const editorId=await topicEditorId(db,topicId);const mine=new Map((editorId?await listRoadmap(db,editorId):[]).map(i=>[i.id,i]));
   let n=0;for(const id of ids.map(String)){const it=mine.get(id);if(!it)continue;if(role==='collector'&&!['ingest','refresh'].includes(it.kind))continue;
    await updateRoadmapItem(db,id,{status:it.cadence&&status==='done'?'pending':status,spec:{...it.spec,lastNote:String(args.note||'').slice(0,1000),lastDoneBy:role}});n++;}
   return {data:{updated:n}};}
  case 'missing_pages':{
   const t=String(args.type||'').trim();
   const r=await db.query<{type:string;entities:number;mentions:number;top:unknown}>(`with m as (select e.id,e.type,e.name,count(r.subject_id)::int n from entities e
     join relations r on r.object_id=e.id left join entity_types t on t.type=e.type
     where (t.type is null or t.template='{}'::jsonb or t.status<>'published') and ($1::text='' or e.type=$1::text) group by e.id,e.type,e.name)
    select type, count(*)::int entities, sum(n)::int mentions, (array_agg(name||' ('||n||')' order by n desc))[1:15] top from m group by type order by mentions desc limit 20`,[t?normalizeType(t):'']);
   return {data:{types:r.rows,note:'Mentions count relations pointing at these entities from pages that exist. Types listed here have no published page template yet.'}};}
  case 'read_inbox':{const editorId=await topicEditorId(db,topicId);if(!editorId)return {data:{queries:[]}};
   const q=await listInbox(db,editorId,{limit:Math.min(200,Number(args.limit)||50)});
   const counts=new Map<string,number>();for(const e of q){const k=e.query.toLowerCase().trim();counts.set(k,(counts.get(k)||0)+1);}
   return {data:{queries:q.map(e=>({id:e.id,query:e.query,language:e.language,askedAt:e.createdAt,timesAsked:counts.get(e.query.toLowerCase().trim())}))}};}
  case 'triage_queries':{const editorId=await topicEditorId(db,topicId);if(!editorId)return {data:{updated:0}};
   const ids=json(args.idsJson,'idsJson');if(!Array.isArray(ids))throw Error('idsJson: a list of ids.');
   return {data:{updated:await triageInbox(db,editorId,ids.map(String),String(args.note||'').slice(0,500))}};}
  case 'record_decision':{if(!topicId)throw Error('No topic.');return {data:await recordDecision(db,topicId,{by:role,conflict:String(args.conflict||'').slice(0,1000),decision:String(args.decision||'').slice(0,1000),why:String(args.why||'').slice(0,1000)})};}
  case 'set_topic_brief':{if(!topicId)throw Error('No topic.');const b=String(args.brief||'').trim();if(b.length<40)throw Error('Write the whole brief.');await setTopicBrief(db,topicId,b);return {data:{saved:true}};}
  case 'preview_page':return {data:await previewPage(String(args.path))};
 }
 if(name==='bulk_import'&&role!=='keeper'&&!(await curatedUrl(String(args.url||args.indexUrl||''))))throw Error(notCurated('The file '+String(args.url||args.indexUrl||''))+' bulk_import loads only a curated source\'s published file.');
 const out=entityToolNames.includes(name)?await runEntityTool(name,args,ctx,signal):await runDataTool(name,args,ctx,signal);
 // Every source a team member actually read from is written to the topic's source register by the program (as a
 // candidate the collector then marks chosen or rejected), so the register never depends on remembering to record.
 if(topicId&&(role==='collector'||role==='editor')&&AUTO_SOURCE.has(name))void autoRecordSource(db,topicId,name,args).catch(()=>{});
 return out;
}
const AUTO_SOURCE=new Set(['fetch_data','extract_tables','browse_page','crawl_pages','extract_fields','llm_extract','bulk_import']);
async function autoRecordSource(db:Queryable,topicId:string,tool:string,args:Record<string,unknown>){
 const raw=String(args.url||args.startUrl||args.indexUrl||'').trim();if(!/^https?:\/\//.test(raw))return;
 let u:URL;try{u=new URL(raw.replace(/\{\{[^}]*\}\}/g,'x'));}catch{return;}
 // One entry per site path (not per query string), so repeated calls to one API do not flood the register.
 const url=u.origin+u.pathname.replace(/\/+$/,'');
 const notes=JSON.stringify({name:u.hostname.replace(/^www\./,''),countries:'',covers:'read with '+tool,format:tool==='bulk_import'?'bulk':tool==='fetch_data'?'api':'html',decision:'candidate',reason:'recorded automatically when the team read it',auto:true,at:new Date().toISOString()});
 await db.query(`insert into sources(topic_id,url,kind,notes,last_ok_at) values ($1::uuid,$2::text,'auto',$3::text,now()) on conflict (coalesce(topic_id::text, ''), url) do update set last_ok_at=now()`,[topicId,url.slice(0,2000),notes]);
}
export {getEntityType,listMetrics};
