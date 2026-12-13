// Documento offscreen (fora da CSP da pagina do ChessKid).
// Hospeda as copias do Stockfish em Web Workers da extensao e repassa as
// linhas UCI para o content script por uma porta longa via background:
// chrome.runtime.sendMessage de uma pagina da extensao NAO e entregue a
// content scripts (so vai para paginas/contextos da extensao), por isso
// usamos chrome.runtime.connect() nas duas pontas e o background roteia.

const workers = new Map();
const blobUrlCache = new Map();

async function fetchAs(url, asBuffer) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return asBuffer ? r.arrayBuffer() : r.text();
}

function toBase64(buf) {
  const bytes = new Uint8Array(buf);
  let out = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    out += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  }
  return btoa(out);
}

async function buildWorkerUrl(src) {
  const key = src.mode + '|' + (src.js || '') + '|' + (src.wasm || '') + '|' + (src.url || '');
  let cached = blobUrlCache.get(key);
  if (cached) return cached;
  let workerUrl;
  if (src.mode === 'hash') {
    // Stockfish 19: igual ao caminho local — wasm como blob no # do worker.
    // Aqui fora da CSP da pagina do ChessKid ele sobe; o WASM compila porque
    // as paginas da extensao declaram 'wasm-unsafe-eval' no manifesto.
    const [jsText, wasmBuf] = await Promise.all([fetchAs(src.js, false), fetchAs(src.wasm, true)]);
    const wasmUrl = URL.createObjectURL(new Blob([wasmBuf], { type: 'application/wasm' }));
    workerUrl = URL.createObjectURL(new Blob([jsText], { type: 'application/javascript' })) +
      '#' + encodeURIComponent(wasmUrl);
  } else if (src.mode === 'wasm') {
    const [jsText, wasmBuf] = await Promise.all([fetchAs(src.js, false), fetchAs(src.wasm, true)]);
    const blobSource = 'self.Module = self.Module || {};' +
      'self.Module.wasmBinary = Uint8Array.from(atob("' + toBase64(wasmBuf) + '"),' +
      ' function (c) { return c.charCodeAt(0); });\n' + jsText;
    workerUrl = URL.createObjectURL(new Blob([blobSource], { type: 'application/javascript' }));
  } else {
    throw new Error('modo de motor desconhecido: ' + src.mode);
  }
  blobUrlCache.set(key, workerUrl);
  return workerUrl;
}

// Ponte longa para o background (que roteia para o content script dono da copia).
const bridge = chrome.runtime.connect({ name: 'cka-offscreen' });
function bridgePost(msg) {
  try { bridge.postMessage(msg); } catch (e) { /* porta fechou */ }
}

async function spawnWorker(id, src) {
  const old = workers.get(id);
  if (old) { try { old.terminate(); } catch (e) { /* noop */ } workers.delete(id); }
  const workerUrl = await buildWorkerUrl(src);
  const worker = new Worker(workerUrl);
  worker.onmessage = (e) => {
    const line = typeof e.data === 'string' ? e.data : (e.data && e.data.data) || '';
    if (typeof line !== 'string') return;
    bridgePost({ type: 'engineLine', id, line });
  };
  worker.onerror = (ev) => {
    bridgePost({ type: 'engineError', id, message: (ev && ev.message) || 'erro no Stockfish' });
  };
  workers.set(id, worker);
  return true;
}

bridge.onMessage.addListener((msg) => {
  if (!msg || !msg.type) return;
  if (msg.type === 'engineSpawn') {
    spawnWorker(msg.id, msg.src).then(
      () => bridgePost({ type: 'engineSpawnResult', id: msg.id, ok: true }),
      (err) => bridgePost({ type: 'engineSpawnResult', id: msg.id, ok: false, error: String((err && err.message) || err) })
    );
    return;
  }
  if (msg.type === 'enginePost') {
    const w = workers.get(msg.id);
    if (w) w.postMessage(msg.cmd);
    return;
  }
  if (msg.type === 'engineTerminate') {
    const w = workers.get(msg.id);
    if (w) { try { w.terminate(); } catch (e) { /* noop */ } workers.delete(msg.id); }
  }
});
