import type {SourceSpec} from '../spec';
// Studied 2026-12-02 (live calls). Implementation: app/raw/providers/transit-parks.ts.

const MODES=['bus','rail','ferry','CB','DR','MB','PB','RB','TB','VP','FB','OR','AR','CC','CR','HR','IP','LR','MG','SR','TR','YR'];
export const ntdRidershipSpec:SourceSpec={
 id:'ntd_ridership',name:'National Transit Database: Monthly Ridership',publisher:'US Federal Transit Administration (FTA)',firstHand:true,homepage:'https://www.transit.dot.gov/ntd',docs:'https://data.transportation.gov/Public-Transit/Complete-Monthly-Ridership-with-adjustments-and-es/8bui-9xvu',
 terms:{licence:'US government work (public domain)',use:'Free to reuse.',attribution:'Federal Transit Administration, National Transit Database'},access:{auth:'none',notes:'Socrata dataset 8bui-9xvu; sums and groupings are computed on the server.'},
 updates:'Monthly, about two months after the month ends.',coverage:'Every US transit agency reporting to the NTD (about 2,200 agency-mode pairs), monthly since January 2002: unlinked passenger trips, vehicle revenue miles and hours, vehicles in peak service.',
 operations:{
  agencies:{means:'Agencies ranked by passenger trips.',params:{year:{type:'integer',means:'Calendar year (default latest 12 months).'},state:{type:'string',means:'State (two letters).'},mode:{type:'string',means:'Mode group or code.',values:MODES},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'agency',means:'Agency',type:'string'},{name:'state',means:'State',type:'string'},{name:'urbanArea',means:'Primary urban area',type:'string'},{name:'passengerTrips',means:'Unlinked passenger trips (boardings)',type:'number'},{name:'vehicleRevenueMiles',means:'Vehicle revenue miles',unit:'miles',type:'number'},{name:'vehicleRevenueHours',means:'Vehicle revenue hours',unit:'hours',type:'number'},{name:'tripsPerRevenueHour',means:'Boardings per revenue hour (productivity)',type:'number'},{name:'ntdId',means:'NTD id',type:'id'}]},
   examples:[{args:{},finds:'MTA New York City Transit (3.1 billion trips) far ahead of Chicago CTA (347 million).'}],pitfalls:['Trips are unlinked: a ride with one transfer counts twice.','Contracted service may be reported by the buying agency.']},
  cities:{means:'Urban areas ranked by passenger trips.',params:{year:{type:'integer',means:'Calendar year.'},mode:{type:'string',means:'Mode group or code.',values:MODES},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'urbanArea',means:'Census urban area',type:'string'},{name:'passengerTrips',means:'Unlinked passenger trips',type:'number'},{name:'agencies',means:'Agencies reporting',type:'number'}]},
   examples:[{args:{},finds:'New York (3.8 billion) then Los Angeles.'}],pitfalls:['Each agency is counted in its primary urban area only.']},
  modes:{means:'Passenger trips by mode.',params:{year:{type:'integer',means:'Calendar year.'},state:{type:'string',means:'State.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'mode',means:'Mode',type:'string'},{name:'modeCode',means:'NTD mode code',type:'id'},{name:'passengerTrips',means:'Unlinked passenger trips',type:'number'},{name:'share',means:'Share of all trips',unit:'%',type:'number'}]},
   examples:[{args:{},finds:'Bus 46%, heavy rail 39% nationally.'}],pitfalls:[]},
  history:{means:'Passenger trips per year or month, nationally or filtered.',params:{agency:{type:'string',means:'Agency name or NTD id.'},state:{type:'string',means:'State.'},mode:{type:'string',means:'Mode group or code.',values:MODES},monthly:{type:'boolean',means:'Monthly (last 10 years).'}},
   returns:{shape:'series',fields:[{name:'year',means:'Year (yearly)',type:'number'},{name:'month',means:'Month YYYY-MM (monthly)',type:'string'},{name:'passengerTrips',means:'Unlinked passenger trips',type:'number'},{name:'monthsReported',means:'Months with data in the year',type:'number'}]},
   examples:[{args:{},finds:'About 9 billion trips a year before 2020, a collapse in 2020-21.'}],pitfalls:['The current year is partial; check monthsReported.']},
 },
 check:{operation:'agencies',args:{count:20},expect:{minRows:20,fields:['agency','passengerTrips']}},
};

