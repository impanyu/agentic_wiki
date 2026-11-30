// Tenancy and access, to the data point. Two parts work together:
//  - The scope (app/entity-db/scope.ts) says whose storage a row lives in: "public" (the world's open data) or a
//    tenant's id. A private value's source is prefixed "tenant:<id>/", so it never overwrites a public one, and a
//    tenant's facts about a public member never enter the public record (tenant_attributes).
//  - The access descriptor (app/entity-db/access.ts) says who may read and write the row: owner, readers, writers —
//    as an operating system guards a file, here for each member, value, relation, attribute value, dataset and file.
//    Descriptors are stored once and rows hold their number; a row without one is public.
// Derived data is readable only by those who may read every input (the strictest rule, generalized); the database
// enforces reading and writing with row-level security for every connection that is not the platform's own.
export {PUBLIC,isTenant,checkScope,visibleScopes,combineScopes,scopedSource} from '@/app/entity-db/scope';
export type {Scope} from '@/app/entity-db/scope';
export {normalizeAccess,tenantAccess,canRead,canWrite,canChange,combineAccess,accessId,accessOf,readerOf,readableIds,writableIds,PUBLIC_ACCESS,PLATFORM} from '@/app/entity-db/access';
export type {Access,Principal,Reader} from '@/app/entity-db/access';
