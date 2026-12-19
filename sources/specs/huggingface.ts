import type {SourceSpec} from '../spec';
// Hugging Face Hub, studied 2026-12-01 (huggingface.co/api/models|datasets|spaces; live calls). Implementation: app/raw/providers/open-data.ts (huggingface).
export const huggingfaceSpec:SourceSpec={
 id:'huggingface',name:'Hugging Face Hub',publisher:'Hugging Face, Inc.',firstHand:true,
 homepage:'https://huggingface.co',docs:'https://huggingface.co/docs/hub/api',
 terms:{licence:'Hub metadata under Hugging Face Terms of Service; each model or dataset has its own licence',use:'Metadata (downloads, likes) may be shown with links.',attribution:'Hugging Face'},
 access:{auth:'none',rateLimit:'Anonymous calls are rate limited per address (HTTP 429); pages of up to 1,000 with a Link header.'},
 updates:'Continuously; downloads are a rolling 30-day count.',
 coverage:'~2 M models, ~400,000 datasets, ~500,000 spaces.',
 operations:{
  list:{means:'Models, datasets or spaces by downloads, likes or trend: the most downloaded text-generation models.',
   params:{kind:{type:'string',means:'What to list.',values:['models','datasets','spaces'],required:true},sort:{type:'string',means:'Order.',values:['downloads','likes','trendingScore','createdAt']},filter:{type:'string',means:'Tag filter.',example:'text-generation'},author:{type:'string',means:'Author.'},search:{type:'string',means:'Words in the id.'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'id',means:'Repository id (author/name)',type:'id'},{name:'downloads',means:'Downloads over the last 30 days',unit:'downloads',type:'number'},{name:'likes',means:'Likes (all time)',type:'number'},{name:'task',means:'Pipeline task',type:'string'},{name:'created',means:'Created',type:'date'}]},
   examples:[{args:{kind:'models',filter:'text-generation',count:100},finds:'The 100 most downloaded text-generation models this month.'}],
   pitfalls:['downloads is a 30-day window, not all time.','Downloads are dominated by automated pipelines (small embedding models top the list).']},
 },
 check:{operation:'list',args:{kind:'models',count:10},expect:{minRows:10,fields:['id','downloads','likes']}},
};
