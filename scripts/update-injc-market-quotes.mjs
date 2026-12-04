/* INJC verified delayed intraday prints, including actual pre-market trades.
 * Scheduled every 5m during US trading hours; never manufactures prices.
 */
import fs from 'node:fs/promises';
const path='market-data/injc-etf-quotes.json',now=new Date();
const parts=d=>Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',weekday:'short',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).formatToParts(d).map(p=>[p.type,p.value]));
const ny=parts(now),min=(Number(ny.hour)%24)*60+Number(ny.minute),date=ny.year+'-'+ny.month+'-'+ny.day;
if(['Sat','Sun'].includes(ny.weekday)||min<240||min>1190){
 console.log('Outside Nasdaq pre-market/core-session snapshot window.');process.exit(0);
}
const nyKey=d=>{const p=parts(d);return p.year+'-'+p.month+'-'+p.day};
const safe=x=>x===null||x===undefined||x===''||!Number.isFinite(Number(x))?null:Number(x);
const session=time=>{
 const d=parts(new Date(time)),minutes=(Number(d.hour)%24)*60+Number(d.minute);
 const thanksgivingFriday=d.month==='11'&&d.weekday==='Fri'&&Number(d.day)>=23&&Number(d.day)<=29;
 const closed=['Sat','Sun'].includes(d.weekday)||(d.month==='11'&&d.weekday==='Thu'&&Number(d.day)>=22&&Number(d.day)<=28);
 const end=thanksgivingFriday||(d.month==='12'&&d.day==='24')?780:960;
 if(closed)return 'other';
 return minutes>=240&&minutes<570?'pre':minutes>=570&&minutes<end?'regular':'other';
};
const previous=JSON.parse(await fs.readFile(path,'utf8'));
const archived=new Map();
function remember(points){
 for(const p of points||[]){
  const t=Date.parse(p.time),day=Number.isFinite(t)?nyKey(new Date(t)):null;
  if(!day||!(p.close>0)||!['pre','regular'].includes(p.session))continue;
  if(!archived.has(day))archived.set(day,new Map());
  const rows=archived.get(day),old=rows.get(p.time);
  rows.set(p.time,{...old,...Object.fromEntries(Object.entries(p).filter(([,v])=>v!==null&&v!==undefined))});
 }
}
for(const entry of previous.sessions||[])remember(entry.points);
remember(previous.points);
if(previous.quote?.price>0&&previous.quote.quoteTime)remember([{time:previous.quote.quoteTime,close:previous.quote.price,session:previous.quote.session}]);
let payload;
for(const host of ['query1.finance.yahoo.com','query2.finance.yahoo.com']){
 try{
  const res=await fetch('https://'+host+'/v8/finance/chart/INJC?range=5d&interval=1m&includePrePost=true',{
   signal:AbortSignal.timeout(16000),headers:{accept:'application/json','user-agent':'Mozilla/5.0 (compatible; INJNodeMarketMonitor/2.0)'}});
  if(!res.ok)throw Error('HTTP '+res.status);
  const obj=(await res.json())?.chart?.result?.[0];
  if(!obj||obj.meta?.symbol!=='INJC')throw Error('No verified INJC quote chart');
  const meta=obj.meta||{},q=obj.indicators?.quote?.[0]||{};
  const pts=(obj.timestamp||[]).map((timestamp,i)=>{
   const time=new Date(Number(timestamp)*1000).toISOString();
   return {time,session:session(Date.parse(time)),open:safe(q.open?.[i]),high:safe(q.high?.[i]),low:safe(q.low?.[i]),close:safe(q.close?.[i]),volume:safe(q.volume?.[i])};
  }).filter(p=>p.close!==null&&p.close>0&&(p.session==='pre'||p.session==='regular'));
  remember(pts);
  const todayPts=pts.filter(p=>nyKey(new Date(p.time))===date);
  const regular=todayPts.filter(p=>p.session==='regular'),pre=todayPts.filter(p=>p.session==='pre');
  const active=regular.length?'regular':pre.length?'pre':null;
  if(!active)throw Error('No actual pre-market or regular-market INJC prints for '+date);
  const selected=(active==='pre'?pre:regular).at(-1);
  let price=selected.close,quoteTime=Date.parse(selected.time);
  const reportedPrice=safe(active==='pre'?meta.preMarketPrice:meta.regularMarketPrice);
  const reportedTime=Number(active==='pre'?meta.preMarketTime:meta.regularMarketTime)*1000;
  if(Number.isFinite(reportedPrice)&&reportedPrice>0&&Number.isFinite(reportedTime)&&reportedTime>quoteTime
    &&nyKey(new Date(reportedTime))===date&&session(reportedTime)===active){
    price=reportedPrice;quoteTime=reportedTime;
    todayPts.push({time:new Date(quoteTime).toISOString(),close:price,session:active});
  }
  const priorRegular=pts.filter(p=>p.session==='regular'&&nyKey(new Date(p.time))<date).at(-1);
  const metaDay=Number.isFinite(Number(meta.regularMarketTime))?nyKey(new Date(Number(meta.regularMarketTime)*1000)):null;
  const prev=priorRegular?.close??(metaDay===date?safe(meta.previousClose):null);
  const candidate={schemaVersion:1,ticker:'INJC',generatedAt:now.toISOString(),source:'Yahoo Finance · quotes may be delayed',
   quote:{price,quoteTime:new Date(quoteTime).toISOString(),session:active,
    previous:prev,change:prev&&prev>0?(price-prev)/prev*100:null,
    open:regular[0]?.open??null,
    high:regular.length?((metaDay===date?safe(meta.regularMarketDayHigh):null)??Math.max(...regular.map(p=>p.high??p.close))):null,
    low:regular.length?((metaDay===date?safe(meta.regularMarketDayLow):null)??Math.min(...regular.map(p=>p.low??p.close))):null,
    volume:regular.length?((metaDay===date?safe(meta.regularMarketVolume):null)??regular.reduce((sum,p)=>sum+(p.volume??0),0)):null},
   points:todayPts};
  if(!payload||Date.parse(candidate.quote.quoteTime)>Date.parse(payload.quote.quoteTime))payload=candidate;
 }catch(e){console.warn(host+': '+e.message);}
}

