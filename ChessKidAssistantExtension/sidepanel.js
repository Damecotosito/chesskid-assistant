(function () {
  const $ = (id) => document.getElementById(id);
  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg || msg.type !== 'analysisUpdate') return;
    if (msg.move) $('sp-move').textContent = msg.move;
    if (msg.note) $('sp-note').textContent = msg.note;
    if (msg.reason) $('sp-reason').textContent = msg.reason;
  });
})();
