// Testi e texture sulle superfici: editor, memoria e disegno. Richiede geometria.js, fogli.js e incisioni.js.
(function () {
  'use strict';
  const S = globalThis.Scatola;
  const $ = (id) => document.getElementById(id);
  const NOMI = { fronte: 'Fronte', retro: 'Retro', sinistra: 'Sinistra', destra: 'Destra', fondo: 'Fondo' };
  const FONT = ['Arial', 'Georgia', 'Times New Roman', 'Verdana', 'Courier New', 'Impact', 'Comic Sans MS', 'Segoe Script'];
  const MB = 1024 * 1024, LATO_IMMAGINE = 3000, BORDO = 8; // BORDO: pixel intorno alla faccia nell'editor

  let voci = [], facce = {}, immagini = [], font = []; // immagini: {id, nome, file, tela}; font: {id, nome, dati}
  let scatola = null, pannello = 'fronte', scelta = null, avvisa = () => {};

  const nuovoId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const esterna = (id) => (facce[id] || (id === 'fondo' ? 'dentro' : 'fuori')) === 'fuori';
  const di = (id) => voci.filter((v) => v.pannello === id);
  const tela = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const pennello = (c) => c.getContext('2d', { willReadFrequently: true });

  // ---- Disegno ----

  const misura = pennello(tela(1, 1));
  // Le righe di un testo, con le misure di un carattere da 100 px.
  function impagina(v) {
    const caratteri = `100px "${v.font}", sans-serif`;
    misura.font = caratteri.replace('100px', '1000px'); // Chrome arrotonda l'altezza al pixel
    const alta = misura.measureText('H').actualBoundingBoxAscent / 10 || 70, righe = v.testo.split('\n');
    misura.font = caratteri;
    const larga = Math.max(...righe.map((r) => { const m = misura.measureText(r); return Math.max(m.width, m.actualBoundingBoxRight + m.actualBoundingBoxLeft); }));
    return { caratteri, righe, alta, scala: v.altezza / alta, w: larga, h: alta + (righe.length - 1) * 140 };
  }
  // Ingombro in mm, prima della rotazione.
  function ingombro(v) {
    if (v.tipo === 'testo') { const t = impagina(v); return { w: t.w * t.scala, h: t.h * t.scala }; }
    const m = immagini.find((i) => i.id === v.immagine);
    return m ? { w: v.larghezza, h: (v.larghezza * m.tela.height) / m.tela.width } : { w: 0, h: 0 };
  }

  // La faccia vista di fronte: segno dell'asse u, forma dei pezzi e centro.
  function faccia(id) {
    const q = scatola.pannelli.find((k) => k.id === id), segno = q.specchio !== esterna(id) ? -1 : 1;
    const vista = (poly) => poly.map(([u, v]) => [segno * u, -v]);
    const pezzi = q.pezzi.map((z) => [z.contorno, ...z.fori].map(vista)), l = S.limiti(pezzi.flatMap((z) => z[0]));
    return { segno, pezzi, limiti: l, centro: [l.x + l.w / 2, l.y + l.h / 2] };
  }

  // Campo di punti di una zona {x, y, w, h}: le voci unite, ritagliate sulle forme date.
  // M porta dalla faccia alla zona (foglio o faccia stessa).
  function campo(zona, res, M, centro, forme, elenco) {
    const W = Math.max(1, Math.ceil(zona.w * res)), H = Math.max(1, Math.ceil(zona.h * res));
    const dati = new Uint8Array(W * H);
    const base = new DOMMatrix().scale(res).translate(-zona.x, -zona.y).multiply(new DOMMatrix(M));
    let vuoto = true;
    for (const v of elenco) {
      const g = ingombro(v);
      if (!(g.w > 0 && g.h > 0)) continue;
      const m = base.translate(centro[0] + v.x, centro[1] - v.y).rotate(v.angolo);
      let x0 = 0, y0 = 0, x1 = W, y1 = H;
      if (!v.ripeti) {
        const bordo = v.tipo === 'testo' ? v.altezza : 0; // code delle lettere e accenti
        const pt = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => m.transformPoint({ x: a * (g.w / 2 + bordo), y: b * (g.h / 2 + bordo) }));
        x0 = Math.max(0, Math.floor(Math.min(...pt.map((q) => q.x)))); x1 = Math.min(W, Math.ceil(Math.max(...pt.map((q) => q.x))));
        y0 = Math.max(0, Math.floor(Math.min(...pt.map((q) => q.y)))); y1 = Math.min(H, Math.ceil(Math.max(...pt.map((q) => q.y))));
      }
      if (x1 <= x0 || y1 <= y0) continue;
      vuoto = false;
      const w = x1 - x0, h = y1 - y0, c = pennello(tela(w, h));
      const qui = new DOMMatrix().translate(-x0, -y0).multiply(m);
      c.setTransform(qui);
      if (v.tipo === 'testo') {
        const t = impagina(v);
        c.scale(t.scala, t.scala);
        c.font = t.caratteri;
        c.textAlign = 'center';
        t.righe.forEach((r, i) => c.fillText(r, 0, t.alta - t.h / 2 + i * 140));
      } else {
        // Prima si porta l'immagine alla misura finale: rimpicciolirla dentro la ripetizione la sgranerebbe.
        const origine = immagini.find((i) => i.id === v.immagine).tela;
        const pw = Math.max(1, Math.min(origine.width, Math.round(g.w * res))), ph = Math.max(1, Math.min(origine.height, Math.round(g.h * res)));
        const piccola = tela(pw, ph), k = pennello(piccola);
        k.imageSmoothingQuality = 'high';
        k.drawImage(origine, 0, 0, pw, ph);
        c.imageSmoothingQuality = 'high';
        if (v.ripeti) {
          const motivo = c.createPattern(piccola, 'repeat');
          motivo.setTransform(new DOMMatrix().translate(-g.w / 2, -g.h / 2).scale(g.w / pw, g.h / ph));
          c.fillStyle = motivo;
          const inv = qui.inverse(), pt = [[0, 0], [w, 0], [w, h], [0, h]].map(([x, y]) => inv.transformPoint({ x, y }));
          c.beginPath();
          pt.forEach((q) => c.lineTo(q.x, q.y));
          c.fill();
        } else c.drawImage(piccola, -g.w / 2, -g.h / 2, g.w, g.h);
      }
      const px = c.getImageData(0, 0, w, h).data;
      // Retino a 45 gradi nelle coordinate della faccia: prosegue da un pezzo all'altro.
      const inv = base.inverse(), giro = (2 * Math.PI) / (1.2 * Math.SQRT2);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const k = 4 * (j * w + i), alfa = px[k + 3];
        if (!alfa) continue;
        let val = alfa;
        if (v.tipo === 'texture') {
          const luce = 0.299 * px[k] + 0.587 * px[k + 1] + 0.114 * px[k + 2];
          const scuro = ((v.inverti ? luce : 255 - luce) * alfa) / 255;
          if (v.modo === 'netto') val = scuro - v.soglia + 128;
          else {
            const X = x0 + i + 0.5, Y = y0 + j + 0.5, fx = inv.a * X + inv.c * Y + inv.e, fy = inv.b * X + inv.d * Y + inv.f;
            const punto = 0.5 + (Math.cos((fx + fy) * giro) + Math.cos((fx - fy) * giro)) / 4;
            val = 128 + scuro + (128 - v.soglia) - 255 * (1 - punto) - 10;
            if (scuro < 4) val = 0;
          }
        }
        const n = (y0 + j) * W + x0 + i;
        if (val > dati[n]) dati[n] = Math.min(255, val);
      }
    }
    if (vuoto) return null;
    const c = pennello(tela(W, H));
    c.setTransform(new DOMMatrix().scale(res).translate(-zona.x, -zona.y));
    for (const f of forme) { c.beginPath(); disegna(c, f); c.fill('evenodd'); }
    const maschera = c.getImageData(0, 0, W, H).data;
    for (let n = 0; n < dati.length; n++) if (maschera[4 * n + 3] < dati[n]) dati[n] = maschera[4 * n + 3];
    return { W, H, dati };
  }
  function disegna(c, polys) {
    for (const p of polys) { p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); }
  }

  // Tracciati di un pezzo nelle coordinate del foglio. "punti" = quanti punti usare al massimo.
  // Con "passo" (mm) il riempimento è già fatto di righe; senza, restano i contorni.
  function incidiPezzo(z, risoluzione, punti, passo) {
    const elenco = visibili(z.pannello);
    if (!elenco.length) return '';
    const zona = S.limiti(z.taglio), res = Math.min(risoluzione, Math.sqrt(punti / (zona.w * zona.h)));
    const f = campo(zona, res, S.matrice(z.posa), faccia(z.pannello).centro, [[z.taglio, ...z.fori]], elenco);
    if (!f) return '';
    const contorni = S.traccia(f, res, Math.max(0.02, 0.15 / res)).map((q) => q.map(([x, y]) => [x + zona.x, y + zona.y]));
    return passo ? S.tracciatoRighe(S.righe(contorni, passo)) : S.tracciato(contorni);
  }

  // ---- Memoria (IndexedDB: le immagini non entrano in localStorage) ----

  const apri = () => new Promise((si, no) => {
    const r = indexedDB.open('scatole-falcon-a1-pro', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('stato');
    r.onsuccess = () => si(r.result);
    r.onerror = () => no(r.error);
  });
  let ripristinato = false, revisione = null, daSalvare = false, coda = Promise.resolve();
  const idRevisione = (s) => (typeof s.revisione === 'string' ? s.revisione : null);
  // Un salvataggio alla volta, sempre con lo stato più recente.
  const conserva = () => (coda = coda.then(salva));
  async function salva() {
    if (!ripristinato) return;
    daSalvare = false;
    const nuova = nuovoId(), stato = { revisione: nuova, voci, facce, immagini: immagini.map(({ id, nome, file }) => ({ id, nome, file })), font };
    try {
      const db = await apri();
      // Se un'altra scheda ha salvato nel frattempo, vince il suo lavoro: qui non si sovrascrive.
      let superato = false;
      await new Promise((si, no) => {
        const t = db.transaction('stato', 'readwrite'), r = t.objectStore('stato').get('decorazioni');
        r.onsuccess = () => { if (!r.result || idRevisione(r.result) === revisione) t.objectStore('stato').put(stato, 'decorazioni'); else superato = true; };
        t.oncomplete = si; t.onerror = t.onabort = () => no(t.error);
      });
      db.close();
      if (!superato) revisione = nuova;
      else await rileggi('Testi e texture sono stati cambiati in un\'altra scheda. Ora vedi quelli. Ripeti qui l\'ultima modifica.');
    } catch { messaggio('Il browser non riesce a salvare testi e texture. Se chiudi la pagina li perdi.'); }
  }
  async function leggi() {
    const db = await apri();
    try {
      return await new Promise((si, no) => {
        const r = db.transaction('stato').objectStore('stato').get('decorazioni');
        r.onsuccess = () => si(r.result); r.onerror = () => no(r.error);
      });
    } finally { db.close(); }
  }
  // Riprende ciò che ha salvato un'altra scheda.
  async function rileggi(testo = '') {
    pronto(false);
    await ripristina();
    vai(pannello);
    if (scatola) mostra();
    avvisa();
    messaggio(testo);
  }
  const pronto = (si) => { ripristinato = si; document.querySelector('.decorazioni').inert = !si; };
  // Tutto si prepara a parte e si mette al suo posto in un colpo solo.
  async function ripristina() {
    try {
      const s = await leggi(), nuove = [];
      if (s) {
        font = [];
        for (const x of Array.isArray(s.immagini) ? s.immagini : []) try { nuove.push({ id: String(x.id), nome: String(x.nome), file: x.file, tela: await leggiImmagine(x.file) }); } catch { /* immagine persa */ }
        for (const x of Array.isArray(s.font) ? s.font : []) try { await attivaFont(x.id, x.dati); font.push({ id: String(x.id), nome: String(x.nome), dati: x.dati }); } catch { /* font perso */ }
        voci = (Array.isArray(s.voci) ? s.voci : []).map(S.voceSana).filter((v) => v && (v.tipo === 'testo' || nuove.some((i) => i.id === v.immagine)));
        immagini = nuove;
        revisione = idRevisione(s);
        for (const id of Object.keys(NOMI)) if (['fuori', 'dentro'].includes(s.facce?.[id])) facce[id] = s.facce[id];
      }
    } catch { /* memoria vietata o vuota: si parte senza decorazioni */ }
    pronto(true);
  }

  // ---- File caricati ----

  async function leggiImmagine(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const w = img.naturalWidth || 1000, h = img.naturalHeight || 1000;
      const vettoriale = file.type === 'image/svg+xml'; // gli SVG si possono ingrandire senza perdere qualità
      const k = vettoriale ? 2000 / Math.max(w, h) : Math.min(1, LATO_IMMAGINE / Math.max(w, h));
      const c = tela(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))), d = pennello(c);
      d.imageSmoothingQuality = 'high';
      d.drawImage(img, 0, 0, c.width, c.height);
      d.getImageData(0, 0, 1, 1); // fallisce subito se il browser vieta di leggerla
      return c;
    } finally { URL.revokeObjectURL(url); }
  }
  // La famiglia ha un nome scelto da noi: quello del file non finisce mai nel CSS.
  async function attivaFont(id, dati) {
    if (!/^font-[a-z0-9]+$/.test(id)) throw new Error('id');
    document.fonts.add(await new FontFace(id, dati).load());
  }
  async function caricaTexture(file) {
    // In memoria: il file sul disco può cambiare o sparire, e allora non si potrebbe più salvare.
    let t, copia;
    // Si salva il disegno, non l'originale: un SVG lentissimo non blocca le riaperture e i metadati (posizione GPS) non restano.
    try {
      t = await leggiImmagine(new Blob([await file.arrayBuffer()], { type: file.type }));
      copia = await new Promise((si, no) => { t.toBlob((b) => (b ? si(b) : no()), 'image/png'); });
    } catch { return messaggio(`Non riesco a leggere "${file.name}". Usa un'immagine PNG, JPG, WebP o SVG.`); }
    const id = nuovoId(), l = faccia(pannello).limiti;
    immagini.push({ id, nome: file.name, file: copia, tela: t });
    aggiungi({ tipo: 'texture', immagine: id, larghezza: Math.max(5, Math.round(Math.min(l.w * 0.5, (l.h * 0.7 * t.width) / t.height))), ripeti: false, modo: 'netto', soglia: 128, inverti: false });
  }
  async function caricaFont(file) {
    const id = `font-${nuovoId()}`;
    try {
      const dati = await file.arrayBuffer();
      await attivaFont(id, dati);
      font.push({ id, nome: file.name.replace(/\.\w+$/, ''), dati });
    } catch { return messaggio(`Non riesco a leggere "${file.name}". Usa un font TTF, OTF, WOFF o WOFF2.`); }
    const v = attiva();
    if (v?.tipo === 'testo') v.font = id;
    cambiato();
  }

  // ---- Editor ----

  const attiva = () => voci.find((v) => v.id === scelta && v.pannello === pannello);
  function messaggio(testo, annullabile = false) {
    $('dec-messaggio').textContent = testo; $('dec-avviso').hidden = !testo; $('dec-annulla').hidden = !annullabile;
  }
  function aggiungi(dati) {
    const v = { id: nuovoId(), pannello, x: 0, y: 0, angolo: 0, ...dati };
    voci.push(v);
    scelta = v.id;
    cambiato();
  }
  // Tiene in memoria solo i file ancora usati (i font restano: si scelgono dall'elenco).
  function cambiato() {
    if (voci.length || $('dec-annulla').hidden) messaggio('');
    immagini = immagini.filter((i) => voci.some((v) => v.immagine === i.id));
    mostra();
    conserva();
    avvisa();
  }

  let zoom = 1; // pixel per mm nell'editor
  function dipingi() {
    if (!scatola) return;
    const area = $('dec-area'), f = faccia(pannello), l = f.limiti, dpr = Math.min(2, devicePixelRatio || 1);
    zoom = Math.min(((area.parentElement.clientWidth || 600) - 2 * BORDO) / l.w, 420 / l.h);
    const w = Math.round(l.w * zoom) + 2 * BORDO, h = Math.round(l.h * zoom) + 2 * BORDO;
    area.width = w * dpr; area.height = h * dpr;
    area.style.width = `${w}px`; area.style.height = `${h}px`;
    const c = area.getContext('2d'), res = zoom * dpr;
    c.setTransform(res, 0, 0, res, BORDO * dpr - l.x * res, BORDO * dpr - l.y * res); // da qui in mm
    c.beginPath();
    for (const z of f.pezzi) disegna(c, z);
    c.fillStyle = '#ecd6b0';
    c.fill('evenodd');
    c.strokeStyle = '#b08d5c';
    c.lineWidth = 1 / zoom;
    c.stroke();
    const r = campo(l, res, [1, 0, 0, 1, 0, 0], f.centro, f.pezzi, di(pannello));
    if (r) {
      const t = tela(r.W, r.H), k = pennello(t), img = k.createImageData(r.W, r.H);
      for (let n = 0; n < r.dati.length; n++) {
        img.data[4 * n] = 74; img.data[4 * n + 1] = 52; img.data[4 * n + 2] = 40;
        img.data[4 * n + 3] = Math.max(0, Math.min(255, (r.dati[n] - 112) * 8));
      }
      k.putImageData(img, 0, 0);
      c.drawImage(t, l.x, l.y, r.W / res, r.H / res);
    }
    const v = attiva();
    if (v) {
      const g = ingombro(v), m = 2 / zoom;
      c.translate(f.centro[0] + v.x, f.centro[1] - v.y);
      c.rotate((v.angolo * Math.PI) / 180);
      c.setLineDash([5 / zoom, 4 / zoom]);
      c.lineWidth = 1.5 / zoom;
      c.strokeStyle = '#0b5cad';
      c.strokeRect(-g.w / 2 - m, -g.h / 2 - m, g.w + 2 * m, g.h + 2 * m);
    }
  }

  // Quanto ci si può allontanare dal centro senza uscire dalla superficie.
  const estremo = (asse, id = pannello) => { const l = faccia(id).limiti; return Math.floor(asse === 'x' ? l.w : l.h) / 2; };
  const entro = (n, asse, id = pannello) => { const m = estremo(asse, id); return Math.max(-m, Math.min(m, Math.round(n * 2) / 2)); };

  const uscita = (v) => !v.ripeti && (Math.abs(v.x) > estremo('x', v.pannello) || Math.abs(v.y) > estremo('y', v.pannello));
  // Le voci che lasciano un segno: un pannello con solo testi vuoti o finiti fuori non è decorato.
  const visibili = (id) => di(id).filter((v) => (v.tipo === 'texture' || v.testo.trim()) && !uscita(v));

  // Il punto del mouse in mm dal centro della faccia (y verso l'alto). Oltre il bordo si ferma al bordo.
  function dove(e) {
    const b = $('dec-area').getBoundingClientRect(), f = faccia(pannello), l = f.limiti;
    return [entro((e.clientX - b.left - BORDO) / zoom + l.x - f.centro[0], 'x'), entro(f.centro[1] - ((e.clientY - b.top - BORDO) / zoom + l.y), 'y')];
  }
  function sotto([x, y]) {
    const prende = (v) => {
      const g = ingombro(v), a = (v.angolo * Math.PI) / 180, dx = x - v.x, dy = v.y - y, tol = 6 / zoom;
      return v.ripeti || (Math.abs(dx * Math.cos(a) + dy * Math.sin(a)) <= g.w / 2 + tol && Math.abs(dy * Math.cos(a) - dx * Math.sin(a)) <= g.h / 2 + tol);
    };
    const qui = di(pannello).reverse();
    return qui.find((v) => !v.ripeti && prende(v)) || qui.find(prende);
  }

  const etichetta = (v) => (v.tipo === 'testo' ? `Testo: ${v.testo.split('\n')[0].slice(0, 24) || '(vuoto)'}` : `Texture: ${immagini.find((i) => i.id === v.immagine)?.nome || ''}`);
  const opzione = (valore, testo) => { const o = document.createElement('option'); o.value = valore; o.textContent = testo; return o; };
  const CAMPI = { x: 'dec-x', y: 'dec-y', angolo: 'dec-angolo', altezza: 'dec-altezza', larghezza: 'dec-larghezza' };
  const scrivi = (n) => String(Math.round(n * 100) / 100).replace('.', ',');

  // Nomi scritti sempre con textContent: arrivano dai file dell'utente.
  function mostra(anche = true) {
    const qui = di(pannello), v = attiva();
    $('dec-pannello').value = pannello;
    $('dec-lato').value = esterna(pannello) ? 'fuori' : 'dentro';
    $('dec-svuota').hidden = !voci.length && !font.length;
    S.anteprima.evidenzia(pannello, esterna(pannello));
    const perse = scatola ? voci.filter(uscita) : [];
    $('dec-fuori').hidden = !perse.length;
    $('dec-fuori').textContent = perse.length ? `Questi elementi sono fuori dalla superficie e non verranno incisi: ${perse.map((k) => `${etichetta(k)} (${NOMI[k.pannello]})`).join(', ')}. Correggi la posizione.` : '';
    $('dec-elenco').replaceChildren(...qui.map((k) => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = etichetta(k); b.dataset.voce = k.id;
      b.setAttribute('aria-pressed', String(k === v));
      return b;
    }));
    $('dec-vuoto').hidden = !!qui.length;
    $('dec-voce').hidden = !v;
    if (v) {
      const testo = v.tipo === 'testo';
      $('dec-solo-testo').hidden = !testo;
      $('dec-solo-texture').hidden = testo;
      if (anche) for (const [c, id] of Object.entries(CAMPI)) if (v[c] !== undefined) { $(id).value = scrivi(v[c]); $(id).removeAttribute('aria-invalid'); }
      if (testo) {
        if (anche) $('dec-testo').value = v.testo;
        const caricati = font.map((f) => opzione(f.id, f.nome));
        // Un font caricato che non c'è più resta indicato, così non cambia di nascosto.
        if (![...FONT, ...font.map((f) => f.id)].includes(v.font)) caricati.push(opzione(v.font, 'Font non trovato'));
        $('dec-font').replaceChildren(...caricati, ...FONT.map((f) => opzione(f, f)));
        $('dec-font').value = v.font;
      } else {
        $('dec-ripeti').checked = v.ripeti; $('dec-inverti').checked = v.inverti;
        $('dec-modo').value = v.modo; $('dec-soglia').value = 256 - v.soglia;
      }
    }
    dipingi();
  }

  // L'avviso con "Annulla" resta finché non si aggiunge altro.
  function vai(id) { pannello = id; scelta = di(id)[0]?.id ?? null; if ($('dec-annulla').hidden) messaggio(''); }

  function collega() {
    const area = $('dec-area');
    for (const [id, nome] of Object.entries(NOMI)) $('dec-pannello').append(opzione(id, nome));
    $('dec-pannello').addEventListener('change', (e) => { vai(e.target.value); mostra(); });
    $('dec-lato').addEventListener('change', (e) => { facce[pannello] = e.target.value; cambiato(); });
    $('dec-elenco').addEventListener('click', (e) => { const b = e.target.closest('[data-voce]'); if (b) { scelta = b.dataset.voce; messaggio(''); mostra(); $('dec-elenco').querySelector('[aria-pressed=true]')?.focus(); } });
    $('dec-nuovo-testo').addEventListener('click', () => {
      aggiungi({ tipo: 'testo', testo: 'Testo', font: FONT[0], altezza: Math.max(5, Math.round(faccia(pannello).limiti.h * 0.2)) });
      $('dec-testo').focus(); $('dec-testo').select();
    });
    for (const [pulsante, campoFile, carica] of [['dec-nuova-texture', 'dec-file-texture', caricaTexture], ['dec-carica-font', 'dec-file-font', caricaFont]]) {
      $(pulsante).addEventListener('click', () => $(campoFile).click());
      $(campoFile).addEventListener('change', async (e) => { const f = e.target.files[0]; e.target.value = ''; if (f?.size > 25 * MB) messaggio('Il file è troppo grande: il massimo è 25 MB.'); else if (f) await carica(f); });
    }

    // Mentre si scrive si ridisegna solo l'editor; fogli e memoria seguono dopo una breve pausa.
    let attesa;
    const dopo = () => { daSalvare = true; avvisa.attendi?.(); clearTimeout(attesa); attesa = setTimeout(() => { conserva(); avvisa(); }, 250); };
    // Cambiando scheda si salva subito; tornando si riprende il lavoro fatto altrove.
    document.addEventListener('visibilitychange', () => { if (document.hidden && daSalvare) conserva(); });
    addEventListener('focus', () => {
      coda = coda.then(async () => {
        if (!ripristinato || daSalvare) return;
        try { if (((await leggi())?.revisione ?? null) !== revisione && !daSalvare) await rileggi(); } catch { /* memoria vietata */ }
      });
    });
    const modifica = (dati) => { const v = attiva(); if (!v) return; Object.assign(v, dati); mostra(false); dopo(); };
    for (const [c, id] of Object.entries(CAMPI)) $(id).addEventListener('input', () => {
      const n = S.numero($(id).value), sposta = c === 'x' || c === 'y';
      const [min, max] = sposta ? [-estremo(c), estremo(c)] : S.LIMITI_VOCE[c], ok = n >= min && n <= max;
      $(id).setAttribute('aria-invalid', String(!ok));
      if (ok && Object.values(CAMPI).some((k) => $(k).getAttribute('aria-invalid') === 'true' && $(k).offsetParent)) messaggio('Correggi il valore segnato in rosso.');
      else messaggio(ok ? '' : `Inserisci un numero tra ${scrivi(min)} e ${scrivi(max)}.`);
      if (ok) modifica({ [c]: n });
    });
    $('dec-testo').addEventListener('input', (e) => modifica({ testo: e.target.value }));
    $('dec-font').addEventListener('change', (e) => modifica({ font: e.target.value }));
    $('dec-ripeti').addEventListener('change', (e) => modifica({ ripeti: e.target.checked }));
    $('dec-inverti').addEventListener('change', (e) => modifica({ inverti: e.target.checked }));
    $('dec-modo').addEventListener('change', (e) => modifica({ modo: e.target.value }));
    $('dec-soglia').addEventListener('input', (e) => modifica({ soglia: 256 - Number(e.target.value) }));
    $('dec-togli').addEventListener('click', () => { voci = voci.filter((v) => v !== attiva()); vai(pannello); cambiato(); });
    let tolti = null;
    $('dec-svuota').addEventListener('click', () => {
      tolti = { voci, immagini, font };
      voci = []; font = []; scelta = null;
      cambiato();
      messaggio('Testi e texture eliminati da tutte le superfici.', true);
      $('dec-annulla').focus();
    });
    $('dec-annulla').addEventListener('click', () => {
      ({ voci, immagini } = tolti);
      font = [...tolti.font, ...font]; // un font può finire di caricarsi nel frattempo
      vai(pannello);
      cambiato();
    });
    $('dec-copia').addEventListener('click', () => {
      const v = attiva(), altre = Object.keys(NOMI).filter((id) => id !== 'fondo' && id !== pannello);
      // Una parete ancora vuota prende anche il lato; più corta, tiene la decorazione dentro i suoi bordi.
      const altroLato = altre.filter((id) => di(id).length && esterna(id) !== esterna(pannello));
      for (const id of altre) if (!di(id).length) facce[id] = esterna(pannello) ? 'fuori' : 'dentro';
      const copie = altre.map((id) => ({ ...v, id: nuovoId(), pannello: id, x: entro(v.x, 'x', id), y: entro(v.y, 'y', id) }));
      voci.push(...copie);
      cambiato();
      const spostate = copie.filter((k) => Math.abs(k.x - v.x) > 0.5 || Math.abs(k.y - v.y) > 0.5).map((k) => NOMI[k.pannello]);
      messaggio(`Copiato su: ${altre.map((id) => NOMI[id]).join(', ')}.${spostate.length ? ` Su ${spostate.join(' e ')} è stato avvicinato al centro: la parete è più piccola.` : ''}${altroLato.length ? ` ${altroLato.map((id) => NOMI[id]).join(' e ')}: sull'altro lato, dove era già decorato.` : ''}`);
    });

    let presa = null, prenotato = false;
    area.addEventListener('pointerdown', (e) => {
      const p = dove(e), v = sotto(p);
      scelta = v ? v.id : null;
      if (v) { presa = [p[0] - v.x, p[1] - v.y]; area.setPointerCapture(e.pointerId); }
      mostra();
    });
    area.addEventListener('pointermove', (e) => {
      const v = attiva();
      if (!e.buttons) presa = null; // tasto rilasciato, anche fuori dalla finestra
      if (!presa || !v) return;
      const p = dove(e);
      v.x = entro(p[0] - presa[0], 'x'); v.y = entro(p[1] - presa[1], 'y');
      $('dec-x').value = scrivi(v.x); $('dec-y').value = scrivi(v.y);
      if (!prenotato) { prenotato = true; requestAnimationFrame(() => { prenotato = false; dipingi(); }); }
      dopo();
    });
    area.addEventListener('keydown', (e) => {
      const passo = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key], v = attiva();
      if (!passo || !v) return;
      e.preventDefault();
      v.x = entro(v.x + passo[0], 'x'); v.y = entro(v.y + passo[1], 'y');
      messaggio('');
      mostra();
      dopo();
    });
    addEventListener('resize', dipingi);
  }

  S.decorazioni = {
    // Faccia cliccata nell'anteprima. Si incide un solo lato: uno già decorato non si cambia di nascosto.
    scegli(id, fuori) {
      if (!ripristinato) return;
      vai(id);
      const cambia = esterna(id) !== fuori, occupata = cambia && di(id).length;
      if (occupata) messaggio(`${NOMI[id]} è già decorato ${fuori ? 'all\'interno' : 'all\'esterno'}, e si può incidere un solo lato. Per spostare tutto di là, cambia "Lato".`);
      else if (cambia) { facce[id] = fuori ? 'fuori' : 'dentro'; conserva(); }
      mostra();
    },
    // alCambio: ricalcola i fogli. attendi: disattiva i download finché non è fatto.
    async avvia(alCambio, attendi) {
      avvisa = Object.assign(() => alCambio(), { attendi });
      collega();
      await rileggi();
    },
    pronte: () => ripristinato,
    // Restituisce la domanda che serve a disporre i fogli: questo pannello è inciso all'esterno?
    aggiorna(s) { scatola = s; mostra(false); return (id) => esterna(id) && visibili(id).length > 0; },
    presenti: () => voci.length > 0,
    bozza: (fogli) => { const n = fogli.reduce((a, f) => a + f.pezzi.length, 0); return fogli.map((f) => f.pezzi.map((z) => incidiPezzo(z, 4, 6e6 / n))); },
    finale: (foglio, passo) => foglio.pezzi.map((z) => incidiPezzo(z, 12, 16e6, passo)),
    // Contorni sulla faccia indicata, in coordinate (u, v) del pannello, per l'anteprima della scatola.
    sulPannello(id, fuori) {
      const elenco = visibili(id);
      if (!elenco.length || esterna(id) !== fuori) return [];
      const f = faccia(id), l = f.limiti, res = Math.min(3, Math.sqrt(8e5 / (l.w * l.h)));
      const c = campo(l, res, [1, 0, 0, 1, 0, 0], f.centro, f.pezzi, elenco);
      return c ? S.traccia(c, res, 0.2 / res).map((q) => q.map(([x, y]) => [f.segno * (x + l.x), -(y + l.y)])) : [];
    },
  };
})();
