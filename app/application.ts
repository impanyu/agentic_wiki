import {install} from '@/platform/application';
import {APP_OPS} from '@/app/jobs/programs';import {KINDS} from '@/app/work/kinds';import {APP_CLASSES} from '@/app/classes';import {BUILTIN} from '@/app/jobs/builtin';
import {redirectWork} from '@/app/work/redirect';import {raiseIssue,notifyAdmins} from '@/app/ops/issues';import {dataBackTo,pruneDataHistory} from '@/app/entity-db/history';
// This application, installed into the platform (platform/application.ts): its native classes and operations, the jobs it
// brings, the kinds of work its agents know, and what it does for the platform (its queue, its issues). Loaded once per process, before the platform first reads what is installed (the database
// client names this file as the way to start: app/entity-db/client.ts).
install({operations:APP_OPS,workKinds:KINDS,classes:APP_CLASSES,jobs:BUILTIN,hooks:{redirectWork,raiseIssue,notifyAdmins,dataBackTo,cleanUp:async db=>({history_dropped:await pruneDataHistory(db,90)})}});
