import type {SourceSpec} from '../spec';
// Scryfall, studied 2026-12-01 (api.scryfall.com; live calls). Implementation: app/raw/providers/scryfall.ts.
export const scryfallSpec:SourceSpec={
 id:'scryfall',name:'Scryfall',publisher:'Scryfall LLC',firstHand:true,
 homepage:'https://scryfall.com',docs:'https://scryfall.com/docs/api',
 terms:{licence:'Scryfall API terms (free use; Magic card data and images are Wizards of the Coast property under its Fan Content Policy)',use:'Free use; do not paywall the data, do not imply endorsement, keep artist and copyright credits on images.',attribution:'Scryfall; card data © Wizards of the Coast'},
 access:{auth:'none',rateLimit:'10 calls a second (50–100 ms between calls).',notes:'Bulk files (bulk-data endpoint) exist for whole-database reads.'},
 updates:'Card data on each set release; prices daily.',
 coverage:'Every Magic: The Gathering card and printing (~30,000 unique cards).',
 operations:{
  cards:{means:'Cards matching a Scryfall search, ordered by price, EDHREC popularity, release or mana value.',
   params:{query:{type:'string',means:'Scryfall search syntax.',example:'t:dragon',required:true},order:{type:'string',means:'Order.',values:['usd','eur','edhrec','released','name','rarity','cmc','power']},dir:{type:'string',means:'Direction.',values:['desc','asc']},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',paging:'175 a page',fields:[{name:'name',means:'Card name',type:'string'},{name:'set',means:'Set code',type:'id'},{name:'rarity',means:'Rarity',type:'string'},{name:'released',means:'Release date',type:'date'},
    {name:'usd',means:'Market price (TCGplayer, cheapest printing shown)',unit:'USD',type:'number'},{name:'eur',means:'Cardmarket price',unit:'EUR',type:'number'},{name:'edhrecRank',means:'EDHREC popularity rank (1 = most played in Commander)',type:'number'}]},
   examples:[{args:{query:'r:mythic',order:'usd',count:100},finds:'The 100 most expensive mythic cards.'}],
   pitfalls:['unique=cards returns one printing per card; prices differ by printing.','edhrec order is ascending (rank 1 first).']},
 },
 check:{operation:'cards',args:{query:'!"Lightning Bolt" OR !"Counterspell" OR !"Llanowar Elves"',count:3},expect:{minRows:3,fields:['name','set','released']}},
};
