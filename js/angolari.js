// Angolari e piastrine da stampare in 3D: mesh chiusa di un pezzo ed esportazione in STL. Misure in mm.
//
// Le facce perpendicolari all'asse k si descrivono in 2D sugli assi (u, v) = (k+1, k+2) modulo 3:
// un contorno antiorario ha così la normale verso +k.
(function () {
  'use strict';
  const S = (globalThis.Scatola = globalThis.Scatola || {});
  const LATI = 32, PER_RIGA = 4, DISTANZA = 5;
  // Primo vertice dell'esagono: una punta verso z nelle ali verticali, sulla diagonale in quella del fondo.
  // Il pezzo resta così simmetrico rispetto a x = y e va bene in tutti e quattro gli angoli.
  const FASE = [Math.PI / 2, 0, Math.PI / 4];

  const cerchio = (n, r, fase, [a, b]) => Array.from({ length: n }, (_, i) => {
    const g = fase + (i * 2 * Math.PI) / n;
    return [a + r * Math.cos(g), b + r * Math.sin(g)];
  });
  const rettangolo = (a, b, c, d) => [[a, b], [c, b], [c, d], [a, d]];

  // Ventaglio dal primo vertice, che deve vedere tutti gli altri.
  const ventaglio = (q) => q.slice(2).map((p, i) => [q[0], q[i + 1], p]);

  // Contorno convesso con un foro convesso: ogni lato si unisce al vertice del foro che gli è più vicino,
  // ogni spigolo del contorno ai lati del foro rimasti in mezzo.
  function corona(q, foro) {
    const dopo = (i) => (i + 1) % q.length, tri = [];
    const vicino = q.map(([a, b], i) => {
      const [c, d] = q[dopo(i)], verso = foro.map(([x, y]) => x * (d - b) - y * (c - a));
      return verso.indexOf(Math.max(...verso));
    });
    q.forEach((p, i) => {
      const s = q[dopo(i)];
      tri.push([p, s, foro[vicino[i]]]);
      for (let j = vicino[i]; j !== vicino[dopo(i)];) {
        const k = (j + 1) % foro.length;
        tri.push([s, foro[k], foro[j]]);
        j = k;
      }
    });
    return tri;
  }

  // Dove passano le viti: l'asse, e il punto in cui entrano nella faccia che tocca il legno.
  S.vitiAngolare = ({ tipo, c, cz, lato, largo }) => (tipo === 'piastrina'
    ? [-c, c].map((k) => ({ asse: 2, punto: [lato / 2 + k, largo / 2, 0] }))
    : [{ asse: 0, punto: [0, c, cz] }, { asse: 1, punto: [c, 0, cz] }, ...(tipo === 'basso' ? [{ asse: 2, punto: [c, c, 0] }] : [])]);

  // Triangoli [[x,y,z] x 3] in coordinate locali, antiorari visti da fuori.
  S.meshAngolare = function (m) {
    const { lato, alto, F, sede } = m, basso = m.tipo === 'basso', mesh = [];
    const fine = [lato, lato, alto], interno = [F, F, basso ? F : 0], centro = [m.c, m.c, m.cz];
    const punto = (k, [a, b], quota) => {
      const p = [];
      p[k] = quota; p[(k + 1) % 3] = a; p[(k + 2) % 3] = b;
      return p;
    };
    const faccia = (k, quota, verso, tri) => tri.forEach((t) => {
      const q = t.map((p) => punto(k, p, quota));
      mesh.push(verso > 0 ? q : q.reverse());
    });
    const parete = (k, giro, da, a) => giro.forEach((p, i) => { // superficie di un foro, rivolta verso l'asse
      const q = giro[(i + 1) % giro.length];
      mesh.push([punto(k, p, da), punto(k, q, a), punto(k, q, da)], [punto(k, p, da), punto(k, p, a), punto(k, q, a)]);
    });

    // Un'ala con il suo foro, dal legno (quota 0) alla tasca del dado (quota F).
    const ala = (k, asse, esterna, interna) => {
      const foro = cerchio(LATI, m.foro / 2, FASE[k], asse);
      const tasca = cerchio(6, m.dado / 2 / Math.cos(Math.PI / 6), FASE[k], asse);
      faccia(k, 0, -1, corona(esterna, foro));
      parete(k, foro, 0, sede);
      faccia(k, sede, 1, corona(tasca, foro));
      parete(k, tasca, sede, F);
      faccia(k, F, 1, corona(interna, tasca));
    };

    if (m.tipo === 'piastrina') { // due metà affiancate, una per vite
      const { largo } = m;
      S.vitiAngolare(m).forEach(({ punto: [x, y] }, i) => {
        const a = (i * lato) / 2, b = a + lato / 2, meta = rettangolo(a, 0, b, largo);
        ala(2, [x, y], meta, meta);
        faccia(1, 0, -1, ventaglio(rettangolo(0, a, F, b)));
        faccia(1, largo, 1, ventaglio(rettangolo(0, a, F, b)));
      });
      faccia(0, 0, -1, ventaglio(rettangolo(0, 0, largo, F)));
      faccia(0, lato, 1, ventaglio(rettangolo(0, 0, largo, F)));
      return mesh;
    }

    for (const k of [0, 1, 2]) {
      const u = (k + 1) % 3, v = (k + 2) % 3;
      const profilo = ventaglio([[F, F], [F, lato], [0, lato], [0, 0], [lato, 0], [lato, F]]);
      if (k < 2 || basso) {
        ala(k, [centro[u], centro[v]], rettangolo(0, 0, fine[u], fine[v]), rettangolo(interno[u], interno[v], fine[u], fine[v]));
      } else faccia(k, 0, -1, profilo);
      // Bordo opposto: a L, oppure l'estremità di un'ala se il pezzo non ha il fondo.
      faccia(k, fine[k], 1, k === 2 || basso ? profilo : ventaglio(rettangolo(0, 0, u === 2 ? alto : F, v === 2 ? alto : F)));
    }
    return mesh;
  };

  // STL binario: un pezzo per ogni posto, in file da quattro, già appoggiato sul piano di stampa.
  S.stlAngolari = function (angolari) {
    const mesh = {}, tutti = [];
    let x = 0, y = 0, fila = 0;
    angolari.posti.forEach(({ tipo }, i) => {
      const m = angolari[tipo];
      if (i && i % PER_RIGA === 0) { x = 0; y += fila + DISTANZA; fila = 0; }
      const dx = x, dy = y;
      for (const t of (mesh[tipo] = mesh[tipo] || S.meshAngolare(m))) tutti.push(t.map(([a, b, c]) => [a + dx, b + dy, c]));
      x += m.lato + DISTANZA;
      fila = Math.max(fila, m.largo || m.lato);
    });

    const dati = new Uint8Array(84 + 50 * tutti.length), vista = new DataView(dati.buffer);
    [...'Pezzi per viti M3x12, misure in mm'].forEach((l, i) => { dati[i] = l.charCodeAt(0); });
    vista.setUint32(80, tutti.length, true);
    tutti.forEach((t, i) => {
      const [a, b, c] = t, e = b.map((n, k) => n - a[k]), f = c.map((n, k) => n - a[k]);
      const n = [0, 1, 2].map((k) => e[(k + 1) % 3] * f[(k + 2) % 3] - e[(k + 2) % 3] * f[(k + 1) % 3]);
      const l = Math.hypot(...n);
      [...n.map((w) => w / l), ...a, ...b, ...c].forEach((w, j) => vista.setFloat32(84 + 50 * i + 4 * j, w, true));
    });
    return dati;
  };
})();
