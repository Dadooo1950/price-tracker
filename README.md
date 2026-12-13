# PriceTracker

A free-first PWA for tracking product prices. Static frontend can be hosted on GitHub Pages;
the Cloudflare Worker + D1 backend performs product page fetching, stores snapshots and
runs scheduled checks.

## Important limits
- Historical prices before a product is first tracked are only available if a supported
  source/archive provides them. This app does not fabricate history.
- Product extraction is best-effort using JSON-LD / Open Graph / common metadata. Some
  shops block automated requests, require JavaScript, or prohibit scraping.
- Sale Intelligence reports only explicit campaign/date signals found in accessible page
  metadata or text. It cannot reliably predict an unpublished promotion.
- The included browser alerts work while the app is open. True background push requires
  VAPID push configuration and is intentionally not falsely advertised as enabled.
- Free tiers have quotas and can change. Keep request frequency conservative and comply
  with each shop's terms and robots policy.

## 1. Create Cloudflare resources
1. Create a Cloudflare D1 database named `price-tracker`.
2. Run `worker/schema.sql` against that database.
3. In `worker/wrangler.toml`, replace `YOUR_D1_DATABASE_ID`.
4. Install Wrangler locally (`npm install -g wrangler`) and authenticate (`wrangler login`).
5. From `worker/`, deploy with `wrangler deploy`.

## 2. Configure Worker secrets
Set a strong API key:
```sh
wrangler secret put API_KEY
```
Paste a long random value. The frontend must use the same value in Settings.

## 3. Host frontend
The `public/` directory is a static site. Create a GitHub repository named `price-tracker`,
upload its contents, and enable GitHub Pages from the `main` branch / root.
Set the Worker URL and API key in the app's Settings screen.

## 4. Local testing
Serve `public/` using any static server, e.g. `python -m http.server 8080`.
A service worker requires HTTPS or localhost.

## Features
- Add product by URL; extract title, image and current price where possible.
- Save products and price snapshots in D1.
- Dashboard, tracked products, target price, percentage-drop threshold.
- Price history chart and min/max/current stats.
- Scheduled checks via Cloudflare Cron (default every 6 hours).
- Browser notifications when the app is open and a price alert is detected.
- Campaign signal scanner with evidence text and confidence label.
- CSV export and product deletion.

## Security / operations
- API key protects write endpoints.
- Worker limits fetches to HTTP(S), blocks obvious private/local hostnames, and applies
  conservative timeouts. This is not a full SSRF-proof general-purpose proxy; deploy only
  with the included validation and do not expose an unauthenticated fetch endpoint.
- Never commit API keys.
.
