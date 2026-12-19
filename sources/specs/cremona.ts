import type {SourceSpec} from '../spec';
// Cremona's elliptic curve database, studied 2026-12-01 (github.com/JohnCremona/ecdata; live files). Implementation: app/raw/providers/cremona.ts.
export const cremonaSpec:SourceSpec={
 id:'cremona',name:'Cremona elliptic curve database',publisher:'John Cremona (University of Warwick)',firstHand:true,
 homepage:'https://johncremona.github.io/ecdata/',docs:'https://github.com/JohnCremona/ecdata/blob/master/docs/file-format.txt',
 terms:{licence:'Artistic License 2.0',use:'Any use; modified copies must be marked.',attribution:'J. E. Cremona, elliptic curve data'},
 access:{auth:'none',rateLimit:'Static files on GitHub (raw.githubusercontent.com); each 10,000-conductor block read once a week.',notes:'The LMFDB web API serves the same curves but challenges automated clients with a reCAPTCHA page: never call it; read these files.'},
 updates:'Occasional extensions of the conductor bound (last pushed 2026-11).',
 coverage:'All elliptic curves over Q with conductor below 500,000 (allbsd: BSD invariants of every curve).',
 operations:{
  curves:{means:'Elliptic curves in a conductor range, by rank, torsion or Sha: the first curves of rank 3, curves with large Sha.',
   params:{conductorMin:{type:'integer',means:'Conductor at least.'},conductorMax:{type:'integer',means:'Conductor at most.'},rank:{type:'integer',means:'Rank.'},torsion:{type:'integer',means:'Torsion order.'},minSha:{type:'integer',means:'Analytic Sha at least.'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'label',means:'Cremona label (11a1)',type:'id'},{name:'conductor',means:'Conductor N',type:'number'},{name:'ainvs',means:'Minimal Weierstrass coefficients [a1,a2,a3,a4,a6]',type:'string'},
    {name:'rank',means:'Rank',type:'number'},{name:'torsion',means:'Torsion order',type:'number'},{name:'tamagawaProduct',means:'Product of Tamagawa numbers',type:'number'},{name:'realPeriod',means:'Real period Ω',type:'number'},
    {name:'lValue',means:'L^(r)(E,1)/r!',type:'number'},{name:'regulator',means:'Regulator',type:'number'},{name:'sha',means:'Analytic order of Sha',type:'number'}]},
   examples:[{args:{conductorMin:1,conductorMax:50000,rank:3},finds:'Curves of rank 3 up to conductor 50,000 (5077a1 first).'}],
   pitfalls:['Cremona labels (11a1) differ from LMFDB labels (11.a2) for many curves: store both if matching LMFDB.','Sha is analytic (conjectural for rank ≥ 2).']},
 },
 check:{operation:'curves',args:{conductorMin:11,conductorMax:11},expect:{minRows:3,fields:['label','conductor','rank','torsion']}},
};
