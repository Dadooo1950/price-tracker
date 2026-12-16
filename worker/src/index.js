const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-API-Key",
};
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "Content-Type": "application/json; charset=utf-8", ...cors },
});
const now = () => new Date().toISOString();
const uid = () => crypto.randomUUID();

function validUrl(raw) {
  let u;
  try { u = new URL(raw); } catch { return null; }
  if (!["http:", "https:"].includes(u.protocol) || u.username || u.password) return null;
  const host = u.hostname.toLowerCase();
  if (!host || host === "localhost" || host.endsWith(".local") || host.includes(":") || host === "0.0.0.0" ||
      /^(?:0|10|127|169\.254|192\.168|172\.(?:1[6-9]|2\d|3[01])|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\./.test(host) || /^192\.0\.2\./.test(host) || /^198\.51\.100\./.test(host) || /^203\.0\.113\./.test(host)) return null;
  return u;
}
function decodeHtml(s = "") {
  return String(s).replace(/&amp;/gi,"&").replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'")
    .replace(/&lt;/gi,"<").replace(/&gt;/gi,">").replace(/&nbsp;/gi," ")
    .replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Number(n)||32))
    .replace(/&#x([\da-f]+);/gi,(_,n)=>String.fromCodePoint(parseInt(n,16)||32));
}
function stripTags(s = "") { return decodeHtml(String(s).replace(/<script[\s\S]*?<\/script>/gi," ").replace(/<style[\s\S]*?<\/style>/gi," ").replace(/<[^>]*>/g," ")).replace(/\s+/g," ").trim(); }
function parsePrice(value) {
  if (value == null || value === "") return null;
  let s = String(value).replace(/[\u00a0\u202f\s]/g,"").replace(/[^\d,.-]/g,"");
  if (!s || !/\d/.test(s)) return null;
  // European and US decimal/thousands separators. A lone 1,299 is treated as thousands;
  // a lone 12,99 is treated as a decimal.
  if (s.includes(",") && s.includes(".")) s = s.lastIndexOf(",") > s.lastIndexOf(".") ? s.replace(/\./g,"").replace(",",".") : s.replace(/,/g,"");
  else if (s.includes(",")) { const tail=s.length-s.lastIndexOf(",")-1; s = tail===3 && s.indexOf(",")>0 ? s.replace(/,/g,"") : s.replace(",","."); }
  else if ((s.match(/\./g)||[]).length>1) s=s.replace(/\./g,"");
  const n=Number(s); return Number.isFinite(n)&&n>0&&n<100000000?n:null;
}
function collectProductNodes(x, out=[]) {
  if (!x || typeof x !== "object") return out;
  if (Array.isArray(x)) { x.forEach(v=>collectProductNodes(v,out)); return out; }
  const types=[].concat(x["@type"]||[]);
  if (types.some(t=>/Product/i.test(String(t)))) out.push(x);
  for (const v of Object.values(x)) if (v && typeof v==="object") collectProductNodes(v,out);
  return out;
}
function metaValue(html, key, attr="property") {
  const esc=key.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
  const tags=html.match(/<meta\b[^>]*>/gi)||[];
  for (const tag of tags) {
    const a=tag.match(new RegExp(`\\b${attr}=["']([^"']+)["']`,"i"))?.[1];
    const c=tag.match(/\bcontent=["']([^"']*)["']/i)?.[1];
    if (a?.toLowerCase()===key.toLowerCase() && c!=null) return decodeHtml(c);
    const n=tag.match(/\bname=["']([^"']+)["']/i)?.[1];
    if (n?.toLowerCase()===key.toLowerCase() && c!=null) return decodeHtml(c);
  }
  return "";
}
function extract(html, url) {
  let title=metaValue(html,"og:title")||metaValue(html,"twitter:title","name");
  let image=metaValue(html,"og:image")||metaValue(html,"twitter:image","name");
  let price=parsePrice(metaValue(html,"product:price:amount")||metaValue(html,"og:price:amount")||metaValue(html,"product:price")||metaValue(html,"price"));
  let currency=(metaValue(html,"product:price:currency")||metaValue(html,"og:price:currency")||"EUR").toUpperCase();
  let identifiers={gtin:"",mpn:"",sku:"",brand:""}, seller="", shippingConfirmed=false, shippingEvidence=[], shippingCost=null, shippingCurrency="", trustText="";
  const productNodes=[];
  const scripts=[...html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  for (const m of scripts) { try { productNodes.push(...collectProductNodes(JSON.parse(m[1]))); } catch {} }
  for (const p of productNodes) {
    title ||= p.name||""; image ||= Array.isArray(p.image)?(p.image[0]?.url||p.image[0]):(p.image?.url||p.image||"");
    identifiers.gtin ||= p.gtin13||p.gtin14||p.gtin12||p.gtin||"";
    identifiers.mpn ||= p.mpn||""; identifiers.sku ||= p.sku||"";
    identifiers.brand ||= typeof p.brand==="string"?p.brand:(p.brand?.name||"");
    const offers=[].concat(p.offers||[]);
    for (const o of offers) {
      const spec=o.priceSpecification||o;
      price ??= parsePrice(spec.price||spec.lowPrice||o.lowPrice);
      currency=(spec.priceCurrency||o.priceCurrency||currency).toUpperCase();
      seller ||= typeof o.seller==="string"?o.seller:(o.seller?.name||"");
      const details=[].concat(o.shippingDetails||[]);
      const destinations=details.flatMap(d=>[].concat(d.shippingDestination||[]));
      for(const d of details){const rate=d.shippingRate||{};const amount=parsePrice(rate.value||rate.minValue);if(amount!=null){shippingCost=amount;shippingCurrency=(rate.currency||rate.priceCurrency||"").toUpperCase();}}
      if (!details.some(d=>d.doesNotShip===true) && destinations.some(d=>String(d.addressCountry||d.name||"").toUpperCase()==="HR"||/croatia|hrvatska/i.test(String(d.addressCountry||d.name||"")))) {
        shippingConfirmed=true; shippingEvidence.push("Strukturirani podaci trgovine navode Hrvatsku kao odredište dostave.");
      }
    }
  }
  // Common price attributes used by many storefronts, including WooCommerce and Shopify themes.
  if (price==null) {
    const patterns=[
      /<meta\b[^>]*(?:itemprop|property)=["'](?:price|product:price:amount)["'][^>]*content=["']([^"']+)["']/i,
      /<[^>]+itemprop=["']price["'][^>]+content=["']([^"']+)["']/i,
      /<[^>]+(?:data-price|data-product-price|data-price-amount)=["']([^"']+)["']/i,
      /["']price["']\s*:\s*["']?(\d+[.,]\d{2})["']?/i,
      /["']priceAmount["']\s*:\s*["']?(\d+[.,]\d{2})["']?/i,
    ];
    for (const re of patterns) { const m=html.match(re); if(m){price=parsePrice(m[1]);if(price!=null)break;} }
  }
  // Amazon page-specific structured snippets, when Amazon exposes them in server HTML.
  if (price==null && /(^|\.)amazon\./i.test(new URL(url).hostname)) {
    const whole=html.match(/a-price-whole[^>]*>\s*([\d.,]+)/i)?.[1];
    const fraction=html.match(/a-price-fraction[^>]*>\s*(\d{2})/i)?.[1]||"00";
    if(whole){const integer=whole.replace(/\D/g,"");price=parsePrice(`${integer}.${fraction}`);}
    if(price==null){const m=html.match(/priceToPay[^>]*>[\s\S]{0,300}?a-offscreen[^>]*>\s*([^<]+)/i);if(m)price=parsePrice(m[1]);}
    const symbol=html.match(/a-price-symbol[^>]*>\s*([^<]+)/i)?.[1]||"";
    if(symbol.includes("£"))currency="GBP";else if(symbol.includes("$"))currency="USD";else if(symbol.includes("€"))currency="EUR";
  }
  if (!title) title=stripTags(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]||new URL(url).hostname);
  if(image){try{image=new URL(image,url).href;}catch{image="";}}
  const visible=stripTags(html).slice(0,500000); trustText=visible;
  // Only explicit destination statements count. A generic mention of Croatia is not enough.
  const shippingPatterns=[/ships?\s+to\s+(?:croatia|hrvatska)/i,/deliver(?:s|y)?\s+to\s+(?:croatia|hrvatska)/i,/(?:shipping|delivery|dostava)\s+(?:to|za|u)\s+(?:croatia|hrvatsk\w*)/i,/(?:croatia|hrvatsk\w*)\s+(?:is\s+)?(?:available\s+for\s+)?(?:shipping|delivery|dostavu)/i,/dostavljamo\s+(?:u|na)\s+hrvatsk\w*/i];
  for(const re of shippingPatterns){const m=visible.match(re);if(m){const before=visible.slice(Math.max(0,m.index-35),m.index);if(/(?:not|don.t|do not|cannot|can.t|ne\s+)(?:\s+\w+){0,3}\s*$/i.test(before))continue;shippingConfirmed=true;shippingEvidence.push(`Izričita izjava na stranici: „${m[0]}”.`);}}
  const campaign=[];
  for(const re of [/(?:akcija|popust|sale|promotion|promo)[^.!?]{0,100}/ig,/(?:vrijedi|valid|gültig)[^.!?]{0,100}/ig]) for(const m of visible.matchAll(re)) campaign.push(m[0].slice(0,150));
  const uniqueCampaign=[...new Set(campaign)].slice(0,5);
  return {title:stripTags(title).slice(0,250),image,price,currency,identifiers,seller,shippingConfirmed,shippingEvidence,shippingCost,shippingCurrency,trustText:trustText.slice(0,120000),campaignSignals:uniqueCampaign,host:new URL(url).hostname};
}
async function fetchProduct(url) {
  const safe=validUrl(url); if(!safe) throw new Error("URL nije valjan ili nije dopušten.");
  const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),12000);
  try {
    let current=safe,res;
    for(let hop=0;hop<6;hop++){
      res=await fetch(current.href,{signal:controller.signal,redirect:"manual",headers:{"User-Agent":"Mozilla/5.0 (compatible; PriceTracker/1.1)","Accept":"text/html,application/xhtml+xml"}});
      if([301,302,303,307,308].includes(res.status)){
        const location=res.headers.get("location");if(!location)throw new Error("Webshop je vratio neispravno preusmjeravanje.");
        const next=validUrl(new URL(location,current.href).href);if(!next)throw new Error("Preusmjeravanje na nedopuštenu adresu.");current=next;continue;
      }
      break;
    }
    if(!res||[301,302,303,307,308].includes(res.status))throw new Error("Previše preusmjeravanja webshopa.");
    if(!res.ok) throw new Error(`Webshop je vratio HTTP ${res.status}.`);
    if(!(res.headers.get("content-type")||"").toLowerCase().includes("text/html")) throw new Error("URL ne vodi na HTML stranicu proizvoda.");
    const html=(await res.text()).slice(0,2000000);
    return {...extract(html,current.href),url:current.href};
  } finally {clearTimeout(timer);}
}
async function requireKey(req,env){return !!env.API_KEY && req.headers.get("X-API-Key")===env.API_KEY;}
async function snapshot(env,product,parsed){
  const stamp=now();
  if(parsed.price==null){await env.DB.prepare("UPDATE products SET last_checked_at=? WHERE id=?").bind(stamp,product.id).run();return {changed:false,price:null};}
  const previous=product.current_price;
  // Avoid duplicate history points if a manual refresh happens immediately after a scheduled check.
  const latest=await env.DB.prepare("SELECT price,currency,observed_at FROM price_history WHERE product_id=? ORDER BY observed_at DESC LIMIT 1").bind(product.id).first();
  const lastMs=latest?.observed_at?Date.parse(latest.observed_at):0;
  if(!latest || latest.price!==parsed.price || Date.now()-lastMs>=5.5*60*60*1000){
    await env.DB.prepare("INSERT INTO price_history(product_id,price,currency,observed_at) VALUES(?,?,?,?)").bind(product.id,parsed.price,parsed.currency,stamp).run();
  }
  await env.DB.prepare("UPDATE products SET title=?,image_url=?,currency=?,current_price=?,last_checked_at=?,last_campaign_signal=? WHERE id=?")
    .bind(parsed.title||product.title,parsed.image||product.image_url,parsed.currency,parsed.price,stamp,parsed.campaignSignals.join(" | ")||null,product.id).run();
  let changed=false;
  if(previous!=null && parsed.price<previous){const drop=(previous-parsed.price)/previous*100;
    if(drop>=(product.alert_drop_percent||10)||(product.target_price!=null&&parsed.price<=product.target_price)){
      await env.DB.prepare("INSERT INTO events(product_id,event_type,message,created_at) VALUES(?,?,?,?)").bind(product.id,"price_drop",`Cijena je pala s ${previous} na ${parsed.price} ${parsed.currency}.`,stamp).run();changed=true;
    }
  }
  return {changed,price:parsed.price};
}
function decodeSearchHref(raw){try{const u=new URL(raw,"https://duckduckgo.com");if(u.hostname.includes("duckduckgo.com")){const v=u.searchParams.get("uddg");if(v)return decodeURIComponent(v);}return u.href;}catch{return "";}}
function similarity(a,b){
  const clean=s=>String(s||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g," ");
  const A=new Set(clean(a).split(" ").filter(x=>x.length>2)),B=new Set(clean(b).split(" ").filter(x=>x.length>2));
  if(!A.size||!B.size)return 0;
  const numsA=[...clean(a).matchAll(/\b\d+[a-z]*\b/g)].map(x=>x[0]).sort().join("|");
  const numsB=[...clean(b).matchAll(/\b\d+[a-z]*\b/g)].map(x=>x[0]).sort().join("|");
  if(numsA&&numsB&&numsA!==numsB)return 0;
  let n=0;for(const x of A)if(B.has(x))n++;return n/Math.max(A.size,B.size);
}
function trustAssessment(host,html,product){
  const h=host.toLowerCase(), text=stripTags(html).toLowerCase();
  const marketplace=/amazon\.|ebay\.|aliexpress\.|etsy\.|kaufland\.|allegro\./.test(h);
  const signals=[];let score=0;
  if(product.url.startsWith("https://")){score+=1;signals.push("HTTPS veza");}
  if(/contact|kontakt|impressum|o nama|about us/.test(text)){score++;signals.push("Kontakt ili podaci o trgovcu pronađeni");}
  if(/return policy|returns|povrat|reklamacij|warranty|jamstvo|garancij/.test(text)){score++;signals.push("Uvjeti povrata ili jamstva pronađeni");}
  if(/terms and conditions|uvjeti poslovanja|terms of service/.test(text)){score++;signals.push("Uvjeti poslovanja pronađeni");}
  if(marketplace){signals.push("Marketplace: provjeri konkretnog prodavatelja, ne samo platformu.");}
  const seller=product.seller||"Nije izdvojen iz podataka stranice";
  return {score,max:4,level:score>=3?"Više javnih signala":score>=2?"Djelomični signali":"Malo provjerljivih signala",signals,seller,marketplace};
}
async function searchCandidates(query){
  const endpoint="https://html.duckduckgo.com/html/?q="+encodeURIComponent(query);
  const res=await fetch(endpoint,{headers:{"User-Agent":"Mozilla/5.0 (compatible; PriceTracker/1.1)","Accept":"text/html"}});
  if(!res.ok)throw new Error("Besplatni web-pretraživač trenutačno nije dostupan.");
  const html=(await res.text()).slice(0,1200000), found=[];
  for(const m of html.matchAll(/<a\b[^>]*class=["'][^"']*result__a[^"']*["'][^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)){
    const href=decodeSearchHref(decodeHtml(m[1]));const safe=validUrl(href);if(!safe)continue;
    if(/duckduckgo|google\.|bing\.com|youtube\.com|facebook\.com|instagram\.com|pinterest\./i.test(safe.hostname))continue;
    if(!found.some(x=>x.url===safe.href))found.push({url:safe.href,title:stripTags(m[2])});
    if(found.length>=12)break;
  }
  return found;
}
async function findOffers(body){
  const source=validUrl(body.url||"");if(!source)throw new Error("Nedostaje valjan link proizvoda.");
  const original=await fetchProduct(source.href);
  const title=String(body.title||original.title||"").slice(0,220);
  const ids=original.identifiers||{};
  const strong=[ids.gtin,ids.mpn,ids.sku].filter(Boolean);
  const queries=[...strong.map(x=>`"${x}"`),`"${title}" price shop`].filter(Boolean).slice(0,3);
  const results=[];
  for(const q of queries){try{for(const r of await searchCandidates(q))if(!results.some(x=>x.url===r.url))results.push(r);}catch{}}
  const checked=[];
  for(const candidate of results.slice(0,6)){
    try{
      const p=await fetchProduct(candidate.url);if(p.price==null)continue;
      const sameHost=p.host===original.host; if(sameHost)continue;
      const exactId=strong.some(x=>[p.identifiers.gtin,p.identifiers.mpn,p.identifiers.sku].filter(Boolean).some(y=>String(y).toLowerCase()===String(x).toLowerCase()));
      const titleScore=similarity(title,p.title||candidate.title);
      // Strict identity: an exact manufacturer identifier, or a very strong title match.
      if(!exactId && titleScore<0.82)continue;
      if(!p.shippingConfirmed)continue; // Unknown delivery is deliberately not shown as a Croatia offer.
      const htmlText=p.title;
      const trust=trustAssessment(p.host,p.trustText,p);
      checked.push({title:p.title,url:p.url,host:p.host,price:p.price,currency:p.currency,shippingConfirmed:true,shippingEvidence:p.shippingEvidence,
        match:exactId?"Točan identifikator":"Vrlo slično ime proizvoda",matchScore:Math.round((exactId?1:titleScore)*100),seller:p.seller||trust.seller,trust,
        shippingCost:p.shippingCost,shippingCurrency:p.shippingCurrency||p.currency,totalPrice:p.shippingCost!=null&&(!p.shippingCurrency||p.shippingCurrency===p.currency)?p.price+p.shippingCost:null,totalPriceNote:p.shippingCost!=null&&(!p.shippingCurrency||p.shippingCurrency===p.currency)?"Zbroj cijene proizvoda i iznosa dostave iz strukturiranih podataka; dodatne naknade mogu nedostajati.":"Dostava je potvrđena, ali iznos dostave i dodatnih naknada nije pouzdano očitan; ukupna cijena nije izračunata."});
    }catch{}
  }
  checked.sort((a,b)=>(a.totalPrice??Number.POSITIVE_INFINITY)-(b.totalPrice??Number.POSITIVE_INFINITY) || a.price-b.price);
  return {query:title,source:{title:original.title,identifiers:ids},results:checked.slice(0,8),checkedCount:results.length,
    note:"Prikazane su samo ponude s jakim podudaranjem proizvoda i izričitom javnom potvrdom dostave u Hrvatsku. Iznos dostave i dodatne naknade nisu pretpostavljeni. Besplatni pretraživač ne pokriva cijeli internet.",provider:"DuckDuckGo HTML (besplatno, bez API ključa)"};
}
async function backfillWayback(env, productId, productUrl) {
  // Best-effort only: archive snapshots are saved only when a real historical page yields a price.
  try {
    const cdx="https://web.archive.org/cdx/search/cdx?url="+encodeURIComponent(productUrl)+"&output=json&filter=statuscode:200&filter=mimetype:text/html&collapse=timestamp:6&fl=timestamp,original&from=2020&to="+new Date().getUTCFullYear()+"&limit=5";
    const res=await fetch(cdx,{headers:{"User-Agent":"Mozilla/5.0 (compatible; PriceTracker/1.1)"}});
    if(!res.ok)return;
    const rows=await res.json(); if(!Array.isArray(rows)||rows.length<2)return;
    const seen=new Set();
    for(const row of rows.slice(1).slice(-4)){
      const ts=String(row[0]||""); if(!/^\d{14}$/.test(ts))continue;
      const archived=`https://web.archive.org/web/${ts}id_/${productUrl}`;
      const page=await fetch(archived,{headers:{"User-Agent":"Mozilla/5.0 (compatible; PriceTracker/1.1)"}});
      if(!page.ok)continue;
      const html=(await page.text()).slice(0,1800000), parsed=extract(html,productUrl);
      if(parsed.price==null)continue;
      const iso=`${ts.slice(0,4)}-${ts.slice(4,6)}-${ts.slice(6,8)}T${ts.slice(8,10)}:${ts.slice(10,12)}:${ts.slice(12,14)}.000Z`;
      if(seen.has(iso))continue;seen.add(iso);
      await env.DB.prepare("INSERT INTO price_history(product_id,price,currency,observed_at,source) VALUES(?,?,?,?,?)").bind(productId,parsed.price,parsed.currency,iso,"wayback-archive").run();
    }
  } catch { /* Archive access is optional and must never block product tracking. */ }
}
async function api(req,env,ctx){
  const url=new URL(req.url),path=url.pathname;
  if(req.method==="OPTIONS")return new Response(null,{headers:cors});
  if(path==="/api/health"&&req.method==="GET")return json({ok:true,service:"PriceTracker API",time:now()});
  if(!(await requireKey(req,env)))return json({error:"API ključ nije ispravan."},401);
  if(req.method==="GET"&&path==="/api/products") {const {results}=await env.DB.prepare("SELECT * FROM products WHERE active=1 ORDER BY created_at DESC").all();return json(results);}
  if(req.method==="GET"&&path.startsWith("/api/history/")){const id=decodeURIComponent(path.split("/").pop());const {results}=await env.DB.prepare("SELECT price,currency,observed_at,source FROM price_history WHERE product_id=? ORDER BY observed_at ASC").bind(id).all();return json(results);}
  if(req.method==="GET"&&path==="/api/events"){const {results}=await env.DB.prepare("SELECT events.*,products.title FROM events JOIN products ON products.id=events.product_id ORDER BY events.created_at DESC LIMIT 100").all();return json(results);}
  if(req.method==="POST"&&path==="/api/products"){
    const body=await req.json(),safe=validUrl(body.url);if(!safe)return json({error:"Unesi valjan javni HTTP/HTTPS URL."},400);
    const existing=await env.DB.prepare("SELECT id FROM products WHERE url=?").bind(safe.href).first();if(existing)return json({error:"Ovaj proizvod već pratiš."},409);
    let p;try{p=await fetchProduct(safe.href);}catch(e){return json({error:e.message||"Nije moguće dohvatiti proizvod."},422);}
    const id=uid(),stamp=now();await env.DB.prepare(`INSERT INTO products(id,url,title,image_url,currency,current_price,target_price,alert_drop_percent,last_checked_at,created_at,last_campaign_signal) VALUES(?,?,?,?,?,?,?,?,?,?,?)`)
      .bind(id,p.url,p.title||safe.hostname,p.image||null,p.currency,p.price,body.targetPrice?Number(body.targetPrice):null,body.dropPercent?Number(body.dropPercent):10,stamp,stamp,p.campaignSignals.join(" | ")||null).run();
    if(p.price!=null)await env.DB.prepare("INSERT INTO price_history(product_id,price,currency,observed_at) VALUES(?,?,?,?)").bind(id,p.price,p.currency,stamp).run();
    if(ctx?.waitUntil)ctx.waitUntil(backfillWayback(env,id,p.url));
    return json({id,...p},201);
  }
  if(req.method==="POST"&&path==="/api/find") {const body=await req.json();try{return json(await findOffers(body));}catch(e){return json({error:e.message||"Pretraga nije uspjela."},422);}}
  if(req.method==="POST"&&path.startsWith("/api/products/")&&path.endsWith("/refresh")){
    const id=path.split("/")[3],product=await env.DB.prepare("SELECT * FROM products WHERE id=?").bind(id).first();if(!product)return json({error:"Proizvod nije pronađen."},404);
    try{const p=await fetchProduct(product.url);return json({...await snapshot(env,product,p),campaignSignals:p.campaignSignals});}catch(e){return json({error:e.message},422);}
  }
  if(req.method==="PATCH"&&path.startsWith("/api/products/")){
    const id=path.split("/").pop(),body=await req.json();const target=body.targetPrice===""||body.targetPrice==null?null:Number(body.targetPrice);
    if(target!=null&&(!Number.isFinite(target)||target<=0))return json({error:"Ciljna cijena mora biti veća od nule."},400);
    const drop=Math.max(1,Math.min(90,Number(body.dropPercent||10)));
    await env.DB.prepare("UPDATE products SET target_price=?,alert_drop_percent=? WHERE id=?").bind(target,drop,id).run();return json({ok:true});
  }
  if(req.method==="DELETE"&&path.startsWith("/api/products/")){const id=path.split("/").pop();await env.DB.prepare("DELETE FROM products WHERE id=?").bind(id).run();return json({ok:true});}
  return json({error:"Ruta nije pronađena."},404);
}
export default {
  async fetch(req,env,ctx){try{return await api(req,env,ctx);}catch(e){return json({error:"Greška poslužitelja: "+e.message},500);}},
  async scheduled(event,env,ctx){const {results}=await env.DB.prepare("SELECT * FROM products WHERE active=1").all();for(const product of results){try{const p=await fetchProduct(product.url);await snapshot(env,product,p);}catch{await env.DB.prepare("UPDATE products SET last_checked_at=? WHERE id=?").bind(now(),product.id).run();}}},
};
