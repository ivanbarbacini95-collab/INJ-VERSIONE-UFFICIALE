/* INJ Node Official · Fund-flow zero baseline and traded-share volume.
   Fund flows: only issuer/qualified verified daily creations/redemptions.
   Volume: real reported INJC shares traded, never fund inflow or INJ spot volume.
   No interpolation between missing dates, no invented market data. */
(() => {
 'use strict';
 const $=id=>document.getElementById(id);
 const lang=()=>document.documentElement.lang==='en'?'en':'it';
 const tr=(it,en)=>lang()==='en'?en:it;
 const nyDay=time=>{
   const p=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',
     year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(time));
   const parts=Object.fromEntries(p.map(x=>[x.type,x.value]));
   return parts.year+'-'+parts.month+'-'+parts.day;
 };
 const dateFmt=k=>k.slice(8)+'/'+k.slice(5,7);
 const number=n=>Number(n).toLocaleString(lang()==='en'?'en-US':'it-IT',{maximumFractionDigits:0});
 const compact=(n,unit='')=>{
   if(!Number.isFinite(n))return '—';
   const abs=Math.abs(n),suffix=abs>=1e9?'B':abs>=1e6?'M':abs>=1e3?'K':'';
   const value=abs>=1e9?n/1e9:abs>=1e6?n/1e6:abs>=1e3?n/1e3:n;
   const decimals=suffix&&Math.abs(value)<10?1:0;
   return (n<0?'-':'')+(unit?unit:'')+Math.abs(value).toLocaleString(lang()==='en'?'en-US':'it-IT',
     {maximumFractionDigits:decimals})+suffix;
 };
 const roundTop=value=>{
   if(!(value>0))return 0;
   const exponent=Math.pow(10,Math.floor(Math.log10(value)));
   const target=value/exponent;
   const step=[1,2,2.5,5,10].find(n=>n>=target)||10;
   return step*exponent;
 };
 const cssNum=id=>Math.max(1,Number.parseFloat(getComputedStyle($(id)).getPropertyValue('--injc-flow-day-width'))||58);
 let flowDates=[],flowMap=new Map(),flowRenderKey='',flowFirst=true,flowRaf=0;
 function axisValues(id,top,half,unit=''){
   const root=$(id);if(!root)return;
   const nodes=root.querySelectorAll('[data-y-axis]');
   const values=[top,top/2,0,-top/2,-top];
   nodes.forEach((node,i)=>{node.textContent=top?compact(values[i],unit):(i===2?'0':'—');});
 }
 function flowScale(){
   const el=$('etfFlowHistory');if(!el||!flowDates.length)return;
   const width=cssNum('etfFlowHistory');
   const first=Math.max(0,Math.floor(el.scrollLeft/width));
   const end=Math.min(flowDates.length,Math.ceil((el.scrollLeft+el.clientWidth)/width)+1);
   let high=0;
   for(let i=first;i<end;i++){
     const data=flowMap.get(flowDates[i]);
     if(data)high=Math.max(high,data.inflowUsd,data.outflowUsd);
   }
   const scale=roundTop(high);
   axisValues('etfFlowRightAxis',scale,scale/2,'$');
   el.querySelectorAll('.injc-flow-day').forEach(day=>{
     const row=flowMap.get(day.dataset.day);
     if(!row)return;
     for(const side of ['inflow','outflow']){
       const bar=day.querySelector('.injc-flow-column.'+side);
       if(!bar)continue;
       const value=row[side+'Usd'];
       bar.style.height=value===0?'2px':(scale>0?Math.min(50,value/scale*50):0).toFixed(3)+'%';
     }
   });
   setText('etfFlowScaleNote',scale?tr('Scala ±','Scale ±')+compact(scale,'$'):tr('In attesa dei flussi','Awaiting flows'));
 }
 function setText(id,value){const e=$(id);if(e)e.textContent=value;}
 function scheduleFlowScale(){
   if(flowRaf)return;
   flowRaf=requestAnimationFrame(()=>{flowRaf=0;flowScale();});
 }
 function showFlowTooltip(day,evt){
   const el=$('etfFlowTooltip'),wrap=$('etfFlowGraph');
   if(!el||!wrap)return;
   const d=flowMap.get(day.dataset.day);
   const title=el.querySelector('.injc-tip-date');
   const body=el.querySelector('.injc-tip-body');
   title.textContent=day.dataset.day;
   body.textContent=d
     ?'INFLOW '+compact(d.inflowUsd,'$')+' · OUTFLOW '+compact(d.outflowUsd,'$')+
       ' · NET '+compact(d.inflowUsd-d.outflowUsd,'$')
     :tr('Report giornaliero non ancora verificato','Daily report not yet verified');
   el.hidden=false;
   const graphRect=wrap.getBoundingClientRect();
   const dayRect=day.getBoundingClientRect();
   const x=evt&&Number.isFinite(evt.clientX)?evt.clientX-graphRect.left:
     dayRect.left-graphRect.left+dayRect.width/2;
   el.style.left=Math.max(90,Math.min(wrap.clientWidth-90,x))+'px';
 }
 function hideFlowTooltip(){const t=$('etfFlowTooltip');if(t)t.hidden=true;}
 window.__injcEtfFlowsRender=function({dateKeys,rows,today}){
   const el=$('etfFlowHistory');if(!el)return;
   flowDates=dateKeys.slice();
   flowMap=new Map(rows.filter(Boolean).map(r=>[r.date,r]));
   const noData=$('etfFlowEmpty'),graph=$('etfFlowGraph');
   if(noData)noData.hidden=flowMap.size>0;
   if(graph)graph.classList.toggle('is-awaiting-reports',flowMap.size===0);
   setText('etfFlowsSummary',flowMap.size
     ?tr(flowMap.size+' sedute con flussi verificati',flowMap.size+' sessions with verified fund flows')
     :tr('Nessun report verificato · valore sconosciuto, non zero',
         'No verified report · unknown value, not zero'));
   const key=flowDates.join('|')+'::'+[...flowMap.values()].map(r=>[r.date,r.inflowUsd,r.outflowUsd].join(':')).join('|');
   if(key===flowRenderKey){scheduleFlowScale();return;}
   const atEnd=flowFirst||el.scrollWidth-el.clientWidth-el.scrollLeft<85,previousScroll=el.scrollLeft;
   flowRenderKey=key;
   const frag=document.createDocumentFragment();
   for(const k of flowDates){
     const row=flowMap.get(k);
     const day=document.createElement('div');day.className='injc-flow-day';day.dataset.day=k;
     if(k===today)day.classList.add('is-current');
     day.tabIndex=0;
     day.setAttribute('role','group');
     day.setAttribute('aria-label',k+' '+(row?'Inflow '+number(row.inflowUsd)+' USD, Outflow '+number(row.outflowUsd)+' USD':
       tr('dati in attesa','pending report')));
     const columns=document.createElement('div');columns.className='injc-flow-columns';
     if(row){
       for(const side of ['inflow','outflow']){
         const bar=document.createElement('i');
         bar.className='injc-flow-column '+side+' is-verified';
         if(row[side+'Usd']===0)bar.classList.add('is-zero');
         bar.style.height='0%';
         columns.appendChild(bar);
       }
     }else day.classList.add('is-missing');
     day.appendChild(columns);
     const stamp=document.createElement('span');stamp.className='injc-flow-date';stamp.textContent=dateFmt(k);day.appendChild(stamp);
     const state=document.createElement('small');state.className='injc-flow-day-state';state.textContent=row?'✓':k===today?tr('OGGI','TODAY'):'·';day.appendChild(state);
     day.addEventListener('pointerenter',e=>showFlowTooltip(day,e));
     day.addEventListener('pointermove',e=>{if(e.pointerType==='mouse')showFlowTooltip(day,e);});
     day.addEventListener('pointerleave',hideFlowTooltip);
     day.addEventListener('click',e=>showFlowTooltip(day,e));
     day.addEventListener('focus',()=>showFlowTooltip(day));
     day.addEventListener('blur',hideFlowTooltip);
     frag.appendChild(day);
   }
   el.replaceChildren(frag);
   if(atEnd)el.scrollLeft=el.scrollWidth;
   else el.scrollLeft=Math.min(previousScroll,Math.max(0,el.scrollWidth-el.clientWidth));
   flowFirst=false;
   scheduleFlowScale();
 };
 const byDay=new Map();
 const dailyPrice=new Map();
 const dailyMetrics=new Map();
 const marketQuotes=new Map();
 function rememberMetrics(date,row,priority=0){
   const old=dailyMetrics.get(date)||{};
   const next={...old};
   for(const key of ['open','high','low']){
     const n=Number(row?.[key]);
     if(Number.isFinite(n)&&n>0&&(!old[key]||priority>=old[key].priority))next[key]={value:n,priority};
   }
   dailyMetrics.set(date,next);
 }
 const usdPrice=v=>Number.isFinite(v)&&v>0?'$'+v.toLocaleString(lang()==='en'?'en-US':'it-IT',
   {minimumFractionDigits:2,maximumFractionDigits:2}):'—';
 const usdEstimate=v=>Number.isFinite(v)&&v>=0?'$'+v.toLocaleString(lang()==='en'?'en-US':'it-IT',
   {minimumFractionDigits:2,maximumFractionDigits:2}):'—';
 function rememberPrice(date,price,priority=0){
   const n=Number(price),old=dailyPrice.get(date);
   if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(n)||n<=0)return;
   if(!old||priority>=old.priority)dailyPrice.set(date,{price:n,priority});
 }
 let volumeDays=[],volumeFirst=true,volumeLoading=false,volumeQueued=false,volumeRaf=0,volumeSnapshot='',lastVolumeSource='';
 let volumeMode='history',volumeView='all',intradayPoints=[],intradaySource='';
 function validVolume(k,value){
   return /^\d{4}-\d{2}-\d{2}$/.test(k)&&k>='2026-11-05'&&k<=nyDay(Date.now())&&
     Number.isSafeInteger(value)&&value>0;
 }
 function mergeVolume(k,v,priority=0){
   const volume=Number(v);
   if(!validVolume(k,volume))return;
   const previous=byDay.get(k);
   // A dated official historical total supersedes partial public feeds.
   // Otherwise keep the largest reported cumulative total, not a smaller delayed bar.
   // Intraday sums (priority 0) only fill a missing reported daily total.
   if(!previous||priority===4||(previous.priority!==4&&(
     (previous.priority===0&&priority>0)||
     ((priority>0||previous.priority===0)&&volume>previous.volume))))
     byDay.set(k,{volume,priority});
 }
 function parseYahooVolume(data){
   const obj=data?.chart?.result?.[0];
   if(!obj||data?.chart?.error||obj.meta?.symbol?.toUpperCase()!=='INJC')throw Error('No INJC daily-volume feed');
   const q=obj.indicators?.quote?.[0],ts=obj.timestamp||[];
   if(!q||!ts.length)throw Error('No dated volume points');
   let added=0;
   ts.forEach((timestamp,i)=>{
     const v=q.volume?.[i],close=q.close?.[i];
     if(v===null||v===undefined||!(Number(close)>0))return;
     const k=nyDay(Number(timestamp)*1000);
     if(validVolume(k,Number(v))){mergeVolume(k,v,2);rememberPrice(k,close,2);rememberMetrics(k,{open:q.open?.[i],high:q.high?.[i],low:q.low?.[i]},2);added++;}
   });
   if(!added)throw Error('No actual dated INJC volume');
   if(!lastVolumeSource)lastVolumeSource='Yahoo Finance · '+tr('dati potenzialmente ritardati','potential delay');
 }
 async function fetchJson(url,timeout=10500){
   const c=new AbortController(),timer=setTimeout(()=>c.abort(),timeout);
   try{
     const response=await fetch(url,{signal:c.signal,cache:'no-store',credentials:'omit',headers:{accept:'application/json'}});
     if(!response.ok)throw Error('HTTP '+response.status);
     return await response.json();
   }finally{clearTimeout(timer);}
 }
 function queueVolumeDraw(){
   if(volumeRaf)return;
   volumeRaf=requestAnimationFrame(()=>{volumeRaf=0;drawVolume();});
 }
 const nyHour=ms=>{
   const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',
     hour:'2-digit',minute:'2-digit',hour12:false}).formatToParts(new Date(ms)).map(p=>[p.type,p.value]));
   return (Number(parts.hour)%24)*60+Number(parts.minute);
 };
 const formatNYTime=ms=>new Date(ms).toLocaleTimeString(lang()==='en'?'en-US':'it-IT',
   {timeZone:'America/New_York',hour:'2-digit',minute:'2-digit'});
 function cumulativeVolumeRows(rows){
   const valid=rows.filter(p=>Number.isFinite(p.time)&&Number.isSafeInteger(p.volume)&&p.volume>=0
      &&Number(p.close)>0&&nyHour(p.time)>=570&&nyHour(p.time)<960&&nyDay(p.time)>='2026-11-05')
     .sort((a,b)=>a.time-b.time);
   if(!valid.length)return [];
   const date=nyDay(valid.at(-1).time),points=[];let total=0,lastTime=0;
   for(const p of valid){
     if(nyDay(p.time)!==date||p.time===lastTime)continue;
     lastTime=p.time;total+=p.volume;
     points.push({date,time:p.time,volume:total,price:Number(p.close)});
   }
   return points;
 }
 function snapshotIntraday(json){
   if(json?.ticker!=='INJC'||!Array.isArray(json.points))return [];
   const archive=(json.sessions||[]).flatMap(r=>r.points||[]);
   const unique=new Map([...archive,...json.points].map(p=>[p.time,p]));
   const raw=[...unique.values()].filter(p=>p.session==='regular').map(p=>({
     time:Date.parse(p.time),close:p.close,volume:p.volume===null?NaN:Number(p.volume)
   }));
   const points=cumulativeVolumeRows(raw),last=points.at(-1),q=json.quote;
   const time=Date.parse(q?.quoteTime||''),volume=Number(q?.volume);
   if(last&&Number.isFinite(time)&&nyDay(time)===last.date&&nyHour(time)>=570&&nyHour(time)<960
     &&Number.isSafeInteger(volume)&&volume>last.volume){
     const row={date:last.date,time:Math.max(time,last.time),volume,price:Number(q?.price)>0?Number(q.price):last.price};
     if(row.time===last.time)points[points.length-1]=row;
     else points.push(row);
   }
   return points;
 }
 function yahooIntraday(data){
   const o=data?.chart?.result?.[0],q=o?.indicators?.quote?.[0],times=o?.timestamp||[];
   if(!o||o?.meta?.symbol?.toUpperCase()!=='INJC'||!q)return [];
   return cumulativeVolumeRows(times.map((t,i)=>({
     time:Number(t)*1000,close:q.close?.[i],
     volume:q.volume?.[i]===null||q.volume?.[i]===undefined?NaN:Number(q.volume[i])
   })));
 }
 // One canonical session for chart bars AND the performance share count.
 // On weekends the latest completed session may be shown, but must retain
 // its own market date rather than masquerading as today's live volume.
 function syncVolumeDays(){
   volumeDays=[...byDay.keys()].filter(date=>validVolume(date,byDay.get(date).volume)).sort();
 }
 function publishTradingVolume(){
   syncVolumeDays();
   const date=volumeDays.at(-1), row=byDay.get(date), metrics=dailyMetrics.get(date)||{};
   const snapshot={ticker:'INJC',date:date||null,shares:row?.volume??null,price:dailyPrice.get(date)?.price??null,
     open:metrics.open?.value??null,high:metrics.high?.value??null,low:metrics.low?.value??null,
     previous:dailyPrice.get(volumeDays.at(-2))?.price??null,
     source:row?.priority===4?'Nasdaq historical':lastVolumeSource||intradaySource};
   window.__injcEtfTradedShares=snapshot;
   window.dispatchEvent(new CustomEvent('injc:traded-shares',{detail:snapshot}));
 }
 function applyMarketQuote(p){
   if(!p||!validVolume(p.date,p.volume)||!Number.isFinite(p.price)||p.price<=0)return false;
   mergeVolume(p.date,p.volume,2);
   rememberPrice(p.date,p.price,p.date===nyDay(Date.now())?3:1);
   rememberMetrics(p.date,p,p.date===nyDay(Date.now())?3:1);
   return true;
 }
 function drawVolume(newData=false){
   const scroller=$('etfVolumeHistory'),axis=$('etfVolumeRightAxis'),empty=$('etfVolumeEmpty');
   if(!scroller||!axis)return;
   const session=volumeMode==='session';
   syncVolumeDays();
   // Session feed is cumulative; each volume candle shows incremental shares.
   // Historical feed has one total per trading day and stays undifferenced.
   const pts=session?intradayPoints.map((p,i,all)=>({
       ...p,cumulative:p.volume,
       volume:Number.isFinite(p.volume)
         ?Math.max(0,p.volume-(i?all[i-1].volume:0)):null
     })):
     volumeDays.map(date=>({date,volume:byDay.get(date)?.volume??null,
       price:dailyPrice.get(date)?.price??null}));
   const source=session?intradaySource:lastVolumeSource;
   publishTradingVolume();
   setText('etfVolumeSourceLabel',source||tr('In attesa del volume riportato','Awaiting reported volume'));
   const good=pts.map((p,i)=>({...p,i})).filter(p=>Number.isFinite(p.volume));
   if(empty){
     empty.hidden=good.length>0;
     empty.textContent=session?tr('In attesa dei volumi intraday','Awaiting intraday volume')
       :tr('In attesa dello storico dei volumi','Awaiting volume history');
   }
   setText('etfVolumeSummary',session
     ?tr('Shares per intervallo · '+(pts.at(-1)?.date||'—')+' · '+good.length+' candele',
         'Shares per interval · '+(pts.at(-1)?.date||'—')+' · '+good.length+' bars')
     :tr(good.length+' sedute con volume riportato · '+(good[0]?.date||'—')+' → '+(good.at(-1)?.date||'—')+' · quote INJC',
         good.length+' sessions with reported volume · '+(good[0]?.date||'—')+' → '+(good.at(-1)?.date||'—')+' · INJC shares'));
   if(!pts.length){scroller.replaceChildren();return;}
   const fitAll=!session&&volumeView==='all';
   const width=fitAll?Math.max(1,scroller.clientWidth):Math.max(scroller.clientWidth,
     session?Math.min(5000,Math.max(390,pts.length*24+130)):pts.length*58+130);
   const top=21,bottom=180,plotHeight=bottom-top,previousX=scroller.scrollLeft;
   const atEnd=!fitAll&&(volumeFirst||scroller.scrollWidth-scroller.clientWidth-previousX<82);
   const earliest=pts[0].time,latest=pts.at(-1).time;
   const leftMargin=fitAll?Math.min(46,width*.13):66;
   const rightMargin=fitAll?Math.min(46,width*.13):66;
   const x=i=>session?leftMargin+(pts[i].time-earliest)/Math.max(1,latest-earliest)*(width-leftMargin-rightMargin)
     :fitAll?(pts.length===1?width/2:leftMargin+i*(width-leftMargin-rightMargin)/Math.max(1,pts.length-1))
     :width-rightMargin-(pts.length-1-i)*58;
   // Stable scale for the entire history; scrolling never loses or rescales earlier bars.
   const max=Math.max(0,...good.map(p=>p.volume));
   const scale=roundTop(max);
   axis.querySelectorAll('[data-volume-axis]').forEach((label,i)=>{
     label.textContent=scale?compact([scale,scale/2,0][i]):(i===2?'0':'—');
   });
   const y=v=>scale>0?Math.max(top,Math.min(bottom,bottom-v/scale*plotHeight)):bottom;
   const grid=[top,(top+bottom)/2,bottom].map(t=>
     '<line x1="0" y1="'+t+'" x2="'+width+'" y2="'+t+'" stroke="currentColor" stroke-opacity=".12" stroke-dasharray="3 6"/>').join('');
   // Tick positions are chosen by actual rendered spacing. Preserve endpoints;
   // suppress nearby middle labels, particularly late-session dense prints.
   const minGap=session?110:90;
   const labelIndices=[];
   if(pts.length){
     labelIndices.push(pts.length-1);
     if(pts.length>1&&x(pts.length-1)-x(0)>=minGap)labelIndices.push(0);
     for(let i=1;i<pts.length-1;i++){
       if(labelIndices.every(j=>Math.abs(x(i)-x(j))>=minGap))labelIndices.push(i);
     }
   }
   labelIndices.sort((a,b)=>a-b);
   const dates=labelIndices.map(i=>
     '<text class="injc-volume-time-label" x="'+x(i).toFixed(2)+
       '" y="210" text-anchor="middle" fill="currentColor" opacity=".72" font-size="10">'+
       (session?formatNYTime(pts[i].time):dateFmt(pts[i].date))+'</text>'
   ).join('');
   // Each bar shows nonnegative shares traded, not the direction of the share price.
   // No bar is rendered when volume is unreported.
   const candleWidth=session
     ?Math.max(8,Math.min(19,(width-leftMargin-rightMargin)/Math.max(1,pts.length)*.62))
     :fitAll?Math.max(2,Math.min(24,(width-leftMargin-rightMargin)/Math.max(1,pts.length)*.65))
     :24;
   const bars=pts.map((p,i)=>{
    if(!Number.isFinite(p.volume))return '';
     const upper=Math.min(bottom-2,y(p.volume));
     return '<rect class="injc-volume-bar is-neutral" x="'+(x(i)-candleWidth/2).toFixed(2)+
       '" y="'+upper.toFixed(2)+'" width="'+candleWidth.toFixed(2)+
       '" height="'+Math.max(2,bottom-upper).toFixed(2)+'" rx="2.5"/>';
   }).join('');
   const svg='<svg class="injc-volume-svg'+(newData?' is-new-data':'')+'" width="'+width+
     '" height="220" viewBox="0 0 '+width+' 220" tabindex="0" role="img" aria-label="'+
     tr('Volume delle quote INJC · usa il dito o mouse per vedere i dati','INJC share volume · touch or hover to inspect')+
     '">'+grid+bars+dates+
     '<g class="injc-volume-cursor" visibility="hidden" pointer-events="none">'+
     '<line class="injc-volume-crosshair" y1="'+top+'" y2="'+bottom+'"/>'+
     '<circle class="injc-volume-select-dot" r="6"/></g></svg>';
   scroller.innerHTML=svg;
   const plot=scroller.querySelector('svg'),cursor=plot.querySelector('.injc-volume-cursor');
   const line=cursor.querySelector('line'),dot=cursor.querySelector('circle');
   const tip=$('etfVolumeTooltip');let selected=-1;
   const renderValuation=point=>{
     const shares=Number.isFinite(point?.volume)?point.volume:null;
     const reference=point?.price;
     const hasPrice=Number.isFinite(reference)&&reference>0;
     setText('etfVolumeSummaryShares',shares===null?'—':number(shares));
     setText('etfVolumeSummaryPrice',hasPrice?usdPrice(reference):'—');
     setText('etfVolumeSummaryNotional',shares!==null&&hasPrice?usdEstimate(shares*reference):'—');
     const stamp=point?.date?(session&&Number.isFinite(point.time)
       ?point.date+' · '+formatNYTime(point.time)+' NY':point.date):'—';
     setText('etfVolumeValuationNote',hasPrice
       ?tr('Riferimento '+stamp+' · stima = quote × prezzo INJC rilevato nella stessa seduta. Non è controvalore effettivo degli scambi né afflusso nel fondo.',
           'Reference '+stamp+' · estimate = shares × same-session INJC price. Not actual traded turnover or fund inflows.')
       :tr('Riferimento '+stamp+' · manca il prezzo della stessa seduta: nessuna stima con prezzi di altre date.',
           'Reference '+stamp+' · same-session price unavailable: no estimate using prices from other dates.'));
   };
   const select=i=>{
     const p=good[i];if(!p)return;
     selected=i;renderValuation(p);cursor.setAttribute('visibility','visible');
     line.setAttribute('x1',x(p.i));line.setAttribute('x2',x(p.i));
     dot.setAttribute('cx',x(p.i));dot.setAttribute('cy',y(p.volume));
     if(tip){
       tip.querySelector('strong').textContent=number(p.volume)+' '+tr('quote','shares');
       tip.querySelector('small').textContent=(session?formatNYTime(p.time)+' NY · ':'')+p.date;
       tip.hidden=false;
       tip.style.left=Math.max(80,Math.min(scroller.clientWidth-80,x(p.i)-scroller.scrollLeft))+'px';
     }
   };
   const hover=event=>{
     const rect=plot.getBoundingClientRect(),px=(event.clientX-rect.left)*width/Math.max(1,rect.width);
     let best=Infinity,index=-1;
     good.forEach((p,i)=>{const distance=Math.abs(px-x(p.i));if(distance<best){best=distance;index=i;}});
     if(index>=0)select(index);
   };
   plot.addEventListener('pointermove',hover,{passive:true});
   plot.addEventListener('pointerdown',hover,{passive:true});
   plot.addEventListener('pointerleave',event=>{if(event.pointerType==='mouse'){
     cursor.setAttribute('visibility','hidden');if(tip)tip.hidden=true;
   }});
   plot.addEventListener('keydown',event=>{
     if(!['ArrowLeft','ArrowRight'].includes(event.key))return;
     event.preventDefault();
     const next=Math.max(0,Math.min(good.length-1,(selected<0?good.length-1:selected)+(event.key==='ArrowLeft'?-1:1)));
     select(next);scroller.scrollLeft=Math.max(0,x(good[next].i)-scroller.clientWidth*.5);
   });
   plot.addEventListener('blur',()=>{cursor.setAttribute('visibility','hidden');if(tip)tip.hidden=true;});
   if(fitAll)scroller.scrollLeft=0;
   else if(atEnd)scroller.scrollLeft=scroller.scrollWidth;
   else scroller.scrollLeft=Math.min(previousX,scroller.scrollWidth-scroller.clientWidth);
   renderValuation(good.length?good.at(-1):null);
   volumeFirst=false;
 }
 async function refreshVolume(){
   if(document.hidden)return;
   if(volumeLoading){volumeQueued=true;return;}
   volumeLoading=true;
   try{
     const loadYahoo=async(range,interval)=>{
       try{return await fetchJson('./api/injc-market-data?provider=yahoo&range='+range+'&interval='+interval,8500);}
       catch(_){return await fetchJson('https://proxy.cors.dev/https://query2.finance.yahoo.com/v8/finance/chart/INJC?range='+range+'&interval='+interval+'&includePrePost=false',10500);}
     };
     const results=await Promise.allSettled([
       loadYahoo('max','1d'),
       fetchJson('./market-data/injc-etf-volume.json?t='+Date.now(),8000),
       fetchJson('./market-data/injc-etf-quotes.json?t='+Date.now(),8000),
       loadYahoo('5d','5m')
     ]);
     // Refresh from current providers, rather than keeping yesterday's largest
     // observed volume in memory after the provider corrects its daily bars.
     const cached=results[1].status==='fulfilled'?results[1].value:null;
     const chart=results[0].status==='fulfilled'?results[0].value?.chart?.result?.[0]:null;
     const hasCache=cached?.ticker==='INJC'&&Array.isArray(cached.sessions);
     const hasChart=chart?.meta?.symbol?.toUpperCase()==='INJC'&&
       Array.isArray(chart.timestamp)&&chart.timestamp.length>0&&chart.indicators?.quote?.[0];
     // Keep previously observed dated totals during temporary or partial provider responses.
     if(hasCache||hasChart)lastVolumeSource='';
     if(hasCache){
       cached.sessions.forEach(row=>{
         // Saved daily history is canonical after the session closes.
         // Live Yahoo fills gaps; it must not replace a stored historical bar.
         const priority=row.date===nyDay(Date.now())?2:
           row.verifiedSource==='https://www.nasdaq.com/market-activity/etf/injc/historical'?4:3;
         mergeVolume(row.date,row.volume,priority);
         rememberPrice(row.date,row.close,priority);
         rememberMetrics(row.date,row,priority);
       });
       if(cached.sessions.length)lastVolumeSource=tr('Storico INJC · Yahoo Finance · sincronizzato','INJC history · Yahoo Finance · synced');
     }
     if(results[0].status==='fulfilled'){
       try{parseYahooVolume(results[0].value);}catch(_){}
     }
     let snapshotPts=[];
     if(results[2].status==='fulfilled'){
       const d=results[2].value,q=d?.quote;
       snapshotPts=snapshotIntraday(d);
       if(d?.ticker==='INJC'&&Array.isArray(d.sessions)){
         for(const day of d.sessions){
           const rows=(day.points||[]).filter(p=>p.session==='regular'&&Number.isSafeInteger(p.volume)&&p.volume>=0);
           const total=rows.reduce((sum,p)=>sum+p.volume,0);
           if(total>0){mergeVolume(day.date,total,0);rememberPrice(day.date,rows.at(-1)?.close,0);}
         }
       }
       if(d?.ticker==='INJC'&&q?.quoteTime&&q.price&&q.session==='regular')
         rememberPrice(nyDay(Date.parse(q.quoteTime)),q.price,0);
       // A dated regular-session quote can recover a partial archived day on
       // mobile without ever assigning its volume to another session.
       const quoteDate=Number.isFinite(Date.parse(q?.quoteTime||''))
         ?nyDay(Date.parse(q.quoteTime)):'';
       if(d?.ticker==='INJC'&&q&&q.volume!==null&&q.volume!==undefined
           &&q.session==='regular'&&quoteDate>='2026-11-05'
           &&quoteDate<=nyDay(Date.now())
           &&Number.isSafeInteger(Number(q.volume))&&Number(q.volume)>0){
         applyMarketQuote({...q,date:quoteDate,volume:Number(q.volume),price:Number(q.price)});
         if(!lastVolumeSource)lastVolumeSource=tr(
           'Snapshot INJC '+quoteDate+' · dato potenzialmente parziale',
           'INJC snapshot '+quoteDate+' · potentially partial');
       }
     }
     let yahooPts=[];
     if(results[3].status==='fulfilled')yahooPts=yahooIntraday(results[3].value);
     if(yahooPts.length&&yahooPts.at(-1).time>=(snapshotPts.at(-1)?.time||0)){
       intradayPoints=yahooPts;
       intradaySource=tr('Volumi intraday Yahoo · feed potenzialmente ritardato','Yahoo intraday volumes · potentially delayed');
     }else if(snapshotPts.length){
       intradayPoints=snapshotPts;
       intradaySource=tr('Volumi intraday snapshot · feed potenzialmente ritardato','Intraday snapshot volume · potentially delayed');
     }else if(yahooPts.length){
       intradayPoints=yahooPts;
       intradaySource=tr('Volumi intraday Yahoo · feed potenzialmente ritardato','Yahoo intraday volumes · potentially delayed');
     }
     // Partial intraday bars may fill a missing date, but never override a reported total.
     const latest=intradayPoints.at(-1);
     if(latest&&validVolume(latest.date,latest.volume)){
       mergeVolume(latest.date,latest.volume,0);
       rememberPrice(latest.date,latest.price,0);
     }
     for(const quote of marketQuotes.values())applyMarketQuote(quote);
     syncVolumeDays();
     const signature=volumeMode+';'+volumeDays.join(',')+';'+[...byDay].map(([k,v])=>k+':'+v.volume).join(',')+
       ';'+intradayPoints.map(p=>p.time+':'+p.volume+':'+p.price).join(',')+
       ';'+[...dailyPrice].map(([k,v])=>k+':'+v.price).join(',')+
       ';'+JSON.stringify([...dailyMetrics]);
     if(signature!==volumeSnapshot){volumeSnapshot=signature;drawVolume(true);}
     // An unchanged feed must not tear down and rebuild the volume SVG.
   }catch(error){console.warn('INJC traded-volume chart:',error.message);drawVolume();}
   finally{volumeLoading=false;if(volumeQueued&&!document.hidden){volumeQueued=false;refreshVolume();}}
 }
 function bind(){
   const fs=$('etfFlowHistory');
   fs?.addEventListener('scroll',()=>{hideFlowTooltip();scheduleFlowScale();},{passive:true});
   $('etfVolumeHistory')?.addEventListener('scroll',()=>{const tip=$('etfVolumeTooltip');if(tip)tip.hidden=true;},{passive:true});
   if(typeof ResizeObserver==='function'){
     const obs=new ResizeObserver(()=>{scheduleFlowScale();queueVolumeDraw();});
     for(const id of ['etfFlowHistory','etfVolumeHistory'])if($(id))obs.observe($(id));
   }else window.addEventListener('resize',()=>{scheduleFlowScale();queueVolumeDraw()});
   document.querySelectorAll('[data-injc-volume-mode]').forEach(button=>{
     button.addEventListener('click',()=>{
       const mode=button.dataset.injcVolumeMode;
       if(mode!=='session'&&mode!=='history')return;
       volumeMode=mode;volumeFirst=true;
       document.querySelectorAll('[data-injc-volume-mode]').forEach(b=>{
         const active=b===button;b.classList.toggle('active',active);
         b.setAttribute('aria-pressed',String(active));
       });
       drawVolume(true);
     });
   });
   document.querySelectorAll('[data-injc-volume-view]').forEach(button=>{
     button.addEventListener('click',()=>{
       const view=button.dataset.injcVolumeView;
       if(view!=='all'&&view!=='recent')return;
       volumeView=view;volumeFirst=view==='recent';
       document.querySelectorAll('[data-injc-volume-view]').forEach(b=>{
         const active=b===button;b.classList.toggle('active',active);
         b.setAttribute('aria-pressed',String(active));
       });
       drawVolume();
     });
   });
   $('etfRefresh')?.addEventListener('click',refreshVolume);
   document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshVolume();});
   window.addEventListener('pageshow',event=>{if(event.persisted)refreshVolume();});
   window.addEventListener('injc:market-volume',event=>{
     const p=event.detail;
     if(!p||!validVolume(p.date,p.volume)||!Number.isFinite(p.price)||p.price<=0)return;
     const old=marketQuotes.get(p.date);
     if(old&&old.time>p.time&&old.volume>=p.volume)return;
     marketQuotes.set(p.date,p);
     applyMarketQuote(p);
     syncVolumeDays();
     publishTradingVolume();
     queueVolumeDraw();
   });
   window.addEventListener('online',refreshVolume);
   window.addEventListener('focus',refreshVolume);
   window.addEventListener('injc:session-refresh',refreshVolume);
   refreshVolume();
   // Historic daily bars change less often than the quote; minimize mobile data and DOM work.
   const pollVolume=async()=>{
     if(!document.hidden&&navigator.onLine!==false)await refreshVolume();
     const open=$('etfChartSession')?.dataset.state==='open';
     setTimeout(pollVolume,open?30000:120000);
   };
   setTimeout(pollVolume,60000);
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind,{once:true});
 else bind();
})();