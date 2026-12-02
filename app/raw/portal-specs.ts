import type {SourceSpec} from './spec';
import {ckanSpec,socrataSpec,opendatasoftSpec,udataSpec,arcgisHubSpec} from './sources/portals';
import PORTALS from './portals.json';
// Every open data portal found by probing (portals.json: platform, API base, dataset count, title, country, languages)
// becomes its own studied source "portal:<host>", built from its platform's spec with the portal fixed.
export type Portal={type:'ckan'|'socrata'|'opendatasoft'|'udata'|'arcgis_hub';base:string;datasets:number;title:string;publisher?:string;country?:string;languages?:string[];probed:string};
const BY:Record<Portal['type'],SourceSpec>={ckan:ckanSpec,socrata:socrataSpec,opendatasoft:opendatasoftSpec,udata:udataSpec,arcgis_hub:arcgisHubSpec};
export function portalSpecs():SourceSpec[]{
 return Object.entries(PORTALS as unknown as Record<string,Portal>).map(([host,p])=>{
  const t=BY[p.type];const portal=p.type==='ckan'?p.base:host;
  const operations=Object.fromEntries(Object.entries(t.operations).map(([k,o])=>{const params={...o.params};delete params.portal;
   return [k,{...o,params,examples:o.examples.map(e=>{const args={...e.args};delete args.portal;return {...e,args};})}];}));
  return {...t,id:'portal:'+host,name:p.title||host,publisher:p.publisher||p.title||host,homepage:p.base,
   coverage:`${p.datasets.toLocaleString('en')} datasets (probed ${p.probed})${p.country?'; country '+p.country:''}${p.languages?.length?'; language '+p.languages.join(', '):''}; ${t.name}.`,
   operations,via:{provider:p.type,args:{portal}},country:p.country,languages:p.languages,
   check:{...t.check,args:{count:3}}};
 });
}
