# Ažuriranje postojeće PriceTracker aplikacije

Ovaj ZIP je nadogradnja tvoje postojeće aplikacije, a ne nova instalacija.

## Prije objave
- Nemoj brisati D1 bazu `price-tracker-db`.
- Nemoj ponovno kreirati tablice i nemoj pokretati `DROP`, `DELETE` ili reset baze.
- Zadrži postojeći `API_KEY` Worker secret i isti API URL u aplikaciji.
- U `worker/wrangler.toml` zadržan je postojeći Worker naziv i postojeći D1 database ID.

## Objavljivanje
1. Na GitHubu otvori postojeći repozitorij `price-tracker`.
2. Zamijeni datoteke sadržajem ovog ZIP-a (najjednostavnije je učitati nove datoteke u odgovarajuće mape i potvrditi commit). Nemoj mijenjati postojeći naziv repozitorija.
3. Pričekaj da GitHub Actions završi objavu GitHub Pages stranice.
4. Objavi Worker izmjene: ako je Cloudflare Worker Builds već povezan s repozitorijem i mapom `worker`, pričekaj automatski deploy. Ako nije, iz mape `worker` pokreni `npx wrangler deploy` uz prijavu na postojeći Cloudflare račun.
5. Ne mijenjaj D1 binding `DB`, njegov ID ni Worker secret `API_KEY`.
6. Na Samsungu ponovno otvori PriceTracker. Ako vidiš staru verziju, zatvori PWA i ponovno je otvori; novi service-worker cache koristi verziju v2.

## Što je novo
- Globalni Finder: besplatna pretraga identičnog proizvoda, s prioritetom GTIN/MPN/SKU identifikatora.
- Prikazuju se samo rezultati s izričitom potvrdom dostave u Hrvatsku. Nepotvrđene trgovine nisu predstavljene kao dostupne.
- Ukupna cijena se računa samo kad su cijena proizvoda i strukturirani iznos dostave poznati u istoj valuti. Nepoznate naknade se ne izmišljaju.
- Prikazani su signali pouzdanosti trgovine i prodavatelj na marketplaceu kad ih stranica objavljuje; to nije jamstvo sigurnosti.
- Pri dodavanju proizvoda pokušava se dohvatiti povijesna cijena iz Internet Archivea. U bazu se sprema samo stvarno očitana cijena iz arhivirane stranice.
- Poboljšano je dohvaćanje cijena, popravljena CORS podrška za uređivanje ciljne cijene i zaštićeni su i GET API endpointi.
- Automatska provjera ostaje svakih 6 sati.

## Ograničenja
Besplatna pretraga nije potpuni indeks svih webshopova. Neki webshopovi blokiraju automatizirani pristup ili cijenu prikazuju tek nakon JavaScripta. Ako dostava u Hrvatsku nije izričito potvrđena na stranici, ponuda neće biti prikazana. Ako dostava ili dodatne naknade nisu poznate, ukupna cijena ostaje neizračunata.
