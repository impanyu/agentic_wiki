import type {SourceSpec} from '@/sources/spec';
// Private-domain platforms: data that belongs to a user or an organisation (their drives, CRM, shop, analytics,
// databases, finance, projects). The platform never reads them on its own: a signed-in user connects their own account
// (app/connectors: a token, or OAuth where the platform requires it; credentials encrypted in the vault), and values read
// through a connection are stored under that user's access descriptor (app/framework/access.ts), visible only to them.
// Remote MCP endpoints below were probed 2026-12-01 (each answers 401 to an anonymous initialize: it exists and wants
// the user's credentials). auth "token": the user pastes an API key or personal token; "oauth": sign-in flow required.
export type PrivatePlatform={id:string;name:string;category:string;holds:string;kind:'mcp'|'storage'|'database'|'api';url?:string;auth:'token'|'oauth'|'none';setup:string;docs:string;needsApp?:boolean};
const m=(id:string,name:string,category:string,holds:string,url:string,auth:'token'|'oauth',setup:string,docs:string):PrivatePlatform=>({id,name,category,holds,kind:'mcp',url,auth,setup,docs});
export const PRIVATE_PLATFORMS:PrivatePlatform[]=[
 // Files and documents
 {id:'google-drive',name:'Google Drive',category:'Files',holds:'Documents, spreadsheets (Google Sheets), PDFs and files in the user\'s Drive',kind:'storage',auth:'oauth',setup:'Sign in with Google and choose the files to share.',docs:'https://developers.google.com/drive/api'},
 {id:'dropbox',name:'Dropbox',category:'Files',holds:'Files and folders in the user\'s Dropbox',kind:'storage',auth:'oauth',setup:'Sign in with Dropbox.',docs:'https://www.dropbox.com/developers'},
 {id:'onedrive',name:'OneDrive / SharePoint',category:'Files',holds:'Files, Excel workbooks and SharePoint libraries',kind:'storage',auth:'oauth',setup:'Sign in with Microsoft.',docs:'https://learn.microsoft.com/graph/onedrive-concept-overview'},
 m('box','Box','Files','Enterprise files and folders','https://mcp.box.com','oauth','Sign in with Box.','https://developer.box.com/guides/box-mcp/'),
 m('notion','Notion','Documents','Pages, databases (tables) and wikis of a workspace','https://mcp.notion.com/mcp','oauth','Sign in with Notion and choose the pages to share.','https://developers.notion.com/docs/mcp'),
 m('airtable','Airtable','Databases','Bases, tables and records','https://mcp.airtable.com/mcp','token','Create a personal access token with data.records:read and schema.bases:read.','https://airtable.com/developers/web'),
 m('coda-smartsheet','Smartsheet','Databases','Sheets, rows and reports','https://mcp.smartsheet.com/mcp','token','Create an API access token in Smartsheet personal settings.','https://developers.smartsheet.com'),
 m('confluence-jira','Atlassian (Jira, Confluence)','Projects','Jira issues and projects, Confluence pages','https://mcp.atlassian.com/v1/sse','oauth','Sign in with Atlassian.','https://support.atlassian.com/rovo/docs/getting-started-with-the-atlassian-remote-mcp-server/'),
 // CRM, sales and support
 m('hubspot','HubSpot','CRM','Contacts, companies, deals, tickets','https://mcp.hubspot.com/anthropic','oauth','Sign in with HubSpot.','https://developers.hubspot.com/mcp'),
 m('attio','Attio','CRM','Records, lists and notes','https://mcp.attio.com/mcp','oauth','Sign in with Attio.','https://docs.attio.com'),
 m('close','Close','CRM','Leads, opportunities, activities','https://mcp.close.com/mcp','token','Create an API key in Close settings.','https://developer.close.com'),
 m('intercom','Intercom','Support','Conversations, contacts, help articles','https://mcp.intercom.com/mcp','oauth','Sign in with Intercom.','https://developers.intercom.com/docs/guides/mcp'),
 m('zendesk','Zendesk','Support','Tickets, users, help center','https://mcp.zendesk.com/mcp','oauth','Sign in with Zendesk.','https://developer.zendesk.com'),
 m('zoominfo','ZoomInfo','Business data','Company and contact intelligence the user licenses','https://mcp.zoominfo.com/mcp','oauth','Sign in with ZoomInfo.','https://docs.zoominfo.com'),
 m('crunchbase','Crunchbase','Business data','Companies, funding rounds, investors (the user\'s Crunchbase plan)','https://mcp.crunchbase.com/mcp','token','Paste a Crunchbase API key.','https://data.crunchbase.com/docs'),
 m('pitchbook','PitchBook','Business data','Private companies, deals, investors (licensed)','https://mcp.pitchbook.com/mcp','oauth','Sign in with PitchBook.','https://pitchbook.com/news/articles/pitchbook-mcp'),
 m('morningstar','Morningstar','Finance','Funds, equities and research (licensed)','https://mcp.morningstar.com/mcp','oauth','Sign in with Morningstar.','https://developer.morningstar.com'),
 m('daloopa','Daloopa','Finance','Company fundamentals extracted from filings (licensed)','https://mcp.daloopa.com/mcp','token','Paste a Daloopa API key.','https://docs.daloopa.com'),
 // Commerce and payments
 m('stripe','Stripe','Payments','Payments, customers, subscriptions, invoices','https://mcp.stripe.com','token','Create a restricted API key with read access.','https://docs.stripe.com/mcp'),
 m('paypal','PayPal','Payments','Transactions, invoices, disputes','https://mcp.paypal.com/mcp','oauth','Sign in with PayPal.','https://developer.paypal.com/tools/mcp-server/'),
 m('square','Square','Commerce','Orders, catalog, customers, payments','https://mcp.squareup.com/sse','oauth','Sign in with Square.','https://developer.squareup.com/docs/mcp'),
 m('klaviyo','Klaviyo','Marketing','Profiles, campaigns, flows and metrics','https://mcp.klaviyo.com/mcp','token','Create a private API key with read scopes.','https://developers.klaviyo.com'),
 m('mailchimp','Mailchimp','Marketing','Audiences, campaigns and reports','https://mcp.mailchimp.com/mcp','oauth','Sign in with Mailchimp.','https://mailchimp.com/developer/'),
 m('xero','Xero','Accounting','Invoices, contacts, accounts and reports','https://mcp.xero.com/mcp','oauth','Sign in with Xero.','https://developer.xero.com'),
 m('docusign','Docusign','Agreements','Envelopes and agreements','https://mcp.docusign.com/mcp','oauth','Sign in with Docusign.','https://developers.docusign.com'),
 // Analytics, product and web data
 m('amplitude','Amplitude','Analytics','Product events, charts, cohorts','https://mcp.amplitude.com/mcp','oauth','Sign in with Amplitude.','https://amplitude.com/docs/mcp'),
 m('mixpanel','Mixpanel','Analytics','Events, funnels, retention','https://mcp.mixpanel.com/mcp','oauth','Sign in with Mixpanel.','https://docs.mixpanel.com/docs/mcp'),
 m('posthog','PostHog','Analytics','Events, insights, feature flags','https://mcp.posthog.com/mcp','token','Create a personal API key.','https://posthog.com/docs/model-context-protocol'),
 m('hex','Hex','Analytics','Projects, notebooks and query results','https://app.hex.tech/mcp','token','Create a Hex API token.','https://learn.hex.tech/docs/api'),
 m('similarweb','Similarweb','Web data','Website traffic and rankings (licensed)','https://mcp.similarweb.com/mcp','token','Paste a Similarweb API key.','https://developers.similarweb.com'),
 m('semrush','Semrush','Web data','Search traffic, keywords, backlinks (licensed)','https://mcp.semrush.com/v1/mcp','token','Paste a Semrush API key.','https://developer.semrush.com'),
 m('dataforseo','DataForSEO','Web data','Search results, keywords, rankings (paid)','https://mcp.dataforseo.com/mcp','token','Use DataForSEO API credentials.','https://dataforseo.com/apis'),
 m('globalping','Globalping','Web data','Network measurements from probes worldwide','https://mcp.globalping.dev/sse','oauth','Sign in with Globalping.','https://globalping.io'),
 // Work, projects and meetings
 m('linear','Linear','Projects','Issues, projects, cycles','https://mcp.linear.app/mcp','token','Create a Linear API key.','https://linear.app/docs/mcp'),
 m('monday','monday.com','Projects','Boards, items, updates','https://mcp.monday.com/sse','token','Paste a monday.com API token.','https://developer.monday.com'),
 m('clickup','ClickUp','Projects','Tasks, lists, docs','https://mcp.clickup.com/mcp','oauth','Sign in with ClickUp.','https://developer.clickup.com'),
 m('slack','Slack','Communication','Channels and messages the user can read','https://mcp.slack.com/mcp','oauth','Sign in with Slack.','https://api.slack.com'),
 m('fireflies','Fireflies','Meetings','Meeting transcripts and summaries','https://mcp.fireflies.ai/mcp','token','Paste a Fireflies API key.','https://docs.fireflies.ai'),
 m('granola','Granola','Meetings','Meeting notes','https://mcp.granola.ai/mcp','oauth','Sign in with Granola.','https://granola.ai'),
 m('jotform','Jotform','Forms','Forms and submissions','https://mcp.jotform.com/mcp','token','Paste a Jotform API key.','https://api.jotform.com'),
 m('miro','Miro','Whiteboards','Boards and their items','https://mcp.miro.com/','oauth','Sign in with Miro.','https://developers.miro.com'),
 m('figma','Figma','Design','Files, frames and components','https://mcp.figma.com/mcp','oauth','Sign in with Figma.','https://help.figma.com/hc/en-us/articles/32132100833559'),
 m('canva','Canva','Design','Designs and brand assets','https://mcp.canva.com/mcp','oauth','Sign in with Canva.','https://www.canva.dev'),
 m('gamma','Gamma','Documents','Presentations and documents','https://mcp.gamma.app/mcp','oauth','Sign in with Gamma.','https://gamma.app'),
 m('webflow','Webflow','Websites','Sites, CMS collections and items','https://mcp.webflow.com/sse','oauth','Sign in with Webflow.','https://developers.webflow.com'),
 m('wix','Wix','Websites','Site data, stores, bookings','https://mcp.wix.com/sse','oauth','Sign in with Wix.','https://dev.wix.com'),
 // Developer and data infrastructure
 m('github','GitHub','Development','Repositories, issues, pull requests (private ones included)','https://api.githubcopilot.com/mcp/','token','Create a fine-grained personal access token.','https://github.com/github/github-mcp-server'),
 m('sentry','Sentry','Development','Errors, issues and performance data','https://mcp.sentry.dev/mcp','oauth','Sign in with Sentry.','https://docs.sentry.io/product/sentry-mcp/'),
 m('vercel','Vercel','Development','Projects, deployments, logs','https://mcp.vercel.com','oauth','Sign in with Vercel.','https://vercel.com/docs/mcp'),
 m('cloudflare','Cloudflare','Development','Zones, analytics, Workers data','https://mcp.cloudflare.com/mcp','oauth','Sign in with Cloudflare.','https://developers.cloudflare.com/agents/model-context-protocol/'),
 m('supabase','Supabase','Databases','Postgres tables of the user\'s Supabase projects','https://mcp.supabase.com/mcp','token','Create a Supabase personal access token (read-only mode recommended).','https://supabase.com/docs/guides/getting-started/mcp'),
 m('neon','Neon','Databases','Postgres databases of the user\'s Neon projects','https://mcp.neon.tech/mcp','token','Create a Neon API key.','https://neon.com/docs/ai/neon-mcp-server'),
 m('zapier','Zapier','Automation','Actions across 7,000 apps the user has connected in Zapier','https://mcp.zapier.com/api/mcp/mcp','token','Create an MCP server in Zapier and paste its key.','https://zapier.com/mcp'),
 m('pipedream','Pipedream','Automation','Actions across 2,800 apps the user has connected','https://mcp.pipedream.net','oauth','Sign in with Pipedream.','https://pipedream.com/docs/connect/mcp'),
 // Databases connected directly (a read-only connection string)
 {id:'postgres',name:'PostgreSQL database',category:'Databases',holds:'Tables of the user\'s own PostgreSQL database',kind:'database',auth:'token',setup:'Give a read-only connection string (a user with SELECT rights only).',docs:'https://www.postgresql.org/docs/current/libpq-connect.html'},
 {id:'mysql',name:'MySQL / MariaDB database',category:'Databases',holds:'Tables of the user\'s own MySQL database',kind:'database',auth:'token',setup:'Give a read-only connection string.',docs:'https://dev.mysql.com/doc/'},
 {id:'bigquery',name:'Google BigQuery',category:'Databases',holds:'Datasets and tables in the user\'s BigQuery projects',kind:'database',auth:'oauth',setup:'Sign in with Google (BigQuery read scope).',docs:'https://cloud.google.com/bigquery/docs'},
 {id:'snowflake',name:'Snowflake',category:'Databases',holds:'Tables in the user\'s Snowflake account',kind:'database',auth:'token',setup:'Give account, user and a key-pair or token with a read-only role.',docs:'https://docs.snowflake.com'},
 {id:'s3',name:'Amazon S3 (or compatible)',category:'Files',holds:'CSV, JSON, Parquet and Excel files in the user\'s buckets',kind:'storage',auth:'token',setup:'Give an access key with read-only access to the bucket.',docs:'https://docs.aws.amazon.com/s3/'},
 {id:'google-analytics',name:'Google Analytics 4',category:'Analytics',holds:'Website traffic, users, events of the user\'s properties',kind:'api',auth:'oauth',setup:'Sign in with Google (Analytics read scope).',docs:'https://developers.google.com/analytics/devguides/reporting/data/v1'},
 {id:'shopify',name:'Shopify store',category:'Commerce',holds:'Products, orders, customers and inventory of the user\'s store',kind:'api',auth:'token',setup:'Create a custom app in the store admin with read scopes and paste its Admin API token and store domain.',docs:'https://shopify.dev/docs/api/admin-graphql'},
 {id:'woocommerce',name:'WooCommerce store',category:'Commerce',holds:'Products, orders and customers of the user\'s store',kind:'api',auth:'token',setup:'Create REST API keys (read) in WooCommerce settings.',docs:'https://woocommerce.github.io/woocommerce-rest-api-docs/'},
 {id:'salesforce',name:'Salesforce',category:'CRM',holds:'Accounts, opportunities, any object of the user\'s org',kind:'api',auth:'oauth',setup:'Sign in with Salesforce.',docs:'https://developer.salesforce.com/docs/apis'},
 {id:'kaggle',name:'Kaggle',category:'Datasets',holds:'Kaggle datasets (public and the user\'s private ones)',kind:'api',auth:'token',setup:'Create a Kaggle API token (kaggle.json) and paste username and key.',docs:'https://www.kaggle.com/docs/api'},
];
// OAuth servers that do not let this app register itself (probed 2026-12-02 with the real redirect address): no
// dynamic client registration (box, hubspot, zendesk, xero, docusign, slack), or registration open only to approved
// vendors / allow-listed redirect addresses (intercom, zoominfo, pitchbook, square, gamma, vercel, figma, canva, attio).
// Signing in needs an app registered with, or approved by, each platform first. The other 16 sign in directly.
const NEEDS_APP=new Set(['box','hubspot','zendesk','xero','docusign','slack','intercom','zoominfo','pitchbook','square','gamma','vercel','figma','canva','attio']);
for(const p of PRIVATE_PLATFORMS)if(p.auth==='oauth'&&p.kind==='mcp'&&NEEDS_APP.has(p.id))p.needsApp=true;

