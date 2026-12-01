import type {SourceSpec} from '../spec';
// MusicBrainz, studied 2026-12-01 (musicbrainz.org/ws/2 search). Implementation: app/public-data/sources.ts (musicbrainz).
export const musicbrainzSpec:SourceSpec={
 id:'musicbrainz',name:'MusicBrainz',publisher:'MetaBrainz Foundation (community-edited)',firstHand:true,
 homepage:'https://musicbrainz.org',docs:'https://musicbrainz.org/doc/MusicBrainz_API',
 terms:{licence:'Core data CC0; supplementary data (tags, ratings) CC BY-NC-SA 3.0',use:'Core facts (artists, releases, dates) any use; tags and ratings non-commercial only. Commercial heavy use is asked to support MetaBrainz.',attribution:'MusicBrainz'},
 access:{auth:'none',rateLimit:'1 call a second per address; a meaningful User-Agent is required.',notes:'Monthly full dumps (PostgreSQL) for bulk work.'},
 updates:'Continuously; dumps twice a week.',
 coverage:'~2.5 M artists, ~4 M releases, ~35 M recordings.',
 operations:{
  search:{means:'Artists, albums (release groups), recordings or labels by Lucene query.',params:{entity:{type:'string',means:'Entity.',values:['artist','release-group','recording','label'],required:true},query:{type:'string',means:'Lucene query.',required:true,example:'artist:radiohead AND type:album'},count:{type:'integer',means:'Results.'}},
   returns:{shape:'records',fields:[{name:'id',means:'MusicBrainz id (MBID)',type:'id'},{name:'name',means:'Name or title',type:'string'},{name:'type',means:'Type (Group, Person, Album…)',type:'string'},{name:'country',means:'Country',type:'id'},{name:'begin',means:'Start or first release date',type:'date'}]},
   examples:[{args:{entity:'artist',query:'country:IS AND type:group'},finds:'Icelandic bands.'}],
   pitfalls:['No popularity measure (ratings are sparse and non-commercial): rank with another source.','Tags are non-commercial (CC BY-NC-SA).']},
 },
 check:{operation:'search',args:{entity:'artist',query:'artist:radiohead',count:3},expect:{minRows:1,fields:['id','name','type']}},
};
