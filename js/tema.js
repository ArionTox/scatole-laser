// Tema chiaro o scuro. Sta nell'intestazione, così la pagina non lampeggia all'apertura.
// Senza una scelta segue il sistema; scegliere lo stesso tema del sistema torna a seguirlo.
(function () {
  'use strict';
  const CHIAVE = 'scatole-falcon-a1-pro-tema';
  const radice = document.documentElement, sistema = matchMedia('(prefers-color-scheme: dark)');
  const delSistema = () => (sistema.matches ? 'scuro' : 'chiaro');
  const attuale = () => radice.dataset.tema || delSistema();

  try {
    const salvato = localStorage.getItem(CHIAVE);
    if (salvato === 'scuro' || salvato === 'chiaro') radice.dataset.tema = salvato;
  } catch { /* memoria vietata dal browser: si segue il sistema */ }

  document.addEventListener('DOMContentLoaded', () => {
    const pulsante = document.getElementById('tema');
    const scrivi = () => { pulsante.textContent = attuale() === 'scuro' ? 'Tema chiaro' : 'Tema scuro'; };
    pulsante.addEventListener('click', () => {
      const nuovo = attuale() === 'scuro' ? 'chiaro' : 'scuro';
      if (nuovo === delSistema()) delete radice.dataset.tema;
      else radice.dataset.tema = nuovo;
      try {
        if (radice.dataset.tema) localStorage.setItem(CHIAVE, nuovo);
        else localStorage.removeItem(CHIAVE);
      } catch { /* vale solo per questa visita */ }
      scrivi();
    });
    sistema.addEventListener('change', scrivi);
    scrivi();
  });
})();
