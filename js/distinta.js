// Distinta dei pezzi: legno grezzo da preparare per il laser, arrotondato al millimetro. Richiede geometria.js.
(function () {
  'use strict';
  const S = globalThis.Scatola;
  S.NOTA_DISTINTA = 'Le misure del legno sono del pezzo grezzo: comprendono il bordo, almeno 1 cm in più del pezzo finito.';

  // Una riga per pezzo di legno, poi pezzi stampati, viti e dadi. Lo spessore non si arrotonda: decide gli incastri.
  S.distinta = function (scatola, fogli, p) {
    const grezzo = Math.max(10, 2 * p.margine);
    const foglioDi = new Map(fogli.flatMap((f, i) => f.pezzi.map((z) => [z.id, i + 1])));
    const { divisorie } = scatola, legno = scatola.pannelli.flatMap((q) => q.pezzi);
    if (divisorie && !divisorie.stampa) divisorie.xs.forEach((_, i) => legno.push(...divisorie.pezzi.map((z) => ({ ...z, id: `${z.id}-${i + 1}` }))));
    const righe = legno.map((z) => {
      const { w, h } = S.limiti(z.contorno), [larghezza, lunghezza] = [w, h].map((n) => Math.round(n + grezzo)).sort((a, b) => a - b);
      return { nome: z.nome, quantita: 1, lunghezza, larghezza, spessore: p.spessore, dove: `Foglio ${foglioDi.get(z.id)}` };
    });
    const a = scatola.angolari;
    if (!a) return righe;
    const stampati = [['basso', 'Angolare in basso'], ['alto', 'Angolare in alto'], ['piastrina', 'Piastrina'], ['maniglia', 'Maniglia'], ['guida', 'Guida per divisorie']];
    for (const [tipo, m] of Object.entries(a)) if (m?.tipo === 'divisoria') stampati.push([tipo, m.nome]);
    for (const [tipo, nome] of stampati) if (a[tipo]) {
      const [largo, lato] = [a[tipo].lato, a[tipo].largo ?? a[tipo].lato].sort((x, y) => x - y);
      righe.push({ nome, quantita: a.posti.filter((q) => q.tipo === tipo).length, lunghezza: Math.round(lato), larghezza: Math.round(largo), spessore: a[tipo].tipo === 'divisoria' ? a[tipo].alto : Math.round(a[tipo].alto), dove: 'Stampa 3D' });
    }
    const viti = S.quanteViti(a);
    for (const nome of ['Vite M3×12 a testa svasata', 'Dado M3']) righe.push({ nome, quantita: viti, dove: 'Ferramenta' });
    return righe;
  };

  S.quanteViti = (a) => a.posti.reduce((n, q) => n + S.vitiAngolare(a[q.tipo]).length, 0);

  S.COLONNE_DISTINTA = [
    ['Pezzo', 'nome'], ['Quantità', 'quantita'], ['Lunghezza (mm)', 'lunghezza'], ['Larghezza (mm)', 'larghezza'], ['Spessore (mm)', 'spessore'], ['Dove', 'dove'],
  ];
  S.cellaDistinta = (riga, c) => (typeof riga[c] === 'number' ? String(riga[c]).replace('.', ',') : riga[c] ?? '');
  // CSV per Excel in italiano: punto e virgola, virgola decimale e BOM per gli accenti.
  S.csvDistinta = (righe) => `\ufeff${[S.COLONNE_DISTINTA.map(([t]) => t), ...righe.map((r) => S.COLONNE_DISTINTA.map(([, c]) => S.cellaDistinta(r, c)))].map((r) => r.join(';')).join('\r\n')}\r\n${S.NOTA_DISTINTA};;;;;\r\n`;
})();