// Secondary path: the Nasdaq website public last-sale snapshot may contain a newer tick
// than the Yahoo intraday bars. It is NOT a licensed Nasdaq streaming entitlement.
function parseNasdaqEt(s){
 if(typeof s!=='string')return NaN;
 const m=s.match(/([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)\s*(ET|EST|EDT)/i);
 if(!m)return NaN;
 const month=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].indexOf(m[1].slice(0,3).toLowerCase());
 if(month<0)return NaN;
 let h=Number(m[4])%12;if(m[7].toUpperCase()==='PM')h+=12;
 const naive=Date.UTC(Number(m[3]),month,Number(m[2]),h,Number(m[5]),Number(m[6]||0));
 const zone=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',timeZoneName:'shortOffset'}).formatToParts(new Date(naive)).find(p=>p.type==='timeZoneName')?.value||'GMT-5';
 const z=zone.match(/GMT([+-])(\d{1,2})(?::(\d\d))?/);
 const offset=z?(z[1]==='-'?-1:1)*(Number(z[2])*60+Number(z[3]||0)):-300;
 return naive-offset*60000;
}
const quoteValue=s=>{
 if(s===null||s===undefined||s==='')return null;
 const n=typeof s==='number'?s:Number(String(s).trim().replace(/[,$%\s]/g,''));
 return Number.isFinite(n)?n:null;
};
try{
 const res=await fetch('https://api.nasdaq.com/api/quote/INJC/info?assetclass=etf',{
   signal:AbortSignal.timeout(9000),
   headers:{accept:'application/json, text/plain, */*','user-agent':'Mozilla/5.0 (compatible; INJNodeETFQuote/2.1)','referer':'https://www.nasdaq.com/'}
 });
 if(!res.ok)throw Error('Nasdaq HTTP '+res.status);
 const raw=await res.json(),d=raw?.data;
 if(d?.symbol&&String(d.symbol).toUpperCase()!=='INJC')throw Error('Symbol mismatch');
 const primary=d?.primaryData;
 const price=quoteValue(primary?.lastSalePrice);
 const timestamp=parseNasdaqEt(primary?.lastTradeTimestamp??primary?.lastTradeTime??primary?.lastTradeDateTime??'');
 if(!(price>0)||!Number.isFinite(timestamp)||timestamp>now.getTime()+120000
   ||nyKey(new Date(timestamp))!==date||!['pre','regular'].includes(session(timestamp)))throw Error('No timestamped INJC Nasdaq trade for today');
 const oldTime=Date.parse(payload?.quote?.quoteTime||'');
 if(!Number.isFinite(oldTime)||timestamp>=oldTime){
   const delta=quoteValue(primary.netChange),percentage=quoteValue(primary.percentageChange);
   const prev=Number.isFinite(delta)?price-delta:payload?.quote?.previous??null;
   const sameDay=payload?.quote?.quoteTime&&nyKey(new Date(payload.quote.quoteTime))===date;
   payload={schemaVersion:1,ticker:'INJC',generatedAt:now.toISOString(),
     source:'Nasdaq.com public last-sale · timestamped, may be delayed',
     quote:{
       price,quoteTime:new Date(timestamp).toISOString(),session:session(timestamp),
       previous:prev,change:Number.isFinite(percentage)?percentage:prev>0?(price-prev)/prev*100:null,
       open:sameDay?payload.quote.open:null,high:sameDay?payload.quote.high:null,
       low:sameDay?payload.quote.low:null,volume:sameDay?payload.quote.volume:null
     },
     points:payload?.points||[]};
   console.log('Prioritized public Nasdaq.com last-sale',price,new Date(timestamp).toISOString());
 }
}catch(e){console.warn('Nasdaq public quote unavailable; using timestamped Yahoo backup: '+e.message);}

