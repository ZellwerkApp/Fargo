/* =========================================================
   FARGO – Reiter „Geld“: Haushaltsbuch, Fixkosten, Sparplan, Haus
   Wird VOR dem Hauptskript geladen: hier nur Funktionen und Konstanten,
   die auf Helfer aus index.html (DB, live, upsert, form …) erst beim Aufruf zugreifen.
   Keine persönlichen Zahlen in diese Datei – das Repository ist öffentlich.
   ========================================================= */
const GELD_COLLS = ["buch","fix","budgets","staende","ziele","finplan"];
const GKAT = {
  wohnen:["🏠","Wohnen & Kredit"], energie:["⚡","Strom & Heizung"], auto:["🚗","Auto & Tanken"], kita:["🧸","Kita"],
  vers:["🛡️","Versicherungen"], telefon:["📱","Telefon & Internet"], abos:["📺","Abos & Medien"], essen:["🛒","Lebensmittel"],
  restaurant:["🍽️","Essen gehen"], drogerie:["🧴","Drogerie"], haus:["🔨","Haus & Garten"], online:["📦","Online-Einkäufe"],
  kleidung:["👕","Kleidung & Kind"], tier:["🐾","Haustier"], gesund:["🩺","Gesundheit"], freizeit:["🎈","Freizeit & Hobby"],
  reisen:["🚆","Bahn & Reisen"], person:["👛","Taschengeld"], amt:["🧾","Bank & Behörden"], sonst:["•","Sonstiges"]
};
const GEIN = { gehalt:["💶","Gehalt"], beitrag:["🤝","Haushaltsbeitrag"], erstattung:["↩️","Erstattungen"], einsonst:["•","Sonstige Einnahmen"] };
const GTURNUS = [["1","Jeden Monat"],["3","Alle 3 Monate"],["6","Alle 6 Monate"],["12","Einmal im Jahr"]];
const GELD_SEG = [["monat","Monat"],["fix","Fixkosten"],["sparen","Sparplan"],["haus","Haus"]];
const GS = {seg:"monat",m:"",kat:"",fixAuf:false};

/* ---------- Rechnen ---------- */
const gm0 = () => today().slice(0,7);
const gIdx = m => (+m.slice(0,4))*12+(+m.slice(5,7))-1;
const gVon = i => `${Math.floor(i/12)}-${pad(i%12+1)}`;
const gAdd = (m,n) => gVon(gIdx(m)+n);
const gMon = m => `${MON[+m.slice(5,7)-1]} ${m.slice(0,4)}`;
const gMonK = m => `${MON[+m.slice(5,7)-1].slice(0,3)} ${m.slice(2,4)}`;
const eur = (n,c) => (Math.abs(n)<.005?0:n).toLocaleString("de-DE",{minimumFractionDigits:c?2:0,maximumFractionDigits:c?2:0})+" €";
const gTxt = n => n==null||n===""?"":Number(n).toLocaleString("de-DE",{maximumFractionDigits:2,useGrouping:false});
function gNum(s){s=String(s??"").replace(/[€\s]/g,"");if(!s)return null;
  if(s.includes(","))s=s.replace(/\./g,"").replace(",",".");else if(/^-?\d{1,3}(\.\d{3})+$/.test(s))s=s.replace(/\./g,"");
  const n=Number(s);return Number.isFinite(n)?Math.round(n*100)/100:null}
