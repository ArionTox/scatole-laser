// Anteprima 3D della scatola: si ruota trascinando e si sceglie una faccia con un clic. Richiede geometria.js.
//
// Coordinate della scatola in mm: x lungo il fronte, y dal fronte al retro, z verso l'alto.
(function () {
  'use strict';
  const S = globalThis.Scatola;
  const LEGNO = '#ecd6b0', BRUCIATO = '#4a3428', GIUNZIONE = '#d6246e';
  const SCURO = [0.29, 0.204, 0.157], ARANCIO = [0.91, 0.459, 0.102], ACCIAIO = [0.62, 0.65, 0.68], CHIARO = [0.84, 0.74, 0.58]; // spessore, angolari, viti, divisorie
  const INIZIO = { giro: 0.52, alto: 0.6, zoom: 1 };
  const ZOOM = [0.5, 5];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

  // Vista da "giro" (attorno alla verticale) e "alto" (sopra o sotto l'orizzonte), in radianti.
  S.assiVista = (giro, alto) => {
    const sg = Math.sin(giro), cg = Math.cos(giro), sa = Math.sin(alto), ca = Math.cos(alto);
    return { destra: [cg, sg, 0], su: [-sg * sa, cg * sa, ca], avanti: [-sg * ca, cg * ca, -sa] };
  };

  // Pixel per mm. Conta solo la sfera che contiene la scatola, non l'angolo: ruotando la grandezza
  // resta identica e nessuno spigolo esce mai dal riquadro.
  const raggio = (s) => {
    const m = s.angolari?.maniglia, scatola = Math.hypot(s.L + 2 * s.sporgenza, s.W + 2 * s.sporgenzaY, s.H) / 2;
    return m ? Math.max(scatola, Math.hypot(m.daCentro + m.alto, m.lato / 2, s.H / 2)) : scatola;
  };
  S.scalaVista = (s, w, h) => (0.97 * Math.min(w, h)) / (2 * raggio(s));

  // Un pannello nello spazio: posto(u, v, k) con k = 0 sulla faccia esterna e 1 su quella interna.
  function sistema(id, s, t) {
    const { L, W, piede } = s;
    return {
      fronte: { posto: (u, v, k) => [u, k * t, v], normale: [0, -1, 0] },
      retro: { posto: (u, v, k) => [u, W - k * t, v], normale: [0, 1, 0] },
      sinistra: { posto: (u, v, k) => [k * t, u, v], normale: [-1, 0, 0] },
      destra: { posto: (u, v, k) => [L - k * t, u, v], normale: [1, 0, 0] },
      fondo: { posto: (u, v, k) => [u, v, piede + k * t], normale: [0, 0, -1] },
    }[id];
  }

  // La prima faccia incontrata guardando lungo la vista e passando per "punto".
  S.facciaColpita = function (s, t, { avanti }, punto) {
    let vicina = null;
    for (const q of s.pannelli) for (const k of [0, 1]) {
      const { posto, normale } = sistema(q.id, s, t), verso = dot(avanti, normale);
      if (Math.abs(verso) < 1e-6 || (verso < 0) !== (k === 0)) continue; // di taglio, o vista da dietro
      const o = posto(0, 0, k), l = dot([o[0] - punto[0], o[1] - punto[1], o[2] - punto[2]], normale) / verso;
      const [x, y, z] = punto.map((c, i) => c + l * avanti[i]);
      const [u, v] = q.id === 'fondo' ? [x, y] : q.id === 'fronte' || q.id === 'retro' ? [x, z] : [y, z];
      if ((!vicina || l < vicina.l) && q.pezzi.some((g) => S.dentro(g.contorno, u, v) && !g.fori.some((f) => !f.vite && S.dentro(f, u, v)))) vicina = { id: q.id, fuori: k === 0, l };
    }
    // Lo spessore del legno: davanti a tutto conta come il suo pannello, dal lato che si vede.
    for (const q of s.pannelli) {
      const { posto, normale } = sistema(q.id, s, t), fuori = dot(avanti, normale) < 0;
      for (const poly of q.pezzi.flatMap((g) => [g.contorno, ...g.fori.filter((f) => !f.vite)])) for (let i = 0; i < poly.length; i++) {
        const a = posto(...poly[i], 0), b = posto(...poly[(i + 1) % poly.length], 0), c = posto(...poly[i], 1);
        const e = b.map((n, j) => n - a[j]), f = c.map((n, j) => n - a[j]);
        const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], verso = dot(avanti, n);
        if (Math.abs(verso) < 1e-6) continue;
        const l = dot(a.map((x, j) => x - punto[j]), n) / verso;
        if (vicina && l > vicina.l - 1e-6) continue;
        const d = punto.map((x, j) => x + l * avanti[j] - a[j]), h = dot(d, e) / dot(e, e), k = dot(d, f) / dot(f, f);
        if (h >= 0 && h <= 1 && k >= 0 && k <= 1) vicina = { id: q.id, fuori, l };
      }
    }
    return vicina;
  };

  // La testa svasata di una vite: esce dal foro (raggio 1.7) e si allarga fino a 3 mm, lungo l'asse i verso -.
  function testa({ punto, asse: i }, t) {
    const o = punto.map((n, k) => (k === i ? n - t : n)); // sulla faccia esterna del legno
    const N = 24, u = (i + 1) % 3, v = (i + 2) % 3;
    const p = (r, j, h) => { const q = [...o], a = (2 * Math.PI * (j % N)) / N; q[i] -= h; q[u] += r * Math.cos(a); q[v] += r * Math.sin(a); return q; };
    return Array.from({ length: N }, (_, j) => {
      const a = p(1.7, j, 0), b = p(1.7, j + 1, 0), c = p(3, j + 1, 1.3), d = p(3, j, 1.3);
      return [[o, a, b], [p(0, 0, 1.3), c, d], [d, c, b], [d, b, a]];
    }).flat();
  }

  // Pezzi stampati e teste delle viti in coordinate della scatola, triangoli antiorari visti da fuori.
  S.triangoliAngolari = function (angolari, t) {
    const plastica = [], viti = [], pezzi = {};
    for (const { tipo, x, y, z, sx, sy, assi: [a, b, c] = [[sx, 0, 0], [0, sy, 0], [0, 0, 1]] } of angolari ? angolari.posti : []) {
      const m = angolari[tipo];
      const g = pezzi[tipo] ||= { plastica: S.meshAngolare(m), viti: S.vitiAngolare(m).flatMap((v) => testa(v, t)) };
      // Uno specchio rovescia i triangoli: si rimettono nel verso giusto.
      const specchio = dot([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], c) < 0;
      const metti = (tri) => { const q = tri.map((v) => [x, y, z].map((o, k) => o + v[0] * a[k] + v[1] * b[k] + v[2] * c[k])); return specchio ? q.reverse() : q; };
      for (const tri of g.plastica) plastica.push(metti(tri));
      for (const tri of g.viti) viti.push(metti(tri));
    }
    return { plastica, viti };
  };

  // Le divisorie di legno in coordinate della scatola.
  S.triangoliDivisorie = (s, t) => (!s.divisorie || s.divisorie.stampa ? [] : s.divisorie.xs.flatMap((c) => s.divisorie.pezzi.flatMap((z) =>
    S.prisma(z.contorno, t).map((tri) => tri.map(([u, v, k]) => [c - t / 2 + k, s.divisorie.y + u, s.piede + t + v])))));

  // ---- Disegno (WebGL 2) ----

  const VERTICI = `#version 300 es
    in vec3 posto; in vec2 uv; in vec3 normale;
    uniform vec3 destra, su, avanti, centro; uniform vec2 scala; uniform float fondo;
    out vec2 st; out float luce;
    void main() {
      vec3 p = posto - centro;
      gl_Position = vec4(dot(p, destra) * scala.x, dot(p, su) * scala.y, dot(p, avanti) / fondo, 1.0);
      vec3 n = vec3(dot(normale, destra), dot(normale, su), dot(normale, avanti));
      luce = 0.8 + 0.22 * abs(dot(n, normalize(vec3(-0.35, 0.45, 0.82))));
      st = uv;
    }`;
  const FRAMMENTI = `#version 300 es
    precision mediump float;
    in vec2 st; in float luce;
    uniform sampler2D tela; uniform vec4 tinta; uniform float piena;
    out vec4 colore;
    void main() {
      vec4 c = piena > 0.5 ? vec4(tinta.rgb, 1.0) : texture(tela, st);
      if (c.a < 0.5) discard;
      vec3 k = c.rgb / c.a;
      if (piena < 0.5) k = mix(k, tinta.rgb, tinta.a);
      colore = vec4(min(k * luce, 1.0), 1.0);
    }`;

  let gl = null, area = null, prog, luoghi, bordi = null, facce = [], corpi = [];
  let scatola = null, spessore = 3, decori = () => [], scelta = null, vista = { ...INIZIO };

  function prepara() {
    prog = gl.createProgram();
    for (const [tipo, testo] of [[gl.VERTEX_SHADER, VERTICI], [gl.FRAGMENT_SHADER, FRAMMENTI]]) {
      const o = gl.createShader(tipo);
      gl.shaderSource(o, testo); gl.compileShader(o); gl.attachShader(prog, o);
    }
    ['posto', 'uv', 'normale'].forEach((n, i) => gl.bindAttribLocation(prog, i, n));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    luoghi = Object.fromEntries(['destra', 'su', 'avanti', 'centro', 'scala', 'fondo', 'tela', 'tinta', 'piena'].map((n) => [n, gl.getUniformLocation(prog, n)]));
    bordi = null; facce = []; corpi = [];
  }

  // Ogni vertice: posto (3), uv (2), normale (3).
  function solido(numeri) {
    const vao = gl.createVertexArray(), buf = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(numeri), gl.STATIC_DRAW);
    [[3, 0], [2, 12], [3, 20]].forEach(([n, da], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 32, da); });
    return { vao, buf, n: numeri.length / 8 };
  }
  const quadro = (p, uv, n) => [0, 1, 2, 0, 2, 3].flatMap((i) => [...p[i], ...uv[i], ...n]);

  // Triangoli con la normale di ciascuno, così ogni faccia prende la sua luce.
  const sfaccettato = (triangoli) => triangoli.flatMap(([a, b, c]) => {
    const [ux, uy, uz] = b.map((k, i) => k - a[i]), [vx, vy, vz] = c.map((k, i) => k - a[i]);
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], g = Math.hypot(...n) || 1;
    return [a, b, c].flatMap((p) => [...p, 0, 0, ...n.map((k) => k / g)]);
  });

  // L'immagine di una faccia: legno, incisioni e giunzioni. Trasparente dove il legno manca.
  function dipingi(q, l, fuori) {
    const res = Math.min(3, 1536 / Math.max(l.w, l.h)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(l.w * res)); c.height = Math.max(1, Math.round(l.h * res));
    const d = c.getContext('2d');
    d.setTransform(c.width / l.w, 0, 0, c.height / l.h, (-l.x * c.width) / l.w, (-l.y * c.height) / l.h);
    // Senza closePath, che con decine di migliaia di contorni blocca la pagina: fill li chiude da sé.
    const giro = (poly) => poly.forEach(([x, y], i) => (i ? d.lineTo(x, y) : d.moveTo(x, y)));
    d.fillStyle = LEGNO;
    for (const z of q.pezzi) { d.beginPath(); [z.contorno, ...z.fori].forEach(giro); d.fill('evenodd'); }
    d.globalCompositeOperation = 'source-atop'; // il resto solo sul legno
    d.fillStyle = BRUCIATO;
    d.beginPath(); decori(q.id, fuori).forEach(giro); d.fill('evenodd');
    d.strokeStyle = GIUNZIONE; d.lineWidth = 0.0035 * Math.max(scatola.L, scatola.W, scatola.H); d.lineJoin = 'round';
    for (const g of q.linee) { d.beginPath(); giro(g); d.stroke(); }
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  function costruisci() {
    for (const f of [...facce, ...corpi, bordi].filter(Boolean)) { gl.deleteVertexArray(f.vao); gl.deleteBuffer(f.buf); if (f.tex) gl.deleteTexture(f.tex); }
    const lati = [];
    facce = scatola.pannelli.flatMap((q) => {
      const { posto, normale } = sistema(q.id, scatola, spessore), l = S.limiti(q.pezzi.flatMap((z) => z.contorno));
      // Lo spessore: un rettangolo bruciato lungo ogni lato dei contorni.
      for (const poly of q.pezzi.flatMap((z) => [z.contorno, ...z.fori])) poly.forEach((a, i) => {
        const b = poly[(i + 1) % poly.length], g = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const o = posto(0, 0, 0), n = posto((b[1] - a[1]) / g, (a[0] - b[0]) / g, 0).map((x, j) => x - o[j]);
        lati.push(...quadro([posto(...a, 0), posto(...b, 0), posto(...b, 1), posto(...a, 1)], [[0, 0], [0, 0], [0, 0], [0, 0]], n));
      });
      const angoli = [[0, 0], [1, 0], [1, 1], [0, 1]];
      return [0, 1].map((k) => ({
        id: q.id, fuori: k === 0, tex: dipingi(q, l, k === 0),
        ...solido(quadro(angoli.map(([a, b]) => posto(l.x + a * l.w, l.y + b * l.h, k)), angoli, normale)),
      }));
    });
    bordi = solido(lati);
    const { plastica, viti } = S.triangoliAngolari(scatola.angolari, spessore);
    corpi = [[plastica, ARANCIO], [viti, ACCIAIO], [S.triangoliDivisorie(scatola, spessore), CHIARO]].filter(([l]) => l.length).map(([l, tinta]) => ({ ...solido(sfaccettato(l)), tinta }));
  }

  function inquadra() {
    const { L, W, H } = scatola, w = area.clientWidth, h = area.clientHeight;
    return { w, h, centro: [L / 2, W / 2, H / 2], zoom: vista.zoom * S.scalaVista(scatola, w, h) };
  }

  function disegna() {
    if (!gl || !scatola || gl.isContextLost() || !area.clientWidth) return;
    const dpr = Math.min(2, devicePixelRatio || 1), q = inquadra(), assi = S.assiVista(vista.giro, vista.alto);
    const w = Math.round(q.w * dpr), h = Math.round(q.h * dpr);
    if (area.width !== w || area.height !== h) { area.width = w; area.height = h; }
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(prog);
    for (const n of ['destra', 'su', 'avanti']) gl.uniform3fv(luoghi[n], assi[n]);
    gl.uniform3fv(luoghi.centro, q.centro);
    gl.uniform2f(luoghi.scala, (2 * q.zoom) / q.w, (2 * q.zoom) / q.h);
    gl.uniform1f(luoghi.fondo, 1.1 * raggio(scatola));
    gl.uniform1f(luoghi.piena, 1);
    for (const c of [{ ...bordi, tinta: SCURO }, ...corpi]) {
      gl.uniform4f(luoghi.tinta, ...c.tinta, 1);
      gl.bindVertexArray(c.vao);
      gl.drawArrays(gl.TRIANGLES, 0, c.n);
    }
    gl.uniform1f(luoghi.piena, 0);
    for (const f of facce) {
      const mia = scelta && f.id === scelta.id && f.fuori === scelta.fuori;
      gl.uniform4f(luoghi.tinta, 0.2, 0.6, 1, mia ? 0.42 : 0);
      gl.bindTexture(gl.TEXTURE_2D, f.tex);
      gl.bindVertexArray(f.vao);
      gl.drawArrays(gl.TRIANGLES, 0, f.n);
    }
  }
  let prenotato = false;
  const presto = () => { if (!prenotato) { prenotato = true; requestAnimationFrame(() => { prenotato = false; disegna(); }); } };

  function colpita(e) {
    const b = area.getBoundingClientRect(), q = inquadra(), assi = S.assiVista(vista.giro, vista.alto);
    const x = (e.clientX - b.left - b.width / 2) / q.zoom, y = (b.top + b.height / 2 - e.clientY) / q.zoom;
    return S.facciaColpita(scatola, spessore, assi, q.centro.map((c, i) => c + x * assi.destra[i] + y * assi.su[i]));
  }
  function ruota(dx, dy) {
    vista.giro -= dx;
    vista.alto = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, vista.alto + dy));
    presto();
  }

  function ingrandisci(k) { vista.zoom = Math.max(ZOOM[0], Math.min(ZOOM[1], vista.zoom * k)); presto(); }

  S.anteprima = {
    ingrandisci,
    // False se il browser non ha il 3D.
    avvia(canvas, alClic) {
      area = canvas;
      gl = area.getContext('webgl2', { antialias: true, alpha: true });
      if (!gl) return false;
      try { prepara(); } catch { gl = null; return false; } // la pagina deve funzionare anche senza 3D
      area.addEventListener('webglcontextlost', (e) => e.preventDefault());
      area.addEventListener('webglcontextrestored', () => { prepara(); if (scatola) costruisci(); presto(); });
      new ResizeObserver(presto).observe(area);
      addEventListener('resize', presto); // anche quando cambia solo la scala dello schermo
      let da = null, mosso = 0;
      const dita = new Map(); // con due dita si ingrandisce
      const distanza = () => { const [a, b] = [...dita.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; };
      area.addEventListener('pointerdown', (e) => { if (e.button) return; dita.set(e.pointerId, [e.clientX, e.clientY]); da = [e.clientX, e.clientY]; mosso = dita.size > 1 ? 100 : 0; area.setPointerCapture(e.pointerId); });
      area.addEventListener('pointermove', (e) => {
        if (!e.buttons) { da = null; dita.delete(e.pointerId); }
        if (!da || !dita.has(e.pointerId)) return;
        if (dita.size > 1) {
          const prima = distanza();
          dita.set(e.pointerId, [e.clientX, e.clientY]);
          ingrandisci(distanza() / prima);
          return;
        }
        const dx = e.clientX - da[0], dy = e.clientY - da[1];
        mosso += Math.abs(dx) + Math.abs(dy);
        da = [e.clientX, e.clientY];
        if (mosso > 5) ruota(dx * 0.009, dy * 0.009);
      });
      area.addEventListener('pointerup', (e) => {
        const f = da && mosso <= 5 && scatola ? colpita(e) : null;
        dita.delete(e.pointerId);
        da = [...dita.values()][0] || null; // il dito rimasto riprende a ruotare da dov'è
        if (f) alClic(f.id, f.fuori);
      });
      area.addEventListener('pointercancel', (e) => { dita.delete(e.pointerId); da = [...dita.values()][0] || null; });
      // Rotellina, o due dita sul touchpad: la pagina sotto non deve scorrere. Firefox può contare in righe.
      area.addEventListener('wheel', (e) => {
        e.preventDefault();
        const d = e.deltaY * (e.deltaMode ? 33 : 1);
        ingrandisci(Math.exp(-Math.max(-150, Math.min(150, d)) * 0.0015));
      }, { passive: false });
      area.addEventListener('keydown', (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return; // scorciatoie del browser
        const passo = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
        if (e.key === '+' || e.key === '-') { e.preventDefault(); ingrandisci(e.key === '+' ? 1.25 : 0.8); }
        if (passo) { e.preventDefault(); ruota(passo[0] * 0.15, passo[1] * 0.15); }
      });
      return true;
    },
    // incisioni(id, fuori): contorni incisi su una faccia, in coordinate del pannello.
    mostra(s, t, incisioni) {
      scatola = s; spessore = t; decori = incisioni;
      if (gl && !gl.isContextLost()) { costruisci(); presto(); }
    },
    evidenzia(id, fuori) { scelta = { id, fuori }; presto(); },
    iniziale() { vista = { ...INIZIO }; presto(); },
  };
})();
