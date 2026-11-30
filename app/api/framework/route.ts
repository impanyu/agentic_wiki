import {FRAMEWORK,PROJECT_CONFIG,PROJECT_DESIGNS,BOUNDARY_DEBT} from '@/app/framework/manifest';
// The framework's manifest: what every project gets fixed, what each project designs (app/framework/manifest.ts).
export const dynamic='force-static';
export function GET(){
 return Response.json({framework:'Autonomous Data Platform',fixed:FRAMEWORK.map(({layer,name,does,internal,external})=>({layer,name,does,...(internal?{internal}:{}),...(external?{external}:{})})),
  designedByEachProject:PROJECT_DESIGNS,projectConfiguration:PROJECT_CONFIG,boundaryDebt:BOUNDARY_DEBT.map(d=>({why:d.why,imports:d.edges.length}))},
  {headers:{'cache-control':'public, max-age=3600'}});
}