const fixFaellig = (f,m) => m>=f.ab&&(!f.bis||m<=f.bis)&&(gIdx(m)-gIdx(f.ab))%(+f.turnus||1)===0;
const fixBetrag = (f,m) => f.abw&&f.abw[m]!=null?f.abw[m]:f.betrag;
const fixImMonat = m => live("fix").filter(f=>fixFaellig(f,m));
const fixSchnitt = art => live("fix").filter(f=>f.art===art&&(!f.bis||f.bis>=gm0())).reduce((n,f)=>n+f.betrag/(+f.turnus||1),0);
const buchImMonat = m => live("buch").filter(b=>(b.datum||"").slice(0,7)===m);
const budgetSumme = () => live("budgets").reduce((n,b)=>n+(b.betrag||0),0);
const planUebrig = () => fixSchnitt("ein")-fixSchnitt("aus")-budgetSumme();
function monatsSumme(m){
  const r={ein:0,aus:0,kat:{},frei:0};
  for(const f of fixImMonat(m)){const b=fixBetrag(f,m);r[f.art]+=b;if(f.art==="aus"){const k=r.kat[f.kat]||(r.kat[f.kat]={fix:0,buch:0});k.fix+=b}}
  for(const b of buchImMonat(m)){r[b.art]+=b.betrag;if(b.art==="aus"){const k=r.kat[b.kat]||(r.kat[b.kat]={fix:0,buch:0});k.buch+=b.betrag}}
  r.summen=buchImMonat(m).some(b=>b.summe); // Monatssummen enthalten auch Fixkosten: kein Budgetvergleich
  if(!r.summen)for(const b of live("budgets"))r.frei+=Math.max(0,(b.betrag||0)-((r.kat[b.kat]||{}).buch||0));
  r.uebrig=r.ein-r.aus;return r;
}
const plan = () => ({id:"plan",raten:[],reserve:0,bis:gAdd(gm0(),48),haus:{},...(live("finplan").find(x=>x.id==="plan")||{})});
const planSpeichern = o => upsert("finplan",{...plan(),...o});
const staende = () => live("staende").sort((a,b)=>a.monat.localeCompare(b.monat));
function sparrate(p,m){let r=null;for(const x of [...(p.raten||[])].sort((a,b)=>a.ab.localeCompare(b.ab)))if(x.ab<=m)r=x.betrag;return r==null?Math.max(0,planUebrig()):r}
const zielFaellig = (z,m) => z.jaehrlich?m>=z.monat&&m.slice(5)===z.monat.slice(5):m===z.monat;
function prognose(){
  const p=plan(),st=staende(),L=st[st.length-1];if(!L)return null;
  const reihe=[{m:L.monat,v:L.betrag}],kauf={};let v=L.betrag;
  for(let m=gAdd(L.monat,1);m<=p.bis;m=gAdd(m,1)){
    v+=sparrate(p,m);
    const Z=live("ziele").filter(z=>zielFaellig(z,m));
    for(const z of Z.filter(z=>z.art==="ein"))v+=z.betrag;
    for(const z of Z.filter(z=>z.art!=="ein")){v-=z.betrag;if(!kauf[z.id])kauf[z.id]=v}
    reihe.push({m,v});
  }
  return {reihe,kauf,p,start:L};
}
function kreditStand(h,m){
  const i=(h.zins||0)/1200,n=Math.max(0,gIdx(m)-gIdx(h.start||m));let r=h.darlehen||0,z=0,t=0;
  for(let k=0;k<n&&r>0;k++){z=r*i;t=Math.min(r,(h.rate||0)-z);if(t<=0)break;r-=t}
  return {rest:r,zins:r*i,tilgung:Math.min(r,Math.max(0,(h.rate||0)-r*i))};
}

