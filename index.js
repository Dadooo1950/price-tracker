const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,DELETE,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-API-Key",
};

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...cors },
  });

const now = () => new Date().toISOString();
const uid = () => crypto.randomUUID();

function validUrl(raw) {
  let u;
  try { u = new URL(raw); } catch { return null; }
  if (!["http:", "https:"].includes(u.protocol)) return null;
  const host = u.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".local") ||
      /^127\./.test(host) || /^10\./.test(host) ||
      /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host === "0.0.0.0" || host === "::1") return null;
  return u;
}

function decodeHtml(s = "") {
  return s.replace(/&amp;/g, "&").replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'").replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">").replace(/&nbsp;/g, " ");
}
function stripTags(s = "") { return decodeHtml(s.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim(); }

function parsePrice(value) {
  if (value == null) return null;
  const s = String(value).replace(/\s/g, "").replace(/[^\d,.-]/g, "");
  if (!s) return null;
  let normalized = s;
  if (s.includes(",") && s.includes(".")) {
    normalized = s.lastIndexOf(",") > s.lastIndexOf(".")
      ? s.replace(/\./g, "").replace(",", ".")
      : s.replace(/,/g, "");
  } else if (s.includes(",")) {
    normalized = s.replace(",", ".");
  }
  const n = Number(normalized);
  return Number.isFinite(n) && n > 0 && n < 100000000 ? n : null;
}

function extract(html, url) {
  const meta = (key, attr = "property") => {
    const re = new RegExp(`<meta[^>]+${attr}=["']${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["'][^>]+content=["']([^"']+)["'][^>]*>`, "i");
    const a = html.match(re);
    if (a) return decodeHtml(a[1]);
    const re2 = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+${attr}=["']${key}["'][^>]*>`, "i");
    return decodeHtml(html.match(re2)?.[1] || "");
  };

  let title = meta("og:title") || meta("twitter:title", "name");
  let image = meta("og:image") || meta("twitter:image", "name");
  let price = parsePrice(meta("product:price:amount") || meta("og:price:amount"));
  let currency = (meta("product:price:currency") || meta("og:price:currency") || "EUR").toUpperCase();

  const scripts = [...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  function walk(x) {
    if (!x || typeof x !== "object") return;
    if (Array.isArray(x)) { x.forEach(walk); return; }
    const types = [].concat(x["@type"] || []);
    if (types.some(t => /Product/i.test(t))) {
      title ||= x.name || "";
      image ||= Array.isArray(x.image) ? x.image[0] : x.image || "";
      const offers = Array.isArray(x.offers) ? x.offers[0] : x.offers;
      if (offers) {
        price ??= parsePrice(offers.price || offers.lowPrice);
        currency = (offers.priceCurrency || currency).toUpperCase();
      }
    }
    Object.values(x).forEach(walk);
  }
  for (const m of scripts) {
    try { walk(JSON.parse(m[1])); } catch {}
  }

  if (!title) {
    const t = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    title = stripTags(t?.[1] || new URL(url).hostname);
  }
  if (image) {
    try { image = new URL(image, url).href; } catch { image = ""; }
  }

  const campaignMatches = [];
  const patterns = [
    /(?:valid|vrijedi|važi|gültig|validity)[^<]{0,100}(?:until|do|do\s|bis)[^<]{0,50}/ig,
    /(?:sale|akcija|popust|promotion|promo|campaign)[^<]{0,120}/ig,
    /(?:starts?|počinje|beginnt)[^<]{0,100}/ig,
  ];
  for (const p of patterns) {
    for (const m of html.matchAll(p)) campaignMatches.push(stripTags(m[0]).slice(0, 180));
  }
  const uniqueSignals = [...new Set(campaignMatches)].slice(0, 5);
  return { title: stripTags(title).slice(0, 250), image, price, currency, campaignSignals: uniqueSignals };
}

async function fetchProduct(url) {
  const safe = validUrl(url);
  if (!safe) throw new Error("URL nije valjan ili nije dopušten.");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(safe.href, {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; PriceTracker/1.0; +price-monitor)",
        "Accept": "text/html,application/xhtml+xml",
      },
    });
    if (!res.ok) throw new Error(`Webshop je vratio HTTP ${res.status}.`);
    const type = res.headers.get("content-type") || "";
    if (!type.includes("text/html")) throw new Error("URL ne vodi na HTML stranicu proizvoda.");
    const html = (await res.text()).slice(0, 2_000_000);
    return extract(html, safe.href);
  } finally { clearTimeout(timer); }
}

async function requireKey(req, env) {
  if (!env.API_KEY) return false;
  return req.headers.get("X-API-Key") === env.API_KEY;
}

async function snapshot(env, product, parsed) {
  if (parsed.price == null) {
    await env.DB.prepare("UPDATE products SET last_checked_at=? WHERE id=?")
      .bind(now(), product.id).run();
    return { changed: false, price: null };
  }
  const previous = product.current_price;
  await env.DB.prepare(
    "INSERT INTO price_history(product_id,price,currency,observed_at) VALUES(?,?,?,?)"
  ).bind(product.id, parsed.price, parsed.currency, now()).run();

  await env.DB.prepare(
    "UPDATE products SET title=?,image_url=?,currency=?,current_price=?,last_checked_at=?,last_campaign_signal=? WHERE id=?"
  ).bind(parsed.title || product.title, parsed.image || product.image_url, parsed.currency,
    parsed.price, now(), parsed.campaignSignals.join(" | ") || null, product.id).run();

  let changed = false;
  if (previous != null && parsed.price < previous) {
    const drop = ((previous - parsed.price) / previous) * 100;
    if (drop >= (product.alert_drop_percent || 10) ||
        (product.target_price != null && parsed.price <= product.target_price)) {
      const msg = `Cijena je pala s ${previous} na ${parsed.price} ${parsed.currency}.`;
      await env.DB.prepare(
        "INSERT INTO events(product_id,event_type,message,created_at) VALUES(?,?,?,?)"
      ).bind(product.id, "price_drop", msg, now()).run();
      changed = true;
    }
  }
  return { changed, price: parsed.price };
}

