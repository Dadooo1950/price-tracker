# PriceTracker

Free-first PWA for tracking product prices. The frontend is hosted on GitHub Pages; a Cloudflare Worker and D1 database fetch product pages, store verified price observations, and run scheduled checks.

## Existing installation
This repository is designed to update an existing installation without recreating the D1 database. Keep the existing `worker/wrangler.toml` database name and ID, and keep the existing `API_KEY` secret. No database migration is required for this release; the existing `price_history.source` column is used to distinguish Internet Archive observations.

## Features
- Product URL tracking, price extraction from JSON-LD, Open Graph, common HTML price attributes and selected Amazon server-rendered snippets.
- Price snapshots on first successful read and scheduled checks every 6 hours.
- Price history chart, observed minimum/maximum/average, target-price and percentage-drop alerts.
- Best-effort historical lookup through the public Internet Archive CDX index. Archived points are saved only if a real archived page yields a parseable price; no historical values are invented.
- Global Price Finder using free DuckDuckGo HTML search, exact GTIN/MPN/SKU matching when available, or a conservative title match. Results are shown only when the page explicitly indicates delivery to Croatia.
- Shipping cost is included in the known total only when the product page exposes a structured shipping amount in the same currency. Unknown shipping or extra fees are never guessed.
- Store indicators check for HTTPS, contact/legal information, return/warranty text and terms. These are signals, not a guarantee of legitimacy. Marketplace seller identity is shown separately when exposed by the page.
- Browser notifications while the app is open. True background push is not configured.

## Important limitations
- Shop extraction is best-effort. Amazon, Mall.hr and other stores may block automated requests, require JavaScript, or omit price data from server HTML. In those cases the app will not invent a price.
- Global search is a free search-engine integration, not a complete global product index. It can miss stores or be temporarily blocked. A result must have a strong product match and an explicit Croatia-delivery signal; a store that delivers to Croatia but does not publish that fact on the page may be omitted.
- Delivery confirmation does not mean the shipping price or every additional fee is known. The Finder labels the total as unavailable unless a structured shipping amount is exposed.
- Store legitimacy indicators are not a certification. Check the actual seller, legal entity, return terms, warranty and checkout total before buying.
- Historical prices before tracking are available only when the Internet Archive has an accessible snapshot with an extractable price.
- Follow each shop's terms and robots policy. Free service quotas and third-party search availability can change.

## Deploy
1. Keep the existing D1 database and `API_KEY` secret. Do not run `schema.sql` again or delete/recreate the database for this update.
2. Deploy the Worker from the `worker/` directory with `npx wrangler deploy`, or let the existing Cloudflare Worker Builds integration deploy the changed `worker/src/index.js` using `worker/wrangler.toml`.
3. Publish the updated `public/` directory through the existing GitHub Pages workflow.
4. Open the PWA again. The service-worker cache version has been incremented so the updated frontend can load. Your API URL and API key remain in the browser's local storage.

## Security
- All API routes except `/api/health` require the `X-API-Key` secret, including read-only product, event and history routes.
- Redirects are checked hop by hop before following them; private/local destinations are rejected.
- Never commit or share the `API_KEY` or Cloudflare deployment token.
