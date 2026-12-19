import type {Layer} from './layers';
// A class: its fields, how much history it keeps, the layer that owns it. origin: one of the platform's or an
// application's own (written in the host language, with native methods), or one an agent defined. table: where the
// objects of a native class are stored, when not in the general store of objects.
export type FieldType='text'|'number'|'date'|'flag'|'list'|'json'|'ref';
export type Field={key:string;type:FieldType;means?:string;required?:boolean;unique?:boolean;indexed?:boolean;searchable?:boolean;semantic?:boolean;ref?:string;column?:string;by?:string;needed_for?:string[]};
export type History='full'|'limited'|'none';
export type Kind={name:string;layer:Layer;title:string;means:string;origin:'platform'|'agent';fields:Field[];history:History;
 table?:{name:string;key:string[];filter?:Record<string,string>};layerField?:string;writable:boolean;parent?:string};
