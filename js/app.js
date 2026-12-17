/* Vmesnik kalkulatorja: stanje, uvoz, izris. Vsa števila gredo skozi Omreznina (js/omreznina.js). */
{
const O = Omreznina, $ = id => document.getElementById(id);
const MES = ['januar', 'februar', 'marec', 'april', 'maj', 'junij', 'julij', 'avgust', 'september', 'oktober', 'november', 'december'];
const fmt = d => new Intl.NumberFormat('sl-SI', { minimumFractionDigits: d, maximumFractionDigits: d });
const F0 = fmt(0), F1 = fmt(1), F2 = fmt(2);
const eur = x => F2.format(x) + ' €', eur0 = x => F0.format(x) + ' €', kw = x => F1.format(x) + ' kW';
const razl = (x, f = eur) => { const z = f(Math.abs(x)); return /[1-9]/.test(z) ? (x > 0 ? '+' : '−') + z : z; };
const barva = x => Math.abs(x) < 0.005 ? '' : x > 0 ? 'vec' : 'manj';
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const mnoz = (n, a, b, c, d) => `${F0.format(n)} ${n % 100 === 1 ? a : n % 100 === 2 ? b : n % 100 === 3 || n % 100 === 4 ? c : d}`;
const SC = [{ id: 's1', ime: '2026' }, { id: 's2', ime: '2027' }, { id: 's3', ime: 'Moje moči 2027' }];

/* ---------- stanje in shramba ---------- */
const privzeto = () => ({ faze: 3, prikljucna: 17, net: 0, ddv: 1, okno: 'zadnjih', velja: 1, mesec: 1,
  m26: { moci: null, sam: false, izvor: '' }, m27: { moci: null, sam: false, izvor: '' }, moje: null });
let S = privzeto(), meritve, jePrimer = true, A26, A27, izbor = [], R = [];

function shraniStanje() { try { localStorage.setItem('omreznina.stanje', JSON.stringify(S)); } catch { /* zasebno okno */ } }
function shraniMeritve() { // zaporedni odseki, desetinke Wh
  const odseki = []; let z = null, prej = NaN;
  for (const k of [...meritve.keys()].sort((a, b) => a - b)) {
    if (k !== prej + 30) odseki.push(z = [k, [], []]);
    const [a, b] = meritve.get(k); z[1].push(Math.round(a * 1e4)); z[2].push(Math.round(b * 1e4)); prej = k;
  }
  for (const o of odseki) if (!o[2].some(Boolean)) o[2] = 0;
  try { localStorage.setItem('omreznina.meritve', JSON.stringify(odseki)); return true; } catch { try { localStorage.removeItem('omreznina.meritve'); } catch { /* */ } return false; }
}
function naloziShrambo() {
  try {
    const s = JSON.parse(localStorage.getItem('omreznina.stanje')); if (s) S = { ...privzeto(), ...s };
    const o = JSON.parse(localStorage.getItem('omreznina.meritve'));
    if (o && o.length) { meritve = new Map(); for (const [k, a, b] of o) a.forEach((v, i) => meritve.set(k + i * 30, [v / 1e4, b ? b[i] / 1e4 : 0])); jePrimer = false; }
  } catch { S = privzeto(); }
}

/* ---------- izračun ---------- */
const polni = () => [...A27.keys()].filter(k => A27.get(k).pokritost >= 0.9).sort((a, b) => a - b);
function izberiMesece() { // za vsak koledarski mesec zadnji dovolj popoln
  const po = new Map();
  for (const k of polni()) if (S.okno === 'zadnjih' || String(k).startsWith(S.okno)) po.set(k % 100, k);
  izbor = [...po].sort((a, b) => a[0] - b[0]).map(x => x[1]);
}
const enako = () => S.moje.every((x, i) => Math.abs(x - S.m27.moci[i]) < 1e-9);
function izracunaj() {
  izberiMesece();
  let p = 0, o = 0; for (const k of izbor) { p += A27.get(k).prevzem; o += A27.get(k).oddaja; }
  const netDelez = S.net ? (p > 0 ? Math.max(0, p - o) / p : 0) : null, f = S.ddv ? 1 + O.DDV : 1;
  const skup = { prikljucna: S.prikljucna, netDelez };
  const ob = (agg, n) => k => {
    const r = O.obracun(agg.get(k), n(k % 100));
    for (const q of [r, ...r.bloki]) for (const c of ['moc', 'presezna', 'energija', 'skupaj']) if (q[c] != null) q[c] *= f;
    return r;
  };
  const m27 = { ...skup, leto: 2027, moci: S.m27.moci, presezna: S.m27.sam }, moje = enako() ? m27 : { ...skup, leto: 2027, moci: S.moje, presezna: true };
  R = [ob(A26, () => ({ ...skup, leto: 2026, moci: S.m26.moci, presezna: S.m26.sam })), ob(A27, () => m27), ob(A27, m => m < S.velja ? m27 : moje)].map(fn => {
    const mes = izbor.map(fn), v = { mes };
    for (const c of ['moc', 'presezna', 'energija', 'skupaj']) v[c] = mes.reduce((s, x) => s + x[c], 0);
    return v;
  });
}
function oceni(r) { // r: 'm26' | 'm27'
  const o = O.mociIzMeritev(meritve, r === 'm26' ? 2026 : 2027, S.faze, S.prikljucna), l = r === 'm26' ? 2025 : 2026;
  const izvor = jePrimer ? 'Ocena iz konic v primeru.'
    : !o.obdobje ? 'Ocena iz vseh uvoženih konic, ker obdobja za določitev moči ni v podatkih. Preveri na računu.'
    : `Ocena iz konic oktober ${l - 1} – september ${l}${o.pokritost < 0.95 ? `, podatkov je ${F0.format(o.pokritost * 100)} %` : ''}. Preveri na računu.`;
  S[r] = { moci: o.moci, sam: S[r].sam, izvor, ocena: true };
}
function novePodatke() { // po vsaki spremembi meritev
  A26 = O.zdruzi(meritve, 2026); A27 = O.zdruzi(meritve, 2027);
  const sledi = !S.moje || !S.m27.moci || enako();
  for (const r of ['m26', 'm27']) if (!S[r].moci || S[r].ocena) oceni(r);
  if (sledi) S.moje = [...S.m27.moci];
  const leta = [...new Set(polni().map(k => String(k).slice(0, 4)))];
  if (S.okno !== 'zadnjih' && !leta.includes(S.okno)) S.okno = 'zadnjih';
  $('okno').innerHTML = '<option value="zadnjih">zadnjih 12 mesecev</option>' + leta.map(l => `<option value="${l}">leto ${l}</option>`).join('');
  $('okno').value = S.okno;
  $('pobrisi').hidden = jePrimer;
}

/* ---------- izris ---------- */
function izrisLeto() {
  const [a, b, c] = R, d = b.skupaj - a.skupaj, n = izbor.length;
  const cas = n === 12 ? 'na leto' : `v ${mnoz(n, 'mesecu', 'mesecih', 'mesecih', 'mesecih')}`;
  $('hLeto').textContent = !n ? 'Ni dovolj podatkov za primerjavo'
    : Math.abs(d) < 0.5 ? `Omrežnina 2027 ostane enaka: ${eur0(b.skupaj)} ${cas}` : `Omrežnina 2027: ${eur0(b.skupaj)} ${cas}, ${eur0(Math.abs(d))} ${d > 0 ? 'več' : 'manj'} kot 2026`;
  const ob = k => `${k % 100}. ${Math.floor(k / 100)}`, manj = MES.filter((_, i) => !izbor.some(k => k % 100 === i + 1));
  const kwh = izbor.reduce((s, k) => s + A27.get(k).prevzem, 0), ure = [...izbor].sort((x, y) => x - y);
  $('opomba').textContent = !n ? 'V podatkih ni meseca z vsaj 90 % meritev. Uvozi daljše obdobje.'
    : `${jePrimer ? 'Prikazan je izmišljen primer hiše s toplotno črpalko' : 'Iz tvojih meritev'}, ${ob(ure[0])} – ${ob(ure[n - 1])}, ${F0.format(kwh)} kWh prevzema.` + (n < 12 ? ` Brez podatkov: ${manj.join(', ')}. Ti meseci niso v seštevku.` : '');
  const max = Math.max(1, ...R.map(r => r.skupaj));
  $('leto').innerHTML = R.map((r, i) => {
    const del = (v, ime, c) => { const s = v / max * 100; return v > 0.005 ? `<span class="${c}" style="width:${s}%;${s < 3 ? 'padding:0' : ''}" data-ime="${ime}">${ime} ${eur0(v)}</span>` : ''; };
    const x = r.skupaj - R[i === 2 ? 1 : 0].skupaj;
    return `<div class="lv" style="--c:var(--${SC[i].id})"><div><i class="k ${SC[i].id}"></i>${SC[i].ime}</div><div class="znes"><strong>${eur0(r.skupaj)}</strong><small>${i ? `<span class="${barva(Math.round(x))}">${razl(x, eur0)}</span> glede na ${i === 2 ? '2027' : '2026'}` : `${eur(n ? r.skupaj / n : 0)} na mesec`}</small></div>
      <div class="trak" role="img" aria-label="Moč ${eur(r.moc)}, presežna moč ${eur(r.presezna)}, energija ${eur(r.energija)}">${del(r.moc, 'Moč', '')}${del(r.presezna, 'Presežna', 'ex')}${del(r.energija, 'Energija', 'en')}</div></div>`;
  }).join('') + '<p class="trakopis">Moč je strošek dogovorjenih moči, energija strošek prevzetih kWh. Presežna moč je označena rdeče.</p>';
  for (const s of document.querySelectorAll('.trak span')) if (s.scrollWidth > s.clientWidth) { s.title = s.textContent; s.textContent = ''; }
}
function lestvica(max) {
  const p = 10 ** Math.floor(Math.log10(max || 1)), k = [0.2, 0.5, 1, 2, 2.5].find(x => max / (p * x) <= 5) * p || p;
  return { k, vrh: Math.ceil(max / k - 1e-9) * k || k };
}
const stolpec = (x, y, w, h, c) => { const r = Math.min(4, w / 2, h); return h <= 0 ? '' : `<path d="M${x} ${y + h}v${-(h - r)}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}v${h - r}z" fill="${c}"/>`; };
function izrisMeseci() {
  const el = $('meseci'), W = el.clientWidth || 700, H = W < 600 ? 250 : 330, L = 44, B = 30, T = 12;
  const max = Math.max(1, ...R.flatMap(r => r.mes.map(m => m.skupaj))), { k, vrh } = lestvica(max), y = v => T + (H - T - B) * (1 - v / vrh), pas = (W - L) / 12;
  let s = '';
  for (let v = 0; v <= vrh + 1e-9; v += k) s += `<line x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="var(--${v ? 'mreza' : 'os'})"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${F0.format(v)}${v + k > vrh + 1e-9 ? ' €' : ''}</text>`;
  const w = Math.min(24, (pas * 0.74 - 4) / 3), zac = (pas - 3 * w - 4) / 2;
  for (let m = 1; m <= 12; m++) {
    const i = izbor.findIndex(q => q % 100 === m), x = L + (m - 1) * pas;
    if (i < 0) { s += `<text x="${x + pas / 2}" y="${H - 9}" text-anchor="middle" opacity=".55">${MES[m - 1].slice(0, 3)}</text>`; continue; }
    const v = R.map(r => r.mes[i].skupaj);
    s += `<g class="m${S.mesec === m ? ' izb' : ''}" data-m="${m}" tabindex="0" role="button" aria-pressed="${S.mesec === m}" aria-label="${MES[m - 1]}: 2026 ${eur(v[0])}, 2027 ${eur(v[1])}, moje moči ${eur(v[2])}"><rect class="ozadje" x="${x + 1}" y="${T - 8}" width="${pas - 2}" height="${H - T + 6}" rx="6"/>`
      + v.map((q, j) => stolpec(x + zac + j * (w + 2), y(q), w, y(0) - y(q), `var(--${SC[j].id})`)).join('') + `<text x="${x + pas / 2}" y="${H - 9}" text-anchor="middle">${MES[m - 1].slice(0, 3)}</text></g>`;
  }
  const fokus = el.contains(document.activeElement);
  el.innerHTML = `<svg height="${H}" viewBox="0 0 ${W} ${H}" role="group" aria-label="Omrežnina po mesecih">${s}</svg>`;
  if (fokus) el.querySelector('.izb')?.focus();
}
function izrisPodrobno() {
  const i = izbor.findIndex(q => q % 100 === S.mesec); if (i < 0) { $('podrobno').innerHTML = ''; return; }
  const m = R.map(r => r.mes[i]), x = v => v ? F2.format(v) : '–', k = izbor[i];
  const del = (q, c) => `<td class="loc">${q.kwh ? F0.format(q.kwh) : '–'}</td><td>${q.konica ? F1.format(q.konica) : '–'}</td><td>${q.placa ? F1.format(q.kw) : '–'}</td><td>${x(q.moc + q.presezna + q.energija)}</td>`;
  const naslov = `<th class="loc">kWh</th><th>najvišja moč</th><th>dogovorjena</th><th>€</th>`;
  $('podrobno').innerHTML = `<h3>${MES[S.mesec - 1][0].toUpperCase() + MES[S.mesec - 1].slice(1)} po blokih</h3><p class="mut">Poraba iz meseca ${k % 100}. ${Math.floor(k / 100)}. Klikni drug mesec v grafu.</p><div class="scroll"><table><thead><tr><th rowspan="2">Blok</th>${SC.map(s => `<th colspan="4"><i class="k ${s.id}"></i>${s.ime}</th>`).join('')}</tr><tr>${naslov.repeat(3)}</tr></thead><tbody>${[0, 1, 2, 3, 4].map(b => `<tr><th>${b + 1}</th>${m.map(r => del(r.bloki[b])).join('')}</tr>`).join('')}</tbody><tfoot><tr><th>Skupaj</th>${m.map(r => `<td class="loc">${F0.format(r.bloki.reduce((s, q) => s + q.kwh, 0))}</td><td></td><td></td><td>${F2.format(r.skupaj)}</td>`).join('')}</tr></tfoot></table></div>`;
}
function izrisTabela() {
  const v = (n, a, b, c) => `<th>${n}</th><td>${F2.format(a)}</td><td>${F2.format(b)}</td><td class="${barva(b - a)}">${razl(b - a, F2.format)}</td><td>${F2.format(c)}</td><td class="${barva(c - b)}">${razl(c - b, F2.format)}</td>`;
  $('tabela').innerHTML = `<table><thead><tr><th>Mesec</th><th>2026 (€)</th><th>2027 (€)</th><th>razlika</th><th>moje moči (€)</th><th>glede na 2027</th></tr></thead><tbody>${izbor.map((k, i) => `<tr>${v(MES[k % 100 - 1], ...R.map(r => r.mes[i].skupaj))}</tr>`).join('')}</tbody><tfoot><tr>${v('Skupaj', ...R.map(r => r.skupaj))}</tr></tfoot></table>`;
}
function izrisBloki() {
  const maxK = Math.max(...S.moje, ...S.m27.moci, ...izbor.flatMap(k => A27.get(k).kw.map(v => v[0] || 0))) * 1.06;
  for (let b = 1; b <= 5; b++) {
    const el = $('bl' + b), g = el.querySelector('.graf'), W = g.clientWidth || 220, H = 130, d = 18, y = v => 6 + (H - d - 6) * (1 - v / maxK), pas = W / 12, C = S.moje[b - 1];
    let s = '', n = 0, ex = 0, moc = 0;
    for (let m = 1; m <= 12; m++) {
      const i = izbor.findIndex(q => q % 100 === m), q = i < 0 ? null : R[2].mes[i].bloki[b - 1];
      if (q && q.konica) { const w = Math.min(14, pas - 2); s += stolpec((m - 0.5) * pas - w / 2, y(q.konica), w, y(0) - y(q.konica), q.konica > C + 1e-9 ? 'var(--slabo)' : 'var(--os)'); }
      if (q) { moc += q.moc; ex += q.presezna; n += q.n; }
      s += `<text x="${(m - 0.5) * pas}" y="${H - 3}" text-anchor="middle">${MES[m - 1][0]}</text>`;
    }
    s += `<line x1="0" x2="${W}" y1="${y(0)}" y2="${y(0)}" stroke="var(--os)"/><line x1="0" x2="${W}" y1="${y(S.m27.moci[b - 1])}" y2="${y(S.m27.moci[b - 1])}" stroke="var(--s2)" stroke-width="1.5" stroke-dasharray="6 4"/><line x1="0" x2="${W}" y1="${y(C)}" y2="${y(C)}" stroke="var(--s3)" stroke-width="2.5"/>`;
    g.innerHTML = `<svg height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Mesečne konice v bloku ${b} in dogovorjena moč ${kw(C)}">${s}</svg>`;
    el.querySelector('dl').innerHTML = `<dt>Dogovorjena</dt><dd>${eur(moc)}</dd><dt>Presežna</dt><dd>${eur(ex)}</dd><dt>Prekoračitve</dt><dd>${F0.format(n)} × 15 min</dd>`;
    const r = $('dr' + b), v = $('mo' + b); r.min = O.najmanjsaMoc(S.faze, S.prikljucna); r.max = S.prikljucna; r.value = C; r.setAttribute('aria-valuetext', kw(C));
    if (document.activeElement !== v) v.value = C.toFixed(1);
  }
}
let sporocilo = '';
function izrisSodba() {
  const x = R[2].skupaj - R[1].skupaj, del = izbor.length < 12 ? ' v prikazanih mesecih' : ' na leto';
  const zac = S.velja > 1 ? ` Velja od meseca ${S.velja}.` : '';
  $('sodba').innerHTML = (sporocilo ? esc(sporocilo) + ' ' : '') + (enako() ? (sporocilo ? '' : 'Nastavitev je zdaj enaka kot 2027. Premakni drsnik ali poišči najcenejšo.')
    : `<b class="${barva(Math.round(x))}">${Math.abs(x) < 0.5 ? 'Brez razlike' : `${eur(Math.abs(x))} ${x < 0 ? 'manj' : 'več'}`}</b>${del}, vključno s presežno močjo ${eur(R[2].presezna)}. Ko moč spremeniš sam, se vsaka prekoračitev zaračuna.${zac} Spremembo oddaš na Moj elektro do 20. v mesecu, velja od prvega naslednjega.`);
  $('pas').innerHTML = [0, 1, 2].map(i => `<span><i class="k ${SC[i].id}"></i>${i === 2 ? 'Moje moči' : SC[i].ime} <b>${eur0(R[i].skupaj)}</b></span>`).join('') + `<span>Prihranek <b class="${barva(Math.round(x))}">${razl(-x, eur0)}</b></span>`;
}
function izrisIzhodisca() {
  for (const r of ['m26', 'm27']) {
    S[r].moci.forEach((v, i) => { const e = $(r + i); if (document.activeElement !== e) e.value = v.toFixed(1); });
    $(r + 's').checked = S[r].sam; $(r + 'i').textContent = S[r].izvor; $(r + 'e').textContent = O.preveriMoci(S[r].moci, S.faze, S.prikljucna);
  }
}
let caka = 0;
function izris() { izracunaj(); izrisLeto(); izrisMeseci(); izrisPodrobno(); izrisTabela(); izrisIzhodisca(); izrisBloki(); izrisSodba(); shraniStanje(); }
const osvezi = () => { if (!caka) caka = requestAnimationFrame(() => { caka = 0; izris(); }); };

/* ---------- stalni deli strani ---------- */
$('legenda').innerHTML = SC.map(s => `<span><i class="k ${s.id}"></i>${s.ime}</span>`).join('');
$('velja').innerHTML = MES.map((m, i) => `<option value="${i + 1}">1. ${i + 1}. 2027</option>`).join('');
$('izhodisca').innerHTML = [['m26', '2026', 's1'], ['m27', '2027', 's2']].map(([r, l, c]) => `<fieldset><legend><i class="k ${c}"></i>Moči ${l} (kW)</legend><div class="pet">${[0, 1, 2, 3, 4].map(i => `<label>Blok ${i + 1}<input type="number" id="${r + i}" min="0" max="43" step="0.1" inputmode="decimal"></label>`).join('')}</div><p class="err" id="${r}e" role="alert"></p><div class="gumbi"><label class="chk"><input type="checkbox" id="${r}s">Te moči so bile spremenjene na mojo željo</label><button type="button" data-oceni="${r}">Oceni iz meritev</button></div><p class="izvor" id="${r}i"></p></fieldset>`).join('');
$('bloki').innerHTML = [1, 2, 3, 4, 5].map(b => `<div class="bl" id="bl${b}"><h4>Blok ${b}<span class="vnos"><input type="number" id="mo${b}" step="0.1" inputmode="decimal" aria-label="Moja moč v bloku ${b} v kW">kW</span></h4><input type="range" id="dr${b}" step="0.1" aria-label="Moja moč v bloku ${b}"><div class="graf"></div><dl></dl></div>`).join('');
$('urnik').innerHTML = [2026, 2027].map(l => `<b>${l}</b><span></span>${Array.from({ length: 24 }, (_, h) => `<span class="u">${h % 2 ? '' : h}</span>`).join('')}` + ['višja sezona, delavnik', 'nižja sezona, delavnik', 'višja sezona, prost dan', 'nižja sezona, prost dan'].map((n, i) => `<span>${n}</span>${O.URNIK[l][i].map((b, h) => `<span class="c c${b}" title="${l}, ${n}, ${h}.00–${h + 1}.00: blok ${b}">${b}</span>`).join('')}`).join('')).join('');

/* ---------- dogodki ---------- */
for (const id of ['okno', 'faze', 'prikljucna', 'net', 'ddv', 'velja']) $(id).addEventListener('change', e => {
  const el = e.target; sporocilo = '';
  if (id === 'prikljucna' && !(el.value >= 3 && el.value <= 43)) { el.value = S.prikljucna; return; }
  S[id] = id === 'okno' ? el.value : Number(el.value);
  if (id === 'faze' || id === 'prikljucna') {
    const sledi = enako(); for (const r of ['m26', 'm27']) if (S[r].ocena) oceni(r);
    const min = O.najmanjsaMoc(S.faze, S.prikljucna); S.moje = sledi ? [...S.m27.moci] : S.moje.map(v => Math.min(S.prikljucna, Math.max(min, v)));
  }
  osvezi();
});
function nastaviMojo(i, v) {
  const min = O.najmanjsaMoc(S.faze, S.prikljucna); if (!isFinite(v)) return;
  v = Math.round(Math.min(S.prikljucna, Math.max(min, v)) * 10) / 10; sporocilo = '';
  S.moje = S.moje.map((x, j) => j === i ? v : j < i ? Math.min(x, v) : Math.max(x, v)); osvezi();
}
for (let b = 1; b <= 5; b++) {
  $('dr' + b).addEventListener('input', e => nastaviMojo(b - 1, +e.target.value));
  $('mo' + b).addEventListener('change', e => { nastaviMojo(b - 1, e.target.valueAsNumber); e.target.value = S.moje[b - 1].toFixed(1); });
}
for (const r of ['m26', 'm27']) {
  for (let i = 0; i < 5; i++) $(r + i).addEventListener('input', e => {
    const v = e.target.valueAsNumber; if (!isFinite(v) || v < 0 || v > 43) return;
    const sledi = r === 'm27' && enako(); S[r].moci[i] = Math.round(v * 10) / 10; S[r].ocena = false; S[r].izvor = 'Ročni vnos.'; if (sledi) S.moje = [...S.m27.moci]; osvezi();
  });
  $(r + 's').addEventListener('change', e => { S[r].sam = e.target.checked; osvezi(); });
}
$('izhodisca').addEventListener('click', e => { const r = e.target.dataset.oceni; if (!r) return; const sledi = r === 'm27' && enako(); oceni(r); if (sledi) S.moje = [...S.m27.moci]; osvezi(); });
$('kot27').addEventListener('click', () => { S.moje = [...S.m27.moci]; sporocilo = ''; osvezi(); });
$('optimum').addEventListener('click', () => {
  const mes = izbor.filter(k => k % 100 >= S.velja).map(k => A27.get(k)); if (!mes.length) return;
  const prej = S.moje; S.moje = O.optimiraj(mes, S.faze, S.prikljucna); izracunaj();
  if (R[2].skupaj >= R[1].skupaj - 0.01) { S.moje = [...S.m27.moci]; sporocilo = 'Cenejše nastavitve za to porabo ni. Moči 2027 pusti, kot so.'; }
  else sporocilo = izbor.length < 12 ? 'Najcenejša nastavitev za prikazane mesece:' : 'Najcenejša nastavitev za to porabo:';
  if (prej) osvezi();
});

const obl = $('oblacek');
function pokaziOblacek(g, x, y) {
  const m = +g.dataset.m, i = izbor.findIndex(q => q % 100 === m), v = R.map(r => r.mes[i].skupaj);
  obl.innerHTML = `<b>${MES[m - 1]}</b><table>${v.map((q, j) => `<tr><td><i class="k ${SC[j].id}"></i>${SC[j].ime}</td><td>${eur(q)}</td></tr>`).join('')}<tr><td>2027 glede na 2026</td><td>${razl(v[1] - v[0])}</td></tr></table>`;
  obl.hidden = false; const b = obl.getBoundingClientRect();
  obl.style.left = Math.max(8, Math.min(innerWidth - b.width - 8, x + 14)) + 'px'; obl.style.top = Math.max(8, y - b.height - 12) + 'px';
}
$('meseci').addEventListener('pointermove', e => { const g = e.target.closest('.m'); if (g) pokaziOblacek(g, e.clientX, e.clientY); else obl.hidden = true; });
$('meseci').addEventListener('pointerleave', () => { obl.hidden = true; });
$('meseci').addEventListener('focusin', e => { const g = e.target.closest('.m'); if (g && g.matches(':focus-visible')) { const b = g.getBoundingClientRect(); pokaziOblacek(g, b.x, b.y + 40); } });
$('meseci').addEventListener('focusout', () => { obl.hidden = true; });
const izberi = g => { if (g) { S.mesec = +g.dataset.m; izrisMeseci(); izrisPodrobno(); shraniStanje(); } };
$('meseci').addEventListener('click', e => izberi(e.target.closest('.m')));
$('meseci').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); izberi(e.target.closest('.m')); } });

