import type {Translator} from '@/app/i18n/client';
// What a chart needs from the page that holds it: its props, a value setter, events, the reader's language. Any page
// (the framework's, or a generated app's) passes at least this.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type VizProps={props:Record<string,any>;setValue:(v:unknown)=>void;fire:(event:string,payload?:unknown)=>void;ctx:{locale:string;t:Translator}};
