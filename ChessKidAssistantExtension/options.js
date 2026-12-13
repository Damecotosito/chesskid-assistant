(function () {
  const $ = (id) => document.getElementById(id);
  const keys = ['engine', 'copies', 'style', 'lang', 'trapQueen', 'avoidDraw', 'hint', 'depth'];

  function readForm() {
    return {
      engine: $('opt-engine').value,
      copies: parseInt($('opt-copies').value, 10) || 1,
      style: $('opt-style').value,
      lang: $('opt-lang').value,
      trapQueen: parseInt($('opt-trap').value, 10) || 0,
      avoidDraw: $('opt-avoid').checked,
      hint: $('opt-hint').checked,
      depth: parseInt($('opt-depth').value, 10) || 12
    };
  }

  function refreshWarn() {
    const v = parseInt($('opt-copies').value, 10) || 1;
    $('opt-copies-warn5').hidden = v !== 5;
    $('opt-copies-warn6').hidden = v !== 6;
  }

  function applyForm(s) {
    if (!s) return;
    if (s.engine != null) $('opt-engine').value = s.engine;
    if (s.copies != null) $('opt-copies').value = s.copies;
    refreshWarn();
    if (s.style != null) $('opt-style').value = s.style;
    if (s.lang != null) $('opt-lang').value = s.lang;
    if (s.trapQueen != null) $('opt-trap').value = s.trapQueen;
    if (s.avoidDraw != null) $('opt-avoid').checked = !!s.avoidDraw;
    if (s.hint != null) $('opt-hint').checked = !!s.hint;
    if (s.depth != null) $('opt-depth').value = s.depth;
  }

  chrome.storage.sync.get('ckaSettings', (res) => {
    applyForm((res && res.ckaSettings) || null);
  });

  $('opt-copies').addEventListener('change', refreshWarn);
  refreshWarn();

  $('opt-save').addEventListener('click', () => {
    const s = readForm();
    chrome.storage.sync.set({ ckaSettings: s }, () => {
      chrome.tabs.query({}, (tabs) => {
        (tabs || []).forEach((t) => {
          if (t.id) chrome.tabs.sendMessage(t.id, { type: 'settingsUpdated', settings: s }).catch(() => {});
        });
      });
      const el = $('opt-saved');
      el.style.display = 'block';
      setTimeout(() => { el.style.display = 'none'; }, 2000);
    });
  });

  $('opt-open').addEventListener('click', () => {
    chrome.tabs.create({ url: 'https://www.chesskid.com/' });
  });

  // version
  fetch('manifest.json').then(r => r.json()).then(m => {
    $('opt-ver').textContent = m.version || '';
  }).catch(() => {});
})();
