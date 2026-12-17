/* Računski del kalkulatorja omrežnine (brez DOM-a).
 * Uporabniška skupina 0 (NN, gospodinjstva), prenos + distribucija skupaj, zneski brez DDV.
 * Viri so navedeni v README.md. */
(function (root) {
  'use strict';

  const DDV = 0.22;
  const r5 = x => Math.round(x * 1e5) / 1e5;

  /* ---------- tarifne postavke ---------- */
  // moc: EUR/kW/mesec, energija: EUR/kWh, et: enotna postavka za letno netiranje, fex: faktor presežne moči
  const TARIFE = {
    // 1. 1. 2025 – 28. 2. 2026; blok 1 je pozimi 2025/26 obračunan 50 %
    A: { moc: [1.71126, 0.91224, 0.16297, 0.00407, 0], energija: [0.01998, 0.01833, 0.01809, 0.01855, 0.01873], et: 0.01856, fex: 1.05 },
    // 1. 3. – 31. 12. 2026; blok 1 novembra in decembra 70 % od 3,82301
    B: { moc: [2.67611, 1.0923, 0.28902, 0.02436, 0.00245], energija: [0.02217, 0.01998, 0.01717, 0.01805, 0.01299], et: 0.01864, fex: 1.05 },
    // januar–oktober 2027; blok 1 januarja in februarja 70 % od 3,23942
    C: { moc: [2.26759, 1.86803, 0.68853, 0.17385, 0.00544], energija: [0.02174, 0.02114, 0.01969, 0.01626, 0.01886], et: 0.01907, fex: 1.05 },
    // november in december 2027; blok 1 90 %
    D: { moc: [2.91547, 1.86803, 0.68853, 0.17385, 0.00544], energija: [0.02174, 0.02114, 0.01969, 0.01626, 0.01886], et: 0.01907, fex: 1.05 },
  };
  // mesec: 1–12
  function tarifa(leto, mesec) {
    if (leto === 2026) return mesec <= 2 ? TARIFE.A : TARIFE.B;
    return mesec >= 11 ? TARIFE.D : TARIFE.C;
  }

  /* ---------- koledar in časovni bloki ---------- */
  const visjaSezona = mesec => mesec >= 11 || mesec <= 2;

  function velikaNoc(y) { // nedelja, [mesec, dan]
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = b >> 2, e = b % 4;
    const g = Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
    const l = (32 + 2 * e + 2 * (c >> 2) - h - c % 4) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const n = h + l - 7 * m + 114;
    return [Math.floor(n / 31), n % 31 + 1];
  }
  const STALNI = new Set(['1-1', '1-2', '2-8', '4-27', '5-1', '5-2', '6-25', '8-15', '10-31', '11-1', '12-25', '12-26']);
  const predpomnilnik = new Map();
  function prostDan(y, m, d) {
    const kljuc = y * 10000 + m * 100 + d;
    let v = predpomnilnik.get(kljuc);
    if (v === undefined) {
      const dan = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
      const [vm, vd] = velikaNoc(y);
      const pon = new Date(Date.UTC(y, vm - 1, vd + 1));
      v = dan === 0 || dan === 6 || STALNI.has(m + '-' + d) || (pon.getUTCMonth() + 1 === m && pon.getUTCDate() === d);
      predpomnilnik.set(kljuc, v);
    }
    return v;
  }

  // [delavnik višja, delavnik nižja, prost dan višja, prost dan nižja], po urah
  const po = (...p) => p.flatMap(([n, b]) => Array(n).fill(b));
  const URNIK = {
    2026: [
      po([6, 3], [1, 2], [7, 1], [2, 2], [4, 1], [2, 2], [2, 3]),
      po([6, 4], [1, 3], [7, 2], [2, 3], [4, 2], [2, 3], [2, 4]),
      po([6, 4], [1, 3], [7, 2], [2, 3], [4, 2], [2, 3], [2, 4]),
      po([6, 5], [1, 4], [7, 3], [2, 4], [4, 3], [2, 4], [2, 5]),
    ],
    2027: [
      po([6, 3], [6, 1], [5, 2], [3, 1], [2, 2], [2, 3]),
      po([6, 5], [6, 3], [5, 4], [5, 3], [2, 5]),
      po([6, 4], [6, 3], [5, 4], [5, 3], [2, 4]),
      po([6, 5], [6, 4], [5, 5], [5, 4], [2, 5]),
    ],
  };
  function blok(leto, y, m, d, h) {
    return URNIK[leto][(prostDan(y, m, d) ? 2 : 0) + (visjaSezona(m) ? 0 : 1)][h];
  }
  // bloki, ki v sezoni nastopijo in se zanje plača moč
  function blokiMeseca(leto, mesec) {
    if (visjaSezona(mesec)) return [1, 2, 3, 4];
    return leto === 2026 ? [2, 3, 4, 5] : [3, 4, 5];
  }

  /* ---------- meritve ----------
   * Map: ključ = minute začetka intervala (lokalni čas, štet kot UTC) * 2 + ponovitev (ura ob premiku na zimski čas)
   *      vrednost = [prevzem kWh, oddaja kWh] */
  function celica(vrstica, locilo) {
    const iz = []; let s = '', q = false;
    for (let i = 0; i < vrstica.length; i++) {
      const c = vrstica[i];
      if (c === '"') q = !q;
      else if (c === locilo && !q) { iz.push(s.trim()); s = ''; } else s += c;
    }
    iz.push(s.trim());
    return iz;
  }
  function stevilo(s) {
    if (s == null) return NaN;
    s = String(s).replace(/[\s ]/g, '');
    if (!s) return NaN;
    const v = s.lastIndexOf(','), p = s.lastIndexOf('.');
    if (v >= 0 && p >= 0) s = v > p ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    else s = s.replace(',', '.');
    return Number(s);
  }
  function zadnjaNedelja(y, m) { const d = new Date(Date.UTC(y, m, 0)); return d.getUTCDate() - d.getUTCDay(); }
  function utcVLokalni(ms) { // UTC -> slovenski čas
    const y = new Date(ms).getUTCFullYear();
    const od = Date.UTC(y, 2, zadnjaNedelja(y, 3), 1), do_ = Date.UTC(y, 9, zadnjaNedelja(y, 10), 1);
    return ms + (ms >= od && ms < do_ ? 2 : 1) * 3600e3;
  }
  // vrne minute lokalnega časa
  function cas(s) {
    let m = /(\d{4})-(\d{1,2})-(\d{1,2})[T ]+(\d{1,2}):(\d{2})/.exec(s);
    let ms;
    if (m) {
      ms = Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5]);
      if (/\d\s*Z$|[+-]00:?00$/.test(s)) ms = utcVLokalni(ms);
    } else {
      m = /(\d{1,2})[./]\s?(\d{1,2})[./]\s?(\d{4})[ T,]+(\d{1,2})[:.](\d{2})/.exec(s);
      if (!m) return NaN;
      ms = Date.UTC(+m[3], m[2] - 1, +m[1], +m[4], +m[5]);
    }
    return ms / 60000;
  }
  // vrstice: [čas, prevzem, oddaja] v vrstnem redu zapisa; označbe so konec intervala, razen če podatki tečejo od 00:00 do 23:45
  function zlozi(vrstice, konec) {
    if (konec === undefined) {
      let min = Infinity, max = -Infinity;
      for (const [t] of vrstice) { if (t < min) min = t; if (t > max) max = t; }
      konec = !(min % 1440 === 0 && max % 1440 === 1425);
    }
    const iz = new Map();
    for (const [t, a, b] of vrstice) {
      const k = (t - (konec ? 15 : 0)) * 2;
      iz.set(iz.has(k) ? k + 1 : k, [a, b]);
    }
    return iz;
  }
  function beriCSV(besedilo) {
    const L = besedilo.replace(/^﻿/, '').split(/\r?\n/).filter(v => v.trim());
    const g = L.findIndex(v => /asovna|timestamp/i.test(v));
    if (g < 0) throw new Error('Ne najdem stolpca »Časovna značka«. Izvozi zavihek »15 minutni podatki«.');
    const stej = z => L[g].split(z).length;
    const locilo = [';', '\t', ','].sort((x, y) => stej(y) - stej(x))[0];
    const H = celica(L[g], locilo), najdi = re => H.findIndex(h => re.test(h));
    const it = najdi(/asovna|timestamp/i);
    let ia = najdi(/energija\s*A\s*\+/i), ib = najdi(/energija\s*A\s*[-−–]/i), f = 1;
    if (ia < 0) { ia = najdi(/^P\s*\+|prejeta delovna mo/i); ib = najdi(/^P\s*[-−–]|oddana delovna mo/i); f = 0.25; }
    if (ia < 0) throw new Error('Ne najdem stolpca »Energija A+«. Izvozi zavihek »15 minutni podatki«.');
    const im = najdi(/merilno mesto|merilna to|gsrn|eimm/i), mesta = new Set(), vr = [];
    for (let i = g + 1; i < L.length; i++) {
      const c = celica(L[i], locilo), t = cas(c[it] || ''), a = stevilo(c[ia]);
      if (!isFinite(t) || !isFinite(a)) continue;
      if (im >= 0 && c[im]) mesta.add(c[im]);
      const b = ib >= 0 ? stevilo(c[ib]) : 0;
      vr.push([t, a * f, (isFinite(b) ? b : 0) * f]);
    }
    if (mesta.size > 1) throw new Error('Datoteka vsebuje več merilnih mest. Izvozi vsako posebej.');
    if (vr.length < 2) throw new Error('V datoteki ni 15-minutnih meritev.');
    vr15(vr);
    return zlozi(vr);
  }
  function vr15(vr) { // prepreči uvoz urnih ali dnevnih podatkov
    let n = 0, d15 = 0;
    for (let i = 1; i < Math.min(vr.length, 400); i++) { n++; if (Math.abs(vr[i][0] - vr[i - 1][0]) === 15) d15++; }
    if (d15 < n * 0.5) throw new Error('Podatki niso 15-minutni. Na portalu izberi zavihek »15 minutni podatki«.');
  }

  /* ---------- združevanje po mesecih in blokih ---------- */
  const dniVMesecu = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  function zdruzi(meritve, leto) {
    const M = new Map();
    for (const [k, [a, b]] of meritve) {
      const d = new Date((k >> 1) * 60000), y = d.getUTCFullYear(), m = d.getUTCMonth() + 1;
      const ym = y * 100 + m;
      let o = M.get(ym);
      if (!o) M.set(ym, o = { y, m, n: 0, prevzem: 0, oddaja: 0, kwh: [0, 0, 0, 0, 0], kw: [[], [], [], [], []] });
      const bl = blok(leto, y, m, d.getUTCDate(), d.getUTCHours()) - 1;
      o.n++; o.prevzem += a; o.oddaja += b; o.kwh[bl] += a; o.kw[bl].push(a * 4);
    }
    for (const o of M.values()) {
      o.pokritost = Math.min(1, o.n / (dniVMesecu(o.y, o.m) * 96));
      o.kum = o.kw.map(v => { // vsote za hiter izračun presežne moči
        v.sort((x, y) => y - x);
        const s1 = [0], s2 = [0];
        for (let i = 0; i < v.length; i++) { s1.push(s1[i] + v[i]); s2.push(s2[i] + v[i] * v[i]); }
        return [s1, s2];
      });
    }
    return M;
  }
  function presezek(o, b, C) { // b: 1–5 → {n, kw}
    const v = o.kw[b - 1];
    let lo = 0, hi = v.length;
    const meja = C + 1e-9;
    while (lo < hi) { const s = (lo + hi) >> 1; if (v[s] > meja) lo = s + 1; else hi = s; }
    if (!lo) return { n: 0, kw: 0 };
    const [s1, s2] = o.kum[b - 1];
    return { n: lo, kw: Math.sqrt(Math.max(0, s2[lo] - 2 * C * s1[lo] + lo * C * C)) };
  }

  /* ---------- obračun meseca ----------
   * n: {leto, moci[5], presezna, prikljucna, netDelez}; netDelez = delež prevzema, ki se plača pri letnem netiranju */
  function obracun(o, n) {
    const T = tarifa(n.leto, o.m), iz = { m: o.m, moc: 0, presezna: 0, energija: 0, bloki: [] };
    const placani = blokiMeseca(n.leto, o.m);
    for (let b = 1; b <= 5; b++) {
      const placa = placani.includes(b), C = n.moci[b - 1];
      const v = { b, placa, kwh: o.kwh[b - 1], kw: placa ? C : 0, konica: o.kw[b - 1][0] || 0, moc: 0, energija: 0, n: 0, kwEx: 0, presezna: 0 };
      if (placa) {
        v.moc = C * T.moc[b - 1];
        const p = presezek(o, b, C);
        v.n = p.n; v.kwEx = Math.min(p.kw, Math.max(0, n.prikljucna - C));
        if (n.presezna) v.presezna = v.kwEx * T.moc[b - 1] * T.fex;
      }
      v.energija = n.netDelez == null ? v.kwh * T.energija[b - 1] : v.kwh * n.netDelez * T.et;
      iz.moc += v.moc; iz.presezna += v.presezna; iz.energija += v.energija;
      iz.bloki.push(v);
    }
    iz.skupaj = iz.moc + iz.presezna + iz.energija;
    return iz;
  }

  /* ---------- dogovorjene moči ---------- */
  const gor1 = x => Math.ceil(x * 10 - 1e-6) / 10, na1 = x => Math.round(x * 10) / 10;
  function najmanjsaMoc(faze, prikljucna) {
    if (prikljucna > 43) return gor1(Math.max(8.6, prikljucna * 0.15));
    return faze === 1 ? gor1(Math.max(1.8, prikljucna * 0.31)) : gor1(Math.max(2.8, prikljucna * 0.2));
  }
  // povprečje petih najvišjih konic bloka v obdobju oktober (leto-2) – september (leto-1)
  function mociIzMeritev(meritve, leto, faze, prikljucna) {
    const od = Date.UTC(leto - 2, 9, 1) / 60000, do_ = Date.UTC(leto - 1, 9, 1) / 60000;
    const izracun = vse => {
      const top = [[], [], [], [], []]; let n = 0;
      for (const [k, [a]] of meritve) {
        const t = k >> 1;
        if (!vse && (t < od || t >= do_)) continue;
        n++;
        const d = new Date(t * 60000), y = d.getUTCFullYear(), m = d.getUTCMonth() + 1, dan = d.getUTCDate(), h = d.getUTCHours();
        const b = blok(leto, y, m, dan, h);
        // 56.d člen: za blok 1 leta 2027 ne štejejo konice med 6. in 7. uro v zimi 2025/26
        if (leto === 2027 && b === 1 && h === 6 && t < Date.UTC(2026, 2, 1) / 60000) continue;
        const v = top[b - 1];
        if (v.length < 5 || a > v[4]) { v.push(a); v.sort((x, z) => z - x); if (v.length > 5) v.pop(); }
      }
      return { top, n };
    };
    let obdobje = true, r = izracun(false);
    if (r.n < 96 * 30) { r = izracun(true); obdobje = false; }
    let prej = najmanjsaMoc(faze, prikljucna);
    const moci = r.top.map(v => {
      const p = v.length ? v.reduce((x, y) => x + y, 0) / v.length * 4 : 0;
      return prej = Math.min(prikljucna, Math.max(prej, na1(p)));
    });
    return { moci, pokritost: Math.min(1, r.n / (365 * 96)), obdobje };
  }
  function preveriMoci(moci, faze, prikljucna) {
    const min = najmanjsaMoc(faze, prikljucna);
    if (moci.some(x => !isFinite(x))) return 'Vpiši moč za vseh pet blokov.';
    if (moci[0] < min - 1e-9) return `Moč v bloku 1 je pod najnižjo dovoljeno (${String(min).replace('.', ',')} kW).`;
    for (let i = 1; i < 5; i++) if (moci[i] < moci[i - 1] - 1e-9) return `Moč v bloku ${i + 1} ne sme biti nižja kot v bloku ${i}.`;
    if (moci[4] > prikljucna + 1e-9) return `Moč presega priključno moč (${String(prikljucna).replace('.', ',')} kW).`;
    return '';
  }
  /* Najcenejša nastavitev po tarifah 2027 ob upoštevanju presežne moči: dinamično programiranje po korakih 0,1 kW
   * s pogojem, da moči po blokih ne padajo. */
  function optimiraj(meseci, faze, prikljucna) {
    const od = Math.round(najmanjsaMoc(faze, prikljucna) * 10), N = Math.max(1, Math.round(prikljucna * 10) - od + 1);
    let naj = null; const sled = [];
    for (let b = 1; b <= 5; b++) {
      const cena = new Float64Array(N);
      for (let i = 0; i < N; i++) {
        const C = (od + i) / 10;
        for (const o of meseci) {
          if (!blokiMeseca(2027, o.m).includes(b)) continue;
          const T = tarifa(2027, o.m);
          cena[i] += T.moc[b - 1] * (C + T.fex * Math.min(presezek(o, b, C).kw, Math.max(0, prikljucna - C)));
        }
        cena[i] += i * 1e-9; // ob enaki ceni nižja moč
      }
      const nov = new Float64Array(N), iz = new Int32Array(N);
      let mi = 0;
      for (let i = 0; i < N; i++) {
        if (naj && naj[i] < naj[mi]) mi = i;
        nov[i] = cena[i] + (naj ? naj[mi] : 0); iz[i] = mi;
      }
      naj = nov; sled.push(iz);
    }
    let i = 0;
    for (let j = 1; j < N; j++) if (naj[j] < naj[i]) i = j;
    const moci = [];
    for (let b = 4; b >= 0; b--) { moci[b] = (od + i) / 10; i = sled[b][i]; }
    return moci;
  }

  /* ---------- izmišljen primer: hiša s toplotno črpalko ---------- */
  function primer() {
    let s = 20260101; const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647;
    const M = new Map(), zac = Date.UTC(2025, 9, 1) / 60000, kon = Date.UTC(2026, 11, 1) / 60000;
    const ogrevanje = [1, 0.85, 0.55, 0.25, 0.05, 0, 0, 0, 0.05, 0.3, 0.65, 0.95];
    let kuha = 0, pere = 0, voda = 0, hlad = 1;
    for (let t = zac; t < kon; t += 15) {
      const d = new Date(t * 60000), m = d.getUTCMonth(), h = d.getUTCHours() + d.getUTCMinutes() / 60;
      const prost = prostDan(d.getUTCFullYear(), m + 1, d.getUTCDate());
      if (h === 0) { hlad = 0.7 + 0.6 * rnd(); kuha = 16.5 + rnd() * 2; pere = rnd() < 0.45 ? (prost ? 9 + rnd() * 5 : 18 + rnd() * 3) : -9; voda = 12.5 + rnd(); }
      let p = 0.16 + 0.12 * rnd();
      if (h >= 6 && h < 8) p += 0.35 + (rnd() < 0.25 ? 1.2 * rnd() : 0);
      if (h >= 16 && h < 23) p += 0.35 + 0.2 * rnd();
      if (prost && h >= 9 && h < 16) p += 0.3 * rnd();
      if (h >= kuha && h < kuha + 0.9) p += 1.1 + 1.5 * rnd();
      if (prost && h >= 11.5 && h < 12.75) p += 0.8 + 1.5 * rnd();
      if (h >= pere && h < pere + 1.5) p += 0.5 + 0.9 * rnd();
      if (h >= voda && h < voda + 1) p += 1.3;
      p += ogrevanje[m] * hlad * (h >= 5 && h < 9 ? 1.5 : h >= 22 || h < 5 ? 0.75 : 0.9) * (0.6 + 0.8 * rnd());
      M.set(t * 2, [Math.round(p * 250) / 1000, 0]);
    }
    return M;
  }

  root.Omreznina = { DDV, TARIFE, tarifa, URNIK, blok, blokiMeseca, visjaSezona, prostDan, beriCSV, zlozi, cas, stevilo, zdruzi, presezek, obracun, najmanjsaMoc, mociIzMeritev, preveriMoci, optimiraj, primer, r5 };
})(typeof self !== 'undefined' ? self : this);
