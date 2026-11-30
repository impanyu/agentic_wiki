// Tenancy: every data point has a scope, part of its provenance — "public" (the world's open data, every reader sees
// it) or a tenant's id (data a user uploaded or connected: only that tenant sees it). The rules:
//  - Writing: data from public sources is public; data from a tenant's own uploads and connected stores carries that
//    tenant's scope. A private value's source is prefixed "tenant:<id>/", so it can never overwrite a public one.
//  - Reading: a reader sees public data and their own tenant's. Public pages and public APIs read public data only.
//  - A tenant's facts about a public member (their own figures for China) never enter the public record: they are
//    stored under the tenant (observations with the tenant's scope; tenant_attributes for attributes).
//  - Derived data follows the strictest of its inputs: all public → public; any input of tenant T → T; inputs of two
//    different tenants → refused (nobody may see both). This holds for the Refinery's measures and every tool that
//    combines data.
//  - The database enforces it as well (row-level security on the scoped tables, for every connection that is not the
//    platform's own), so a program's mistake cannot show a tenant's data to another.
export {PUBLIC,isTenant,checkScope,visibleScopes,combineScopes,scopedSource} from '@/app/entity-db/scope';
export type {Scope} from '@/app/entity-db/scope';