async function api(req, env, ctx) {
  const url = new URL(req.url);
  const path = url.pathname;

  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (path === "/api/health") return json({ ok: true, service: "PriceTracker API", time: now() });

  if (req.method === "GET" && path === "/api/products") {
    const { results } = await env.DB.prepare("SELECT * FROM products WHERE active=1 ORDER BY created_at DESC").all();
    return json(results);
  }

  if (req.method === "GET" && path.startsWith("/api/history/")) {
    const id = decodeURIComponent(path.split("/").pop());
    const { results } = await env.DB.prepare(
      "SELECT price,currency,observed_at FROM price_history WHERE product_id=? ORDER BY observed_at ASC"
    ).bind(id).all();
    return json(results);
  }

  if (req.method === "GET" && path === "/api/events") {
    const { results } = await env.DB.prepare(
      "SELECT events.*,products.title FROM events JOIN products ON products.id=events.product_id ORDER BY events.created_at DESC LIMIT 100"
    ).all();
    return json(results);
  }

  if (req.method === "POST" && path === "/api/products") {
    if (!(await requireKey(req, env))) return json({ error: "API ključ nije ispravan." }, 401);
    const body = await req.json();
    const safe = validUrl(body.url);
    if (!safe) return json({ error: "Unesi valjan javni HTTP/HTTPS URL." }, 400);
    const existing = await env.DB.prepare("SELECT id FROM products WHERE url=?").bind(safe.href).first();
    if (existing) return json({ error: "Ovaj proizvod već pratiš." }, 409);
    let parsed;
    try { parsed = await fetchProduct(safe.href); }
    catch (e) { return json({ error: e.message || "Nije moguće dohvatiti proizvod." }, 422); }
    const id = uid();
    await env.DB.prepare(
      `INSERT INTO products(id,url,title,image_url,currency,current_price,target_price,alert_drop_percent,last_checked_at,created_at,last_campaign_signal)
       VALUES(?,?,?,?,?,?,?,?,?,?,?)`
    ).bind(id, safe.href, parsed.title || safe.hostname, parsed.image || null, parsed.currency,
      parsed.price, body.targetPrice ? Number(body.targetPrice) : null,
      body.dropPercent ? Number(body.dropPercent) : 10, now(), now(),
      parsed.campaignSignals.join(" | ") || null).run();
    if (parsed.price != null) {
      await env.DB.prepare(
        "INSERT INTO price_history(product_id,price,currency,observed_at) VALUES(?,?,?,?)"
      ).bind(id, parsed.price, parsed.currency, now()).run();
    }
    return json({ id, ...parsed, url: safe.href }, 201);
  }

  if (req.method === "POST" && path.startsWith("/api/products/") && path.endsWith("/refresh")) {
    if (!(await requireKey(req, env))) return json({ error: "API ključ nije ispravan." }, 401);
    const id = path.split("/")[3];
    const product = await env.DB.prepare("SELECT * FROM products WHERE id=?").bind(id).first();
    if (!product) return json({ error: "Proizvod nije pronađen." }, 404);
    try {
      const parsed = await fetchProduct(product.url);
      const result = await snapshot(env, product, parsed);
      return json({ ...result, campaignSignals: parsed.campaignSignals });
    } catch (e) { return json({ error: e.message }, 422); }
  }

  if (req.method === "PATCH" && path.startsWith("/api/products/")) {
    if (!(await requireKey(req, env))) return json({ error: "API ključ nije ispravan." }, 401);
    const id = path.split("/").pop();
    const body = await req.json();
    const target = body.targetPrice === "" || body.targetPrice == null ? null : Number(body.targetPrice);
    const drop = Math.max(1, Math.min(90, Number(body.dropPercent || 10)));
    await env.DB.prepare("UPDATE products SET target_price=?,alert_drop_percent=? WHERE id=?")
      .bind(target, drop, id).run();
    return json({ ok: true });
  }

  if (req.method === "DELETE" && path.startsWith("/api/products/")) {
    if (!(await requireKey(req, env))) return json({ error: "API ključ nije ispravan." }, 401);
    const id = path.split("/").pop();
    await env.DB.prepare("DELETE FROM products WHERE id=?").bind(id).run();
    return json({ ok: true });
  }

  return json({ error: "Ruta nije pronađena." }, 404);
}

export default {
  async fetch(req, env, ctx) {
    try { return await api(req, env, ctx); }
    catch (e) { return json({ error: "Greška poslužitelja: " + e.message }, 500); }
  },
  async scheduled(event, env, ctx) {
    const { results } = await env.DB.prepare("SELECT * FROM products WHERE active=1").all();
    for (const product of results) {
      try {
        const parsed = await fetchProduct(product.url);
        await snapshot(env, product, parsed);
      } catch (e) {
        await env.DB.prepare("UPDATE products SET last_checked_at=? WHERE id=?")
          .bind(now(), product.id).run();
      }
    }
  },
};
