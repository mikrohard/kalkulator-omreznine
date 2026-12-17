<img src="assets/icon.svg" width="64" height="64" alt="">

# Kalkulator omrežnine

Primerja omrežnino 2026 in 2027 iz tvojih 15-minutnih meritev, po mesecih in za celo leto, ter sproti preračunava spremembe dogovorjenih moči. Velja za gospodinjstva in mali odjem (uporabniška skupina 0) s 15-minutnimi meritvami.

## Uporaba

Odpri `index.html` v brskalniku. Namestitev in strežnik nista potrebna; mapo lahko objaviš tudi kot statično stran.

- **CSV:** na [mojelektro.si](https://mojelektro.si) odpri merilno mesto, zavihek »15 minutni podatki«, »Izvozi CSV«. Uvoziš lahko več datotek.
- **API Moj elektro:** z žetonom iz svojega profila in številko merilnega mesta preneseš meritve, dogovorjene moči in priključno moč.
- **Brez prenosa moči:** vpišeš jih ročno ali jih kalkulator oceni iz konic.

Meritve in nastavitve ostanejo v brskalniku (localStorage). Žeton se pošlje samo na `api.informatika.si` in se ne shrani.

## Datoteke

| Datoteka | Vsebina |
|---|---|
| `js/omreznina.js` | tarife, urnik blokov, branje CSV, obračun, optimizacija moči |
| `js/mojelektro.js` | odjemalec za API Moj elektro |
| `js/app.js`, `css/style.css` | vmesnik |
| `tests/index.html` | testi, odpreš jih v brskalniku |

Nove tarife dodaš v `TARIFE` in `tarifa()` v `js/omreznina.js`.

## Viri

- [Tarifne postavke 1. 1. 2025 – 28. 2. 2026](https://www.agen-rs.si/documents/10926/32579/Tarifne-postavke-omre%C5%BEnine-za-leto-2025_20251209/53b466f6-736f-4f94-9d4c-abf4c7454021)
- Tarifne postavke od 1. 3. 2026: [Siol](https://siol.net/novice/slovenija/omreznina-v-letu-2027-nove-cene-novi-casovni-bloki-in-kaj-to-pomeni-za-gospodinjstva-708458) in [Varčevanje energije](https://www.varcevanje-energije.si/distribucija-in-cena-elektrike/omreznina-za-prikljucno-moc-obracun-elektrike-po-novem/) (povzemata Uradni list RS 105/25), enotna postavka [Elektro Žibret](https://elektro-zibret.si/blog/omreznina-2027-casovni-bloki-tarife/)
- [Tarifne postavke 2027, Uradni list RS 2392/2026](https://pisrs.si/api/uradni-list/objava/u20262392.pdf)
- [Določitev moči za blok 1 leta 2027, Uradni list RS 2394/2026](https://pisrs.si/api/uradni-list/objava/u20262394.pdf)
- [Urnik 2027, najnižje moči in prehodno obdobje](https://www.agen-rs.si/documents/10926/554036/Sprejeti-akt_20251006/893bdb24-a92b-4596-a044-df93eb81b186), urnik 2026 [Enera](https://www.enera.si/omreznina)
- [Formula za presežno moč](https://www.uro.si/documents/d/guest/primer_izracun_presezne_moci), faktor 1,05 za 2026 in 2027 [Tarifnik](https://tarifnik.si/dogovorjena-obracunska-moc/)
- [Opis API-ja Moj elektro](https://docs.informatika.si/mojelektro/api/)

Izračun je informativen.
