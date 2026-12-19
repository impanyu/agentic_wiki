import type {SourceSpec} from '../spec';
// College Scorecard, studied 2026-12-01 (api.data.gov/ed/collegescorecard/v1; live calls). Implementation: app/raw/providers/collegescorecard.ts.
export const collegescorecardSpec:SourceSpec={
 id:'collegescorecard',name:'College Scorecard',publisher:'US Department of Education',firstHand:true,
 homepage:'https://collegescorecard.ed.gov',docs:'https://collegescorecard.ed.gov/data/api-documentation/',
 terms:{licence:'US government work (public domain)',use:'Any use.',attribution:'US Department of Education, College Scorecard'},
 access:{auth:'key',keyEnv:'COLLEGE_SCORECARD_API_KEY',rateLimit:'1,000 calls an hour with a free api.data.gov key; the shared DEMO_KEY allows about 10 an hour.',notes:'Fields are dotted names: school.* (identity), location.*, latest.* (most recent year of each measure), <year>.* for a given year. The data dictionary lists ~3,000.'},
 updates:'Yearly data release (usually spring), occasional mid-year refreshes; latest.* points at the newest year of each measure (years differ by measure).',
 coverage:'~6,300 US institutions taking federal student aid (Title IV), with admissions, cost, aid, completion and earnings.',
 operations:{
  schools:{means:'US colleges filtered and sorted at the source: the largest public universities in Nebraska, the lowest admission rates nationwide, earnings ten years after entry.',
   params:{state:{type:'string',means:'Two-letter state.',example:'NE'},name:{type:'string',means:'Name contains.',example:'Nebraska'},ownership:{type:'string',means:'1 public, 2 private non-profit, 3 for-profit.',values:['1','2','3']},
    predominantDegree:{type:'string',means:'1 certificate, 2 associate, 3 bachelor, 4 graduate.',values:['1','2','3','4']},ids:{type:'list',means:'UNITIDs.'},
    fields:{type:'list',means:'Dotted fields to return.',example:'school.name,latest.student.size'},sort:{type:'string',means:'Field:asc|desc.',example:'latest.student.size:desc'},count:{type:'integer',means:'How many (up to 7,000).'}},
   returns:{shape:'records',paging:'100 a page',fields:[
    {name:'id',means:'IPEDS UNITID',type:'id'},{name:'school.name',means:'Name',type:'string'},{name:'school.state',means:'State',type:'string'},
    {name:'latest.student.size',means:'Undergraduate degree-seeking enrolment (fall)',unit:'students',type:'number'},
    {name:'latest.admissions.admission_rate.overall',means:'Admission rate (share of applicants admitted)',unit:'fraction 0–1',type:'number'},
    {name:'latest.admissions.sat_scores.average.overall',means:'Average SAT of admitted students',unit:'points (400–1600)',type:'number'},
    {name:'latest.cost.tuition.in_state',means:'In-state tuition and fees',unit:'USD per year',type:'number'},{name:'latest.cost.tuition.out_of_state',means:'Out-of-state tuition and fees',unit:'USD per year',type:'number'},
    {name:'latest.cost.avg_net_price.overall',means:'Average net price after grants',unit:'USD per year',type:'number'},
    {name:'latest.completion.rate_suppressed.overall',means:'Completion rate within 150% of normal time',unit:'fraction 0–1',type:'number'},
    {name:'latest.earnings.10_yrs_after_entry.median',means:'Median earnings of former students 10 years after entry',unit:'USD per year',type:'number'},
    {name:'latest.aid.median_debt.completers.overall',means:'Median debt of completers',unit:'USD',type:'number'},{name:'latest.school.endowment.end',means:'Endowment at year end',unit:'USD',type:'number'},
   ]},
   examples:[{args:{state:'NE',sort:'latest.student.size:desc'},finds:'Nebraska institutions by undergraduate size.'},{args:{predominantDegree:'3',sort:'latest.admissions.admission_rate.overall:asc',count:100},finds:'The most selective bachelor\'s colleges.'}],
   pitfalls:['Rates are fractions (0.87), not percentages.','student.size counts undergraduates only; graduate enrolment is latest.student.grad_students.','Branch campuses are separate rows; some systems report as one.','null means suppressed for privacy (small cohorts), not zero.']},
 },
 check:{operation:'schools',args:{ids:['181464','166027']},expect:{minRows:2,fields:['id','school.name','latest.student.size']}},
};
