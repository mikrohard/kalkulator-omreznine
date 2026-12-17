/* Odjemalec za API Moj elektro (https://docs.informatika.si/mojelektro/api/).
 * API dovoljuje klice neposredno iz brskalnika. Žeton gre samo v glavi X-API-TOKEN in se nikamor ne shrani. */
(function (root) {
  'use strict';
  const OSNOVA = 'https://api.informatika.si/mojelektro/v1';
  const PREVZEM = '32.0.2.4.1.2.12.0.0.0.0.0.0.0.0.3.72.0', ODDAJA = '32.0.2.4.19.2.12.0.0.0.0.0.0.0.0.3.72.0';
  const O = root.Omreznina;
  const pocakaj = ms => new Promise(r => setTimeout(r, ms));

  async function klic(zeton, pot) {
    await pocakaj(260); // omejitev API-ja: 5 klicev na sekundo
    let r;
    try { r = await fetch(OSNOVA + pot, { headers: { 'X-API-TOKEN': zeton, Accept: 'application/json' }, credentials: 'omit', referrerPolicy: 'no-referrer' }); }
    catch { throw new Error('Moj elektro ni dosegljiv. Preveri povezavo in poskusi znova.'); }
    if (r.status === 401 || r.status === 403) throw new Error('Moj elektro je zavrnil dostop. Preveri žeton in številko merilnega mesta.');
    if (r.status === 404) throw new Error('Moj elektro tega merilnega mesta ne najde.');
    if (!r.ok) throw new Error(`Moj elektro je vrnil napako ${r.status}. Poskusi pozneje.`);
    return r.json();
  }
  // prva vrednost s tem ključem kjerkoli v odgovoru
  function najdi(o, kljuc) {
    if (!o || typeof o !== 'object') return undefined;
    if (o[kljuc] != null && typeof o[kljuc] !== 'object') return o[kljuc];
    for (const v of Object.values(o)) { const r = najdi(v, kljuc); if (r !== undefined) return r; }
    return undefined;
  }
  // dogovorjene moči, ki veljajo na dan (LLLL-MM-DD); ob več zapisih zadnji začetek
  function mociNaDan(seznam, dan) {
    const v = (seznam || []).filter(x => x.veljavnost !== false && String(x.datumOd || '').slice(0, 10) <= dan && (!x.datumDo || String(x.datumDo).slice(0, 10) >= dan))
      .sort((a, b) => String(b.datumOd).localeCompare(String(a.datumOd)))[0];
    if (!v) return null;
    const moci = [1, 2, 3, 4, 5].map(i => O.stevilo(v['casovniBlok' + i]));
    if (!isFinite(moci[4])) moci[4] = moci[3];
    return moci.every(isFinite) ? { moci, sam: v.nacinDolocitve === 'UPORABNIK' } : null;
  }
  async function merilnoMesto(zeton, id, danes) {
    const mm = await klic(zeton, '/merilno-mesto/' + encodeURIComponent(id));
    const tocke = (mm.merilneTocke || []).filter(t => t.gsrn).sort((a, b) => (b.vrsta === 'OMTO') - (a.vrsta === 'OMTO'));
    let seznam = null;
    for (const t of tocke) {
      const mt = await klic(zeton, '/merilna-tocka/' + encodeURIComponent(t.gsrn));
      if (mt.dogovorjeneMoci && mt.dogovorjeneMoci.length) { seznam = mt.dogovorjeneMoci; break; }
    }
    return {
      faze: Number(najdi(mm, 'steviloFaz')) || null,
      prikljucna: O.stevilo(najdi(mm, 'prikljucnaMoc')) || null,
      m2026: mociNaDan(seznam, danes < '2026-12-31' ? danes : '2026-12-31') || mociNaDan(seznam, '2026-12-31'),
      m2027: mociNaDan(seznam, danes > '2027-01-31' ? danes : '2027-01-31'),
    };
  }
  async function meritve(zeton, id, od, do_, napredek) { // datuma LLLL-MM-DD
    const iz = new Map(), dan = 864e5, kon = Date.parse(do_);
    let a = Date.parse(od); const zac = a;
    while (a < kon) {
      const b = Math.min(a + 30 * dan, kon), iso = x => new Date(x).toISOString().slice(0, 10);
      const q = new URLSearchParams({ usagePoint: id, startTime: iso(a), endTime: iso(b) });
      q.append('option', 'ReadingType=' + PREVZEM); q.append('option', 'ReadingType=' + ODDAJA);
      const r = await klic(zeton, '/meter-readings?' + q);
      const vrsta = t => { const x = (r.intervalBlocks || []).find(y => y.readingType === t); return x ? x.intervalReadings || [] : []; };
      const odd = new Map(vrsta(ODDAJA).map(x => [x.timestamp, O.stevilo(x.value)]));
      const vr = vrsta(PREVZEM).map(x => [O.cas(x.timestamp), O.stevilo(x.value), odd.get(x.timestamp) || 0]).filter(x => isFinite(x[0]) && isFinite(x[1]));
      for (const [k, v] of O.zlozi(vr, true)) iz.set(k, v); // značka je konec intervala
      a = b; napredek((a - zac) / (kon - zac));
    }
    return iz;
  }
  root.MojElektro = { merilnoMesto, meritve, mociNaDan };
})(self);
