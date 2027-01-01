// Pagina: modulo, anteprime e download. Richiede tutti gli altri file di questa cartella.
(function () {
  'use strict';
  const S = globalThis.Scatola, D = S.decorazioni;
  const $ = (id) => document.getElementById(id);
  const modulo = $('modulo');
  const CHIAVE = 'scatole-falcon-a1-pro';
  const NUMERICI = Object.keys(S.INIZIALI).filter((k) => typeof S.INIZIALI[k] === 'number');
  const SCELTE = Object.keys(S.INIZIALI).filter((k) => typeof S.INIZIALI[k] === 'string'), SPUNTE = ['numeri', 'piastrine', 'manigliaAFilo'];
  const USATI_DAL_PROVINO = ['spessore', 'dente', 'profondita', 'kerf', 'margine', 'distanza', 'sporgenza', 'rialzo'];
  // Con valori sbagliati il provino bloccherebbe la pagina: si controlla anche al clic, non solo nel pulsante.
  const provinoPronto = (errori) => !USATI_DAL_PROVINO.some((c) => errori[c]);
  let fogli = [], parametri = null, angolari = null, distinta = [];

  // ---- Modulo ----

  function faiCampo(div) {
    const c = div.dataset.campo, nome = div.textContent, aiuto = div.dataset.aiuto, unita = div.dataset.unita ?? 'mm';
    div.className = 'campo';
    div.innerHTML = `<label for="${c}">${nome}</label>
      <div class="valore"><input id="${c}" name="${c}" type="text" inputmode="decimal" autocomplete="off" aria-describedby="${c}-msg${aiuto ? ` ${c}-aiuto` : ''}"><span>${unita}</span></div>
      <small class="messaggio" id="${c}-msg"></small>${aiuto ? `<small id="${c}-aiuto">${aiuto}</small>` : ''}`;
  }
  modulo.querySelectorAll('[data-campo]').forEach(faiCampo);

  // Un campo per ogni scomparto tranne l'ultimo, che prende quello che resta.
  const campiScomparti = () => [...$('scomparti').querySelectorAll('input')];
  const scrivi = (n) => String(n).replace('.', ',');
  function metti(larghezze) {
    $('scomparti').replaceChildren(...larghezze.map((n, i) => {
      const div = document.createElement('div');
      div.dataset.campo = `scomparto-${i + 1}`;
      div.textContent = `Scomparto ${i + 1}${i ? '' : ', da Sinistra'}`;
      faiCampo(div);
      div.querySelector('input').value = Number.isNaN(n) ? '' : scrivi(n);
      return div;
    }));
  }
  // Se cambia il numero restano le misure già scritte, anche quelle tolte per un attimo mentre si scrive "10".
  // Quelle nuove dividono in parti uguali lo spazio rimasto.
  let ricordate = [];
  function adegua(p) {
    const ci = campiScomparti().length, n = p.divisorie;
    if (p.distanze !== 'scelte' || n === ci || !Number.isInteger(n) || n < 0 || n > 20 || !(S.spazioScomparti(p) > 0)) return false;
    p.scomparti.forEach((v, i) => { ricordate[i] = v; });
    const vecchie = ricordate.slice(0, n), libero = S.spazioScomparti(p) - vecchie.reduce((a, v) => a + (v || 0), 0);
    const nuova = Math.floor((libero / (n - vecchie.length + 1)) * 10) / 10;
    if (!(nuova > 0)) metti(S.larghezzeScomparti({ ...p, distanze: 'uguali' }).slice(0, n).map((v) => Math.floor(v * 10) / 10));
    else metti([...vecchie, ...Array(n - vecchie.length).fill(nuova)]);
    return true;
  }

  function leggi() {
    const p = {};
    for (const c of NUMERICI) p[c] = S.numero(modulo.elements[c].value);
    for (const c of SCELTE) p[c] = modulo.elements[c].value;
    for (const c of SPUNTE) p[c] = modulo.elements[c].checked;
    p.scomparti = p.distanze === 'scelte' ? campiScomparti().map((i) => S.numero(i.value)) : [];
    return p;
  }
  function riempi(p) {
    for (const c of NUMERICI) modulo.elements[c].value = String(p[c]).replace('.', ',');
    for (const c of SCELTE) modulo.elements[c].value = p[c];
    for (const c of SPUNTE) modulo.elements[c].checked = p[c];
    ricordate = [];
    metti(p.scomparti);
  }
  // Un valore mancante o di tipo sbagliato torna a quello iniziale; se il resto non è valido, tutto.
  function salvati() {
    try {
      const letti = JSON.parse(localStorage.getItem(CHIAVE)) || {}, p = {};
      for (const c of Object.keys(S.INIZIALI)) p[c] = typeof letti[c] === typeof S.INIZIALI[c] ? letti[c] : S.INIZIALI[c];
      if (!Array.isArray(p.scomparti) || !p.scomparti.every(Number.isFinite) || p.scomparti.length > 20) p.scomparti = [];
      const sana = SCELTE.every((c) => [...modulo.elements[c]].some((r) => r.value === p[c])) && !Object.keys(S.valida(p)).length;
      return sana ? p : S.INIZIALI;
    } catch { return S.INIZIALI; }
  }
  function salva(p) {
    try { localStorage.setItem(CHIAVE, JSON.stringify(p)); } catch { /* il browser può vietarlo: si perde solo la memoria */ }
  }

  // ---- Aggiornamento ----

  const mm = (n) => String(Math.round(n * 10) / 10).replace('.', ',');
  const quanti = (n, uno, tanti) => `${n} ${n === 1 ? uno : tanti}`;
  function mostra(id, testo) { $(id).hidden = !testo; $(id).textContent = testo; }

  function aggiorna() {
    if (adegua(leggi())) return aggiorna();
    const p = leggi(), errori = S.valida(p);
    $('sporgenza').closest('.campo').hidden = p.spigoli === 'denti';
    const righe = p.riempimento === 'righe';
    $('passo').closest('.campo').hidden = !righe;
    $('legno').closest('.campo').hidden = p.angolari === 'nessuno' && !p.piastrine && p.maniglia === 'nessuna' && !(p.divisorie > 0);
    $('divisorie-scelte').hidden = !(p.divisorie > 0);
    $('scomparti').hidden = p.distanze !== 'scelte';
    $('dec-uso').textContent = righe
      ? 'Le incisioni sono righe verdi già riempite. In Falcon Design Space lascia quel livello su "Line Engraving".'
      : 'Le incisioni sono contorni verdi. In Falcon Design Space imposta quel livello su "Fill Engraving", altrimenti incide solo il bordo.';
    $('maniglia-a-filo').hidden = p.maniglia === 'nessuna' || !S.latiSporgenti(p, p.maniglia);
    for (const c of [...NUMERICI, ...campiScomparti().map((i) => i.name)]) {
      const e = errori[c] || '';
      $(`${c}-msg`).textContent = e;
      $(c).closest('.campo').classList.toggle('sbagliato', !!e);
      $(c).setAttribute('aria-invalid', String(!!e));
      if (e && $(c).closest('details')) $(c).closest('details').open = true;
    }
    // Un gruppo chiuso dice comunque che cosa contiene: le scelte fatte, o la sua prima misura.
    for (const d of modulo.querySelectorAll('details')) {
      const scelte = [...d.querySelectorAll('[type=radio]:checked, [name=piastrine]:checked')].map((i) => i.closest('label').textContent.trim().split(',')[0]);
      if (p.maniglia !== 'nessuna' && d.querySelector('#maniglia')) scelte.push('Maniglia');
      if (d.id === 'gruppo-divisorie') d.querySelector('small').textContent = p.divisorie > 0 ? `${p.divisorie}, ${p.divisorieTipo === 'stampa' ? 'stampate in 3D' : 'al laser'}` : 'Nessuna';
      else d.querySelector('small').textContent = scelte.join(' + ') || `${d.querySelector('input').value} mm`;
    }
    let s = null, problema = Object.keys(errori).length ? 'Correggi i valori segnalati per generare i fogli.' : '';
    fogli = [];
    parametri = null;
    angolari = null;
    const aspetta = !D.pronte(); // testi e texture non ancora letti: i file sarebbero senza incisioni
    if (!problema) {
      try {
        s = S.costruisci(p);
        $('anteprime').hidden = false; // l'editor ne misura la larghezza
        fogli = S.disponi(s, p, D.aggiorna(s));
        parametri = p;
        angolari = s.angolari;
      } catch (e) { problema = e.message; }
    }
    const pronto = !!parametri, larghezze = pronto && p.divisorie > 0 ? S.larghezzeScomparti(p) : [];
    $('scomparti-nota').textContent = !larghezze.length ? '' : p.distanze === 'uguali' ? `Ogni scomparto è largo ${mm(larghezze[0])} mm.` : `Scomparto ${larghezze.length}, fino a Destra: ${mm(larghezze.at(-1))} mm. È quello che resta.`;
    $('tutto').disabled = $('stl').disabled = $('csv').disabled = !pronto || aspetta;
    $('stl').hidden = !angolari;
    $('provino').disabled = !provinoPronto(errori);
    $('anteprime').hidden = $('scatola').inert = !pronto; // resta in vista, spenta, l'ultima scatola giusta
    mostra('errore', problema);
    if (!pronto) {
      mostra('avviso', '');
      $('totali').textContent = 'Nessun foglio';
      $('ingombro').textContent = '';
      return;
    }
    salva(p);
    const pareti = s.pannelli.reduce((n, q) => n + q.pezzi.length, 0), divisa = pareti > s.pannelli.length, { divisorie } = s;
    const pezzi = pareti + (divisorie && !divisorie.stampa ? divisorie.xs.length * divisorie.pezzi.length : 0);
    $('totali').textContent = `${quanti(pezzi, 'pezzo', 'pezzi')} su ${quanti(fogli.length, 'foglio', 'fogli')}`;
    $('ingombro').textContent = `Esterno ${mm(s.L + 2 * s.sporgenza)} × ${mm(s.W + 2 * s.sporgenzaY)} × ${mm(s.H)} mm${s.sporgenza ? ', sporgenze comprese' : ''}. Interno ${mm(s.L - 2 * p.spessore)} × ${mm(s.W - 2 * p.spessore)} × ${mm(s.H - s.piede - p.spessore)} mm.`;
    mostra('avviso', s.avvisi.join(' '));
    const passi = [], note = [];
    if (angolari) {
      const viti = S.quanteViti(angolari);
      note.push(`Pezzi da stampare in 3D: ${angolari.posti.length}. Servono ${viti} viti M3×12 a testa svasata e ${viti} dadi M3. La testa delle viti sporge circa 1,5 mm dal legno.`);
    }
    if (divisa && !s.pannelli.some((q) => q.dritta)) passi.push(p.giunzione === 'rondine'
      ? 'Unisci prima i pezzi divisi. Appoggiali in piano e premi i denti dall\'alto. Non serve colla.'
      : `Unisci prima i pezzi divisi, in piano. ${angolari?.piastrina ? 'Incolla solo dove non ci sono le piastrine.' : 'Incollali e aspetta che la colla sia asciutta.'}`);
    if (angolari?.piastrina) passi.push('Avvita le piastrine in piano, prima di montare la scatola. I dadi vanno nelle tasche esagonali, le viti entrano da fuori.');
    else if (p.piastrine && !s.pannelli.some((q) => q.id !== 'fondo' && q.pezzi.length > 1)) note.push('Nessuna parete è divisa, quindi non servono piastrine.');
    // Prima della maniglia: le viti delle guide entrano da fuori, e l'arco potrebbe coprirle.
    if (divisorie) {
      const { versoSinistra: girate } = angolari.guida, tutte = divisorie.xs.length;
      const canale = !girate.length ? 'a destra delle viti' : girate.length === tutte ? 'a sinistra delle viti' : `a destra delle viti, ma a sinistra per ${girate.length > 1 ? 'le divisorie' : 'la divisoria'} ${girate.join(', ')} (la 1 è la più vicina a Sinistra)`;
      passi.push(`Avvita le guide dentro Fronte e Retro, prima di montare la scatola. Guardando la scatola da davanti, il canale va ${canale}. Se è dall'altra parte, gira la guida sottosopra.`);
      if (divisorie.pezzi.length > 1) passi.push(`Ogni divisoria è in ${divisorie.pezzi.length} pezzi: uniscili e incollali in piano.`);
      note.push(`${divisorie.stampa ? 'Le divisorie e le guide sono' : 'Le guide sono'} nel file STL: nel programma di stampa separa il file in oggetti. Le guide si stampano sdraiate con il canale in alto, senza supporti.`);
    }
    if (angolari?.maniglia) {
      passi.push(`Avvita la maniglia su ${angolari.maniglia.dove}, prima di montare la scatola. Qui le viti entrano da dentro e i dadi vanno ${angolari.maniglia.gola ? 'nelle fessure sopra la' : 'nelle tasche della'} maniglia.`);
      if (p.angolari === 'nessuno') note.push('Tirando la maniglia la parete può staccarsi. Incolla gli spigoli o aggiungi gli angolari.');
    }
    if (p.spigoli === 'croce') {
      const [lunghe, corte] = s.lunghe ? ['Fronte e Retro', 'Sinistra e Destra'] : ['Sinistra e Destra', 'Fronte e Retro'];
      passi.push(`Infila il fondo nelle fessure di ${lunghe}.`, `Fai scendere ${corte} dall'alto.`);
      if (p.angolari === 'nessuno') note.push(`Solleva la scatola solo da ${lunghe}. Le altre due pareti si sfilano.`);
    } else if (p.spigoli === 'fessure') passi.push('Metti il fondo tra Sinistra e Destra.', `Spingi Fronte e Retro sui denti che sporgono.${p.angolari === 'nessuno' ? ' Incolla i denti se non vuoi che si sfili.' : ''}`);
    else if (p.rialzo > 0) passi.push('Infila il fondo nelle fessure mentre chiudi le quattro pareti. Dopo non si può aggiungere.');
    if (p.spigoli === 'denti' && p.giunzione === 'rondine' && p.angolari === 'nessuno') note.push('Gli spigoli a denti senza colla tengono solo per attrito.');
    if (angolari?.basso || angolari?.alto) passi.push('Avvita gli angolari. I dadi vanno nelle tasche esagonali, le viti entrano da fuori.');
    if (divisorie) passi.push('Infila le divisorie dall\'alto nelle guide. Non vanno incollate.');
    if (!passi.length && !note.length) note.push('Questa scatola non ha istruzioni particolari.');
    for (const [id, testi] of [['da-sapere', note], ['colla', passi]]) {
      $(id).hidden = !testi.length;
      $(id).replaceChildren(...testi.map((t) => Object.assign(document.createElement('li'), { textContent: t })));
    }
    $('nome-giunzione').textContent = p.giunzione === 'rondine' ? 'Giunzione a coda di rondine' : 'Giunzione a pettine';
    $('legenda').hidden = !divisa;
    distinta = S.distinta(s, fogli, p);
    $('distinta-nota').textContent = S.NOTA_DISTINTA;
    const riga = (tag, celle) => `<tr>${celle.map((c, i) => `<${tag}${i && i < 5 ? ' class="numero"' : ''}>${c}</${tag}>`).join('')}</tr>`;
    $('distinta').innerHTML = `<thead>${riga('th', S.COLONNE_DISTINTA.map(([t]) => t))}</thead><tbody>${distinta.map((r) => riga('td', S.COLONNE_DISTINTA.map(([, c]) => S.cellaDistinta(r, c)))).join('')}</tbody>`;
    S.anteprima.mostra(s, p.spessore, D.sulPannello);
    const bozze = D.bozza(fogli);
    const largo = Math.max(...fogli.map((f) => f.w)); // stessa scala per tutti i fogli
    $('fogli').innerHTML = fogli.map((f, i) => {
      // Tratti più spessi solo a schermo: il file scaricato resta quello originale.
      const svg = S.svgFoglio(f, p, bozze[i]).replace(/^<\?xml.*\n/, '').replace(/ (width|height)="[\d.]+mm"/g, '')
        .replace(/ id="\w+"/g, '').replaceAll('stroke-width="0.1"', 'stroke-width="0.7"');
      return `<figure>${svg}<figcaption><span>Foglio ${i + 1}: ${f.pezzi.some((z, k) => z.fuori || bozze[i]?.[k]) ? f.pezzi.map((z) => z.nome).join(', ') : quanti(f.pezzi.length, 'pezzo', 'pezzi')}, ${mm(f.w)} × ${mm(f.h)} mm</span>
        <button type="button" data-foglio="${i}"${aspetta ? ' disabled' : ''}>Scarica foglio ${i + 1}</button></figcaption></figure>`;
    }).join('');
    // Da codice e non come attributo style, che la CSP della pagina vieta.
    $('fogli').querySelectorAll('svg').forEach((svg, i) => {
      svg.style.width = `${(100 * fogli[i].w) / largo}%`;
      svg.style.aspectRatio = `${fogli[i].w} / ${fogli[i].h}`; // altezza nota anche prima di disegnarlo
    });
  }

  // ---- Download ----

  function scarica(nome, dati, tipo) {
    const url = URL.createObjectURL(new Blob([dati], { type: tipo }));
    const a = document.createElement('a');
    a.href = url;
    a.download = nome;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  const base = () => `scatola-${['lunghezza', 'larghezza', 'altezza'].map((c) => mm(parametri[c]).replace(',', '_')).join('x')}`;
  const nomeFoglio = (i) => `${base()}-foglio-${i + 1}.svg`;

  const nomeCsv = () => `${base()}-distinta.csv`;
  const nomeStl = () => `${base()}-stampa-3d.stl`;

  // Le incisioni si ricalcano alla massima precisione solo ora: può volerci qualche secondo.
  function prepara(pulsante, lavoro) {
    const righe = parametri.riempimento === 'righe';
    const svg = (f) => S.svgFoglio(f, parametri, D.finale(f, righe ? parametri.passo : 0), righe);
    if (!D.presenti()) return lavoro(svg);
    const testo = pulsante.textContent, aFuoco = document.activeElement === pulsante;
    pulsante.textContent = 'Preparo le incisioni…';
    pulsante.disabled = true;
    setTimeout(() => {
      // Si riattiva a parte: i clic fatti mentre la pagina era occupata non devono scaricare di nuovo.
      try { if (parametri) lavoro(svg); } finally { setTimeout(() => { pulsante.textContent = testo; pulsante.disabled = !parametri; if (aFuoco) pulsante.focus(); }, 50); }
    }, 50);
  }

  $('fogli').addEventListener('click', (e) => {
    const b = e.target.closest('[data-foglio]');
    if (!b) return;
    const i = Number(b.dataset.foglio);
    prepara(b, (svg) => scarica(nomeFoglio(i), svg(fogli[i]), 'image/svg+xml'));
  });
  $('tutto').addEventListener('click', () => prepara($('tutto'), (svg) => scarica(
    `${base()}.zip`, S.zip([
    ...fogli.map((f, i) => ({ nome: nomeFoglio(i), testo: svg(f) })),
    ...(angolari ? [{ nome: nomeStl(), dati: S.stlAngolari(angolari) }] : []),
    { nome: nomeCsv(), testo: S.csvDistinta(distinta) },
  ]), 'application/zip')));
  $('provino').addEventListener('click', () => {
    const p = leggi();
    if (provinoPronto(S.valida(p))) scarica('provino.svg', S.svgProvino(p), 'image/svg+xml');
  });
  $('csv').addEventListener('click', () => scarica(nomeCsv(), S.csvDistinta(distinta), 'text/csv'));
  $('stl').addEventListener('click', () => scarica(nomeStl(), S.stlAngolari(angolari), 'model/stl'));
  $('ripristina').addEventListener('click', () => { proposto = null; riempi(S.INIZIALI); aggiorna(); });

  // La croce ha bisogno di un fondo rialzato: propone un valore, e cambiando ancora ripristina lo zero.
  let proposto = null;
  modulo.addEventListener('change', (e) => {
    if (e.target.name === 'distanze') { ricordate = []; metti([]); } // si riparte da distanze uguali
    if (e.target.name !== 'spigoli') return;
    const p = leggi();
    if (p.spigoli === 'croce' && p.rialzo === 0) $('rialzo').value = String(proposto = S.rialzoConsigliato(p)).replace('.', ',');
    else if (p.spigoli !== 'croce' && proposto !== null && p.rialzo === proposto) { $('rialzo').value = '0'; proposto = null; }
  });

  $('rialzo').addEventListener('input', () => { proposto = null; }); // scritto dall'utente: non si tocca più

  let attesa;
  // Mai scaricare file vecchi o non controllati durante la breve attesa: aggiorna() riattiva i pulsanti.
  const sospendi = () => { for (const b of [$('tutto'), $('provino'), $('stl'), $('csv'), ...$('fogli').querySelectorAll('button')]) b.disabled = true; };
  modulo.addEventListener('input', () => {
    sospendi();
    clearTimeout(attesa);
    attesa = setTimeout(aggiorna, 150);
  });

  // L'editor si misura quando compare: un evento resize lo fa ridisegnare.
  $('schede').addEventListener('change', () => dispatchEvent(new Event('resize')));
  const con3d = S.anteprima.avvia($('vista'), (id, fuori) => {
    document.querySelector('[name=scheda][value=decora]').checked = true;
    D.scegli(id, fuori);
    if (matchMedia('(max-width: 820px)').matches) $('schede').scrollIntoView();
  });
  $('senza-3d').hidden = con3d;
  $('vista').hidden = $('vista-comandi').hidden = !con3d;
  $('vista-piu').addEventListener('click', () => S.anteprima.ingrandisci(1.25));
  $('vista-meno').addEventListener('click', () => S.anteprima.ingrandisci(0.8));
  $('vista-iniziale').addEventListener('click', S.anteprima.iniziale);
  riempi(salvati());
  aggiorna();
  D.avvia(aggiorna, sospendi);
})();
