const $ = s => document.querySelector(s);
const state = { products: [], events: [], api: localStorage.getItem("pt_api") || "", key: localStorage.getItem("pt_key") || "" };
const money = (v,c="EUR") => v == null ? "Cijena nije pronađena" : new Intl.NumberFormat("hr-HR",{style:"currency",currency:c,maximumFractionDigits:2}).format(v);
const esc = s => String(s ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function message(s,err=false){$("#status").textContent=s;$("#status").style.color=err?"var(--red)":"var(--blue)";}
async function request(path,opts={}){
  if(!state.api)throw new Error("Prvo u Postavkama unesi Worker API URL.");
  const res=await fetch(state.api.replace(/\/$/,"")+path,{...opts,headers:{"Content-Type":"application/json","X-API-Key":state.key,...opts.headers}});
  const data=await res.json().catch(()=>({}));if(!res.ok)throw new Error(data.error||`Greška ${res.status}`);return data;
}
async function load(){
  if(!state.api){render();return;}
  try{[state.products,state.events]=await Promise.all([request("/api/products"),request("/api/events")]);render();}
  catch(e){message(e.message,true);render();}
}
function render(){
  $("#statProducts").textContent=state.products.length;$("#statEvents").textContent=state.events.filter(x=>!x.seen).length;$("#eventBadge").textContent=state.events.length;
  const dates=state.products.map(p=>p.created_at).filter(Boolean).sort();$("#statSince").textContent=dates.length?new Date(dates[0]).toLocaleDateString("hr-HR"):"Danas";
  $("#products").innerHTML=state.products.length?state.products.map(p=>`
    <article class="product"><img src="${esc(p.image_url||"")}" alt="" onerror="this.style.visibility='hidden'">
      <div><h3>${esc(p.title)}</h3><a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(new URL(p.url).hostname)}</a>
        <div class="product-actions"><button class="mini-btn" data-detail="${esc(p.id)}">Povijest cijena</button><button class="mini-btn" data-refresh="${esc(p.id)}">↻ Provjeri</button><button class="mini-btn" data-edit="${esc(p.id)}">Ciljna cijena</button><button class="mini-btn" data-find="${esc(p.id)}">Usporedi cijene</button><button class="mini-btn" data-delete="${esc(p.id)}">Ukloni</button></div>
      </div><div class="price">${money(p.current_price,p.currency)}<br><small>${p.last_checked_at?"Provjereno "+new Date(p.last_checked_at).toLocaleString("hr-HR"):"Čeka provjeru"}</small></div></article>`).join(""):`<div class="empty">Još nema proizvoda. Zalijepi prvi link iznad.</div>`;
  $("#events").innerHTML=state.events.length?state.events.map(e=>`<article class="product"><div style="font-size:28px">↘</div><div><h3>${esc(e.title)}</h3><div>${esc(e.message)}</div><small>${new Date(e.created_at).toLocaleString("hr-HR")}</small></div><div class="green">Promjena</div></article>`).join(""):`<div class="empty">Još nema obavijesti.</div>`;
}
$("#addForm").addEventListener("submit",async e=>{e.preventDefault();const url=$("#productUrl").value.trim();try{message("Dohvaćam podatke s webshopa…");const p=await request("/api/products",{method:"POST",body:JSON.stringify({url})});$("#productUrl").value="";message(p.price==null?"Proizvod dodan, ali cijena nije pronađena. Provjeri ponovno kasnije.":"Proizvod uspješno dodan i početna cijena spremljena.");await load();}catch(err){message(err.message,true);}});
$("#settingsBtn").onclick=()=>{$("#apiUrl").value=state.api;$("#apiKey").value=state.key;$("#settingsDialog").showModal();};
$("#saveSettings").onclick=()=>{state.api=$("#apiUrl").value.trim().replace(/\/$/,"");state.key=$("#apiKey").value.trim();localStorage.setItem("pt_api",state.api);localStorage.setItem("pt_key",state.key);$("#settingsDialog").close();load();};
$("#notifyBtn").onclick=async()=>{if(!("Notification"in window)){message("Preglednik ne podržava obavijesti.",true);return;}const p=await Notification.requestPermission();message(p==="granted"?"Obavijesti su uključene dok je aplikacija aktivna.":"Dozvola za obavijesti nije odobrena.");};
async function runFinder(url){
  $("#findStatus").textContent="Tražim identične proizvode i provjeravam dostupne podatke o dostavi…";$("#findStatus").style.color="var(--blue)";$("#findResults").innerHTML="";
  try{const data=await request("/api/find",{method:"POST",body:JSON.stringify({url})});
    const intro=`<div class="finder-note">${esc(data.note)}<br><small>Izvor: ${esc(data.provider)} · pregledano ${data.checkedCount} rezultata pretrage</small></div>`;
    if(!data.results.length){$("#findResults").innerHTML=intro+`<div class="empty">Nema pronađenih ponuda koje zadovoljavaju oba uvjeta: snažno podudaranje proizvoda i izričita potvrda dostave u Hrvatsku. To ne znači da je proizvod nedostupan — samo da to nismo mogli pouzdano potvrditi besplatnim izvorima.</div>`;}
    else{$("#findResults").innerHTML=intro+data.results.map(r=>`<article class="offer-card"><div class="offer-head"><div><h3>${esc(r.title)}</h3><span class="muted-text">${esc(r.host)}</span></div><span class="verified">Dostava HR potvrđena</span></div>
      <div class="offer-price">${money(r.price,r.currency)}</div><div class="offer-line"><b>Podudaranje:</b> ${esc(r.match)} (${r.matchScore}%)</div>
      <div class="offer-line"><b>Prodavatelj:</b> ${esc(r.seller||"Nije poznat")}</div><div class="offer-line"><b>Dostava:</b> ${r.shippingCost==null?"Iznos nije pronađen":money(r.shippingCost,r.shippingCurrency||r.currency)}</div>
      <div class="offer-total"><span>Ukupno poznato</span><b>${r.totalPrice==null?"Nije moguće izračunati":money(r.totalPrice,r.currency)}</b></div><p class="hint">${esc(r.totalPriceNote)}</p>
      <div class="trust"><b>Signali trgovine: ${esc(r.trust.level)}</b><span>${esc(r.trust.signals.join(" · ")||"Nisu pronađeni dodatni signali")}</span><small>Ovo nije jamstvo pouzdanosti trgovine. Kod marketplacea provjeri identitet konkretnog prodavatelja.</small></div>
      <p class="hint">${esc((r.shippingEvidence||[]).join(" "))}</p><a class="offer-link" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">Otvori ponudu trgovine ↗</a></article>`).join("");}
    $("#findStatus").textContent=`Pretraga završena. Pronađeno potvrđenih ponuda: ${data.results.length}.`;
  }catch(e){$("#findStatus").textContent=e.message;$("#findStatus").style.color="var(--red)";$("#findResults").innerHTML="";}
}
$("#findForm").addEventListener("submit",e=>{e.preventDefault();runFinder($("#findUrl").value.trim());});
document.addEventListener("click",async e=>{const b=e.target.closest("button");if(!b)return;try{
  if(b.dataset.refresh){message("Provjeravam cijenu…");const r=await request(`/api/products/${b.dataset.refresh}/refresh`,{method:"POST",body:"{}"});message(r.price==null?"Cijena nije pronađena.":"Cijena je osvježena.");await load();}
  if(b.dataset.delete&&confirm("Ukloniti proizvod i njegovu povijest cijena?")){await request(`/api/products/${b.dataset.delete}`,{method:"DELETE"});await load();}
  if(b.dataset.edit){const p=state.products.find(x=>x.id===b.dataset.edit);const val=prompt("Unesi ciljnu cijenu u "+p.currency+" (prazno = bez cilja):",p.target_price??"");if(val!==null){await request(`/api/products/${p.id}`,{method:"PATCH",body:JSON.stringify({targetPrice:val,dropPercent:p.alert_drop_percent||10})});await load();}}
  if(b.dataset.detail)await showDetail(b.dataset.detail);
  if(b.dataset.find){const p=state.products.find(x=>x.id===b.dataset.find);document.querySelector('[data-tab="finder"]').click();$("#findUrl").value=p.url;runFinder(p.url);}
}catch(err){message(err.message,true);}});
async function showDetail(id){
  const p=state.products.find(x=>x.id===id),h=await request(`/api/history/${id}`);
  const prices=h.map(x=>x.price),min=prices.length?Math.min(...prices):null,max=prices.length?Math.max(...prices):null,avg=prices.length?prices.reduce((a,b)=>a+b,0)/prices.length:null;
  const signals=p.last_campaign_signal?p.last_campaign_signal.split(" | "):[];
  const archiveCount=h.filter(x=>x.source==="wayback-archive").length;
  const campaignHtml=signals.length?`<h3>Sale Intelligence – pronađeni signali</h3>${signals.map(s=>`<div class="signal">${esc(s)}<br><small>Signal iz sadržaja stranice; nije potvrda buduće akcije.</small></div>`).join("")}`:"<p class='hint'>Nije pronađen jasan signal najavljene kampanje.</p>";
  $("#productDetail").innerHTML=`<h2 class="detail-title">${esc(p.title)}</h2><div class="detail-price">${money(p.current_price,p.currency)}</div><div class="detail-grid"><div><small>Najniža zabilježena</small><b>${money(min,p.currency)}</b></div><div><small>Najviša zabilježena</small><b>${money(max,p.currency)}</b></div><div><small>Prosjek praćenja</small><b>${money(avg,p.currency)}</b></div><div><small>Broj mjerenja</small><b>${h.length}</b></div></div><canvas id="historyChart" width="700" height="240"></canvas>${campaignHtml}<p class="hint">${archiveCount?`Uključeno je ${archiveCount} povijesnih mjerenja iz Internet Archivea.`:"Povijest počinje prvim uspješnim očitanjem. Pri dodavanju proizvoda pokušavamo pronaći javne arhivirane cijene; u povijest ulaze samo stvarno očitane cijene."}</p>`;
  drawChart(h);$("#productDialog").showModal();
}
function drawChart(rows){const c=$("#historyChart"),ctx=c.getContext("2d"),w=c.width,h=c.height;ctx.clearRect(0,0,w,h);if(!rows.length){ctx.fillStyle="#91a0b8";ctx.fillText("Još nema podataka za graf.",20,40);return;}const vals=rows.map(r=>r.price),lo=Math.min(...vals),hi=Math.max(...vals),pad=35;ctx.strokeStyle="#26334d";ctx.lineWidth=1;for(let i=0;i<4;i++){const y=pad+i*(h-2*pad)/3;ctx.beginPath();ctx.moveTo(pad,y);ctx.lineTo(w-pad,y);ctx.stroke();}ctx.strokeStyle="#73e0ad";ctx.lineWidth=4;ctx.beginPath();vals.forEach((v,i)=>{const x=pad+(vals.length===1?0:i*(w-2*pad)/(vals.length-1)),y=h-pad-(hi===lo?.5:(v-lo)/(hi-lo))*(h-2*pad);i?ctx.lineTo(x,y):ctx.moveTo(x,y);});ctx.stroke();}
document.querySelectorAll(".tab").forEach(t=>t.onclick=()=>{document.querySelectorAll(".tab").forEach(x=>x.classList.toggle("active",x===t));$("#productsPanel").hidden=t.dataset.tab!=="products";$("#finderPanel").hidden=t.dataset.tab!=="finder";$("#eventsPanel").hidden=t.dataset.tab!=="events";});
if("serviceWorker"in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));
setInterval(async()=>{if(!document.hidden&&state.api){const before=new Set(state.events.map(e=>e.id));await load();for(const ev of state.events){if(!before.has(ev.id)&&"Notification"in window&&Notification.permission==="granted")new Notification("PriceTracker",{body:ev.title+": "+ev.message});}}},5*60*1000);
load();
