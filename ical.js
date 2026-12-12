/* Fargo – iCalendar (.ics) lesen und Wiederholungen auflösen.
   Wird von der App (Browser) und von der GitHub-Action (Node) benutzt. */
(function(root){
"use strict";
const TZ = "Europe/Berlin";
const pad = n => String(n).padStart(2,"0");
const dd = s => {const [y,m,d]=s.split("-").map(Number);return new Date(Date.UTC(y,m-1,d))};
const isoD = d => `${d.getUTCFullYear()}-${pad(d.getUTCMonth()+1)}-${pad(d.getUTCDate())}`;
const addD = (s,n) => {const d=dd(s);d.setUTCDate(d.getUTCDate()+n);return isoD(d)};
const wdOf = s => dd(s).getUTCDay();
const diffD = (a,b) => Math.round((dd(b)-dd(a))/864e5);
const W = {SU:0,MO:1,TU:2,WE:3,TH:4,FR:5,SA:6};

function gueltigeTz(tz){try{new Intl.DateTimeFormat("en",{timeZone:tz});return true}catch(e){return false}}
function teile(ms,tz){
  const p={};for(const x of new Intl.DateTimeFormat("en-CA",{timeZone:tz,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).formatToParts(new Date(ms)))p[x.type]=x.value;
  return {date:`${p.year}-${p.month}-${p.day}`,time:`${p.hour==="24"?"00":p.hour}:${p.minute}`,ms:Date.UTC(+p.year,p.month-1,+p.day,+p.hour%24,+p.minute,+p.second)};
}
function wandzeitNachUtc(y,mo,d,h,mi,tz){let g=Date.UTC(y,mo-1,d,h,mi);for(let i=0;i<2;i++){const off=teile(g,tz).ms-g;g=Date.UTC(y,mo-1,d,h,mi)-off}return g}

/* Datumswert → {date:"YYYY-MM-DD", time:"HH:MM"|null} in Berliner Zeit */
function zeitwert(val,params){
  params=params||{};
  const m=String(val).trim().match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if(!m)return null;
  const [,y,mo,d,h,mi,,z]=m;
  if(h===undefined||params.VALUE==="DATE")return {date:`${y}-${mo}-${d}`,time:null};
  if(z){const t=teile(Date.UTC(+y,mo-1,+d,+h,+mi),TZ);return {date:t.date,time:t.time}}
  const tz=params.TZID;
  if(tz&&tz!==TZ&&gueltigeTz(tz)){const t=teile(wandzeitNachUtc(+y,+mo,+d,+h,+mi,tz),TZ);return {date:t.date,time:t.time}}
  return {date:`${y}-${mo}-${d}`,time:`${h}:${mi}`};
}
function dauerAddieren(start,dur){
  const m=String(dur).match(/^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);
  if(!m)return null;
  const min=((+m[2]||0)*7*1440+(+m[3]||0)*1440+(+m[4]||0)*60+(+m[5]||0))*(m[1]==="-"?-1:1);
  if(!start.time)return {date:addD(start.date,Math.round(min/1440)),time:null};
  const [h,mi]=start.time.split(":").map(Number),t=h*60+mi+min,tage=Math.floor(t/1440),r=((t%1440)+1440)%1440;
  return {date:addD(start.date,tage),time:`${pad(Math.floor(r/60))}:${pad(r%60)}`};
}
const unesc = v => v.replace(/\\n/gi,"\n").replace(/\\([,;\\])/g,"$1");

function parse(text){
  const zeilen=String(text).replace(/\r\n?/g,"\n").replace(/\n[ \t]/g,"").split("\n");
  const events=[];let ev=null,tiefe=0,name="";
  for(const l of zeilen){
    const i=l.indexOf(":");if(i<0)continue;
    const kopf=l.slice(0,i),val=l.slice(i+1),teile_=kopf.split(";"),key=teile_[0].toUpperCase(),params={};
    for(const p of teile_.slice(1)){const j=p.indexOf("=");if(j>0)params[p.slice(0,j).toUpperCase()]=p.slice(j+1).replace(/^"|"$/g,"")}
    if(key==="BEGIN"){if(val.toUpperCase()==="VEVENT"&&!ev){ev={exdates:[],rrule:null};tiefe=0}else if(ev)tiefe++;continue}
    if(key==="END"){if(ev){if(val.toUpperCase()==="VEVENT"&&tiefe===0){if(ev.start)events.push(ev);ev=null}else tiefe--}continue}
    if(!ev){if(key==="X-WR-CALNAME")name=unesc(val);continue}
    if(tiefe>0)continue; // VALARM usw.
    switch(key){
      case "UID":ev.uid=val;break;
      case "SUMMARY":ev.summary=unesc(val);break;
      case "LOCATION":ev.location=unesc(val);break;
      case "DESCRIPTION":ev.description=unesc(val);break;
      case "STATUS":ev.status=val.toUpperCase();break;
      case "DTSTART":ev.start=zeitwert(val,params);break;
      case "DTEND":ev.end=zeitwert(val,params);break;
      case "DURATION":ev.duration=val;break;
      case "RECURRENCE-ID":{const z=zeitwert(val,params);ev.recurrenceId=z&&z.date;break}
      case "EXDATE":for(const v of val.split(",")){const z=zeitwert(v,params);if(z)ev.exdates.push(z.date)}break;
      case "RRULE":{const r={};for(const p of val.split(";")){const [a,b]=p.split("=");if(a)r[a.toUpperCase()]=b}ev.rrule=r;break}
    }
  }
  for(const e of events){
    if(!e.uid)e.uid="ohne-uid-"+e.start.date+"-"+(e.summary||"");
    if(!e.end&&e.duration)e.end=dauerAddieren(e.start,e.duration);
  }
  return {name,events};
}

/* Termine eines wiederkehrenden Ereignisses (Datumsliste) */
function vorkommen(e,von,bis){
  const r=e.rrule,start=e.start.date,freq=(r.FREQ||"").toUpperCase(),iv=Math.max(1,+(r.INTERVAL||1));
  const count=r.COUNT?+r.COUNT:Infinity;
  const until=r.UNTIL?(zeitwert(r.UNTIL,{})||{}).date:null;
  const byday=(r.BYDAY||"").split(",").filter(Boolean),bymd=(r.BYMONTHDAY||"").split(",").filter(Boolean).map(Number);
  const out=[];let n=0,schritte=0,stop=false;
  const pruefe=d=>{if(stop||d<start)return;if((until&&d>until)||n>=count||d>bis){stop=true;return}n++;if(d>=von)out.push(d)};
  const monatsTage=(y,m)=>{ // m: 0..11
    const tage=new Date(Date.UTC(y,m+1,0)).getUTCDate(),L=[];
    if(byday.length){for(const b of byday){const mm=b.match(/^([+-]?\d+)?([A-Z]{2})$/);if(!mm)continue;const w=W[mm[2]],nth=mm[1]?+mm[1]:0;
        const alle=[];for(let d=1;d<=tage;d++)if(new Date(Date.UTC(y,m,d)).getUTCDay()===w)alle.push(d);
        if(!nth)L.push(...alle);else{const x=nth>0?alle[nth-1]:alle[alle.length+nth];if(x)L.push(x)}}}
    else if(bymd.length){for(const x of bymd){const d=x>0?x:tage+x+1;if(d>=1&&d<=tage)L.push(d)}}
    else{const d=+start.slice(8);if(d<=tage)L.push(d)}
    return [...new Set(L)].sort((a,b)=>a-b).map(d=>`${y}-${pad(m+1)}-${pad(d)}`);
  };
  if(freq==="DAILY"){for(let d=start;!stop&&schritte++<40000;d=addD(d,iv))pruefe(d)}
  else if(freq==="WEEKLY"){
    const tage=(byday.length?byday.map(b=>W[b.slice(-2)]):[wdOf(start)]).filter(x=>x!==undefined).map(x=>(x+6)%7).sort((a,b)=>a-b);
    const mo=addD(start,-((wdOf(start)+6)%7));
    for(let k=0;!stop&&schritte++<10000;k+=iv)for(const t of tage)pruefe(addD(mo,k*7+t));
  }
  else if(freq==="MONTHLY"){const y0=+start.slice(0,4),m0=+start.slice(5,7)-1;
    for(let k=0;!stop&&schritte++<3000;k+=iv){const m=m0+k;for(const d of monatsTage(y0+Math.floor(m/12),m%12))pruefe(d)}}
  else if(freq==="YEARLY"){const y0=+start.slice(0,4);
    for(let k=0;!stop&&schritte++<300;k+=iv){const d=`${y0+k}${start.slice(4)}`;if(isoD(dd(d))===d)pruefe(d)}}
  else out.push(start);
  return out;
}

/* Alle Termine im Zeitraum als einfache Objekte */
function expand(events,von,bis){
  const ueber=new Map();for(const e of events)if(e.recurrenceId)ueber.set(e.uid+"|"+e.recurrenceId,e);
  const out=[];
  const inst=(e,datum,serie)=>{
    const s=e.start,en=e.end;let tage=en?diffD(s.date,en.date):0;
    const o={uid:e.uid+"|"+datum,serie,titel:e.summary||"(ohne Titel)",datum,bis:"",zeit:"",ende:"",ort:e.location||"",notiz:(e.description||"").slice(0,600)};
    if(!s.time){if(tage>1)o.bis=addD(datum,tage-1)}
    else{o.zeit=s.time;if(en&&en.time){o.ende=en.time;if(tage>0&&!(tage===1&&en.time==="00:00"))o.bis=addD(datum,tage)}}
    return o;
  };
  for(const e of events){
    if(e.recurrenceId||e.status==="CANCELLED")continue;
    const daten=e.rrule?vorkommen(e,addD(von,-40),bis):[e.start.date];
    for(const d of daten){
      const o=ueber.get(e.uid+"|"+d);
      if(o&&o.status==="CANCELLED")continue;
      if(!o&&e.exdates.includes(d))continue;
      const x=o?inst(o,o.start.date,e.uid):inst(e,d,e.uid);
      if((x.bis||x.datum)>=von&&x.datum<=bis)out.push(x);
    }
  }
  return out.sort((a,b)=>(a.datum+a.zeit).localeCompare(b.datum+b.zeit));
}

const API={parse,expand,zeitwert,addD,TZ};
if(typeof module!=="undefined"&&module.exports)module.exports=API;else root.FargoICS=API;
})(typeof self!=="undefined"?self:this);