/* ---------- uvoz ---------- */
function stanje(t, napaka) { $('stanje').textContent = t; $('stanje').className = napaka ? 'napaka' : ''; }
const datum = k => { const d = new Date((k >> 1) * 60000); return `${d.getUTCDate()}. ${d.getUTCMonth() + 1}. ${d.getUTCFullYear()}`; };
function opisPodatkov() { let a = Infinity, b = -Infinity; for (const k of meritve.keys()) { if (k < a) a = k; if (k > b) b = k; } return `${datum(a)} – ${datum(b)}`; }
function sprejmi(novi) {
  const zdr = jePrimer ? new Map() : new Map(meritve); for (const [k, v] of novi) zdr.set(k, v);
  if (jePrimer) S.moje = null; // poskusi na izmišljenem primeru ne veljajo za prave podatke
  meritve = zdr; jePrimer = false; sporocilo = ''; novePodatke();
  return shraniMeritve() ? '' : ' Podatkov je preveč za shranjevanje, zato jih ob naslednjem obisku uvozi znova.';
}
async function uvoziDatoteke(dat) {
  const vsi = new Map(), napake = []; let n = 0;
  stanje('Berem …');
  for (const f of dat) {
    try {
      let t = await f.arrayBuffer();
      const b = new Uint8Array(t, 0, Math.min(2, t.byteLength));
      if (b[0] === 0x50 && b[1] === 0x4b) throw new Error('To je datoteka Excel ali ZIP. Izvozi CSV.');
      let s = new TextDecoder(b[0] === 0xff && b[1] === 0xfe ? 'utf-16le' : 'utf-8').decode(t);
      if (s.includes('�')) s = new TextDecoder('windows-1250').decode(t);
      for (const [k, v] of O.beriCSV(s)) vsi.set(k, v); n++;
    } catch (e) { napake.push(`${f.name}: ${e.message}`); }
  }
  let t = ''; if (vsi.size) { t = `Uvoženo: ${opisNovih(n)}` + sprejmi(vsi); t = t.replace('{obdobje}', opisPodatkov()); osvezi(); }
  stanje([t, ...napake].filter(Boolean).join(' '), napake.length > 0);
}
const opisNovih = n => `${mnoz(n, 'datoteka', 'datoteki', 'datoteke', 'datotek')}, meritve {obdobje}.`;
$('csv').addEventListener('change', async e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) await uvoziDatoteke(f); });
addEventListener('dragover', e => { e.preventDefault(); $('uvoz').classList.add('spusti'); });
addEventListener('dragleave', e => { if (!e.relatedTarget) $('uvoz').classList.remove('spusti'); });
addEventListener('drop', e => { e.preventDefault(); $('uvoz').classList.remove('spusti'); if (e.dataTransfer.files.length) uvoziDatoteke([...e.dataTransfer.files]); });
$('apiOdpri').addEventListener('click', () => { const h = $('api').hidden = !$('api').hidden; $('apiOdpri').setAttribute('aria-expanded', !h); if (!h) $('mm').focus(); });
$('api').addEventListener('submit', async e => {
  e.preventDefault();
  const samo = e.submitter?.id === 'apiMoci', z = $('zeton').value.trim(), id = $('mm').value.trim(), g = [$('apiVse'), $('apiMoci')];
  g.forEach(b => { b.disabled = true; });
  try {
    const d = new Date(), danes = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    stanje('Berem dogovorjene moči …');
    const m = await MojElektro.merilnoMesto(z, id, danes), sledi = jePrimer || enako(), manjka = [];
    if (m.faze === 1 || m.faze === 3) S.faze = m.faze;
    if (m.prikljucna >= 3 && m.prikljucna <= 43) S.prikljucna = m.prikljucna;
    for (const [r, v, l] of [['m26', m.m2026, 2026], ['m27', m.m2027, 2027]]) {
      if (v) S[r] = { moci: v.moci, sam: v.sam, izvor: 'Preneseno iz Moj elektro.', ocena: false };
      else { manjka.push(l); if (S[r].ocena && !jePrimer) oceni(r); }
    }
    const min = O.najmanjsaMoc(S.faze, S.prikljucna);
    S.moje = sledi ? [...S.m27.moci] : S.moje.map(v => Math.min(S.prikljucna, Math.max(min, v)));
    let t = manjka.length < 2 ? 'Dogovorjene moči so prenesene.' : 'Moj elektro ne navaja dogovorjenih moči.';
    if (manjka.length === 1) t += ` Za ${manjka[0]} jih Moj elektro še ne navaja, zato ostane ocena ali tvoj vnos.`;
    nastaviPolja(); osvezi();
    if (!samo) {
      const nov = await MojElektro.meritve(z, id, '2025-10-01', danes, p => stanje(`Prenašam meritve … ${Math.round(p * 100)} %`));
      if (!nov.size) throw new Error(t + ' Meritev v obdobju ni.');
      t += sprejmi(nov) + ` Meritve: ${opisPodatkov()}.`;
      osvezi();
    }
    $('zeton').value = ''; stanje(t);
  } catch (x) { stanje(x.message, true); }
  g.forEach(b => { b.disabled = false; });
});
$('pobrisi').addEventListener('click', () => {
  try { localStorage.removeItem('omreznina.meritve'); localStorage.removeItem('omreznina.stanje'); } catch { /* */ }
  S = privzeto(); zacni(true);
});

function nastaviPolja() { for (const id of ['faze', 'prikljucna', 'net', 'ddv', 'velja']) $(id).value = S[id]; }
function zacni(znova) {
  jePrimer = true; meritve = null; sporocilo = '';
  if (!znova) naloziShrambo();
  if (!meritve) meritve = O.primer();
  nastaviPolja(); novePodatke(); izris();
  stanje(jePrimer ? 'Zdaj je prikazan izmišljen primer. CSV lahko tudi povlečeš na stran.' : `Tvoje meritve ${opisPodatkov()}, shranjene samo v tem brskalniku.`);
}
zacni();
let sir = innerWidth; addEventListener('resize', () => { if (innerWidth !== sir) { sir = innerWidth; osvezi(); } });
}