// Preserve every observed point across runs, and retain 30 recent sessions.
if(payload){
 remember(payload.points);
 remember([{time:payload.quote.quoteTime,close:payload.quote.price,session:payload.quote.session}]);
}
if(!payload||Date.parse(previous.quote?.quoteTime||'')>Date.parse(payload.quote?.quoteTime||''))payload={...previous};
else if(previous.quote?.quoteTime&&nyKey(new Date(previous.quote.quoteTime))===nyKey(new Date(payload.quote.quoteTime))&&previous.quote.session===payload.quote.session){
 const q=payload.quote,old=previous.quote;
 for(const key of ['open','high','low','volume','previous','change'])if(q[key]===null||q[key]===undefined)q[key]=old[key]??null;
}
const sessions=[...archived].sort(([a],[b])=>a.localeCompare(b)).slice(-30).map(([date,rows])=>({date,points:[...rows.values()].sort((a,b)=>a.time.localeCompare(b.time))}));
// Recover the newest timestamped archived trade without inventing volume.
const latest=sessions.flatMap(row=>row.points).filter(p=>p.close>0&&Date.parse(p.time)<=now.getTime()+120000).at(-1);
if(latest&&(!payload.quote||!Number.isFinite(Date.parse(payload.quote.quoteTime))||Date.parse(latest.time)>Date.parse(payload.quote.quoteTime))){
 const day=nyKey(new Date(latest.time)),rows=sessions.find(r=>r.date===day)?.points||[];
 const regular=rows.filter(p=>p.session==='regular');
 const prev=sessions.filter(r=>r.date<day).flatMap(r=>r.points).filter(p=>p.session==='regular').at(-1)?.close??null;
 payload={schemaVersion:1,ticker:'INJC',source:'Archived provider trade · potentially delayed',
   quote:{price:latest.close,quoteTime:latest.time,session:latest.session,previous:prev,
     change:prev>0?(latest.close-prev)/prev*100:null,open:regular[0]?.open??null,
     high:regular.length?Math.max(...regular.map(p=>p.high??p.close)):null,
     low:regular.length?Math.min(...regular.map(p=>p.low??p.close)):null,volume:null},points:rows};
}
if(!payload.quote){console.warn('No verified quote yet');process.exit(0);}
const quoteDay=nyKey(new Date(payload.quote.quoteTime));
payload.points=sessions.find(row=>row.date===quoteDay)?.points||payload.points||[];
payload.sessions=sessions;
const comparable=o=>JSON.stringify({quote:o.quote,points:o.points,sessions:o.sessions});
if(comparable(previous)===comparable(payload)){console.log('No new verified quote or history.');process.exit(0);}
payload.generatedAt=now.toISOString();
await fs.writeFile(path,JSON.stringify(payload,null,2)+'\n');
console.log('INJC archive updated:',sessions.length,'sessions; latest',payload.quote.quoteTime);
