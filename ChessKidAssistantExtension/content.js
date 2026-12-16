// ChessKid Assistente - extensao do navegador (Manifest V3)
// Painel com o melhor lance do Stockfish 19, a nota de cada lance e a precisao.
// O motor fica em engine/ e roda dentro da extensao: sem Tampermonkey e sem CDN.

(function () {
  'use strict';

  if (window.__CKA_LOADED__) return;
  window.__CKA_LOADED__ = true;

  /* ------------------------------------------------------------------ *
   * Constantes
   * ------------------------------------------------------------------ */

  const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const CURRENT_VERSION = '1.7.12';
  const FILES = 'abcdefgh';

  // Pasta do motor: dentro da extensao vira chrome-extension://<id>/engine/.
  // Sem a API da extensao (teste em pagina comum), usa a pasta ao lado do arquivo.
  const EXT_API = (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL) ? chrome : null;
  const ENGINE_BASE = EXT_API ? EXT_API.runtime.getURL('engine/') : './engine/';

  // Fontes do Stockfish 19, na ordem em que sao tentadas.
  // A primeira e o arquivo oficial que vem com a extensao: funciona sem internet.
  // A segunda e o mesmo Stockfish 19 no unpkg, so como reserva.
  const ENGINE_SOURCES = {
    '19': [
      {
        mode: 'hash',
        label: 'Stockfish 19',
        quickDepth: 12,
        js: ENGINE_BASE + 'stockfish-19-lite-single.js',
        wasm: ENGINE_BASE + 'stockfish-19-lite-single.wasm'
      },
      {
        mode: 'hash',
        label: 'Stockfish 19',
        quickDepth: 12,
        js: 'https://unpkg.com/stockfish@19.0.2/bin/stockfish-19-lite-single.js',
        wasm: 'https://unpkg.com/stockfish@19.0.2/bin/stockfish-19-lite-single.wasm'
      }
    ],
    '10': [
      {
        mode: 'wasm',
        label: 'Stockfish 10',
        quickDepth: 6,
        js: ENGINE_BASE + 'stockfish.js',
        wasm: ENGINE_BASE + 'stockfish.wasm'
      },
      {
        mode: 'wasm',
        label: 'Stockfish 10',
        quickDepth: 6,
        js: 'https://cdnjs.cloudflare.com/ajax/libs/stockfish.js/10.0.2/stockfish.js',
        wasm: 'https://cdnjs.cloudflare.com/ajax/libs/stockfish.js/10.0.2/stockfish.wasm'
      }
    ]
  };

  // Motor escolhido nas Configuracoes ('19' ou '10').
  function engineSources() {
    return ENGINE_SOURCES[settings.engine === '10' ? '10' : '19'];
  }

  // Notas do lance, na ordem de prioridade usada por gradeFor().
  // sym = s\u00EDmbolo mostrado no chip da tabela.
  const GRADES = {
    brilliant: { get label() { return t('grade.brilliant'); }, sym: '!!', color: '#38bdf8', pts: 'acerto' },
    great:     { get label() { return t('grade.great'); },     sym: '!',  color: '#60a5fa', pts: 'acerto' },
    book:      { get label() { return t('grade.book'); },      sym: '\uD83D\uDCD6', color: '#c8a97e', pts: 'acerto' },
    best:      { get label() { return t('grade.best'); },      sym: '\u2605', color: '#22d3ee', pts: 'acerto' },
    excellent: { get label() { return t('grade.excellent'); }, sym: '\uD83D\uDD25', color: '#34d399', pts: 'acerto' },
    good:      { get label() { return t('grade.good'); },      sym: '\u2713', color: '#a3e635', pts: 'acerto' },
    miss:      { get label() { return t('grade.miss'); },      sym: '\u2717', color: '#f97316', pts: 'erro' },
    inaccuracy:{ get label() { return t('grade.inaccuracy'); },sym: '?!', color: '#fbbf24', pts: 'erro' },
    mistake:   { get label() { return t('grade.mistake'); },   sym: '?',  color: '#fb923c', pts: 'erro' },
    blunder:   { get label() { return t('grade.blunder'); },   sym: '??', color: '#ef4444', pts: 'erro' }
  };

  // Teoria de abertura: primeiros lances mais comuns, em UCI. S\u00F3 vale at\u00E9 o 8\u00BA lance.
  const BOOK_MOVES = new Set([
    'e2e4', 'd2d4', 'g1f3', 'c2c4', 'e2e3', 'b1c3', 'g2g3', 'b2b3', 'f2f4', 'c2c3',
    'e7e5', 'c7c5', 'e7e6', 'c7c6', 'g8f6', 'd7d5', 'd7d6', 'b8c6', 'g7g6', 'f7f5', 'b7b6'
  ]);

  const GLYPH_W = { p: '\u2659', n: '\u2658', b: '\u2657', r: '\u2656', q: '\u2655', k: '\u2654' };
  const GLYPH_B = { p: '\u265F', n: '\u265E', b: '\u265D', r: '\u265C', q: '\u265B', k: '\u265A' };

  const settings = {
    depth: 12,
    showHint: true,
    minimized: false,
    style: 'balanced',
    avoidDraw: false,
    trapQueen: false,
    stalemate: false,
    engine: '19',
    lang: null,
    pos: null,
    copies: 2
  };

  /* ------------------------------------------------------------------ *
   * Idiomas
   * ------------------------------------------------------------------ */

  // Bandeiras desenhadas em SVG (não dependem de emoji nem de arquivo externo).
  const FLAGS = {
    br: '<svg viewBox="0 0 60 42" xmlns="http://www.w3.org/2000/svg"><rect width="60" height="42" fill="#009c3b"/><path d="M30 5 L55 21 L30 37 L5 21 Z" fill="#ffdf00"/><circle cx="30" cy="21" r="8.6" fill="#002776"/><path d="M21.6 18.4 Q30 23 38.4 17.4" stroke="#fff" stroke-width="1.8" fill="none"/></svg>',
    us: '<svg viewBox="0 0 60 42" xmlns="http://www.w3.org/2000/svg"><rect width="60" height="42" fill="#fff"/><g fill="#b22234"><rect width="60" height="3.23"/><rect y="6.46" width="60" height="3.23"/><rect y="12.92" width="60" height="3.23"/><rect y="19.38" width="60" height="3.23"/><rect y="25.85" width="60" height="3.23"/><rect y="32.31" width="60" height="3.23"/><rect y="38.77" width="60" height="3.23"/></g><rect width="27" height="22.6" fill="#3c3b6e"/><g fill="#fff"><circle cx="4" cy="4" r="1"/><circle cx="9.5" cy="4" r="1"/><circle cx="15" cy="4" r="1"/><circle cx="20.5" cy="4" r="1"/><circle cx="6.7" cy="8.5" r="1"/><circle cx="12.2" cy="8.5" r="1"/><circle cx="17.7" cy="8.5" r="1"/><circle cx="23.2" cy="8.5" r="1"/><circle cx="4" cy="13" r="1"/><circle cx="9.5" cy="13" r="1"/><circle cx="15" cy="13" r="1"/><circle cx="20.5" cy="13" r="1"/><circle cx="6.7" cy="17.5" r="1"/><circle cx="12.2" cy="17.5" r="1"/><circle cx="17.7" cy="17.5" r="1"/><circle cx="23.2" cy="17.5" r="1"/></g></svg>',
    es: '<svg viewBox="0 0 60 42" xmlns="http://www.w3.org/2000/svg"><rect width="60" height="42" fill="#aa151b"/><rect y="10.5" width="60" height="21" fill="#f1bf00"/><rect x="12" y="16" width="5" height="10" rx="1" fill="#ad1519"/></svg>',
    fr: '<svg viewBox="0 0 60 42" xmlns="http://www.w3.org/2000/svg"><rect width="60" height="42" fill="#fff"/><rect width="20" height="42" fill="#0055a4"/><rect x="40" width="20" height="42" fill="#ef4135"/></svg>',
    ru: '<svg viewBox="0 0 60 42" xmlns="http://www.w3.org/2000/svg"><rect width="60" height="42" fill="#fff"/><rect y="14" width="60" height="14" fill="#0039a6"/><rect y="28" width="60" height="14" fill="#d52b1e"/></svg>',
    in: '<svg viewBox="0 0 60 42" xmlns="http://www.w3.org/2000/svg"><rect width="60" height="42" fill="#fff"/><rect width="60" height="14" fill="#ff9933"/><rect y="28" width="60" height="14" fill="#138808"/><circle cx="30" cy="21" r="5" fill="none" stroke="#000080" stroke-width="1.4"/><circle cx="30" cy="21" r="1" fill="#000080"/></svg>'
  };

  // Historico de versoes mostrado no Log das configuracoes.
  const VERSION_LOG = [
    { v: '1.7.12', notes: ['Revis\u00E3o do Stalemate: o bot\u00E3o n\u00E3o passa mais por cima do estilo Sacrif\u00EDcio (quando o Sacrif\u00EDcio acha um brilhante, a dica continua sendo o brilhante).', 'Com o Evite empates ligado, o lance do Stalemate n\u00E3o pode fechar a 3\u00AA repeti\u00E7\u00E3o nem cair em material insuficiente.', 'L\u00F3gica mais simples: saiu a checagem de mate dentro do c\u00E1lculo do afogamento.'] },
    { v: '1.7.11', notes: ['Bot\u00E3o Stalemate nas configura\u00E7\u00F5es.', 'Perdendo de -3 a -4,5: a dica complica o jogo e procura xeque, sem entregar pe\u00E7a grande. A partir de -5: a dica entrega pe\u00E7as de prop\u00F3sito e trava o seu rei para buscar o empate por afogamento.'] },
    { v: '1.7.10', notes: ['O estilo Sacrif\u00EDcio agora acha o brilhante de verdade: olha as 5 melhores linhas do motor, exige entrega de pe\u00E7a (bispo, cavalo, torre ou dama) com mate \u00E0 vista, xeque ou press\u00E3o forte no rei, e s\u00F3 aceita se o motor confirma o lance (no m\u00E1ximo 0,4 pe\u00E3o do melhor, ou 1,0 se voc\u00EA j\u00E1 est\u00E1 ganhando).', 'A dica mostra s\u00F3 o sacrif\u00EDcio e a seta aponta ele. Se n\u00E3o houver entrega segura na posi\u00E7\u00E3o, a dica volta para o melhor lance. Nunca entrega a sua dama de gra\u00E7a.'] },
    { v: '1.7.9', notes: ['Estilo Sacrif\u00EDcio mais seguro: a dica s\u00F3 entrega pe\u00E7a quando o lance tem xeque ou press\u00E3o forte no rei e fica a no m\u00E1ximo 0,4 pe\u00E3o do melhor lance. Antes aceitava at\u00E9 1,5 pe\u00E3o pior e olhava s\u00F3 "chega perto do rei", o que dava entrega de gra\u00E7a.', 'A nota Brilhante (!!) agora exige que o sacrif\u00EDcio seja o melhor lance ou quase: antes valia com perda de at\u00E9 15% de chance de vit\u00F3ria.'] },
    { v: '1.7.8', notes: ['Copias do motor agora vao de 1 a 6: o botao 5 fica amarelo com aviso amarelo e o 6 fica vermelho com aviso vermelho, para avisar do peso alto.'] },
    { v: '1.7.7', notes: ['Correcao do erro de CSP que impedia o motor de subir em paginas do ChessKid (ex.: support.chesskid.com): o Stockfish agora roda em documento offscreen da extensao, fora da CSP da pagina.'] },
    { v: '1.7.6', notes: ['Agora e extensao de verdade: notificacao ao fim da partida, badge no icone com acertos/erros, pagina de opcoes (chrome://extensions), sincronizacao de configuracoes entre abas/computadores, atalho de teclado (Ctrl+Shift+Y) para mostrar/esconder o painel e painel lateral do Chrome.'] },
    { v: '1.7.5', notes: ['No estado vermelho "forçar pegar rainha", a dica agora tambem checa que nossa rainha nao fica pendurada depois do lance (nao da a rainha).'] },
    { v: '1.7.4', notes: ['O bot\u00E3o Prender rainha agora tem 3 estados: desligado, Prender rainha (âmbar) e for\u00E7ar pegar rainha (vermelho).', 'No estado vermelho, a dica força capturar a dama quando houver captura segura, ignorando o ataque ao rei mas sem pendurar peça nossa.', 'Passe o mouse no bot\u00E3o para ver o que cada estado faz.'] },
    { v: '1.7.3', notes: ['Novo seletor de motor nas Configura\u00E7\u00F5es: Stockfish 19 ou Stockfish 10. O motor escolhido vale na hora, sem recarregar a p\u00E1gina.', 'Passe o mouse em cima de cada bot\u00E3o para ver a diferen\u00E7a: o 19 \u00E9 mais forte e cerca de 50\u00D7 mais r\u00E1pido (leitura r\u00E1pida em d12, 1,8 MB); o 10 \u00E9 antigo e leve (leitura r\u00E1pida em d6, 1,6 MB).', 'O Stockfish 10 agora tamb\u00E9m vem dentro da extens\u00E3o, na pasta engine/, e o CDN fica s\u00F3 de reserva.', 'A escolha do motor fica salva junto com as outras configura\u00E7\u00F5es.'] },
    { v: '1.7.2', notes: ['Aviso de atualiza\u00E7\u00E3o de volta: p\u00EDlula no topo da p\u00E1gina do ChessKid com o texto "Nova atualiza\u00E7\u00E3o dispon\u00EDvel!", barra branca de 60 segundos que fecha sozinho e \u00D7 para fechar.', 'O clique no aviso abre o GitHub da extens\u00E3o para baixar a vers\u00E3o nova. A checagem l\u00EA o version.json do reposit\u00F3rio ao abrir a p\u00E1gina e a cada 6 horas.', 'O aviso s\u00F3 aparece quando a vers\u00E3o do reposit\u00F3rio \u00E9 maior que a instalada, e n\u00E3o repete na mesma sess\u00E3o.'] },
    { v: '1.7.1', notes: ['O bot\u00E3o da extens\u00E3o agora abre um cart\u00E3o pr\u00F3prio, no mesmo visual do painel: \u00EDcone, vers\u00E3o, motor Stockfish 19 e o resumo dos recursos.', 'O cart\u00E3o tem o bot\u00E3o Abrir ChessKid e lembra que o painel aparece sozinho na p\u00E1gina.'] },
    { v: '1.7.0', notes: ['Agora \u00E9 uma extens\u00E3o do Chrome e do Edge (Manifest V3), sem Tampermonkey: carregue a pasta ChessKidAssistantExtension em chrome://extensions com o Modo do desenvolvedor ligado.', 'Stockfish 19 oficial vem dentro da extens\u00E3o, na pasta engine/: o motor roda local, sem CDN e sem internet. Se o arquivo local falhar, o painel tenta o mesmo Stockfish 19 do unpkg.', 'O aviso de vers\u00E3o nova do GitHub saiu: quem atualiza a extens\u00E3o \u00E9 o navegador. O campo das Configura\u00E7\u00F5es agora mostra a vers\u00E3o instalada.', 'O resto continua igual: 10 notas, Prender rainha, Evite empates, 6 idiomas, estilos, 1 a 3 c\u00F3pias do motor, seta do melhor lance e Log de vers\u00F5es.'] },
    { v: '1.6.0', notes: ['Novo bot\u00E3o Prender rainha nas Configura\u00E7\u00F5es: se o bot tira a dama cedo (at\u00E9 24 lances) ou a dama fica ca\u00E7ada, a dica cerca a dama em vez de seguir o estilo escolhido.', 'O cerco corta as casas de fuga, ataca a dama com pe\u00E7a protegida e ganha b\u00F4nus quando a pe\u00E7a n\u00E3o fica pendurada; se a dama ficar sem sa\u00EDda, a dica \u00E9 capturar.', 'Aviso de vers\u00E3o nova no topo da p\u00E1gina: p\u00EDlula branca e arredondada, com barra branca de 60 segundos que fecha sozinho; o \u00D7 tamb\u00E9m fecha.', 'O aviso s\u00F3 aparece quando a vers\u00E3o do reposit\u00F3rio \u00E9 maior que a instalada, e n\u00E3o repete na mesma sess\u00E3o.', 'Atualiza\u00E7\u00E3o autom\u00E1tica: o painel l\u00EA o @version do arquivo do GitHub, checa ao abrir e a cada 6 horas; o Tampermonkey recebe o link de atualiza\u00E7\u00E3o no cabe\u00E7alho.', 'O link de atualiza\u00E7\u00E3o agora \u00E9 fixo e vem do pr\u00F3prio script: aparece cinza no campo, s\u00F3 para leitura, sem edi\u00E7\u00E3o.'] },
    { v: '1.5.14', notes: ['Atualiza\u00E7\u00E3o autom\u00E1tica ligada ao GitHub: o painel compara com o arquivo do reposit\u00F3rio e avisa no topo quando sai vers\u00E3o nova.', 'O Tampermonkey tamb\u00E9m recebe o link de atualiza\u00E7\u00E3o no cabe\u00E7alho do script.'] },
    { v: '1.5.13', notes: ['Aviso de vers\u00E3o nova no topo da p\u00E1gina, arredondado, com barra branca de 60 segundos que fecha sozinho.', 'Cole o link do script em Atualiza\u00E7\u00E3o autom\u00E1tica: o painel checa sozinho e mostra o aviso quando sair vers\u00E3o mais nova.'] },
    { v: '1.5.12', notes: ['Novo bot\u00E3o Prender rainha nas Configura\u00E7\u00F5es: se o bot tira a dama cedo, a dica cerca a dama.', 'A dica ataca a dama com pe\u00E7a protegida e fecha as casas de fuga; captura a dama quando ela fica sem sa\u00EDda.'] },
    { v: '1.5.11', notes: ['Brilhante agora aceita entrega forte com press\u00E3o 1 no rei quando o lance \u00E9 o melhor (ou perde quase nada) e a vantagem segue clara.', 'Assim o Nxf7 do Fried Liver vira !!; entrega com nota pior ou sem vantagem continua fora.'] },
    { v: '1.5.10', notes: ['Motor Stockfish 19 lite (WASM, 1,8 MB): ~50\u00D7 mais r\u00E1pido que o 10.0.2 nos testes, com o 10.0.2 de reserva se o unpkg falhar.', 'O rodap\u00E9 das Configura\u00E7\u00F5es mostra qual motor subiu de fato.', 'A leitura r\u00E1pida vai a d12 no 19 lite e continua em d6 no 10.0.2.'] },
    { v: '1.5.9', notes: ['Reiniciar agora descarta as notas que ainda estavam na fila, em vez de calcular a partida antiga at\u00E9 o fim.', 'A dica da posi\u00E7\u00E3o nova chega antes.'] },
    { v: '1.5.8', notes: ['C\u00F3pias do motor nas Configura\u00E7\u00F5es: 1, 2 ou 3 Stockfish ao mesmo tempo, com aviso sobre n\u00FAcleos.'] },
    { v: '1.5.7', notes: ['Sacrif\u00EDcio agora procura o lance brilhante: se h\u00E1 entrega de pe\u00E7a com ataque ao rei entre os bons lances, ele escolhe essa entrega.', 'Entrega sem xeque e sem ataque perto do rei continua descartada.'] },
    { v: '1.5.6', notes: ['10 notas na tabela: Brilhante, \u00D3timo, Melhor, Muito Bom, Bom, Te\u00F3rico, Imprecis\u00E3o, Erro, Chance perdida e Gafe, cada uma com s\u00EDmbolo.'] },
    { v: '1.5.5', notes: ['Novo estilo Sacrif\u00EDcio: entrega pe\u00E7a perto do rei para armar o mate e, sem ataque, procura a troca de pe\u00E7as.'] },
    { v: '1.5.4', notes: ['Log de vers\u00F5es mantido apenas com as vers\u00F5es que existem de verdade.', 'As vers\u00F5es 1.1.0 a 1.4.9 n\u00E3o fazem parte do Log.'] },
    { v: '1.5.3', notes: ['Log de vers\u00F5es dentro das Configura\u00E7\u00F5es, com a hist\u00F3ria de cada vers\u00E3o.'] },
    { v: '1.5.2', notes: ['Evite empates movido para as Configura\u00E7\u00F5es.', 'Bandeiras dos 6 idiomas desenhadas em SVG.'] },
    { v: '1.5.1', notes: ['Bot\u00E3o de Configura\u00E7\u00F5es na linha de An\u00E1lise e Estilo.', 'Escolha de idioma com bandeiras.'] },
    { v: '1.5.0', notes: ['An\u00E1lise com Stockfish, tabela de acertos e erros e cache de posi\u00E7\u00F5es.', '6 idiomas, estilos de jogo, seta do melhor lance e Evite empates.'] },
    { v: '1.0.0', notes: ['Primeira vers\u00E3o: painel flutuante com an\u00E1lise do Stockfish.'] }
  ];

  const LANGS = [
    { id: 'pt', label: 'PT', flag: 'br' },
    { id: 'en', label: 'EN', flag: 'us' },
    { id: 'es', label: 'ES', flag: 'es' },
    { id: 'fr', label: 'FR', flag: 'fr' },
    { id: 'ru', label: 'RU', flag: 'ru' },
    { id: 'hi', label: 'HI', flag: 'in' }
  ];

  // Textos da interface. {x} é substituído por numero/peça.
  const STR = {
    pt: {
      'app.sub': 'Assistente', 'status.starting': 'iniciando\u2026',
      'status.noEngine': 'motor indispon\u00EDvel', 'status.loading': 'carregando Stockfish\u2026',
      'status.waitBoard': 'aguardando tabuleiro', 'status.analyzed': 'd{d} \u00B7 {n} analisados',
      'status.quick': 'd{d}\u2192{D} \u00B7 {n} analisados',
      'hint.loading': 'carregando motor\u2026', 'hint.analyzing': 'analisando posi\u00E7\u00E3o\u2026',
      'hint.noGame': 'entre em uma partida para come\u00E7ar', 'hint.off': 'dica desativada (modo revis\u00E3o)',
      'draw.btn': 'Evite empates',
      'draw.title': 'Sai do ciclo de repeti\u00E7\u00E3o e evita empates por repeti\u00E7\u00E3o, 50 lances ou material insuficiente',
      'draw.active': 'ativo', 'draw.on': 'ligado', 'draw.risk': 'risco',
      'warn.rep3': 'posi\u00E7\u00E3o repetida {n}\u00D7 \u2014 empate por repeti\u00E7\u00E3o',
      'warn.rep2': 'posi\u00E7\u00E3o repetida 2\u00D7 \u2014 a pr\u00F3xima igual empata',
      'warn.fifty': 'regra dos 50 lances cumprida', 'warn.half': '{n} lances sem pe\u00E3o nem captura',
      'warn.material': 'material insuficiente para mate', 'warn.bot': 'o bot repetiu {move}',
      'tab.analysis': 'An\u00E1lise', 'tab.style': 'Estilo',
      'set.title': 'Configura\u00E7\u00F5es', 'set.lang': 'Idioma', 'set.close': 'Fechar',
      'set.copies': 'C\u00F3pias do motor',
      'set.trap': 'Prender rainha',
      'set.upd': 'Vers\u00E3o da extens\u00E3o',
      'set.upd.warn': 'O Chrome mant\u00E9m a extens\u00E3o atualizada sozinho. N\u00E3o precisa do Tampermonkey.',
      'upd.title': 'Nova atualiza\u00E7\u00E3o dispon\u00EDvel!', 'upd.body': 'Clique para baixar a extens\u00E3o nova no GitHub.', 'upd.close': 'Fechar aviso',
      'set.trap.warn': 'Se o bot tira a dama cedo, a dica cerca a dama: ataca com pe\u00E7a protegida e fecha as casas de fuga.',
      'set.force': 'for\u00E7ar pegar rainha',
      'set.force.warn': 'For\u00E7a capturar a dama: ignora o ataque ao rei, mas sem pendurar pe\u00E7a nossa.',
      'force.label': 'For\u00E7ar pegar rainha',
      'set.stalemate': 'Stalemate (afogar o bot)',
      'set.stalemate.warn': 'Com voc\u00EA perdendo por 3 pe\u00F5es ou mais, a dica muda: de -3 a -4,5 ela complica e busca xeque; a partir de -5, entrega pe\u00E7as e trava o seu rei para buscar o empate por afogamento.',
      'stale.label': 'Stalemate', 'why.stalemate': 'busca o afogamento', 'why.complicate': 'complica o jogo',
      'set.copies.warn': 'Se o computador n\u00E3o tiver n\u00FAcleos suficientes, o motor n\u00E3o funciona bem. Em PCs fracos, use 1 c\u00F3pia.',
      'set.copies.warn5': 'Aviso: 5 c\u00F3pias pesam muito. Use só em PC forte. Se travar, baixe para 2 ou 3.',
      'set.copies.warn6': 'Cuidado: 6 c\u00F3pias podem travar o navegador e o PC. Use só em PC muito forte. Se travar, volte para 2 ou 3.',
      'engine.lbl': 'Motor',
      'engine.19': 'Stockfish 19: mais forte e cerca de 50\u00D7 mais r\u00E1pido nos testes. Leitura r\u00E1pida na profundidade 12. Arquivo de 1,8 MB.',
      'engine.10': 'Stockfish 10: motor antigo e mais leve (1,6 MB). Leitura r\u00E1pida na profundidade 6. Use em PC fraco ou para comparar.',
      'set.log': 'Log de vers\u00F5es', 'set.back': 'Voltar', 'log.here': 'atual',
      'th.ply': '#', 'th.move': 'Lance', 'th.grade': 'Nota', 'th.loss': '\u0394',
      'table.empty': 'nenhum lance ainda', 'table.failed': 'falhou',
      'stats.hits': 'Acertos', 'stats.misses': 'Erros', 'stats.moves': '{n} lances',
      'stats.white': 'Brancas', 'stats.black': 'Pretas',
      'ctl.depth': 'Prof.', 'ctl.hint': 'dica', 'ctl.reset': 'Reiniciar', 'ctl.zeroed': 'zerado', 'ctl.minimize': 'Minimizar',
      'style.note': 'A nota da tabela continua sendo a do melhor lance do motor: o estilo muda s\u00F3 a dica e a seta. O Cavalo, quando voc\u00EA est\u00E1 ganhando, aceita at\u00E9 3 pe\u00F5es de folga para armar o mate.',
      'grade.best': 'Melhor', 'grade.excellent': 'Muito Bom', 'grade.good': 'Bom',
      'grade.brilliant': 'Brilhante', 'grade.great': '\u00D3timo', 'grade.book': 'Te\u00F3rico', 'grade.miss': 'Chance perdida',
      'grade.inaccuracy': 'Imprecis\u00E3o', 'grade.mistake': 'Erro', 'grade.blunder': 'Gafe',
      'style.balanced.name': 'Equilibrado', 'style.balanced.short': 'Melhor lance',
      'style.balanced.desc': 'O melhor lance do motor, sem inventar.',
      'style.aggressive.name': 'Agressivo', 'style.aggressive.short': 'Agressivo',
      'style.aggressive.desc': 'Busca xeques, ataque ao rei e ganho de material.',
      'style.defensive.name': 'S\u00F3lido', 'style.defensive.short': 'S\u00F3lido',
      'style.defensive.desc': 'Protege o rei, evita pe\u00E7a solta e troca quando est\u00E1 melhor.',
      'style.punisher.name': 'Aproveitador', 'style.punisher.short': 'Aproveitador',
      'style.punisher.desc': 'Pune o erro: come o que ficou de gra\u00E7a e cria t\u00E1ticas.',
      'style.knight.name': 'Cavalo', 'style.knight.short': 'Cavalo',
      'style.knight.desc': 'Mate de cavalo: protege pe\u00F5es, faz garfos e n\u00E3o entrega o cavalo.',
      'style.sacrifice.name': 'Sacrif\u00EDcio', 'style.sacrifice.short': 'Sacrif\u00EDcio',
      'style.sacrifice.desc': 'Entrega pe\u00E7a perto do rei para armar o mate; sem ataque, busca a troca de pe\u00E7as.',
      'why.sac': 'sacrif\u00EDcio', 'why.trade': 'troca de pe\u00E7as', 'why.matePush': 'amea\u00E7a de mate',
      'why.queenAtk': 'dama atacada', 'why.trap': 'dama cercada', 'trap.label': 'Prender rainha',
      'why.check': 'xeque', 'why.wins': 'ganha {piece}', 'why.pressure': 'pressiona o rei',
      'why.hanging': 'pe\u00E7a exposta', 'why.kingSafe': 'rei seguro', 'why.nothing': 'nada a punir',
      'why.noRisk': 'sem risco', 'why.best': 'melhor lance', 'why.calm': 'posi\u00E7\u00E3o calma',
      'why.mate': 'mate encontrado', 'why.knightMate': 'mate de cavalo', 'why.leaves': 'sai da repeti\u00E7\u00E3o',
      'why.progress': 'progresso', 'why.breakCycle': 'quebra o ciclo com pe\u00E3o ou captura',
      'why.noEscape': 'empate \u00E0 vista: nenhum lance bom escapa',
      'why.promoted': 'virou cavalo', 'why.kcheck': 'xeque de cavalo', 'why.fork': 'garfo',
      'why.kprot': 'cavalo protegido', 'why.pprot': 'pe\u00E3o protegido', 'why.kactive': 'cavalo na ativa',
      'piece.p': 'Pe\u00E3o', 'piece.n': 'Cavalo', 'piece.b': 'Bispo', 'piece.r': 'Torre',
      'piece.q': 'Dama', 'piece.k': 'Rei',
      'promo.q': 'D', 'promo.r': 'T', 'promo.b': 'B', 'promo.n': 'C',
      'uci.none': 'sem lances',
      'consent.title': 'Isso \u00E9 uma assist\u00EAncia',
      'consent.p1': 'Este painel mostra o <b>melhor lance do Stockfish</b>, a nota de cada lance e sua precis\u00E3o. Ele n\u00E3o move pe\u00E7as: quem joga \u00E9 voc\u00EA.',
      'consent.p2': 'Usar isso durante partidas contra outras pessoas \u00E9 <b>trapa\u00E7a</b> e pode suspender a conta. Use por sua conta e risco \u2014 a responsabilidade \u00E9 sua.',
      'consent.foot': 'Aprender com os erros \u00E9 o objetivo.', 'consent.ok': 'Eu entendi'
    },
    en: {
      'app.sub': 'Assistant', 'status.starting': 'starting\u2026',
      'status.noEngine': 'engine unavailable', 'status.loading': 'loading Stockfish\u2026',
      'status.waitBoard': 'waiting for board', 'status.analyzed': 'd{d} \u00B7 {n} analyzed',
      'status.quick': 'd{d}\u2192{D} \u00B7 {n} analyzed',
      'hint.loading': 'loading engine\u2026', 'hint.analyzing': 'analyzing position\u2026',
      'hint.noGame': 'join a game to start', 'hint.off': 'hints off (review mode)',
      'draw.btn': 'Avoid draws',
      'draw.title': 'Leaves the repetition cycle and avoids draws by repetition, 50 moves or insufficient material',
      'draw.active': 'active', 'draw.on': 'on', 'draw.risk': 'risk',
      'warn.rep3': 'position repeated {n}\u00D7 \u2014 draw by repetition',
      'warn.rep2': 'position repeated 2\u00D7 \u2014 the next one draws',
      'warn.fifty': '50-move rule reached', 'warn.half': '{n} moves without pawn move or capture',
      'warn.material': 'insufficient material to mate', 'warn.bot': 'the bot repeated {move}',
      'tab.analysis': 'Analysis', 'tab.style': 'Style',
      'set.title': 'Settings', 'set.lang': 'Language', 'set.close': 'Close',
      'set.copies': 'Engine copies',
      'set.trap': 'Queen trap',
      'set.upd': 'Extension version',
      'set.upd.warn': 'Chrome keeps the extension up to date by itself. Tampermonkey is not needed.',
      'upd.title': 'New update available!', 'upd.body': 'Click to download the new extension on GitHub.', 'upd.close': 'Close notice',
      'set.trap.warn': 'If the bot brings the queen out early, the hint surrounds it: it attacks with a protected piece and closes the escape squares.',
      'set.force': 'force take queen',
      'set.force.warn': 'Forces capturing the queen: ignores attacking the king, but without hanging our piece.',
      'force.label': 'Force take queen',
      'set.stalemate': 'Stalemate (trap the bot)',
      'set.stalemate.warn': 'When you are down 3 pawns or more, the hint changes: from -3 to -4.5 it complicates and looks for checks; from -5 on, it gives pieces and locks your king to look for a stalemate draw.',
      'stale.label': 'Stalemate', 'why.stalemate': 'looks for stalemate', 'why.complicate': 'complicates the game',
      'set.copies.warn': 'If the computer has too few cores, the engine will not work well. On weak PCs, use 1 copy.',
      'set.copies.warn5': 'Warning: 5 copies are very heavy. Use only on a strong PC. If it freezes, go back to 2 or 3.',
      'set.copies.warn6': 'Caution: 6 copies can freeze the browser and the PC. Use only on a very strong PC. If it freezes, go back to 2 or 3.',
      'engine.lbl': 'Engine',
      'engine.19': 'Stockfish 19: stronger and about 50\u00D7 faster in our tests. Quick read at depth 12. 1.8 MB file.',
      'engine.10': 'Stockfish 10: older and lighter engine (1.6 MB). Quick read at depth 6. Use it on a weak PC or to compare.',
      'set.log': 'Version log', 'set.back': 'Back', 'log.here': 'current',
      'th.ply': '#', 'th.move': 'Move', 'th.grade': 'Grade', 'th.loss': '\u0394',
      'table.empty': 'no moves yet', 'table.failed': 'failed',
      'stats.hits': 'Hits', 'stats.misses': 'Misses', 'stats.moves': '{n} moves',
      'stats.white': 'White', 'stats.black': 'Black',
      'ctl.depth': 'Depth', 'ctl.hint': 'hint', 'ctl.reset': 'Reset', 'ctl.zeroed': 'reset', 'ctl.minimize': 'Minimize',
      'style.note': 'The table grade is still the engine best move: the style only changes the hint and the arrow. With a big advantage, Knight allows up to 3 pawns of slack to set up the mate.',
      'grade.best': 'Best', 'grade.excellent': 'Excellent', 'grade.good': 'Good',
      'grade.brilliant': 'Brilliant', 'grade.great': 'Great', 'grade.book': 'Book', 'grade.miss': 'Miss',
      'grade.inaccuracy': 'Inaccuracy', 'grade.mistake': 'Mistake', 'grade.blunder': 'Blunder',
      'style.balanced.name': 'Balanced', 'style.balanced.short': 'Best move',
      'style.balanced.desc': 'The engine best move, no invention.',
      'style.aggressive.name': 'Aggressive', 'style.aggressive.short': 'Aggressive',
      'style.aggressive.desc': 'Looks for checks, king attack and material.',
      'style.defensive.name': 'Solid', 'style.defensive.short': 'Solid',
      'style.defensive.desc': 'Protects the king, avoids loose pieces and trades when ahead.',
      'style.punisher.name': 'Punisher', 'style.punisher.short': 'Punisher',
      'style.punisher.desc': 'Punishes the mistake: takes what was free and creates tactics.',
      'style.knight.name': 'Knight', 'style.knight.short': 'Knight',
      'style.knight.desc': 'Knight mate: protects pawns, forks, and never gives the knight away.',
      'style.sacrifice.name': 'Sacrifice', 'style.sacrifice.short': 'Sacrifice',
      'style.sacrifice.desc': 'Gives a piece near the king to set up mate; without an attack, it looks for trades.',
      'why.sac': 'sacrifice', 'why.trade': 'piece trade', 'why.matePush': 'mate threat',
      'why.queenAtk': 'queen attacked', 'why.trap': 'queen boxed in', 'trap.label': 'Queen trap',
      'why.check': 'check', 'why.wins': 'wins {piece}', 'why.pressure': 'pressures the king',
      'why.hanging': 'piece exposed', 'why.kingSafe': 'king safe', 'why.nothing': 'nothing to punish',
      'why.noRisk': 'no risk', 'why.best': 'best move', 'why.calm': 'quiet position',
      'why.mate': 'mate found', 'why.knightMate': 'knight mate', 'why.leaves': 'leaves the repetition',
      'why.progress': 'progress', 'why.breakCycle': 'breaks the cycle with a pawn move or capture',
      'why.noEscape': 'draw in sight: no good move escapes',
      'why.promoted': 'promoted to knight', 'why.kcheck': 'knight check', 'why.fork': 'fork',
      'why.kprot': 'knight protected', 'why.pprot': 'pawn protected', 'why.kactive': 'knight active',
      'piece.p': 'Pawn', 'piece.n': 'Knight', 'piece.b': 'Bishop', 'piece.r': 'Rook',
      'piece.q': 'Queen', 'piece.k': 'King',
      'promo.q': 'Q', 'promo.r': 'R', 'promo.b': 'B', 'promo.n': 'N',
      'uci.none': 'no moves',
      'consent.title': 'This is assistance',
      'consent.p1': 'This panel shows <b>Stockfish best move</b>, the grade of each move and your accuracy. It never moves pieces: you play.',
      'consent.p2': 'Using this in games against other people is <b>cheating</b> and can get your account suspended. Use at your own risk \u2014 the responsibility is yours.',
      'consent.foot': 'Learning from mistakes is the goal.', 'consent.ok': 'I understand'
    },
    es: {
      'app.sub': 'Asistente', 'status.starting': 'iniciando\u2026',
      'status.noEngine': 'motor no disponible', 'status.loading': 'cargando Stockfish\u2026',
      'status.waitBoard': 'esperando el tablero', 'status.analyzed': 'd{d} \u00B7 {n} analizados',
      'status.quick': 'd{d}\u2192{D} \u00B7 {n} analizados',
      'hint.loading': 'cargando motor\u2026', 'hint.analyzing': 'analizando la posici\u00F3n\u2026',
      'hint.noGame': 'entra en una partida para empezar', 'hint.off': 'pistas desactivadas (modo revisi\u00F3n)',
      'draw.btn': 'Evita tablas',
      'draw.title': 'Sale del ciclo de repetici\u00F3n y evita tablas por repetici\u00F3n, 50 jugadas o material insuficiente',
      'draw.active': 'activo', 'draw.on': 'encendido', 'draw.risk': 'riesgo',
      'warn.rep3': 'posici\u00F3n repetida {n}\u00D7 \u2014 tablas por repetici\u00F3n',
      'warn.rep2': 'posici\u00F3n repetida 2\u00D7 \u2014 la siguiente repite tablas',
      'warn.fifty': 'regla de las 50 jugadas cumplida', 'warn.half': '{n} jugadas sin pe\u00F3n ni captura',
      'warn.material': 'material insuficiente para mate', 'warn.bot': 'el bot repiti\u00F3 {move}',
      'tab.analysis': 'An\u00E1lisis', 'tab.style': 'Estilo',
      'set.title': 'Ajustes', 'set.lang': 'Idioma', 'set.close': 'Cerrar',
      'set.copies': 'Copias del motor',
      'set.trap': 'Atrapar la dama',
      'set.upd': 'Versi\u00F3n de la extensi\u00F3n',
      'set.upd.warn': 'Chrome mantiene la extensi\u00F3n actualizada solo. No hace falta Tampermonkey.',
      'upd.title': '\u00A1Nueva actualizaci\u00F3n disponible!', 'upd.body': 'Haz clic para descargar la extensi\u00F3n nueva en GitHub.', 'upd.close': 'Cerrar aviso',
      'set.trap.warn': 'Si el bot saca la dama pronto, la pista la rodea: ataca con una pieza protegida y cierra las casas de escape.',
      'set.force': 'forzar capturar la dama',
      'set.force.warn': 'Fuerza capturar la dama: ignora el ataque al rey, pero sin dejar nuestra pieza colgada.',
      'force.label': 'Forzar capturar la dama',
      'set.stalemate': 'Stalemate (ahogar al bot)',
      'set.stalemate.warn': 'Si vas perdiendo por 3 peones o m\u00E1s, la pista cambia: de -3 a -4,5 complica y busca jaques; desde -5 entrega piezas y encierra tu rey para buscar el empate por ahogado.',
      'stale.label': 'Stalemate', 'why.stalemate': 'busca el ahogado', 'why.complicate': 'complica el juego',
      'set.copies.warn': 'Si el ordenador no tiene suficientes n\u00FAcleos, el motor no funciona bien. En PCs d\u00E9biles, use 1 copia.',
      'set.copies.warn5': 'Aviso: 5 copias pesan mucho. \u00DAsalas solo en un PC fuerte. Si se congela, baje a 2 o 3.',
      'set.copies.warn6': 'Cuidado: 6 copias pueden congelar el navegador y el PC. \u00DAsalas solo en un PC muy fuerte. Si se congela, vuelva a 2 o 3.',
      'engine.lbl': 'Motor',
      'engine.19': 'Stockfish 19: m\u00E1s fuerte y unas 50\u00D7 m\u00E1s r\u00E1pido en las pruebas. Lectura r\u00E1pida en profundidad 12. Archivo de 1,8 MB.',
      'engine.10': 'Stockfish 10: motor antiguo y m\u00E1s ligero (1,6 MB). Lectura r\u00E1pida en profundidad 6. \u00DAsalo en un PC d\u00E9bil o para comparar.',
      'set.log': 'Historial de versiones', 'set.back': 'Volver', 'log.here': 'actual',
      'th.ply': '#', 'th.move': 'Jugada', 'th.grade': 'Nota', 'th.loss': '\u0394',
      'table.empty': 'a\u00FAn no hay jugadas', 'table.failed': 'fall\u00F3',
      'stats.hits': 'Aciertos', 'stats.misses': 'Errores', 'stats.moves': '{n} jugadas',
      'stats.white': 'Blancas', 'stats.black': 'Negras',
      'ctl.depth': 'Prof.', 'ctl.hint': 'pista', 'ctl.reset': 'Reiniciar', 'ctl.zeroed': 'reiniciado', 'ctl.minimize': 'Minimizar',
      'style.note': 'La nota de la tabla sigue siendo la del mejor movimiento del motor: el estilo solo cambia la pista y la flecha. Con gran ventaja, Caballo acepta hasta 3 peones de margen para preparar el mate.',
      'grade.best': 'Mejor', 'grade.excellent': 'Excelente', 'grade.good': 'Bueno',
      'grade.brilliant': 'Brillante', 'grade.great': 'Genial', 'grade.book': 'Te\u00F3rico', 'grade.miss': 'Ocasi\u00F3n perdida',
      'grade.inaccuracy': 'Imprecisi\u00F3n', 'grade.mistake': 'Error', 'grade.blunder': 'Pifia',
      'style.balanced.name': 'Equilibrado', 'style.balanced.short': 'Mejor jugada',
      'style.balanced.desc': 'La mejor jugada del motor, sin inventar.',
      'style.aggressive.name': 'Agresivo', 'style.aggressive.short': 'Agresivo',
      'style.aggressive.desc': 'Busca jaques, ataque al rey y material.',
      'style.defensive.name': 'S\u00F3lido', 'style.defensive.short': 'S\u00F3lido',
      'style.defensive.desc': 'Protege al rey, evita piezas sueltas y cambia si est\u00E1 mejor.',
      'style.punisher.name': 'Aprovechador', 'style.punisher.short': 'Aprovechador',
      'style.punisher.desc': 'Castiga el error: toma lo que qued\u00F3 gratis y crea t\u00E1ctica.',
      'style.knight.name': 'Caballo', 'style.knight.short': 'Caballo',
      'style.knight.desc': 'Mate de caballo: protege peones, hace horquillas y no entrega el caballo.',
      'style.sacrifice.name': 'Sacrificio', 'style.sacrifice.short': 'Sacrificio',
      'style.sacrifice.desc': 'Entrega una pieza cerca del rey para armar el mate; sin ataque, busca el cambio de piezas.',
      'why.sac': 'sacrificio', 'why.trade': 'cambio de piezas', 'why.matePush': 'amenaza de mate',
      'why.queenAtk': 'dama atacada', 'why.trap': 'dama cercada', 'trap.label': 'Atrapar la dama',
      'why.check': 'jaque', 'why.wins': 'gana {piece}', 'why.pressure': 'presiona al rey',
      'why.hanging': 'pieza expuesta', 'why.kingSafe': 'rey seguro', 'why.nothing': 'nada que castigar',
      'why.noRisk': 'sin riesgo', 'why.best': 'mejor jugada', 'why.calm': 'posici\u00F3n tranquila',
      'why.mate': 'mate encontrado', 'why.knightMate': 'mate de caballo', 'why.leaves': 'sale de la repetici\u00F3n',
      'why.progress': 'progreso', 'why.breakCycle': 'rompe el ciclo con pe\u00F3n o captura',
      'why.noEscape': 'tablas a la vista: ninguna jugada buena escapa',
      'why.promoted': 'se convirti\u00F3 en caballo', 'why.kcheck': 'jaque de caballo', 'why.fork': 'horquilla',
      'why.kprot': 'caballo protegido', 'why.pprot': 'pe\u00F3n protegido', 'why.kactive': 'caballo activo',
      'piece.p': 'Pe\u00F3n', 'piece.n': 'Caballo', 'piece.b': 'Alfil', 'piece.r': 'Torre',
      'piece.q': 'Dama', 'piece.k': 'Rey',
      'promo.q': 'D', 'promo.r': 'T', 'promo.b': 'A', 'promo.n': 'C',
      'uci.none': 'sin jugadas',
      'consent.title': 'Esto es una ayuda',
      'consent.p1': 'Este panel muestra el <b>mejor movimiento de Stockfish</b>, la nota de cada jugada y tu precisi\u00F3n. No mueve piezas: juegas t\u00FA.',
      'consent.p2': 'Usar esto en partidas contra otras personas es <b>trampa</b> y puede suspender la cuenta. \u00DAsalo bajo tu responsabilidad \u2014 el riesgo es tuyo.',
      'consent.foot': 'Aprender de los errores es el objetivo.', 'consent.ok': 'Entendido'
    },
    fr: {
      'app.sub': 'Assistant', 'status.starting': 'd\u00E9marrage\u2026',
      'status.noEngine': 'moteur indisponible', 'status.loading': 'chargement de Stockfish\u2026',
      'status.waitBoard': "en attente de l'\u00E9chiquier", 'status.analyzed': 'd{d} \u00B7 {n} analys\u00E9s',
      'status.quick': 'd{d}\u2192{D} \u00B7 {n} analys\u00E9s',
      'hint.loading': 'chargement du moteur\u2026', 'hint.analyzing': 'analyse de la position\u2026',
      'hint.noGame': 'lancez une partie pour commencer', 'hint.off': 'indices d\u00E9sactiv\u00E9s (mode r\u00E9vision)',
      'draw.btn': '\u00C9viter les nulles',
      'draw.title': 'Sort du cycle de r\u00E9p\u00E9tition et \u00E9vite les nulles par r\u00E9p\u00E9tition, 50 coups ou mat\u00E9riel insuffisant',
      'draw.active': 'actif', 'draw.on': 'activ\u00E9', 'draw.risk': 'risque',
      'warn.rep3': 'position r\u00E9p\u00E9t\u00E9e {n}\u00D7 \u2014 nulle par r\u00E9p\u00E9tition',
      'warn.rep2': 'position r\u00E9p\u00E9t\u00E9e 2\u00D7 \u2014 la prochaine fait nulle',
      'warn.fifty': 'r\u00E8gle des 50 coups atteinte', 'warn.half': '{n} coups sans pion ni capture',
      'warn.material': 'mat\u00E9riel insuffisant pour mater', 'warn.bot': 'le bot a r\u00E9p\u00E9t\u00E9 {move}',
      'tab.analysis': 'Analyse', 'tab.style': 'Style',
      'set.title': 'R\u00E9glages', 'set.lang': 'Langue', 'set.close': 'Fermer',
      'set.copies': 'Copies du moteur',
      'set.trap': 'Pi\u00E9ger la dame',
      'set.upd': 'Version de l\u2019extension',
      'set.upd.warn': 'Chrome met l\u2019extension \u00E0 jour tout seul. Tampermonkey n\u2019est pas n\u00E9cessaire.',
      'upd.title': 'Nouvelle mise \u00E0 jour disponible !', 'upd.body': 'Cliquez pour t\u00E9l\u00E9charger la nouvelle extension sur GitHub.', 'upd.close': 'Fermer l\u2019avis',
      'set.trap.warn': 'Si le bot sort la dame t\u00F4t, l\u2019indice l\u2019encercle : il attaque avec une pi\u00E8ce prot\u00E9g\u00E9e et ferme les cases de fuite.',
      'set.force': 'forcer la prise de la dame',
      'set.force.warn': 'Force la capture de la dame : ignore l\u2019attaque au roi, mais sans laisser notre pi\u00E8ce en prise.',
      'force.label': 'Forcer la prise de la dame',
      'set.stalemate': 'Stalemate (pat le bot)',
      'set.stalemate.warn': 'Si tu perds 3 pions ou plus, l\u2019indice change : de -3 \u00E0 -4,5 il complique et cherche les \u00E9checs ; \u00E0 partir de -5 il donne des pi\u00E8ces et enferme ton roi pour chercher le pat.',
      'stale.label': 'Stalemate', 'why.stalemate': 'cherche le pat', 'why.complicate': 'complique le jeu',
      'set.copies.warn': 'Si l\u2019ordinateur n\u2019a pas assez de c\u0153urs, le moteur ne marche pas bien. Sur un PC faible, utilisez 1 copie.',
      'set.copies.warn5': 'Attention : 5 copies sont tr\u00E8s lourdes. \u00C0 utiliser seulement sur un PC puissant. Si \u00E7a bloque, revenez \u00E0 2 ou 3.',
      'set.copies.warn6': 'Prudence : 6 copies peuvent bloquer le navigateur et le PC. \u00C0 utiliser seulement sur un PC tr\u00E8s puissant. Si \u00E7a bloque, revenez \u00E0 2 ou 3.',
      'engine.lbl': 'Moteur',
      'engine.19': 'Stockfish 19 : plus fort et environ 50\u00D7 plus rapide dans nos tests. Lecture rapide \u00E0 profondeur 12. Fichier de 1,8 Mo.',
      'engine.10': 'Stockfish 10 : moteur ancien et plus l\u00E9ger (1,6 Mo). Lecture rapide \u00E0 profondeur 6. \u00C0 utiliser sur un PC faible ou pour comparer.',
      'set.log': 'Journal des versions', 'set.back': 'Retour', 'log.here': 'actuelle',
      'th.ply': '#', 'th.move': 'Coup', 'th.grade': 'Note', 'th.loss': '\u0394',
      'table.empty': 'aucun coup pour le moment', 'table.failed': '\u00E9chec',
      'stats.hits': 'R\u00E9ussis', 'stats.misses': 'Erreurs', 'stats.moves': '{n} coups',
      'stats.white': 'Blancs', 'stats.black': 'Noirs',
      'ctl.depth': 'Prof.', 'ctl.hint': 'indice', 'ctl.reset': 'R\u00E9initialiser', 'ctl.zeroed': 'r\u00E9initialis\u00E9', 'ctl.minimize': 'R\u00E9duire',
      'style.note': "La note du tableau reste celle du meilleur coup du moteur : le style ne change que l'indice et la fl\u00E8che. Avec un gros avantage, Cavalier accepte jusqu'\u00E0 3 pions de marge pour pr\u00E9parer le mat.",
      'grade.best': 'Meilleur', 'grade.excellent': 'Excellent', 'grade.good': 'Bon',
      'grade.brilliant': 'Brillant', 'grade.great': 'Superbe', 'grade.book': 'Th\u00E9orique', 'grade.miss': 'Occasion manqu\u00E9e',
      'grade.inaccuracy': 'Impr\u00E9cision', 'grade.mistake': 'Erreur', 'grade.blunder': 'Gaffe',
      'style.balanced.name': '\u00C9quilibr\u00E9', 'style.balanced.short': 'Meilleur coup',
      'style.balanced.desc': 'Le meilleur coup du moteur, sans rien inventer.',
      'style.aggressive.name': 'Agressif', 'style.aggressive.short': 'Agressif',
      'style.aggressive.desc': 'Cherche les \u00E9checs, l\u2019attaque du roi et le mat\u00E9riel.',
      'style.defensive.name': 'Solide', 'style.defensive.short': 'Solide',
      'style.defensive.desc': 'Prot\u00E8ge le roi, \u00E9vite les pi\u00E8ces en l\u2019air et \u00E9change quand il est mieux.',
      'style.punisher.name': 'Punisseur', 'style.punisher.short': 'Punisseur',
      'style.punisher.desc': 'Punit l\u2019erreur : prend ce qui \u00E9tait gratuit et cr\u00E9e des tactiques.',
      'style.knight.name': 'Cavalier', 'style.knight.short': 'Cavalier',
      'style.knight.desc': 'Mat de cavalier : prot\u00E8ge les pions, fait des fourchettes et ne sacrifie pas le cavalier.',
      'style.sacrifice.name': 'Sacrifice', 'style.sacrifice.short': 'Sacrifice',
      'style.sacrifice.desc': 'Donne une pi\u00E8ce pr\u00E8s du roi pour pr\u00E9parer le mat ; sans attaque, cherche \u00E0 \u00E9changer les pi\u00E8ces.',
      'why.sac': 'sacrifice', 'why.trade': '\u00E9change de pi\u00E8ces', 'why.matePush': 'menace de mat',
      'why.queenAtk': 'dame attaqu\u00E9e', 'why.trap': 'dame enferm\u00E9e', 'trap.label': 'Pi\u00E9ger la dame',
      'why.check': '\u00E9chec', 'why.wins': 'gagne {piece}', 'why.pressure': 'presse le roi',
      'why.hanging': 'pi\u00E8ce expos\u00E9e', 'why.kingSafe': 'roi en s\u00E9curit\u00E9', 'why.nothing': 'rien \u00E0 punir',
      'why.noRisk': 'sans risque', 'why.best': 'meilleur coup', 'why.calm': 'position calme',
      'why.mate': 'mat trouv\u00E9', 'why.knightMate': 'mat de cavalier', 'why.leaves': 'sort de la r\u00E9p\u00E9tition',
      'why.progress': 'progr\u00E8s', 'why.breakCycle': 'casse le cycle avec un pion ou une capture',
      'why.noEscape': 'nulle en vue : aucun bon coup n\u2019y \u00E9chappe',
      'why.promoted': 'promu en cavalier', 'why.kcheck': '\u00E9chec de cavalier', 'why.fork': 'fourchette',
      'why.kprot': 'cavalier prot\u00E9g\u00E9', 'why.pprot': 'pion prot\u00E9g\u00E9', 'why.kactive': 'cavalier actif',
      'piece.p': 'Pion', 'piece.n': 'Cavalier', 'piece.b': 'Fou', 'piece.r': 'Tour',
      'piece.q': 'Dame', 'piece.k': 'Roi',
      'promo.q': 'D', 'promo.r': 'T', 'promo.b': 'F', 'promo.n': 'C',
      'uci.none': 'aucun coup',
      'consent.title': 'Ceci est une assistance',
      'consent.p1': 'Ce panneau montre le <b>meilleur coup de Stockfish</b>, la note de chaque coup et votre pr\u00E9cision. Il ne d\u00E9place aucune pi\u00E8ce : c\u2019est vous qui jouez.',
      'consent.p2': 'Utiliser ceci en partie contre d\u2019autres personnes est de la <b>triche</b> et peut entra\u00EEner la suspension du compte. \u00C0 vos risques et p\u00E9rils \u2014 la responsabilit\u00E9 est la v\u00F4tre.',
      'consent.foot': 'Apprendre de ses erreurs, voil\u00E0 le but.', 'consent.ok': 'J\u2019ai compris'
    },
    ru: {
      'app.sub': '\u041F\u043E\u043C\u043E\u0449\u043D\u0438\u043A', 'status.starting': '\u0437\u0430\u043F\u0443\u0441\u043A\u2026',
      'status.noEngine': 'движок недоступен', 'status.loading': 'загрузка Stockfish\u2026',
      'status.waitBoard': 'ожидание доски', 'status.analyzed': 'd{d} \u00B7 {n} разобрано',
      'status.quick': 'd{d}\u2192{D} \u00B7 {n} разобрано',
      'hint.loading': 'загрузка движка\u2026', 'hint.analyzing': 'анализ позиции\u2026',
      'hint.noGame': 'начните партию', 'hint.off': 'подсказки выключены (режим разбора)',
      'draw.btn': 'Избегать ничьих',
      'draw.title': 'Выходит из цикла повторений и избегает ничьих по повторению, 50 ходам или недостатку материала',
      'draw.active': 'вкл', 'draw.on': 'вкл', 'draw.risk': 'риск',
      'warn.rep3': 'позиция повторена {n}\u00D7 \u2014 ничья по повторению',
      'warn.rep2': 'позиция повторена 2\u00D7 \u2014 следующая даст ничью',
      'warn.fifty': 'правило 50 ходов выполнено', 'warn.half': '{n} ходов без пешки и взятия',
      'warn.material': 'материала недостаточно для мата', 'warn.bot': 'бот повторил {move}',
      'tab.analysis': 'Разбор', 'tab.style': 'Стиль',
      'set.title': 'Настройки', 'set.lang': 'Язык', 'set.close': 'Закрыть',
      'set.copies': 'Копии движка',
      'set.trap': 'Поймать ферзя',
      'set.upd': 'Версия расширения',
      'set.upd.warn': 'Chrome сам обновляет расширение. Tampermonkey не нужен.',
      'upd.title': 'Доступно обновление!', 'upd.body': 'Нажмите, чтобы скачать новую версию расширения на GitHub.', 'upd.close': 'Закрыть уведомление',
      'set.trap.warn': 'Если бот рано выводит ферзя, подсказка его окружает: атакует защищённой фигурой и закрывает поля отхода.',
      'set.force': 'взять ферзя силой',
      'set.force.warn': 'Заставляет взять ферзя: игнорирует атаку на короля, но не вешает нашу фигуру.',
      'force.label': 'Взять ферзя силой',
      'set.stalemate': 'Пат (запереть бота)',
      'set.stalemate.warn': 'Если ты проигрываешь 3 пешки или больше, подсказка меняется: от -3 до -4,5 она усложняет игру и ищет шахи; с -5 отдаёт фигуры и запирает твоего короля ради пата.',
      'stale.label': 'Пат', 'why.stalemate': 'ищет пат', 'why.complicate': 'усложняет игру',
      'set.copies.warn': 'Если в компьютере мало ядер, движок работает плохо. На слабом ПК ставьте 1 копию.',
      'set.copies.warn5': 'Внимание: 5 копий — это очень тяжело. Только для сильного ПК. Если зависнет, вернитесь к 2 или 3.',
      'set.copies.warn6': 'Осторожно: 6 копий могут зависнуть браузер и ПК. Только для очень сильного ПК. Если зависнет, вернитесь к 2 или 3.',
      'engine.lbl': 'Движок',
      'engine.19': 'Stockfish 19: сильнее и примерно в 50 раз быстрее в наших тестах. Быстрое чтение на глубине 12. Файл 1,8 МБ.',
      'engine.10': 'Stockfish 10: старый и более лёгкий движок (1,6 МБ). Быстрое чтение на глубине 6. Для слабого ПК или для сравнения.',
      'set.log': 'История версий', 'set.back': 'Назад', 'log.here': 'текущая',
      'th.ply': '#', 'th.move': 'Ход', 'th.grade': 'Оценка', 'th.loss': '\u0394',
      'table.empty': 'ходов пока нет', 'table.failed': 'ошибка',
      'stats.hits': 'Верно', 'stats.misses': 'Ошибки', 'stats.moves': '{n} ходов',
      'stats.white': 'Белые', 'stats.black': 'Чёрные',
      'ctl.depth': 'Глуб.', 'ctl.hint': 'подсказка', 'ctl.reset': 'Сброс', 'ctl.zeroed': 'сброшено', 'ctl.minimize': 'Свернуть',
      'style.note': 'Оценка в таблице по-прежнему за лучший ход движка: стиль меняет только подсказку и стрелку. При большом перевесе «Конь» допускает до 3 пешек запаса ради мата.',
      'grade.best': 'Лучший', 'grade.excellent': 'Очень хорошо', 'grade.good': 'Хорошо',
      'grade.brilliant': 'Блестящий', 'grade.great': 'Отличный', 'grade.book': 'Теория', 'grade.miss': 'Упущенный шанс',
      'grade.inaccuracy': 'Неточность', 'grade.mistake': 'Ошибка', 'grade.blunder': 'Зевок',
      'style.balanced.name': 'Равновесие', 'style.balanced.short': 'Лучший ход',
      'style.balanced.desc': 'Лучший ход движка, без выдумок.',
      'style.aggressive.name': 'Агрессивный', 'style.aggressive.short': 'Агрессивный',
      'style.aggressive.desc': 'Ищет шахи, атаку на короля и материал.',
      'style.defensive.name': 'Надёжный', 'style.defensive.short': 'Надёжный',
      'style.defensive.desc': 'Защищает короля, избегает висящих фигур и меняет, когда лучше.',
      'style.punisher.name': 'Каратель', 'style.punisher.short': 'Каратель',
      'style.punisher.desc': 'Наказывает ошибку: забирает бесплатное и создаёт тактику.',
      'style.knight.name': 'Конь', 'style.knight.short': 'Конь',
      'style.knight.desc': 'Мат конём: защищает пешки, делает вилки и не отдаёт коня.',
      'style.sacrifice.name': 'Жертва', 'style.sacrifice.short': 'Жертва',
      'style.sacrifice.desc': 'Отдаёт фигуру рядом с королём ради мата; без атаки ищет размен фигур.',
      'why.sac': 'жертва', 'why.trade': 'размен фигур', 'why.matePush': 'угроза мата',
      'why.queenAtk': 'ферзь под боем', 'why.trap': 'ферзь заперт', 'trap.label': 'Поймать ферзя',
      'why.check': 'шах', 'why.wins': 'берёт {piece}', 'why.pressure': 'давит на короля',
      'why.hanging': 'фигура под боем', 'why.kingSafe': 'король в безопасности', 'why.nothing': 'нечего наказывать',
      'why.noRisk': 'без риска', 'why.best': 'лучший ход', 'why.calm': 'спокойная позиция',
      'why.mate': 'мат найден', 'why.knightMate': 'мат конём', 'why.leaves': 'выходит из повторения',
      'why.progress': 'прогресс', 'why.breakCycle': 'разрывает цикл пешкой или взятием',
      'why.noEscape': 'ничья близко: хорошего хода нет',
      'why.promoted': 'стал конём', 'why.kcheck': 'шах конём', 'why.fork': 'вилка',
      'why.kprot': 'конь под защитой', 'why.pprot': 'пешка под защитой', 'why.kactive': 'конь в игре',
      'piece.p': 'Пешка', 'piece.n': 'Конь', 'piece.b': 'Слон', 'piece.r': 'Ладья',
      'piece.q': 'Ферзь', 'piece.k': 'Король',
      'promo.q': 'Ф', 'promo.r': 'Л', 'promo.b': 'С', 'promo.n': 'К',
      'uci.none': 'ходов нет',
      'consent.title': 'Это подсказка',
      'consent.p1': 'Панель показывает <b>лучший ход Stockfish</b>, оценку каждого хода и вашу точность. Она не двигает фигуры: играете вы.',
      'consent.p2': 'Использовать это в партиях против людей \u2014 <b>читерство</b>, за него могут заблокировать аккаунт. Всё на ваш риск.',
      'consent.foot': 'Учиться на ошибках \u2014 вот цель.', 'consent.ok': 'Понятно'
    },
    hi: {
      'app.sub': 'सहायक', 'status.starting': 'शुरू हो रहा है\u2026',
      'status.noEngine': 'इंजन उपलब्ध नहीं', 'status.loading': 'Stockfish लोड हो रहा है\u2026',
      'status.waitBoard': 'बोर्ड की प्रतीक्षा', 'status.analyzed': 'd{d} \u00B7 {n} विश्लेषित',
      'status.quick': 'd{d}\u2192{D} \u00B7 {n} विश्लेषित',
      'hint.loading': 'इंजन लोड हो रहा है\u2026', 'hint.analyzing': 'स्थिति का विश्लेषण\u2026',
      'hint.noGame': 'शुरू करने के लिए खेल में जाएँ', 'hint.off': 'संकेत बंद (समीक्षा मोड)',
      'draw.btn': 'ड्रॉ से बचें',
      'draw.title': 'दोहराव के चक्र से बाहर निकलें और दोहराव, 50 चाल या अपर्याप्त सामग्री से होने वाले ड्रॉ से बचें',
      'draw.active': 'चालू', 'draw.on': 'चालू', 'draw.risk': 'जोखिम',
      'warn.rep3': 'स्थिति {n}\u00D7 दोहराई गई \u2014 दोहराव से ड्रॉ',
      'warn.rep2': 'स्थिति 2\u00D7 दोहराई गई \u2014 अगली बार ड्रॉ',
      'warn.fifty': '50-चाल नियम पूरा', 'warn.half': '{n} चालें बिना प्यादा या कैप्चर',
      'warn.material': 'मात के लिए अपर्याप्त सामग्री', 'warn.bot': 'बॉट ने {move} दोहराया',
      'tab.analysis': 'विश्लेषण', 'tab.style': 'शैली',
      'set.title': 'सेटिंग्स', 'set.lang': 'भाषा', 'set.close': 'बंद करें',
      'set.copies': 'इंजन कॉपी',
      'set.trap': 'वज़ीर फँसाएँ',
      'set.upd': 'एक्सटेंशन वर्ज़न',
      'set.upd.warn': 'Chrome एक्सटेंशन को खुद अपडेट रखता है। Tampermonkey की ज़रूरत नहीं।',
      'upd.title': 'नया अपडेट उपलब्ध है!', 'upd.body': 'GitHub पर नया एक्सटेंशन डाउनलोड करने के लिए क्लिक करें।', 'upd.close': 'सूचना बंद करें',
      'set.trap.warn': 'अगर बॉट जल्दी वज़ीर निकाले, संकेत उसे घेरता है: सुरक्षित मोहरे से हमला करता है और भागने की खानें बंद करता है।',
      'set.force': 'ज़बरदस्ती वज़ीर लें',
      'set.force.warn': 'वज़ीर को पकड़ने के लिए मजबूर करता है: राजा पर हमले को नज़रअंदाज़ करता है, लेकिन हमारा मोहरा नहीं छोड़ता।',
      'force.label': 'ज़बरदस्ती वज़ीर लें',
      'set.stalemate': 'स्टेलमेट (बॉट को फँसाना)',
      'set.stalemate.warn': 'जब आप 3 मोहरे या ज़्यादा पीछे हों, संकेत बदलता है: -3 से -4.5 पर वह खेल को उलझाता है और शह ढूँढ़ता है; -5 से आगे वह मोहरे देता है और अपने राजा को घेरकर स्टेलमेट का ड्रॉ खोजता है।',
      'stale.label': 'स्टेलमेट', 'why.stalemate': 'स्टेलमेट खोजता है', 'why.complicate': 'खेल उलझाता है',
      'set.copies.warn': 'कंप्यूटर में पर्याप्त कोर न हों तो इंजन ठीक से काम नहीं करेगा। कमजोर पीसी पर 1 कॉपी रखें।',
      'set.copies.warn5': 'चेतावनी: 5 कॉपी बहुत भारी हैं। सिर्फ़ मज़बूत पीसी पर इस्तेमाल करें। अटक जाए तो 2 या 3 पर लौटें।',
      'set.copies.warn6': 'सावधान: 6 कॉपी ब्राउज़र और पीसी को अटका सकती हैं। सिर्फ़ बहुत मज़बूत पीसी पर इस्तेमाल करें। अटक जाए तो 2 या 3 पर लौटें।',
      'engine.lbl': 'इंजन',
      'engine.19': 'Stockfish 19: हमारे टेस्ट में ज़्यादा मज़बूत और लगभग 50\u00D7 तेज़। तेज़ पढ़ाई गहराई 12 पर। फ़ाइल 1.8 MB।',
      'engine.10': 'Stockfish 10: पुराना और हल्का इंजन (1.6 MB)। तेज़ पढ़ाई गहराई 6 पर। कमज़ोर पीसी या तुलना के लिए।',
      'set.log': 'संस्करण लॉग', 'set.back': 'वापस', 'log.here': 'वर्तमान',
      'th.ply': '#', 'th.move': 'चाल', 'th.grade': 'रेटिंग', 'th.loss': '\u0394',
      'table.empty': 'अभी कोई चाल नहीं', 'table.failed': 'विफल',
      'stats.hits': 'सही', 'stats.misses': 'गलतियाँ', 'stats.moves': '{n} चालें',
      'stats.white': 'श्वेत', 'stats.black': 'श्याम',
      'ctl.depth': 'गहराई', 'ctl.hint': 'संकेत', 'ctl.reset': 'रीसेट', 'ctl.zeroed': 'रीसेट', 'ctl.minimize': 'छोटा करें',
      'style.note': 'तालिका की रेटिंग अब भी इंजन की सर्वोत्तम चाल की है: शैली केवल संकेत और तीर बदलती है। बड़ी बढ़त में "घोड़ा" मात के लिए 3 प्यादे तक की छूट लेता है।',
      'grade.best': 'सर्वोत्तम', 'grade.excellent': 'बहुत अच्छा', 'grade.good': 'अच्छा',
      'grade.brilliant': 'शानदार', 'grade.great': 'बेहतरीन', 'grade.book': 'सिद्धांत', 'grade.miss': 'मौका छूटा',
      'grade.inaccuracy': 'अशुद्धि', 'grade.mistake': 'गलती', 'grade.blunder': 'बड़ी गलती',
      'style.balanced.name': 'संतुलित', 'style.balanced.short': 'सर्वोत्तम चाल',
      'style.balanced.desc': 'इंजन की सर्वोत्तम चाल, कोई नई कल्पना नहीं।',
      'style.aggressive.name': 'आक्रामक', 'style.aggressive.short': 'आक्रामक',
      'style.aggressive.desc': 'शह, राजा पर हमला और सामग्री खोजता है।',
      'style.defensive.name': 'ठोस', 'style.defensive.short': 'ठोस',
      'style.defensive.desc': 'राजा की रक्षा, बिना सहारे के मोहरे से बचाव, बढ़त में बदलाव।',
      'style.punisher.name': 'सज़ा देने वाला', 'style.punisher.short': 'सज़ा देने वाला',
      'style.punisher.desc': 'गलती की सज़ा: मुफ़्त सामग्री लेता है और चालें बनाता है।',
      'style.knight.name': 'घोड़ा', 'style.knight.short': 'घोड़ा',
      'style.knight.desc': 'घोड़े से मात: प्यादे बचाता है, काँटे बनाता है और घोड़ा नहीं गँवाता।',
      'style.sacrifice.name': 'बलिदान', 'style.sacrifice.short': 'बलिदान',
      'style.sacrifice.desc': 'मात के लिए राजा के पास मोहरा देता है; हमला न हो तो मोहरों का बदलाव चाहता है।',
      'why.sac': 'बलिदान', 'why.trade': 'मोहरों का बदलाव', 'why.matePush': 'मात की धमकी',
      'why.queenAtk': 'वज़ीर पर हमला', 'why.trap': 'वज़ीर घिरा', 'trap.label': 'वज़ीर फँसाएँ',
      'why.check': 'शह', 'why.wins': '{piece} जीतता है', 'why.pressure': 'राजा पर दबाव',
      'why.hanging': 'मोहरा खुला', 'why.kingSafe': 'राजा सुरक्षित', 'why.nothing': 'सज़ा देने को कुछ नहीं',
      'why.noRisk': 'कोई जोखिम नहीं', 'why.best': 'सर्वोत्तम चाल', 'why.calm': 'शांत स्थिति',
      'why.mate': 'मात मिली', 'why.knightMate': 'घोड़े से मात', 'why.leaves': 'दोहराव से बाहर',
      'why.progress': 'प्रगति', 'why.breakCycle': 'प्यादा या कैप्चर से चक्र तोड़ें',
      'why.noEscape': 'ड्रॉ निकट: कोई अच्छी चाल नहीं',
      'why.promoted': 'घोड़ा बना', 'why.kcheck': 'घोड़े का शह', 'why.fork': 'काँटा',
      'why.kprot': 'घोड़ा सुरक्षित', 'why.pprot': 'प्यादा सुरक्षित', 'why.kactive': 'घोड़ा सक्रिय',
      'piece.p': 'प्यादा', 'piece.n': 'घोड़ा', 'piece.b': 'ऊँट', 'piece.r': 'हाथी',
      'piece.q': 'वज़ीर', 'piece.k': 'राजा',
      'promo.q': 'Q', 'promo.r': 'R', 'promo.b': 'B', 'promo.n': 'N',
      'uci.none': 'कोई चाल नहीं',
      'consent.title': 'यह एक सहायता है',
      'consent.p1': 'यह पैनल <b>Stockfish की सर्वोत्तम चाल</b>, हर चाल की रेटिंग और आपकी सटीकता दिखाता है। यह मोहरे नहीं चलाता: खेल आप खेलते हैं।',
      'consent.p2': 'दूसरों के साथ खेल में इसका उपयोग <b>बेईमानी</b> है और खाता बंद हो सकता है। जोखिम आपका।',
      'consent.foot': 'गलतियों से सीखना ही लक्ष्य है।', 'consent.ok': 'समझ गया'
    }
  };

  let lang = 'pt';
  let L = STR.pt;

  function t(key, vars) {
    const s = L[key] != null ? L[key] : (STR.en[key] != null ? STR.en[key] : key);
    if (!vars) return s;
    return s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? vars[k] : m));
  }

  function detectLang() {
    const raw = (navigator.language || navigator.userLanguage || 'pt').toLowerCase();
    const two = raw.slice(0, 2);
    return LANGS.some((l) => l.id === two) ? two : 'en';
  }

  const STYLE_IDS = ['balanced', 'aggressive', 'defensive', 'punisher', 'knight', 'sacrifice'];

  const STYLES = STYLE_IDS.map((id) => ({
    id,
    get label() { return t('style.' + id + '.name'); },
    get short() { return t('style.' + id + '.short'); },
    get desc() { return t('style.' + id + '.desc'); }
  }));

  const styleLabel = (id) => (STYLES.find((s) => s.id === id) || STYLES[0]).short;

  /* ------------------------------------------------------------------ *
   * Utilidades de tabuleiro
   * ------------------------------------------------------------------ */

  const other = (c) => (c === 'w' ? 'b' : 'w');
  const isWhitePiece = (pc) => pc === pc.toUpperCase();
  const colorOf = (pc) => (isWhitePiece(pc) ? 'w' : 'b');
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  function mapEquals(a, b) {
    if (!a || !b || a.size !== b.size) return false;
    for (const [k, v] of a) if (b.get(k) !== v) return false;
    return true;
  }

  function fenToMap(fen) {
    const m = new Map();
    const rows = String(fen || '').split(' ')[0].split('/');
    if (rows.length !== 8) return null;
    for (let i = 0; i < 8; i++) {
      let file = 0;
      for (const ch of rows[i]) {
        if (ch >= '1' && ch <= '8') { file += +ch; continue; }
        if (file > 7) return null;
        m.set(FILES[file] + (8 - i), ch);
        file++;
      }
      if (file !== 8) return null;
    }
    return m;
  }

  function mapToFen(pieces, turn, castling, ep, half, full) {
    let placement = '';
    for (let r = 8; r >= 1; r--) {
      let empty = 0;
      for (let f = 0; f < 8; f++) {
        const pc = pieces.get(FILES[f] + r);
        if (pc) {
          if (empty) { placement += empty; empty = 0; }
          placement += pc;
        } else empty++;
      }
      if (empty) placement += empty;
      if (r > 1) placement += '/';
    }
    const cr = (castling.wK ? 'K' : '') + (castling.wQ ? 'Q' : '') +
               (castling.bK ? 'k' : '') + (castling.bQ ? 'q' : '');
    return `${placement} ${turn} ${cr || '-'} ${ep} ${half} ${full}`;
  }

  function inferCastling(pieces) {
    const wKing = pieces.get('e1') === 'K';
    const bKing = pieces.get('e8') === 'k';
    return {
      wK: wKing && pieces.get('h1') === 'R',
      wQ: wKing && pieces.get('a1') === 'R',
      bK: bKing && pieces.get('h8') === 'r',
      bQ: bKing && pieces.get('a8') === 'r'
    };
  }

  // Direito só vale se ele já era permitido no rastreamento E as peças continuam em casa.
  // Sem isso, um rei que saiu de e1 e voltou "recuperaria" o roque por engano.
  function mergeCastling(tracked, pieces) {
    const possible = inferCastling(pieces);
    return {
      wK: tracked.wK && possible.wK,
      wQ: tracked.wQ && possible.wQ,
      bK: tracked.bK && possible.bK,
      bQ: tracked.bQ && possible.bQ
    };
  }

  // Direitos de roque depois de um lance. Uma fonte só para o estado e para a
  // chave de repetição, para os dois nunca discordarem.
  function castlingAfter(castling, pc, from, to) {
    const next = { ...castling };
    if (pc === 'K') { next.wK = false; next.wQ = false; }
    if (pc === 'k') { next.bK = false; next.bQ = false; }
    for (const [sq, key] of [['h1', 'wK'], ['a1', 'wQ'], ['h8', 'bK'], ['a8', 'bQ']]) {
      if (from === sq || to === sq) next[key] = false;
    }
    return next;
  }

  // Casa de en passant que o lance deixa para o adversario (so no avanco duplo).
  function epAfterMove(pc, from, to) {
    if (!pc || pc.toLowerCase() !== 'p') return '-';
    if (Math.abs(+to[1] - +from[1]) !== 2) return '-';
    return from[0] + ((+from[1] + +to[1]) / 2);
  }

  // Chave de repeticao: pecas, vez, roque e en passant. Os contadores ficam de
  // fora, como manda a regra de tres repeticoes.
  function positionKey(fen) {
    if (!fen) return '';
    return fen.split(' ').slice(0, 4).join(' ');
  }

  function keyCounts(keys) {
    const counts = new Map();
    for (const k of keys) if (k) counts.set(k, (counts.get(k) || 0) + 1);
    return counts;
  }

  // Mesma contagem, reaproveitada enquanto a lista de posicoes nao cresce.
  // drawStatus e o modo anti-empate pedem isso a cada render.
  let repCache = { arr: null, len: -1, counts: null };

  function repeatCounts() {
    const arr = state.positionKeys;
    if (repCache.arr === arr && repCache.len === arr.length) return repCache.counts;
    repCache = { arr, len: arr.length, counts: keyCounts(arr) };
    return repCache.counts;
  }

  // Mate impossivel: rei x rei, rei + peca menor, ou um bispo de cada lado na
  // mesma cor de casa.
  function insufficientMaterial(pieces) {
    let heavy = false;
    const minors = { w: [], b: [] };
    for (const [sq, pc] of pieces) {
      const t = pc.toLowerCase();
      if (t === 'k') continue;
      if (t === 'p' || t === 'r' || t === 'q') { heavy = true; continue; }
      const shade = (FILES.indexOf(sq[0]) + (+sq[1] - 1)) % 2;
      minors[colorOf(pc)].push(t + shade);
    }
    if (heavy) return false;
    const total = minors.w.length + minors.b.length;
    if (total <= 1) return true;
    return total === 2 && minors.w.length === 1 && minors.b.length === 1 &&
      minors.w[0][0] === 'b' && minors.b[0][0] === 'b' && minors.w[0][1] === minors.b[0][1];
  }

  const START_PIECES = (() => {
    const rows = ['rnbqkbnr', 'pppppppp', '8', '8', '8', '8', 'PPPPPPPP', 'RNBQKBNR'];
    const m = new Map();
    rows.forEach((row, i) => {
      const rank = 8 - i;
      for (let f = 0; f < 8; f++) {
        const ch = row[f];
        if (ch && ch !== '8') m.set(FILES[f] + rank, ch);
      }
    });
    return m;
  })();

  // Aplica um lance (uci) a um mapa de peças, incluindo roque, en passant e promoção.
  function applyMove(pieces, from, to, promo) {
    const m = new Map(pieces);
    const pc = m.get(from);
    if (!pc) return m;
    const type = pc.toLowerCase();
    m.delete(from);

    const fileFrom = FILES.indexOf(from[0]);
    const fileTo = FILES.indexOf(to[0]);
    const rankFrom = +from[1];

    if (type === 'p' && fileFrom !== fileTo && !pieces.get(to)) {
      m.delete(FILES[fileTo] + rankFrom); // en passant
    }
    if (type === 'k' && Math.abs(fileTo - fileFrom) === 2) {
      const rank = rankFrom;
      if (fileTo > fileFrom) { // roque pequeno
        const rook = m.get('h' + rank);
        if (rook) { m.delete('h' + rank); m.set('f' + rank, rook); }
      } else { // roque grande
        const rook = m.get('a' + rank);
        if (rook) { m.delete('a' + rank); m.set('d' + rank, rook); }
      }
    }
    const finalPiece = promo ? (isWhitePiece(pc) ? promo.toUpperCase() : promo.toLowerCase()) : pc;
    m.set(to, finalPiece);
    return m;
  }

  function changedSquares(prev, next) {
    const froms = [];
    const tos = [];
    const keys = new Set([...prev.keys(), ...next.keys()]);
    for (const k of keys) {
      const a = prev.get(k);
      const b = next.get(k);
      if (a === b) continue;
      if (a !== undefined) froms.push(k);
      if (b !== undefined) tos.push(k);
    }
    return { froms, tos };
  }

  function promoOptions(pc, to) {
    if (pc.toLowerCase() !== 'p') return [null];
    const lastRank = isWhitePiece(pc) ? '8' : '1';
    return to[1] === lastRank ? ['q', 'r', 'b', 'n'] : [null];
  }

  // Descobre quais lances (partindo do mapa anterior) reproduzem exatamente o mapa novo.
  function moveCandidates(prev, next) {
    const { froms, tos } = changedSquares(prev, next);
    const out = [];
    if (!froms.length || !tos.length) return out;
    for (const from of froms) {
      const pc = prev.get(from);
      if (!pc) continue;
      for (const to of tos) {
        if (from === to) continue;
        for (const promo of promoOptions(pc, to)) {
          if (mapEquals(applyMove(prev, from, to, promo), next)) {
            out.push({ from, to, promo, pc });
          }
        }
      }
    }
    return out;
  }

  function describeMove(pieces, cand) {
    const { from, to, promo, pc } = cand;
    const glyph = (isWhitePiece(pc) ? GLYPH_W : GLYPH_B)[pc.toLowerCase()];
    const name = t('piece.' + pc.toLowerCase());
    let text;
    const fileFrom = FILES.indexOf(from[0]);
    const fileTo = FILES.indexOf(to[0]);
    if (pc.toLowerCase() === 'k' && Math.abs(fileTo - fileFrom) === 2) {
      text = fileTo > fileFrom ? 'O-O' : 'O-O-O';
    } else {
      const capture = !!pieces.get(to) ||
        (pc.toLowerCase() === 'p' && fileFrom !== fileTo && !pieces.get(to));
      text = `${from}\u2192${to}${capture ? '\u00D7' : ''}${promo ? '=' + t('promo.' + promo) : ''}`;
    }
    return { glyph, name, text };
  }

  /* ------------------------------------------------------------------ *
   * Heurísticas dos estilos de jogo
   * ------------------------------------------------------------------ */

  const PIECE_VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  const VALUE_PT = { p: 'peão', n: 'cavalo', b: 'bispo', r: 'torre', q: 'dama', k: 'rei' };

  function chebyshev(a, b) {
    return Math.max(Math.abs(FILES.indexOf(a[0]) - FILES.indexOf(b[0])), Math.abs(+a[1] - +b[1]));
  }

  function kingZoneSquares(sq) {
    const f = FILES.indexOf(sq[0]);
    const r = +sq[1];
    const out = [];
    for (let df = -1; df <= 1; df++) {
      for (let dr = -1; dr <= 1; dr++) {
        const nf = f + df;
        const nr = r + dr;
        if (nf >= 0 && nf < 8 && nr >= 1 && nr <= 8) out.push(FILES[nf] + nr);
      }
    }
    return out;
  }

  // Casas atacadas por uma peça (raios e saltos, sem considerar cravadas).
  function attackSquares(map, sq) {
    const pc = map.get(sq);
    if (!pc) return [];
    const color = colorOf(pc);
    const type = pc.toLowerCase();
    const f = FILES.indexOf(sq[0]);
    const r = +sq[1];
    const out = [];
    const push = (nf, nr) => {
      if (nf >= 0 && nf < 8 && nr >= 1 && nr <= 8) out.push(FILES[nf] + nr);
    };

    if (type === 'p') {
      const dir = color === 'w' ? 1 : -1;
      push(f - 1, r + dir);
      push(f + 1, r + dir);
    } else if (type === 'n') {
      for (const [df, dr] of [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]]) {
        push(f + df, r + dr);
      }
    } else if (type === 'k') {
      for (const [df, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        push(f + df, r + dr);
      }
    } else {
      const rays = type === 'b' ? [[1, 1], [1, -1], [-1, 1], [-1, -1]]
        : type === 'r' ? [[1, 0], [-1, 0], [0, 1], [0, -1]]
        : [[1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]];
      for (const [df, dr] of rays) {
        let nf = f + df;
        let nr = r + dr;
        while (nf >= 0 && nf < 8 && nr >= 1 && nr <= 8) {
          out.push(FILES[nf] + nr);
          if (map.get(FILES[nf] + nr)) break;
          nf += df;
          nr += dr;
        }
      }
    }
    return out;
  }

  // A casa e defendida por um peao dessa cor? (peao ataca na diagonal, entao olhamos
  // as duas casas de tras da diagonal).
  function attackedByPawn(map, sq, color) {
    const dir = color === 'w' ? 1 : -1;
    const f = FILES.indexOf(sq[0]);
    const r = +sq[1];
    for (const df of [-1, 1]) {
      const nf = f + df;
      if (nf < 0 || nf >= 8) continue;
      const pc = map.get(FILES[nf] + (r - dir));
      if (pc === (color === 'w' ? 'P' : 'p')) return true;
    }
    return false;
  }

  // Indice de ataques da posicao, montado uma vez por mapa.
  // Sem ele, cada casa consultada varria as 32 pecas de novo (o caminho mais quente
  // do painel: xeque, peca pendurada, pressao e cobertura chamam isso dezenas de vezes).
  const attackIndexCache = new WeakMap();

  function attackIndex(map) {
    let idx = attackIndexCache.get(map);
    if (idx) return idx;
    const w = new Set();
    const b = new Set();
    for (const [from, pc] of map) {
      const set = colorOf(pc) === 'w' ? w : b;
      for (const t of attackSquares(map, from)) set.add(t);
    }
    idx = { w, b };
    attackIndexCache.set(map, idx);
    return idx;
  }

  function isAttacked(map, sq, byColor) {
    return attackIndex(map)[byColor].has(sq);
  }

  function findKing(map, color) {
    const target = color === 'w' ? 'K' : 'k';
    for (const [sq, pc] of map) if (pc === target) return sq;
    return null;
  }

  // Quantos quadrados ao redor do rei são cobertos pelas minhas peças (cobertura defensiva).
  function defensiveCoverage(map, color) {
    const king = findKing(map, color);
    if (!king) return 0;
    return kingZoneSquares(king).reduce((n, sq) => n + (isAttacked(map, sq, color) ? 1 : 0), 0);
  }

  // Peões do próprio lado na frente do rei (escudo).
  function pawnShield(map, kingSq, color) {
    const f = FILES.indexOf(kingSq[0]);
    const r = +kingSq[1];
    const dir = color === 'w' ? 1 : -1;
    let count = 0;
    for (let df = -1; df <= 1; df++) {
      const nf = f + df;
      const nr = r + dir;
      if (nf < 0 || nf >= 8 || nr < 1 || nr > 8) continue;
      if (map.get(FILES[nf] + nr) === (color === 'w' ? 'P' : 'p')) count++;
    }
    return count;
  }

  // wantPawns liga o calculo extra de peoes em perigo (so o estilo Cavalo usa).
  /* ------------------------------------------------------------------ *
   * Prender rainha: cerco a dama que o bot tira cedo
   * ------------------------------------------------------------------ */

  const QUEEN_DIRS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

  function squareAt(sq, df, dr) {
    const f = FILES.indexOf(sq[0]) + df;
    const r = (+sq[1]) + dr;
    if (f < 0 || f > 7 || r < 1 || r > 8) return null;
    return FILES[f] + r;
  }

  // Casas que a dama alcan\u00E7a, parando na primeira pe\u00E7a.
  function queenReach(map, sq) {
    const q = map.get(sq);
    if (!q) return [];
    const me = colorOf(q);
    const out = [];
    for (const [df, dr] of QUEEN_DIRS) {
      for (let n = 1; n < 8; n++) {
        const s = squareAt(sq, df * n, dr * n);
        if (!s) break;
        const p = map.get(s);
        if (p) {
          if (colorOf(p) !== me) out.push(s);
          break;
        }
        out.push(s);
      }
    }
    return out;
  }

  // Casas de fuga: as que a dama alcan\u00E7a sem estar sob ataque.
  function queenFreedom(map, sq) {
    const q = map.get(sq);
    if (!q) return 0;
    const foe = other(colorOf(q));
    return queenReach(map, sq).reduce((n, s) => n + (isAttacked(map, s, foe) ? 0 : 1), 0);
  }

  function enemyQueenSquare(map, me) {
    const q = me === 'w' ? 'q' : 'Q';
    for (const [s, p] of map) if (p === q) return s;
    return null;
  }

  // Dama do bot saiu cedo? Continua valendo enquanto ela estiver solta e ca\u00E7ada.
  function queenOutEarly(map, me) {
    if (!map) return null;
    const opp = other(me);
    const sq = enemyQueenSquare(map, me);
    if (!sq) return null;
    if (sq === (opp === 'w' ? 'd1' : 'd8')) return null;
    const hunted = isAttacked(map, sq, me) || queenFreedom(map, sq) <= 4;
    if (state.history.length > 24 && !hunted) return null;
    return sq;
  }

  // O que o lance faz com a dama inimiga: ataca, corta fuga e protege a pe\u00E7a.
  function queenTrap(map, uci, me) {
    if (!map || !uci) return null;
    const sq = enemyQueenSquare(map, me);
    if (!sq) return null;
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const pc = map.get(from);
    if (!pc || colorOf(pc) !== me) return null;
    const opp = other(me);
    const before = queenFreedom(map, sq);
    const afterMap = applyMove(map, from, to, uci[4] || null);
    const qpc = opp === 'w' ? 'Q' : 'q';
    if (afterMap.get(sq) !== qpc) {
      return { captures: true, before, after: 0, cut: before, attack: true, guarded: true, hanging: false };
    }
    const after = queenFreedom(afterMap, sq);
    const guarded = isAttacked(afterMap, to, me);
    return {
      captures: false,
      before,
      after,
      cut: before - after,
      attack: isAttacked(afterMap, sq, me),
      guarded,
      hanging: isAttacked(afterMap, to, opp) && !guarded
    };
  }

  function queenTrapScore(t) {
    if (!t) return -Infinity;
    if (t.captures) return 1000;
    let s = t.cut * 1.6 + (8 - t.after) * 0.5;
    if (t.attack) s += t.guarded ? 8 : 1.5;   // atacar sem se entregar
    if (t.hanging) s -= 7;                     // pe\u00E7a pendurada n\u00E3o vale
    return s;
  }

  function moveFeatures(map, uci, wantPawns) {
    if (!uci) return null;
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const pc = map.get(from);
    if (!pc) return null;
    const me = colorOf(pc);
    const opp = other(me);
    const target = map.get(to);
    const promo = uci[4] || null;
    const after = applyMove(map, from, to, promo);
    const oppKing = findKing(after, opp);
    const myKing = findKing(after, me);
    const gain = target ? PIECE_VALUE[target.toLowerCase()] : 0;
    const check = oppKing ? isAttacked(after, oppKing, me) : false;
    const hanging = isAttacked(after, to, opp) && !isAttacked(after, to, me);
    const pressure = oppKing
      ? kingZoneSquares(oppKing).reduce((n, sq) => n + (isAttacked(after, sq, me) ? 1 : 0), 0)
      : 0;
    const distBefore = oppKing ? chebyshev(from, oppKing) : 9;
    const distAfter = oppKing ? chebyshev(to, oppKing) : 9;
    const defenseDelta = myKing ? defensiveCoverage(after, me) - defensiveCoverage(map, me) : 0;

    const isKnight = pc.toLowerCase() === 'n';
    // garfo: cavalo recem-chegado atacando duas ou mais pecas (rei contando)
    let forkTargets = 0;
    let forkHasKing = false;
    if (isKnight) {
      for (const sq of attackSquares(after, to)) {
        const tp = after.get(sq);
        if (!tp || colorOf(tp) === me) continue;
        const t = tp.toLowerCase();
        if (t === 'k') { forkHasKing = true; forkTargets++; }
        else if (t !== 'p') forkTargets++;
      }
    }
    let pawnDangerDelta = 0;
    if (wantPawns) {
      const myPawn = me === 'w' ? 'P' : 'p';
      const inDanger = (m) => {
        let n = 0;
        for (const [sq, p] of m) {
          if (p !== myPawn) continue;
          if (isAttacked(m, sq, opp) && !isAttacked(m, sq, me)) n++;
        }
        return n;
      };
      pawnDangerDelta = inDanger(map) - inDanger(after);
    }

    return {
      uci,
      piece: pc,
      isKnight,
      promotion: promo,
      forkTargets,
      forkHasKing,
      pawnProtected: attackedByPawn(after, to, me),
      knightRim: isKnight && (to[0] === 'a' || to[0] === 'h' || to[1] === '1' || to[1] === '8'),
      pawnDangerDelta,
      captured: target ? target.toLowerCase() : null,
      isCapture: !!target && colorOf(target) === opp,
      captureValue: gain,
      check,
      hanging,
      pressure,
      advancing: distAfter < distBefore,
      shield: myKing ? pawnShield(after, myKing, me) : 0,
      defenseDelta,
      pawnNearOwnKing: pc.toLowerCase() === 'p' && myKing ? chebyshev(from, myKing) <= 2 : false,
      givesMaterial: gain,
      // Estilo Sacrifício: peça entregue de graça (casa atacada e sem defesa),
      // ou captura que entrega peça maior do que a tomada (Bxf7+, Txe6 etc.).
      sacValue: (!target && hanging) ? PIECE_VALUE[pc.toLowerCase()] : 0,
      isTrade: !!target && colorOf(target) === opp && isAttacked(after, to, opp),
      sacMaterial: ((!target && hanging) ||
        (!!target && colorOf(target) === opp && isAttacked(after, to, opp) && PIECE_VALUE[pc.toLowerCase()] > gain + 1)) &&
        PIECE_VALUE[pc.toLowerCase()] >= 3
    };
  }

  function styleScore(feats, style) {
    if (!feats) return -Infinity;
    if (style === 'aggressive') {
      return (feats.check ? 3 : 0) + feats.pressure * 0.8 + (feats.isCapture ? 1.2 : 0) +
        (feats.advancing ? 0.7 : 0) - (feats.hanging ? 0.5 : 0);
    }
    if (style === 'defensive') {
      return (feats.hanging ? -3 : 0) + feats.defenseDelta * 0.45 - (feats.pawnNearOwnKing ? 0.9 : 0) +
        (feats.isCapture ? 0.5 : 0) - (feats.advancing ? 0.2 : 0);
    }
    if (style === 'punisher') {
      return feats.captureValue * 3 + (feats.isCapture && feats.check ? 1.5 : 0) +
        (feats.pressure >= 3 ? 1 : 0) - (feats.hanging ? 1.2 : 0);
    }
    if (style === 'sacrifice') {
      let s = feats.check ? 3 : 0;
      s += feats.pressure * 0.9;
      if (feats.isCapture && feats.captureValue >= 3) s += 2;   // troca de peça grande
      if (feats.isTrade) s += 1.2;                              // aceita a troca
      if (feats.sacMaterial) {
        const near = feats.check || feats.pressure >= 2 || feats.advancing;
        s += near ? 3.5 + feats.sacValue * 0.6 : -2.5;          // só entrega perto do rei
      }
      s += feats.defenseDelta * 0.15;
      return s;
    }
    if (style === 'knight') {
      let s = 0;
      if (feats.promotion === 'n') s += 9;            // peao virou cavalo: o objetivo
      if (feats.isKnight) {
        s += 2.2;
        if (feats.check) s += 4.5;                    // xeque de cavalo
        if (feats.forkTargets >= 2) s += 3.4;          // garfo
        if (feats.forkHasKing && feats.forkTargets >= 2) s += 2;
        if (feats.pawnProtected) s += 1.6;             // cavalo coberto por peao
        if (feats.knightRim) s -= 1.4;                 // cavalo na borda nao faz nada
        if (feats.hanging) s -= 3.4;                   // nao entrega o cavalo
      }
      if (feats.piece.toLowerCase() === 'p') {
        if (feats.pawnProtected) s += 1.8;             // peao protegido caminha para promover
        if (feats.advancing) s += 0.8;
        if (feats.hanging) s -= 1.6;
      }
      s += feats.pawnDangerDelta * 0.9;                // salvar peao atacado e sem defesa
      return s;
    }
    return 0;
  }

  function describeStyleChoice(feats, isBest, style) {
    if (!feats) return null;
    if (style === 'knight') {
      const ktags = [];
      if (feats.promotion === 'n') ktags.push(t('why.promoted'));
      if (feats.isKnight && feats.check) ktags.push(t('why.kcheck'));
      else if (feats.check) ktags.push(t('why.check'));
      if (feats.forkTargets >= 2) ktags.push(t('why.fork'));
      if (feats.isKnight && feats.pawnProtected) ktags.push(t('why.kprot'));
      if (feats.piece.toLowerCase() === 'p' && feats.pawnProtected) ktags.push(t('why.pprot'));
      if (!ktags.length) ktags.push(feats.isKnight ? t('why.kactive') : (isBest ? t('why.best') : t('why.calm')));
      return ktags.slice(0, 2).join(' \u00B7 ');
    }
    if (style === 'sacrifice') {
      const stags = [];
      if (feats.sacMaterial) stags.push(t('why.sac'));
      if (feats.pressure >= 3) stags.push(t('why.matePush'));
      if (feats.check) stags.push(t('why.check'));
      if (feats.isTrade) stags.push(t('why.trade'));
      if (!stags.length) stags.push(isBest ? t('why.best') : t('why.calm'));
      return stags.slice(0, 2).join(' \u00B7 ');
    }
    const tags = [];
    if (feats.check) tags.push(t('why.check'));
    if (feats.captured) tags.push(t('why.wins', { piece: t('piece.' + feats.captured) }));
    if (feats.pressure >= 3) tags.push(t('why.pressure'));
    if (feats.hanging) tags.push(t('why.hanging'));
    if (feats.piece.toLowerCase() === 'k') tags.push(t('why.kingSafe'));
    if (!tags.length) {
      if (style === 'punisher') tags.push(t('why.nothing'));
      else if (style === 'defensive') tags.push(t('why.noRisk'));
      else tags.push(isBest ? t('why.best') : t('why.calm'));
    }
    return tags.slice(0, 2).join(' \u00B7 ');
  }

  // Posicao resultante de um lance do motor, para julgar empate antes de escolher.
  function positionAfterMove(pieces, uci, castling, counts) {
    if (!uci) return null;
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const pc = pieces.get(from);
    if (!pc) return null;
    const after = applyMove(pieces, from, to, uci[4] || null);
    const key = positionKey(mapToFen(after, other(colorOf(pc)),
      castlingAfter(castling, pc, from, to), epAfterMove(pc, from, to), 0, 1));
    return {
      key,
      rep: (counts.get(key) || 0) + 1,
      insufficient: insufficientMaterial(after),
      resets: pc.toLowerCase() === 'p' || !!pieces.get(to)
    };
  }

  // O bot repetindo: as duas ultimas jogadas dele foram o mesmo lance quieto.
  function repeatedOpponentMove() {
    const opp = other(state.turn);
    const mine = [];
    for (let i = state.history.length - 1; i >= 0 && mine.length < 2; i--) {
      if (state.history[i].mover === opp) mine.push(state.history[i]);
    }
    if (mine.length === 2 && mine[0].uci === mine[1].uci && mine[0].quiet && mine[1].quiet) return mine[0];
    return null;
  }

  // Situacao de empate da posicao atual, para o aviso do painel.
  function drawStatus() {
    if (!state.fen || !state.pieces) return null;
    const rep = repeatCounts().get(positionKey(state.fen)) || 1;
    const parts = [];
    const bot = repeatedOpponentMove();
    if (rep >= 3) parts.push(t('warn.rep3', { n: rep }));
    else if (rep === 2) parts.push(t('warn.rep2'));
    if (state.half >= 100) parts.push(t('warn.fifty'));
    else if (state.half >= 80) parts.push(t('warn.half', { n: state.half }));
    if (insufficientMaterial(state.pieces)) parts.push(t('warn.material'));
    if (bot && !parts.length) parts.push(t('warn.bot', { move: uciToPretty(bot.uci) }));
    if (!parts.length) return null;
    return { rep, half: state.half, bot: bot ? bot.uci : null, text: parts.join(' \u00B7 ') };
  }

  // Escolhe, entre os lances bons do motor, o que combina com o estilo pedido.
  // Com opts.avoidDraw, antes corta o que fecha empate (3a repeticao, material
  // insuficiente) e, se o relogio dos 50 lances esta no fim, prefere zerar.
  // Brilhante (!!) de verdade: entrega pelo menos um bispo/cavalo, o motor confirma
  // que o lance continua sendo o melhor (ou quase) e existe continuação concreta:
  // mate à vista, xeque ou pressão forte no rei. Sem isso é entrega à toa.
  function pickBrilliantSacrifice(pieces, candidates, topScore, winning) {
    if (!pieces || !candidates || !candidates.length) return null;
    const margin = winning ? 100 : 40;
    const myQueen = state.turn === 'w' ? 'Q' : 'q';
    let pick = null;
    let bestScore = -Infinity;
    for (const cand of candidates) {
      const uci = cand.move;
      if (!uci) continue;
      const mateNow = cand.mate != null && cand.mate > 0;
      const cp = scoreToCp(cand);
      if (!mateNow && cp < topScore - margin) continue;
      const f = moveFeatures(pieces, uci);
      if (!f || !f.sacMaterial) continue;
      if (!mateNow && !f.check && f.pressure < 2) continue;
      // não entrega a nossa dama de graça
      const afterMap = applyMove(pieces, uci.slice(0, 2), uci.slice(2, 4), uci[4] || null);
      let ourQueen = null;
      for (const [sq, pc] of afterMap) if (pc === myQueen) { ourQueen = sq; break; }
      if (ourQueen && isAttacked(afterMap, ourQueen, other(state.turn)) &&
          !isAttacked(afterMap, ourQueen, state.turn)) continue;
      // conta mais: mate, xeque, pressão no rei e tamanho da peça entregue
      const s = (mateNow ? 20 : 0) + (f.check ? 6 : 0) + f.pressure * 1.5 +
        f.sacValue * 2 - (cp < topScore ? 1.5 : 0);
      if (s > bestScore) { bestScore = s; pick = cand; }
    }
    return pick;
  }

  // Lances possiveis de uma cor (pseudo-legais: ainda podem deixar o rei em xeque).
  function pseudoMoves(pieces, color) {
    const out = [];
    for (const [from, pc] of pieces) {
      if (colorOf(pc) !== color) continue;
      const type = pc.toLowerCase();
      if (type === 'p') {
        const dir = color === 'w' ? 1 : -1;
        const one = squareAt(from, 0, dir);
        if (one && !pieces.get(one)) {
          for (const pr of promoOptions(pc, one)) out.push(from + one + (pr || ''));
          const two = squareAt(from, 0, dir * 2);
          if (+from[1] === (color === 'w' ? 2 : 7) && two && !pieces.get(two)) out.push(from + two);
        }
        for (const df of [-1, 1]) {
          const to = squareAt(from, df, dir);
          if (!to) continue;
          const t = pieces.get(to);
          if (t && colorOf(t) !== color && t.toLowerCase() !== 'k') {
            for (const pr of promoOptions(pc, to)) out.push(from + to + (pr || ''));
          }
        }
      } else {
        for (const to of attackSquares(pieces, from)) {
          const t = pieces.get(to);
          if (t && (colorOf(t) === color || t.toLowerCase() === 'k')) continue;
          out.push(from + to);
        }
      }
    }
    return out;
  }

  // Stalemate: com a posicao perdida, a dica entrega pecas de proposito e trava o
  // proprio rei. O alvo e ficar sem lance legal e sem estar em xeque. Conta mais:
  // menos casas de fuga para o nosso rei, pecas nossas penduradas (o adversario
  // captura) e trocas. `allow` vem do Evite empates: lance proibido e pulado.
  function pickStalemate(pieces, turn, allow) {
    const opp = other(turn);
    const myKingPiece = turn === 'w' ? 'K' : 'k';
    let pick = null;
    let pickScore = -Infinity;
    for (const uci of pseudoMoves(pieces, turn)) {
      if (allow && !allow(uci)) continue;
      const from = uci.slice(0, 2);
      const to = uci.slice(2, 4);
      const promo = uci[4] || null;
      const mover = pieces.get(from);
      if (!mover) continue;
      const target = pieces.get(to);
      const after = applyMove(pieces, from, to, promo);
      const myKing = findKing(after, turn);
      if (!myKing) continue;
      // lance ilegal: deixa o nosso rei em xeque
      if (isAttacked(after, myKing, opp)) continue;
      const oppKing = findKing(after, opp);
      const check = oppKing ? isAttacked(after, oppKing, turn) : false;
      // casas de fuga do nosso rei: quanto menos, mais perto do afogamento
      let escapes = 0;
      for (const sq of kingZoneSquares(myKing)) {
        const p = after.get(sq);
        if (p && colorOf(p) === turn) continue;
        if (!isAttacked(after, sq, opp)) escapes++;
      }
      // pecas nossas que o adversario pode capturar de graca
      let give = 0;
      for (const [sq, p] of after) {
        if (colorOf(p) !== turn || p === myKingPiece) continue;
        if (isAttacked(after, sq, opp) && !isAttacked(after, sq, turn)) give += PIECE_VALUE[p.toLowerCase()];
      }
      // troca: capturamos algo que o adversario pode recapturar
      const captured = !!target && colorOf(target) === opp;
      const trade = captured && isAttacked(after, to, opp) ? PIECE_VALUE[mover.toLowerCase()] : 0;
      const s = (8 - escapes) * 1.7 + Math.min(give, 12) * 1.35 + Math.min(trade, 9) * 1.1 +
        (check ? 0.6 : 0) - (mover.toLowerCase() === 'k' ? 0.8 : 0);
      if (s > pickScore) { pickScore = s; pick = uci; }
    }
    return pick;
  }

  // Posicao dificil (-3 a -4,5): complica e busca xeque, sem entregar peca grande.
  // So usa linhas que o motor aprova (ate 1,2 peao do melhor lance).
  function pickComplicate(pieces, candidates, topScore, allow) {
    let pick = null;
    let pickScore = -Infinity;
    for (const cand of candidates) {
      const uci = cand.move;
      if (!uci || (allow && !allow(uci))) continue;
      const cp = scoreToCp(cand);
      if (cp < topScore - 120) continue;
      const f = moveFeatures(pieces, uci);
      if (!f) continue;
      if (f.sacMaterial && f.sacValue >= 5) continue;
      if (f.hanging && PIECE_VALUE[f.piece.toLowerCase()] >= 5) continue;
      const s = (f.check ? 4 : 0) + f.pressure * 1.1 + (f.advancing ? 0.8 : 0) +
        (f.forkTargets ? 1.5 : 0) + (f.isCapture ? 0.8 : 0) + (f.sacMaterial ? 0.4 : 0) -
        (cp < topScore ? 0.5 : 0);
      if (s > pickScore) { pickScore = s; pick = uci; }
    }
    return pick;
  }

  function styleSuggestion(analysis, pieces, style, opts) {
    if (!analysis || !analysis.best) return null;
    const best = analysis.best;
    const candidates = (analysis.candidates && analysis.candidates.length > 1)
      ? analysis.candidates
      : [{ move: best, cp: analysis.cp, mate: analysis.mate }];
    const topScore = scoreToCp(candidates[0]);
    // ate 0,6 peao do melhor: estilo nao justifica jogar mal. O Cavalo, com vantagem
    // grande, ganha mais folga (3 peoes) para armar o mate sem risco real de perder.
    const cpMine = (state.turn === 'w' ? 1 : -1) * (analysis.cp == null ? 0 : analysis.cp);
    const mateMine = analysis.mate == null ? null : (state.turn === 'w' ? analysis.mate : -analysis.mate);
    const winning = (mateMine != null && mateMine > 0) || cpMine >= 400;
    const tol = style === 'knight' && winning ? 300
      : style === 'sacrifice' ? (winning ? 100 : 40)
      : 60;
    let pool = candidates.filter((c, i) => i === 0 || scoreToCp(c) >= topScore - tol);

    let drawNote = null;
    // Empate por repeticao nunca e resposta: mesmo com o botao desligado, o lance que
    // fecharia a terceira repeticao sai da dica. Era isso que fazia o bot "empatar
    // sozinho" — a sugestao devolvia a posicao repetida e o jogo empatava.
    const repNow = pieces ? (repeatCounts().get(positionKey(state.fen)) || 1) : 1;
    const autoDraw = !!pieces && (repNow >= 2 || !!repeatedOpponentMove());
    if (pieces && ((opts && opts.avoidDraw) || autoDraw)) {
      const counts = repeatCounts();
      const castling = opts.castling || state.castling;
      const meta = (uci) => positionAfterMove(pieces, uci, castling, counts);
      const poolSize = pool.length;
      // tira o que fecharia a 3a repeticao ou deixaria so material de empate
      const safe = pool.filter((c) => {
        const m = meta(c.move || best);
        return m && m.rep < 3 && !m.insufficient;
      });
      if (!safe.length) {
                  drawNote = t('why.noEscape');
      } else {
        pool = safe;
        const cut = safe.length < poolSize;
        if (cut) drawNote = t('why.leaves');
        const risky = cut ||
          (counts.get(positionKey(state.fen)) || 1) >= 2 ||
          state.half >= 80 || !!repeatedOpponentMove();
        if (risky) {
          // xadrez de salao resolve-se com progresso: peao ou captura zeram o relogio
          const progress = pool.filter((c) => {
            const m = meta(c.move || best);
            return m && m.resets;
          });
          if (progress.length && progress.length < pool.length) {
            pool = progress;
            drawNote = drawNote ? drawNote + ' \u00B7 ' + t('why.progress') : t('why.breakCycle');
          }
        }
      }
    }

    // Estilo Sacrif\u00EDcio: a dica vira o brilhante. Procura a entrega de pe\u00E7a que o
    // motor ainda aprova e que tem continua\u00E7\u00E3o concreta no rei. Se achar, a dica
    // \u00E9 s\u00F3 essa e a seta aponta o sacrif\u00EDcio. Se n\u00E3o achar, segue o melhor lance.
    let sacPick = null;
    if (style === 'sacrifice' && pieces) {
      const sac = pickBrilliantSacrifice(pieces, candidates, topScore, winning);
      if (sac && pool.includes(sac)) { pool = [sac]; sacPick = sac; }
    }

    const uciOf = (c) => (c && c.move) || best;
    const styleReasonFor = (uci) => (!pieces || style === 'balanced')
      ? null
      : describeStyleChoice(moveFeatures(pieces, uci, style === 'knight'), uci === best, style);
    const withNote = (note, extra) => note || extra || null;

    // Botao Stalemate: com a posicao ruim, a dica muda de objetivo.
    // -3 a -4,5: complica e busca xeque, sem entregar peca grande.
    // -5 ou pior (ou mate contra): entrega pecas e trava o rei para buscar o afogamento.
    // Se o estilo Sacrificio achou um brilhante, o estilo manda e o Stalemate nao
    // passa por cima. Evite empates tambem vale: o lance nao pode fechar a 3a
    // repeticao nem cair em material insuficiente.
    if (opts && opts.stalemate && pieces && !sacPick) {
      const lostNow = (mateMine != null && mateMine < 0) || cpMine <= -500;
      const hardNow = !lostNow && cpMine <= -250;
      if (lostNow || hardNow) {
        let allow = null;
        if (opts.avoidDraw || autoDraw) {
          const counts = repeatCounts();
          const castling = opts.castling || state.castling;
          allow = (uci) => {
            const m = positionAfterMove(pieces, uci, castling, counts);
            return !!m && m.rep < 3 && !m.insufficient;
          };
        }
        const move = lostNow ? pickStalemate(pieces, state.turn, allow)
          : pickComplicate(pieces, candidates, topScore, allow);
        if (move) {
          return {
            uci: move,
            reason: withNote(drawNote, lostNow ? t('why.stalemate') : t('why.complicate')),
            label: t('stale.label')
          };
        }
      }
    }

    // mate é nosso (mate negativo é mate contra nós: aí vale a dica normal)
    if (mateMine != null && mateMine > 0 && !drawNote && pool.some((c) => c === candidates[0])) {
      const knightMate = style === 'knight' && pieces &&
        (pieces.get(best.slice(0, 2)) || '').toLowerCase() === 'n';
      return { uci: best, reason: knightMate ? t('why.knightMate') : t('why.mate') };
    }

    // Forcar pegar rainha: captura a dama mesmo ignorando o ataque ao rei, mas sem pendurar peça nossa.
    if (opts && opts.forceQueen && pieces) {
      let pick = null; let pickScore = -Infinity;
      for (const cand of candidates) {
        const tinfo = queenTrap(pieces, cand.move || best, state.turn);
        if (!tinfo || !tinfo.captures) continue;
        if (tinfo.hanging) continue;
        // Nao pode dar a nossa rainha: apos o lance, nossa rainha nao pode ficar pendurada.
        const afterMap = applyMove(pieces, (cand.move || best).slice(0, 2), (cand.move || best).slice(2, 4), (cand.move || best)[4] || null);
        const myQueen = state.turn === 'w' ? 'Q' : 'q';
        let ourQueenSq = null;
        for (const [sq, pc] of afterMap) if (pc === myQueen) { ourQueenSq = sq; break; }
        if (ourQueenSq && isAttacked(afterMap, ourQueenSq, other(state.turn)) && !isAttacked(afterMap, ourQueenSq, state.turn)) continue;
        const sc = scoreToCp(cand);
        if (sc > pickScore) { pick = { cand, tinfo }; pickScore = sc; }
      }
      if (pick) {
        return {
          uci: pick.cand.move || best,
          reason: t('why.wins', { piece: t('piece.q') }),
          label: t('force.label')
        };
      }
    }

    // Bot\u00E3o Prender rainha: com a dama do bot fora de casa cedo, a dica cerca a dama.
    if (opts && opts.trapQueen && pieces && queenOutEarly(pieces, state.turn)) {
      let pick = null;
      let pickScore = -Infinity;
      for (const cand of pool) {
        const tinfo = queenTrap(pieces, cand.move || best, state.turn);
        if (!tinfo) continue;
        if (!tinfo.captures && !tinfo.attack && tinfo.cut <= 0) continue;
        const sc = queenTrapScore(tinfo);
        if (sc > pickScore) { pickScore = sc; pick = { cand, tinfo }; }
      }
      if (pick) {
        const tags = [];
        if (pick.tinfo.captures) tags.push(t('why.wins', { piece: t('piece.q') }));
        else {
          if (pick.tinfo.attack) tags.push(t('why.queenAtk'));
          if (pick.tinfo.cut > 0) tags.push(t('why.trap'));
        }
        return {
          uci: pick.cand.move || best,
          reason: withNote(drawNote, tags.slice(0, 2).join(' \u00B7 ')),
          label: t('trap.label')
        };
      }
    }

    if (!pieces || pool.length < 2) {
      const chosen = pool.some((c) => c === candidates[0]) ? best : uciOf(pool[0]);
      return {
        uci: chosen,
        reason: withNote(drawNote, styleReasonFor(chosen)),
        label: drawNote ? 'Anti-empate' : null
      };
    }
    let chosen = pool[0];
    let chosenScore = -Infinity;
    for (const cand of pool) {
      const feats = moveFeatures(pieces, cand.move, style === 'knight');
      if (!feats) continue;
      const score = styleScore(feats, style);
      if (score > chosenScore) { chosenScore = score; chosen = cand; }
    }
    const uci = uciOf(chosen);
    return {
      uci,
      reason: withNote(drawNote, styleReasonFor(uci)),
      label: drawNote ? 'Anti-empate' : null
    };
  }

  /* ------------------------------------------------------------------ *
   * Leitura do tabuleiro
   * ------------------------------------------------------------------ */

  function squareFromTransform(el) {
    const style = el.getAttribute('style') || '';
    let m = /translate\(\s*(-?[\d.]+)%\s*,\s*(-?[\d.]+)%/.exec(style);
    if (m) {
      const file = Math.round(parseFloat(m[1]) / 100) + 1;
      const rank = 8 - Math.round(parseFloat(m[2]) / 100);
      if (file >= 1 && file <= 8 && rank >= 1 && rank <= 8) return FILES[file - 1] + rank;
      return null;
    }
    m = /translate(?:3d)?\(\s*(-?[\d.]+)px\s*,\s*(-?[\d.]+)px/.exec(style);
    if (m) {
      const parent = el.parentElement;
      const size = parent ? parent.getBoundingClientRect().width / 8 : 0;
      if (size > 0) {
        const file = Math.round(parseFloat(m[1]) / size) + 1;
        const rank = 8 - Math.round(parseFloat(m[2]) / size);
        if (file >= 1 && file <= 8 && rank >= 1 && rank <= 8) return FILES[file - 1] + rank;
      }
    }
    return null;
  }

  // Compiladas uma vez: readPieces roda a cada 200 ms sobre 32 pecas.
  const PIECE_CLASS_RE = /(?:^|\s)([wb])([pnbrqk])(?:\s|$)/;
  const SQUARE_CLASS_RE = /square-(\d)(\d)/;

  function readPieces(root) {
    const map = new Map();
    const nodes = root.querySelectorAll('.piece');
    for (const el of nodes) {
      if (el.closest('.element-pool, .pool, [class*="promotion"], [class*="ghost"], [class*="dragging"]')) continue;
      const cls = el.getAttribute('class') || '';
      const pm = PIECE_CLASS_RE.exec(cls);
      if (!pm) continue;
      const sm = SQUARE_CLASS_RE.exec(cls);
      const sq = sm ? FILES[+sm[1] - 1] + sm[2] : squareFromTransform(el);
      if (!sq) continue;
      map.set(sq, pm[1] === 'w' ? pm[2].toUpperCase() : pm[2]);
    }
    return map;
  }

  function findBoard() {
    const selectors = ['.chess-board__board', 'wc-chessboard', 'chess-board', '#board', '.board'];
    for (const sel of selectors) {
      let nodes;
      try { nodes = document.querySelectorAll(sel); } catch (e) { continue; }
      for (const el of nodes) {
        if (el.querySelector('.piece')) return el;
      }
    }
    const first = document.querySelector('.piece');
    return first ? first.closest('.board, wc-chessboard, chess-board') || first.parentElement : null;
  }

  /* ------------------------------------------------------------------ *
   * Motor Stockfish (Worker via blob, sem depender do CSP do site)
   * ------------------------------------------------------------------ */

  // Busca o texto do motor ou os bytes do wasm (arquivo da extensao ou URL).
  function gmGet(url, asBuffer) {
    return fetch(url).then((r) => {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return asBuffer ? r.arrayBuffer() : r.text();
    });
  }

  // Base64 do wasm: os bytes precisam viajar dentro do blob porque um worker criado
  // com blob: URL nao consegue resolver o caminho relativo do .wasm.
  function toBase64(buf) {
    const bytes = new Uint8Array(buf);
    let out = '';
    for (let i = 0; i < bytes.length; i += 8192) {
      out += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
    }
    return btoa(out);
  }

  // Cada c\u00F3pia do motor usa o mesmo blob (sem baixar o wasm de novo).
  const blobUrlCache = new Map();

  // Ponte para o documento offscreen da extensao. A CSP da pagina do ChessKid
  // bloqueia new Worker(blob:...), entao o Stockfish roda no offscreen
  // (chrome-extension://) e as linhas UCI voltam por uma porta longa
  // (content <-> background <-> offscreen), pois sendMessage de pagina da
  // extensao nao e entregue a content scripts.
  const ENGINE_BRIDGE_PREFIX = 'e' + Math.random().toString(36).slice(2, 10) + '-';
  let engineSeq = 0;
  const engineBridges = new Map(); // id -> Engine
  const engineSpawnWaiters = new Map(); // id -> { resolve, reject }
  let enginePort = null;
  let enginePortDead = false;

  function sendRuntimeMessage(msg) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(msg, (res) => { void chrome.runtime.lastError; resolve(res || null); });
      } catch (e) { resolve(null); }
    });
  }
  function ensureOffscreenDoc() {
    return sendRuntimeMessage({ type: 'ensureOffscreen' });
  }
  function getEnginePort() {
    if (!EXT_API || !chrome.runtime.connect || enginePortDead) return null;
    if (enginePort) return enginePort;
    try {
      enginePort = chrome.runtime.connect({ name: 'cka-engine' });
    } catch (e) {
      enginePortDead = true;
      return null;
    }
    enginePort.onMessage.addListener((msg) => {
      if (!msg) return;
      if (msg.type === 'engineSpawnResult') {
        const waiter = engineSpawnWaiters.get(msg.id);
        if (waiter) {
          engineSpawnWaiters.delete(msg.id);
          if (msg.ok) waiter.resolve(true);
          else waiter.reject(new Error(msg.error || 'offscreen nao respondeu'));
        }
        return;
      }
      if (msg.type !== 'engineLine' && msg.type !== 'engineError') return;
      const eng = engineBridges.get(msg.id);
      if (!eng) return;
      if (msg.type === 'engineLine') {
        if (typeof msg.line === 'string' && msg.line) eng._onWorkerLine(msg.line);
      } else {
        eng.die(msg.message || 'erro no Stockfish');
      }
    });
    enginePort.onDisconnect.addListener(() => {
      enginePortDead = true;
      enginePort = null;
      for (const waiter of engineSpawnWaiters.values()) {
        waiter.reject(new Error('ponte do motor caiu'));
      }
      engineSpawnWaiters.clear();
    });
    return enginePort;
  }
  function enginePortPost(msg) {
    const port = getEnginePort();
    if (!port) return false;
    try { port.postMessage(msg); return true; } catch (e) { return false; }
  }

  class Engine {
    constructor() {
      this.worker = null;
      this.chain = Promise.resolve();
      this.onLine = null;
      this.onProbe = null;
      this.pendingReject = null;
      this.probePending = null;
      this.onDie = null;
      this.dead = false;
      this.ready = false;
      this.source = null;
      this.label = null;
      this.quickDepth = 6;
      this.engineId = null;
    }

    _onWorkerLine(line) {
      if (this.onProbe) this.onProbe(line);
      if (this.onLine) this.onLine(line);
    }

    post(cmd) {
      if (this.worker) this.worker.postMessage(cmd);
    }

    serialize(job) {
      const run = this.chain.then(job, job);
      this.chain = run.then(() => {}, () => {});
      return run;
    }

    async spawn(src) {
      if (EXT_API) {
        const port = getEnginePort();
        if (port) {
          try {
            await ensureOffscreenDoc();
            const id = ENGINE_BRIDGE_PREFIX + (++engineSeq);
            this.engineId = id;
            engineBridges.set(id, this);
            const spawned = new Promise((resolve, reject) => {
              engineSpawnWaiters.set(id, { resolve, reject });
              // Se o offscreen nao responder, nao trava a partida: cai pro local.
              setTimeout(() => {
                if (engineSpawnWaiters.delete(id)) reject(new Error('timeout do offscreen'));
              }, 30000);
            });
            if (!enginePortPost({ type: 'engineSpawn', id, src })) {
              engineSpawnWaiters.delete(id);
              throw new Error('ponte do motor indisponivel');
            }
            await spawned;
            const self = this;
            return {
              _remoteId: id,
              postMessage(cmd) { enginePortPost({ type: 'enginePost', id, cmd }); },
              terminate() {
                engineBridges.delete(id);
                if (self.engineId === id) self.engineId = null;
                enginePortPost({ type: 'engineTerminate', id });
              }
            };
          } catch (e) {
            if (this.engineId) engineBridges.delete(this.engineId);
            this.engineId = null;
            // cai para o caminho local abaixo se o offscreen falhar
          }
        }
      }
      return this._spawnLocal(src);
    }

    async _spawnLocal(src) {
      const srcKey = src.url || src.js || '';
      let workerUrl = blobUrlCache.get(srcKey);
      if (!workerUrl) {
        if (src.mode === 'hash') {
          // Stockfish 19 monta o caminho do wasm a partir do # do endere\u00E7o do worker.
          // Dentro de um blob o caminho relativo n\u00E3o existe, ent\u00E3o o wasm vai como
          // blob pr\u00F3prio no #. Foi o \u00FAnico jeito que funcionou nos testes.
          const [jsText, wasmBuf] = await Promise.all([gmGet(src.js, false), gmGet(src.wasm, true)]);
          const wasmUrl = URL.createObjectURL(new Blob([wasmBuf], { type: 'application/wasm' }));
          workerUrl = URL.createObjectURL(new Blob([jsText], { type: 'application/javascript' })) +
            '#' + encodeURIComponent(wasmUrl);
        } else {
          let blobSource;
          if (src.mode === 'import') {
            blobSource = `importScripts(${JSON.stringify(src.url)});`;
          } else if (src.mode === 'wasm') {
            const [jsText, wasmBuf] = await Promise.all([gmGet(src.js, false), gmGet(src.wasm, true)]);
            blobSource = 'self.Module = self.Module || {};' +
              'self.Module.wasmBinary = Uint8Array.from(atob("' + toBase64(wasmBuf) + '"),' +
              ' function (c) { return c.charCodeAt(0); });\n' + jsText;
          } else {
            blobSource = await gmGet(src.url, false);
          }
          workerUrl = URL.createObjectURL(new Blob([blobSource], { type: 'application/javascript' }));
        }
        blobUrlCache.set(srcKey, workerUrl);
      }
      const worker = new Worker(workerUrl);
      worker.onmessage = (e) => {
        const line = typeof e.data === 'string' ? e.data : (e.data && e.data.data) || '';
        if (typeof line !== 'string') return;
        this._onWorkerLine(line);
      };
      // Sem isto, um worker que morre no meio da partida deixa a analise pendurada
      // para sempre e o painel nunca mais mostra dica, seta nem nota nova.
      worker.onerror = (ev) => {
        this.die((ev && ev.message) || 'erro no Stockfish');
      };
      return worker;
    }

    waitFor(predicate, timeoutMs) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          if (this.onLine === handler) this.onLine = null;
          reject(new Error('timeout do motor'));
        }, timeoutMs);
        const handler = (line) => {
          if (!predicate(line)) return;
          clearTimeout(timer);
          if (this.onLine === handler) this.onLine = null;
          resolve(line);
        };
        this.onLine = handler;
      });
    }

    async init() {
      // Religar sempre de um estado limpo: sem worker antigo e sem analise pendente.
      const oldWorker = this.worker;
      const rejectPending = this.pendingReject;
      this.worker = null;
      this.onLine = null;
      this.onProbe = null;
      this.pendingReject = null;
      this.dead = false;
      if (rejectPending) rejectPending(new Error('motor reiniciado'));
      if (oldWorker) { try { oldWorker.terminate(); } catch (e) { /* noop */ } }
      let lastErr = null;
      for (const src of engineSources()) {
        try {
          const worker = await this.spawn(src);
          this.worker = worker;
          this.onLine = null;
          this.post('uci');
          await this.waitFor((l) => l.includes('uciok'), 8000);
          this.post('setoption name Contempt value 0');
          this.post('setoption name Hash value 32');
          this.post('isready');
          await this.waitFor((l) => l.includes('readyok'), 8000);
          this.ready = true;
          this.source = src.url || src.js || '';
          this.label = src.label || 'Stockfish';
          this.quickDepth = src.quickDepth || 6;
          return true;
        } catch (err) {
          lastErr = err;
          if (this.worker) { try { this.worker.terminate(); } catch (e) { /* noop */ } }
          this.worker = null;
          this.onLine = null;
        }
      }
      throw lastErr || new Error('Stockfish indisponível');
    }

    // Sonda barata de vida: 'isready' responde na hora, mesmo com busca em andamento.
    probe(timeoutMs) {
      if (!this.worker) return Promise.resolve(false);
      if (this.probePending) return this.probePending;
      const promise = new Promise((resolve) => {
        const timer = setTimeout(() => {
          if (this.onProbe === handler) this.onProbe = null;
          resolve(false);
        }, timeoutMs || 4000);
        const handler = (line) => {
          if (line.indexOf('readyok') === -1) return;
          clearTimeout(timer);
          if (this.onProbe === handler) this.onProbe = null;
          resolve(true);
        };
        this.onProbe = handler;
        this.post('isready');
      }).then((ok) => { this.probePending = null; return ok; });
      this.probePending = promise;
      return promise;
    }

    // Derruba o motor (travado ou morto) e avisa quem vai religar.
    die(reason) {
      if (this.dead) return;
      this.dead = true;
      this.ready = false;
      const rejectPending = this.pendingReject;
      this.pendingReject = null;
      this.onLine = null;
      this.onProbe = null;
      const oldWorker = this.worker;
      this.worker = null;
      if (oldWorker) { try { oldWorker.terminate(); } catch (e) { /* noop */ } }
      if (rejectPending) rejectPending(new Error(reason || 'motor parou'));
      if (this.onDie) this.onDie(reason || 'motor parou');
    }

    // multipv > 1 devolve várias linhas candidatas (usado pelos estilos de jogo).
    analyze(fen, depth, multipv) {
      return this.serialize(async () => {
        if (!this.ready || !this.worker) throw new Error('motor não iniciado');
        const lines = new Map();
        const finished = new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            if (this.onLine === handler) this.onLine = null;
            this.pendingReject = null;
            this.post('stop'); // nao deixa o motor buscando uma posicao abandonada
            reject(new Error('timeout na análise'));
          }, 25000);
          const handler = (line) => {
            if (line.startsWith('info') && line.includes(' score ')) {
              const m = /multipv (\d+)/.exec(line);
              lines.set(m ? +m[1] : 1, line);
            }
            if (line.startsWith('bestmove')) {
              clearTimeout(timer);
              if (this.onLine === handler) this.onLine = null;
              resolve(line.split(/\s+/)[1] || null);
            }
          };
          this.onLine = handler;
          this.pendingReject = (err) => {
            clearTimeout(timer);
            if (this.onLine === handler) this.onLine = null;
            reject(err);
          };
        });
        this.post('setoption name MultiPV value ' + (multipv || 1));
        this.post('position fen ' + fen);
        this.post('go depth ' + depth);
        const engineBest = await finished;
        this.pendingReject = null;

        const candidates = [...lines.entries()]
          .sort((a, b) => a[0] - b[0])
          .map(([, line]) => {
            const score = parseScore(line);
            const pv = / pv (\S+)/.exec(line);
            return { move: pv ? pv[1] : null, cp: score.cp, mate: score.mate };
          })
          .filter((c) => c.move && /^[a-h][1-8][a-h][1-8]/.test(c.move));

        const top = candidates[0] || { cp: null, mate: null, move: null };
        return {
          cp: top.cp,
          mate: top.mate,
          best: top.move || engineBest,
          depth,
          candidates
        };
      });
    }

    legalMoves(fen) {
      return this.serialize(async () => {
        if (!this.ready) throw new Error('motor não iniciado');
        const found = new Set();
        await new Promise((resolve) => {
          let idle = Date.now();
          let finished = false;
          const done = () => {
            if (finished) return;
            finished = true;
            clearInterval(iv);
            clearTimeout(timer);
            if (this.onLine === handler) this.onLine = null;
            resolve();
          };
          const handler = (line) => {
            const m = /^([a-h][1-8][a-h][1-8][qrbn]?):\s*(\d+)$/.exec(line.trim());
            if (m) { found.add(m[1]); idle = Date.now(); return; }
            if (/^Nodes searched/.test(line)) done();
          };
          const iv = setInterval(() => { if (Date.now() - idle > 350) done(); }, 120);
          const timer = setTimeout(done, 4000);
          this.onLine = handler;
          this.post('position fen ' + fen);
          this.post('go perft 1');
        });
        return [...found];
      });
    }
  }

  function parseScore(infoLine) {
    if (!infoLine) return { cp: null, mate: null };
    const m = /score (cp|mate) (-?\d+)/.exec(infoLine);
    if (!m) return { cp: null, mate: null };
    const value = parseInt(m[2], 10);
    return m[1] === 'mate' ? { cp: null, mate: value } : { cp: value, mate: null };
  }

  // Converte uma nota do motor (ponto de vista de quem joga) em centipeões.
  function scoreToCp(score) {
    if (!score) return 0;
    if (score.mate != null) return score.mate > 0 ? 10000 - score.mate * 10 : -10000 - score.mate * 10;
    return score.cp == null ? 0 : score.cp;
  }

  function winPercent(cp) {
    const capped = clamp(cp, -1000, 1000);
    return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * capped)) - 1);
  }

  function moveAccuracy(drop) {
    return clamp(103.1668 * Math.exp(-0.04354 * drop) - 3.1669, 0, 100);
  }

  // Faixas de queda em pontos de probabilidade de vitória (0 a 100), e não em centipeões.
  // Como a queda é medida em win%, o limite já se adapta à posição: perder 100cp com +8 de
  // vantagem vale muito menos do que perder 100cp numa posição equilibrada. Por isso faixas
  // fixas aqui são comparáveis entre partidas (é o mesmo critério usado pela Lichess, que
  // corta imprecisão/erro/erro grave em 10/20/30). Mantenha a tabela em ordem crescente.
  const GRADE_BANDS = [
    { max: 2, grade: 'excellent' },
    { max: 5, grade: 'good' },
    { max: 12, grade: 'inaccuracy' },
    { max: 22, grade: 'mistake' }
  ];

  // meta traz os casos especiais calculados em analyzeRecord:
  // brilliant (sacrif\u00EDcio correto), great (lance cr\u00EDtico), book (teoria), miss (chance perdida).
  function gradeFor(drop, isBest, meta) {
    const m = meta || {};
    if (m.brilliant) return 'brilliant';
    if (m.great) return 'great';
    if (m.book) return 'book';
    if (isBest) return 'best';
    if (m.miss) return 'miss';
    for (const band of GRADE_BANDS) if (drop < band.max) return band.grade;
    return 'blunder';
  }

  /* ------------------------------------------------------------------ *
   * Estado
   * ------------------------------------------------------------------ */

  const state = {
    pieces: null,
    turn: 'w',
    castling: { wK: false, wQ: false, bK: false, bQ: false },
    ep: '-',
    half: 0,
    full: 1,
    fen: null,
    history: [],
    positionKeys: [],
    boardEl: null,
    booted: false,
    paused: false,
    engineError: null
  };

  const engine = new Engine();

  // Motor travado ou morto nao pode mais deixar o painel mudo: derruba, avisa e religa.
  engine.onDie = () => {
    state.engineError = new Error('motor parou');
    render();
    scheduleRecovery();
  };

  /* ------------------------------------------------------------------ *
   * C\u00F3pias do motor (1 a 6 workers ao mesmo tempo)
   * ------------------------------------------------------------------ */

  const engines = [engine];
  const engineBusy = new Set();
  const engineWaiters = [];

  function copiesWanted() {
    return clamp(Math.round(settings.copies || 1), 1, 6);
  }

  function releaseEngine(eng) {
    engineBusy.delete(eng);
    const w = engineWaiters.shift();
    if (w) w();
  }

  // Espera uma c\u00F3pia livre. O timer da espera evita travar se todas morrerem.
  async function acquireEngine() {
    for (let tries = 0; tries < 400; tries++) {
      const free = engines.slice(0, copiesWanted()).find((e) => e && e.ready && !engineBusy.has(e));
      if (free) { engineBusy.add(free); return free; }
      await new Promise((resolve) => {
        engineWaiters.push(resolve);
        setTimeout(resolve, 150);
      });
    }
    throw new Error('nenhuma c\u00F3pia do motor livre');
  }

  // Liga as c\u00F3pias extras em segundo plano: a primeira j\u00E1 est\u00E1 no ar.
  async function ensureExtras() {
    for (let i = 1; i < copiesWanted(); i++) {
      const e = engines[i] || (engines[i] = new Engine());
      if (e.ready) continue;
      try {
        await e.init();
        e.onDie = () => { if (engines.indexOf(e) === i) engines[i] = null; };
        render();
      } catch (err) {
        engines[i] = null;
        break;
      }
    }
  }

  // Troca de motor: derruba todas as cópias e religa com o motor novo.
  async function restartEngines() {
    for (let i = 1; i < engines.length; i++) {
      const e = engines[i];
      if (!e) continue;
      e.onDie = null;
      e.die('motor trocado');
      engines[i] = null;
    }
    state.engineError = null;
    try {
      await engine.init();
      lastProbeAt = 0;
      render();
      ensureExtras();
      enqueueCurrent();
    } catch (err) {
      state.engineError = err;
      render();
      scheduleRecovery();
    }
  }

  function dropExtraEngines() {
    for (let i = copiesWanted(); i < engines.length; i++) {
      const e = engines[i];
      if (!e) continue;
      e.onDie = null;
      e.die('c\u00F3pia desligada');
      engines[i] = null;
    }
  }

  let recoveryTimer = 0;
  let recoveryTries = 0;

  function scheduleRecovery() {
    if (recoveryTimer) return;
    const delay = Math.min(20000, 1500 * Math.pow(2, recoveryTries));
    recoveryTries += 1;
    recoveryTimer = setTimeout(async () => {
      recoveryTimer = 0;
      try {
        await engine.init();
        state.engineError = null;
        recoveryTries = 0;
        lastProbeAt = 0;
        render();
        ensureExtras();
        enqueueCurrent();
        // notas que ficaram pela metade voltam para a fila
        for (const rec of state.history) {
          if (rec.status === 'done') continue;
          rec.status = 'pending';
          enqueue(() => analyzeRecord(rec));
        }
      } catch (err) {
        state.engineError = err;
        render();
        scheduleRecovery();
      }
    }, delay);
  }

  let lastProbeAt = 0;
  const evalCache = new Map();
  const cacheKey = (fen, depth) => fen + '|' + depth;

  // Leitura rapida: responde antes do refino, para o painel nao ficar mudo no
  // inicio da partida. Cada motor tem seu valor seguro: d12 no 19 lite (sai em
  // dezenas de ms) e d6 no 10.0.2, que e lento e nao aguenta d12 na mesma hora.
  function quickDepth() {
    const d = engine && engine.quickDepth ? engine.quickDepth : 6;
    return Math.max(2, Math.round(d));
  }
  // Cache de avaliacoes entre recarregamentos e partidas. Chaveada por FEN, entao
  // serve para qualquer partida futura que repita a mesma posicao.
  const EVAL_STORE_KEY = 'cka:evals:v1';
  const EVAL_STORE_MAX = 400;
  const EVAL_MEM_MAX = 900;
  let evalSaveTimer = 0;

  function loadEvalStore() {
    try {
      const raw = localStorage.getItem(EVAL_STORE_KEY);
      if (!raw) return;
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return;
      for (const item of arr) {
        if (!Array.isArray(item) || typeof item[0] !== 'string') continue;
        const v = item[1];
        if (!v || typeof v !== 'object' || !v.best) continue;
        evalCache.set(item[0], {
          cp: v.cp == null ? null : v.cp,
          mate: v.mate == null ? null : v.mate,
          best: v.best,
          depth: v.depth,
          candidates: Array.isArray(v.candidates) ? v.candidates : []
        });
      }
    } catch (e) { /* cache corrompido ou bloqueado: comeca limpo */ }
  }

  function saveEvalStore() {
    if (evalSaveTimer) return;
    evalSaveTimer = setTimeout(() => {
      evalSaveTimer = 0;
      const dump = (limit) => JSON.stringify([...evalCache.entries()].slice(-limit));
      try {
        localStorage.setItem(EVAL_STORE_KEY, dump(EVAL_STORE_MAX));
      } catch (err) {
        try { localStorage.setItem(EVAL_STORE_KEY, dump(Math.floor(EVAL_STORE_MAX / 2))); }
        catch (err2) { /* sem espaco: fica so na memoria */ }
      }
    }, 1200);
  }

  function trimEvalCache() {
    if (evalCache.size <= EVAL_MEM_MAX) return;
    for (const key of evalCache.keys()) {
      if (evalCache.size <= EVAL_MEM_MAX) break;
      evalCache.delete(key);
    }
  }

  // Duas pistas de trabalho: a dica (prioridade 0) fura a fila. Sem isso, uma nota
  // pesada em andamento (duas analises profundas por lance) deixava o painel sem
  // dica e sem seta por segundos, e o Reiniciar parecia nao fazer nada.
  const laneHigh = [];
  const laneLow = [];
  let laneRunning = 0;
  let currentQueued = false;

  // Uma tarefa por cópia do motor. Com 2 cópias, duas notas andam juntas.
  function runQueue() {
    const max = Math.max(1, copiesWanted());
    while (laneRunning < max) {
      const next = laneHigh.shift() || laneLow.shift();
      if (!next) break;
      laneRunning += 1;
      Promise.resolve()
        .then(next.job)
        .catch((err) => console.warn('[ChessKid Assistente]', err && err.message))
        .then(() => {
          next.resolve();
          laneRunning -= 1;
          runQueue();
        });
    }
  }

  function enqueue(job, priority, keep) {
    return new Promise((resolve) => {
      (priority === 0 ? laneHigh : laneLow).push({ job, resolve, keep: !!keep });
      runQueue();
    });
  }

  // Reiniciar ou partida nova: o que espera na fila e de uma partida que acabou.
  // Joga fora essas tarefas para o motor atender a posicao nova. A tarefa que ja
  // comecou termina. Tarefas marcadas com keep (decidir lance ambiguo) ficam.
  function clearQueue() {
    for (const list of [laneHigh, laneLow]) {
      const keep = list.filter((it) => it.keep);
      const drop = list.filter((it) => !it.keep);
      list.length = 0;
      for (const it of keep) list.push(it);
      for (const it of drop) it.resolve();
    }
    currentQueued = false;
  }

  // Um pedido de dica pendente por vez: lances rapidos nao empilham trabalho.
  function enqueueCurrent() {
    if (currentQueued) return;
    currentQueued = true;
    enqueue(() => { currentQueued = false; return analyzeCurrent(); }, 0);
  }

  const evalInflight = new Map();

  function getEval(fen, depth) {
    const key = cacheKey(fen, depth);
    if (evalCache.has(key)) return Promise.resolve(evalCache.get(key));
    if (evalInflight.has(key)) return evalInflight.get(key);
    const promise = (async () => {
      const eng = await acquireEngine();
      try {
        // 5 linhas candidatas: o estilo Sacrifício precisa ver mais lances para
        // achar a entrega brilhante que também é boa de motor.
        const result = await eng.analyze(fen, depth, 5);
        evalCache.set(key, result);
        trimEvalCache();
        saveEvalStore();
        render();
        return result;
      } catch (err) {
        // analise travada = motor possivelmente preso: derruba e deixa o supervisor religar
        if (err && /timeout/i.test(err.message)) eng.die('análise travada');
        throw err;
      } finally {
        releaseEngine(eng);
        evalInflight.delete(key);
      }
    })();
    evalInflight.set(key, promise);
    return promise;
  }

  /* ------------------------------------------------------------------ *
   * Sincronização e detecção de lances
   * ------------------------------------------------------------------ */

  function resetGame(map, isStart) {
    clearQueue();
    state.pieces = map;
    if (isStart) {
      state.turn = 'w';
      state.castling = { wK: true, wQ: true, bK: true, bQ: true };
      state.ep = '-';
      state.half = 0;
      state.full = 1;
      state.fen = START_FEN;
    } else {
      state.turn = 'w';
      state.castling = inferCastling(map);
      state.ep = '-';
      state.half = 0;
      state.full = 1;
      state.fen = mapToFen(map, state.turn, state.castling, '-', 0, 1);
    }
    state.history = [];
    state.positionKeys = [positionKey(state.fen)];
    render();
    if (!state.paused) enqueueCurrent();
  }

  // Cor de quem se moveu, quando dá para saber com segurança (peça que apareceu num
  // quadrado novo). Se as duas cores apareceram, houve mais de um lance: não arriscamos.
  function inferMoverFromChange(prev, next) {
    const colors = new Set();
    for (const [sq, pc] of next) {
      if (prev.get(sq) !== pc) colors.add(colorOf(pc));
    }
    return colors.size === 1 ? [...colors][0] : null;
  }

  // Casa de en passant quando o último lance percebido foi um avanço duplo de peão.
  function inferEpFromChange(prev, next) {
    for (const [to, pc] of next) {
      if (pc.toLowerCase() !== 'p' || prev.get(to) === pc) continue;
      const dir = colorOf(pc) === 'w' ? 1 : -1;
      const from = to[0] + (+to[1] - 2 * dir);
      if (prev.get(from) === pc) return to[0] + (+to[1] - dir);
    }
    return '-';
  }

  // O tabuleiro mudou sem que fosse possível identificar o lance (dois lances seguidos,
  // posição montada à mão, reinício). Reconstrói o estado preservando o que já sabemos:
  // direitos de roque rastreados, vez de quem se moveu e casa de en passant.
  function resync(map) {
    const prev = state.pieces;
    const mover = prev ? inferMoverFromChange(prev, map) : null;
    if (mover) state.turn = other(mover);
    state.pieces = map;
    state.castling = mergeCastling(state.castling, map);
    state.ep = prev ? inferEpFromChange(prev, map) : '-';
    state.half = 0;
    state.full = 1;
    state.fen = mapToFen(map, state.turn, state.castling, state.ep, state.half, state.full);
    state.history = [];
    state.positionKeys = [positionKey(state.fen)];
    render();
    enqueueCurrent();
  }

  // Refino em segundo plano: espera o jogador sossegar para nao gastar o motor
  // numa posicao que ja saiu da tela (o timer e trocado a cada lance novo).
  let refineTimer = 0;
  function scheduleRefine(fen, depth) {
    if (refineTimer) clearTimeout(refineTimer);
    refineTimer = setTimeout(() => {
      refineTimer = 0;
      if (state.fen !== fen || !engine.ready || state.paused) return;
      getEval(fen, depth).then(() => render()).catch(() => { /* enqueue ja avisa no console */ });
    }, 300);
  }

  function analyzeCurrent() {
    if (!state.fen || !engine.ready || state.paused) return;
    const fen = state.fen;
    const deep = settings.depth;
    const quick = Math.min(quickDepth(), deep);
    if (evalCache.has(cacheKey(fen, deep))) { render(); return; }
    // 1) leitura rasa: a dica e a seta aparecem em dezenas de ms
    const fast = quick < deep ? getEval(fen, quick).catch(() => null) : Promise.resolve(null);
    return fast.then(() => {
      render();
      // 2) refino para a profundidade escolhida, sem segurar a fila das notas
      scheduleRefine(fen, deep);
      return null;
    });
  }

  function snapshotState() {
    return {
      pieces: new Map(state.pieces),
      turn: state.turn,
      castling: { ...state.castling },
      ep: state.ep,
      half: state.half,
      full: state.full
    };
  }

  function finalizeMove(cand) {
    const pre = snapshotState();
    const mover = colorOf(cand.pc);
    if (mover !== pre.turn) pre.turn = mover;
    const fenBefore = mapToFen(pre.pieces, pre.turn, pre.castling, pre.ep, pre.half, pre.full);

    const nextMap = applyMove(pre.pieces, cand.from, cand.to, cand.promo);
    const castling = castlingAfter(pre.castling, cand.pc, cand.from, cand.to);
    const ep = epAfterMove(cand.pc, cand.from, cand.to);
    const capture = !!pre.pieces.get(cand.to) ||
      (cand.pc.toLowerCase() === 'p' && cand.from[0] !== cand.to[0] && !pre.pieces.get(cand.to));
    const resetsClock = cand.pc.toLowerCase() === 'p' || capture;
    const half = resetsClock ? 0 : pre.half + 1;
    const full = pre.turn === 'b' ? pre.full + 1 : pre.full;
    const fenAfter = mapToFen(nextMap, other(mover), castling, ep, half, full);

    const rec = {
      ply: state.history.length + 1,
      mover,
      quiet: !resetsClock,
      uci: cand.from + cand.to + (cand.promo || ''),
      desc: describeMove(pre.pieces, cand),
      fenBefore,
      fenAfter,
      pre,
      status: 'pending',
      grade: null,
      accuracy: null,
      cpLoss: null,
      drop: null,
      best: null
    };

    state.pieces = nextMap;
    state.turn = other(mover);
    state.castling = castling;
    state.ep = ep;
    state.half = half;
    state.full = full;
    state.fen = fenAfter;
    state.history.push(rec);
    if (!state.positionKeys.length) state.positionKeys.push(positionKey(fenBefore));
    state.positionKeys.push(positionKey(fenAfter));
    render();
    // Dica pronta primeiro (rasa), depois a nota do lance. Sem isso o painel
    // ficava mudo ate as duas analises profundas da nota terminarem.
    enqueueCurrent();
    enqueue(() => analyzeRecord(rec));
  }

  // Desfazer do site = voltar um lance (no maximo dois, se o poll perder um clique).
  // A janela e curta de proposito: um tabuleiro que repete um estado de 4 lances atras
  // e repeticao do bot, nao desfazer.
  function maybeTakeback(map) {
    for (let i = state.history.length - 1; i >= 0 && i >= state.history.length - 2; i--) {
      const rec = state.history[i];
      if (mapEquals(rec.pre.pieces, map)) {
        state.history = state.history.slice(0, i);
        state.positionKeys = state.positionKeys.slice(0, i + 1);
        state.pieces = rec.pre.pieces;
        state.turn = rec.pre.turn;
        state.castling = rec.pre.castling;
        state.ep = rec.pre.ep;
        state.half = rec.pre.half;
        state.full = rec.pre.full;
        state.fen = rec.fenBefore;
        render();
        return true;
      }
    }
    return false;
  }

  // Vários lances podem reproduzir o mesmo tabuleiro (ex.: captura de peça igual).
  // Nesse caso o Stockfish (perft 1) decide qual deles é legal.
  function resolveAmbiguous(cands) {
    const preferred = cands.find((c) => colorOf(c.pc) === state.turn) || cands[0];
    enqueue(async () => {
      let chosen = preferred;
      if (engine.ready) {
        try {
          const fenBefore = mapToFen(state.pieces, state.turn, state.castling, state.ep, state.half, state.full);
          const legal = new Set(await engine.legalMoves(fenBefore));
          const exact = cands.filter((c) => legal.has(c.from + c.to + (c.promo || '')));
          if (exact.length === 1) chosen = exact[0];
        } catch (e) { /* mantém a escolha geométrica */ }
      }
      finalizeMove(chosen);
    }, 1, true);
  }

  // Peca "na mao": o arrasto tira a peca do tabuleiro por um instante. Um tabuleiro
  // que perde exatamente uma peca e nao ganha nenhuma outra nao e lance nenhum. Sem
  // isso a leitura refazia a posicao com a peca faltando e a seta pulava de peca — e
  // ia para o lado do adversario quando a peca voltava para a mesma casa.
  function liftedPiece(prev, next) {
    if (!prev || !next || next.size !== prev.size - 1) return null;
    let missing = null;
    for (const [sq, pc] of prev) {
      if (next.get(sq) === pc) continue;
      if (missing) return null;
      missing = sq;
    }
    if (!missing) return null;
    for (const [sq, pc] of next) if (prev.get(sq) !== pc) return null;
    return missing;
  }

  function onBoardMap(map) {
    if (!state.booted || !state.pieces) {
      state.booted = true;
      resetGame(map, mapEquals(map, START_PIECES));
      return;
    }
    if (mapEquals(map, state.pieces)) return;
    if (liftedPiece(state.pieces, map)) return; // peca na mao: espera soltar
    if (maybeTakeback(map)) return;

    // O lance vem primeiro: voltar para a posição inicial também é um lance
    // (o bot repetindo um ciclo), e tratar isso como reinício apagaria o histórico.
    const cands = moveCandidates(state.pieces, map);
    if (cands.length === 1) {
      finalizeMove(cands[0]);
      return;
    }
    if (cands.length > 1) {
      resolveAmbiguous(cands);
      return;
    }

    if (mapEquals(map, START_PIECES)) {
      resetGame(map, true); // partida nova
      return;
    }
    resync(map); // posição montada à mão, lance duplo rápido ou tabuleiro limpo
  }

  /* ------------------------------------------------------------------ *
   * Análise / classificação
   * ------------------------------------------------------------------ */

  // Brilhante: entrega de material que continua boa. Sai de analyzeRecord para a
  // regra poder ser testada sozinha.
  function isBrilliant(feat, drop, isBest, cpAfter, mateBefore) {
    if (!feat) return false;
    const myValue = PIECE_VALUE[(feat.piece || 'p').toLowerCase()] || 0;
    // entrega material: peca em casa atacada e sem defesa, ou troca que perde material
    const gaveMaterial = feat.sacValue >= 3 ||
      (feat.isTrade && feat.captureValue + 1 < myValue);
    if (!gaveMaterial || drop > 6 || cpAfter <= -80) return false;
    if (feat.check || feat.pressure >= 2) return true;
    if (mateBefore != null && mateBefore > 0) return true;
    // Entrega forte com pressao 1 no rei: vale quando e o melhor lance (ou perde
    // quase nada) e a vantagem segue clara depois da entrega.
    return feat.pressure >= 1 && (isBest || drop <= 2) && cpAfter >= 80;
  }

  async function analyzeRecord(rec) {
    if (!engine.ready || state.paused) { rec.status = 'skipped'; return; }
    try {
      const depth = settings.depth;
      const before = await getEval(rec.fenBefore, depth);
      const after = await getEval(rec.fenAfter, depth);
      if (!before || !after) { rec.status = 'skipped'; render(); return; }

      // a nota do motor é sempre do ponto de vista de quem joga na FEN
      const cpBefore = scoreToCp(before);
      const cpAfter = -scoreToCp(after);
      const isBest = before.best && rec.uci === before.best;

      const drop = Math.max(0, winPercent(cpBefore) - winPercent(cpAfter));
      rec.status = 'done';
      rec.best = before.best;
      rec.drop = isBest ? 0 : drop;
      rec.cpLoss = isBest ? 0 : cpBefore - cpAfter;
      rec.accuracy = isBest ? 100 : moveAccuracy(rec.drop);
      const board = fenToMap(rec.fenBefore);
      const feat = board ? moveFeatures(board, rec.uci) : null;
      const bestFeat = board && before.best ? moveFeatures(board, before.best) : null;
      const brilliant = isBrilliant(feat, rec.drop, isBest, cpAfter, before.mate);
      const secondBest = (before.candidates && before.candidates[1]) ? scoreToCp(before.candidates[1]) : null;
      const great = isBest && !brilliant &&
        ((before.mate != null && before.mate > 0) ||
         (secondBest != null && secondBest <= scoreToCp(before) - 150));
      const book = !brilliant && !great && rec.ply <= 8 && BOOK_MOVES.has(rec.uci);
      const miss = !isBest && !brilliant && rec.drop >= 12 && !!bestFeat &&
        ((before.mate != null && before.mate > 0) ||
         (bestFeat.isCapture && bestFeat.captureValue >= 3 && !bestFeat.hanging));
      rec.grade = gradeFor(rec.drop, isBest, { brilliant, great, book, miss });
      render();
    } catch (err) {
      rec.status = 'error';
      render();
    }
  }

  function reanalyzeAll() {
    if (!state.history.length) { analyzeCurrent(); return; }
    for (const rec of state.history) {
      rec.status = 'pending';
      rec.grade = null;
      rec.accuracy = null;
    }
    render();
    const snapshot = [...state.history];
    for (const rec of snapshot) enqueue(() => analyzeRecord(rec));
  }

  function computeStats() {
    const make = () => {
      const o = { n: 0, accSum: 0 };
      for (const k of Object.keys(GRADES)) o[k] = 0;
      return o;
    };
    const s = { w: make(), b: make() };
    for (const rec of state.history) {
      if (rec.status !== 'done' || rec.grade == null) continue;
      const box = s[rec.mover];
      box.n += 1;
      box.accSum += rec.accuracy;
      box[rec.grade] += 1;
    }
    for (const side of ['w', 'b']) {
      const box = s[side];
      box.accuracy = box.n ? box.accSum / box.n : null;
      const sumOf = (pts) => Object.keys(GRADES).reduce((n, k) => n + (GRADES[k].pts === pts ? box[k] : 0), 0);
      box.hits = sumOf('acerto');
      box.misses = sumOf('erro');
    }
    return s;
  }

  function evalForDisplay() {
    if (!state.fen) return null;
    const deep = settings.depth;
    const quick = Math.min(quickDepth(), deep);
    let res = evalCache.get(cacheKey(state.fen, deep));
    let isQuick = false;
    if (!res && quick < deep) {
      res = evalCache.get(cacheKey(state.fen, quick));
      isQuick = !!res;
    }
    if (!res) return null;
    const cp = scoreToCp(res); // ponto de vista de quem joga
    const whiteCp = state.turn === 'w' ? cp : -cp;
    return {
      cp: whiteCp,
      mate: res.mate == null ? null : (state.turn === 'w' ? res.mate : -res.mate),
      best: res.best,
      candidates: res.candidates || [],
      quick: isQuick,
      shownDepth: isQuick ? quick : deep
    };
  }

  /* ------------------------------------------------------------------ *
   * Interface
   * ------------------------------------------------------------------ */

  const CSS = `
#cka-panel {
  position: fixed; right: 18px; bottom: 18px; width: 316px; z-index: 2147483000;
  background: #0b0e13; color: #f1f5f9; border: 1px solid rgba(255,255,255,.10); border-radius: 14px;
  font-family: ui-sans-serif, system-ui, "Segoe UI", Roboto, Arial, sans-serif;
  font-size: 12px; line-height: 1.4; box-shadow: 0 18px 44px rgba(0,0,0,.55);
  overflow: hidden; box-sizing: border-box; text-align: left; -webkit-font-smoothing: antialiased;
  color-scheme: dark;
}
#cka-panel * { box-sizing: border-box; font-family: inherit; }
#cka-panel .cka-head {
  display: flex; align-items: center; gap: 8px; padding: 9px 11px; cursor: move;
  border-bottom: 1px solid rgba(255,255,255,.07);
}
#cka-panel .cka-dot {
  width: 7px; height: 7px; border-radius: 50%; flex: 0 0 auto;
  background: #f59e0b; box-shadow: 0 0 0 3px rgba(245,158,11,.16);
}
#cka-panel .cka-title { font-weight: 650; font-size: 12px; letter-spacing: .1px; white-space: nowrap; }
#cka-panel .cka-sub { color: #8b96a7; font-weight: 500; }
#cka-panel .cka-status { margin-left: auto; font-size: 10px; color: #8b96a7; white-space: nowrap; }
#cka-panel .cka-iconbtn {
  border: 0; background: transparent; color: #8b96a7; border-radius: 6px;
  width: 20px; height: 20px; line-height: 1; cursor: pointer; font-size: 14px; padding: 0;
}
#cka-panel .cka-iconbtn:hover { background: rgba(255,255,255,.09); color: #fff; }
#cka-panel #cka-lang {
  width: auto; padding: 0 4px; font-size: 9.5px; font-weight: 800; letter-spacing: .4px; color: #8b96a7;
}
#cka-panel #cka-lang:hover { color: #fff; }
#cka-panel .cka-body { padding: 11px; display: block; position: relative; }
#cka-panel.cka-min .cka-body { display: none; }
#cka-panel .cka-evalrow { display: flex; align-items: center; gap: 10px; margin-bottom: 9px; }
#cka-panel .cka-evalbar {
  position: relative; flex: 1; height: 6px; background: #232a33; border-radius: 3px; overflow: hidden;
}
#cka-panel .cka-evalbar::after {
  content: ""; position: absolute; left: 50%; top: 0; bottom: 0; width: 1px; background: rgba(255,255,255,.22);
}
#cka-panel #cka-evalfill {
  position: absolute; left: 0; top: 0; bottom: 0; width: 50%;
  background: #f8fafc; transition: width .22s ease;
}
#cka-panel #cka-evalnum { font-variant-numeric: tabular-nums; font-weight: 700; font-size: 12.5px; min-width: 46px; text-align: right; }
#cka-panel .cka-hint { margin-bottom: 9px; color: #8b96a7; font-size: 11px; min-height: 16px; }
#cka-panel .cka-hint b { color: #fff; }
#cka-panel .cka-why { color: #6d7a8c; font-size: 10px; }
#cka-panel .cka-drawbtn {
  display: flex; align-items: center; gap: 7px; width: 100%; margin: 0 0 9px;
  background: #0f1319; border: 1px solid rgba(255,255,255,.07); border-radius: 8px;
  padding: 5px 9px; color: #8b96a7; font-size: 11px; font-weight: 700; cursor: pointer; text-align: left;
}
#cka-panel .cka-drawbtn:hover { border-color: rgba(251,191,36,.45); color: #fff; }
#cka-panel .cka-drawdot { width: 7px; height: 7px; border-radius: 50%; background: #2b333f; flex: 0 0 auto; }
#cka-panel .cka-drawbtn.is-risk:not(.is-on) { border-color: rgba(251,191,36,.32); color: #c3ccd9; }
#cka-panel .cka-drawbtn.is-risk:not(.is-on) .cka-drawdot { background: #fbbf24; }
#cka-panel .cka-drawbtn.is-on { border-color: #fbbf24; background: rgba(251,191,36,.09); color: #fbbf24; }
#cka-panel .cka-drawbtn.is-on .cka-drawdot { background: #fbbf24; box-shadow: 0 0 0 3px rgba(251,191,36,.14); }
#cka-panel .cka-drawbtn.is-stale { border-color: #22d3ee; background: rgba(34,211,238,.09); color: #22d3ee; }
#cka-panel .cka-drawbtn.is-stale .cka-drawdot { background: #22d3ee; box-shadow: 0 0 0 3px rgba(34,211,238,.14); }
#cka-panel .cka-drawbtn.is-force { border-color: #ef4444; background: rgba(239,68,68,.09); color: #ef4444; }
#cka-panel .cka-drawbtn.is-force .cka-drawdot { background: #ef4444; box-shadow: 0 0 0 3px rgba(239,68,68,.16); }
#cka-panel .cka-drawbtn.is-force:hover { border-color: #f87171; color: #fca5a5; }
#cka-panel .cka-drawtag { margin-left: auto; font-size: 9px; letter-spacing: .5px; text-transform: uppercase; color: #fbbf24; }
#cka-panel .cka-drawtag:empty { display: none; }
#cka-panel .cka-drawwarn {
  margin: -3px 0 9px; padding: 6px 8px; border-radius: 7px;
  background: rgba(251,191,36,.10); border: 1px solid rgba(251,191,36,.26);
  color: #fbbf24; font-size: 10px; line-height: 1.35;
}
#cka-panel .cka-drawwarn[hidden] { display: none; }
#cka-panel .cka-tabs { display: flex; gap: 4px; margin-bottom: 9px; background: #0f1319; padding: 3px; border-radius: 8px; }
#cka-panel .cka-tab {
  flex: 1; border: 0; background: transparent; color: #8b96a7; font-size: 11px;
  font-weight: 700; padding: 5px 8px; border-radius: 6px; cursor: pointer;
}
#cka-panel .cka-tab:hover { color: #fff; }
#cka-panel .cka-tab.is-active { background: #1b232e; color: #fff; }
#cka-panel .cka-tabs #cka-gear {
  flex: 0 0 auto; width: 26px; padding: 5px 0; font-size: 12px;
  border-left: 1px solid rgba(255,255,255,.08); border-radius: 0 6px 6px 0;
}
#cka-panel .cka-tabs #cka-gear:hover { color: #fff; background: rgba(255,255,255,.06); }
#cka-panel .cka-tabs #cka-gear.is-on { color: #22d3ee; background: rgba(34,211,238,.12); }
#cka-panel .cka-set {
  padding: 2px; border-radius: 8px;
  background: transparent; display: flex; flex-direction: column; gap: 9px;
}
#cka-panel .cka-set[hidden] { display: none; }
#cka-panel .cka-body.cka-set-open > *:not(.cka-set) { display: none; }
#cka-panel .cka-set-head { display: flex; align-items: center; gap: 8px; }
#cka-panel .cka-set-title { font-size: 12px; font-weight: 700; }
#cka-panel .cka-set-x {
  margin-left: auto; width: 20px; height: 20px; padding: 0; border-radius: 6px; cursor: pointer;
  border: 1px solid rgba(255,255,255,.12); background: transparent; color: #8b96a7;
  font-size: 13px; line-height: 1;
}
#cka-panel .cka-set-x:hover { color: #fff; border-color: rgba(255,255,255,.3); }
#cka-panel .cka-set-label {
  font-size: 9.5px; letter-spacing: .6px; text-transform: uppercase; color: #6d7a8c; font-weight: 700;
}
#cka-panel .cka-langs { display: grid; grid-template-columns: 1fr 1fr; gap: 5px; }
#cka-panel .cka-langbtn {
  display: flex; align-items: center; gap: 6px; text-align: left; cursor: pointer;
  background: #0f1319; border: 1px solid rgba(255,255,255,.08); border-radius: 7px;
  color: #c3ccd9; font-size: 11px; font-weight: 650; padding: 5px 7px;
}
#cka-panel .cka-langbtn:hover { color: #fff; border-color: rgba(255,255,255,.22); }
#cka-panel .cka-langbtn.is-active { border-color: #22d3ee; color: #fff; background: rgba(34,211,238,.10); }
#cka-panel .cka-flag {
  width: 19px; height: 13px; flex: 0 0 auto; overflow: hidden; border-radius: 2px;
  box-shadow: 0 0 0 1px rgba(255,255,255,.2), 0 1px 3px rgba(0,0,0,.45);
}
#cka-panel .cka-flag svg { display: block; width: 100%; height: 100%; }
#cka-panel .cka-set-foot { margin-top: 2px; font-size: 10px; color: #6d7a8c; }
#cka-panel .cka-copies { display: flex; gap: 6px; }
#cka-panel .cka-copy {
  flex: 1; background: #0f1319; border: 1px solid rgba(255,255,255,.08); border-radius: 8px;
  color: #c3ccd9; font-size: 11px; font-weight: 800; padding: 5px 0; cursor: pointer;
}
#cka-panel .cka-copy:hover { color: #fff; border-color: rgba(255,255,255,.22); }
#cka-panel .cka-copy.is-on { border-color: #22d3ee; color: #22d3ee; background: rgba(34,211,238,.08); }
#cka-panel .cka-copy.is-auto { border-color: rgba(251,191,36,.45); color: #fbbf24; }
#cka-panel .cka-copy.is-auto.is-on { border-color: #fbbf24; color: #fbbf24; background: rgba(251,191,36,.12); }
#cka-panel .cka-copy.is-danger { border-color: rgba(239,68,68,.45); color: #f87171; }
#cka-panel .cka-copy.is-danger.is-on { border-color: #ef4444; color: #ef4444; background: rgba(239,68,68,.12); }
#cka-panel .cka-set-warn { font-size: 9.5px; color: #7c8598; line-height: 1.35; margin-top: -4px; }
#cka-panel .cka-set-warn[hidden] { display: none; }
#cka-panel .cka-set-warn.is-auto { color: #fbbf24; background: rgba(251,191,36,.08); border: 1px solid rgba(251,191,36,.28); border-radius: 7px; padding: 5px 7px; }
#cka-panel .cka-set-warn.is-danger { color: #fca5a5; background: rgba(239,68,68,.09); border: 1px solid rgba(239,68,68,.34); border-radius: 7px; padding: 5px 7px; }
#cka-panel .cka-url {
  width: 100%; box-sizing: border-box; margin: 0 0 6px; padding: 6px 8px;
  border-radius: 7px; border: 1px solid rgba(255,255,255,.10);
  background: #0f1319; color: #e8eef7; font-size: 10.5px; outline: none;
}
#cka-panel .cka-url:focus { border-color: rgba(34,211,238,.55); }
#cka-panel .cka-url[readonly] { color: #6b7484; background: #0b0e13; border-color: rgba(255,255,255,.06); cursor: not-allowed; }
#cka-panel .cka-url[readonly]:focus { border-color: rgba(255,255,255,.06); }
#cka-panel .cka-url::placeholder { color: #5b6678; }
#cka-panel #cka-set-main { display: flex; flex-direction: column; gap: 9px; }
#cka-panel #cka-set-main[hidden] { display: none; }
#cka-panel .cka-logbtn {
  display: flex; align-items: center; gap: 8px; width: 100%; cursor: pointer; text-align: left;
  background: #0f1319; border: 1px solid rgba(255,255,255,.08); border-radius: 8px;
  padding: 6px 9px; color: #c3ccd9; font-size: 11px; font-weight: 700;
}
#cka-panel .cka-logbtn:hover { color: #fff; border-color: rgba(255,255,255,.22); }
#cka-panel .cka-logcur { margin-left: auto; font-size: 10px; font-weight: 600; color: #6d7a8c; }
#cka-panel .cka-logchev { font-size: 13px; line-height: 1; color: #22d3ee; }
#cka-panel #cka-set-log { display: flex; flex-direction: column; gap: 8px; }
#cka-panel #cka-set-log[hidden] { display: none; }
#cka-panel .cka-set-log {
  display: flex; flex-direction: column; gap: 8px; max-height: 300px; overflow-y: auto;
  padding-right: 3px; scrollbar-width: thin; scrollbar-color: #2b333f transparent;
}
#cka-panel .cka-logitem { border-left: 2px solid rgba(34,211,238,.28); padding-left: 8px; }
#cka-panel .cka-logver { font-size: 10.5px; font-weight: 800; letter-spacing: .3px; color: #22d3ee; }
#cka-panel .cka-log-here {
  margin-left: 5px; font-size: 8.5px; letter-spacing: .5px; text-transform: uppercase;
  color: #34d399; font-weight: 800;
}
#cka-panel .cka-logitem ul { margin: 3px 0 0; padding-left: 13px; color: #c3ccd9; font-size: 10.5px; line-height: 1.45; }
#cka-panel .cka-logitem li { margin: 1px 0; }
#cka-panel .cka-set-x.cka-back { margin-left: 0; }
#cka-panel .cka-pane[hidden] { display: none; }
#cka-panel .cka-styles {
  display: flex; flex-direction: column; gap: 5px; max-height: 296px; overflow-y: auto;
  scrollbar-width: thin; scrollbar-color: #2b333f transparent; padding-right: 2px;
}
#cka-panel .cka-styles::-webkit-scrollbar { width: 7px; }
#cka-panel .cka-styles::-webkit-scrollbar-thumb { background: #2b333f; border-radius: 99px; }
#cka-panel .cka-styles::-webkit-scrollbar-track { background: transparent; }
#cka-panel .cka-style {
  display: flex; flex-direction: column; gap: 2px; text-align: left; cursor: pointer;
  background: #0f1319; border: 1px solid rgba(255,255,255,.07); border-radius: 9px;
  padding: 7px 10px; color: #c3ccd9;
}
#cka-panel .cka-style:hover { border-color: rgba(34,211,238,.45); }
#cka-panel .cka-style.is-active { border-color: #22d3ee; background: rgba(34,211,238,.08); }
#cka-panel .cka-style-name { font-size: 11.5px; font-weight: 800; color: #fff; }
#cka-panel .cka-style.is-active .cka-style-name { color: #22d3ee; }
#cka-panel .cka-style-desc { font-size: 10.5px; color: #8b96a7; line-height: 1.35; }
#cka-panel .cka-style-note { margin-top: 8px; font-size: 10px; color: #5f6a7a; line-height: 1.35; }
#cka-panel .cka-tablewrap { max-height: 200px; overflow-y: auto; border-radius: 9px; background: #0f1319; scrollbar-width: thin; scrollbar-color: #2b333f transparent; }
#cka-panel .cka-tablewrap::-webkit-scrollbar { width: 7px; }
#cka-panel .cka-tablewrap::-webkit-scrollbar-thumb { background: #2b333f; border-radius: 99px; }
#cka-panel .cka-tablewrap::-webkit-scrollbar-track { background: transparent; }
#cka-panel table { width: 100%; border-collapse: collapse; }
#cka-panel th {
  position: sticky; top: 0; background: #0f1319; color: #7b8698; font-size: 9px;
  text-transform: uppercase; letter-spacing: .8px; font-weight: 700; padding: 6px 8px; text-align: left;
}
#cka-panel td { padding: 4px 8px; border-top: 1px solid rgba(255,255,255,.055); font-variant-numeric: tabular-nums; color: #c3ccd9; }
#cka-panel th:last-child, #cka-panel td:last-child { text-align: right; padding-right: 10px; }
#cka-panel tr.cka-w td:first-child { color: #f1f5f9; }
#cka-panel tr.cka-b td:first-child { color: #7b8698; }
#cka-panel .cka-mv { color: #fff; white-space: nowrap; }
#cka-panel .cka-chip {
  display: inline-block; font-size: 9.5px; font-weight: 800; letter-spacing: .3px;
  text-transform: uppercase; padding: 2px 6px; border-radius: 5px; white-space: nowrap;
}
#cka-panel .cka-brilliant { background: #38bdf8; color: #062133; }
#cka-panel .cka-great { background: #60a5fa; color: #061a33; }
#cka-panel .cka-book { background: #c8a97e; color: #241a0d; }
#cka-panel .cka-best { background: #22d3ee; color: #04222b; }
#cka-panel .cka-excellent { background: #34d399; color: #04251b; }
#cka-panel .cka-good { background: #bef264; color: #1c2504; }
#cka-panel .cka-miss { background: #f97316; color: #2a1200; }
#cka-panel .cka-inaccuracy { background: #fbbf24; color: #2a1d00; }
#cka-panel .cka-mistake { background: #fb923c; color: #2c1200; }
#cka-panel .cka-blunder { background: #f87171; color: #2d0707; }
#cka-panel .cka-pending { font-size: 10px; color: #5f6a7a; }
#cka-panel .cka-stats { margin-top: 10px; font-size: 11px; color: #8b96a7; }
#cka-panel .cka-stats .cka-line { display: flex; justify-content: space-between; gap: 8px; padding: 2px 0; }
#cka-panel .cka-stats b { color: #fff; font-variant-numeric: tabular-nums; }
#cka-panel .cka-stats b.cka-err { color: #f87171; }
#cka-panel .cka-big { display: flex; align-items: baseline; gap: 6px; margin-bottom: 5px; font-size: 11px; color: #8b96a7; }
#cka-panel .cka-big b { font-size: 15px; font-weight: 800; color: #fff; letter-spacing: .2px; }
#cka-panel .cka-big .cka-sep { color: #3a4453; }
#cka-panel .cka-controls {
  display: flex; align-items: center; gap: 10px; margin-top: 10px; padding-top: 10px;
  border-top: 1px solid rgba(255,255,255,.07); font-size: 11px; color: #8b96a7;
}
#cka-panel select {
  background: #151a21; color: #f1f5f9; border: 1px solid rgba(255,255,255,.10);
  border-radius: 7px; font-size: 11px; padding: 2px 4px; cursor: pointer;
}
#cka-panel input[type="checkbox"] { accent-color: #22d3ee; width: 13px; height: 13px; margin: 0; cursor: pointer; }
#cka-panel .cka-btn {
  margin-left: auto; background: #22d3ee; border: 0; color: #04222b; border-radius: 7px;
  padding: 5px 11px; font-size: 11px; font-weight: 800; letter-spacing: .2px; cursor: pointer;
}
#cka-panel .cka-btn:hover { background: #67e8f9; }
#cka-panel label { display: inline-flex; align-items: center; gap: 5px; cursor: pointer; }

#cka-consent {
  position: fixed; inset: 0; z-index: 2147483600; display: flex; align-items: center; justify-content: center;
  padding: 20px; background: rgba(4, 8, 14, .5);
  -webkit-backdrop-filter: blur(7px); backdrop-filter: blur(7px);
  font-family: ui-sans-serif, system-ui, "Segoe UI", Roboto, Arial, sans-serif; color-scheme: dark;
}
#cka-consent * { box-sizing: border-box; font-family: inherit; }
#cka-consent .cka-card {
  width: min(94vw, 400px); background: #0b0e13; color: #f1f5f9; text-align: left;
  border: 1px solid rgba(255,255,255,.12); border-radius: 16px; padding: 20px 20px 18px;
  box-shadow: 0 24px 60px rgba(0,0,0,.6); font-size: 13px; line-height: 1.5;
}
#cka-consent .cka-card-head { display: flex; align-items: center; gap: 9px; margin-bottom: 10px; }
#cka-consent .cka-dot-warn {
  width: 9px; height: 9px; border-radius: 50%; background: #fbbf24; flex: 0 0 auto;
  box-shadow: 0 0 0 4px rgba(251,191,36,.16);
}
#cka-consent .cka-card-title { font-size: 13px; font-weight: 800; letter-spacing: .2px; }
#cka-consent p { margin: 0 0 10px; color: #b3bfd0; }
#cka-consent p b { color: #fff; }
#cka-consent .cka-card-foot { display: flex; align-items: center; gap: 10px; margin-top: 14px; }
#cka-consent .cka-card-note { font-size: 10.5px; color: #6d7a8c; }
#cka-consent button {
  margin-left: auto; background: #22d3ee; border: 0; color: #04222b; border-radius: 8px;
  padding: 7px 14px; font-size: 12px; font-weight: 800; letter-spacing: .2px; cursor: pointer;
}
#cka-consent button:hover { background: #67e8f9; }

/* Aviso de atualizacao: pilula arredondada no topo, com barra branca de 60 s. */
#cka-upd {
  position: fixed; top: 14px; left: 50%; z-index: 2147483600;
  width: max-content; max-width: min(92vw, 430px);
  padding: 11px 42px 13px 14px; border-radius: 18px; overflow: hidden;
  background: rgba(12,18,26,.97); color: #e8eef7;
  border: 1px solid rgba(74,222,128,.38);
  box-shadow: 0 16px 40px rgba(0,0,0,.42);
  font: 500 12px/1.4 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  cursor: pointer; opacity: 0;
  transform: translateX(-50%) translateY(-8px);
  animation: cka-upd-in .28s ease forwards;
}
#cka-upd.is-out { animation: cka-upd-out .25s ease forwards; }
#cka-upd .cka-upd-head { display: flex; align-items: center; gap: 7px; margin-bottom: 2px; }
#cka-upd .cka-upd-dot {
  width: 7px; height: 7px; border-radius: 50%; flex: 0 0 auto;
  background: #4ade80; box-shadow: 0 0 0 3px rgba(74,222,128,.18);
}
#cka-upd .cka-upd-title { font-size: 12.5px; font-weight: 800; letter-spacing: .2px; color: #fff; }
#cka-upd .cka-upd-body { font-size: 11px; color: #9fb0c4; }
#cka-upd .cka-upd-x {
  position: absolute; top: 6px; right: 6px; width: 22px; height: 22px; padding: 0;
  border: 0; border-radius: 50%; background: transparent; color: #7d8ba0;
  font-size: 15px; line-height: 1; cursor: pointer;
}
#cka-upd .cka-upd-x:hover { background: rgba(255,255,255,.09); color: #fff; }
#cka-upd .cka-upd-bar {
  position: absolute; left: 0; right: 0; bottom: 0; height: 3px;
  background: #fff; transform-origin: right center;
  animation: cka-upd-shrink 60s linear forwards;
}
@keyframes cka-upd-in { to { opacity: 1; transform: translateX(-50%) translateY(0); } }
@keyframes cka-upd-out { to { opacity: 0; transform: translateX(-50%) translateY(-10px); } }
@keyframes cka-upd-shrink { from { transform: scaleX(1); } to { transform: scaleX(0); } }
`;

  let panel, elStatus, elEvalFill, elEvalNum, elHint, elRows, elStats, elDepth, elHintToggle, elDot, elStyles;
  let elDraw, elDrawTag, elDrawWarn, elCopies, elEngine;
  let syncSet = () => {};
  let renderLog = () => {};
  let renderEnginePick = () => {};
  let renderCopies = () => {};
  let renderTrap = () => {};
  let renderStale = () => {};

  /* ------------------------------------------------------------------ *
   * Aviso de atualizacao (versao publicada no GitHub)
   * ------------------------------------------------------------------ */

  // version.json do repositorio: { "version": "1.7.3", "url": "..." }
  const UPDATE_CHECK_URL = 'https://raw.githubusercontent.com/Damecotosito/chesskid-assistant/main/version.json';
  const DOWNLOAD_URL = 'https://github.com/Damecotosito/chesskid-assistant';

  let updateNotice = null;

  function versionParts(v) {
    return String(v || '').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  }

  function versionNewer(a, b) {
    const pa = versionParts(a);
    const pb = versionParts(b);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
    }
    return false;
  }

  function closeUpdateNotice() {
    const box = document.getElementById('cka-upd');
    if (!box) return;
    box.classList.add('is-out');
    setTimeout(() => box.remove(), 260);
  }

  function paintUpdateNotice() {
    const box = document.getElementById('cka-upd');
    if (!box) return;
    box.querySelector('.cka-upd-title').textContent = t('upd.title');
    box.querySelector('.cka-upd-body').textContent = t('upd.body');
    const x = box.querySelector('.cka-upd-x');
    x.title = t('upd.close');
    x.setAttribute('aria-label', t('upd.close'));
  }

  function showUpdateNotice(url) {
    if (document.getElementById('cka-upd')) return;
    const box = document.createElement('div');
    box.id = 'cka-upd';
    box.setAttribute('role', 'status');
    box.innerHTML = '<button type="button" class="cka-upd-x">\u00D7</button>' +
      '<div class="cka-upd-head"><span class="cka-upd-dot"></span>' +
      '<span class="cka-upd-title"></span></div>' +
      '<div class="cka-upd-body"></div><i class="cka-upd-bar"></i>';
    document.body.appendChild(box);
    updateNotice = { url: url };
    paintUpdateNotice();
    box.addEventListener('click', (e) => {
      if (e.target.closest('.cka-upd-x')) { closeUpdateNotice(); return; }
      try { window.open(updateNotice.url, '_blank', 'noopener'); } catch (err) { /* ignora */ }
      closeUpdateNotice();
    });
    box.querySelector('.cka-upd-bar').addEventListener('animationend', closeUpdateNotice);
  }

  async function checkUpdate() {
    let data = null;
    try {
      const r = await fetch(UPDATE_CHECK_URL, { cache: 'no-store' });
      if (!r.ok) return;
      data = await r.json();
    } catch (e) { return; }
    const remote = String((data && data.version) || '').trim();
    if (!remote || !versionNewer(remote, CURRENT_VERSION)) return;
    try {
      const seen = 'cka:upd:' + remote;
      if (sessionStorage.getItem(seen)) return;
      sessionStorage.setItem(seen, '1');
    } catch (e) { /* sem sessionStorage: mostra mesmo assim */ }
    showUpdateNotice((data && data.url) || DOWNLOAD_URL);
  }

  function buildPanel() {
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);

    panel = document.createElement('div');
    panel.id = 'cka-panel';
    panel.innerHTML = `
      <div class="cka-head" id="cka-drag">
        <span class="cka-dot" id="cka-dot"></span>
        <span class="cka-title">ChessKid <span class="cka-sub">Assistente</span></span>
        <span class="cka-status" id="cka-status">iniciando\u2026</span>
        <button class="cka-iconbtn" id="cka-min" title="Minimizar">\u2013</button>
      </div>
      <div class="cka-body">
        <div class="cka-set" id="cka-set" hidden>
          <div id="cka-set-main">
            <div class="cka-set-head">
              <span class="cka-set-title" id="cka-set-title">Configura\u00E7\u00F5es</span>
              <button type="button" class="cka-set-x" id="cka-set-back" aria-label="fechar">\u00D7</button>
            </div>
            <div class="cka-set-label" id="cka-set-lang-lbl">Idioma</div>
            <div class="cka-langs" id="cka-langs"></div>
            <button type="button" class="cka-drawbtn" id="cka-draw" title="Sai do ciclo de repeti\u00E7\u00E3o e evita empates por repeti\u00E7\u00E3o, 50 lances ou material insuficiente">
              <span class="cka-drawdot"></span><span>Evite empates</span><span class="cka-drawtag" id="cka-drawtag"></span>
            </button>
            <button type="button" class="cka-drawbtn" id="cka-trap" title="Prender rainha">
              <span class="cka-drawdot"></span><span id="cka-trap-txt">Prender rainha</span>
            </button>
            <div class="cka-set-warn" id="cka-trap-warn">Se o bot tira a dama cedo, a dica cerca a dama: ataca com pe\u00E7a protegida e fecha as casas de fuga.</div>
            <button type="button" class="cka-drawbtn" id="cka-stale" title="Stalemate">
              <span class="cka-drawdot"></span><span id="cka-stale-txt">Stalemate</span>
            </button>
            <div class="cka-set-warn" id="cka-stale-warn">Com voc\u00EA perdendo por 3 pe\u00F5es ou mais, a dica muda: de -3 a -4,5 ela complica e busca xeque; a partir de -5, entrega pe\u00E7as e trava o seu rei para buscar o empate por afogamento.</div>
            <div class="cka-set-label" id="cka-copies-lbl">C\u00F3pias do motor</div>
            <div class="cka-copies" id="cka-copies"></div>
            <div class="cka-set-warn" id="cka-copies-warn">Se o computador n\u00E3o tiver n\u00FAcleos suficientes, o motor n\u00E3o funciona bem. Em PCs fracos, use 1 c\u00F3pia.</div>
            <div class="cka-set-warn is-auto" id="cka-copies-warn5" hidden>Aviso: 5 c\u00F3pias pesam muito. Use s\u00F3 em PC forte. Se travar, baixe para 2 ou 3.</div>
            <div class="cka-set-warn is-danger" id="cka-copies-warn6" hidden>Cuidado: 6 c\u00F3pias podem travar o navegador e o PC. Use s\u00F3 em PC muito forte. Se travar, volte para 2 ou 3.</div>
            <div class="cka-set-label" id="cka-engine-lbl">Motor</div>
            <div class="cka-copies" id="cka-engine"></div>
            <div class="cka-set-label" id="cka-upd-lbl">Vers\u00E3o da extens\u00E3o</div>
            <input type="text" id="cka-upd-url" class="cka-url" spellcheck="false" readonly tabindex="-1" aria-readonly="true" value="v1.7.12">
            <div class="cka-set-warn" id="cka-upd-warn">O Chrome mant\u00E9m a extens\u00E3o atualizada sozinho. N\u00E3o precisa do Tampermonkey.</div>
            <button type="button" class="cka-logbtn" id="cka-log-open">
              <span id="cka-log-lbl">Log de vers\u00F5es</span><span class="cka-logcur">v1.7.12</span><span class="cka-logchev">\u203A</span>
            </button>
            <div class="cka-set-foot" id="cka-set-foot">v1.7.12</div>
          </div>
          <div id="cka-set-log" hidden>
            <div class="cka-set-head">
              <button type="button" class="cka-set-x cka-back" id="cka-log-back" aria-label="voltar">\u2190</button>
              <span class="cka-set-title" id="cka-log-title">Log de vers\u00F5es</span>
              <button type="button" class="cka-set-x" id="cka-log-close" aria-label="fechar">\u00D7</button>
            </div>
            <div class="cka-set-log" id="cka-log-list"></div>
          </div>
        </div>
        <div class="cka-evalrow">
          <div class="cka-evalbar"><div id="cka-evalfill"></div></div>
          <span id="cka-evalnum">\u2026</span>
        </div>
        <div class="cka-hint" id="cka-hint"></div>
        <div class="cka-drawwarn" id="cka-drawwarn" hidden></div>
        <div class="cka-tabs">
          <button type="button" class="cka-tab is-active" data-tab="analysis">An\u00E1lise</button>
          <button type="button" class="cka-tab" data-tab="style">Estilo</button>
          <button type="button" class="cka-tab" id="cka-gear" title="Configura\u00E7\u00F5es">\u2699</button>
        </div>
        <div class="cka-pane" id="cka-pane-analysis">
        <div class="cka-tablewrap">
          <table>
            <thead><tr><th>#</th><th>Lance</th><th>Nota</th><th>\u0394</th></tr></thead>
            <tbody id="cka-rows"></tbody>
          </table>
        </div>
        <div class="cka-stats" id="cka-stats"></div>
        </div>
        <div class="cka-pane" id="cka-pane-style" hidden>
          <div class="cka-styles" id="cka-styles"></div>
          <div class="cka-style-note">A nota da tabela continua sendo a do melhor lance do motor: o estilo muda s\u00F3 a dica e a seta. O Cavalo, quando voc\u00EA est\u00E1 ganhando, aceita at\u00E9 3 pe\u00F5es de folga para armar o mate.</div>
        </div>
        <div class="cka-controls">
          <label>Prof. <select id="cka-depth">
            <option value="8">8</option>
            <option value="10">10</option>
            <option value="12">12</option>
            <option value="14">14</option>
            <option value="16">16</option>
            <option value="18">18</option>
            <option value="20">20</option>
            <option value="22">22</option>
          </select></label>
          <label><input type="checkbox" id="cka-hint-t" checked /> dica</label>
          <button class="cka-btn" id="cka-reset">Reiniciar</button>
        </div>
      </div>`;
    document.body.appendChild(panel);

    elStatus = panel.querySelector('#cka-status');
    elDot = panel.querySelector('#cka-dot');
    elEvalFill = panel.querySelector('#cka-evalfill');
    elEvalNum = panel.querySelector('#cka-evalnum');
    elHint = panel.querySelector('#cka-hint');
    elRows = panel.querySelector('#cka-rows');
    elStats = panel.querySelector('#cka-stats');
    elStyles = panel.querySelector('#cka-styles');
    elDepth = panel.querySelector('#cka-depth');
    elHintToggle = panel.querySelector('#cka-hint-t');
    elDraw = panel.querySelector('#cka-draw');
    elDrawTag = panel.querySelector('#cka-drawtag');
    elDrawWarn = panel.querySelector('#cka-drawwarn');
    elCopies = panel.querySelector('#cka-copies');
    elEngine = panel.querySelector('#cka-engine');

    // Impede que cliques no painel cheguem ao tabuleiro, mas sem bloquear os controles:
    // na captura só isolamos o que não é controle; no bubble, tudo para antes de body/document.
    for (const evt of ['mousedown', 'click', 'pointerdown', 'touchstart']) {
      panel.addEventListener(evt, (e) => {
        const target = e.target;
        // controles e a barra de arraste precisam receber o evento; so o resto e isolado
        if (target && target.closest && target.closest('button, select, input, label, #cka-drag')) return;
        e.stopPropagation();
      }, true);
      panel.addEventListener(evt, (e) => e.stopPropagation(), false);
    }

    panel.querySelector('#cka-min').addEventListener('click', () => {
      settings.minimized = !settings.minimized;
      applyMinimized();
      saveSettings();
    });
    elDepth.value = String(settings.depth);
    elDepth.addEventListener('change', () => {
      settings.depth = parseInt(elDepth.value, 10) || 12;
      saveSettings();
      render();
      reanalyzeAll();
    });
    elHintToggle.checked = settings.showHint;
    elHintToggle.addEventListener('change', () => {
      settings.showHint = elHintToggle.checked;
      saveSettings();
      render();
    });
    elDraw.classList.toggle('is-on', settings.avoidDraw);
    const elTrap = panel.querySelector('#cka-trap');
    renderTrap = () => {
      if (!elTrap) return;
      elTrap.classList.remove('is-on', 'is-force');
      const txt = elTrap.querySelector('#cka-trap-txt');
      if (settings.trapQueen === 1) {
        elTrap.classList.add('is-on');
        if (txt) txt.textContent = t('set.trap');
      } else if (settings.trapQueen === 2) {
        elTrap.classList.add('is-force');
        if (txt) txt.textContent = t('set.force');
      } else {
        if (txt) txt.textContent = t('set.trap');
      }
    };
    if (elTrap) {
      renderTrap();
      elTrap.addEventListener('click', () => {
        settings.trapQueen = (settings.trapQueen + 1) % 3;
        renderTrap();
        saveSettings();
        render();
      });
    }
    const elStale = panel.querySelector('#cka-stale');
    renderStale = () => {
      if (!elStale) return;
      elStale.classList.toggle('is-stale', !!settings.stalemate);
    };
    if (elStale) {
      renderStale();
      elStale.addEventListener('click', () => {
        settings.stalemate = !settings.stalemate;
        renderStale();
        saveSettings();
        render();
      });
    }
    elDraw.addEventListener('click', () => {
      settings.avoidDraw = !settings.avoidDraw;
      elDraw.classList.toggle('is-on', settings.avoidDraw);
      saveSettings();
      render();
    });

    // abas Análise / Estilo
    const tabs = panel.querySelectorAll('.cka-tab[data-tab]');
    tabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        tabs.forEach((t) => t.classList.toggle('is-active', t === tab));
        panel.querySelector('#cka-pane-analysis').hidden = tab.dataset.tab !== 'analysis';
        panel.querySelector('#cka-pane-style').hidden = tab.dataset.tab !== 'style';
      });
    });

    // estilos de jogo
    elStyles.innerHTML = STYLES.map((s) =>
      `<button type="button" class="cka-style${s.id === settings.style ? ' is-active' : ''}" data-style="${s.id}">` +
      `<span class="cka-style-name">${s.label}</span>` +
      `<span class="cka-style-desc">${s.desc}</span></button>`
    ).join('');
    elStyles.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-style]');
      if (!btn) return;
      settings.style = btn.dataset.style;
      saveSettings();
      applyStyleSelection();
      render();
    });
    panel.querySelector('#cka-reset').addEventListener('click', () => {
      if (!state.pieces) return;
      const map = state.pieces;
      const isStart = mapEquals(map, START_PIECES);
      resetGame(map, isStart);
      elStatus.textContent = t('ctl.zeroed');
      if (!engine.ready) scheduleRecovery();
    });

    // cópias do motor: 1 a 6 botões (5 amarelo, 6 vermelho)
    renderCopies = () => {
      if (!elCopies) return;
      const current = copiesWanted();
      elCopies.innerHTML = [1, 2, 3, 4, 5, 6].map((n) => {
        const level = n === 5 ? ' is-auto' : n === 6 ? ' is-danger' : '';
        const title = n === 5 ? t('set.copies.warn5') : n === 6 ? t('set.copies.warn6') : t('set.copies.warn');
        return `<button type="button" class="cka-copy${level}${n === current ? ' is-on' : ''}" data-copies="${n}" title="${String(title).replace(/"/g, '&quot;')}">${n}</button>`;
      }).join('');
      const warn = panel.querySelector('#cka-copies-warn');
      const warn5 = panel.querySelector('#cka-copies-warn5');
      const warn6 = panel.querySelector('#cka-copies-warn6');
      if (warn) warn.hidden = current === 5 || current === 6;
      if (warn5) warn5.hidden = current !== 5;
      if (warn6) warn6.hidden = current !== 6;
    }
    renderCopies();
    if (elCopies) {
      elCopies.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-copies]');
        if (!btn) return;
        settings.copies = clamp(+btn.dataset.copies, 1, 6);
        saveSettings();
        renderCopies();
        dropExtraEngines();
        ensureExtras();
      });
    }

    // motor: Stockfish 19 ou 10. O title de cada botao explica a diferenca no hover.
    renderEnginePick = () => {
      if (!elEngine) return;
      const esc = (s) => String(s).replace(/"/g, '&quot;');
      elEngine.innerHTML = ['19', '10'].map((id) =>
        `<button type="button" class="cka-copy${settings.engine === id ? ' is-on' : ''}" data-engine="${id}" title="${esc(t('engine.' + id))}">Stockfish ${id}</button>`
      ).join('');
    };
    renderEnginePick();
    if (elEngine) {
      elEngine.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-engine]');
        if (!btn || btn.dataset.engine === settings.engine) return;
        settings.engine = btn.dataset.engine;
        saveSettings();
        renderEnginePick();
        restartEngines();
      });
    }

    // campo de leitura com a versao instalada da extensao
    const updInput = panel.querySelector('#cka-upd-url');
    if (updInput) {
      updInput.value = 'v' + CURRENT_VERSION;
    }

    // botão de idioma no cabeçalho (cicla PT, EN, ES, FR, RU, HI)
    const langBtn = document.createElement('button');
    langBtn.id = 'cka-lang';
    langBtn.className = 'cka-iconbtn';
    langBtn.type = 'button';
    langBtn.title = 'Português / English / Español / Français / Русский / हिन्दी';
    const minBtnEl = panel.querySelector('#cka-min');
    minBtnEl.parentElement.insertBefore(langBtn, minBtnEl);
    langBtn.addEventListener('click', () => {
      const i = LANGS.findIndex((l) => l.id === lang);
      lang = LANGS[(i + 1) % LANGS.length].id;
      settings.lang = lang;
      saveSettings();
      applyLang();
    });

    // Log de versoes: botao com seta na parte de baixo das configuracoes.
    const setMain = panel.querySelector('#cka-set-main');
    const setLog = panel.querySelector('#cka-set-log');
    const logList = panel.querySelector('#cka-log-list');
    renderLog = () => {
      logList.innerHTML = VERSION_LOG.map((e, i) =>
        `<div class="cka-logitem"><div class="cka-logver">v${e.v}` +
        (i === 0 ? ` <span class="cka-log-here">${t('log.here')}</span>` : '') +
        `</div><ul>${e.notes.map((n) => `<li>${n}</li>`).join('')}</ul></div>`
      ).join('');
    };
    renderLog();
    const showLog = (on) => { setMain.hidden = on; setLog.hidden = !on; };
    panel.querySelector('#cka-log-open').addEventListener('click', () => showLog(true));
    panel.querySelector('#cka-log-back').addEventListener('click', () => showLog(false));
    panel.querySelector('#cka-log-close').addEventListener('click', () => setOpen(false));

    // Botao de configuracoes na linha das abas: abre um cartao sobre o corpo do painel.
    const gearBtn = panel.querySelector('#cka-gear');
    const setPane = panel.querySelector('#cka-set');
    const langBox = panel.querySelector('#cka-langs');
    langBox.innerHTML = LANGS.map((l) =>
      `<button type="button" class="cka-langbtn" data-lang="${l.id}">` +
      `<span class="cka-flag">${FLAGS[l.flag] || ''}</span>${l.label}</button>`
    ).join('');
    syncSet = () => {
      panel.querySelectorAll('.cka-langbtn').forEach((b) => b.classList.toggle('is-active', b.dataset.lang === lang));
    };
    const setOpen = (open) => {
      if (open) showLog(false);
      setPane.hidden = !open;
      gearBtn.classList.toggle('is-on', open);
      panel.querySelector('.cka-body').classList.toggle('cka-set-open', open);
      if (open) syncSet();
    };
    gearBtn.addEventListener('click', () => setOpen(setPane.hidden));
    panel.querySelector('#cka-set-back').addEventListener('click', () => setOpen(false));
    langBox.addEventListener('click', (e) => {
      const b = e.target.closest('.cka-langbtn');
      if (!b) return;
      lang = b.dataset.lang;
      settings.lang = lang;
      saveSettings();
      applyLang();
      syncSet();
    });

    applyMinimized();
    makeDraggable();
    applySavedPosition();
    applyLang();
  }

  // Reaplica os textos fixos do painel no idioma atual (e manda o render
  // reconstruir a tabela, que também tem texto traduzido).
  function applyLang() {
    L = STR[lang] || STR.en;
    if (!panel) return;
    const set = (el, text) => { if (el) el.textContent = text; };
    set(panel.querySelector('.cka-sub'), t('app.sub'));
    const tabs = panel.querySelectorAll('.cka-tab');
    if (tabs[0]) tabs[0].textContent = t('tab.analysis');
    if (tabs[1]) tabs[1].textContent = t('tab.style');
    const ths = panel.querySelectorAll('thead th');
    if (ths.length === 4) {
      set(ths[0], t('th.ply')); set(ths[1], t('th.move')); set(ths[2], t('th.grade')); set(ths[3], t('th.loss'));
    }
    const depthSelect = panel.querySelector('#cka-depth');
    const depthLabel = depthSelect && depthSelect.closest('label');
    if (depthLabel && depthLabel.firstChild && depthLabel.firstChild.nodeType === 3) {
      depthLabel.firstChild.nodeValue = t('ctl.depth') + ' ';
    }
    const hintBox = panel.querySelector('#cka-hint-t');
    const hintLabel = hintBox && hintBox.closest('label');
    const hintText = hintLabel && hintLabel.lastChild;
    if (hintText && hintText.nodeType === 3) hintText.nodeValue = ' ' + t('ctl.hint');
    set(panel.querySelector('#cka-reset'), t('ctl.reset'));
    set(panel.querySelector('#cka-draw span:nth-child(2)'), t('draw.btn'));
    if (elDraw) elDraw.title = t('draw.title');
    set(panel.querySelector('.cka-style-note'), t('style.note'));
    const minBtn = panel.querySelector('#cka-min');
    if (minBtn) { minBtn.title = t('ctl.minimize'); minBtn.textContent = settings.minimized ? '+' : '\u2013'; }
    const langBtn = panel.querySelector('#cka-lang');
    if (langBtn) langBtn.textContent = lang.toUpperCase();
    const gearBtn = panel.querySelector('#cka-gear');
    if (gearBtn) gearBtn.title = t('set.title');
    set(panel.querySelector('#cka-set-title'), t('set.title'));
    set(panel.querySelector('#cka-set-lang-lbl'), t('set.lang'));
    set(panel.querySelector('#cka-upd-lbl'), t('set.upd'));
    set(panel.querySelector('#cka-upd-warn'), t('set.upd.warn'));
    paintUpdateNotice();
    renderTrap();
    set(panel.querySelector('#cka-trap-warn'), t('set.trap.warn'));
    const trapBtn = panel.querySelector('#cka-trap');
    if (trapBtn) trapBtn.title = settings.trapQueen === 2 ? t('set.force.warn') : t('set.trap.warn');
    renderStale();
    set(panel.querySelector('#cka-stale-txt'), t('set.stalemate'));
    set(panel.querySelector('#cka-stale-warn'), t('set.stalemate.warn'));
    const staleBtn = panel.querySelector('#cka-stale');
    if (staleBtn) staleBtn.title = t('set.stalemate.warn');
    set(panel.querySelector('#cka-copies-lbl'), t('set.copies'));
    set(panel.querySelector('#cka-copies-warn'), t('set.copies.warn'));
    set(panel.querySelector('#cka-copies-warn5'), t('set.copies.warn5'));
    set(panel.querySelector('#cka-copies-warn6'), t('set.copies.warn6'));
    renderCopies();
    set(panel.querySelector('#cka-engine-lbl'), t('engine.lbl'));
    renderEnginePick();
    const setBack = panel.querySelector('#cka-set-back');
    if (setBack) setBack.setAttribute('aria-label', t('set.close'));
    set(panel.querySelector('#cka-log-lbl'), t('set.log'));
    set(panel.querySelector('#cka-log-title'), t('set.log'));
    const logBack = panel.querySelector('#cka-log-back');
    if (logBack) logBack.setAttribute('aria-label', t('set.back'));
    const logClose = panel.querySelector('#cka-log-close');
    if (logClose) logClose.setAttribute('aria-label', t('set.close'));
    syncSet();
    renderLog();
    if (elStyles) {
      elStyles.innerHTML = STYLES.map((s) =>
        `<button type="button" class="cka-style${s.id === settings.style ? ' is-active' : ''}" data-style="${s.id}">` +
        `<span class="cka-style-name">${s.label}</span>` +
        `<span class="cka-style-desc">${s.desc}</span></button>`
      ).join('');
    }
    tableSig = null;
    render();
  }

  // Aviso de responsabilidade: cobre a página com fundo desfocado até o usuário confirmar.
  function showDisclaimer() {
    if (document.getElementById('cka-consent')) return;
    const overlay = document.createElement('div');
    overlay.id = 'cka-consent';
    overlay.innerHTML = `
      <div class="cka-card" role="dialog" aria-modal="true" aria-labelledby="cka-consent-title">
        <div class="cka-card-head">
          <span class="cka-dot-warn"></span>
          <span class="cka-card-title" id="cka-consent-title">Isso \u00E9 uma assist\u00EAncia</span>
        </div>
        <p>Este painel mostra o <b>melhor lance do Stockfish</b>, a nota de cada lance e sua precis\u00E3o.
        Ele n\u00E3o move pe\u00E7as: quem joga \u00E9 voc\u00EA.</p>
        <p>Usar isso durante partidas contra outras pessoas \u00E9 <b>trapa\u00E7a</b> e pode suspender a conta.
        Use por sua conta e risco \u2014 a responsabilidade \u00E9 sua.</p>
        <div class="cka-card-foot">
          <span class="cka-card-note">Aprender com os erros \u00E9 o objetivo.</span>
          <button type="button" id="cka-consent-ok">Eu entendi</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);
    // textos do aviso no idioma atual (o markup ja nasce em pt e e sobrescrito aqui)
    overlay.querySelector('.cka-card-title').textContent = t('consent.title');
    const consentPs = overlay.querySelectorAll('p');
    if (consentPs[0]) consentPs[0].innerHTML = t('consent.p1');
    if (consentPs[1]) consentPs[1].innerHTML = t('consent.p2');
    overlay.querySelector('.cka-card-note').textContent = t('consent.foot');
    overlay.querySelector('#cka-consent-ok').textContent = t('consent.ok');
    const ok = overlay.querySelector('#cka-consent-ok');
    ok.addEventListener('click', () => overlay.remove());
    // isola o clique do tabuleiro/site sem impedir o botão de funcionar
    for (const evt of ['mousedown', 'click', 'pointerdown', 'touchstart']) {
      overlay.addEventListener(evt, (e) => {
        const target = e.target;
        if (target && target.closest && target.closest('button')) return;
        e.stopPropagation();
      }, true);
      overlay.addEventListener(evt, (e) => e.stopPropagation(), false);
    }
    ok.focus({ preventScroll: true });
  }

  function applyStyleSelection() {
    if (!elStyles) return;
    elStyles.querySelectorAll('[data-style]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.style === settings.style);
    });
  }

  function applyMinimized() {
    if (!panel) return;
    panel.classList.toggle('cka-min', settings.minimized);
    const btn = panel.querySelector('#cka-min');
    if (btn) btn.textContent = settings.minimized ? '+' : '\u2013';
  }

  function makeDraggable() {
    const head = panel.querySelector('#cka-drag');
    let startX = 0, startY = 0, originLeft = 0, originTop = 0;
    let dragging = false;
    let pointerId = null;

    // Arrastar escuta em window na fase de captura: e antes de qualquer stopPropagation
    // do painel ou da pagina, e nao depende do pointer capture do navegador.
    const onMove = (e) => {
      if (!dragging || pointerId === null || e.pointerId !== pointerId) return;
      const maxX = window.innerWidth - 80;
      const maxY = window.innerHeight - 40;
      panel.style.left = clamp(originLeft + (e.clientX - startX), -200, maxX) + 'px';
      panel.style.top = clamp(originTop + (e.clientY - startY), 0, maxY) + 'px';
    };
    const stop = () => {
      dragging = false;
      pointerId = null;
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', onUp, true);
      window.removeEventListener('pointercancel', onUp, true);
    };
    function onUp(e) {
      if (!dragging || (pointerId !== null && e.pointerId !== pointerId)) return;
      stop();
      try { head.releasePointerCapture(e.pointerId); } catch (err) { /* noop */ }
      const rect = panel.getBoundingClientRect();
      settings.pos = { left: rect.left, top: rect.top };
      saveSettings();
    }

    head.addEventListener('pointerdown', (e) => {
      if (e.button != null && e.button !== 0) return;
      if (e.target && e.target.closest('button')) return;
      const rect = panel.getBoundingClientRect();
      dragging = true;
      pointerId = e.pointerId;
      startX = e.clientX; startY = e.clientY;
      originLeft = rect.left; originTop = rect.top;
      panel.style.left = rect.left + 'px';
      panel.style.top = rect.top + 'px';
      panel.style.right = 'auto';
      panel.style.bottom = 'auto';
      try { head.setPointerCapture(e.pointerId); } catch (err) { /* segue sem captura */ }
      window.addEventListener('pointermove', onMove, true);
      window.addEventListener('pointerup', onUp, true);
      window.addEventListener('pointercancel', onUp, true);
      e.preventDefault();
    });
  }

  function applySavedPosition() {
    if (!settings.pos || !panel) return;
    panel.style.left = clamp(settings.pos.left, -200, window.innerWidth - 80) + 'px';
    panel.style.top = clamp(settings.pos.top, 0, window.innerHeight - 40) + 'px';
    panel.style.right = 'auto';
    panel.style.bottom = 'auto';
  }

  function formatEval(ev) {
    if (!ev) return '\u2026';
    if (ev.mate != null) return (ev.mate > 0 ? '+M' : '-M') + Math.abs(ev.mate);
    const pawns = ev.cp / 100;
    return (pawns > 0 ? '+' : '') + pawns.toFixed(2);
  }

  /* Seta do melhor lance desenhada sobre o tabuleiro (viewBox 0-100 acompanha o tamanho) */

  let arrowEl = null;
  let arrowKey = null;
  let tableSig = null;
  let lastHistLen = -1;
  let scrollPending = false;
  let flipCache = { board: null, at: 0, flipped: false };

  function squarePercent(sq, flipped) {
    const f = FILES.indexOf(sq[0]);
    const r = +sq[1];
    return {
      x: flipped ? (8 - f - 0.5) * 12.5 : (f + 0.5) * 12.5,
      y: flipped ? (r - 0.5) * 12.5 : (8 - r + 0.5) * 12.5
    };
  }

  // Descobre a orientação do tabuleiro pela posição real de uma peça conhecida,
  // sem depender de classes internas do site.
  function isBoardFlipped(board) {
    if (!board) return false;
    const rect = board.getBoundingClientRect();
    if (rect.width < 80) return false;
    const sample = board.querySelector('.piece[class*="square-"]');
    if (!sample) return false;
    const m = /square-(\d)(\d)/.exec(sample.getAttribute('class') || '');
    if (!m) return false;
    const p = sample.getBoundingClientRect();
    const cx = ((p.left + p.width / 2 - rect.left) / rect.width) * 100;
    const cy = ((p.top + p.height / 2 - rect.top) / rect.height) * 100;
    const sq = FILES[+m[1] - 1] + m[2];
    const normal = squarePercent(sq, false);
    const flipped = squarePercent(sq, true);
    return Math.hypot(cx - flipped.x, cy - flipped.y) < Math.hypot(cx - normal.x, cy - normal.y);
  }

  function clearArrow() {
    if (arrowEl && arrowEl.parentElement) arrowEl.parentElement.removeChild(arrowEl);
    arrowEl = null;
    arrowKey = null;
  }

  // Orientacao do tabuleiro custa layout (getBoundingClientRect); com cache curto
  // da para pular o redesenho da seta sem forcar reflow a cada render.
  function boardFlipped(board) {
    const now = performance.now();
    if (flipCache.board === board && now - flipCache.at < 500) return flipCache.flipped;
    const flipped = isBoardFlipped(board);
    flipCache = { board, at: now, flipped };
    return flipped;
  }

  // Setas: azul = leitura rapida (ainda refinando), verde = melhor lance confirmado.
  const ARROW_QUICK = '#5aa9ff';
  const ARROW_BEST = '#35d07f';
  const SVG_NS = 'http://www.w3.org/2000/svg';

  // Seta minimalista: um poligono afilado so (haste + ponta), cantos arredondados pelo
  // proprio traco e sombra leve, para ler em qualquer cor de tabuleiro.
  function drawArrow(best, quick) {
    const board = state.boardEl;
    if (!board || !best || !/^[a-h][1-8][a-h][1-8]/.test(best)) { clearArrow(); return; }
    const flipped = boardFlipped(board);
    const color = quick ? ARROW_QUICK : ARROW_BEST;
    const key = best + (flipped ? 'F' : 'N') + (quick ? 'Q' : 'B');
    if (key === arrowKey && arrowEl && arrowEl.parentElement === board) return;
    arrowKey = key;
    const from = squarePercent(best.slice(0, 2), flipped);
    const to = squarePercent(best.slice(2, 4), flipped);
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const len = Math.hypot(dx, dy);
    if (len < 1) { clearArrow(); return; }

    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy; // perpendicular: largura da haste e da ponta
    const ny = ux;
    const startX = from.x + ux * 1.1;
    const startY = from.y + uy * 1.1;
    const tipX = to.x - ux * 0.7;
    const tipY = to.y - uy * 0.7;
    const neckX = tipX - ux * 3.7;
    const neckY = tipY - uy * 3.7;
    const shaft = 0.95;
    const head = 2.8;
    const pt = (x, y) => x.toFixed(2) + ',' + y.toFixed(2);
    const d =
      'M ' + pt(startX + nx * shaft, startY + ny * shaft) +
      ' L ' + pt(neckX + nx * shaft, neckY + ny * shaft) +
      ' L ' + pt(neckX + nx * head, neckY + ny * head) +
      ' L ' + pt(tipX, tipY) +
      ' L ' + pt(neckX - nx * head, neckY - ny * head) +
      ' L ' + pt(neckX - nx * shaft, neckY - ny * shaft) +
      ' L ' + pt(startX - nx * shaft, startY - ny * shaft) + ' Z';

    if (!arrowEl || arrowEl.parentElement !== board) {
      clearArrow();
      arrowEl = document.createElementNS(SVG_NS, 'svg');
      arrowEl.setAttribute('viewBox', '0 0 100 100');
      arrowEl.setAttribute('preserveAspectRatio', 'none');
      arrowEl.setAttribute('data-cka-arrow', '1');
      arrowEl.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;' +
        'pointer-events:none;z-index:50;overflow:visible;' +
        'filter:drop-shadow(0 1px 2px rgba(0,0,0,.35))';
      arrowEl.appendChild(document.createElementNS(SVG_NS, 'path'));
      board.appendChild(arrowEl);
    }
    // Atualiza o mesmo <path>: a troca azul -> verde fica suave, sem piscar.
    const pathEl = arrowEl.firstChild;
    pathEl.setAttribute('d', d);
    pathEl.setAttribute('fill', color);
    pathEl.setAttribute('stroke', color);
    pathEl.setAttribute('stroke-width', '1.2');
    pathEl.setAttribute('stroke-linejoin', 'round');
    pathEl.setAttribute('stroke-linecap', 'round');
    pathEl.setAttribute('opacity', '0.94');
    pathEl.style.transition = 'fill .18s ease, stroke .18s ease';
  }

  // Rolar para o fim forca layout (era ~3,8 ms por render). So rola quando entra lance
  // novo e no proximo frame, para o custo sair do caminho do clique/analise.
  function scrollTableToEnd() {
    if (scrollPending || !elRows) return;
    const wrap = elRows.closest('.cka-tablewrap');
    if (!wrap) return;
    scrollPending = true;
    // setTimeout (e nao rAF): em aba em segundo plano o rAF nao dispara, e ai a tabela
    // ficaria parada no topo quando o usuario voltasse.
    setTimeout(() => {
      scrollPending = false;
      if (wrap.isConnected) wrap.scrollTop = wrap.scrollHeight;
    }, 0);
  }

  let rendering = false;
  function render() {
    if (!panel || rendering) return;
    rendering = true;
    try { renderNow(); } finally { rendering = false; }
  }

  function renderNow() {
    if (!panel) return;

    const ev = evalForDisplay();
    const doneCount = state.history.filter((r) => r.status === 'done').length;
    let status;
    if (state.engineError) status = t('status.noEngine');
    else if (!engine.ready) status = t('status.loading');
    else if (!state.boardEl) status = t('status.waitBoard');
    else if (ev && ev.quick) status = t('status.quick', { d: ev.shownDepth, D: settings.depth, n: doneCount });
    else status = t('status.analyzed', { d: settings.depth, n: doneCount });
    elStatus.textContent = status;
    // Rodape das configuracoes: versao e qual motor subiu de fato.
    const foot = panel.querySelector('#cka-set-foot');
    if (foot) foot.textContent = 'v' + CURRENT_VERSION + ' \u00B7 ' + (engine.label || t('status.loading'));
    if (elDot) {
      const dot = state.engineError ? '#f87171' : engine.ready ? '#22d3ee' : '#f59e0b';
      elDot.style.background = dot;
      elDot.style.boxShadow = '0 0 0 3px ' + dot + '26';
    }

    elEvalNum.textContent = formatEval(ev);
    if (ev) {
      const pct = winPercent(ev.cp);
      elEvalFill.style.width = pct.toFixed(1) + '%';
    } else {
      elEvalFill.style.width = '50%';
    }

    const draw = drawStatus();
    if (elDrawWarn) {
      elDrawWarn.hidden = !draw;
      elDrawWarn.textContent = draw ? '\u26A0 ' + draw.text : '';
    }
    if (elDrawTag) {
      elDrawTag.textContent = settings.avoidDraw
        ? (draw ? t('draw.active') : t('draw.on'))
        : (draw ? t('draw.risk') : '');
    }
    if (elDraw) elDraw.classList.toggle('is-risk', !!draw);

    let suggestion = null;
    if (settings.showHint) {
      if (ev && ev.best) {
        suggestion = styleSuggestion(ev, state.pieces, settings.style, {
                     avoidDraw: settings.avoidDraw,
           trapQueen: settings.trapQueen === 1,
           forceQueen: settings.trapQueen === 2,
           stalemate: !!settings.stalemate,
           castling: state.castling
        });
        const move = (suggestion && suggestion.uci) || ev.best;
        const label = (suggestion && suggestion.label) || styleLabel(settings.style);
        const reason = suggestion && suggestion.reason
          ? ' <span class="cka-why">' + suggestion.reason + '</span>'
          : '';
        elHint.innerHTML = label + ': <b>' + uciToPretty(move) + '</b>' + reason;
      } else if (!engine.ready) {
        elHint.textContent = t('hint.loading');
      } else {
        elHint.textContent = state.fen ? t('hint.analyzing') : t('hint.noGame');
      }
    } else {
      elHint.textContent = t('hint.off');
    }

    if (suggestion && suggestion.uci) drawArrow(suggestion.uci, !!(ev && ev.quick));
    else if (settings.showHint && ev && ev.best && !suggestion) clearArrow();
    else clearArrow();

    const rows = state.history.slice(-40);
    // A tabela so e reconstruida quando alguma linha muda de fato: o innerHTML de
    // 40 linhas era o grosso do tempo de render, e ele rodava a cada analise concluida.
    let tableSigNow = state.history.length + '|';
    for (const rec of rows) {
      tableSigNow += rec.uci + rec.status + (rec.grade || '') +
        (rec.cpLoss == null ? '' : Math.round(rec.cpLoss)) + ';';
    }
    const cells = tableSigNow === tableSig ? null : rows.map((rec) => {
      const g = rec.grade ? GRADES[rec.grade] : null;
      const tag = g
        ? `<span class="cka-chip cka-${rec.grade}">${g.sym} ${g.label}</span>`
        : rec.status === 'error' ? '<span class="cka-pending">' + t('table.failed') + '</span>' : '<span class="cka-pending">\u2026</span>';
      const lossP = rec.cpLoss == null ? 0 : Math.min(rec.cpLoss, 2000) / 100;
      const loss = lossP < 0.05 ? '' : '-' + lossP.toFixed(1);
      return `<tr class="cka-${rec.mover}">
        <td>${Math.ceil(rec.ply / 2)}${rec.mover === 'w' ? '.' : '\u2026'}</td>
        <td class="cka-mv">${rec.desc.glyph} ${rec.desc.text}</td>
        <td>${tag}</td>
        <td>${loss}</td>
      </tr>`;
    });
    const newMove = state.history.length !== lastHistLen;
    if (cells) {
      tableSig = tableSigNow;
      elRows.innerHTML = cells.join('') || '<tr><td colspan="4" class="cka-pending">' + t('table.empty') + '</td></tr>';
    }
    // nota/status que mudam nao mexem na altura: rolar so quando entra ou sai lance
    if (newMove) scrollTableToEnd();
    lastHistLen = state.history.length;

    const s = computeStats();
    const line = (label, box, flag) => {
      const acc = box.accuracy == null ? '\u2013' : Math.round(box.accuracy) + '%';
      return `<div class="cka-line">
        <span>${flag} ${label}</span>
        <span><b>${acc}</b> <span style="color:#5f6a7a">\u2713 ${box.hits} \u2717 ${box.misses}</span></span>
      </div>`;
    };
    const done = state.history.filter((r) => r.status === 'done');
    const totalHits = s.w.hits + s.b.hits;
    const totalMiss = s.w.misses + s.b.misses;
    elStats.innerHTML = `
      <div class="cka-big">${t('stats.hits')} <b>${totalHits}</b><span class="cka-sep">/</span>${t('stats.misses')} <b class="cka-err">${totalMiss}</b>
        <span style="margin-left:auto;color:#5f6a7a;font-size:10px">${t('stats.moves', { n: done.length })}</span></div>
      ${line(t('stats.white'), s.w, '\u26AA')}
      ${line(t('stats.black'), s.b, '\u26AB')}
    `;

    // Extensao: badge no icone + painel lateral + notificacao de fim de partida.
    try {
      if (chrome && chrome.runtime && chrome.runtime.sendMessage) {
        const badgeText = totalMiss > 0 ? String(totalMiss) : (totalHits > 0 ? String(totalHits) : '');
        const badgeColor = totalMiss > totalHits ? '#ef4444' : '#22c55e';
        chrome.runtime.sendMessage({ type: 'setBadge', text: badgeText, color: badgeColor }).catch(() => {});
        if (suggestion && suggestion.uci) {
          const move = uciToPretty((suggestion && suggestion.uci) || (ev && ev.best));
          const note = (suggestion && suggestion.label) || '';
          const reason = suggestion && suggestion.reason ? suggestion.reason : '';
          chrome.runtime.sendMessage({ type: 'analysisUpdate', move: move, note: note, reason: reason }).catch(() => {});
        }
      }
    } catch (e) { /* ignora */ }
  }

  function uciToPretty(uci) {
    if (!uci || !/^[a-h][1-8][a-h][1-8]/.test(uci)) return t('uci.none');
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promo = uci[4];
    if (from === 'e1' && to === 'g1') return 'O-O (e1\u2192g1)';
    if (from === 'e1' && to === 'c1') return 'O-O-O (e1\u2192c1)';
    if (from === 'e8' && to === 'g8') return 'O-O (e8\u2192g8)';
    if (from === 'e8' && to === 'c8') return 'O-O-O (e8\u2192c8)';
    return from + '\u2192' + to + (promo ? '=' + t('promo.' + promo) : '');
  }

  /* ------------------------------------------------------------------ *
   * Configurações persistidas
   * ------------------------------------------------------------------ */

  function applySettings(saved) {
    if (!saved || typeof saved !== 'object') return;
    if ([8, 10, 12, 14, 16].includes(saved.depth)) settings.depth = saved.depth;
    if (typeof saved.showHint === 'boolean') settings.showHint = saved.showHint;
    if (typeof saved.minimized === 'boolean') settings.minimized = saved.minimized;
    if (typeof saved.avoidDraw === 'boolean') settings.avoidDraw = saved.avoidDraw;
    if (typeof saved.trapQueen === 'boolean') settings.trapQueen = saved.trapQueen ? 1 : 0;
    else if ([0, 1, 2].includes(saved.trapQueen)) settings.trapQueen = saved.trapQueen;
    if (typeof saved.stalemate === 'boolean') settings.stalemate = saved.stalemate;
    if (saved.engine === '10' || saved.engine === '19') settings.engine = saved.engine;
    if (LANGS.some((l) => l.id === saved.lang)) settings.lang = saved.lang;
    if (STYLES.some((s) => s.id === saved.style)) settings.style = saved.style;
    if (saved.pos && typeof saved.pos.left === 'number' && typeof saved.pos.top === 'number') settings.pos = saved.pos;
    if ([1, 2, 3, 4, 5, 6].includes(saved.copies)) settings.copies = saved.copies;
    lang = settings.lang || detectLang();
    L = STR[lang] || STR.en;
  }

  function loadSettings() {
    try {
      const raw = localStorage.getItem('cka:settings');
      if (raw) applySettings(JSON.parse(raw));
    } catch (e) { /* ignora */ }
    if (!lang) { lang = settings.lang || detectLang(); L = STR[lang] || STR.en; }
    // sincroniza com chrome.storage.sync (opcoes da extensao)
    try {
      if (chrome && chrome.storage && chrome.storage.sync) {
        chrome.storage.sync.get('ckaSettings', (res) => {
          if (res && res.ckaSettings) { applySettings(res.ckaSettings); try { renderPanel && renderPanel(); } catch (e) {} }
        });
      }
    } catch (e) { /* ignora */ }
  }

  function saveSettings() {
    try { localStorage.setItem('cka:settings', JSON.stringify(settings)); } catch (e) { /* ignora */ }
    try {
      if (chrome && chrome.runtime && chrome.runtime.sendMessage) {
        chrome.runtime.sendMessage({ type: 'syncSettings', settings: settings }).catch(() => {});
      }
    } catch (e) { /* ignora */ }
  }

  /* ------------------------------------------------------------------ *
   * Laço principal
   * ------------------------------------------------------------------ */

  let lastHref = location.href;

  // Watchdog: worker travado nao avisa, entao a sonda 'isready' e a unica forma de
  // perceber que o motor parou de responder no meio da partida.
  function healthCheck() {
    if (!engine.ready || state.paused || document.hidden) return;
    const now = Date.now();
    if (now - lastProbeAt < 6000) return;
    lastProbeAt = now;
    engine.probe(4000).then((ok) => {
      if (!ok) engine.die('motor sem resposta');
    }).catch(() => { /* a sonda resolve false */ });
  }

  function poll() {
    healthCheck();
    if (location.href !== lastHref) {
      lastHref = location.href;
      state.booted = false;
      state.pieces = null;
      state.boardEl = null;
      state.history = [];
      state.positionKeys = [];
      state.fen = null;
      render();
    }
    const board = findBoard();
    if (board !== state.boardEl) {
      // Fim de partida: o tabuleiro sumiu depois de uma partida.
      if (!board && state.boardEl && state.history && state.history.length) {
        try {
          const s = computeStats();
          const totalHits = s.w.hits + s.b.hits;
          const totalMiss = s.w.misses + s.b.misses;
          if (chrome && chrome.runtime && chrome.runtime.sendMessage) {
            chrome.runtime.sendMessage({
              type: 'notify',
              title: 'ChessKid Assistant',
              message: 'Partida encerrada. Acertos: ' + totalHits + '  Erros: ' + totalMiss
            }).catch(() => {});
          }
        } catch (e) { /* ignora */ }
      }
      state.boardEl = board;
      state.booted = false;
      state.pieces = null;
      render();
    }
    if (!board) return;
    // O site pode recriar/limpar o tabuleiro (arrasto, animacao) e levar a seta junto.
    if (arrowKey && (!arrowEl || arrowEl.parentElement !== board)) render();
    const map = readPieces(board);
    if (map.size < 2) return;
    onBoardMap(map);
  }

  async function start() {
    loadSettings();
    // Mensagens da extensao (opcoes, atalho).
    try {
      if (chrome && chrome.runtime && chrome.runtime.onMessage) {
        chrome.runtime.onMessage.addListener((msg) => {
          if (!msg || !msg.type) return;
          if (msg.type === 'settingsUpdated' && msg.settings) {
            applySettings(msg.settings);
            try { saveSettings(); } catch (e) {}
            try { renderPanel && renderPanel(); } catch (e) {}
            try { render && render(); } catch (e) {}
          }
          if (msg.type === 'togglePanel') {
            try {
              const p = document.getElementById('cka-panel');
              if (p) p.style.display = (p.style.display === 'none' ? '' : 'none');
            } catch (e) {}
          }
        });
      }
    } catch (e) { /* ignora */ }
    loadEvalStore();
    buildPanel();
    showDisclaimer();
    render();
    checkUpdate();
    setInterval(checkUpdate, 6 * 60 * 60 * 1000);
    setInterval(poll, 200);
    poll();

    try {
      await engine.init();
      state.engineError = null;
      render();
      ensureExtras(); // as cópias extras não seguram a dica
      if (state.fen) enqueueCurrent();
    } catch (err) {
      state.engineError = err;
      console.warn('[ChessKid Assistente] Stockfish não carregou:', err && err.message);
      render();
      scheduleRecovery(); // tenta de novo em segundo plano (CDN instavel, worker morto)
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
})();