/* ---------- Anzeige ---------- */
const gSec = (t,c,k) => `<div class="sec" style="--c:var(--${c||"coral"})"><h2>${t}</h2>${k||""}</div>`;
const gKachel = (l,n,ton) => `<div class="gk"><span>${l}</span><b class="${ton||""}">${eur(n)}</b></div>`;
const gZeile = (l,w,s,stark) => `<div class="gz${stark?" s":""}"><span>${l}${s?`<small>${s}</small>`:""}</span><b>${w}</b></div>`;
function rGeld(){
  if(!GS.m)GS.m=gm0();
  const v=$("#v-geld"),leerAlles=!GELD_COLLS.some(k=>live(k).length);
  v.innerHTML=`<div class="seg g4">${GELD_SEG.map(([k,l])=>`<button class="${GS.seg===k?"on":""}" data-g="seg" data-v="${k}">${l}</button>`).join("")}</div>
    ${leerAlles?`<div class="card"><b>Haushaltsbuch starten</b><div class="mut" style="margin:4px 0 10px">Trage Einnahmen und Fixkosten selbst ein oder spiele eine Datei mit Startzahlen ein. Alles wird wie der Rest von Fargo verschlüsselt synchronisiert.</div><button class="btn wide" data-g="import">⬆︎ Startzahlen einspielen</button></div>`:""}
    <div class="ggrid">${({monat:gMonatView,fix:gFixView,sparen:gSparView,haus:gHausView})[GS.seg]()}</div>
    ${leerAlles?"":`<p class="mut" style="text-align:center;margin-top:22px"><button class="lnk2" data-g="import">Zahlen aus Datei einspielen</button></p>`}
    <input type="file" id="gDatei" accept="application/json,.json" hidden>`;
  if(GS.seg==="sparen")gChartBinden();
}
function gMonatView(){
  const m=GS.m,s=monatsSumme(m),B=buchImMonat(m),F=fixImMonat(m),bud=s.summen?{}:Object.fromEntries(live("budgets").map(b=>[b.kat,b])),jetzt=m===gm0();
  let o=`<div><div class="wnav"><button class="ib" data-g="mon" data-v="-1" aria-label="Voriger Monat">‹</button><div class="t"><b>${gMon(m)}</b><span>${jetzt?"aktueller Monat":`<button class="lnk2" data-g="monHeute">zum aktuellen Monat</button>`}</span></div><button class="ib" data-g="mon" data-v="1" aria-label="Nächster Monat">›</button></div>`;
  o+=`<div class="gks">${gKachel("Einnahmen",s.ein)}${gKachel("Ausgaben",s.aus)}${gKachel("Übrig",s.uebrig,s.uebrig<0?"neg":"pos")}</div>`;
  if(m>=gm0()&&s.frei>0)o+=`<div class="mut" style="padding:8px 4px 0">In den Budgets sind noch ${eur(s.frei)} frei. Werden sie ausgeschöpft, bleiben ${eur(s.uebrig-s.frei)}.</div>`;
  o+=`<div class="btns"><button class="btn" data-g="neuAus">− Ausgabe</button><button class="btn alt" data-g="neuEin">+ Einnahme</button></div>`;
  const keys=Object.keys(GKAT).filter(k=>s.kat[k]||bud[k]).map(k=>({k,...(s.kat[k]||{fix:0,buch:0}),b:bud[k]?bud[k].betrag:0})).sort((a,b)=>(b.fix+b.buch)-(a.fix+a.buch));
  o+=gSec("Ausgaben nach Bereich");
  const max=Math.max(1,...keys.map(x=>x.fix+x.buch));
  o+=keys.length?`<div class="card" style="padding:4px 14px">${keys.map(x=>{const sum=x.fix+x.buch,ueber=x.b&&x.buch>x.b,w=x.b?Math.min(100,x.buch/x.b*100):sum/max*100;
    return `<button class="gb${GS.kat===x.k?" on":""}" data-g="kat" data-v="${x.k}"><span class="gb-t"><span>${GKAT[x.k][0]} ${GKAT[x.k][1]}</span><b>${eur(sum)}</b></span>
      <span class="gb-l"><i class="${ueber?"ueber":""}" style="width:${w.toFixed(1)}%"></i></span>
      ${x.b?`<small>${ueber?`⚠️ ${eur(x.buch-x.b)} über dem Budget von ${eur(x.b)}`:`noch ${eur(x.b-x.buch)} von ${eur(x.b)} Budget`}${x.fix?` · dazu ${eur(x.fix)} fest`:""}</small>`:""}</button>`}).join("")}</div>`:leer("Noch keine Ausgaben","Mit „− Ausgabe“ trägst du die erste ein.");
  o+=`</div><div>`;
  const L=B.filter(b=>!GS.kat||b.kat===GS.kat).sort((a,b)=>b.datum.localeCompare(a.datum)||(b.u-a.u));
  o+=gSec(GS.kat&&GKAT[GS.kat]?`Buchungen: ${GKAT[GS.kat][1]}`:"Buchungen","sky",GS.kat?`<button class="lnk" data-g="kat" data-v="">alle zeigen</button>`:"");
  o+=L.length?L.map(b=>{const k=(b.art==="ein"?GEIN:GKAT)[b.kat]||["•","Sonstiges"];
    return `<button class="item" data-g="buch" data-id="${esc(b.id)}"><span class="gi">${k[0]}</span><div class="mid"><h3>${esc(b.text||k[1])}</h3><div class="sub">${b.summe?"Monatssumme":fmtD(b.datum)} · ${k[1]}</div></div>${b.wer?av(b.wer,1):""}<b class="gw${b.art==="ein"?" pos":""}">${b.art==="ein"?"+":"−"}${eur(b.betrag,1)}</b></button>`}).join(""):`<div class="mut" style="padding:0 4px">Keine einzelnen Buchungen.</div>`;
  if(F.length&&!GS.kat){o+=gSec(`Fest in diesem Monat (${F.length})`,"plum",`<button class="lnk" data-g="fixAuf">${GS.fixAuf?"ausblenden":"zeigen"}</button>`);
    if(GS.fixAuf)o+=F.sort((a,b)=>(a.art===b.art?fixBetrag(b,m)-fixBetrag(a,m):a.art==="ein"?-1:1)).map(f=>gFixItem(f,m)).join("")+`<div class="mut" style="padding:0 4px">Antippen, um den Betrag nur für ${gMon(m)} zu ändern.</div>`}
  return o+`</div>`;
}
function gFixItem(f,m){
  const k=(f.art==="ein"?GEIN:GKAT)[f.kat]||["•","Sonstiges"],t=+f.turnus||1,b=m?fixBetrag(f,m):f.betrag;
  const info=m?(f.abw&&f.abw[m]!=null?"nur in diesem Monat geändert":k[1]):[(GTURNUS.find(x=>+x[0]===t)||["","alle "+t+" Monate"])[1],t>1?eur(f.betrag/t,1)+" im Monat":"",f.ab>gm0()?"ab "+gMonK(f.ab):"",f.bis?"bis "+gMonK(f.bis):"",f.notiz].filter(Boolean).map(esc).join(" · ");
  return `<button class="item" data-g="${m?"fixMonat":"fix"}" data-id="${esc(f.id)}"><span class="gi">${k[0]}</span><div class="mid"><h3>${esc(f.name)}</h3><div class="sub">${info}</div></div><b class="gw${f.art==="ein"?" pos":""}">${f.art==="ein"?"+":"−"}${eur(b,1)}</b></button>`;
}
function gFixView(){
  const ein=fixSchnitt("ein"),aus=fixSchnitt("aus"),bs=budgetSumme(),u=planUebrig(),akt=live("fix").filter(f=>!f.bis||f.bis>=gm0()),alt=live("fix").filter(f=>f.bis&&f.bis<gm0());
  let o=`<div><div class="card">${gZeile("Feste Einnahmen",eur(ein),"im Monatsschnitt")}${gZeile("Fixkosten","−"+eur(aus),"auch Quartals- und Jahresbeträge, auf den Monat umgelegt")}${gZeile("Budgets","−"+eur(bs),"für veränderliche Ausgaben")}${gZeile("Bleibt laut Plan",eur(u),"das ist eure mögliche Sparrate",1)}</div>`;
  o+=gSec("Einnahmen","mint",`<button class="lnk" data-g="fixNeuEin">+ Einnahme</button>`);
  const E=akt.filter(f=>f.art==="ein").sort((a,b)=>b.betrag-a.betrag),A=akt.filter(f=>f.art==="aus").sort((a,b)=>b.betrag/(+b.turnus||1)-a.betrag/(+a.turnus||1));
  o+=E.map(f=>gFixItem(f)).join("")||leer("Keine festen Einnahmen","Zum Beispiel Gehalt.");
  o+=gSec("Budgets","sun",`<button class="lnk" data-g="budNeu">+ Budget</button>`);
  o+=live("budgets").sort((a,b)=>b.betrag-a.betrag).map(b=>`<button class="item" data-g="bud" data-id="${esc(b.id)}"><span class="gi">${(GKAT[b.kat]||["•"])[0]}</span><div class="mid"><h3>${(GKAT[b.kat]||["","?"])[1]}</h3><div class="sub">höchstens pro Monat</div></div><b class="gw">${eur(b.betrag)}</b></button>`).join("")||leer("Keine Budgets","Lege fest, wie viel ihr pro Bereich im Monat ausgeben wollt.");
  o+=`</div><div>`+gSec("Fixkosten","plum",`<button class="lnk" data-g="fixNeuAus">+ Fixkosten</button>`);
  o+=A.map(f=>gFixItem(f)).join("")||leer("Keine Fixkosten","Miete, Strom, Versicherungen, Abos …");
  if(alt.length)o+=`<div class="kat">Beendet</div>`+alt.map(f=>gFixItem(f)).join("");
  return o+`</div>`;
}
function gSparView(){
  const x=prognose(),p=plan(),st=staende();
  let o=`<div>`;
  if(x){const E=x.reihe[x.reihe.length-1];
    o+=`<div class="card"><div class="gz s" style="border:0;padding-top:0"><span>Erspartes jetzt<small>Stand ${gMon(x.start.monat)}</small></span><b>${eur(x.start.betrag)}</b></div>
      <div id="gRead" class="gread">Voraussichtlich ${gMon(E.m)}: <b>${eur(E.v)}</b></div>${gChart(x,st)}
      <div class="mut" style="font-size:.76rem">Linie: Plan. Punkte: eingetragene Stände.${p.reserve?` Gestrichelt: Rücklage ${eur(p.reserve)}.`:""} In die Grafik tippen zeigt den Monat.</div></div>`;
    if(p.reserve){const r=x.reihe.find(y=>y.v>=p.reserve);o+=`<div class="mut" style="padding:4px 4px 0">${x.start.betrag>=p.reserve?"✓ Die Rücklage ist erreicht.":r?`Die Rücklage von ${eur(p.reserve)} ist im ${gMon(r.m)} erreicht.`:`Die Rücklage von ${eur(p.reserve)} wird bis ${gMon(p.bis)} nicht erreicht.`}</div>`}
    const J=x.reihe.filter((y,i)=>y.m.endsWith("-12")||i===x.reihe.length-1);
    o+=gSec("Jahresende","sky")+`<div class="card">${J.map(y=>gZeile(gMon(y.m),eur(y.v))).join("")}</div>`;
  }else o+=leer("Noch kein Sparstand","Trage ein, wie viel ihr gerade gespart habt. Daraus rechnet Fargo den Plan.");
  o+=`<div class="btns"><button class="btn wide" data-g="stand">Aktuellen Sparstand eintragen</button></div></div><div>`;
  o+=gSec("Sparrate","mint",`<button class="lnk" data-g="rate">+ Rate</button>`);
  o+=(p.raten||[]).map((r,i)=>({...r,i})).sort((a,b)=>a.ab.localeCompare(b.ab)).map(r=>`<button class="item" data-g="rate" data-id="${r.i}"><span class="gi">🐖</span><div class="mid"><h3>ab ${gMon(r.ab)}</h3></div><b class="gw">${eur(r.betrag)}</b></button>`).join("")||`<div class="mut" style="padding:0 4px">Ohne eigene Rate nimmt Fargo den Überschuss aus „Fixkosten“: ${eur(Math.max(0,planUebrig()))}.</div>`;
  const abg=[];for(let i=1;i<=6;i++){const m=gAdd(gm0(),-i);if(buchImMonat(m).length)abg.push(monatsSumme(m).uebrig)}
  abg.sort((a,b)=>a-b);if(abg.length>2)o+=`<div class="mut" style="padding:4px 4px 0">In einem typischen Monat blieben zuletzt ${eur((abg[(abg.length-1)>>1]+abg[abg.length>>1])/2)} übrig (Mittelwert ohne Ausreißer, letzte ${abg.length} Monate).</div>`;
  const Z=live("ziele").sort((a,b)=>a.monat.localeCompare(b.monat));
  o+=gSec("Ziele und Anschaffungen","coral",`<button class="lnk" data-g="zielNeu">+ Ziel</button>`);
  o+=Z.filter(z=>z.art!=="ein").map(z=>{const d=x&&x.kauf[z.id];const t=d==null?(z.monat>p.bis?"nach dem Planungsende":""):d<0?`⚠️ es fehlen ${eur(-d)}`:d<p.reserve?`⚠️ danach ${eur(d)}, unter der Rücklage`:`✓ reicht, danach ${eur(d)}`;
    return `<button class="item" data-g="ziel" data-id="${esc(z.id)}"><span class="gi">🎯</span><div class="mid"><h3>${esc(z.name)}</h3><div class="sub">${z.jaehrlich?"jedes Jahr im "+MON[+z.monat.slice(5)-1]:gMon(z.monat)}${t?" · "+t:""}</div></div><b class="gw">−${eur(z.betrag)}</b></button>`}).join("")||`<div class="mut" style="padding:0 4px">Noch keine Ziele.</div>`;
  o+=gSec("Extra aufs Sparkonto","mint",`<button class="lnk" data-g="extraNeu">+ Extra</button>`);
  o+=Z.filter(z=>z.art==="ein").map(z=>`<button class="item" data-g="ziel" data-id="${esc(z.id)}"><span class="gi">💰</span><div class="mid"><h3>${esc(z.name)}</h3><div class="sub">${z.jaehrlich?"jedes Jahr im "+MON[+z.monat.slice(5)-1]:gMon(z.monat)}</div></div><b class="gw pos">+${eur(z.betrag)}</b></button>`).join("")||`<div class="mut" style="padding:0 4px">Zum Beispiel Steuererstattung oder Sonderzahlung.</div>`;
  o+=`<div class="btns"><button class="btn alt wide" data-g="planE">Rücklage und Zeitraum ändern</button></div>`;
  return o+`</div>`;
}
function gChart(x,st){
  const W=340,H=170,l=38,r=10,t=12,b=22,R=x.reihe,n=Math.max(1,R.length-1),alleV=R.map(y=>y.v).concat(x.p.reserve||0);
  const roh=Math.max(1000,...alleV),st0=[500,1000,2000,5000,10000,20000,50000,100000,200000,500000].find(s=>roh/s<=4.5)||1e6,mx=Math.ceil(roh/st0)*st0,mn=Math.min(0,Math.floor(Math.min(...alleV)/st0)*st0);
  const X=i=>l+(W-l-r)*i/n,Y=v=>t+(H-t-b)*(1-(v-mn)/(mx-mn));
  let g="";for(let v=mn;v<=mx;v+=st0)g+=`<line x1="${l}" x2="${W-r}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${l-5}" y="${Y(v)+3.5}" text-anchor="end">${v>=1000||v<=-1000?(v/1000).toLocaleString("de-DE")+"k":v}</text>`;
  const jahre=R.map((y,i)=>({y,i})).filter(z=>z.y.m.endsWith("-01")),step=Math.ceil(jahre.length/6)||1;
  jahre.forEach((z,k)=>{if(k%step===0&&X(z.i)<W-22)g+=`<text x="${X(z.i)}" y="${H-6}" text-anchor="middle">${z.y.m.slice(0,4)}</text>`});
  const pts=R.map((y,i)=>`${X(i).toFixed(1)},${Y(y.v).toFixed(1)}`).join(" ");
  const res=x.p.reserve?`<line x1="${l}" x2="${W-r}" y1="${Y(x.p.reserve)}" y2="${Y(x.p.reserve)}" stroke="var(--soft)" stroke-dasharray="4 4"/>`:"";
  const ist=st.filter(s=>s.monat>=R[0].m).map(s=>`<circle cx="${X(gIdx(s.monat)-gIdx(R[0].m))}" cy="${Y(s.betrag)}" r="4.5" fill="var(--sky)" stroke="var(--card)" stroke-width="2"/>`).join("");
  return `<svg id="gChart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Voraussichtlicher Verlauf des Ersparten von ${gMon(R[0].m)} bis ${gMon(R[n].m)}" data-l="${l}" data-r="${r}" data-w="${W}"><g class="gax">${g}</g>${res}<polyline points="${pts}" fill="none" stroke="var(--sky)" stroke-width="2" stroke-linejoin="round"/>${ist}<g id="gCur" style="display:none"><line y1="${t}" y2="${H-b}" stroke="var(--soft)"/><circle r="5" fill="var(--sky)" stroke="var(--card)" stroke-width="2"/></g><desc>${JSON.stringify({t,b,H,mn,mx})}</desc></svg>`;
}
function gChartBinden(){
  const s=$("#gChart");if(!s)return;const x=prognose(),R=x.reihe,k=JSON.parse(s.querySelector("desc").textContent),l=+s.dataset.l,r=+s.dataset.r,W=+s.dataset.w,n=Math.max(1,R.length-1),c=$("#gCur");
  const zeig=e=>{const q=s.getBoundingClientRect(),i=Math.max(0,Math.min(n,Math.round(((e.clientX-q.left)/q.width*W-l)/(W-l-r)*n))),y=R[Math.min(i,R.length-1)];
    const px=l+(W-l-r)*i/n,py=k.t+(k.H-k.t-k.b)*(1-(y.v-k.mn)/(k.mx-k.mn));c.style.display="";c.firstChild.setAttribute("x1",px);c.firstChild.setAttribute("x2",px);c.lastChild.setAttribute("cx",px);c.lastChild.setAttribute("cy",py);
    $("#gRead").innerHTML=`${gMon(y.m)}: <b>${eur(y.v)}</b>`};
  s.addEventListener("pointermove",zeig);s.addEventListener("pointerdown",zeig);
}
function gFeld(h,k,l,einheit,typ){return `<label class="gf"><span>${l}</span><span class="gf-i"><input data-h="${k}" ${typ==="month"?'type="month"':'type="text" inputmode="decimal"'} value="${esc(typ==="month"?h[k]||"":gTxt(h[k]))}">${einheit?`<em>${einheit}</em>`:""}</span></label>`}
function gHausView(){
  const p=plan(),h=p.haus||{},um=h.umzug||p.bis,n=k=>+h[k]||0;
  const jetzt=kreditStand(h,gm0()),dann=kreditStand(h,um);
  let o=`<div>`+gSec("Hauskredit","coral")+`<div class="card gfs">${gFeld(h,"darlehen","Darlehen am Anfang","€")}${gFeld(h,"zins","Zinssatz","%")}${gFeld(h,"rate","Monatsrate","€")}${gFeld(h,"start","Start",null,"month")}${gFeld(h,"umzug","Geplanter Auszug",null,"month")}</div>`;
  if(n("darlehen")&&n("rate")&&h.start)o+=`<div class="card">${gZeile("Restschuld heute",eur(jetzt.rest),"gerechnet, ohne Sondertilgung")}${gZeile("Zinsen / Tilgung heute",`${eur(jetzt.zins)} / ${eur(jetzt.tilgung)}`,"pro Monat")}${gZeile(`Restschuld ${gMon(um)}`,eur(dann.rest),"",1)}</div>`;
  o+=gSec("Wenn das Einkommen sinkt","sun")+`<div class="card gfs">${gFeld(h,"weg","Fällt im Monat weg","€")}${gFeld(h,"ersatz","Kommt dafür rein","€")}</div>`;
  if(n("weg")){const st=staende(),g=st.length?st[st.length-1].betrag:0,u=planUebrig()-n("weg")+n("ersatz"),ohne=planUebrig()-n("weg");
    const satz=v=>v>=0?`${eur(v)} übrig`:`${eur(-v)} fehlen`,reicht=v=>v>=0?"":g/-v>36?"das Ersparte reicht mehrere Jahre":`das Ersparte reicht etwa ${Math.floor(g/-v)} Monate`;
    o+=`<div class="card">${gZeile("Mit Ersatz",satz(u),reicht(u),1)}${gZeile("Ohne Ersatz",satz(ohne),reicht(ohne))}</div>`}
  o+=`</div><div>`+gSec("Vermieten und umziehen","sky")+`<div class="card gfs">${gFeld(h,"miete","Kaltmiete fürs Haus","€")}${gFeld(h,"ruecklage","Rücklage und Verwaltung","€")}${gFeld(h,"steuer","Steuer auf die Miete","€")}${gFeld(h,"warm","Neue Wohnung, warm","€")}${gFeld(h,"strom","Neue Wohnung, Strom","€")}${gFeld(h,"heute","Hauskosten heute ohne Rate","€")}</div>`;
  if(n("miete")&&n("rate")){
    const haus=n("miete")-n("ruecklage")-n("steuer")-n("rate"),heute=n("rate")+n("heute"),neu=-haus+n("warm")+n("strom"),grenze=heute+haus-n("strom");
    o+=`<div class="card">${gZeile("Haus nach Rate, Rücklage, Steuer",(haus>0?"+":"")+eur(haus),`davon ${eur(dann.tilgung)} Tilgung, also Vermögen`)}${gZeile("Wohnen heute",eur(heute))}${gZeile("Wohnen nach dem Umzug",eur(neu))}${gZeile(neu>=heute?"Mehrkosten im Monat":"Ersparnis im Monat",eur(Math.abs(neu-heute)),"",1)}${gZeile("Gleich teuer wie heute bis",eur(Math.max(0,grenze))+" warm")}</div>`}
  return o+`<div class="mut" style="padding:4px">Überschlag zum Ausprobieren, keine Steuer- oder Finanzberatung.</div></div>`;
}