// Each platform as a studied source "private:<id>": connected per user, never checked on the platform's behalf.
export function privateSpecs():SourceSpec[]{
 return PRIVATE_PLATFORMS.map((p):SourceSpec=>({id:'private:'+p.id,name:p.name,publisher:p.name+' (the connecting user\'s own account)',firstHand:true,homepage:p.docs,docs:p.docs,
  terms:{licence:'The user\'s own data (or data they license)',use:'Read only for the user who connected it; stored values stay private to them (access descriptor of that user).'},
  access:{auth:'key',rateLimit:'Per the user\'s plan.',notes:'Connect: '+(p.auth==='oauth'?(p.needsApp?'OAuth sign-in (needs an app registered with or approved by the platform first; not available yet). ':'OAuth sign-in (Connectors → Sign in). '):p.auth==='token'?'token. ':'')+p.setup+(p.url?' Endpoint: '+p.url:'')},
  updates:'Live (read at the user\'s request).',coverage:p.holds+'. Category: '+p.category+'.',
  operations:p.kind==='mcp'?{
   tools:{means:'The tools the platform\'s MCP server offers to this connection (names, descriptions, inputs).',params:{},returns:{shape:'records',fields:[{name:'name',means:'Tool name',type:'string'},{name:'description',means:'What it does',type:'string'}]},examples:[{args:{},finds:'What can be read.'}]},
   call:{means:'Call one tool with its arguments.',params:{tool:{type:'string',means:'Tool name.',required:true},args:{type:'string',means:'JSON arguments.'}},returns:{shape:'records',fields:[{name:'(result)',means:'The tool\'s result',type:'object'}]},examples:[{args:{tool:'search',args:'{"query":"…"}'},finds:'Matching items.'}],pitfalls:['Only read tools are used for data collection; tools that change data need the user\'s confirmation.']},
  }:{
   list:{means:'Items (files, tables, objects) visible to this connection.',params:{path:{type:'string',means:'Folder, schema or object type.'}},returns:{shape:'records',fields:[{name:'name',means:'Item',type:'string'},{name:'kind',means:'Kind',type:'string'}]},examples:[{args:{path:''},finds:'Top-level items.'}]},
   read:{means:'Rows of one item (a file, a table, a query).',params:{item:{type:'string',means:'Item path or table.',required:true},query:{type:'string',means:'Filter or query (read-only).'}},returns:{shape:'records',fields:[{name:'(columns)',means:'The item\'s columns',type:'object'}]},examples:[{args:{item:'sales.csv'},finds:'Its rows.'}]},
  },
  via:{provider:'connector',args:{preset:p.id}},
  check:{operation:p.kind==='mcp'?'tools':'list',args:{},expect:{minRows:0,fields:[]}}}));
}
