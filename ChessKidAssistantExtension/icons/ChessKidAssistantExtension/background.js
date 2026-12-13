// Service worker do ChessKid Assistant (Manifest V3).
// Cuida do que a pagina nao pode fazer sozinha: badge no icone, notificacoes,
// atalho de teclado, painel lateral e a ponte do motor para o offscreen.

const DEFAULT_SETTINGS = {};

chrome.runtime.onInstalled.addListener(() => {
  // permite o painel lateral ser aberto pelo usuario
  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => {});
  }
  ensureOffscreen();
});

// Documento offscreen fora da CSP da pagina: hospeda as copias do Stockfish
// (a pagina do ChessKid bloqueia worker criado a partir de blob:).
let offscreenPromise = null;
function ensureOffscreen() {
  if (!chrome.offscreen || !chrome.offscreen.createDocument) return Promise.resolve(false);
  if (offscreenPromise) return offscreenPromise;
  offscreenPromise = (async () => {
    try {
      const has = await chrome.offscreen.hasDocument();
      if (!has) {
        await chrome.offscreen.createDocument({
          url: 'offscreen.html',
          reasons: ['WORKERS'],
          justification: 'Rodar o Stockfish em Web Workers fora da CSP estrita da pagina do ChessKid, que bloqueia workers blob:.'
        });
      }
      return true;
    } catch (e) {
      return false;
    } finally {
      // limpa para uma proxima chamada tentar de novo se falhar
      setTimeout(() => { offscreenPromise = null; }, 1000);
    }
  })();
  return offscreenPromise;
}

// Ponte do motor: content script <-> background <-> offscreen.
// chrome.runtime.sendMessage de uma pagina da extensao nao chega a content
// scripts, entao as linhas UCI trafegam por portas longas roteadas aqui.
let offscreenPort = null;
const contentPorts = new Set();
const engineOwner = new Map(); // id -> porta do content script

function postSafe(port, msg) {
  try { port.postMessage(msg); } catch (e) { /* porta fechou */ }
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name === 'cka-offscreen') {
    offscreenPort = port;
    port.onMessage.addListener((msg) => {
      if (!msg || (msg.type !== 'engineLine' && msg.type !== 'engineError' && msg.type !== 'engineSpawnResult')) return;
      const owner = engineOwner.get(msg.id);
      if (owner) postSafe(owner, msg);
    });
    port.onDisconnect.addListener(() => {
      if (offscreenPort === port) offscreenPort = null;
    });
    return;
  }
  if (port.name === 'cka-engine') {
    contentPorts.add(port);
    port.onMessage.addListener((msg) => {
      if (!msg || !msg.type) return;
      if (msg.type === 'engineSpawn') {
        engineOwner.set(msg.id, port);
        ensureOffscreen().then(() => {
          if (offscreenPort) postSafe(offscreenPort, msg);
          else postSafe(port, { type: 'engineSpawnResult', id: msg.id, ok: false, error: 'offscreen indisponivel' });
        });
        return;
      }
      if (msg.type === 'enginePost' || msg.type === 'engineTerminate') {
        if (offscreenPort) postSafe(offscreenPort, msg);
      }
    });
    port.onDisconnect.addListener(() => {
      contentPorts.delete(port);
      for (const [id, owner] of engineOwner) {
        if (owner === port) engineOwner.delete(id);
      }
    });
  }
});

// Mensagens vindas do content script.
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.type) return;
  if (msg.type === 'setBadge') {
    const tabId = sender.tab && sender.tab.id;
    if (tabId != null) {
      chrome.action.setBadgeText({ text: String(msg.text || ''), tabId }).catch(() => {});
      chrome.action.setBadgeBackgroundColor({ color: msg.color || '#6366f1', tabId }).catch(() => {});
    }
    sendResponse({ ok: true });
    return true;
  }
  if (msg.type === 'notify') {
    chrome.notifications.create({
      type: 'basic',
      iconUrl: 'icons/icon128.png',
      title: msg.title || 'ChessKid Assistant',
      message: msg.message || '',
      priority: 2
    }).catch(() => {});
    sendResponse({ ok: true });
    return true;
  }
  if (msg.type === 'openSidePanel') {
    if (sender.tab && chrome.sidePanel) {
      chrome.sidePanel.open({ tabId: sender.tab.id }).catch(() => {});
    }
    sendResponse({ ok: true });
    return true;
  }
  if (msg.type === 'syncSettings') {
    chrome.storage.sync.set({ ckaSettings: msg.settings || {} }).catch(() => {});
    sendResponse({ ok: true });
    return true;
  }
  if (msg.type === 'ensureOffscreen') {
    ensureOffscreen().then((ok) => sendResponse({ ok: !!ok }));
    return true;
  }
  if (msg.type === 'getSettings') {
    chrome.storage.sync.get('ckaSettings', (res) => {
      sendResponse({ settings: (res && res.ckaSettings) || null });
    });
    return true;
  }
  return false;
});

// Atalho de teclado: alterna o painel na aba ativa.
chrome.commands.onCommand.addListener((command) => {
  if (command !== 'toggle-panel') return;
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const t = tabs && tabs[0];
    if (!t || !t.id) return;
    chrome.tabs.sendMessage(t.id, { type: 'togglePanel' }).catch(() => {});
  });
});

// Quando uma notificacao e clicada, abre o ChessKid.
chrome.notifications.onClicked.addListener(() => {
  chrome.tabs.create({ url: 'https://www.chesskid.com/' });
});
