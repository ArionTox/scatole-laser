// Disposizione dei pezzi sui fogli, SVG, provino e ZIP. Richiede geometria.js.
(function () {
  'use strict';
  const S = globalThis.Scatola;
  const EPS = 1e-6;
  const PROVE_FINO_A = 100; // pezzi: oltre, provare ogni orientamento farebbe aspettare
  // Falcon Design Space crea un livello per colore: nomi e decorazioni restano separati.
  const TAGLIO = '#ff0000', INCISIONE = '#0000ff', DECORAZIONE = '#008000';

  // ---- Disposizione ----

  const gira = (poly) => poly.map(([x, y]) => [-y, x]);
  const sposta = (poly, dx, dy) => poly.map(([x, y]) => [x + dx, y + dy]);
  const accosta = (poly) => { const b = S.limiti(poly); return sposta(poly, -b.x, -b.y); };

  // MaxRects: ogni foglio tiene i rettangoli liberi massimali.
  function impacca(pezzi, X, Y, g) {
    const fogli = [];
    const ordinati = [...pezzi].sort((a, b) => b.w * b.h - a.w * a.h);
    for (const z of ordinati) {
      const w = z.w + g, h = z.h + g;
      let scelta = null;
      const cerca = (f) => {
        for (const r of f.liberi) if (w <= r.w + EPS && h <= r.h + EPS) {
          const voto = Math.min(r.w - w, r.h - h);
          if (!scelta || voto < scelta.voto) scelta = { f, r, voto };
        }
      };
      for (const f of fogli) { cerca(f); if (scelta) break; }
      if (!scelta) {
        const f = { liberi: [{ x: 0, y: 0, w: X + g, h: Y + g }], pezzi: [] };
        fogli.push(f);
        cerca(f);
      }
      const { f, r } = scelta, { x, y } = r;
      f.pezzi.push({ ...z, x, y });
      const nuovi = [];
      for (const q of f.liberi) {
        if (x >= q.x + q.w - EPS || x + w <= q.x + EPS || y >= q.y + q.h - EPS || y + h <= q.y + EPS) { nuovi.push(q); continue; }
        if (x > q.x + EPS) nuovi.push({ ...q, w: x - q.x });
        if (x + w < q.x + q.w - EPS) nuovi.push({ x: x + w, y: q.y, w: q.x + q.w - x - w, h: q.h });
        if (y > q.y + EPS) nuovi.push({ ...q, h: y - q.y });
        if (y + h < q.y + q.h - EPS) nuovi.push({ x: q.x, y: y + h, w: q.w, h: q.y + q.h - y - h });
      }
      const contiene = (a, b) => a.x <= b.x + EPS && a.y <= b.y + EPS && a.x + a.w >= b.x + b.w - EPS && a.y + a.h >= b.y + b.h - EPS;
      f.liberi = nuovi.filter((a, i) => !nuovi.some((b, j) => i !== j && contiene(b, a) && !(contiene(a, b) && i < j)));
    }
    return fogli;
  }

  // fuori(id): true se il pannello va tagliato con la faccia esterna verso il laser, perché è lì che si incide.
  S.disponi = function (scatola, p, fuori = () => false) {
    const X = p.areaX - 2 * p.margine, Y = p.areaY - 2 * p.margine;
    // Vista dalla faccia rivolta al laser (di norma l'interna), con y verso il basso come negli SVG.
    const { divisorie } = scatola;
    const gruppi = scatola.pannelli.map(posaPannello);
    // Le divisorie sono uguali: si girano tutte insieme, come un pannello solo.
    if (divisorie && !divisorie.stampa) gruppi.push(posaPannello(divisorie).map((zs) => divisorie.xs.flatMap((_, i) => zs.map((z) => ({ ...z, id: `${z.id}-${i + 1}` })))));
    function posaPannello(q) {
      const esterna = fuori(q.id), specchio = q.specchio !== esterna;
      const prepara = (ruotato) => q.pezzi.map((z) => {
        const vista = (poly, dist) => {
          const r = S.allarga(poly.map(([u, v]) => [specchio ? -u : u, -v]), dist);
          return ruotato ? gira(r) : r;
        };
        const esterno = vista(z.contorno, p.kerf / 2), b = S.limiti(esterno);
        const poly = sposta(esterno, -b.x, -b.y);
        const fori = z.fori.map((f) => sposta(vista(f, -p.kerf / 2), -b.x, -b.y));
        return { id: z.id, nome: z.nome, pannello: q.id, ruotato, fuori: esterna, angolo: b, poly, fori, w: b.w, h: b.h };
      });
      const ci = (zs) => zs.every((z) => z.w <= X + EPS && z.h <= Y + EPS);
      return [prepara(q.ruotato), prepara(!q.ruotato)].filter(ci);
    }

    // Prova gli orientamenti possibili, un pannello intero alla volta, e tiene quello con meno fogli.
    const totale = gruppi.reduce((n, g) => n + (g[0] ? g[0].length : 0), 0);
    let migliore = null;
    for (let m = 0; m < (totale > PROVE_FINO_A ? 1 : 1 << gruppi.length); m++) {
      if (gruppi.some((g, i) => !g[(m >> i) & 1])) continue;
      const fogli = impacca(gruppi.flatMap((g, i) => g[(m >> i) & 1]), X, Y, p.distanza);
      if (!migliore || fogli.length < migliore.length) migliore = fogli;
    }
    if (!migliore) throw new Error("Un pezzo non entra nell'area di taglio.");
    // Foglio su misura: grande quanto i suoi pezzi, più il margine su ogni lato.
    const intero = p.foglio === 'macchina';
    return migliore.map((f) => ({
      w: intero ? p.areaX : Math.max(...f.pezzi.map((z) => z.x + z.w)) + 2 * p.margine,
      h: intero ? p.areaY : Math.max(...f.pezzi.map((z) => z.y + z.h)) + 2 * p.margine,
      pezzi: f.pezzi.map((z) => ({
        id: z.id, nome: z.nome, pannello: z.pannello, ruotato: z.ruotato, fuori: z.fuori,
        posa: { ruotato: z.ruotato, dx: z.x + p.margine - z.angolo.x, dy: z.y + p.margine - z.angolo.y },
        taglio: sposta(z.poly, z.x + p.margine, z.y + p.margine),
        fori: z.fori.map((f) => sposta(f, z.x + p.margine, z.y + p.margine)),
      })),
    }));
  };

  // ---- Lettere a tratto singolo, su una griglia larga 4 e alta 6 ----

  S.LETTERE = {
    A: ['0,6 2,0 4,6', '0.7,4 3.3,4'], D: ['0,0 0,6 2,6 4,4 4,2 2,0 0,0'], E: ['4,0 0,0 0,6 4,6', '0,3 3,3'],
    F: ['4,0 0,0 0,6', '0,3 3,3'], I: ['2,0 2,6'], M: ['0,6 0,0 2,3 4,0 4,6'], N: ['0,6 0,0 4,6 4,0'],
    O: ['1,0 3,0 4,1 4,5 3,6 1,6 0,5 0,1 1,0'], R: ['0,6 0,0 3,0 4,1 4,2 3,3 0,3', '2,3 4,6'],
    S: ['4,1 3,0 1,0 0,1 0,2 1,3 3,3 4,4 4,5 3,6 1,6 0,5'], T: ['0,0 4,0', '2,0 2,6'],
    0: ['1,0 3,0 4,1 4,5 3,6 1,6 0,5 0,1 1,0', '1,5 3,1'], 1: ['1,1 2,0 2,6', '1,6 3,6'],
    2: ['0,1 1,0 3,0 4,1 4,2 0,6 4,6'], 3: ['0,0 4,0 2,2.5 4,4 4,5 3,6 1,6 0,5'], 4: ['3,6 3,0 0,4 4,4'],
    5: ['4,0 0,0 0,2.5 3,2.5 4,3.5 4,5 3,6 0,6'], 6: ['3,0 1,1 0,3 0,5 1,6 3,6 4,5 4,4 3,3 0,3'], 7: ['0,0 4,0 1,6'],
    8: ['1,3 0,2 0,1 1,0 3,0 4,1 4,2 3,3 1,3 0,4 0,5 1,6 3,6 4,5 4,4 3,3'], 9: ['4,3 1,3 0,2 0,1 1,0 3,0 4,1 4,3 3,5 1,6'],
    V: ['0,0 2,6 4,0'], '/': ['0,6 4,0'],
  };

  const num = (n) => String(Math.round(n * 1000) / 1000 || 0);

  // Scritta centrata nel rettangolo dato, alta al massimo 5 mm. Se lì c'è un taglio di "pezzo"
  // si sposta nel punto libero più vicino, se serve più piccola.
  function scritta(testo, b, pezzo) {
    const t = testo.toUpperCase(), unita = t.length * 5.5 - 1.5;
    const verticale = b.h > b.w;
    const [lungo, corto] = verticale ? [b.h, b.w] : [b.w, b.h];
    let s = Math.min(5 / 6, (lungo * 0.6) / unita, (corto * 0.3) / 6);
    let cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    if (pezzo) {
      const ostacoli = [...pezzo.fori.map(S.limiti), ...pezzo.taglio.map((q, i, a) => S.limiti([q, a[(i + 1) % a.length]]))];
      const libero = (x, y, k) => {
        const w = (verticale ? 6 : unita) * k / 2 + 0.5, h = (verticale ? unita : 6) * k / 2 + 0.5;
        return ostacoli.every((o) => o.x > x + w || o.x + o.w < x - w || o.y > y + h || o.y + o.h < y - h) && S.dentro(pezzo.taglio, x, y);
      };
      const passi = Array.from({ length: 21 }, (_, i) => (i - 10) / 21);
      const punti = passi.flatMap((i) => passi.map((j) => [i * b.w, j * b.h])).sort((q, r) => Math.hypot(...q) - Math.hypot(...r));
      for (const k of [s, s * 0.7, s * 0.45]) {
        const q = punti.find(([x, y]) => libero(cx + x, cy + y, k));
        if (q) { s = k; cx += q[0]; cy += q[1]; break; }
      }
    }
    let d = '';
    [...t].forEach((c, i) => {
      for (const tratto of S.LETTERE[c] || []) {
        tratto.split(' ').forEach((q, k) => {
          const [gx, gy] = q.split(',').map(Number);
          const x = (i * 5.5 + gx - unita / 2) * s, y = (gy - 3) * s;
          d += `${k ? 'L' : 'M'}${num(cx + (verticale ? -y : x))},${num(cy + (verticale ? x : y))} `;
        });
      }
    });
    return `<path d="${d.trim()}"/>`;
  }

  // ---- SVG ----

  const percorso = (poly) => `<path d="M${poly.map(([x, y]) => `${num(x)},${num(y)}`).join(' L')} Z"/>`;
  function documento(w, h, numeri, tagli, incisioni = [], righe = false) {
    // Prima le incisioni, poi i tagli: un pezzo già staccato potrebbe muoversi.
    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      `<svg xmlns="http://www.w3.org/2000/svg" width="${num(w)}mm" height="${num(h)}mm" viewBox="0 0 ${num(w)} ${num(h)}">`,
      incisioni.length ? `<g id="incisioni" ${righe ? `fill="none" stroke="${DECORAZIONE}" stroke-width="0.1"` : `fill="${DECORAZIONE}" fill-rule="evenodd" stroke="none"`}>\n${incisioni.map((d) => `<path d="${d}"/>`).join('\n')}\n</g>` : '',
      numeri.length ? `<g id="numeri" fill="none" stroke="${INCISIONE}" stroke-width="0.1">\n${numeri.join('\n')}\n</g>` : '',
      `<g id="tagli" fill="none" stroke="${TAGLIO}" stroke-width="0.1">\n${tagli.join('\n')}\n</g>`,
      '</svg>',
    ].filter(Boolean).join('\n');
  }

  // incisioni: un tracciato per pezzo, vuoto se non è decorato. Il nome manca dove rovinerebbe
  // la decorazione, e sui pezzi con la faccia esterna in alto, dove si vedrebbe.
  // righe: i tracciati sono righe di riempimento già pronte, non contorni.
  S.svgFoglio = (foglio, p, incisioni = [], righe = false) => documento(
    foglio.w, foglio.h,
    p.numeri ? foglio.pezzi.filter((z, i) => !z.fuori && !incisioni[i]).map((z) => scritta(z.nome, S.limiti(z.taglio), z)) : [],
    foglio.pezzi.flatMap((z) => [...z.fori, z.taglio]).map(percorso), // i fori prima del contorno
    incisioni.filter(Boolean), righe,
  );

  // ---- Provino ----

  // Due pezzi larghi 50 mm: da un lato la giunzione scelta, dall'altro i denti degli spigoli
  // oppure, con gli spigoli a croce o a fessure, una fessura larga quanto il legno.
  S.pezziProvino = function (p) {
    const n = Math.max(3, 2 * Math.round((50 / p.dente - 1) / 2) + 1), passo = 50 / n, s = S.svaso(p, passo);
    const pezzo = (resto) => {
      const alto = p.profondita, corpo = alto + 30, basso = corpo + p.spessore;
      const pt = [];
      for (let i = 0; i < n; i++) { const y = i % 2 === resto ? 0 : alto; pt.push([i ? i * passo - s : 0, y], [i < n - 1 ? (i + 1) * passo + s : 50, y]); }
      if (p.spigoli !== 'denti') {
        const x = (50 - p.spessore) / 2, y = corpo - 12;
        pt.push([50, corpo], [50 - x, corpo], [50 - x, y], [x, y], [x, corpo], [0, corpo]);
      } else for (let i = n - 1; i >= 0; i--) { const y = i % 2 === resto ? basso : corpo; pt.push([(i + 1) * passo, y], [i * passo, y]); }
      return S.allarga(pt, p.kerf / 2);
    };
    return [pezzo(0), pezzo(1)];
  };

  S.svgProvino = function (p) {
    const [a, b] = S.pezziProvino(p).map(accosta);
    const m = p.margine, A = sposta(a, m, m), ba = S.limiti(A);
    const B = sposta(b, ba.x + ba.w + p.distanza, m), bb = S.limiti(B);
    return documento(bb.x + bb.w + m, m * 2 + ba.h, [scritta('50 MM', { x: ba.x, y: m + p.profondita, w: ba.w, h: 18 })], [percorso(A), percorso(B)]);
  };

  // ---- ZIP senza compressione ----

  const TABELLA = Array.from({ length: 256 }, (_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    return n >>> 0;
  });
  const crc32 = (dati) => {
    let c = 0xffffffff;
    for (const x of dati) c = TABELLA[(c ^ x) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };

  S.zip = function (file) {
    const cod = new TextEncoder(), parti = [], indice = [];
    let pos = 0;
    const blocco = (campi) => {
      const v = new DataView(new ArrayBuffer(campi.reduce((n, c) => n + c[0], 0)));
      let o = 0;
      for (const [byte, val] of campi) { byte === 4 ? v.setUint32(o, val, true) : v.setUint16(o, val, true); o += byte; }
      return new Uint8Array(v.buffer);
    };
    for (const f of file) {
      const nome = cod.encode(f.nome), dati = f.dati || cod.encode(f.testo); // testo, o byte già pronti
      // versione, UTF-8, nessuna compressione, ora 0, data 1/1/1980, crc, dimensioni, nome, extra
      const comuni = [[2, 20], [2, 0x0800], [2, 0], [2, 0], [2, 33], [4, crc32(dati)], [4, dati.length], [4, dati.length], [2, nome.length], [2, 0]];
      indice.push(blocco([[4, 0x02014b50], [2, 20], ...comuni, [2, 0], [2, 0], [2, 0], [4, 0], [4, pos]]), nome);
      const testa = blocco([[4, 0x04034b50], ...comuni]);
      parti.push(testa, nome, dati);
      pos += testa.length + nome.length + dati.length;
    }
    const lungo = indice.reduce((n, x) => n + x.length, 0);
    const fine = blocco([[4, 0x06054b50], [2, 0], [2, 0], [2, file.length], [2, file.length], [4, lungo], [4, pos], [2, 0]]);
    const esito = new Uint8Array(pos + lungo + fine.length);
    let o = 0;
    for (const x of [...parti, ...indice, fine]) { esito.set(x, o); o += x.length; }
    return esito;
  };
})();
