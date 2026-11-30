import type {Queryable} from '@/app/entity-db/client';
// The framework's common classes: the top of every product's class tree (after schema.org's Thing, Place,
// Organization, Person, Event, Product, CreativeWork). Their fields are fixed by the framework and shared by every
// product; a product's curator designs only its own classes, which extend these and only add. Each field carries its
// meaning and its match rules (match words, exclusion words), which align outside data to it (./alignment.ts).
export type FieldType='text'|'number'|'date'|'url'|'code'|'entity'|'list';
export type Level='required'|'expected'|'optional';
export type FieldDef={key:string;kind:'attribute'|'metric';type:FieldType;unit?:string;level:Level;means:string;match:string[];exclude?:string[]};
const a=(key:string,type:FieldType,means:string,match:string[],exclude:string[]=[],level:Level='optional'):FieldDef=>({key,kind:'attribute',type,level,means,match,exclude});
const m=(key:string,unit:string,means:string,match:string[],exclude:string[]=[],level:Level='optional'):FieldDef=>({key,kind:'metric',type:'number',unit,level,means,match,exclude});

export const COMMON_CLASSES:Record<string,{label:string;extends?:string;means:string;fields:FieldDef[]}>={
 thing:{label:'Thing',means:'Anything the layer stores; every class extends it.',fields:[
  a('official_name','text','The full official name, when it differs from the common name.',['official name','full name','formal name','legal name'],['short']),
  a('native_name','text','The name in its own language or script.',['native name','local name','name in local language','endonym']),
  a('website','url','The official website address.',['website','official website','homepage','home page','web site','official url','web address','official site'],['wikipedia','image','logo','source','data url','api','product','shop','store','listing']),
  a('wikipedia','url','The English Wikipedia article address.',['wikipedia','wikipedia url','wiki','enwiki','wikipedia article','wikipedia link']),
  a('country','text','The country it belongs to or is located in, by common English name.',['country','country name','nation','countrylabel','country label'],['code','iso','population','density']),
  a('country_iso3','code','The ISO 3166-1 alpha-3 code of its country.',['country iso3','iso3','iso 3','country code','iso alpha 3','countryiso3code','iso country'],['iso2','alpha 2','region','dial','phone','calling']),
  a('inception','date','When it came into being (founded, formed, built, created, first described).',['inception','created','creation date','start date']),
 ]},
 place:{label:'Place',extends:'thing',means:'A place with a location on Earth or elsewhere.',fields:[
  a('latitude','number','Latitude of its centre, in decimal degrees (north positive).',['latitude','lat','lat dd','y coordinate','coord lat'],['longitude']),
  a('longitude','number','Longitude of its centre, in decimal degrees (east positive).',['longitude','lon','lng','long','x coordinate','coord lon'],['latitude']),
  a('continent','text','The continent it lies on.',['continent']),
  a('region','text','The first-level division it lies in (state, province, region).',['region','state','province','admin1','state province','iso region','subdivision'],['code','population','density']),
  a('city','text','The city, town or municipality it lies in.',['city','town','municipality','locality','city name']),
  a('address','text','Street address.',['address','street address','street','addr']),
  a('postal_code','code','Postal code.',['postal code','postcode','zip','zip code','zipcode']),
  a('timezone','text','Time zone (IANA name or UTC offset).',['timezone','time zone','tz','utc offset']),
  m('elevation','m','Height above sea level of its centre or highest point.',['elevation','altitude','height above sea level','elev'],['max','min']),
  m('area','km2','Total surface area (land and water).',['area','total area','surface area','size km2','area km2','area sq km'],['code','land','water','forest','urban','agricultural','arable','density','per','protected','built']),
  m('population','people','Number of people living there.',['population','inhabitants','total population','pop','residents'],['density','growth','rate','percent','share','urban','rural','per']),
 ]},
 organization:{label:'Organization',extends:'thing',means:'An organization: company, institution, club, agency, body.',fields:[
  a('founded','date','When it was founded or established.',['founded','established','foundation date','year founded','date founded','founding year','founded year','est']),
  a('headquarters','text','The city of its head office.',['headquarters','hq','head office','headquarters location','based in','seat']),
  a('industry','text','The industry or sector it works in.',['industry','sector','business sector','field']),
  a('legal_form','text','Its legal form (company type, non-profit, public body).',['legal form','company type','legal status','entity type','organization type']),
  a('parent_organization','text','The organization it belongs to.',['parent organization','parent company','parent','owner','owned by'],['child','subsidiar']),
  m('employees','people','Number of employees.',['employees','number of employees','staff','headcount','workforce','employee count'],['per','growth']),
  m('revenue','USD','Annual revenue.',['revenue','turnover','annual revenue','sales','total revenue'],['growth','per','share','margin']),
 ]},
 person:{label:'Person',extends:'thing',means:'A human being.',fields:[
  a('birth_date','date','Date of birth.',['birth date','date of birth','dob','born','birthdate','birthday']),
  a('death_date','date','Date of death.',['death date','date of death','died','dod']),
  a('birth_place','text','Place of birth.',['birth place','place of birth','birthplace','pob']),
  a('nationality','text','Country of citizenship.',['nationality','citizenship','country of citizenship']),
  a('gender','text','Gender.',['gender','sex']),
  a('occupation','text','Main occupation.',['occupation','profession','job','role']),
 ]},
 event:{label:'Event',extends:'thing',means:'Something that happens at a time and place.',fields:[
  a('start_date','date','When it begins.',['start date','begin','begins','date','from','start','opening date'],['end','update']),
  a('end_date','date','When it ends.',['end date','end','until','closing date','to date']),
  a('location','text','Where it takes place.',['location','venue','place','held at','host city']),
  a('organizer','text','Who organizes it.',['organizer','organiser','organized by','host','sanctioning body']),
  m('attendance','people','Number of people attending.',['attendance','attendees','visitors','spectators','audience'],['per']),
 ]},
 product:{label:'Product',extends:'thing',means:'A product or model offered to buyers.',fields:[
  a('brand','text','The brand it is sold under.',['brand','brand name','make','marque'],['model']),
  a('manufacturer','text','Who makes it.',['manufacturer','maker','producer','made by','oem']),
  a('model_number','code','The maker\'s model number.',['model number','model no','model code','mpn','part number']),
  a('release_date','date','When it was released or launched.',['release date','launch date','released','launched','availability date','introduced']),
  m('price','USD','Current list price.',['price','list price','msrp','retail price','cost','rrp'],['per unit','change','index']),
  m('weight','kg','Weight.',['weight','mass','net weight'],['max','load','capacity']),
 ]},
 creative_work:{label:'Creative work',extends:'thing',means:'A book, film, artwork, song, game or other creative work.',fields:[
  a('author','text','Who created it (author, writer, director, composer, artist).',['author','creator','writer','director','composer','artist','by']),
  a('publisher','text','Who published or released it.',['publisher','label','studio','distributor','published by']),
  a('publication_date','date','When it was first published or released.',['publication date','published','release date','released','year','first published'],['update']),
  a('language','text','Its original language.',['language','original language','lang','languages']),
  a('genre','list','Its genres.',['genre','genres','category','style']),
 ]},
};

