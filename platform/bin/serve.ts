import {openDb} from '../open';import {serve} from '../server';import {firstAdmin} from '../access';
// Start the platform on its own:  PLATFORM_DB_URL=postgres://…  PLATFORM_PORT=8080  node dist/serve.mjs
// Without a database address it runs on a database in memory (to try it out; nothing is kept).
const db=await openDb({memory:!process.env.PLATFORM_DB_URL});
const key=await firstAdmin(db);
// What it runs on is written down before the first request, so the administrator sees it at once.
await (await import('../resources')).check(db).catch(e=>console.error('[resources]',(e as Error).message));
const {port}=await serve(db,{port:Number(process.env.PLATFORM_PORT)||8080,host:process.env.PLATFORM_HOST||'127.0.0.1',runJobs:process.env.PLATFORM_JOBS!=='off'});
console.log('The platform is listening on port '+port+(process.env.PLATFORM_DB_URL?'':' (a database in memory: nothing is kept)')+'.');
if(key)console.log('The first administrator\'s key, shown this once — keep it:\n  '+key);
