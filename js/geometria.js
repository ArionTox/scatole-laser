// Geometria della scatola: pannelli, denti e divisione a pettine. Misure in mm.
//
// Coordinate dei pannelli (u, v): fronte e retro = (x, z), sinistra e destra = (y, z), fondo = (x, y).
// Ogni pannello è una griglia di celle, ognuna assegnata a un pezzo: i contorni si ricavano
// dalla griglia, quindi pezzi vicini sono complementari per costruzione.
(function () {
  'use strict';
  const S = (globalThis.Scatola = globalThis.Scatola || {});
  const EPS = 1e-6;
  const SFALSAMENTO = 30;

  S.INIZIALI = Object.freeze({
    lunghezza: 600, larghezza: 250, altezza: 150, misure: 'esterne', spessore: 3, spigoli: 'denti', giunzione: 'pettine',
    dente: 10, profondita: 10, kerf: 0.1, sporgenza: 10, rialzo: 0,
    areaX: 358, areaY: 268, margine: 5, distanza: 3, foglio: 'misura', numeri: true,
    riempimento: 'righe', passo: 0.1, angolari: 'nessuno', piastrine: false, maniglia: 'nessuna', manigliaAFilo: false, legno: 8,
    divisorie: 0, divisorieTipo: 'laser', distanze: 'uguali', scomparti: Object.freeze([]),
  });

  // Accetta sia la virgola sia il punto decimale; al millesimo, come gli SVG.
  S.numero = (s) => (/^\s*-?\d+([.,]\d+)?\s*$/.test(s) ? Math.round(Number(s.trim().replace(',', '.')) * 1000) / 1000 : NaN);

  const CAMPI = {
    spessore: [1, 10], dente: [5, 60], profondita: [4, 30], kerf: [0, 1],
    areaX: [100, 2000], areaY: [100, 2000], margine: [0, 50], distanza: [1, 20],
    sporgenza: [5, 40],
  };
  const LATO_MAX = 2000;
  const PEZZI_MAX = 400; // oltre, la pagina resterebbe bloccata per secondi
  const scrivi = (n) => String(Math.round(n * 1000) / 1000).replace('.', ',');
  // Limiti al millesimo, come i campi: il valore scritto nel messaggio è sempre accettato.
  const almeno = (n) => Math.ceil(n * 1000 - EPS) / 1000, alPiu = (n) => Math.floor(n * 1000 + EPS) / 1000;

  // Distanza del fondo dal bordo inferiore: 0 = a filo (solo con gli spigoli a denti).
  // Sopra lo zero il fondo entra in mortase chiuse, che hanno bisogno di legno sotto e sopra.
  const rialzoMinimo = (t) => Math.max(3, t);
  S.rialzoConsigliato = (p) => Math.max(5, 2 * (p.spessore > 0 ? p.spessore : S.INIZIALI.spessore));

  // Angolari stampati in 3D, fissati da fuori con viti M3×12: oltre questo spessore il dado non fa presa.
  const SPESSORE_VITI = 6.3;
  // Legno tra un foro e qualunque taglio: quello scelto, e meno solo se una giunzione è nel punto sbagliato.
  const LEGNO_MINIMO = 5;
  const conAngolari = (p, tipo) => p.angolari === 'entrambi' || p.angolari === tipo;
  const conViti = (p) => p.divisorie > 0 || p.piastrine || p.maniglia !== 'nessuna' || conAngolari(p, 'basso') || conAngolari(p, 'alto');

  // Vero se accanto a questa faccia le altre pareti sporgono: a croce sempre, a fessure solo ai lati.
  S.latiSporgenti = (p, id) => p.spigoli === 'croce' || (p.spigoli === 'fessure' && (id === 'sinistra' || id === 'destra'));

  // Divisorie in piedi da Fronte a Retro, sfilabili: scorrono in guide stampate. Piano della stampante 256 × 256 mm.
  const DIVISORIE_MAX = 20, SCOMPARTO_MIN = 5, STAMPABILE = 250, GUIDA_MAX = 240;
  const GIOCO = 0.5, SPONDA = 2.4, FONDO_GUIDA = 2, ALTA_GUIDA = 12; // del canale: spazio in più, pareti, base, altezza totale
  // Misura di Fronte da spigolo a spigolo, e quanto resta agli scomparti tolte le divisorie.
  const lungaDaSpigolo = (p) => p.lunghezza + (p.misure === 'interne' ? 2 * p.spessore : p.spigoli === 'denti' ? 0 : -2 * p.sporgenza);
  S.spazioScomparti = (p) => lungaDaSpigolo(p) - (2 + p.divisorie) * p.spessore;
  // Larghezze degli scomparti da Sinistra a Destra: l'ultimo è quello che resta.
  S.larghezzeScomparti = (p) => {
    const spazio = S.spazioScomparti(p);
    if (p.distanze === 'uguali') return Array(p.divisorie + 1).fill(spazio / (p.divisorie + 1));
    const scelti = p.scomparti.slice(0, p.divisorie);
    return [...scelti, spazio - scelti.reduce((a, n) => a + n, 0)];
  };

  S.valida = function (p) {
    const errori = {}, croce = p.spigoli === 'croce', sporge = croce || p.spigoli === 'fessure';
    const controlla = (campo, minimo, massimo) => {
      const v = p[campo], min = almeno(minimo), max = alPiu(massimo);
      if (!Number.isFinite(v)) errori[campo] = 'Inserisci un numero.';
      else if (v < min) errori[campo] = `Il minimo è ${scrivi(min)} mm.`;
      else if (v > max) errori[campo] = `Il massimo è ${scrivi(max)} mm.`;
    };
    for (const [campo, [min, max]] of Object.entries(CAMPI))
      if (campo !== 'sporgenza' || sporge) controlla(campo, min, max);
    if (p.riempimento === 'righe') controlla('passo', 0.05, 1);
    if (conViti(p)) controlla('legno', LEGNO_MINIMO, 25);

    if (!errori.spessore && p.spessore > SPESSORE_VITI && conViti(p))
      errori.spessore = `Con le viti M3×12 il massimo è ${scrivi(SPESSORE_VITI)} mm.`;

    const t = errori.spessore ? S.INIZIALI.spessore : p.spessore;
    const minimo = Math.max(20, 2 * t + 3 * Math.max(t, 5)); // spazio per almeno 3 denti
    const interne = p.misure === 'interne', o = errori.sporgenza ? S.INIZIALI.sporgenza : p.sporgenza;
    controlla('lunghezza', minimo + (interne ? -2 * t : sporge ? 2 * o : 0), LATO_MAX);
    controlla('larghezza', minimo + (interne ? -2 * t : croce ? 2 * o : 0), LATO_MAX);
    controlla('altezza', (croce ? Math.max(minimo, 4 * t + 20) : minimo) - (interne ? t : 0), LATO_MAX);
    if (croce || p.rialzo !== 0) {
      const min = rialzoMinimo(t), max = interne ? 1000 : errori.altezza ? LATO_MAX : p.altezza - t - 10;
      controlla('rialzo', min, max);
      if (!croce && p.rialzo < min) errori.rialzo = `Metti 0 (fondo a filo) oppure almeno ${scrivi(min)} mm.`;
    }

    if (!Number.isInteger(p.divisorie) || p.divisorie < 0 || p.divisorie > DIVISORIE_MAX) errori.divisorie = `Inserisci un numero intero da 0 a ${DIVISORIE_MAX}.`;
    else if (p.divisorie && p.distanze === 'scelte' && !['lunghezza', 'spessore', 'sporgenza'].some((c) => errori[c])) {
      let resto = S.spazioScomparti(p);
      if (resto < (p.divisorie + 1) * SCOMPARTO_MIN) errori.divisorie = 'Non c\'è posto per tutte. Mettine meno o allunga la scatola.';
      else for (let i = 0; i < p.divisorie; i++) {
        const v = p.scomparti[i], campo = `scomparto-${i + 1}`, max = alPiu(resto - (p.divisorie - i) * SCOMPARTO_MIN);
        if (!Number.isFinite(v)) errori[campo] = 'Inserisci un numero.';
        else if (v < SCOMPARTO_MIN) errori[campo] = `Il minimo è ${SCOMPARTO_MIN} mm.`;
        else if (v > max) errori[campo] = max < SCOMPARTO_MIN ? 'Non c\'è più spazio. Riduci gli scomparti prima di questo.' : `Il massimo è ${scrivi(max)} mm.`;
        if (errori[campo]) break;
        resto -= v;
      }
    }

    if (!['areaX', 'areaY', 'margine', 'dente', 'profondita', 'sporgenza'].some((c) => errori[c])) {
      const serve = Math.max(90, 3 * p.dente + 2 * p.profondita) + (sporge ? p.sporgenza + p.dente : 0) + 2 * p.margine;
      for (const c of ['areaX', 'areaY'])
        if (p[c] < serve) errori[c] = `Con questi denti e questo bordo servono almeno ${scrivi(almeno(serve))} mm.`;
    }
    return errori;
  };

  // Divide [a, b] in un numero dispari di denti uguali (almeno 3), larghi circa quanto richiesto.
  function denti(a, b, larghezza) {
    const n = Math.max(3, 2 * Math.round(((b - a) / larghezza - 1) / 2) + 1);
    return { a, b, n, passo: (b - a) / n };
  }
  const indice = (d, x) => Math.min(d.n - 1, Math.max(0, Math.floor((x - d.a) / d.passo)));
  const tagli = (d) => Array.from({ length: d.n + 1 }, (_, i) => d.a + i * d.passo);
  const centri = (d) => Array.from({ length: d.n }, (_, i) => d.a + (i + 0.5) * d.passo);

  // ---- Scelta delle giunzioni ----

  // Lungo un asse: E = misura del pannello, M = spazio disponibile per un pezzo già allargato dal kerf.
  const minimoPezzi = (E, M, p) =>
    E + p.kerf <= M + EPS ? 1 : Math.max(2, Math.ceil((E - p.profondita) / (M - p.kerf - p.profondita) - EPS));

  // Un pannello occupa [a, b] lungo l'asse; "bordo" è la fascia alle estremità che la giunzione deve evitare.
  function entra(giunzioni, { a, b, bordo, M }, p) {
    const d = p.profondita, max = M - p.kerf + EPS;
    if (!giunzioni.length) return b - a <= max;
    const punti = [a, ...giunzioni, b];
    for (let i = 1; i < punti.length; i++) {
      const estremo = (i === 1) + (i === punti.length - 1);
      const nucleo = punti[i] - punti[i - 1];
      if (nucleo + d * (estremo ? 0.5 : 1) > max) return false;
      if (nucleo < (estremo ? d / 2 + bordo + 15 : d + 20)) return false;
    }
    return true;
  }

  // Giunzioni equidistanti spostate di "delta", portate al centro del dente di spigolo più vicino.
  function posizioni(n, delta, { a, b }, candidati) {
    return Array.from({ length: n - 1 }, (_, i) => {
      const ideale = a + ((b - a) * (i + 1)) / n + delta;
      return candidati.reduce((m, c) => (Math.abs(c - ideale) < Math.abs(m - ideale) ? c : m));
    });
  }

  // Giunzioni di due pannelli A e B che condividono uno spigolo.
  function giunzioni(A, B, candidati, p) {
    const nA = minimoPezzi(A.b - A.a, A.M, p), nB = minimoPezzi(B.b - B.a, B.M, p);
    const prove = [];
    for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) {
      if ((nA === 1 && a) || (nB === 1 && b)) continue; // chi entra intero non si divide
      prove.push([nA + a, nB + b]);
    }
    prove.sort((x, y) => x[0] + x[1] - y[0] - y[1]);
    let riserva = null;
    for (const [a, b] of prove) for (const delta of [30, 25, 20, 15, 0, -15, -25]) {
      const gA = posizioni(a, delta, A, candidati), gB = posizioni(b, -delta, B, candidati);
      if (!entra(gA, A, p) || !entra(gB, B, p)) continue;
      if (gA.every((x) => gB.every((y) => Math.abs(x - y) >= SFALSAMENTO - EPS))) return { gA, gB, sfalsate: true };
      riserva = riserva || { gA, gB, sfalsate: false };
    }
    if (!riserva) throw new Error('Con questi valori non riesco a dividere i pannelli. Prova a ridurre la larghezza o la profondità dei denti.');
    return riserva;
  }

  // ---- Pettine ----

  // Tratti dentati di una giunzione. Nelle zone vietate (mortase, incroci) la giunzione resta dritta.
  // I tratti corti darebbero denti di 2-3 mm, fragili: si usano solo se non ce ne sono altri.
  function pettini(inizio, fine, vietate, p) {
    const tratti = [];
    let da = inizio;
    for (const [x, y] of [...vietate, [fine, fine]].sort((q, r) => q[0] - r[0])) {
      const a = Math.min(x, fine);
      if (a - da >= 6) tratti.push(denti(da, a, p.dente));
      da = Math.max(da, y);
    }
    const robusti = tratti.filter((q) => q.passo >= 4);
    return robusti.length ? robusti : tratti;
  }
  function scarto(tratti, v, d) {
    const k = tratti.find((q) => v > q.a && v < q.b);
    return k ? (indice(k, v) % 2 ? -d / 2 : d / 2) : 0;
  }

  // Quanto si allarga in punta, per lato, un dente a coda di rondine.
  S.svaso = (p, passo) => (p.giunzione === 'rondine' ? Math.min(0.15 * passo, 0.25 * p.profondita, 2.5) : 0);

  // Inclina i fianchi dei denti di una giunzione in c. "lungo" è la coordinata che la percorre.
  function inclina(attraverso, lungo, c, tratti, p) {
    const lato = attraverso - c;
    if (Math.abs(Math.abs(lato) - p.profondita / 2) > EPS) return lungo;
    for (const q of tratti) {
      const k = Math.round((lungo - q.a) / q.passo);
      if (k < 0 || k > q.n || Math.abs(q.a + k * q.passo - lungo) > EPS) continue;
      return lungo + (k % 2 ? 1 : -1) * Math.sign(lato) * S.svaso(p, q.passo);
    }
    return lungo;
  }

  // ---- Contorni ----

  const SPEZZATO = 'Un pezzo risulterebbe spezzato. Prova a cambiare la larghezza dei denti.';
  const unici = (xs) => xs.sort((a, b) => a - b).filter((x, i, a) => !i || x - a[i - 1] > EPS);

  const mezzi = (xs) => xs.slice(1).map((x, i) => (xs[i] + x) / 2);

  // Contorno esterno (antiorario) e fori (orari) di ogni pezzo, dalla griglia di celle.
  // chi(i, j) dà il pezzo della cella, o null. Il vertice (i, j) è il numero i * passo + j.
  function contorni(us, vs, chi) {
    const nu = us.length - 1, nv = vs.length - 1, passo = nv + 1;
    const cella = Array.from({ length: nu }, (_, i) => Array.from({ length: nv }, (_, j) => chi(i, j)));
    const di = (i, j) => (i < 0 || j < 0 || i >= nu || j >= nv ? null : cella[i][j]);
    const lati = new Map();
    const aggiungi = (k, i, j, i2, j2) => {
      if (!lati.has(k)) lati.set(k, new Map());
      lati.get(k).set(i * passo + j, i2 * passo + j2);
    };
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const k = cella[i][j];
      if (k === null) continue;
      if (di(i, j - 1) !== k) aggiungi(k, i, j, i + 1, j);
      if (di(i + 1, j) !== k) aggiungi(k, i + 1, j, i + 1, j + 1);
      if (di(i, j + 1) !== k) aggiungi(k, i + 1, j + 1, i, j + 1);
      if (di(i - 1, j) !== k) aggiungi(k, i, j + 1, i, j);
    }
    const esito = new Map();
    for (const [k, m] of lati) {
      const anelli = [];
      while (m.size) {
        const inizio = m.keys().next().value;
        const giro = [];
        let q = inizio;
        do {
          giro.push([Math.floor(q / passo), q % passo]);
          const dopo = m.get(q);
          m.delete(q);
          q = dopo;
        } while (q !== undefined && q !== inizio);
        if (q === undefined) throw new Error(SPEZZATO);
        const n = giro.length;
        const angoli = giro.filter((b, i) => {
          const a = giro[(i + n - 1) % n], c = giro[(i + 1) % n];
          return (a[0] === b[0]) !== (b[0] === c[0]);
        });
        anelli.push(angoli.map(([i, j]) => [us[i], vs[j]]));
      }
      const esterni = anelli.filter((x) => areaConSegno(x) > 0);
      if (esterni.length !== 1) throw new Error(SPEZZATO);
      esito.set(k, { contorno: esterni[0], fori: anelli.filter((x) => areaConSegno(x) < 0) });
    }
    return esito;
  }

  S.limiti = function (poly) {
    const xs = poly.map((q) => q[0]), ys = poly.map((q) => q[1]);
    const x = Math.min(...xs), y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  };
  // Vero se il punto sta dentro il poligono.
  S.dentro = (poly, x, y) => {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [a, b] = poly[i], [d, e] = poly[j];
      if (b > y !== e > y && x < ((d - a) * (y - b)) / (e - b) + a) c = !c;
    }
    return c;
  };
  const areaConSegno = (poly) =>
    poly.reduce((s, [x, y], i) => { const [a, b] = poly[(i + 1) % poly.length]; return s + (x * b - a * y) / 2; }, 0);
  S.area = (poly) => Math.abs(areaConSegno(poly));

  // Sposta verso l'esterno ogni lato di un contorno.
  S.allarga = function (poly, dist) {
    const segno = Math.sign(areaConSegno(poly)), n = poly.length;
    const normale = (a, b) => {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return [((b[1] - a[1]) / l) * segno, (-(b[0] - a[0]) / l) * segno];
    };
    return poly.map((q, i) => {
      const n1 = normale(poly[(i + n - 1) % n], q), n2 = normale(q, poly[(i + 1) % n]);
      const k = dist / (1 + n1[0] * n2[0] + n1[1] * n2[1]);
      return [q[0] + (n1[0] + n2[0]) * k, q[1] + (n1[1] + n2[1]) * k];
    });
  };

  // ---- Angolari ----

  const FORO = 3.4, DADO = 5.8, TASCA = 2.6;
  // "vite": nell'anteprima un clic sulla testa sceglie la faccia, non ciò che si vede attraverso il foro.
  const cerchio = (u, v) => Object.assign(Array.from({ length: 32 }, (_, i) => {
    const a = (-i * Math.PI) / 16; // orario, come gli altri fori
    return [u + (FORO / 2) * Math.cos(a), v + (FORO / 2) * Math.sin(a)];
  }), { vite: true });

  const ingombri = new WeakMap(); // scarta subito i pezzi lontani: con centinaia di pezzi il calcolo durerebbe decine di secondi
  const ingombro = (z) => { if (!ingombri.has(z)) ingombri.set(z, S.limiti(z.contorno)); return ingombri.get(z); };
  // Il pezzo che può ricevere un foro centrato in (u, v), con almeno "legno" mm intorno.
  const pezzoForabile = (pezzi, u, v, legno) => pezzi.find((z) => {
    const l = ingombro(z);
    if (u < l.x || v < l.y || u > l.x + l.w || v > l.y + l.h) return false;
    let dentro = false;
    for (const poly of [z.contorno, ...z.fori]) for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [x, y] = poly[i], dx = poly[j][0] - x, dy = poly[j][1] - y;
      const k = Math.min(1, Math.max(0, ((u - x) * dx + (v - y) * dy) / (dx * dx + dy * dy)));
      if (Math.hypot(x + k * dx - u, y + k * dy - v) < FORO / 2 + legno - EPS) return false;
      if (y > v !== y + dy > v && u < x + (dx * (v - y)) / dy) dentro = !dentro;
    }
    return dentro;
  });

  // Sceglie misure e posti degli angolari e fora i pezzi. Fronte e retro (e i due lati) hanno gli stessi fori.
  function mettiAngolari({ L, W, H, piede, pannelli, avvisi, divisorie }, p) {
    const t = p.spessore, sede = Math.min(3, 10.3 - t - 2.5), F = sede + TASCA, base = piede + t;
    const bordo = p.legno + 2, cMin = Math.max(F + 6, bordo); // dal centro del foro: 1,7 mm di raggio, poi il legno
    const cima = Math.max(9, bordo); // sotto il bordo superiore il pezzo stampato resta almeno 2 mm più in basso
    const scelte = [p.legno, 8, LEGNO_MINIMO].filter((n, i) => !i || n < p.legno), meno = cMin > F + 6 ? ', riduci il legno intorno ai fori' : '';
    let ridotto = false;
    const lato = (c) => c + 5.5, interno = Math.min(L, W) - 2 * t;
    const vuoleBasso = conAngolari(p, 'basso'), vuoleAlto = conAngolari(p, 'alto'), angoli = vuoleBasso || vuoleAlto;
    if (angoli && interno < 2 * lato(cMin) + 1 - EPS)
      throw new Error(`La scatola è troppo piccola per gli angolari: all'interno servono almeno ${scrivi(almeno(2 * lato(cMin) + 1))} mm per lato. Aumenta lunghezza o larghezza${meno}, oppure togli gli angolari.`);
    // Ingombro in altezza sopra il fondo: 1 mm di gioco tra basso e alto, e in cima il legno richiesto.
    const altezza = (c) => (vuoleAlto ? (vuoleBasso ? lato(c) + 1 : 0) + 7 + cima : c + cima);
    const serve = base + altezza(cMin);
    // Se da soli ci starebbero, lo si dice.
    const soli = vuoleBasso && vuoleAlto ? [['basso', cMin + cima], ['alto', 7 + cima]].filter(([, h]) => base + h <= H + EPS).map(([n]) => n) : [];
    if (angoli && H < serve - EPS)
      throw new Error(`La scatola è troppo bassa per gli angolari: aumenta l'altezza di almeno ${scrivi(Math.ceil((serve - H) * 10 - EPS) / 10)} mm${meno}${soli.length ? `, oppure mettili solo in ${soli.join(' o solo in ')}` : ' oppure togli gli angolari'}.`);

    // A fessure il fondo rialzato è chiuso tra le quattro pareti: gli angolari in basso lo reggono senza viti.
    const chiuso = p.spigoli === 'fessure' && p.rialzo > 0;
    const [fronte, retro, fianco, destra, fondo] = pannelli;
    const coppia = (E, c) => [t + c, E - t - c];
    const fori = (c, z, sulFondo) => [
      ...coppia(L, c).map((u) => [fronte, u, z]), ...coppia(W, c).map((u) => [fianco, u, z]),
      ...(sulFondo ? coppia(L, c).flatMap((u) => coppia(W, c).map((v) => [fondo, u, v])) : []),
    ];
    // Il primo c che va bene per tutti e quattro gli angoli, a quote z(c) del foro.
    const cerca = (z, sulFondo, legno) => {
      for (let c = cMin; c <= cMin + 20 + EPS && 2 * lato(c) + 1 <= interno + EPS && base + altezza(c) <= H + EPS; c++)
        if (fori(c, z(c), sulFondo).every(([q, u, v]) => pezzoForabile(q.pezzi, u, v, legno))) return c;
      return null;
    };
    // Prova con il legno scelto, poi con meno.
    const conLegno = (prova) => {
      for (const legno of scelte) {
        const esito = prova(legno);
        if (esito) { ridotto = ridotto || legno < p.legno; return esito; }
      }
      return null;
    };
    const giunzione = (dove) => new Error(`Un foro per le viti degli angolari in ${dove} cadrebbe su una giunzione dei pannelli. Cambia di qualche centimetro le misure della scatola, oppure la larghezza o la profondità dei denti.`);

    const esito = { basso: null, alto: null, piastrina: null, maniglia: null, posti: [] }, daFare = [];
    // Dove i pezzi stampati toccano la faccia interna di una parete lunga E.
    const piastre = [], occupatiSu = (q, E) => [...piastre.filter((k) => k.q === q), ...['basso', 'alto'].filter((tipo) => esito[tipo]).flatMap((tipo) => {
      const m = esito[tipo], { z } = esito.posti.find((k) => k.tipo === tipo);
      return [t, E - t - m.lato].map((u) => ({ u0: u, u1: u + m.lato, v0: z, v1: z + m.alto }));
    })];
    const metti = (tipo, c, z) => {
      const basso = tipo === 'basso', cz = basso ? c : 7;
      esito[tipo] = { tipo, lato: lato(c), alto: basso ? lato(c) : 14, c, cz, F, sede, foro: FORO, dado: DADO, chiuso: basso && chiuso };
      for (const [x, sx] of [[t, 1], [L - t, -1]]) for (const [y, sy] of [[t, 1], [W - t, -1]]) esito.posti.push({ tipo, x, y, z, sx, sy });
      daFare.push(...fori(c, z + cz, basso && !chiuso));
    };
    if (vuoleBasso) {
      const c = conLegno((legno) => cerca((x) => base + x, !chiuso, legno));
      if (c === null) throw giunzione('basso');
      metti('basso', c, base);
    }
    if (vuoleAlto) {
      const minimo = base + (vuoleBasso ? esito.basso.alto + 1 : 0);
      const trovato = conLegno((legno) => {
        for (let z = H - cima - 7; z >= minimo - EPS; z -= 2) {
          const c = cerca(() => z + 7, false, legno);
          if (c !== null) return [c, z];
        }
        return null;
      });
      if (!trovato) throw giunzione('alto');
      metti('alto', ...trovato);
    }
    if (divisorie) mettiGuide();
    if (p.piastrine) mettiPiastrine();
    if (p.maniglia !== 'nessuna') mettiManiglia();
    for (const [q, u, v, solo] of daFare) for (const g of solo ? [solo] : q === fronte ? [fronte, retro] : q === fianco ? [fianco, destra] : [fondo]) {
      const z = pezzoForabile(g.pezzi, u, v, LEGNO_MINIMO);
      z.fori = [...z.fori, cerchio(u, v)];
    }
    if (ridotto) avvisi.push(`Alcuni fori hanno intorno meno di ${scrivi(p.legno)} mm di legno, perché vicino c'è un incastro. Ne restano almeno ${LEGNO_MINIMO}.`);
    return esito.posti.length ? esito : null;

    // Una guida per capo di ogni divisoria: un canale aperto in alto, con accanto un'ala per le viti.
    // Girata di 180° ha l'ala dall'altra parte, quindi basta un solo pezzo per tutti i posti.
    function mettiGuide() {
      const gola = t + GIOCO, mezzo = gola / 2 + SPONDA, z0 = base + 1, z1 = H - 2;
      const tratti = Math.max(1, Math.ceil((z1 - z0) / GUIDA_MAX)), lunga = (z1 - z0) / tratti;
      const inizio = t + Math.max(p.piastrine ? Math.max(F, 11 - t) : F, ...['basso', 'alto'].map((k) => esito[k]?.lato ?? 0)) + 1; // oltre gli angolari e le piastrine dei lati
      // Da sinistra, l'ala va a sinistra se c'è posto: lascia più spazio alla divisoria dopo. "e" = dal canale alle viti.
      const allinea = (xs, e, va) => {
        const scelte = [];
        let da = inizio;
        for (const x of xs) {
          const prove = [-1, 1].map((k) => ({ k, x, u: x + k * (mezzo + e), a: x - mezzo - (k < 0 ? e + 5.5 : 0), b: x + mezzo + (k > 0 ? e + 5.5 : 0) }));
          const buona = prove.find((g) => g.a >= da - EPS && g.b <= L - inizio + EPS && va(g.u));
          if (!buona) return { manca: scelte.length, prove, da };
          scelte.push(buona);
          da = buona.b + 1;
        }
        return { scelte };
      };
      const xs = divisorie.xs, stretta = allinea(xs, 5.5, () => true);
      if (!stretta.scelte) {
        if (p.distanze === 'uguali') {
          let n = xs.length - 1;
          while (n > 0 && !allinea(centriDivisorie({ ...p, divisorie: n }), 5.5, () => true).scelte) n--;
          throw new Error(n ? `Le divisorie sono troppo vicine per le guide: a distanze uguali ${n === 1 ? 'ce ne sta una sola' : `ce ne stanno al massimo ${n}`}. Mettine meno o allunga la scatola.` : 'Per le guide delle divisorie la scatola è troppo corta. Aumenta la lunghezza o togli le divisorie.');
        }
        const { manca, prove, da } = stretta;
        const [prima, seconda] = prove.map(({ a, b }) => {
          const davanti = Math.max(0, da - a), dopo = Math.max(0, b - L + inizio);
          return [davanti, dopo];
        }).sort((a, b) => a[0] + a[1] - b[0] - b[1])[0];
        const mm = (n) => `${scrivi(Math.ceil(n * 10 - EPS) / 10)} mm`, perche = `per le guide${angoli ? ' e gli angolari' : ''}`;
        if (prima > EPS && seconda > EPS) throw new Error(`Gli scomparti ${manca + 1} e ${manca + 2} sono troppo stretti ${perche}: allarga il primo di almeno ${mm(prima)} e il secondo di ${mm(seconda)}, oppure metti meno divisorie.`);
        throw new Error(`Lo scomparto ${prima > EPS ? manca + 1 : manca + 2} è troppo stretto ${perche}: allargalo di almeno ${mm(prima + seconda)}, oppure metti meno divisorie.`);
      }
      // Le viti: due per tratto, vicino alle estremità. Una sola se la parete è bassa.
      const quote = [];
      for (let s = 5.5; s <= 60 && lunga - 2 * s >= 9; s++) quote.push([s, lunga - s]);
      if (lunga >= 11 && lunga < 60) quote.push([lunga / 2]);
      let fin = 0;
      const trovate = conLegno((legno) => {
        for (let e = 5.5; e <= 25.5; e++) for (const viti of quote) {
          const { scelte, manca } = allinea(xs, e, (u) => viti.every((s) => Array.from({ length: tratti }, (_, i) => z0 + i * lunga + s).every((z) => pezzoForabile(fronte.pezzi, u, z, legno))));
          if (scelte) return { scelte, e, viti };
          fin = Math.max(fin, manca);
        }
        return null;
      });
      if (!trovate) throw new Error(`Non c'è posto per le viti delle guide della divisoria ${fin + 1}: lì c'è una giunzione o la parete è troppo bassa. Sposta la divisoria di qualche centimetro${meno}, oppure alza la scatola.`);
      const { scelte, e, viti } = trovate, ala = e + 5.5;
      esito.guida = {
        tipo: 'guida', lato: ala + 2 * SPONDA + gola, largo: lunga, alto: ALTA_GUIDA, F, sede, foro: FORO, dado: DADO, ala, sponda: SPONDA, fondo: FONDO_GUIDA,
        fori: viti.map((s) => [5.5, s]), versoSinistra: scelte.flatMap((g, i) => (g.k > 0 ? [i + 1] : [])),
      };
      for (const { k, a, b, u } of scelte) for (let i = 0; i < tratti; i++) {
        const sotto = z0 + i * lunga, x = k < 0 ? a : b;
        daFare.push(...viti.map((s) => [fronte, u, sotto + s]));
        piastre.push({ q: fronte, u0: a, u1: b, v0: sotto, v1: sotto + lunga });
        for (const [y, dentro] of [[t, 1], [W - t, -1]]) { // l'asse verticale si gira quando serve, così il pezzo non va mai specchiato
          const su = k * dentro;
          esito.posti.push({ tipo: 'guida', x, y, z: su > 0 ? sotto : sotto + lunga, assi: [[-k, 0, 0], [0, 0, su], [0, dentro, 0]] });
        }
      }
      if (divisorie.stampa) {
        const { pezzi } = divisorie, agio = pezzi.length > 1 ? -0.1 : 0; // un po' d'aria tra i denti stampati
        pezzi.forEach((z, i) => {
          const l = S.limiti(z.contorno), contorno = S.allarga(z.contorno.map(([u, v]) => [u - l.x, v - l.y]), agio);
          esito[`divisoria-${i + 1}`] = { tipo: 'divisoria', nome: pezzi.length > 1 ? `Divisoria ${i + 1}/${pezzi.length}` : 'Divisoria', contorno, lato: l.w, largo: l.h, alto: t, fori: [] };
          for (const x of xs) esito.posti.push({ tipo: `divisoria-${i + 1}`, x: x - t / 2, y: divisorie.y + l.x, z: base + l.y, assi: [[0, 1, 0], [0, 0, 1], [1, 0, 0]] });
        });
      }
    }

    // Piastrine piane sulla faccia interna, a cavallo delle giunzioni delle pareti: una vite per parte.
    // Non toccano fondo, angolari e piastrine della parete accanto.
    function mettiPiastrine() {
      const c = p.profondita / 2 + bordo, lungo = 2 * lato(c), largo = 14, senza = [];
      const facce = { // origine sulla faccia interna, verso di u, verso l'interno della scatola
        fronte: [(u, v) => [u, t, v], [1, 0, 0], [0, 1, 0]], retro: [(u, v) => [u, W - t, v], [1, 0, 0], [0, -1, 0]],
        sinistra: [(u, v) => [t, u, v], [0, 1, 0], [1, 0, 0]], destra: [(u, v) => [L - t, u, v], [0, 1, 0], [-1, 0, 0]],
      };
      for (const [q, coppia, E] of [[fronte, ['fronte', 'retro'], L], [fianco, ['sinistra', 'destra'], W]]) {
        const campo = { u0: t + F + 3, u1: E - t - F - 3, v0: base + Math.max(1, bordo - 7), v1: H - cima + 7 };
        // "giunto" è la posizione della giunzione, "x" quella della piastrina lungo di essa.
        const prova = (giunto, x, inPiedi, legno) => {
          const [u, v] = inPiedi ? [giunto, x] : [x, giunto], [du, dv] = inPiedi ? [lungo / 2, largo / 2] : [largo / 2, lungo / 2];
          const r = { u0: u - du, u1: u + du, v0: v - dv, v1: v + dv };
          if (r.u0 < campo.u0 - EPS || r.u1 > campo.u1 + EPS || r.v0 < campo.v0 - EPS || r.v1 > campo.v1 + EPS) return false;
          if (occupatiSu(q, E).some((k) => r.u0 < k.u1 + 1 && r.u1 > k.u0 - 1 && r.v0 < k.v1 + 1 && r.v1 > k.v0 - 1)) return false;
          const viti = [-c, c].map((k) => (inPiedi ? [u + k, v] : [u, v + k])), [a, z] = viti.map((k) => pezzoForabile(q.pezzi, ...k, legno));
          if (!a || !z || a === z) return false;
          piastre.push({ q, ...r });
          daFare.push(...viti.map((k) => [q, ...k]));
          for (const id of coppia) {
            const [punto, versoU, dentro] = facce[id], [px, py, pz] = punto(r.u0, r.v0), su = [0, 0, 1];
            esito.posti.push({ tipo: 'piastrina', x: px, y: py, z: pz, assi: inPiedi ? [versoU, su, dentro] : [su, versoU, dentro] });
          }
          return true;
        };
        for (const inPiedi of [true, false]) {
          const [giunti, incroci, da, a] = inPiedi ? [q.giunzioniU, q.giunzioniV, campo.v0, campo.v1] : [q.giunzioniV, q.giunzioniU, campo.u0, campo.u1];
          const tagli = [da, ...incroci, a];
          for (const g of giunti) {
            // In ogni tratto tra due incroci: una alle estremità, e altre in mezzo ogni 20 cm circa.
            let messe = 0;
            for (let i = 1; i < tagli.length; i++) {
              const spazio = tagli[i] - tagli[i - 1] - largo, n = spazio < largo + 10 ? 1 : 1 + Math.max(1, Math.round(spazio / 200));
              const passo = spazio / Math.max(1, n - 1), inizio = tagli[i - 1] + largo / 2 + (n > 1 ? 0 : spazio / 2);
              const sposta = Array.from({ length: Math.floor(passo / 2) + 1 }, (_, s) => [s, -s]).flat();
              for (let k = 0; k < n; k++)
                if (conLegno((legno) => sposta.some((s) => prova(g, inizio + k * passo + s, inPiedi, legno)))) messe++;
            }
            if (!messe && !senza.includes(q)) senza.push(q);
          }
        }
      }
      if (esito.posti.some((k) => k.tipo === 'piastrina')) esito.piastrina = { tipo: 'piastrina', lato: lungo, largo, alto: F, c, F, sede, foro: FORO, dado: DADO };
      if (senza.length) avvisi.push(`Non c'è posto per tutte le piastrine dove si divide ${senza.map((q) => (q === fronte ? 'Fronte e Retro' : 'Sinistra e Destra')).join(', ')}. Lì incolla la giunzione.`);
    }

    // Maniglia al centro della faccia esterna scelta. Le viti entrano da dentro, i dadi stanno nei piedi.
    function mettiManiglia() {
      const id = p.maniglia, lunga = id === 'fronte' || id === 'retro', q = lunga ? fronte : fianco, [E, fondoE] = lunga ? [L, W] : [W, L];
      const solo = { fronte, retro, sinistra: fianco, destra }[id], piede = 6.5, gamba = 10, occupati = occupatiSu(q, E);
      // A filo con le pareti accanto è a gola, con l'incavo aperto in basso: più alta, con il foro in alto e dentro spazio per la vite e il dado.
      const gola = p.manigliaAFilo && S.latiSporgenti(p, id), alto = gola ? Math.max(8, 12.2 - t, p.sporgenza) : 38;
      const largo = gola ? 28 : 16, quota = gola ? 6 : 8, labbro = Math.min(5, Math.max(3, alto / 4)), sotto = gola ? largo - quota : quota, mezzo = H / 2 + sotto - largo / 2;
      const libera = (c, v, legno) => [-1, 1].every((k) => {
        const u = E / 2 + k * c, [a, b] = [u - k * piede, u + k * piede].map((x, i) => (i ? x : x - k * (gola ? c : gamba))).sort((x, y) => x - y);
        return pezzoForabile(solo.pezzi, u, v, legno)
          && a > t + 1 && b < E - t - 1 && v - sotto >= 0 && v - sotto + largo <= H // il piede, tra le pareti che sporgono
          && !daFare.some(([w, x, y]) => w === q && x > a - 4 && x < b + 4 && y > v - sotto - 4 && y < v - sotto + largo + 4) // le altre viti, fuori
          && v > base + 4 && !occupati.some((o) => u > o.u0 - 4 && u < o.u1 + 4 && v > o.v0 - 4 && v < o.v1 + 4); // la testa della vite, dentro
      });
      const trovato = conLegno((legno) => {
        // Prima vicino a metà altezza, anche più corta, poi ovunque.
        for (const massimo of [20, H / 2]) for (const c of [60, 55, 50, 45, 40])
          for (let s = 0; s <= massimo; s++) for (const v of [mezzo + s, mezzo - s]) if (libera(c, v, legno)) return [c, v];
        return null;
      });
      if (!trovato) throw new Error(`Non c'è posto per la maniglia su ${solo.nome}: servono circa 12 cm di larghezza e ${scrivi(Math.ceil(2 * p.legno + FORO))} mm di parete libera in altezza. ${divisorie && lunga ? 'La bloccano le divisorie o gli incastri: cambia il numero o la posizione delle divisorie, oppure scegli un\'altra faccia.' : 'Scegli un\'altra faccia, ingrandisci la scatola o riduci il legno intorno ai fori.'}`);
      const [c, v] = trovato, lato = 2 * (c + piede), giro = gola ? -1 : 1, u = E / 2 - (giro * lato) / 2, z = v - giro * quota; // la gola è girata di 180°
      esito.maniglia = { tipo: 'maniglia', lato, largo, quota, alto, c, F, sede, foro: FORO, dado: DADO, piede, gamba, gola, labbro, base: 12, fondo: Math.min(11 - t, alto - 1.2), dove: solo.nome, daCentro: fondoE / 2 };
      if (gola && p.sporgenza < alto - EPS) avvisi.push(`La maniglia esce ${scrivi(alto - p.sporgenza)} mm più dei lati: per la vite e il dado le servono almeno ${scrivi(alto)} mm di sporgenza.`);
      if (gola && alto - labbro < 10) avvisi.push(`Nell'incavo della maniglia restano ${scrivi(Math.round(alto - labbro))} mm: entra solo la punta delle dita. Con almeno 14 mm di sporgenza si afferra meglio.`);
      daFare.push(...[-c, c].map((k) => [q, E / 2 + k, v, solo]));
      esito.posti.push({ tipo: 'maniglia', z, ...{
        fronte: { x: u, y: 0, assi: [[giro, 0, 0], [0, 0, giro], [0, -1, 0]] }, retro: { x: u, y: W, assi: [[giro, 0, 0], [0, 0, giro], [0, 1, 0]] },
        sinistra: { x: 0, y: u, assi: [[0, giro, 0], [0, 0, giro], [-1, 0, 0]] }, destra: { x: L, y: u, assi: [[0, giro, 0], [0, 0, giro], [1, 0, 0]] },
      }[id] });
    }
  }

  // Centro di ogni divisoria lungo Fronte.
  function centriDivisorie(p) {
    let x = p.spessore / 2;
    return S.larghezzeScomparti(p).slice(0, -1).map((n) => (x += n + p.spessore));
  }

  // ---- Costruzione ----

  S.costruisci = function (p) {
    const t = p.spessore, d = p.profondita, interne = p.misure === 'interne', croce = p.spigoli === 'croce';
    // A fessure sporgono solo fronte e retro: i denti dei lati li attraversano, come fa il fondo rialzato.
    const fessure = p.spigoli === 'fessure';
    const b = p.rialzo, rialzato = b > 0, o = croce || fessure ? p.sporgenza : 0, oy = croce ? o : 0;
    // Le misure esterne comprendono le pareti che sporgono; L e W sono da spigolo a spigolo.
    const L = lungaDaSpigolo(p);
    const W = p.larghezza + (interne ? 2 * t : -2 * oy);
    const H = p.altezza + (interne ? b + t : 0);
    const X = p.areaX - 2 * p.margine, Y = p.areaY - 2 * p.margine;
    // A croce: il fondo poggia nelle mortase delle due pareti lunghe, così attraversa il lato corto.
    const lunghe = L >= W;

    const dL = denti(t, L - t, p.dente), dW = denti(t, W - t, p.dente), dH = denti(rialzato ? 0 : t, H, p.dente);
    // Una giunzione orizzontale non deve toccare le mortase del fondo.
    const lontanaDalFondo = (c) => !rialzato || Math.abs(c - b - t / 2) >= t / 2 + d / 2 + 5;

    // Con la croce ogni parete ammette una sola giunzione in altezza, dalla parte opposta alla fessura:
    // altrimenti la sporgenza accanto alla fessura si staccherebbe dal resto.
    const distacco = Math.max(15, d / 2 + 10);
    const giunzioneCroce = (M, mortase) => {
      if (H + p.kerf <= M + EPS) return [];
      const massimo = M - p.kerf - d / 2 + EPS;
      for (let s = distacco; H / 2 + s <= massimo && H / 2 - s >= d / 2 + 15; s++) {
        const c = H / 2 + (mortase ? -s : s);
        if (!mortase || lontanaDalFondo(c)) return [c];
      }
      return null;
    };

    // Ingombro dei pannelli nelle coordinate della scatola; "bordo" = fasce di spigolo da non toccare con i pettini.
    const asse = (a, z, bordo) => ({ a, b: z, bordo });
    const parete = (E, s) => asse(-s, E + s, s + t);
    const uF = parete(L, o), uS = parete(W, oy);
    const uB = croce && lunghe ? asse(t, L - t, 0) : asse(0, L, t);
    const vB = croce && !lunghe ? asse(t, W - t, 0) : asse(0, W, t);

    // Orientamento con meno pezzi; a parità, non ruotato.
    const orienta = (pezziU, pezziV) => {
      const dritto = pezziU(X) * pezziV(Y), girato = pezziU(Y) * pezziV(X);
      if (Math.min(dritto, girato) === Infinity) {
        const massima = Math.floor(2 * (Math.max(X, Y) - distacco - d / 2 - p.kerf));
        if (H <= massima) throw new Error('Qui il fondo cade proprio dove va divisa la parete. Spostalo di qualche centimetro, o riduci l\'altezza.');
        throw new Error(`Con l'incastro a croce l'altezza massima è ${alPiu(interne ? massima - b - t : massima)} mm. Riduci l'altezza o usa gli spigoli a denti.`);
      }
      return girato < dritto ? { ruotato: true, MU: Y, MV: X } : { ruotato: false, MU: X, MV: Y };
    };
    const conta = (r, sospeso) => (M) => {
      const n = minimoPezzi(r.b - r.a, M, p);
      return sospeso ? 1 + (n - 1) * 100 : n; // evita giunzioni del fondo che non poggiano sulle pareti
    };
    const contaV = (mortase) => (M) => {
      if (!croce) return minimoPezzi(H, M, p);
      const g = giunzioneCroce(M, mortase);
      return g ? g.length + 1 : Infinity;
    };
    const oF = orienta(conta(uF), contaV(lunghe)), oS = orienta(conta(uS), contaV(!lunghe));
    const oB = orienta(conta(uB, croce && !lunghe), conta(vB, croce && lunghe));

    // "tra": le giunzioni cadono preferibilmente tra una fessura e l'altra.
    const scegli = (A, B, dE, tra, ammessa = () => true) => {
      const prova = (cs) => giunzioni(A, B, cs.filter(ammessa), p);
      if (tra) try { return prova(centri(dE).filter((_, i) => i % 2 === 0)); } catch { /* sotto: tutti i candidati */ }
      return prova(centri(dE));
    };
    const gL = scegli({ ...uF, M: oF.MU }, { ...uB, M: oB.MU }, dL, rialzato); // fronte/retro con fondo
    const gW = scegli({ ...uS, M: oS.MU }, { ...vB, M: oB.MV }, dW, rialzato); // lati con fondo
    const altezza = asse(0, H, rialzato ? 0 : t);
    const gH = croce // fronte/retro con lati
      ? { gA: giunzioneCroce(oF.MV, lunghe), gB: giunzioneCroce(oS.MV, !lunghe), sfalsate: true }
      : scegli({ ...altezza, M: oF.MV }, { ...altezza, M: oS.MV }, dH, fessure, lontanaDalFondo);

    // Spigoli a denti: denti pari e dispari vanno a pannelli diversi; i quattro cubetti in basso agli angoli
    // vanno a fronte e retro. A fessure è il contrario: lì i denti dei lati entrano in fessure chiuse, e il
    // primo e l'ultimo tratto (pari) restano pieni, come la parte che sporge.
    const pari = (q, x) => indice(q, x) % 2 === 0;
    const mortasa = (u, v, dE) => v > b && v < b + t && !pari(dE, u);
    const inFondo = (v) => !rialzato && v < t;
    const aDenti = {
      fronte: (u, v) => u < 0 || u > L || (u < t || u > L - t ? inFondo(v) || pari(dH, v) === fessure : !mortasa(u, v, dL)),
      fianco: (u, v) => (u < t || u > W - t ? !inFondo(v) && pari(dH, v) !== fessure : !mortasa(u, v, dW)),
      fondo: (u, v) => {
        const latoU = u < t || u > L - t, latoV = v < t || v > W - t;
        return latoV ? !latoU && !pari(dL, u) : !latoU || !pari(dW, v);
      },
    };

    // Incastro a croce: le pareti lunghe hanno fessure aperte in alto e mortase per il fondo;
    // le corte hanno fessure aperte in basso e scendono sulle lunghe.
    const incrocio = (u, E) => (u > 0 && u < t) || (u > E - t && u < E);
    const pareteCroce = (E, dE, mortase) => (u, v) => {
      if (incrocio(u, E)) return mortase ? v < H / 2 : v > H / 2;
      return !(mortase && mortasa(u, v, dE));
    };
    const aCroce = {
      fronte: pareteCroce(L, dL, lunghe),
      fianco: pareteCroce(W, dW, !lunghe),
      fondo: (u, v) => (lunghe ? (v > t && v < W - t) || !pari(dL, u) : (u > t && u < L - t) || !pari(dW, v)),
    };
    const forma = croce ? aCroce : aDenti;

    const muro = (E, dE, u, mortase) => ({
      u, dU: dE, dV: dH, croci: [0, t, E - t, E], v: { a: 0, b: H, sotto: rialzato ? 0 : t, sopra: 0 },
      mortase: rialzato && (mortase || !croce),
    });
    const F = { ...muro(L, dL, uF, lunghe), gU: gL.gA, gV: gH.gA, o: oF, piena: forma.fronte };
    const Z = { ...muro(W, dW, uS, !lunghe), gU: gW.gA, gV: gH.gB, o: oS, piena: forma.fianco };
    // "specchio": visto dall'interno della scatola, l'asse u va da destra a sinistra.
    const elenco = [
      { id: 'fronte', nome: 'Fronte', ...F, specchio: true },
      { id: 'retro', nome: 'Retro', ...F, specchio: false },
      { id: 'sinistra', nome: 'Sinistra', ...Z, specchio: false },
      { id: 'destra', nome: 'Destra', ...Z, specchio: true },
      {
        id: 'fondo', nome: 'Fondo', specchio: false, u: uB, v: { a: vB.a, b: vB.b, sotto: vB.bordo, sopra: vB.bordo },
        dU: dL, dV: dW, croci: [t, L - t], croceV: [t, W - t], gU: gL.gB, gV: gW.gB, o: oB, piena: forma.fondo,
      },
    ];

    const divisoria = p.divisorie > 0 ? sagomaDivisoria() : null;
    const quantiPezzi = elenco.reduce((n, q) => n + (q.gU.length + 1) * (q.gV.length + 1), 0)
      + (divisoria ? p.divisorie * (divisoria.gU.length + 1) * (divisoria.gV.length + 1) : 0);
    if (quantiPezzi > PEZZI_MAX) throw new Error(`Verrebbero troppi pezzi: ${quantiPezzi}, il massimo è ${PEZZI_MAX}. Riduci la scatola o aumenta l'area della macchina.`);

    const calcolati = new Map(); // fronte e retro sono uguali, e così i due lati: si calcolano una volta
    const costruisciPannello = (q) => {
      const { u: ru, v: rv } = q;
      const margine = (r) => Math.min(5, 0.15 * (r.b - r.a));
      // Tratti liberi dalle fasce di spigolo, dove possono stare i pettini.
      const incroci = (g) => g.map((c) => [c - d / 2 - 5, c + d / 2 + 5]);
      const fasciaFondo = q.mortase ? [[b - margine(rv), b + t + margine(rv)]] : [];
      const kU = pettini(rv.a + rv.sotto + margine(rv), rv.b - rv.sopra - margine(rv), [...incroci(q.gV), ...fasciaFondo], p);
      const kV = pettini(ru.a + ru.bordo + margine(ru), ru.b - ru.bordo - margine(ru), incroci(q.gU), p);
      const assi = (r, altri, g, k) =>
        unici([r.a, r.b, ...altri, ...g.flatMap((c) => [c - d / 2, c, c + d / 2]), ...k.flatMap(tagli)]);
      const us = assi(ru, [...q.croci, ...tagli(q.dU)], q.gU, q.gV.length ? kV : []);
      const altriV = q.croceV || [...(rialzato ? [b, b + t] : [t]), ...(croce ? [H / 2] : [])];
      const vs = assi(rv, [...altriV, ...tagli(q.dV)], q.gV, q.gU.length ? kU : []);
      const sagoma = (poly) => poly.map(([u, v]) => {
        for (const c of q.gU) { const n = inclina(u, v, c, kU, p); if (n !== v) return [u, n]; }
        for (const c of q.gV) { const n = inclina(v, u, c, kV, p); if (n !== u) return [n, v]; }
        return [u, v];
      });
      if (!calcolati.has(q.piena)) {
        const mu = mezzi(us), mv = mezzi(vs);
        const sU = mv.map((v) => scarto(kU, v, d)), sV = mu.map((u) => scarto(kV, u, d));
        const oltre = (g, x) => { let n = 0; for (const c of g) if (x > c) n++; return n; };
        calcolati.set(q.piena, contorni(us, vs, (i, j) =>
          (q.piena(mu[i], mv[j]) ? oltre(q.gV, mv[j] - sV[i]) * (q.gU.length + 1) + oltre(q.gU, mu[i] - sU[j]) : null)));
      }
      const mappa = calcolati.get(q.piena);

      // Numerazione come si leggono i pezzi dalla faccia interna: da sinistra a destra, dall'alto in basso.
      const colonne = q.gU.length + 1, righe = q.gV.length + 1, totale = colonne * righe;
      const pezzi = [];
      for (let r = 0; r < righe; r++) for (let c = 0; c < colonne; c++) {
        const n = pezzi.length + 1;
        const z = mappa.get((righe - 1 - r) * colonne + (q.specchio ? colonne - 1 - c : c));
        pezzi.push({
          id: `${q.id}-${n}`, nome: totale > 1 ? `${q.nome} ${n}/${totale}` : q.nome,
          contorno: sagoma(z.contorno), fori: z.fori.map(sagoma),
        });
      }

      const linea = (c, k, da, a, punto) => {
        const pt = [punto(c, da)];
        for (const tratto of k) for (let i = 0; i < tratto.n; i++) {
          const x = c + (i % 2 ? -d / 2 : d / 2), y = tratto.a + i * tratto.passo;
          if (!i) pt.push(punto(c, y));
          pt.push(punto(x, y), punto(x, y + tratto.passo));
          if (i === tratto.n - 1) pt.push(punto(c, y + tratto.passo));
        }
        return [...pt, punto(c, a)];
      };
      const intera = croce && q.id !== 'fondo'; // a croce le facce delle pareti si vedono per intero
      const sotto = intera ? 0 : rv.sotto, sopra = intera ? 0 : rv.sopra, lato = intera || (fessure && q.piena === forma.fronte) ? 0 : ru.bordo;
      return {
        id: q.id, nome: q.nome, giunzioniU: q.gU, giunzioniV: q.gV,
        dritta: (q.gU.length > 0 && !kU.length) || (q.gV.length > 0 && !kV.length),
        ruotato: q.o.ruotato, specchio: q.specchio, pezzi,
        linee: [
          ...q.gU.map((c) => linea(c, kU, rv.a + sotto, rv.b - sopra, (x, y) => [x, y])).map(sagoma),
          ...q.gV.map((c) => linea(c, kV, ru.a + lato, ru.b - lato, (x, y) => [y, x])).map(sagoma),
        ],
      };
    };
    const pannelli = elenco.map(costruisciPannello);

    const avvisi = [], dritte = pannelli.filter((q) => q.dritta).map((q) => q.nome);
    if (dritte.length) avvisi.push(`Dove si divide ${dritte.join(', ')} non c'è spazio per i denti. Lì la giunzione è dritta e va incollata. Per avere i denti cambia l'altezza o la distanza del fondo.`);
    if (![gL, gW, gH].every((g) => g.sfalsate))
      avvisi.push('Alcune giunzioni di pannelli vicini sono a meno di 30 mm tra loro. In quel punto la scatola è più debole.');
    if (croce && (lunghe ? gW.gB : gL.gB).length)
      avvisi.push('Il fondo è diviso e la giunzione tra le due pareti lunghe non ha appoggio. Incollala o metti un listello sotto.');
    const divisorie = divisoria && { stampa: p.divisorieTipo === 'stampa', xs: centriDivisorie(p), y: t + FONDO_GUIDA + GIOCO, ...costruisciPannello(divisoria) };
    const s = { L, W, H, sporgenza: o, sporgenzaY: oy, piede: b, lunghe, pannelli, avvisi, angolari: null, divisorie };
    if (conViti(p)) s.angolari = mettiAngolari(s, p);
    if (s.angolari?.basso && !rialzato)
      avvisi.push(`Con il fondo a filo la scatola poggia sulle teste delle viti. Alza il fondo di almeno ${scrivi(rialzoMinimo(t))} mm.`);
    return s;

    // Una lastra da Fronte a Retro, alta fino al bordo. Si divide se non entra nel laser, o nel piano della stampante.
    function sagomaDivisoria() {
      const E = W - 2 * (t + FONDO_GUIDA + GIOCO), alta = H - b - t, stampa = p.divisorieTipo === 'stampa', q = stampa ? { ...p, kerf: 0 } : p;
      if (W - 2 * t < 40 - EPS) throw new Error(`Per le divisorie servono almeno 40 mm tra Fronte e Retro. Aumenta la larghezza di ${scrivi(Math.ceil((40 - W + 2 * t) * 10 - EPS) / 10)} mm.`);
      const taglia = (r, M) => {
        const minimo = minimoPezzi(r.b, M, q);
        for (let n = minimo; n < minimo + 5; n++) {
          const g = Array.from({ length: n - 1 }, (_, i) => (r.b * (i + 1)) / n);
          if (entra(g, { ...r, M }, q)) return g;
        }
        return null;
      };
      const [u, v] = [asse(0, E, 0), asse(0, alta, 0)], [x, y] = stampa ? [STAMPABILE, STAMPABILE] : [X, Y];
      const prove = [[x, y, false], [y, x, true]].map(([MU, MV, ruotato]) => ({ gU: taglia(u, MU), gV: taglia(v, MV), ruotato })).filter((k) => k.gU && k.gV);
      if (!prove.length) throw new Error('Con questi valori non riesco a dividere le divisorie in pezzi. Riduci la larghezza o la profondità dei denti.');
      const pezzi = (k) => (k.gU.length + 1) * (k.gV.length + 1), [a, c] = prove, { gU, gV, ruotato } = c && pezzi(c) < pezzi(a) ? c : a;
      const intero = (r) => ({ a: 0, b: r.b, n: 1, passo: r.b });
      return { id: 'divisoria', nome: 'Divisoria', specchio: false, u, v: { ...v, sotto: 0, sopra: 0 }, dU: intero(u), dV: intero(v), croci: [], croceV: [], gU, gV, o: { ruotato }, piena: () => true };
    }
  };
})();
