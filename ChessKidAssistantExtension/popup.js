// Popup do botão da extensão: mostra a versão e abre o ChessKid.
(function () {
  'use strict';

  const version = (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getManifest)
    ? chrome.runtime.getManifest().version
    : '1.7.12';

  const ver = document.getElementById('ver');
  if (ver) ver.textContent = 'v' + version;

  const go = document.getElementById('go');
  if (go) {
    go.addEventListener('click', () => {
      window.open('https://www.chesskid.com/', '_blank', 'noopener');
      window.close();
    });
  }
})();