// Writes the common classes' fields into their class rows: the framework's fields win over a curator's field with the
// same key, and are marked so curators cannot change them; the class's other fields stay.
export async function syncCommonClasses(db:Queryable):Promise<{classes:number;fields:number}>{
 let fields=0;
 for(const [type,c] of Object.entries(COMMON_CLASSES)){
  const cur=(await db.query<{schema:Record<string,unknown>}>('select schema from entity_types where type=$1::text',[type])).rows[0];
  const schema=(cur?.schema||{}) as Record<string,unknown>;
  const put=(list:unknown,mine:FieldDef[])=>{const own=new Set(mine.map(f=>f.key));
   const rest=(Array.isArray(list)?list:[]).filter(f=>!own.has(String((f as {key?:string})?.key)));
   return [...mine.map(f=>({...f,label:f.key.replace(/_/g,' ').replace(/^./,x=>x.toUpperCase()),framework:true})),...rest];};
  const next={...schema,kind:'class',framework:true,...(c.extends?{extends:c.extends}:{}),
   attributes:put(schema.attributes,c.fields.filter(f=>f.kind==='attribute')),metrics:put(schema.metrics,c.fields.filter(f=>f.kind==='metric'))};
  await db.query(`insert into entity_types(type,label,plural,description,schema,updated_by) values ($1,$2,$3,$4,$5::jsonb,'framework')
    on conflict (type) do update set schema=excluded.schema, updated_by='framework', updated_at=now()`,[type,c.label,c.label+'s',c.means,JSON.stringify(next)]);
  fields+=c.fields.length;
 }
 return {classes:Object.keys(COMMON_CLASSES).length,fields};
}
