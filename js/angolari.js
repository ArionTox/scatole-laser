// Angolari, piastrine, maniglia, guide e divisorie da stampare in 3D: mesh chiusa di un pezzo ed esportazione in STL. Misure in mm.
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

  // Un poligono antiorario qualsiasi: si stacca ogni volta un vertice che non ha altri vertici nel suo triangolo.
  const giro = ([a, b], [c, d], [e, f]) => (c - a) * (f - b) - (d - b) * (e - a);
  function triangola(poly) {
    const q = [...poly], tri = [];
    while (q.length > 3) {
      const i = q.findIndex((p, k) => {
        const a = q[(k + q.length - 1) % q.length], b = q[(k + 1) % q.length];
        return giro(a, p, b) > 1e-6 && !q.some((c) => c !== a && c !== p && c !== b && giro(a, p, c) > -1e-9 && giro(p, b, c) > -1e-9 && giro(b, a, c) > -1e-9);
      });
      if (i < 0) throw new Error('Contorno non valido.');
      tri.push([q[(i + q.length - 1) % q.length], q[i], q[(i + 1) % q.length]]);
      q.splice(i, 1);
    }
    return [...tri, q];
  }

  // Una lastra: il contorno (antiorario, senza fori) alto "alto". Si calcola una volta per contorno.
  const prismi = new WeakMap();
  S.prisma = function (contorno, alto) {
    if (prismi.get(contorno)?.alto !== alto) {
      const su = (z) => ([x, y]) => [x, y, z], mesh = triangola(contorno).flatMap((t) => [t.map(su(alto)), t.map(su(0)).reverse()]);
      contorno.forEach((a, i) => {
        const b = contorno[(i + 1) % contorno.length];
        mesh.push([su(0)(a), su(0)(b), su(alto)(b)], [su(0)(a), su(alto)(b), su(alto)(a)]);
      });
      prismi.set(contorno, { alto, mesh });
    }
    return prismi.get(contorno).mesh;
  };

  // Dove passano le viti: l'asse, e il punto in cui entrano nella faccia che tocca il legno.
  S.vitiAngolare = ({ tipo, chiuso, c, cz, lato, largo, quota = largo / 2, fori }) => (fori ? fori.map(([x, y]) => ({ asse: 2, punto: [x, y, 0] })) : largo
    ? [-c, c].map((k) => ({ asse: 2, punto: [lato / 2 + k, quota, 0] }))
    : [{ asse: 0, punto: [0, c, cz] }, { asse: 1, punto: [c, 0, cz] }, ...(tipo === 'basso' && !chiuso ? [{ asse: 2, punto: [c, c, 0] }] : [])]);

  // Triangoli [[x,y,z] x 3] in coordinate locali, antiorari visti da fuori.
  S.meshAngolare = function (m) {
    if (m.tipo === 'divisoria') return S.prisma(m.contorno, m.alto);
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

    if (m.tipo === 'guida') { // un profilo lungo y: ala con le viti e canale. Si divide a metà tra una vite e l'altra
      const { largo, ala: a, sponda, fondo, fori } = m, b = a + sponda, c = lato - sponda;
      const profilo = [[0, 0], [a, 0], [lato, 0], [lato, alto], [c, alto], [c, fondo], [b, fondo], [b, alto], [a, alto], [a, F], [0, F]];
      fori.forEach(([x, y], i) => {
        const da = i ? (fori[i - 1][1] + y) / 2 : 0, fin = i < fori.length - 1 ? (y + fori[i + 1][1]) / 2 : largo, base = rettangolo(0, da, a, fin);
        ala(2, [x, y], base, base);
        profilo.forEach((p, k) => {
          const q = profilo[(k + 1) % profilo.length], [A, B, C, D] = [[p, da], [q, da], [q, fin], [p, fin]].map(([[u, w], v]) => [u, v, w]);
          if (k && k !== 9) mesh.push([A, C, B], [A, D, C]); // le due facce dell'ala ci sono già, con i fori
        });
      });
      for (const t of triangola(profilo)) { mesh.push(t.map(([u, w]) => [u, 0, w]), t.map(([u, w]) => [u, largo, w]).reverse()); }
      return mesh;
    }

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

    if (m.gola) { // maniglia a gola: un profilo a J, con l'incavo tra il labbro e il legno. Qui è aperto in alto, come si stampa; montata è capovolta
      const { largo, labbro, base, fondo } = m, g = alto - labbro, r = Math.min(g, 6), meta = lato / 2;
      const arco = (n, da, a, cy, cz, raggio) => Array.from({ length: n + 1 }, (_, i) => {
        const w = da + (i * (a - da)) / n;
        return [cy + raggio * Math.cos(w), cz + raggio * Math.sin(w)];
      });
      // In (y, z): lungo il legno, giù nell'incavo, su per il labbro, la punta tonda e il davanti.
      const profilo = [[0, 0], [base, 0], ...(g - r > 1e-6 ? [[base, g - r]] : []), ...arco(8, Math.PI, Math.PI / 2, base + r, g - r, r).slice(1),
        ...arco(12, -Math.PI / 2, Math.PI / 2, largo - labbro / 2, alto - labbro / 2, labbro / 2), [0, alto]];
      const giro = [profilo.at(-1), ...profilo.slice(0, -1)];
      faccia(0, 0, -1, ventaglio(giro));
      faccia(0, lato, 1, ventaglio(giro));
      S.vitiAngolare(m).forEach(({ punto: [x, y] }, i) => {
        const a = i * meta, b = a + meta, d = m.dado / 2, foro = cerchio(LATI, m.foro / 2, 0, [x, y]);
        profilo.slice(1, -1).forEach((p, j) => {
          const q = profilo[j + 2];
          mesh.push([[a, ...p], [a, ...q], [b, ...q]], [[a, ...p], [b, ...q], [b, ...p]]);
        });
        // Il foro della vite è cieco. Il dado entra in una fessura dal lato opposto all'incavo, che finisce a punta e si stampa senza supporti.
        const cava = [[x - d, 0], [x + d, 0], [x + d, y + d / Math.sqrt(3)], [x, y + (2 * d) / Math.sqrt(3)], [x - d, y + d / Math.sqrt(3)]];
        faccia(2, 0, -1, corona(rettangolo(a, 0, b, base), foro));
        parete(2, foro, 0, sede);
        faccia(2, sede, 1, corona(cava, foro));
        cava.slice(1).forEach((p, j) => {
          const q = cava[(j + 2) % 5];
          mesh.push([punto(2, p, sede), punto(2, q, F), punto(2, q, sede)], [punto(2, p, sede), punto(2, p, F), punto(2, q, F)]);
        });
        faccia(2, F, -1, corona(cava, foro));
        parete(2, foro, F, fondo);
        faccia(2, fondo, -1, ventaglio(foro));
        faccia(1, 0, -1, corona(rettangolo(0, a, alto, b), rettangolo(sede, x - d, F, x + d)));
      });
      return mesh;
    }

    if (m.tipo === 'maniglia') {
      const { largo, piede, gamba } = m, A = 2 * piede, P = A + gamba, R = 16, SMUSSO = 2;
      // Due piedi come mezze piastrine: x lungo la maniglia, z via dal legno.
      S.vitiAngolare(m).forEach(({ punto: [x, y] }, i) => {
        const a = i * (lato - A), b = a + A, meta = rettangolo(a, 0, b, largo), [c, d] = i ? [lato - P, a] : [b, P], filo = i ? a : b;
        ala(2, [x, y], meta, meta);
        faccia(0, i ? lato : 0, i ? 1 : -1, ventaglio(rettangolo(0, 0, largo, F)));
        faccia(2, 0, -1, ventaglio(rettangolo(c, 0, d, largo))); // sotto la gamba
        for (const [quota, verso] of [[0, -1], [largo, 1]]) {
          faccia(1, quota, verso, ventaglio(rettangolo(0, a, F, b)));
          faccia(1, quota, verso, [[[0, c], [F, filo], [0, d]]]);
        }
      });
      // L'arco: coppie di punti (x, z), fuori e dentro. Gli spigoli sono smussati, per la mano.
      const curva = Array.from({ length: 9 }, (_, i) => {
        const g = Math.PI - (i * Math.PI) / 16, su = (r) => [A + R + r * Math.cos(g), alto - R + r * Math.sin(g)];
        return [su(R), su(R - gamba)];
      });
      const mezza = [[[A, F], [P, 0]], ...curva], specchio = ([x, z]) => [lato - x, z];
      const giri = [...mezza, ...mezza.map((k) => k.map(specchio)).reverse()].map(([e, d], i, tutti) => {
        const s = i && i < tutti.length - 1 ? SMUSSO : 0, verso = [d[0] - e[0], d[1] - e[1]].map((n) => (n * s) / gamba);
        const p = ([x, z], y, k) => [x + k * verso[0], y, z + k * verso[1]];
        return [p(e, s, 0), p(e, largo - s, 0), p(e, largo, 1), p(d, largo, -1), p(d, largo - s, 0), p(d, s, 0), p(d, 0, -1), p(e, 0, 1)];
      });
      const uguali = (a, b) => a.every((n, k) => Math.abs(n - b[k]) < 1e-9);
      giri.slice(1).forEach((b, i) => giri[i].forEach((p, j) => {
        const k = (j + 1) % 8, a = giri[i];
        for (const tri of [[p, b[k], a[k]], [p, b[j], b[k]]]) if (tri.every((q, h) => !uguali(q, tri[(h + 1) % 3]))) mesh.push(tri);
      }));
      return mesh;
    }

    for (const k of [0, 1, 2]) {
      const u = (k + 1) % 3, v = (k + 2) % 3;
      const profilo = ventaglio([[F, F], [F, lato], [0, lato], [0, 0], [lato, 0], [lato, F]]);
      if (k === 2 && m.chiuso) { // l'ala sul fondo è piena, senza vite
        faccia(k, 0, -1, ventaglio(rettangolo(0, 0, lato, lato)));
        faccia(k, F, 1, ventaglio(rettangolo(F, F, lato, lato)));
      } else if (k < 2 || basso) {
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
      const sdraiata = tipo === 'maniglia'; // sul lato che va in basso: così non servono supporti
      if (i && (i % PER_RIGA === 0 || sdraiata)) { x = 0; y += fila + DISTANZA; fila = 0; }
      const dx = x, dy = y;
      for (const t of (mesh[tipo] = mesh[tipo] || S.meshAngolare(m))) tutti.push(t.map(([a, b, c]) => (sdraiata ? [a + dx, m.alto - c + dy, b] : [a + dx, b + dy, c])));
      x += m.lato + DISTANZA;
      fila = Math.max(fila, sdraiata ? m.alto : m.largo || m.lato);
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
