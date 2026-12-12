# Pokretanje PriceTrackera (HR)

1. Napravi novi GitHub repo `price-tracker`.
2. Uploadaj sadržaj ovog ZIP-a u root repozitorija.
3. U GitHubu otvori Settings → Pages i postavi Source na GitHub Actions.
4. U Cloudflareu napravi D1 bazu `price-tracker`, pokreni `worker/schema.sql`.
5. Uredi `worker/wrangler.toml` i upiši D1 database ID.
6. U terminalu unutar `worker/`: `wrangler secret put API_KEY`, zatim `wrangler deploy`.
7. U aplikaciji otvori ⚙ Postavke i upiši Worker URL i isti API ključ.
8. Instaliraj aplikaciju iz Chrome izbornika → Add to Home screen / Install app.

Napomena: bez tvojeg Cloudflare računa i GitHuba ne mogu samostalno objaviti aplikaciju ni kreirati bazu.
