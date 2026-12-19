import {install} from '@/platform/application';
import {APP_OPS} from '@/app/jobs/programs';import {KINDS} from '@/app/work/kinds';import {APP_CLASSES} from '@/app/classes';import {BUILTIN} from '@/app/jobs/builtin';
import {redirectWork} from '@/app/work/redirect';import {raiseIssue,notifyAdmins} from '@/app/ops/issues';import {dataBackTo,pruneDataHistory} from '@/app/entity-db/history';
// This application, installed into the platform (platform/application.ts): its native classes and operations, the jobs it
// brings, the kinds of work its agents know, and what it does for the platform (its queue, its issues). Loaded once per process, before the platform first reads what is installed (the database
// client names this file as the way to start: app/entity-db/client.ts).
// Its agents: who works in which layers (the first one named for a layer gets that layer's queue).
const AGENTS=[{id:'keeper',works_in:['io_in' as const],does:'Keeps the sources: studies them, repairs them, watches their health.'},{id:'collector',works_in:['data' as const,'refine' as const],does:'Collects and refines the data of each class.'},
 {id:'editor',works_in:['io_out' as const],does:'Builds and maintains what readers see.'},{id:'reviewer',works_in:['audit' as const],does:'Checks the data and the pages and says what is wrong.'},{id:'manager',works_in:['work' as const],does:'Plans the work and settles disputes.'},
 {id:'guide',works_in:['io_out' as const],does:'Receives what readers type: leads them to the page that answers it (with the parameters its page class declares), asks the editors for a page that is missing, passes a reported problem to the manager. It answers readers while they wait; it has no queue.'}];
install({agents:AGENTS,messages:{'data.changed':{class:'domain_class',means:'A domain class got new data (target: the class).'}},operations:APP_OPS,workKinds:KINDS,classes:APP_CLASSES,jobs:BUILTIN,hooks:{redirectWork,raiseIssue,notifyAdmins,dataBackTo,cleanUp:async db=>({history_dropped:await pruneDataHistory(db,90)})}});
