import type {SourceSpec} from '../spec';
// ArcGIS Online public content, studied 2026-12-01 (www.arcgis.com/sharing/rest/search, feature layer /query). Implementation: app/public-data/sources.ts (arcgis).
export const arcgisSpec:SourceSpec={
 id:'arcgis',name:'ArcGIS Online (public)',publisher:'Esri (platform); each item is published by its owner (agencies, cities, researchers)',firstHand:false,
 copyOf:'A hosting platform: every layer is published by its owner (a city, an agency) under that owner\'s terms; read the item page for the publisher and licence before storing values.',
 homepage:'https://www.arcgis.com',docs:'https://developers.arcgis.com/rest/',
 terms:{licence:'Per item (stated in the item\'s licence info); platform under Esri terms',use:'Public items are viewable; reuse follows each item\'s licence.',attribution:'The item\'s owner (and Esri)'},
 access:{auth:'none',rateLimit:'Per layer: maxRecordCount (often 1,000–2,000) per query; page with resultOffset.'},
 updates:'Per item.',
 coverage:'Millions of public maps and layers, strongest for US local and state government data.',
 operations:{
  search_items:{means:'Find public layers and maps by words.',params:{query:{type:'string',means:'Words.',required:true},type:{type:'string',means:'Item type.',example:'Feature Service'},count:{type:'integer',means:'Results.'}},
   returns:{shape:'records',fields:[{name:'id',means:'Item id',type:'id'},{name:'title',means:'Title',type:'string'},{name:'owner',means:'Owner account',type:'string'},{name:'url',means:'Service URL',type:'url'}]},examples:[{args:{query:'national parks boundaries'},finds:'Park boundary layers.'}]},
  query_layer:{means:'Rows (and optionally geometry) of one public feature layer.',params:{url:{type:'string',means:'Layer URL (…/FeatureServer/n).',required:true},where:{type:'string',means:'SQL where.'},outFields:{type:'string',means:'Fields.'},count:{type:'integer',means:'Max features.'},returnGeometry:{type:'boolean',means:'Return GeoJSON.'}},
   returns:{shape:'records',fields:[{name:'(attributes)',means:'The layer\'s own attribute columns',type:'object'}]},examples:[{args:{url:'https://services.arcgis.com/…/FeatureServer/0',where:'STATE=\'NE\''},finds:'Rows in Nebraska.'}],
   pitfalls:['Field names and units are the owner\'s: read the layer\'s field descriptions.','Copies of other datasets are common: prefer the agency\'s own layer.']},
 },
 check:{operation:'search_items',args:{query:'USGS earthquakes',count:5},expect:{minRows:1,fields:['id','title','owner']}},
};