/* ---------- Formulare ---------- */
const gOpts = art => Object.entries(art==="ein"?GEIN:GKAT).map(([k,[i,l]])=>[k,`${i} ${l}`]);
const gMonatFeld = (k,l,half) => ({k,t:"month",l,half});
function buchForm(b,art){
  b=b||{};const neu=!b.id;art=b.art||art||"aus";const m=GS.m||gm0();
  form({titel:neu?(art==="ein"?"Neue Einnahme":"Neue Ausgabe"):(b.summe?"Monatssumme":"Buchung"),werte:{datum:m===gm0()?today():m+"-01",kat:GS.kat||(art==="ein"?"gehalt":"essen"),...b},
    felder:[{k:"betrag",t:"num",l:"Betrag in €",half:1},{k:"datum",t:"date",l:"Datum",half:1},{k:"kat",t:"select",l:"Bereich",opts:gOpts(art)},{k:"text",t:"text",l:"Wofür?",ph:"optional"},{k:"wer",t:"member",l:"Wer?",leer:"Alle"}],
    speichern:o=>{const n=gNum(o.betrag);if(n==null||n<=0)return"Bitte einen Betrag eingeben";if(!o.datum)return"Bitte ein Datum wählen";GS.m=o.datum.slice(0,7);if(GS.kat&&GS.kat!==o.kat)GS.kat="";upsert("buch",{...b,...o,betrag:n,art})},
    loeschen:neu?null:()=>removeItem("buch",b.id)});
}
function fixForm(f,art){
  f=f||{};const neu=!f.id;art=f.art||art||"aus";
  form({titel:neu?(art==="ein"?"Feste Einnahme":"Neue Fixkosten"):f.name,werte:{turnus:"1",ab:gm0(),kat:art==="ein"?"gehalt":"wohnen",...f},
    felder:[{k:"name",t:"text",l:"Name"},{k:"betrag",t:"num",l:"Betrag in €",half:1},{k:"turnus",t:"select",l:"Wie oft?",half:1,opts:GTURNUS},{k:"kat",t:"select",l:"Bereich",opts:gOpts(art)},gMonatFeld("ab","Ab (erste Zahlung)",1),gMonatFeld("bis","Letzter Monat (optional)",1),{k:"notiz",t:"text",l:"Notiz",ph:"z. B. Kündigungsfrist"},{t:"hint",k:"h",l:"Gekündigt? Trage den letzten Monat ein, dann bleiben alte Monate richtig."}],
    speichern:o=>{const n=gNum(o.betrag);if(!o.name)return"Bitte einen Namen eingeben";if(n==null||n<0)return"Bitte einen Betrag eingeben";if(!/^\d{4}-\d\d$/.test(o.ab))return"Bitte den ersten Monat wählen";upsert("fix",{...f,...o,betrag:n,art})},
    loeschen:neu?null:()=>removeItem("fix",f.id)});
}
function fixMonatForm(f){
  const m=GS.m;
  form({titel:`${f.name} · ${gMon(m)}`,werte:{betrag:fixBetrag(f,m)},felder:[{k:"betrag",t:"num",l:`Betrag nur für ${gMon(m)}`},{t:"hint",k:"h",l:"0 eintragen, wenn in diesem Monat nichts abgebucht wurde. Leer lassen für den normalen Betrag."}],
    extra:`<button class="btn alt" data-g="fix" data-id="${esc(f.id)}">Dauerhaft ändern</button>`,
    speichern:o=>{const abw={...(f.abw||{})},n=gNum(o.betrag);if(n==null||n===f.betrag)delete abw[m];else abw[m]=n;upsert("fix",{...f,abw})}});
}
function budForm(b){
  b=b||{};const neu=!b.id,da=new Set(live("budgets").map(x=>x.kat));
  form({titel:neu?"Neues Budget":"Budget",werte:b,felder:[{k:"kat",t:"select",l:"Bereich",opts:gOpts("aus").filter(([k])=>k===b.kat||!da.has(k))},{k:"betrag",t:"num",l:"Höchstens pro Monat in €"}],
    speichern:o=>{const n=gNum(o.betrag);if(n==null||n<0)return"Bitte einen Betrag eingeben";if(!neu&&o.kat!==b.kat)removeItem("budgets",b.id);upsert("budgets",{id:"bud-"+o.kat,kat:o.kat,betrag:n})},
    loeschen:neu?null:()=>removeItem("budgets",b.id)});
}
function standForm(){
  form({titel:"Sparstand",werte:{monat:gm0()},felder:[{k:"betrag",t:"num",l:"Erspartes insgesamt in €",half:1},gMonatFeld("monat","Monat",1),{t:"hint",k:"h",l:"Ein neuer Eintrag für denselben Monat ersetzt den alten. Der Plan rechnet ab dem neuesten Stand."}],
    speichern:o=>{const n=gNum(o.betrag);if(n==null)return"Bitte einen Betrag eingeben";if(!/^\d{4}-\d\d$/.test(o.monat))return"Bitte einen Monat wählen";if(o.monat>gm0())return"Der Monat liegt in der Zukunft";upsert("staende",{id:"st-"+o.monat,monat:o.monat,betrag:n})}});
}
function rateForm(i){
  const p=plan(),r=i==null?{}:p.raten[i];
  form({titel:"Sparrate",werte:{ab:gAdd(gm0(),1),...r},felder:[{k:"betrag",t:"num",l:"Pro Monat in €",half:1},gMonatFeld("ab","Ab",1)],
    speichern:o=>{const n=gNum(o.betrag);if(n==null)return"Bitte einen Betrag eingeben";if(!/^\d{4}-\d\d$/.test(o.ab))return"Bitte einen Monat wählen";const L=p.raten.filter((x,k)=>k!==i&&x.ab!==o.ab);L.push({ab:o.ab,betrag:n});planSpeichern({raten:L})},
    loeschen:i==null?null:()=>planSpeichern({raten:p.raten.filter((x,k)=>k!==i)})});
}
function zielForm(z,art){
  z=z||{};const neu=!z.id;art=z.art||art||"aus";
  form({titel:neu?(art==="ein"?"Extra aufs Sparkonto":"Neues Ziel"):z.name,werte:{monat:gAdd(gm0(),12),...z},
    felder:[{k:"name",t:"text",l:"Name",ph:art==="ein"?"z. B. Steuererstattung":"z. B. Heizung"},{k:"betrag",t:"num",l:"Betrag in €",half:1},gMonatFeld("monat",art==="ein"?"Kommt im":"Geplant für",1),{k:"jaehrlich",t:"check",l:"Jedes Jahr"}],
    speichern:o=>{const n=gNum(o.betrag);if(!o.name)return"Bitte einen Namen eingeben";if(n==null||n<0)return"Bitte einen Betrag eingeben";if(!/^\d{4}-\d\d$/.test(o.monat))return"Bitte einen Monat wählen";upsert("ziele",{...z,...o,betrag:n,art})},
    loeschen:neu?null:()=>removeItem("ziele",z.id)});
}
function planForm(){
  const p=plan();
  form({titel:"Sparplan",werte:p,felder:[{k:"reserve",t:"num",l:"Rücklage, die immer bleiben soll (€)"},gMonatFeld("bis","Planen bis")],
    speichern:o=>{if(!/^\d{4}-\d\d$/.test(o.bis)||o.bis<=gm0()||gIdx(o.bis)-gIdx(gm0())>360)return"Bitte einen Monat in den nächsten 30 Jahren wählen";planSpeichern({reserve:gNum(o.reserve)||0,bis:o.bis})}});
}
/* Nur die Geld-Bereiche übernehmen; bei gleichen Einträgen gewinnt der neuere. */
async function geldImport(file){
  try{const d=JSON.parse(await file.text());if(d.format!=="fargo"||!GELD_COLLS.some(k=>Array.isArray(d[k])&&d[k].length))throw 0;
    const nur=EMPTY();for(const k of GELD_COLLS)nur[k]=(Array.isArray(d[k])?d[k]:[]).filter(x=>x&&typeof x.id==="string");
    DB=merge(DB,nur);changed();toast("Zahlen eingespielt ✓")}
  catch(_){toast("Diese Datei enthält keine Fargo-Geldzahlen")}
}

