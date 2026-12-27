// Incisioni di testi e texture: parte senza canvas. Richiede geometria.js.
//
// Testi e immagini si disegnano in un "campo" di punti (0 = legno, 255 = inciso), si ritagliano
// sulla forma del pezzo e si ricalcano: il file contiene solo tracciati, mai testo o foto.
(function () {
  'use strict';
  const S = globalThis.Scatola;
  const SOGLIA = 128;

  // ---- Voci ----

  S.LIMITI_VOCE = { x: [-2500, 2500], y: [-2500, 2500], angolo: [-360, 360], altezza: [2, 1000], larghezza: [5, 4000], soglia: [1, 255] };
  const PANNELLI = ['fronte', 'retro', 'sinistra', 'destra', 'fondo'];

  // Copia di una voce letta dalla memoria, con i soli campi noti; null se non è valida.
  S.voceSana = function (v) {
    if (!v || typeof v !== 'object' || typeof v.id !== 'string' || !PANNELLI.includes(v.pannello)) return null;
    const testo = v.tipo === 'testo';
    if (!testo && v.tipo !== 'texture') return null;
    const numeri = ['x', 'y', 'angolo', ...(testo ? ['altezza'] : ['larghezza', 'soglia'])];
    if (!numeri.every((c) => Number.isFinite(v[c]) && v[c] >= S.LIMITI_VOCE[c][0] && v[c] <= S.LIMITI_VOCE[c][1])) return null;
    const base = { id: v.id, tipo: v.tipo, pannello: v.pannello, x: v.x, y: v.y, angolo: v.angolo };
    if (testo) return typeof v.testo === 'string' && typeof v.font === 'string' ? { ...base, testo: v.testo.slice(0, 500), font: v.font, altezza: v.altezza } : null;
    if (typeof v.immagine !== 'string' || !['netto', 'puntini'].includes(v.modo)) return null;
    return { ...base, immagine: v.immagine, larghezza: v.larghezza, ripeti: v.ripeti === true, modo: v.modo, soglia: v.soglia, inverti: v.inverti === true };
  };

  // Dalla faccia vista di fronte (x verso destra, y verso il basso) al foglio, come matrice del canvas.
  S.matrice = ({ ruotato, dx, dy }) => (ruotato ? [0, 1, -1, 0, dx, dy] : [1, 0, 0, 1, dx, dy]);

  // ---- Ricalco (marching squares) ----

  // Contorni chiusi delle zone incise, in mm. "res" = punti per mm.
  S.traccia = function ({ W, H, dati }, res, tolleranza = 0.02) {
    const passo = W + 2;
    const val = (i, j) => (i < 0 || j < 0 || i >= W || j >= H ? 0 : dati[j * W + i]);
    // Lato tra (i, j) e il punto a destra (0) o sotto (1).
    const lato = (i, j, k) => 2 * ((j + 1) * passo + i + 1) + k;
    const dopo = new Map();
    for (let j = -1; j < H; j++) {
      let a = 0, d = 0;
      for (let i = -1; i < W; i++) {
        const b = val(i + 1, j), c = val(i + 1, j + 1);
        const codice = (a >= SOGLIA) | ((b >= SOGLIA) << 1) | ((c >= SOGLIA) << 2) | ((d >= SOGLIA) << 3);
        if (codice && codice !== 15) {
          const su = lato(i, j, 0), giu = lato(i, j + 1, 0), sx = lato(i, j, 1), dx = lato(i + 1, j, 1);
          const pieno = a + b + c + d >= 4 * SOGLIA;
          switch (codice) {
            case 1: dopo.set(su, sx); break;
            case 2: dopo.set(dx, su); break;
            case 3: dopo.set(dx, sx); break;
            case 4: dopo.set(giu, dx); break;
            case 5: if (pieno) { dopo.set(su, dx); dopo.set(giu, sx); } else { dopo.set(su, sx); dopo.set(giu, dx); } break;
            case 6: dopo.set(giu, su); break;
            case 7: dopo.set(giu, sx); break;
            case 8: dopo.set(sx, giu); break;
            case 9: dopo.set(su, giu); break;
            case 10: if (pieno) { dopo.set(sx, su); dopo.set(dx, giu); } else { dopo.set(dx, su); dopo.set(sx, giu); } break;
            case 11: dopo.set(dx, giu); break;
            case 12: dopo.set(sx, dx); break;
            case 13: dopo.set(su, dx); break;
            case 14: dopo.set(sx, su); break;
          }
        }
        a = b; d = c;
      }
    }
    const punto = (id) => {
      const k = id % 2, n = (id - k) / 2, i = (n % passo) - 1, j = Math.floor(n / passo) - 1;
      const a = val(i, j), b = k ? val(i, j + 1) : val(i + 1, j), t = (SOGLIA - 0.5 - a) / (b - a);
      return [(i + 0.5 + (k ? 0 : t)) / res, (j + 0.5 + (k ? t : 0)) / res];
    };
    const esito = [];
    for (const inizio of dopo.keys()) {
      const giro = [];
      for (let q = inizio; dopo.has(q);) { giro.push(punto(q)); const n = dopo.get(q); dopo.delete(q); q = n; }
      const s = semplifica(giro, tolleranza);
      if (s.length > 2 && S.area(s) > 0.005) esito.push(s);
    }
    return esito;
  };

  // Douglas-Peucker su un contorno chiuso, spezzato nel punto più lontano dal primo.
  function semplifica(pt, tol) {
    const n = pt.length;
    if (n < 5) return pt;
    let lontano = 0, max = 0;
    for (let i = 1; i < n; i++) { const d = Math.hypot(pt[i][0] - pt[0][0], pt[i][1] - pt[0][1]); if (d > max) { max = d; lontano = i; } }
    const tieni = new Uint8Array(n + 1);
    tieni[0] = tieni[lontano] = 1;
    const pila = [[0, lontano], [lontano, n]];
    while (pila.length) {
      const [a, b] = pila.pop(), [ax, ay] = pt[a], [bx, by] = pt[b % n];
      const l = Math.hypot(bx - ax, by - ay) || 1e-9;
      let peggio = tol, k = -1;
      for (let i = a + 1; i < b; i++) {
        const d = Math.abs((pt[i][0] - ax) * (by - ay) - (pt[i][1] - ay) * (bx - ax)) / l;
        if (d > peggio) { peggio = d; k = i; }
      }
      if (k > 0) { tieni[k] = 1; pila.push([a, k], [k, b]); }
    }
    return pt.filter((_, i) => tieni[i]);
  }

  // Riempimento con righe orizzontali [x0, x1, y], alternate nei due versi. In Falcon Design Space il
  // riempimento è un'impostazione del livello: un SVG non può sceglierlo, le righe sì.
  S.righe = function (polys, passo) {
    const incroci = new Map(); // numero della riga -> ascisse in cui attraversa un contorno
    for (const q of polys) q.forEach(([x0, y0], i) => {
      const [x1, y1] = q[(i + 1) % q.length];
      const da = Math.ceil(Math.min(y0, y1) / passo - 0.5), a = Math.ceil(Math.max(y0, y1) / passo - 0.5);
      for (let k = da; k < a; k++) {
        if (!incroci.has(k)) incroci.set(k, []);
        incroci.get(k).push(x0 + (((k + 0.5) * passo - y0) * (x1 - x0)) / (y1 - y0));
      }
    });
    const esito = [];
    [...incroci.keys()].sort((a, b) => a - b).forEach((k, n) => {
      const xs = incroci.get(k).sort((a, b) => a - b), y = (k + 0.5) * passo, riga = [];
      for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > 0.02) riga.push(n % 2 ? [xs[i + 1], xs[i], y] : [xs[i], xs[i + 1], y]);
      esito.push(...(n % 2 ? riga.reverse() : riga));
    });
    return esito;
  };

  const corto = (n) => String(Math.round(n * 100) / 100 || 0);
  S.tracciato = (polys) => polys.map((q) => `M${q.map(([x, y]) => `${corto(x)},${corto(y)}`).join(' ')}Z`).join('');
  S.tracciatoRighe = (righe) => righe.map(([a, b, y]) => { const v = String(Math.round(y * 1000) / 1000); return `M${corto(a)},${v}L${corto(b)},${v}`; }).join('');
})();
