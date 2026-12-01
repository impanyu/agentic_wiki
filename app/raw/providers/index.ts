import type {ProviderDef} from '@/app/public-data/sources';
import {pantheon} from './pantheon';
import {ourairports} from './ourairports';
import {tranco} from './tranco';
import {collegescorecard} from './collegescorecard';
import {imdb} from './imdb';
import {tvmaze} from './tvmaze';
import {uniprot} from './uniprot';
import {who} from './who';
import {unesco} from './unesco';
import {fdic} from './fdic';
import {scryfall} from './scryfall';
import {cremona} from './cremona';
import {bls,sec,census,usgsWater} from './usgov';
import {energystar,cms,urbanEducation,huggingface} from './open-data';
import {sdmx} from './sdmx';
import {pxweb,cso,ibge,insee,cbs,ons,statcan,unsdg,mospi} from './national';
// The Raw data layer's own source implementations (first-hand publishers, studied one by one; specs in app/raw/sources).
export const RAW_PROVIDERS:ProviderDef[]=[pantheon,ourairports,tranco,collegescorecard,imdb,tvmaze,uniprot,who,unesco,fdic,scryfall,cremona,bls,sec,census,usgsWater,energystar,cms,urbanEducation,huggingface,sdmx,pxweb,cso,ibge,insee,cbs,ons,statcan,unsdg,mospi];