export const queueTimesSpec:SourceSpec={
 id:'queue_times',name:'Queue-Times.com',publisher:'Queue-Times.com',firstHand:true,homepage:'https://queue-times.com',docs:'https://queue-times.com/pages/api',
 terms:{licence:'Free API on condition of attribution',use:'Free to use; any page showing the data must display "Powered by Queue-Times.com" linking to https://queue-times.com/.',attribution:'Powered by Queue-Times.com (https://queue-times.com/)'},access:{auth:'none',notes:'parks.json, then parks/{id}/queue_times.json per park.'},
 updates:'Every 5 minutes while parks are open.',coverage:'About 130 theme parks in North America, Europe and Asia, with every ride\'s current posted waiting time.',
 operations:{
  parks:{means:'Parks covered.',params:{country:{type:'string',means:'Country name.'},query:{type:'string',means:'Text in the park or operator name.'}},
   returns:{shape:'records',fields:[{name:'park',means:'Park',type:'string'},{name:'operator',means:'Operator group',type:'string'},{name:'country',means:'Country',type:'string'},{name:'continent',means:'Continent',type:'string'},{name:'parkId',means:'Queue-Times park id',type:'id'},{name:'timezone',means:'Time zone',type:'string'},{name:'lat',means:'Latitude',type:'number'},{name:'lon',means:'Longitude',type:'number'}]},
   examples:[{args:{country:'Japan'},finds:'Tokyo Disneyland, DisneySea, Universal Studios Japan, Fuji-Q Highland, Legoland Japan.'}],pitfalls:[]},
  busiest:{means:'Parks ranked by average current wait.',params:{country:{type:'string',means:'Country name.'},query:{type:'string',means:'Text in park or operator.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'park',means:'Park',type:'string'},{name:'operator',means:'Operator',type:'string'},{name:'country',means:'Country',type:'string'},{name:'openRides',means:'Rides open now',type:'number'},{name:'averageWait',means:'Average posted wait of open rides',unit:'min',type:'number'},{name:'longestWait',means:'Longest wait',unit:'min',type:'number'},{name:'longestRide',means:'Ride with the longest wait',type:'string'},{name:'parkId',means:'Park id',type:'id'}]},
   examples:[{args:{},finds:'Tokyo DisneySea averaging about an hour during a Tokyo afternoon.'}],pitfalls:['A live snapshot: only parks open at this moment appear; rankings change with time zones.']},
  rides:{means:'Rides in one park by current wait.',params:{park:{type:'string',means:'Park id or name.',required:true}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'ride',means:'Ride',type:'string'},{name:'land',means:'Themed land',type:'string'},{name:'open',means:'Open now, true or false',type:'string'},{name:'waitMinutes',means:'Posted wait',unit:'min',type:'number'},{name:'lastUpdated',means:'Last update',type:'date'},{name:'rideId',means:'Ride id',type:'id'}]},
   examples:[{args:{park:'Disneyland'},finds:'Indiana Jones Adventure and Space Mountain at the top.'}],pitfalls:['Posted waits are the park\'s own estimates.']},
  top_waits:{means:'Longest current ride waits across parks.',params:{country:{type:'string',means:'Country name.'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'ride',means:'Ride',type:'string'},{name:'park',means:'Park',type:'string'},{name:'country',means:'Country',type:'string'},{name:'waitMinutes',means:'Posted wait',unit:'min',type:'number'},{name:'lastUpdated',means:'Last update',type:'date'}]},
   examples:[{args:{count:3},finds:'Journey to the Center of the Earth (Tokyo DisneySea) 200 minutes.'}],pitfalls:['Live: empty when no covered park is open.']},
 },
 check:{operation:'parks',args:{},expect:{minRows:50,fields:['park','country']}},
};
