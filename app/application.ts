import {install} from '@/platform/application';
import {OPS} from '@/app/jobs/programs';import {KINDS} from '@/app/work/kinds';
// This application, installed into the platform (platform/application.ts): its native operations and the kinds of
// work its agents know. Loaded once per process, before the platform first reads what is installed (the database
// client names this file as the way to start: app/entity-db/client.ts).
install({operations:OPS,workKinds:KINDS});