/* ---------- Bedienung ---------- */
document.addEventListener("click",e=>{
  const a=e.target.closest("[data-g]");if(!a)return;const {g,v,id}=a.dataset,find=k=>({...live(k).find(x=>x.id===id)});
  if(Date.now()-wischGemacht<400)return;
  ({seg:()=>{GS.seg=v;rGeld();scrollTo(0,0)},mon:()=>{GS.m=gAdd(GS.m,+v);rGeld()},monHeute:()=>{GS.m=gm0();rGeld()},
    kat:()=>{GS.kat=GS.kat===v?"":v;rGeld()},fixAuf:()=>{GS.fixAuf=!GS.fixAuf;rGeld()},
    neuAus:()=>buchForm(null,"aus"),neuEin:()=>buchForm(null,"ein"),buch:()=>buchForm(find("buch")),
    fix:()=>fixForm(find("fix")),fixMonat:()=>fixMonatForm(find("fix")),fixNeuEin:()=>fixForm(null,"ein"),fixNeuAus:()=>fixForm(null,"aus"),
    budNeu:()=>budForm(),bud:()=>budForm(find("budgets")),stand:standForm,rate:()=>rateForm(id==null?null:+id),
    zielNeu:()=>zielForm(null,"aus"),extraNeu:()=>zielForm(null,"ein"),ziel:()=>zielForm(find("ziele")),planE:planForm,import:()=>$("#gDatei").click()})[g]?.();
});
document.addEventListener("change",e=>{
  if(e.target.id==="gDatei"&&e.target.files[0]){geldImport(e.target.files[0]);e.target.value="";return}
  const k=e.target.dataset&&e.target.dataset.h;if(!k)return;
  const w=e.target.type==="month"?e.target.value:gNum(e.target.value);planSpeichern({haus:{...plan().haus,[k]:w}});
});
