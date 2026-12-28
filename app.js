/*
  Entregas do Dia — lógica do app
  ------------------------------------------------------------
  Organização deste arquivo (procure pelos títulos ===):
    1. Utilidades (formatar dinheiro, datas, etc.)
    2. Dados: ler e salvar no aparelho (localStorage)
    3. Mapas e endereços (OpenStreetMap, gratuito)
    4. Pedidos: formulário e lista
    5. Rota: calcular a melhor ordem e mostrar no mapa
    6. Relatório: resumo, PDF e histórico
    7. Ajustes e backup
    8. Navegação entre abas e inicialização
*/
'use strict';
{

// ================= 1. UTILIDADES =================

const $ = (seletor) => document.querySelector(seletor);

const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const dinheiro = (v) => moeda.format(Number(v) || 0);

// Evita que textos digitados virem HTML (segurança básica).
function esc(texto) {
  return String(texto ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function novoId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

// Data de hoje no fuso do aparelho, no formato AAAA-MM-DD.
function hojeISO(d = new Date()) {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${dia}`;
}

// Soma dias a uma data "AAAA-MM-DD" (sem problema de fuso).
function somarDias(iso, n) {
  const [a, m, d] = iso.split('-').map(Number);
  return hojeISO(new Date(a, m - 1, d + n));
}
// "Hoje", "Amanhã", "Ontem" ou o dia da semana; com a data curta: "Amanhã · qua, 09/12"
function rotuloDia(iso, comData = true) {
  const hoje = hojeISO();
  const [a, m, d] = iso.split('-').map(Number);
  const semana = new Date(a, m - 1, d).toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
  const data = `${semana}, ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
  const nome = iso === hoje ? 'Hoje' : iso === somarDias(hoje, 1) ? 'Amanhã' : iso === somarDias(hoje, -1) ? 'Ontem' : '';
  if (!nome) return data.charAt(0).toUpperCase() + data.slice(1);
  return comData ? `${nome} · ${data}` : nome;
}

// "2026-12-02" -> "quarta-feira, 02/12/2026"
function dataLonga(iso) {
  const [a, m, d] = iso.split('-').map(Number);
  return new Date(a, m - 1, d).toLocaleDateString('pt-BR', {
    weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric'
  });
}
function dataCurta(iso) {
  const [a, m, d] = iso.split('-');
  return `${d}/${m}/${a}`;
}
function hora(isoCompleto) {
  if (!isoCompleto) return '';
  return new Date(isoCompleto).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function km(metros) {
  const v = (Number(metros) || 0) / 1000;
  return v.toLocaleString('pt-BR', { maximumFractionDigits: v < 100 ? 1 : 0 }) + ' km';
}
function duracao(ms) {
  const min = Math.round((Number(ms) || 0) / 60000);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const resto = min % 60;
  return resto ? `${h} h ${resto} min` : `${h} h`;
}

// Aceita "12,50", "1.234,56", "R$ 30" ou "30.5" e devolve um número.
function lerValor(texto) {
  let s = String(texto || '').replace(/[R$\s]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
}

// Aviso rápido que aparece embaixo da tela.
let timerToast = null;
function avisar(msg, tipo = '') {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'toast visivel ' + tipo;
  clearTimeout(timerToast);
  timerToast = setTimeout(() => { t.className = 'toast'; }, tipo === 'erro' ? 6000 : 3200);
}

// Baixa um arquivo gerado pelo app (PDF ou backup).
function baixarArquivo(blob, nome) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// Converte um objeto de coordenada (com lat/lng como número ou função) em {lat, lng} simples.
function paraLatLng(p) {
  if (!p) return null;
  if (p.position) p = p.position;
  const lat = typeof p.lat === 'function' ? p.lat() : p.lat;
  const lng = typeof p.lng === 'function' ? p.lng() : p.lng;
  return (typeof lat === 'number' && typeof lng === 'number') ? { lat, lng } : null;
}

function posicaoAtual() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Este aparelho não informa a localização.'));
    navigator.geolocation.getCurrentPosition(
      // precisaoM: margem de erro informada pelo aparelho, em metros (computador costuma errar muito).
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, precisaoM: Math.round(pos.coords.accuracy || 0) }),
      () => reject(new Error('Não consegui pegar sua localização. Verifique se o GPS e a permissão estão ligados.')),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 }
    );
  });
}

// ================= 2. DADOS NO APARELHO =================

const CHAVES = {
  pedidos: 'entregas.pedidos',
  rota: 'entregas.rota',      // versão antiga (uma rota só)
  rotas: 'entregas.rotas',    // uma rota por dia: { "2026-12-09": {...} }
  config: 'entregas.config',
  historico: 'entregas.historico',
  cidades: 'entregas.cidades',
  clientes: 'entregas.clientes',
  proximoCodigo: 'entregas.proximoCodigo'
};

function ler(chave, padrao) {
  try {
    const v = localStorage.getItem(chave);
    return v ? JSON.parse(v) : padrao;
  } catch (e) {
    return padrao;
  }
}
function gravar(chave, valor) {
  try {
    localStorage.setItem(chave, JSON.stringify(valor));
  } catch (e) {
    avisar('Não foi possível salvar no aparelho (memória cheia?).', 'erro');
  }
}

/*
  Formato de um pedido:
  { id, cliente, endereco, lat, lng,
    itens: [{ produto, quantidade, preco }],   // preco = preço de uma unidade
    obs,                                        // observação livre (opcional)
    pagamento: '' | 'pix' | 'credito' | 'debito' | 'dinheiro' | 'fiado',  // '' = ainda não informado
    valor, quantidade,                          // totais, calculados a partir dos itens
    status: 'pendente' | 'entregue', criadoEm, entregueEm }

  Formato da rota calculada:
  { ordem: [ids na melhor sequência], trechos: [{distanciaM, duracaoMs}],
    distanciaM, duracaoMs, caminho: [{lat,lng}], origemTexto, calculadaEm }
*/

const centavos = (v) => Math.round(v * 100) / 100;

// Recalcula o valor total e o número de itens a partir da lista de produtos.
function recalcularTotais(p) {
  p.valor = centavos(p.itens.reduce((s, i) => s + i.quantidade * i.preco, 0));
  p.quantidade = p.itens.reduce((s, i) => s + i.quantidade, 0);
  return p;
}

// Pedidos da versão antiga (só "descrição" e valor total) viram um pedido com lista de produtos.
/*
  Status do pedido, na ordem do dia a dia:
  pendente -> em preparação -> pronto para entrega -> entregue
*/
const STATUS = {
  pendente: 'Pendente',
  preparando: 'Em preparação',
  pronto: 'Pronto para entrega',
  entregue: 'Entregue'
};
const ORDEM_STATUS = ['pendente', 'preparando', 'pronto', 'entregue'];

// Formas de pagamento, na ordem em que aparecem nas listas e nos totais.
const PAGAMENTOS = {
  pix: 'Pix',
  credito: 'Cartão crédito',
  debito: 'Cartão débito',
  dinheiro: 'Dinheiro',
  fiado: 'Fiado'
};
const SEM_PAGAMENTO = 'Não informado';
// O endereço é opcional: pedidos e clientes podem ficar sem ele.
const textoEndereco = (x) => x.endereco || (x.lat != null ? 'Local marcado no mapa' : 'Não informado');
const nomePagamento = (p) => PAGAMENTOS[p.pagamento] || SEM_PAGAMENTO;

function normalizarPedido(p) {
  if (!Array.isArray(p.itens) || !p.itens.length) {
    const qtd = Number(p.quantidade) || 1;
    const valor = Number(p.valor) || 0;
    const unitario = valor / qtd;
    p.itens = Math.abs(unitario * 100 - Math.round(unitario * 100)) < 1e-6
      ? [{ produto: p.descricao || 'Pedido', quantidade: qtd, preco: centavos(unitario) }]
      : [{ produto: `${p.descricao || 'Pedido'} (${qtd} un.)`, quantidade: 1, preco: valor }];
  }
  p.obs = p.obs || '';
  if (!PAGAMENTOS[p.pagamento]) p.pagamento = ''; // pedidos antigos não tinham forma de pagamento
  // Data da entrega (pedidos antigos ficam para o dia em que foram entregues, ou para hoje).
  if (!p.dataEntrega) p.dataEntrega = p.entregueEm ? hojeISO(new Date(p.entregueEm)) : hojeISO();
  if (!STATUS[p.status]) p.status = 'pendente';
  delete p.descricao;
  return recalcularTotais(p);
}

// Um dia do histórico não precisa do desenho da rota no mapa (é o que mais ocupa espaço).
function normalizarDia(h) {
  h.pedidos = (h.pedidos || []).map(normalizarPedido);
  if (h.rota) delete h.rota.caminho;
  return h;
}

const estado = {
  pedidos: ler(CHAVES.pedidos, []).map(normalizarPedido),
  rotas: ler(CHAVES.rotas, {}),  // rotas calculadas, uma por dia
  diaSel: hojeISO(),             // dia escolhido na barra de cima
  vista: 'dia',                  // 'dia' ou 'proximos'
  filtroStatus: 'todos',
  config: Object.assign({ base: '', baseLat: null, baseLng: null }, ler(CHAVES.config, {})),
  historico: ler(CHAVES.historico, []).map(normalizarDia), // versões antigas; o histórico novo fica no IndexedDB
  editandoId: null,
  enderecoEscolhido: null, // {lat, lng} do endereço que está no formulário
  clientes: ler(CHAVES.clientes, []),
  proximoCodigo: ler(CHAVES.proximoCodigo, 1),
  clienteVinculado: null // código do cliente escolhido no formulário de pedido
};

function salvarPedidos() { gravar(CHAVES.pedidos, estado.pedidos); }
function salvarRota() { gravar(CHAVES.rotas, estado.rotas); }

// "estado.rota" é sempre a rota do dia escolhido (assim o resto do código não precisa saber de datas).
Object.defineProperty(estado, 'rota', {
  get() { return estado.rotas[estado.diaSel] || null; },
  set(valor) {
    if (valor) { valor.dia = estado.diaSel; estado.rotas[estado.diaSel] = valor; }
    else delete estado.rotas[estado.diaSel];
  }
});
// Traz a rota da versão antiga para o dia de hoje e descarta rotas de dias que já passaram.
{
  const antiga = ler(CHAVES.rota, null);
  if (antiga && !estado.rotas[hojeISO()]) estado.rotas[hojeISO()] = antiga;
  try { localStorage.removeItem(CHAVES.rota); } catch (e) { /* sem problema */ }
  const limite = somarDias(hojeISO(), -3);
  Object.keys(estado.rotas).forEach((dia) => { if (dia < limite) delete estado.rotas[dia]; });
  gravar(CHAVES.rotas, estado.rotas);
}
function salvarConfig() { gravar(CHAVES.config, estado.config); }
function salvarClientes() {
  gravar(CHAVES.clientes, estado.clientes);
  gravar(CHAVES.proximoCodigo, estado.proximoCodigo);
}
// Segurança: o próximo código é sempre maior que qualquer código já usado.
estado.proximoCodigo = Math.max(estado.proximoCodigo, ...estado.clientes.map((c) => c.codigo + 1), 1);

const codigoTexto = (n) => String(n).padStart(3, '0'); // 4 -> "004"
const clientePorCodigo = (n) => estado.clientes.find((c) => c.codigo === Number(n));
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
// Nome com o código na frente, para relatórios: "004 - Maria Souza"
const nomeComCodigo = (p) => (p.codigoCliente != null ? codigoTexto(p.codigoCliente) + ' - ' : '') + p.cliente;
/*
  O histórico de dias finalizados cresce todo dia, então fica no IndexedDB,
  um armazenamento do navegador com muito mais espaço que o localStorage.
  (Pedidos do dia, rota e ajustes são pequenos e continuam no localStorage.)
*/
let usarLocalStorageNoHistorico = false; // plano B, se o IndexedDB não existir
let promessaBanco = null;
function abrirBanco() {
  if (!promessaBanco) {
    promessaBanco = new Promise((resolve, reject) => {
      const pedido = indexedDB.open('entregas-do-dia', 1);
      pedido.onupgradeneeded = () => pedido.result.createObjectStore('dados');
      pedido.onsuccess = () => resolve(pedido.result);
      pedido.onerror = () => reject(pedido.error);
    });
  }
  return promessaBanco;
}
async function lerBanco(chave) {
  const db = await abrirBanco();
  return new Promise((resolve, reject) => {
    const req = db.transaction('dados').objectStore('dados').get(chave);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function gravarBanco(chave, valor) {
  const db = await abrirBanco();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('dados', 'readwrite');
    tx.objectStore('dados').put(valor, chave);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function salvarHistorico() {
  if (usarLocalStorageNoHistorico) { gravar(CHAVES.historico, estado.historico); return Promise.resolve(); }
  return gravarBanco('historico', estado.historico)
    .catch(() => avisar('Não consegui salvar o histórico no aparelho. Exporte um backup em Ajustes.', 'erro'));
}

// Carrega o histórico do IndexedDB (e traz para lá o que estava no localStorage em versões antigas).
async function carregarHistorico() {
  try {
    const salvo = await lerBanco('historico');
    if (Array.isArray(salvo)) {
      estado.historico = salvo.map(normalizarDia);
    } else if (estado.historico.length) {
      await gravarBanco('historico', estado.historico);
    }
    localStorage.removeItem(CHAVES.historico);
  } catch (e) {
    usarLocalStorageNoHistorico = true;
  }
}

const pedidoPorId = (id) => estado.pedidos.find((p) => p.id === id);
// Tudo abaixo vale para o DIA ESCOLHIDO (rota, relatório e lista do dia).
const pedidosDoDia = (dia = estado.diaSel) => estado.pedidos.filter((p) => p.dataEntrega === dia);
const pendentes = () => pedidosDoDia().filter((p) => p.status !== 'entregue'); // ainda a entregar
const entregues = () => pedidosDoDia().filter((p) => p.status === 'entregue');
// Pedidos de dias que já passaram e não foram entregues.
const atrasados = () => estado.pedidos.filter((p) => p.dataEntrega < hojeISO() && p.status !== 'entregue');

// ================= 3. MAPAS E ENDEREÇOS (OpenStreetMap, gratuito) =================
/*
  Serviços usados, todos gratuitos e sem chave:
  - Leaflet: a biblioteca que desenha o mapa na tela.
  - OpenStreetMap: as imagens do mapa.
  - Nominatim: transforma o endereço digitado em coordenadas (latitude/longitude).
    Regras de uso: no máximo 1 busca por segundo e nada de sugestões automáticas
    enquanto a pessoa digita. Por isso existe o botão "Localizar".
  - OSRM (seção 5): calcula o caminho e a melhor ordem das paradas.
*/
const LEAFLET_JS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
const LEAFLET_CSS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
const CREDITOS_MAPA = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' +
  ' · <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener">corrigir o mapa</a>';

let promessaLeaflet = null;
function carregarLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  if (!promessaLeaflet) {
    promessaLeaflet = new Promise((resolve, reject) => {
      const css = document.createElement('link');
      css.rel = 'stylesheet';
      css.href = LEAFLET_CSS;
      document.head.appendChild(css);
      const s = document.createElement('script');
      s.src = LEAFLET_JS;
      s.onload = () => resolve(window.L);
      s.onerror = () => {
        promessaLeaflet = null;
        s.remove();
        reject(new Error('Sem internet para carregar o mapa.'));
      };
      document.head.appendChild(s);
    });
  }
  return promessaLeaflet;
}

// Guardamos os mapas criados para reajustá-los quando a aba aparece
// (um mapa criado numa aba escondida fica com tamanho zero).
const mapasCriados = new Set();

function criarMapa(elemento, centro, zoom) {
  const m = L.map(elemento).setView([centro.lat, centro.lng], zoom);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: CREDITOS_MAPA }).addTo(m);
  m._vista = { lat: centro.lat, lng: centro.lng, zoom };
  mapasCriados.add(m);
  return m;
}

function reajustarMapas() {
  mapasCriados.forEach((m) => {
    if (!m.getContainer().offsetWidth) return; // mapa escondido
    m.invalidateSize();
    if (m._vista) m.setView([m._vista.lat, m._vista.lng], m._vista.zoom);
  });
}

function centroPadrao() {
  const { baseLat, baseLng } = estado.config;
  return baseLat != null ? { lat: baseLat, lng: baseLng } : { lat: -14.2, lng: -51.9 };
}

function iconePino(texto, classe) {
  return L.divIcon({
    className: 'icone-pino',
    html: `<div class="pino ${classe || ''}"><span>${esc(texto)}</span></div>`,
    iconSize: [32, 32],
    iconAnchor: [16, 39]
  });
}

// ---- Busca de endereço (Nominatim) ----
const cacheBuscas = new Map();
let ultimaBusca = 0;

// Respeita o limite de 1 consulta por segundo do Nominatim (cada chamada reserva a sua vez).
async function esperarVez() {
  const agora = Date.now();
  const vez = Math.max(agora, ultimaBusca + 1100);
  ultimaBusca = vez;
  if (vez > agora) await new Promise((r) => setTimeout(r, vez - agora));
}

async function buscarEndereco(texto) {
  const q = texto.trim();
  if (cacheBuscas.has(q)) return cacheBuscas.get(q);
  await esperarVez();

  const params = new URLSearchParams({ format: 'jsonv2', q, countrycodes: 'br', limit: '5', addressdetails: '1', 'accept-language': 'pt-BR' });
  const { baseLat, baseLng } = estado.config;
  if (baseLat != null) {
    // Dá preferência a resultados perto do ponto de saída (sem excluir os outros).
    params.set('viewbox', [baseLng - 0.4, baseLat + 0.4, baseLng + 0.4, baseLat - 0.4].join(','));
  }
  let resp;
  try {
    resp = await fetch('https://nominatim.openstreetmap.org/search?' + params);
  } catch (e) {
    throw new Error('Sem internet para buscar o endereço.');
  }
  if (!resp.ok) throw new Error('A busca de endereços não respondeu agora. Tente de novo em instantes.');
  const dados = await resp.json();
  const lista = dados.map((d) => ({ texto: d.display_name, lat: Number(d.lat), lng: Number(d.lon), precisao: precisaoDoResultado(d, q) }));
  cacheBuscas.set(q, lista);
  return lista;
}

/*
  Quão perto da casa o resultado da busca chegou (campo place_rank do Nominatim):
  - 'exato': achou o número da casa ou o prédio;
  - 'rua': achou só a rua (o pino fica em algum ponto dela);
  - 'aproximado': achou só o bairro ou a cidade (o pino NÃO está na casa).
  Um pino arrastado ou marcado à mão vira 'manual' (confirmado pela pessoa).
*/
function precisaoDoResultado(d, texto) {
  const rank = Number(d.place_rank) || 0;
  if (rank >= 30 || ['house', 'building'].includes(d.addresstype)) {
    // Uma loja ou prédio da mesma rua não serve: o número precisa ser o que foi digitado.
    const numero = String((d.address && d.address.house_number) || '').toLowerCase();
    const digitados = texto.toLowerCase().match(/\d+[a-z]?/g) || [];
    return !temNumero(texto) || digitados.includes(numero) ? 'exato' : 'rua';
  }
  if (rank >= 26) return 'rua';
  return 'aproximado';
}
const MENSAGEM_PRECISAO = {
  exato: 'Encontrado com o número da casa.',
  rua: 'Encontrei a rua, mas não o número: arraste o pino até a casa certa.',
  aproximado: 'Atenção: encontrei só o bairro ou a cidade, o pino NÃO está na casa. Arraste até o local certo ou use "Marcar o local no mapa".'
};

// "Rua X, 10, Bairro, Fortaleza, Região..., Ceará, Brasil" -> as 4 primeiras partes
const textoCurto = (t) => String(t).split(',').slice(0, 4).join(',').trim();

/*
  Componente reutilizável de endereço: campo + botão Localizar + lista de
  resultados + mini-mapa com pino arrastável. Usado no pedido e no ponto de saída.
  Os elementos seguem o padrão de ids: prefixo, prefixo-buscar, prefixo-resultados,
  prefixo-dica, prefixo-mapa e prefixo-manual.
*/
function criarSeletorEndereco(prefixo, aoDefinir) {
  const input = $('#' + prefixo);
  const botao = $('#' + prefixo + '-buscar');
  const lista = $('#' + prefixo + '-resultados');
  const dica = $('#' + prefixo + '-dica');
  const caixaMapa = $('#' + prefixo + '-mapa');
  const botaoManual = $('#' + prefixo + '-manual');
  let mini = null;
  let pino = null;
  let resultados = [];

  const mostrarDica = (txt, ok) => { dica.textContent = txt; dica.className = 'dica' + (ok ? ' ok' : ''); };

  function limpar() {
    lista.innerHTML = '';
    resultados = [];
    caixaMapa.hidden = true;
    mostrarDica('');
  }

  function definir(pos, mensagem, alerta) {
    aoDefinir({ lat: pos.lat, lng: pos.lng, precisao: pos.precisao || null });
    if (mini) mini._vista = { lat: pos.lat, lng: pos.lng, zoom: mini.getZoom() };
    mostrarDica(mensagem || 'Local confirmado.', !alerta);
    dica.classList.toggle('alerta', !!alerta);
  }

  async function mostrarMapa(pos, zoom) {
    await carregarLeaflet();
    caixaMapa.hidden = false;
    if (!mini) {
      mini = criarMapa(caixaMapa, pos, zoom);
      pino = L.marker([pos.lat, pos.lng], { draggable: true, icon: iconePino('', '') }).addTo(mini);
      pino.on('dragend', () => {
        const p = pino.getLatLng();
        definir({ lat: p.lat, lng: p.lng, precisao: 'manual' }, 'Posição ajustada no mapa.');
      });
      mini.on('click', (e) => {
        pino.setLatLng(e.latlng);
        definir({ lat: e.latlng.lat, lng: e.latlng.lng, precisao: 'manual' }, 'Local marcado no mapa.');
      });
    } else {
      pino.setLatLng([pos.lat, pos.lng]);
    }
    mini._vista = { lat: pos.lat, lng: pos.lng, zoom };
    mini.invalidateSize();
    mini.setView([pos.lat, pos.lng], zoom);
  }

  async function escolher(r) {
    lista.innerHTML = '';
    const impreciso = r.precisao === 'rua' || r.precisao === 'aproximado';
    definir(r, textoCurto(r.texto) + '. ' + (MENSAGEM_PRECISAO[r.precisao] || 'Confira o pino e arraste se precisar.'), impreciso);
    try { await mostrarMapa(r, 17); } catch (e) { /* sem mapa: a posição já ficou guardada */ }
  }

  async function buscar() {
    const q = input.value.trim();
    if (q.length < 5) { mostrarDica('Digite o endereço primeiro (rua, número, bairro e cidade).'); return; }
    const textoBotao = botao.textContent;
    botao.disabled = true;
    botao.textContent = 'Buscando…';
    try {
      resultados = await buscarEndereco(q);
      if (!resultados.length) {
        lista.innerHTML = '';
        mostrarDica('Não encontrei. Tente só rua, bairro e cidade, ou use "Marcar o local no mapa".');
        return;
      }
      if (resultados.length === 1) { await escolher(resultados[0]); return; }
      const selo = { exato: '', rua: ' <span class="selo">só a rua</span>', aproximado: ' <span class="selo forte">só bairro/cidade</span>' };
      lista.innerHTML = resultados.map((r, i) => `<li><button type="button" data-i="${i}">${esc(r.texto)}${selo[r.precisao] || ''}</button></li>`).join('');
      mostrarDica('Toque no endereço certo:');
    } catch (e) {
      mostrarDica(e.message);
    } finally {
      botao.disabled = false;
      botao.textContent = textoBotao;
    }
  }

  lista.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-i]');
    if (b) escolher(resultados[Number(b.dataset.i)]);
  });
  botao.addEventListener('click', buscar);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); buscar(); } });
  // Mudou o texto? O local antigo deixa de valer até localizar de novo.
  input.addEventListener('input', () => { aoDefinir(null); limpar(); });
  if (botaoManual) {
    botaoManual.addEventListener('click', async () => {
      lista.innerHTML = '';
      try {
        await mostrarMapa(centroPadrao(), estado.config.baseLat != null ? 14 : 4);
        mostrarDica('Toque no mapa no local exato (dá para aproximar com os dedos).');
      } catch (e) {
        mostrarDica(e.message);
      }
    });
  }

  return {
    limpar,
    // Mostra um local já salvo (ao editar).
    mostrar(pos, mensagem) {
      const impreciso = pos.precisao === 'aproximado' || (pos.precisaoM && pos.precisaoM > 100);
      definir(pos, impreciso ? mensagem + ' ' + (pos.precisaoM > 100
        ? `A localização veio com margem de erro de ${km(pos.precisaoM)}: confira e arraste o pino.`
        : MENSAGEM_PRECISAO.aproximado) : mensagem, impreciso);
      mostrarMapa(pos, 17).catch(() => {});
    },
    // Usado ao salvar sem ter tocado em Localizar: pega o primeiro resultado.
    async buscarPrimeiro() {
      const r = await buscarEndereco(input.value.trim());
      if (!r.length) return null;
      await escolher(r[0]);
      return r[0];
    }
  };
}

// ---- Mapa da rota ----
let mapaRota = null;
let camadaRota = null;

async function desenharRotaNoMapa() {
  const r = estado.rota;
  if (!r) return;
  try {
    await carregarLeaflet();
  } catch (e) {
    return;
  }
  const el = $('#mapa');
  if (!mapaRota) {
    el.innerHTML = '';
    mapaRota = criarMapa(el, centroPadrao(), 12);
    mapaRota.attributionControl.addAttribution('Rotas: <a href="https://routing.openstreetmap.de/about.html" target="_blank" rel="noopener">OSRM · FOSSGIS</a>');
  }
  mapaRota.invalidateSize();
  if (camadaRota) camadaRota.remove();
  camadaRota = L.featureGroup().addTo(mapaRota);

  if (r.caminho && r.caminho.length) {
    L.polyline(r.caminho.map((p) => [p.lat, p.lng]), {
      color: '#e8590c', weight: 5, opacity: 0.9, dashArray: r.aproximada ? '8 10' : null
    }).addTo(camadaRota);
  }
  if (r.origemPos) L.marker([r.origemPos.lat, r.origemPos.lng], { icon: iconePino('S', 'base'), title: r.origemTexto }).addTo(camadaRota);
  if (r.destinoPos && (!r.origemPos || distanciaReta(r.origemPos, r.destinoPos) > 30)) {
    L.marker([r.destinoPos.lat, r.destinoPos.lng], { icon: iconePino('S', 'base'), title: r.destinoTexto }).addTo(camadaRota);
  }
  r.ordem.forEach((id, i) => {
    const p = pedidoPorId(id);
    if (!p || p.lat == null) return;
    L.marker([p.lat, p.lng], {
      icon: iconePino(String(i + 1), p.status === 'entregue' ? 'entregue' : ''),
      title: `${i + 1}. ${p.cliente}`
    }).addTo(camadaRota);
  });

  const limites = camadaRota.getBounds();
  if (limites.isValid()) {
    mapaRota.fitBounds(limites, { padding: [30, 30] });
    const c = mapaRota.getCenter();
    mapaRota._vista = { lat: c.lat, lng: c.lng, zoom: mapaRota.getZoom() };
  }
}

function limparMapa() {
  if (camadaRota) { camadaRota.remove(); camadaRota = null; }
}

// ================= 4. PEDIDOS =================

const form = $('#form-pedido');
const campos = {
  cliente: $('#f-cliente'),
  endereco: $('#f-endereco'),
  obs: $('#f-obs'),
  pagamento: $('#f-pagamento')
};

// Quando o local do endereço é definido (Localizar, pino ou toque no mapa), guardamos aqui.
const seletorPedido = criarSeletorEndereco('f-endereco', (pos) => { estado.enderecoEscolhido = pos; });

// ---- Lista de produtos do pedido ----
const caixaItens = $('#f-itens');
const valorNoCampo = (v) => Number(v).toFixed(2).replace('.', ',');
const chaveProduto = (nome) => String(nome).trim().toLowerCase();

// Catálogo: todos os produtos já vendidos, com o último preço usado.
// Serve para sugerir o nome e preencher o preço sozinho.
function catalogo() {
  const mapa = new Map();
  const todos = [...[...estado.historico].reverse().flatMap((h) => h.pedidos), ...estado.pedidos];
  todos.forEach((p) => (p.itens || []).forEach((i) => {
    if (i.produto) mapa.set(chaveProduto(i.produto), { nome: i.produto, preco: i.preco });
  }));
  return mapa;
}

function renderizarCatalogo() {
  const opcoes = [...catalogo().values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  $('#catalogo-produtos').innerHTML = opcoes.map((o) => `<option value="${esc(o.nome)}"></option>`).join('');
}

function adicionarLinhaItem(item = {}) {
  const linha = document.createElement('div');
  linha.className = 'item-linha';
  linha.innerHTML = `
    <label class="mini nome"><span>Produto</span>
      <input data-campo="nome" list="catalogo-produtos" placeholder="Ex.: Botijão 13 kg" autocomplete="off"></label>
    <label class="mini"><span>Quantidade</span>
      <input data-campo="qtd" type="number" inputmode="numeric" min="1" step="1"></label>
    <label class="mini"><span>Preço de cada (R$)</span>
      <input data-campo="preco" inputmode="decimal" placeholder="0,00" autocomplete="off"></label>
    <button type="button" class="remover" aria-label="Remover produto" title="Remover produto">×</button>`;
  linha.querySelector('[data-campo="nome"]').value = item.produto || '';
  linha.querySelector('[data-campo="qtd"]').value = item.quantidade || 1;
  linha.querySelector('[data-campo="preco"]').value = item.preco != null ? valorNoCampo(item.preco) : '';
  caixaItens.appendChild(linha);
  atualizarItens();
  return linha;
}

function lerItens() {
  return [...caixaItens.querySelectorAll('.item-linha')].map((l) => {
    const precoTexto = l.querySelector('[data-campo="preco"]').value.trim();
    return {
      linha: l,
      produto: l.querySelector('[data-campo="nome"]').value.trim(),
      quantidade: Number(l.querySelector('[data-campo="qtd"]').value),
      precoTexto,
      preco: precoTexto ? lerValor(precoTexto) : NaN
    };
  });
}

// Atualiza o total na tela e impede remover a última linha.
function atualizarItens() {
  const linhas = caixaItens.querySelectorAll('.item-linha');
  linhas.forEach((l) => { l.querySelector('.remover').disabled = linhas.length === 1; });
  const total = lerItens().reduce((s, i) => (
    Number.isFinite(i.preco) && i.quantidade > 0 ? s + i.quantidade * i.preco : s), 0);
  $('#f-total').textContent = dinheiro(total);
}

caixaItens.addEventListener('input', (e) => {
  const campo = e.target;
  if (campo.dataset.campo === 'nome') {
    // Produto já conhecido e preço vazio? Preenche com o último preço usado.
    const conhecido = catalogo().get(chaveProduto(campo.value));
    const campoPreco = campo.closest('.item-linha').querySelector('[data-campo="preco"]');
    if (conhecido && !campoPreco.value.trim()) campoPreco.value = valorNoCampo(conhecido.preco);
  }
  campo.removeAttribute('aria-invalid');
  atualizarItens();
});
caixaItens.addEventListener('click', (e) => {
  const botao = e.target.closest('.remover');
  if (botao && caixaItens.children.length > 1) {
    botao.closest('.item-linha').remove();
    atualizarItens();
  }
});
$('#btn-add-item').addEventListener('click', () => {
  adicionarLinhaItem().querySelector('[data-campo="nome"]').focus();
});

function validarFormulario() {
  const erros = [];
  form.querySelectorAll('[aria-invalid]').forEach((c) => c.removeAttribute('aria-invalid'));
  const marcar = (el) => el.setAttribute('aria-invalid', 'true');
  if (!campos.cliente.value.trim()) { erros.push('o nome do cliente'); marcar(campos.cliente); }
  // Endereço é opcional; se for preenchido, precisa dar para localizar.
  const textoEnd = campos.endereco.value.trim();
  if (textoEnd && textoEnd.length < 5) { erros.push('o endereço completo (ou deixe em branco)'); marcar(campos.endereco); }
  if (!$('#f-data').value) { erros.push('a data da entrega'); marcar($('#f-data')); }

  // Linhas totalmente vazias são ignoradas.
  const itens = lerItens().filter((i) => i.produto || i.precoTexto);
  if (!itens.length) {
    erros.push('pelo menos um produto');
    marcar(caixaItens.querySelector('[data-campo="nome"]'));
  }
  let itemInvalido = false;
  itens.forEach((i) => {
    if (!i.produto) { itemInvalido = true; marcar(i.linha.querySelector('[data-campo="nome"]')); }
    if (!Number.isInteger(i.quantidade) || i.quantidade < 1) { itemInvalido = true; marcar(i.linha.querySelector('[data-campo="qtd"]')); }
    if (!Number.isFinite(i.preco) || i.preco < 0) { itemInvalido = true; marcar(i.linha.querySelector('[data-campo="preco"]')); }
  });
  if (itemInvalido) erros.push('nome, quantidade e preço de cada produto');
  return { erros, itens: itens.map(({ produto, quantidade, preco }) => ({ produto, quantidade, preco: centavos(preco) })) };
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const { erros, itens } = validarFormulario();
  if (erros.length) {
    $('#erro-form').textContent = 'Preencha ' + erros.join(', ') + '.';
    return;
  }
  $('#erro-form').textContent = '';

  // Sem local definido? Tenta localizar automaticamente pelo texto do endereço.
  if (!estado.enderecoEscolhido && campos.endereco.value.trim()) {
    const botao = $('#btn-salvar');
    const textoBotao = botao.textContent;
    botao.disabled = true;
    botao.textContent = 'Localizando endereço…';
    let achou = null;
    try { achou = await seletorPedido.buscarPrimeiro(); } catch (err) { /* tratado abaixo */ }
    botao.disabled = false;
    botao.textContent = textoBotao;
    if (!achou) {
      $('#erro-form').textContent = 'Não encontrei esse endereço no mapa. Toque em "Marcar o local no mapa" e indique o ponto da entrega, ou deixe o endereço em branco.';
      campos.endereco.setAttribute('aria-invalid', 'true');
      return;
    }
    $('#erro-form').textContent = '';
  }

  const local = estado.enderecoEscolhido; // null = pedido sem endereço
  const nome = campos.cliente.value.trim();
  const endereco = campos.endereco.value.trim();
  const vinculo = codigoParaPedido(nome, endereco, local);
  const dataEntrega = $('#f-data').value || estado.diaSel;
  const dados = recalcularTotais({
    dataEntrega,
    cliente: nome,
    endereco,
    codigoCliente: vinculo.codigo,
    itens,
    obs: campos.obs.value.trim(),
    pagamento: campos.pagamento.value,
    lat: local ? local.lat : null,
    lng: local ? local.lng : null,
    precisao: local ? local.precisao || null : null
  });
  const sobreCliente = vinculo.novo ? ` Cliente salvo na agenda com o código ${codigoTexto(vinculo.codigo)}.` : '';

  if (estado.editandoId) {
    const p = pedidoPorId(estado.editandoId);
    if (p) {
      const mudouLocal = p.lat !== dados.lat || p.lng !== dados.lng;
      const rotaDoDia = estado.rotas[p.dataEntrega];
      if ((mudouLocal || p.dataEntrega !== dados.dataEntrega) && rotaDoDia && rotaDoDia.ordem.includes(p.id)) {
        rotaDoDia.alterada = true;
        salvarRota();
      }
      Object.assign(p, dados);
    }
    avisar(`Pedido atualizado (${rotuloDia(dataEntrega)}).` + sobreCliente, 'ok');
  } else {
    const rotaDoDia = estado.rotas[dataEntrega];
    if (rotaDoDia && local) { rotaDoDia.alterada = true; salvarRota(); } // sem endereço não entra na rota
    estado.pedidos.push(Object.assign({
      id: novoId(),
      status: 'pendente',
      criadoEm: new Date().toISOString(),
      entregueEm: null
    }, dados));
    avisar(`Pedido adicionado para ${rotuloDia(dataEntrega)}.` + sobreCliente, 'ok');
  }
  salvarPedidos();
  limparFormulario();
  renderizarTudo();
  if (vinculo.novo) renderizarClientes();
});

function atualizarDicaData() {
  const v = $('#f-data').value;
  $('#f-data-dica').textContent = v ? 'Entrega: ' + rotuloDia(v) + (v < hojeISO() ? ' (data que já passou)' : '') : '';
}
$('#f-data').addEventListener('input', atualizarDicaData);

function limparFormulario() {
  form.reset();
  caixaItens.innerHTML = '';
  adicionarLinhaItem();
  estado.editandoId = null;
  estado.enderecoEscolhido = null;
  seletorPedido.limpar();
  estado.clienteVinculado = null;
  buscaCliente.value = '';
  sugestoes.innerHTML = '';
  atualizarVinculo();
  $('#f-data').value = estado.diaSel;
  atualizarDicaData();
  $('#titulo-form').textContent = 'Novo pedido';
  $('#btn-salvar').textContent = 'Adicionar pedido';
  $('#btn-cancelar').hidden = true;
  $('#erro-form').textContent = '';
  form.querySelectorAll('[aria-invalid]').forEach((c) => c.removeAttribute('aria-invalid'));
}
$('#btn-cancelar').addEventListener('click', limparFormulario);

function editarPedido(id) {
  const p = pedidoPorId(id);
  if (!p) return;
  limparFormulario();
  estado.editandoId = id;
  campos.cliente.value = p.cliente;
  campos.endereco.value = p.endereco;
  campos.obs.value = p.obs || '';
  campos.pagamento.value = p.pagamento || '';
  $('#f-data').value = p.dataEntrega;
  atualizarDicaData();
  caixaItens.innerHTML = '';
  p.itens.forEach((i) => adicionarLinhaItem(i));
  $('#titulo-form').textContent = 'Editar pedido';
  $('#btn-salvar').textContent = 'Salvar alterações';
  $('#btn-cancelar').hidden = false;
  mostrarAba('pedidos');
  if (p.lat != null) seletorPedido.mostrar({ lat: p.lat, lng: p.lng, precisao: p.precisao }, 'Local salvo deste pedido. Arraste o pino se precisar ajustar.');
  estado.clienteVinculado = p.codigoCliente != null ? p.codigoCliente : null;
  atualizarVinculo();
  form.scrollIntoView({ behavior: 'smooth', block: 'start' });
  campos.cliente.focus({ preventScroll: true });
}

// ================= 4b. AGENDA DE CLIENTES =================
/*
  Cada cliente recebe um código de 3 dígitos (001, 002, ...) na ordem de cadastro.
  O contador "proximoCodigo" só cresce: um código de cliente excluído nunca é
  reaproveitado, para relatórios antigos nunca apontarem para a pessoa errada.

  Formato: { codigo, nome, endereco, lat, lng, telefone, referencia, criadoEm }
*/

function criarCliente(dados) {
  const c = Object.assign({ telefone: '', referencia: '', lat: null, lng: null }, dados, {
    codigo: estado.proximoCodigo,
    criadoEm: new Date().toISOString()
  });
  estado.proximoCodigo += 1;
  estado.clientes.push(c);
  salvarClientes();
  return c;
}

// Busca por código (só números) ou por nome/endereço (sem ligar para acentos).
function procurarClientes(texto, limite = Infinity) {
  const q = String(texto || '').trim();
  let achados;
  if (!q) achados = [...estado.clientes];
  else if (/^\d+$/.test(q)) {
    const exato = estado.clientes.filter((c) => c.codigo === Number(q));
    achados = exato.length ? exato : estado.clientes.filter((c) => codigoTexto(c.codigo).startsWith(q));
  } else {
    const s = semAcento(q);
    achados = estado.clientes.filter((c) => semAcento(c.nome).includes(s) || semAcento(c.endereco).includes(s));
  }
  return achados.sort((a, b) => a.codigo - b.codigo).slice(0, limite);
}

// Último pedido do cliente (dos pedidos em aberto ou do histórico).
function ultimoPedidoDe(codigo) {
  const todos = [...estado.pedidos, ...estado.historico.flatMap((h) => h.pedidos)]
    .filter((p) => p.codigoCliente === codigo);
  return todos.sort((a, b) => String(b.criadoEm).localeCompare(String(a.criadoEm)))[0] || null;
}

// ---- No formulário de pedido: digitar o código (ou nome) preenche tudo ----
const buscaCliente = $('#f-busca-cliente');
const sugestoes = $('#f-sugestoes');
let sugestoesAtuais = [];

function mostrarSugestoes() {
  const q = buscaCliente.value.trim();
  sugestoesAtuais = q ? procurarClientes(q, 6) : [];
  if (q && !sugestoesAtuais.length) {
    sugestoes.innerHTML = `<li class="sub">${/^\d+$/.test(q) ? `Nenhum cliente com o código ${esc(q)}.` : 'Nenhum cliente encontrado.'}</li>`;
    return;
  }
  sugestoes.innerHTML = sugestoesAtuais.map((c, i) => `
    <li><button type="button" data-i="${i}"><span class="codigo">${codigoTexto(c.codigo)}</span>${esc(c.nome)}
      <small>${esc(c.endereco || 'Sem endereço')}</small></button></li>`).join('');
}
buscaCliente.addEventListener('input', mostrarSugestoes);
buscaCliente.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  if (sugestoesAtuais.length === 1) vincularCliente(sugestoesAtuais[0]);
});
sugestoes.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-i]');
  if (b) vincularCliente(sugestoesAtuais[Number(b.dataset.i)]);
});

function atualizarVinculo() {
  const c = estado.clienteVinculado != null ? clientePorCodigo(estado.clienteVinculado) : null;
  $('#f-vinculo').hidden = estado.clienteVinculado == null;
  $('#f-vinculo-codigo').textContent = estado.clienteVinculado != null ? codigoTexto(estado.clienteVinculado) : '';
  $('#f-vinculo-nome').textContent = c ? c.nome : '';
  buscaCliente.hidden = estado.clienteVinculado != null;
  $('#f-agenda-caixa').hidden = estado.clienteVinculado != null;
}

function vincularCliente(c) {
  estado.clienteVinculado = c.codigo;
  campos.cliente.value = c.nome;
  campos.endereco.value = c.endereco;
  if (c.lat != null) {
    seletorPedido.mostrar({ lat: c.lat, lng: c.lng, precisao: c.precisao }, `Endereço salvo do cliente ${codigoTexto(c.codigo)}.`);
  } else {
    estado.enderecoEscolhido = null;
    seletorPedido.limpar();
  }
  buscaCliente.value = '';
  sugestoes.innerHTML = '';
  sugestoesAtuais = [];
  campos.cliente.removeAttribute('aria-invalid');
  campos.endereco.removeAttribute('aria-invalid');
  atualizarVinculo();
  const primeiroProduto = caixaItens.querySelector('[data-campo="nome"]');
  if (primeiroProduto && !primeiroProduto.value) primeiroProduto.focus();
}

$('#f-desvincular').addEventListener('click', () => {
  estado.clienteVinculado = null;
  atualizarVinculo();
  buscaCliente.focus();
});

// Chamado ao salvar o pedido: devolve o código do cliente (criando um, se for o caso).
function codigoParaPedido(nome, endereco, local) {
  if (estado.clienteVinculado != null) {
    const c = clientePorCodigo(estado.clienteVinculado);
    // Cliente sem local (ou com local só aproximado) ganha o local confirmado neste pedido.
    if (c && local && (c.lat == null || (c.precisao === 'aproximado' && local.precisao && local.precisao !== 'aproximado'))) {
      if (!c.endereco) c.endereco = endereco;
      c.lat = local.lat; c.lng = local.lng; c.precisao = local.precisao || null; salvarClientes();
    }
    return { codigo: estado.clienteVinculado, novo: false };
  }
  if (!$('#f-salvar-agenda').checked) return { codigo: null, novo: false };
  // Mesmo nome e mesmo endereço de alguém já cadastrado? Usa o código dele (não duplica).
  const igual = estado.clientes.find((c) => semAcento(c.nome) === semAcento(nome) && semAcento(c.endereco) === semAcento(endereco));
  if (igual) return { codigo: igual.codigo, novo: false };
  const c = criarCliente({ nome, endereco, lat: local ? local.lat : null, lng: local ? local.lng : null, precisao: local ? local.precisao || null : null });
  return { codigo: c.codigo, novo: true };
}

// ---- Aba Clientes ----
const formCliente = $('#form-cliente');
let editandoCliente = null; // código do cliente em edição
let localCliente = null;    // {lat, lng} definido no mini-mapa
const seletorCliente = criarSeletorEndereco('k-endereco', (pos) => { localCliente = pos; });

function abrirFormCliente(c) {
  editandoCliente = c ? c.codigo : null;
  formCliente.reset();
  seletorCliente.limpar();
  localCliente = null;
  $('#k-erro').textContent = '';
  formCliente.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
  $('#k-titulo').textContent = c ? 'Editar cliente' : 'Novo cliente';
  $('#k-codigo').textContent = codigoTexto(c ? c.codigo : estado.proximoCodigo);
  if (c) {
    $('#k-nome').value = c.nome;
    $('#k-endereco').value = c.endereco;
    $('#k-telefone').value = c.telefone || '';
    $('#k-referencia').value = c.referencia || '';
    if (c.lat != null) seletorCliente.mostrar({ lat: c.lat, lng: c.lng, precisao: c.precisao }, 'Local salvo deste cliente. Arraste o pino se precisar ajustar.');
  }
  formCliente.hidden = false;
  formCliente.scrollIntoView({ behavior: 'smooth', block: 'start' });
  $('#k-nome').focus({ preventScroll: true });
}

function fecharFormCliente() {
  formCliente.hidden = true;
  editandoCliente = null;
}

$('#btn-novo-cliente').addEventListener('click', () => abrirFormCliente(null));
$('#k-cancelar').addEventListener('click', fecharFormCliente);

formCliente.addEventListener('submit', async (e) => {
  e.preventDefault();
  const nome = $('#k-nome').value.trim();
  const endereco = $('#k-endereco').value.trim();
  const faltando = [];
  formCliente.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
  if (!nome) { faltando.push('o nome'); $('#k-nome').setAttribute('aria-invalid', 'true'); }
  if (endereco && endereco.length < 5) { faltando.push('o endereço completo (ou deixe em branco)'); $('#k-endereco').setAttribute('aria-invalid', 'true'); }
  if (faltando.length) { $('#k-erro').textContent = 'Preencha ' + faltando.join(' e ') + '.'; return; }

  if (!localCliente && endereco) {
    const botao = $('#k-salvar');
    botao.disabled = true;
    botao.textContent = 'Localizando endereço…';
    try { await seletorCliente.buscarPrimeiro(); } catch (err) { /* tratado abaixo */ }
    botao.disabled = false;
    botao.textContent = 'Salvar cliente';
    if (!localCliente) {
      $('#k-erro').textContent = 'Não encontrei esse endereço no mapa. Toque em "Marcar o local no mapa" e indique o ponto, ou deixe o endereço em branco.';
      return;
    }
  }
  $('#k-erro').textContent = '';
  const dados = {
    nome, endereco,
    lat: localCliente ? localCliente.lat : null,
    lng: localCliente ? localCliente.lng : null,
    precisao: localCliente ? localCliente.precisao || null : null,
    telefone: $('#k-telefone').value.trim(),
    referencia: $('#k-referencia').value.trim()
  };
  let codigo;
  if (editandoCliente != null) {
    Object.assign(clientePorCodigo(editandoCliente), dados);
    codigo = editandoCliente;
    salvarClientes();
    avisar(`Cliente ${codigoTexto(codigo)} atualizado.`, 'ok');
  } else {
    codigo = criarCliente(dados).codigo;
    avisar(`Cliente cadastrado com o código ${codigoTexto(codigo)}.`, 'ok');
  }
  fecharFormCliente();
  $('#k-busca').value = '';
  renderizarClientes();
  renderizarPedidos();
});

function excluirCliente(codigo) {
  const c = clientePorCodigo(codigo);
  if (!c || !confirm(`Excluir o cliente ${codigoTexto(codigo)} · ${c.nome}?\n\nO código ${codigoTexto(codigo)} não será usado de novo. Pedidos antigos continuam com ele.`)) return;
  estado.clientes = estado.clientes.filter((x) => x.codigo !== codigo);
  if (estado.clienteVinculado === codigo) { estado.clienteVinculado = null; atualizarVinculo(); }
  salvarClientes();
  renderizarClientes();
}

function novoPedidoParaCliente(codigo) {
  const c = clientePorCodigo(codigo);
  if (!c) return;
  limparFormulario();
  mostrarAba('pedidos');
  vincularCliente(c);
  form.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

$('#k-busca').addEventListener('input', renderizarClientes);

function renderizarClientes() {
  const q = $('#k-busca').value.trim();
  const lista = $('#lista-clientes');
  const achados = procurarClientes(q);
  const total = estado.clientes.length;
  $('#k-contagem').textContent = total ? (q ? `${achados.length} de ${total}` : `${total} ${total === 1 ? 'cliente' : 'clientes'}`) : '';
  if (!total) {
    lista.innerHTML = '<li class="vazio">Nenhum cliente ainda. Toque em <b>+ Novo cliente</b>, ou cadastre um pedido: o cliente entra na agenda e ganha um código.</li>';
    return;
  }
  if (!achados.length) {
    lista.innerHTML = `<li class="vazio">${/^\d+$/.test(q) ? `Nenhum cliente com o código <b>${esc(q)}</b>.` : 'Nenhum cliente encontrado com esse nome.'}</li>`;
    return;
  }
  lista.innerHTML = achados.map((c) => {
    const ult = ultimoPedidoDe(c.codigo);
    const resumoUlt = ult
      ? `${dataCurta(hojeISO(new Date(ult.criadoEm)))} · ${ult.itens.map((i) => `${i.quantidade}× ${i.produto}`).join(', ')}`
      : '';
    return `
    <li class="item item-cliente">
      <div class="item-topo"><span class="codigo">${codigoTexto(c.codigo)}</span><span class="item-nome">${esc(c.nome)}</span></div>
      <dl class="ficha">
        <dt>Endereço:</dt><dd>${esc(textoEndereco(c))}</dd>
        ${c.referencia ? `<dt>Ref.:</dt><dd>${esc(c.referencia)}</dd>` : ''}
        ${c.telefone ? `<dt>Telefone:</dt><dd><a href="tel:${esc(c.telefone.replace(/[^\d+]/g, ''))}">${esc(c.telefone)}</a></dd>` : ''}
      </dl>
      ${resumoUlt ? `<p class="ultimo">Último pedido: ${esc(resumoUlt)}</p>` : ''}
      <div class="acoes">
        <button type="button" class="btn pequeno ok" data-acao="pedido-cliente" data-id="${c.codigo}">Novo pedido</button>
        ${c.lat != null ? `<a class="btn pequeno" href="${esc(linkGoogleMaps(c))}" target="_blank" rel="noopener">Maps</a>
        <a class="btn pequeno" href="${esc(linkWaze(c))}" target="_blank" rel="noopener">Waze</a>` : ''}
      </div>
      <div class="item-acoes">
        <button type="button" class="btn-texto" data-acao="editar-cliente" data-id="${c.codigo}">Editar</button>
        <button type="button" class="btn-texto" data-acao="excluir-cliente" data-id="${c.codigo}">Excluir</button>
      </div>
    </li>`;
  }).join('');
}

$('#btn-pdf-clientes').addEventListener('click', async () => {
  if (!estado.clientes.length) { avisar('Ainda não há clientes na agenda.', 'erro'); return; }
  const ok = await baixarPdf({
    tipo: 'clientes',
    data: hojeISO(),
    arquivo: `clientes-${hojeISO()}.pdf`,
    clientes: [...estado.clientes].sort((a, b) => a.codigo - b.codigo)
  });
  if (ok) avisar('Lista de clientes gerada.', 'ok');
});

function excluirPedido(id) {
  const p = pedidoPorId(id);
  if (!p || !confirm(`Excluir o pedido de ${p.cliente}?`)) return;
  estado.pedidos = estado.pedidos.filter((x) => x.id !== id);
  if (estado.editandoId === id) limparFormulario();
  salvarPedidos();
  renderizarTudo();
}

// Muda o status de um pedido (pendente, em preparação, pronto, entregue).
function definirStatus(id, status) {
  const p = pedidoPorId(id);
  if (!p || !STATUS[status] || p.status === status) return;
  if (status === 'entregue') {
    p.statusAntes = p.status;
    p.entregueEm = new Date().toISOString();
    avisar(`Entrega para ${p.cliente} registrada.`, 'ok');
  } else {
    p.entregueEm = null;
  }
  p.status = status;
  salvarPedidos();
  renderizarTudo();
  if (estado.rota) desenharRotaNoMapa();
}

// Botão "Entregue" / "Desfazer": desfazer volta ao status de antes (normalmente "pronto").
function alternarEntregue(id) {
  const p = pedidoPorId(id);
  if (!p) return;
  definirStatus(id, p.status === 'entregue' ? (p.statusAntes && p.statusAntes !== 'entregue' ? p.statusAntes : 'pronto') : 'entregue');
}

document.addEventListener('change', (e) => {
  const sel = e.target.closest('select[data-status]');
  if (sel) definirStatus(sel.dataset.status, sel.value);
});

function seletorStatus(p) {
  return `<select class="status-sel st-${p.status}" data-status="${esc(p.id)}" aria-label="Status do pedido de ${esc(p.cliente)}">
    ${ORDEM_STATUS.map((s) => `<option value="${s}" ${s === p.status ? 'selected' : ''}>${STATUS[s]}</option>`).join('')}
  </select>`;
}

// Muda a forma de pagamento direto no pedido (ex.: na hora da entrega).
function definirPagamento(id, pagamento) {
  const p = pedidoPorId(id);
  if (!p) return;
  p.pagamento = PAGAMENTOS[pagamento] ? pagamento : '';
  if (estado.editandoId === id) campos.pagamento.value = p.pagamento;
  salvarPedidos();
  renderizarTudo();
  avisar(`Pagamento de ${p.cliente}: ${nomePagamento(p)}.`, 'ok');
}

document.addEventListener('change', (e) => {
  const sel = e.target.closest('select[data-pagamento]');
  if (sel) definirPagamento(sel.dataset.pagamento, sel.value);
});

function seletorPagamento(p) {
  return `<label class="pagamento-linha"><span>Pagamento:</span>
    <select class="status-sel" data-pagamento="${esc(p.id)}" aria-label="Forma de pagamento do pedido de ${esc(p.cliente)}">
      <option value="">${SEM_PAGAMENTO}</option>
      ${Object.entries(PAGAMENTOS).map(([id, nome]) => `<option value="${id}" ${id === p.pagamento ? 'selected' : ''}>${nome}</option>`).join('')}
    </select></label>`;
}

// Telefone e referência vêm da agenda (se o pedido for de um cliente cadastrado).
function telefoneDoPedido(p) {
  const c = p.codigoCliente != null ? clientePorCodigo(p.codigoCliente) : null;
  if (!c) return '';
  return (c.referencia ? `<dt>Ref.:</dt><dd>${esc(c.referencia)}</dd>` : '') +
    (c.telefone ? `<dt>Telefone:</dt><dd><a href="tel:${esc(c.telefone.replace(/[^\d+]/g, ''))}">${esc(c.telefone)}</a></dd>` : '');
}

const textoItens = (n) => `${n} ${n === 1 ? 'item' : 'itens'}`;

// Ficha do pedido: Cliente e Endereço com rótulos, produtos numa tabelinha
// (quantidade, produto com o preço de cada, subtotal), total em destaque e observação.
function htmlPedido(p, extras = '') {
  const entregue = p.status === 'entregue';
  const linhas = p.itens.map((i) => `
        <tr>
          <td class="qtd">${i.quantidade}×</td>
          <td>${esc(i.produto)}<small>${dinheiro(i.preco)} cada</small></td>
          <td class="sub">${dinheiro(i.quantidade * i.preco)}</td>
        </tr>`).join('');
  const outraData = p.dataEntrega !== estado.diaSel;
  return `
    <div class="status-linha">
      ${seletorStatus(p)}
      ${entregue ? `<span class="etiqueta ok">Entregue às ${hora(p.entregueEm)}</span>` : ''}
      ${outraData ? `<span class="data-pedido ${p.dataEntrega < hojeISO() && !entregue ? 'atrasado' : ''}">${esc(rotuloDia(p.dataEntrega))}</span>` : ''}
    </div>
    <dl class="ficha">
      <dt>Cliente:</dt><dd class="item-nome">${p.codigoCliente != null ? `<span class="codigo">${codigoTexto(p.codigoCliente)}</span> ` : ''}${esc(p.cliente)}</dd>
      <dt>Endereço:</dt><dd>${esc(textoEndereco(p))}</dd>
      ${telefoneDoPedido(p)}
    </dl>
    <table class="tabela-produtos">
      <thead><tr><th class="qtd">Qtd</th><th>Produto</th><th class="sub">Subtotal</th></tr></thead>
      <tbody>${linhas}</tbody>
      <tfoot><tr><td colspan="2">Total <span>· ${textoItens(p.quantidade)}</span></td><td class="sub">${dinheiro(p.valor)}</td></tr></tfoot>
    </table>
    ${seletorPagamento(p)}
    ${p.obs ? `<p class="obs"><b>Obs.:</b> ${esc(p.obs)}</p>` : ''}
    ${extras}`;
}

function htmlAcoesPedido(p) {
  return `
        <div class="item-acoes">
          <button type="button" class="btn-texto" data-acao="entregue" data-id="${esc(p.id)}">${p.status === 'entregue' ? 'Desfazer entrega' : 'Marcar entregue'}</button>
          <button type="button" class="btn-texto" data-acao="editar" data-id="${esc(p.id)}">Editar</button>
          <button type="button" class="btn-texto" data-acao="excluir" data-id="${esc(p.id)}">Excluir</button>
        </div>`;
}

// Cartão resumido, usado na vista "Próximos dias".
function htmlPedidoCompacto(p) {
  return `
    <li class="item compacto ${p.status === 'entregue' ? 'entregue' : ''}">
      <div class="linha-topo">
        <span class="item-nome">${p.codigoCliente != null ? `<span class="codigo">${codigoTexto(p.codigoCliente)}</span> ` : ''}${esc(p.cliente)}</span>
        <span class="item-valor">${dinheiro(p.valor)}</span>
      </div>
      <p class="item-end">${esc(p.lat == null && !p.endereco ? 'Sem endereço' : textoEndereco(p))}</p>
      <p class="resumo-itens">${esc(p.itens.map((i) => `${i.quantidade}× ${i.produto}`).join(', '))}</p>
      <div class="status-linha">${seletorStatus(p)}</div>
      ${seletorPagamento(p)}
      ${htmlAcoesPedido(p)}
    </li>`;
}

// Ordem fixa (de cadastro): o pedido não "pula" de lugar quando o status muda.
const ordenarPedidos = (lista) => lista.slice().sort((a, b) => String(a.criadoEm).localeCompare(String(b.criadoEm)));

function renderizarPedidos() {
  const lista = $('#lista-pedidos');
  document.querySelectorAll('[data-vista]').forEach((b) => b.classList.toggle('ativo', b.dataset.vista === estado.vista));

  // Aviso de pedidos atrasados (de dias que já passaram e não foram entregues)
  const atr = atrasados();
  const avisoAtr = $('#aviso-atrasados');
  avisoAtr.hidden = !(atr.length && estado.diaSel === hojeISO());
  avisoAtr.innerHTML = atr.length
    ? `<p>${atr.length} ${atr.length === 1 ? 'pedido de dia anterior ainda não foi entregue' : 'pedidos de dias anteriores ainda não foram entregues'}.</p>
       <div class="acoes"><button type="button" class="btn pequeno" data-acao="trazer-atrasados">Passar para hoje</button>
       <button type="button" class="btn pequeno" data-acao="ver-proximos">Ver na lista</button></div>`
    : '';

  if (estado.vista === 'proximos') {
    $('#titulo-lista').textContent = 'Próximos dias';
    $('#filtro-status').innerHTML = '';
    // Agrupa por data: atrasados primeiro, depois hoje em diante.
    const hoje = hojeISO();
    const visiveis = estado.pedidos.filter((p) => p.dataEntrega >= hoje || p.status !== 'entregue');
    const dias = [...new Set(visiveis.map((p) => p.dataEntrega))].sort();
    $('#contagem').textContent = visiveis.length ? `${visiveis.filter((p) => p.status !== 'entregue').length} a entregar em ${dias.length} ${dias.length === 1 ? 'dia' : 'dias'}` : '';
    if (!dias.length) {
      lista.innerHTML = '<li class="vazio">Nenhum pedido programado. Escolha uma data no formulário para cadastrar pedidos de amanhã ou dos próximos dias.</li>';
      return;
    }
    lista.innerHTML = dias.map((dia) => {
      const doDia = ordenarPedidos(visiveis.filter((p) => p.dataEntrega === dia));
      const abertos = doDia.filter((p) => p.status !== 'entregue');
      const prontos = doDia.filter((p) => p.status === 'pronto').length;
      const atrasado = dia < hoje;
      return `
      <li class="grupo-dia">
        <div class="grupo-cab ${atrasado ? 'atrasado' : ''}">
          <div><b>${esc(rotuloDia(dia))}</b><br><span>${atrasado ? 'atrasado · ' : ''}${doDia.length} ${doDia.length === 1 ? 'pedido' : 'pedidos'} · ${abertos.length} a entregar · ${prontos} ${prontos === 1 ? 'pronto' : 'prontos'} · ${dinheiro(doDia.reduce((s, p) => s + p.valor, 0))}</span></div>
          <button type="button" class="chip" data-acao="abrir-dia" data-id="${dia}">Abrir dia</button>
        </div>
        <ul class="lista">${doDia.map(htmlPedidoCompacto).join('')}</ul>
      </li>`;
    }).join('');
    return;
  }

  // Vista do dia escolhido
  $('#titulo-lista').textContent = 'Pedidos de ' + rotuloDia(estado.diaSel).replace(' · ', ', ');
  const doDia = pedidosDoDia();
  const contar = (s) => doDia.filter((p) => p.status === s).length;
  $('#filtro-status').innerHTML = doDia.length ? [['todos', 'Todos', doDia.length], ...ORDEM_STATUS.map((s) => [s, STATUS[s], contar(s)])]
    .map(([id, nome, n]) => `<button type="button" class="chip ${estado.filtroStatus === id ? 'ativo' : ''}" data-filtro="${id}">${nome} <b>${n}</b></button>`).join('') : '';
  const filtrados = ordenarPedidos(estado.filtroStatus === 'todos' ? doDia : doDia.filter((p) => p.status === estado.filtroStatus));
  $('#contagem').textContent = doDia.length ? `${pendentes().length} a entregar · ${entregues().length} entregues` : '';
  if (!doDia.length) {
    lista.innerHTML = `<li class="vazio">Nenhum pedido para ${esc(rotuloDia(estado.diaSel).toLowerCase())}. Cadastre acima${estado.diaSel === hojeISO() ? ' ou veja os <b>Próximos dias</b>' : ''}.</li>`;
    return;
  }
  if (!filtrados.length) {
    lista.innerHTML = `<li class="vazio">Nenhum pedido com status "${esc(STATUS[estado.filtroStatus])}" neste dia.</li>`;
    return;
  }
  lista.innerHTML = filtrados.map((p) => `
    <li class="item ${p.status === 'entregue' ? 'entregue' : ''}">
      ${htmlPedido(p, htmlAcoesPedido(p))}
    </li>`).join('');
}

document.addEventListener('click', (e) => {
  const v = e.target.closest('[data-vista]');
  if (v) { estado.vista = v.dataset.vista; renderizarPedidos(); return; }
  const f = e.target.closest('[data-filtro]');
  if (f) { estado.filtroStatus = f.dataset.filtro; renderizarPedidos(); }
});

function trazerAtrasados() {
  const atr = atrasados();
  if (!atr.length || !confirm(`Passar ${atr.length} pedido(s) atrasado(s) para hoje?`)) return;
  atr.forEach((p) => { p.dataEntrega = hojeISO(); });
  if (estado.rotas[hojeISO()]) estado.rotas[hojeISO()].alterada = true;
  salvarPedidos();
  salvarRota();
  mudarDia(hojeISO());
  avisar('Pedidos atrasados passados para hoje.', 'ok');
}

// Um único "ouvinte" para os botões das listas (mais simples que um por botão).
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-acao]');
  if (!b) return;
  const id = b.dataset.id;
  const acoes = {
    entregue: () => alternarEntregue(id),
    editar: () => editarPedido(id),
    excluir: () => excluirPedido(id),
    'pdf-historico': () => pdfDoHistorico(id),
    'ver-historico': () => { diaAberto = diaAberto === id ? null : id; renderizarRelatorio(); },
    'abrir-dia': () => { estado.vista = 'dia'; mudarDia(id); window.scrollTo(0, 0); },
    'trazer-atrasados': () => trazerAtrasados(),
    'ver-proximos': () => { estado.vista = 'proximos'; renderizarPedidos(); },
    'pedido-cliente': () => novoPedidoParaCliente(Number(id)),
    'editar-cliente': () => abrirFormCliente(clientePorCodigo(Number(id))),
    'excluir-cliente': () => excluirCliente(Number(id)),
    'excluir-historico': () => excluirHistorico(id)
  };
  if (acoes[b.dataset.acao]) acoes[b.dataset.acao]();
});

// ================= 5. ROTA =================
/*
  Como a melhor rota é calculada (tudo com dados reais de mapa, sem valores fixos):

  1. MATRIZ REAL: o OSRM (roteador gratuito que usa as ruas do OpenStreetMap)
     devolve a distância em metros e o tempo em segundos, PELAS RUAS, de cada
     ponto para cada outro ponto (saída, todas as entregas e a volta).
     Respeita mão de via, conversões proibidas e o tipo de cada rua.

  2. OTIMIZAÇÃO: com a matriz em mãos, o app procura a melhor ordem:
     - até 15 entregas: testa TODAS as ordens possíveis de forma inteligente
       (método exato de Held-Karp), então a resposta é a melhor que existe;
     - acima disso: parte de várias ordens iniciais e vai melhorando
       (trocas "2-opt" e mudança de blocos "Or-opt") até não haver ganho.

  3. COMPARAÇÃO: calcula três opções e deixa escolher:
     - Menor distância (= menos combustível, porque o gasto é proporcional aos km);
     - Menor tempo;
     - Equilibrada (melhor soma de km e tempo, cada um comparado ao seu melhor valor).
     Também compara com a ordem em que os pedidos foram cadastrados.

  4. TRAÇADO FINAL: pede ao OSRM o caminho completo na ordem escolhida,
     com a distância e o tempo de cada trecho.

  Limite honesto: o OSRM gratuito calcula o tempo pelas velocidades típicas de
  cada rua, mas NÃO tem trânsito em tempo real.
*/
const LIMITE_PARADAS = 40;
const LIMITE_EXATO = 15;
const SERVIDORES_ROTA = [
  'https://routing.openstreetmap.de/routed-car',
  'https://router.project-osrm.org'
];
const NOMES_OPCAO = { equilibrada: 'Equilibrada', distancia: 'Menor distância', tempo: 'Menor tempo' };

function rotaDesatualizada() {
  const r = estado.rota;
  if (!r) return false;
  if (r.alterada) return true;
  const naRota = new Set(r.ordem);
  return pendentes().some((p) => p.lat != null && !naRota.has(p.id)) ||
    r.ordem.some((id) => { const p = pedidoPorId(id); return !p || p.dataEntrega !== estado.diaSel; });
}

// Distância em linha reta entre dois pontos, em metros (fórmula de Haversine).
function distanciaReta(a, b) {
  const R = 6371000;
  const rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const coordsOsrm = (pontos) => pontos.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(';');

// Faz uma consulta ao OSRM, tentando o servidor reserva se o primeiro falhar.
async function consultarOsrm(caminho) {
  let ultimoErro = null;
  for (const servidor of SERVIDORES_ROTA) {
    try {
      const resp = await fetch(servidor + caminho);
      const dados = await resp.json().catch(() => null);
      if (!resp.ok || !dados || dados.code !== 'Ok') {
        throw new Error((dados && (dados.message || dados.code)) || 'HTTP ' + resp.status);
      }
      return dados;
    } catch (e) {
      ultimoErro = e;
    }
  }
  throw ultimoErro || new Error('Servidor de rotas sem resposta.');
}

// ---- 1. Matriz de distâncias e tempos reais ----
async function matrizReal(pontos, nomes) {
  const d = await consultarOsrm(`/table/v1/driving/${coordsOsrm(pontos)}?annotations=duration,distance`);
  if (!d.distances || !d.durations) throw new Error('O servidor de rotas não devolveu as distâncias.');
  // Ponto sem caminho por ruas (pino no meio do mar, numa ilha, etc.)
  // Conta, para cada ponto, com quantos outros não há caminho; o "isolado" é o que falha com a maioria.
  const falhas = pontos.map(() => 0);
  for (let i = 0; i < pontos.length; i++) {
    for (let j = 0; j < pontos.length; j++) {
      if (i !== j && (d.distances[i][j] == null || d.durations[i][j] == null)) { falhas[i]++; falhas[j]++; }
    }
  }
  if (falhas.some((f) => f > 0)) {
    const maior = Math.max(...falhas);
    const quem = [...new Set(pontos.map((_, i) => i).filter((i) => falhas[i] === maior).map((i) => nomes[i]))].join(', ');
    const erro = new Error(`Não existe caminho por ruas até: ${quem}. Confira o pino desse endereço.`);
    erro.semCaminho = true;
    throw erro;
  }
  return { distancias: d.distances, tempos: d.durations, real: true };
}

// Plano B (servidor fora do ar): matriz estimada em linha reta, claramente marcada como estimativa.
function matrizEstimada(pontos) {
  const distancias = pontos.map((a) => pontos.map((b) => distanciaReta(a, b) * 1.3)); // ruas não são retas
  const tempos = distancias.map((linha) => linha.map((m) => m / 7)); // ~25 km/h na cidade
  return { distancias, tempos, real: false };
}

// ---- 2. Otimização da ordem ----
// custo[i][j]: custo de ir do ponto i ao j. Ponto 0 = partida; "fim" = índice do ponto final.
function custoTotal(custo, ordem, fim) {
  let soma = 0;
  let anterior = 0;
  ordem.forEach((p) => { soma += custo[anterior][p]; anterior = p; });
  return soma + custo[anterior][fim];
}

function melhorOrdem(custo, paradas, fim) {
  if (paradas.length <= 1) return paradas.slice();
  return paradas.length <= LIMITE_EXATO ? ordemExata(custo, paradas, fim) : ordemHeuristica(custo, paradas, fim);
}

// Método exato (Held-Karp): melhor[conjunto visitado][última parada] = menor custo até ali.
function ordemExata(custo, paradas, fim) {
  const n = paradas.length;
  const total = 1 << n;
  const melhor = new Float64Array(total * n).fill(Infinity);
  const veioDe = new Int8Array(total * n).fill(-1);
  for (let j = 0; j < n; j++) melhor[(1 << j) * n + j] = custo[0][paradas[j]];
  for (let conj = 1; conj < total; conj++) {
    for (let j = 0; j < n; j++) {
      if (!(conj & (1 << j))) continue;
      const atual = melhor[conj * n + j];
      if (atual === Infinity) continue;
      for (let k = 0; k < n; k++) {
        if (conj & (1 << k)) continue;
        const novoConj = conj | (1 << k);
        const valor = atual + custo[paradas[j]][paradas[k]];
        if (valor < melhor[novoConj * n + k]) {
          melhor[novoConj * n + k] = valor;
          veioDe[novoConj * n + k] = j;
        }
      }
    }
  }
  const todos = total - 1;
  let menor = Infinity;
  let ultima = 0;
  for (let j = 0; j < n; j++) {
    const valor = melhor[todos * n + j] + custo[paradas[j]][fim];
    if (valor < menor) { menor = valor; ultima = j; }
  }
  const ordem = [];
  let conj = todos;
  let j = ultima;
  while (j !== -1) {
    ordem.push(paradas[j]);
    const anterior = veioDe[conj * n + j];
    conj &= ~(1 << j);
    j = anterior;
  }
  return ordem.reverse();
}

// Muitas paradas: começa de cada parada possível com "vizinho mais próximo" e refina.
function ordemHeuristica(custo, paradas, fim) {
  let melhor = null;
  let menor = Infinity;
  paradas.forEach((inicio) => {
    const restantes = new Set(paradas);
    restantes.delete(inicio);
    const ordem = [inicio];
    while (restantes.size) {
      const ultima = ordem[ordem.length - 1];
      let proxima = null;
      let menorPasso = Infinity;
      restantes.forEach((p) => { if (custo[ultima][p] < menorPasso) { menorPasso = custo[ultima][p]; proxima = p; } });
      ordem.push(proxima);
      restantes.delete(proxima);
    }
    const refinada = refinar(custo, ordem, fim);
    const valor = custoTotal(custo, refinada, fim);
    if (valor < menor) { menor = valor; melhor = refinada; }
  });
  return melhor;
}

// Melhorias locais até não haver ganho: inverter um trecho (2-opt) e mudar blocos de 1 a 3 paradas de lugar (Or-opt).
function refinar(custo, ordemInicial, fim) {
  let ordem = ordemInicial.slice();
  let valor = custoTotal(custo, ordem, fim);
  let melhorou = true;
  while (melhorou) {
    melhorou = false;
    for (let i = 0; i < ordem.length - 1; i++) {
      for (let j = i + 1; j < ordem.length; j++) {
        const nova = ordem.slice(0, i).concat(ordem.slice(i, j + 1).reverse(), ordem.slice(j + 1));
        const v = custoTotal(custo, nova, fim);
        if (v < valor - 1e-9) { ordem = nova; valor = v; melhorou = true; }
      }
    }
    for (let tam = 1; tam <= 3; tam++) {
      for (let i = 0; i + tam <= ordem.length; i++) {
        const bloco = ordem.slice(i, i + tam);
        const resto = ordem.slice(0, i).concat(ordem.slice(i + tam));
        for (let k = 0; k <= resto.length; k++) {
          if (k === i) continue;
          const nova = resto.slice(0, k).concat(bloco, resto.slice(k));
          const v = custoTotal(custo, nova, fim);
          if (v < valor - 1e-9) { ordem = nova; valor = v; melhorou = true; }
        }
      }
    }
  }
  return ordem;
}

// ---- 3. Comparação de opções ----
function trechosDaOrdem(matriz, ordem, fim) {
  const seq = [0, ...ordem, fim];
  const trechos = [];
  for (let k = 1; k < seq.length; k++) {
    trechos.push({ distanciaM: matriz.distancias[seq[k - 1]][seq[k]], duracaoMs: matriz.tempos[seq[k - 1]][seq[k]] * 1000 });
  }
  return trechos;
}

function planejarOpcoes(matriz, paradas, fim) {
  const D = matriz.distancias;
  const T = matriz.tempos;
  const medir = (ordem) => ({ ordem, distanciaM: custoTotal(D, ordem, fim), duracaoMs: custoTotal(T, ordem, fim) * 1000 });

  let porDistancia = melhorOrdem(D, paradas, fim);
  let porTempo = melhorOrdem(T, paradas, fim);
  const dMin = custoTotal(D, porDistancia, fim) || 1;
  const tMin = custoTotal(T, porTempo, fim) || 1;
  // Equilibrada: cada trecho vale (km / menor km possível) + (tempo / menor tempo possível).
  const E = D.map((linha, i) => linha.map((d, j) => d / dMin + T[i][j] / tMin));
  const equilibrada = melhorOrdem(E, paradas, fim);

  // Garantia: "menor distância" é mesmo a de menos km entre todas, e "menor tempo" a mais rápida.
  const todas = [porDistancia, porTempo, equilibrada];
  porDistancia = todas.reduce((a, b) => (custoTotal(D, b, fim) < custoTotal(D, a, fim) ? b : a));
  porTempo = todas.reduce((a, b) => (custoTotal(T, b, fim) < custoTotal(T, a, fim) ? b : a));

  const candidatas = [
    { id: 'equilibrada', ...medir(equilibrada) },
    { id: 'distancia', ...medir(porDistancia) },
    { id: 'tempo', ...medir(porTempo) }
  ];
  // Opções com a mesma ordem viram uma só (ex.: a mais curta também é a mais rápida).
  const opcoes = [];
  candidatas.forEach((c) => {
    const igual = opcoes.find((o) => o.ordem.join() === c.ordem.join());
    if (igual) igual.ids.push(c.id);
    else opcoes.push({ ids: [c.id], ordem: c.ordem, distanciaM: c.distanciaM, duracaoMs: c.duracaoMs, trechos: trechosDaOrdem(matriz, c.ordem, fim) });
  });
  return { opcoes, cadastro: medir(paradas.slice()) };
}

// ---- 4. Traçado final pelas ruas ----
async function tracarRota(pontosOrdenados) {
  const d = await consultarOsrm(`/route/v1/driving/${coordsOsrm(pontosOrdenados)}?overview=full&geometries=geojson&continue_straight=false`);
  const r = d.routes[0];
  let caminho = r.geometry.coordinates.map(([lng, lat]) => ({ lat, lng }));
  if (caminho.length > 1500) { // guarda menos pontos para não lotar a memória
    const passo = Math.ceil(caminho.length / 1500);
    caminho = caminho.filter((_, i) => i % passo === 0 || i === caminho.length - 1);
  }
  return {
    trechos: r.legs.map((l) => ({ distanciaM: l.distance, duracaoMs: l.duration * 1000 })),
    distanciaM: r.distance,
    duracaoMs: r.duration * 1000,
    caminho
  };
}

// ---- Conferência dos pontos (o que pode distorcer os km) ----
function conferirPontos(origem, base, paradas, usarGps) {
  const avisos = [];
  const kmTxt = (m) => km(m);
  if (estado.config.basePrecisao === 'aproximado') {
    avisos.push('O ponto de saída foi marcado com localização imprecisa. Confira o pino em Ajustes: um ponto errado soma quilômetros em toda rota.');
  }
  if (paradas.length) {
    const maisPerto = Math.min(...paradas.map((p) => distanciaReta(base, p)));
    if (maisPerto > 10000) {
      avisos.push(`O ponto de saída está a ${kmTxt(maisPerto)} em linha reta da entrega mais próxima. Se isso não estiver certo, confira o pino em Ajustes: a ida e a volta até ele entram em toda rota.`);
    }
  }
  if (usarGps && origem.precisaoM > 150) {
    avisos.push(`Sua localização atual veio com margem de erro de ${kmTxt(origem.precisaoM)}. O primeiro trecho pode não estar exato.`);
  }
  const aproximados = paradas.filter((p) => p.precisao === 'aproximado');
  if (aproximados.length) {
    avisos.push(`Endereço achado só pelo bairro ou cidade: ${aproximados.map((p) => p.cliente).join(', ')}. Edite o pedido e arraste o pino até a casa.`);
  }
  const mesmos = [];
  for (let i = 0; i < paradas.length; i++) {
    for (let j = i + 1; j < paradas.length; j++) {
      const a = paradas[i];
      const b = paradas[j];
      if (distanciaReta(a, b) < 20 && semAcento(a.endereco) !== semAcento(b.endereco)) mesmos.push(`${a.cliente} e ${b.cliente}`);
    }
  }
  if (mesmos.length) {
    avisos.push(`Endereços diferentes no mesmo ponto do mapa: ${mesmos.join('; ')}. Provavelmente um deles não foi encontrado com precisão.`);
  }
  return avisos;
}

// Trechos com volta enorme (pino do outro lado de avenida, rio ou bairro errado).
function conferirTrechos(pontosOrdenados, trechos, nomes) {
  const avisos = [];
  trechos.forEach((t, k) => {
    const reta = distanciaReta(pontosOrdenados[k], pontosOrdenados[k + 1]);
    if (reta > 300 && t.distanciaM / reta > 3.5) {
      avisos.push(`O trecho até ${nomes[k + 1]} tem ${km(t.distanciaM)} pelas ruas, mas fica a ${km(reta)} em linha reta. Confira se o pino está do lado certo.`);
    }
  });
  return avisos;
}

async function calcularRota(usarGps) {
  const cfg = estado.config;
  if (cfg.baseLat == null) {
    avisar('Defina e localize o ponto de saída em Ajustes.', 'erro');
    mostrarAba('ajustes');
    return;
  }
  let paradas = pendentes();
  if (!paradas.length) {
    avisar(`Não há entregas a fazer em ${rotuloDia(estado.diaSel).toLowerCase()}.`, 'erro');
    return;
  }
  const semLocal = paradas.filter((p) => p.lat == null);
  if (semLocal.length) {
    // Pedidos sem endereço ficam fora da rota (a aba Rota mostra quais são).
    paradas = paradas.filter((p) => p.lat != null);
    if (!paradas.length) {
      avisar(`Nenhum pedido com endereço para calcular. Sem endereço: ${semLocal.map((p) => p.cliente).join(', ')}.`, 'erro');
      return;
    }
  }
  if (paradas.length > LIMITE_PARADAS) {
    avisar(`Calculei as ${LIMITE_PARADAS} primeiras paradas. Depois de entregá-las, calcule de novo.`, 'erro');
    paradas = paradas.slice(0, LIMITE_PARADAS);
  }

  const botao = usarGps ? $('#btn-recalcular-gps') : $('#btn-calcular');
  const textoOriginal = botao.textContent;
  botao.disabled = true;
  botao.textContent = 'Calculando…';

  try {
    const base = { lat: cfg.baseLat, lng: cfg.baseLng };
    const origem = usarGps ? await posicaoAtual() : base;
    // Pontos: 0 = partida, 1..n = entregas (na ordem de cadastro), último = volta ao ponto de saída.
    const pontos = [origem, ...paradas.map((p) => ({ lat: p.lat, lng: p.lng })), base];
    const nomes = [usarGps ? 'sua localização' : 'o ponto de saída', ...paradas.map((p) => p.cliente), 'o ponto de saída'];
    const fim = pontos.length - 1;
    const indices = paradas.map((_, i) => i + 1);

    let matriz;
    try {
      botao.textContent = 'Medindo as ruas…';
      matriz = await matrizReal(pontos, nomes);
    } catch (e) {
      if (e.semCaminho) throw e;
      console.warn('Servidor de rotas indisponível, usando estimativa:', e);
      matriz = matrizEstimada(pontos);
    }

    botao.textContent = 'Comparando rotas…';
    const plano = planejarOpcoes(matriz, indices, fim);
    const avisosPontos = conferirPontos(origem, base, paradas, usarGps);

    estado.rota = {
      opcoes: plano.opcoes.map((o) => ({
        ids: o.ids,
        ordem: o.ordem.map((i) => paradas[i - 1].id),
        distanciaM: o.distanciaM,
        duracaoMs: o.duracaoMs,
        trechos: o.trechos
      })),
      cadastro: { distanciaM: plano.cadastro.distanciaM, duracaoMs: plano.cadastro.duracaoMs },
      opcao: 0,
      origemPos: { lat: origem.lat, lng: origem.lng },
      destinoPos: base,
      origemTexto: usarGps ? 'Sua localização' : (cfg.base || 'Ponto de saída'),
      destinoTexto: cfg.base || 'Ponto de saída',
      calculadaEm: new Date().toISOString(),
      alterada: false,
      aproximada: !matriz.real,
      avisosPontos
    };
    // A opção mostrada primeiro é a equilibrada.
    estado.rota.opcao = Math.max(0, estado.rota.opcoes.findIndex((o) => o.ids.includes('equilibrada')));
    botao.textContent = 'Traçando o caminho…';
    await aplicarOpcao(estado.rota.opcao, false);
    if (!matriz.real) avisar('O servidor de rotas não respondeu. Fiz uma ordem estimada em linha reta; tente calcular de novo mais tarde.', 'erro');
    else avisar('Rota calculada com as distâncias reais das ruas.', 'ok');
  } catch (e) {
    console.error(e);
    avisar('Não consegui calcular a rota: ' + (e.message || e), 'erro');
  } finally {
    botao.disabled = false;
    botao.textContent = textoOriginal;
  }
}

// Usa uma das opções comparadas: busca o caminho pelas ruas e atualiza a tela.
async function aplicarOpcao(indice, avisarTroca = true) {
  const r = estado.rota;
  const op = r && r.opcoes && r.opcoes[indice];
  if (!op) return;
  if (op.ordem.map(pedidoPorId).some((p) => p && p.lat == null)) {
    avisar('Um pedido desta rota ficou sem endereço. Calcule a rota de novo.', 'erro');
    return;
  }
  r.opcao = indice;
  r.ordem = op.ordem.slice();
  const paradas = op.ordem.map(pedidoPorId).filter(Boolean);
  const pontos = [r.origemPos, ...paradas.map((p) => ({ lat: p.lat, lng: p.lng })), r.destinoPos];
  // Começa com os números da matriz; o traçado pelas ruas confirma e desenha o caminho.
  r.trechos = op.trechos;
  r.distanciaM = op.distanciaM;
  r.duracaoMs = op.duracaoMs;
  r.caminho = pontos;
  r.tracado = false;
  if (!r.aproximada) {
    try {
      const t = await tracarRota(pontos);
      Object.assign(r, t, { tracado: true });
    } catch (e) {
      console.warn('Não consegui traçar o caminho pelas ruas:', e);
    }
  }
  r.avisosTrechos = r.aproximada ? [] : conferirTrechos(pontos, r.trechos, [r.origemTexto, ...paradas.map((p) => p.cliente), r.destinoTexto]);
  salvarRota();
  renderizarTudo();
  await desenharRotaNoMapa();
  if (avisarTroca) avisar(`Opção escolhida: ${nomeDaOpcao(op).titulo}.`, 'ok');
}

function nomeDaOpcao(op) {
  const ids = op.ids;
  if (ids.includes('distancia') && ids.includes('tempo')) {
    return { titulo: 'Melhor rota', sub: 'é ao mesmo tempo a mais curta e a mais rápida' };
  }
  const titulo = ids.map((id) => NOMES_OPCAO[id]).join(' + ');
  const sub = ids.includes('distancia') ? 'menos km e menos combustível'
    : ids.includes('tempo') ? 'chega mais rápido'
      : 'melhor soma de distância e tempo';
  return { titulo, sub };
}

$('#btn-calcular').addEventListener('click', () => calcularRota(false));
$('#btn-recalcular-gps').addEventListener('click', () => calcularRota(true));
$('#rota-opcoes').addEventListener('click', (e) => {
  const b = e.target.closest('[data-opcao]');
  if (b && estado.rota && Number(b.dataset.opcao) !== estado.rota.opcao) aplicarOpcao(Number(b.dataset.opcao));
});

// Links para navegar com os apps que já estão no celular (gratuitos, sem chave).
/*
  O mapa gratuito quase nunca conhece o número da casa, então o pino pode ficar em outro
  ponto da rua. Por isso, quando o endereço escrito tem número, o Maps e o Waze recebem o
  ENDEREÇO ESCRITO (com a cidade); sem número, recebem o ponto do pino.
*/
function temNumero(endereco) {
  const t = String(endereco || '').replace(/cidade 2000/gi, ''); // bairro de Fortaleza, não é número de casa
  return /[a-zà-ú]/i.test(t) && /(,|\bn[ºo°.]*|\s)\s*\d+\s?[a-z]?\s*($|[,;\-–(])/i.test(t);
}

// Cidade de cada região do mapa (quadrados de cerca de 1 km), guardada no aparelho.
const cidades = ler(CHAVES.cidades, {});
const cidadesTentadas = new Set();
const regiaoDe = (p) => `${Number(p.lat).toFixed(2)},${Number(p.lng).toFixed(2)}`;

// Onde procurar a cidade: no pino; se ele estiver absurdamente longe (busca errada), no ponto de saída.
function pontoDaCidade(p) {
  const { baseLat, baseLng } = estado.config;
  if (baseLat == null) return p;
  const base = { lat: baseLat, lng: baseLng };
  return distanciaReta(base, p) > 100000 ? base : p;
}

// Descobre em segundo plano as cidades que faltam e atualiza os links da rota.
async function completarCidades(pedidos) {
  let achou = false;
  for (const p of pedidos) {
    if (p.lat == null || !temNumero(p.endereco)) continue;
    const ponto = pontoDaCidade(p);
    const regiao = regiaoDe(ponto);
    if (cidades[regiao] || cidadesTentadas.has(regiao)) continue;
    cidadesTentadas.add(regiao);
    try {
      await esperarVez();
      const resp = await fetch('https://nominatim.openstreetmap.org/reverse?' + new URLSearchParams({
        format: 'jsonv2', lat: ponto.lat, lon: ponto.lng, zoom: '10', 'accept-language': 'pt-BR'
      }));
      const a = resp.ok ? (await resp.json()).address || {} : {};
      const cidade = a.city || a.town || a.village || a.municipality;
      if (!cidade) continue;
      const uf = String(a['ISO3166-2-lvl4'] || '').replace('BR-', '');
      cidades[regiao] = uf ? `${cidade} - ${uf}` : cidade;
      achou = true;
    } catch (e) {
      cidadesTentadas.delete(regiao); // sem internet: tenta de novo depois
      break;
    }
  }
  if (achou) { gravar(CHAVES.cidades, cidades); renderizarRota(); }
}

// Endereço escrito, pronto para o Maps; '' quando é melhor usar o pino.
function enderecoParaMaps(p) {
  if (!temNumero(p.endereco)) return '';
  // Apartamento e bloco atrapalham a busca; "|" separa paradas no link.
  const texto = p.endereco.replace(/[,\s-]*\b(apto?|apartamento|bloco|bl)\b\.?\s*\w+/gi, '').replace(/\|/g, ' ').trim();
  const cidade = p.lat != null ? cidades[regiaoDe(pontoDaCidade(p))] || '' : '';
  const nome = semAcento(cidade.split(' - ')[0]);
  const jaTem = nome && semAcento(texto).split(/[,;\-–/]/).some((parte) => parte.trim() === nome);
  return cidade && !jaTem ? `${texto}, ${cidade}` : texto;
}
const destinoMaps = (p) => enderecoParaMaps(p) || `${p.lat},${p.lng}`;
const linkGoogleMaps = (p) => 'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=' + encodeURIComponent(destinoMaps(p));
const linkWaze = (p) => {
  const texto = enderecoParaMaps(p);
  return 'https://waze.com/ul?' + (texto ? 'q=' + encodeURIComponent(texto) : `ll=${p.lat},${p.lng}`) + '&navigate=yes';
};

function linkRotaCompleta(ids) {
  const cfg = estado.config;
  const pontos = ids.map(pedidoPorId).filter((p) => p && p.lat != null).map(destinoMaps);
  return 'https://www.google.com/maps/dir/?api=1&travelmode=driving' +
    '&destination=' + encodeURIComponent(`${cfg.baseLat},${cfg.baseLng}`) +
    '&waypoints=' + encodeURIComponent(pontos.join('|'));
}

// Diferença com sinal: "+1,2 km", "−3 min"
const diferenca = (v, fmt) => (Math.abs(v) < 1 ? 'igual' : (v > 0 ? '+' : '−') + fmt(Math.abs(v)));

function renderizarRota() {
  const r = estado.rota;
  const lista = $('#lista-rota');
  const aviso = $('#rota-aviso');
  const numeros = $('#rota-numeros');
  const opcoesEl = $('#rota-opcoes');
  const economia = $('#rota-economia');
  const link = $('#link-rota-completa');
  const nPend = pendentes().length;
  const semEnd = pendentes().filter((p) => p.lat == null).map((p) => p.cliente);
  const avisoSemEnd = semEnd.length ? `Fora da rota, sem endereço: ${semEnd.join(', ')}. Para incluir, edite o pedido e informe o endereço.` : '';

  if (!r) {
    numeros.innerHTML = `
      <div class="numero"><b>${nPend}</b><span>entregas a fazer</span></div>
      <div class="numero"><b>${dinheiro(pendentes().reduce((s, p) => s + p.valor, 0))}</b><span>a receber</span></div>`;
    aviso.innerHTML = avisoSemEnd ? `<p>${esc(avisoSemEnd)}</p>` : '';
    aviso.hidden = !avisoSemEnd;
    link.hidden = true;
    opcoesEl.innerHTML = '';
    economia.textContent = '';
    lista.innerHTML = nPend
      ? '<li class="vazio">Toque em <b>Calcular melhor rota</b> para o app medir as ruas e organizar a ordem das entregas.</li>'
      : '<li class="vazio">Cadastre pedidos na aba Pedidos para montar a rota.</li>';
    return;
  }

  completarCidades(r.ordem.map(pedidoPorId).filter(Boolean));
  const t = r.trechos || [];
  const idsRota = r.ordem.filter((id) => pedidoPorId(id));
  const faltam = idsRota.filter((id) => pedidoPorId(id).status !== 'entregue');
  // Quilômetros já feitos: trechos até a última entrega marcada como feita (na ordem da rota).
  let ultimaFeita = -1;
  r.ordem.forEach((id, i) => { const p = pedidoPorId(id); if (p && p.status === 'entregue') ultimaFeita = i; });
  const feitoM = t.slice(0, ultimaFeita + 1).reduce((s, x) => s + x.distanciaM, 0);
  const til = r.aproximada ? '~' : '';
  numeros.innerHTML = `
    <div class="numero"><b>${faltam.length} de ${idsRota.length}</b><span>paradas a fazer</span></div>
    <div class="numero"><b>${til}${km(r.distanciaM)}</b><span>distância total, com a volta</span></div>
    <div class="numero"><b>${til}${duracao(r.duracaoMs)}</b><span>tempo dirigindo</span></div>
    <div class="numero"><b>${til}${km(Math.max(0, r.distanciaM - feitoM))}</b><span>faltam percorrer</span></div>`;

  // Opções comparadas
  const opcoes = r.opcoes || [];
  const atual = opcoes[r.opcao] || null;
  opcoesEl.innerHTML = opcoes.length ? `
    <p class="opcoes-titulo">${opcoes.length > 1 ? 'Compare e escolha:' : 'Rotas comparadas: a mais curta também é a mais rápida.'}</p>
    ${opcoes.map((o, i) => {
      const n = nomeDaOpcao(o);
      const difs = atual && i !== r.opcao
        ? `<small>${diferenca(o.distanciaM - atual.distanciaM, km)} · ${diferenca(o.duracaoMs - atual.duracaoMs, duracao)} em relação à escolhida</small>`
        : `<small>${opcoes.length > 1 ? 'opção em uso' : 'testadas todas as ordens possíveis'}</small>`;
      return `<button type="button" class="opcao ${i === r.opcao ? 'ativa' : ''}" data-opcao="${i}" aria-pressed="${i === r.opcao}">
        <b>${esc(n.titulo)}</b><span>${esc(n.sub)}</span>
        <strong>${til}${km(o.distanciaM)} · ${til}${duracao(o.duracaoMs)}</strong>${difs}</button>`;
    }).join('')}` : '';

  // Economia em relação à ordem de cadastro
  if (r.cadastro && atual && !r.aproximada) {
    const menosKm = r.cadastro.distanciaM - atual.distanciaM;
    const menosTempo = r.cadastro.duracaoMs - atual.duracaoMs;
    const ganhos = [];
    if (menosKm >= 100) ganhos.push(`${km(menosKm)} a menos`);
    if (menosTempo >= 60000) ganhos.push(`${duracao(menosTempo)} a menos`);
    economia.textContent = ganhos.length
      ? `Comparado com a ordem em que os pedidos foram cadastrados (${km(r.cadastro.distanciaM)}, ${duracao(r.cadastro.duracaoMs)}): ${ganhos.join(' e ')}.`
      : 'A ordem de cadastro já era praticamente a melhor possível.';
  } else {
    economia.textContent = '';
  }

  const avisos = [];
  if (avisoSemEnd) avisos.push(avisoSemEnd);
  if (rotaDesatualizada()) avisos.push('Os pedidos mudaram depois do cálculo. Toque em "Calcular melhor rota" para atualizar.');
  if (r.aproximada) avisos.push('Estimativa em linha reta: o servidor de rotas não respondeu. Calcule de novo quando puder para ter os km reais.');
  else if (!r.tracado) avisos.push('Ordem e quilômetros calculados pelas ruas, mas o desenho do caminho não carregou; o mapa mostra linhas retas.');
  avisos.push(...(r.avisosPontos || []), ...(r.avisosTrechos || []));
  aviso.innerHTML = avisos.map((a) => `<p>${esc(a)}</p>`).join('');
  aviso.hidden = !avisos.length;

  // O link com todas as paradas funciona bem até 9 paradas no app do Google Maps.
  if (faltam.length >= 2 && faltam.length <= 9) {
    link.href = linkRotaCompleta(faltam);
    link.hidden = false;
  } else {
    link.hidden = true;
  }

  let acumulado = 0;
  const itens = [];
  itens.push(`
    <li class="parada base">
      <div class="bolinha">S</div>
      <div class="item"><span class="item-nome">Saída</span><p class="item-end">${esc(r.origemTexto)} · ${hora(r.calculadaEm)}</p></div>
    </li>`);
  r.ordem.forEach((id, i) => {
    const p = pedidoPorId(id);
    if (!p) return;
    let trecho = '';
    if (t[i]) {
      acumulado += t[i].distanciaM;
      trecho = `<p class="trecho"><b>${til}${km(t[i].distanciaM)}</b> · ${til}${duracao(t[i].duracaoMs)} desde a parada anterior · total até aqui ${til}${km(acumulado)}</p>`;
    }
    const navegar = p.lat != null
      ? `<a class="btn pequeno" href="${esc(linkGoogleMaps(p))}" target="_blank" rel="noopener">Maps</a>
         <a class="btn pequeno" href="${esc(linkWaze(p))}" target="_blank" rel="noopener">Waze</a>`
      : '';
    itens.push(`
      <li class="parada ${p.status === 'entregue' ? 'entregue' : ''}">
        <div class="bolinha">${i + 1}</div>
        <div class="item ${p.status === 'entregue' ? 'entregue' : ''}">
          ${trecho}
          ${htmlPedido(p, `
            <div class="acoes">
              ${p.status === 'entregue'
                ? `<button type="button" class="btn pequeno" data-acao="entregue" data-id="${esc(p.id)}">Desfazer</button>`
                : `${navegar}
                   <button type="button" class="btn pequeno ok" data-acao="entregue" data-id="${esc(p.id)}">Entregue</button>`}
            </div>`)}
        </div>
      </li>`);
  });
  const ultimo = t[r.ordem.length];
  if (ultimo) acumulado += ultimo.distanciaM;
  itens.push(`
    <li class="parada base">
      <div class="bolinha">S</div>
      <div class="item">
        ${ultimo ? `<p class="trecho"><b>${til}${km(ultimo.distanciaM)}</b> · ${til}${duracao(ultimo.duracaoMs)} de volta · total ${til}${km(acumulado)}</p>` : ''}
        <span class="item-nome">Volta</span><p class="item-end">${esc(r.destinoTexto)}</p>
      </div>
    </li>`);
  lista.innerHTML = itens.join('');
}

// ================= 6. RELATÓRIO, PDF E HISTÓRICO =================

function resumoDe(pedidos) {
  const feitos = pedidos.filter((p) => p.status === 'entregue');
  return {
    total: pedidos.length,
    entregues: feitos.length,
    pendentes: pedidos.length - feitos.length,
    valorEntregue: feitos.reduce((s, p) => s + p.valor, 0),
    itensEntregues: feitos.reduce((s, p) => s + p.quantidade, 0)
  };
}

// Soma, por produto, o que foi entregue (ex.: Botijão 13 kg: 15 un., R$ 1.650,00).
function produtosEntregues(pedidos) {
  const mapa = new Map();
  pedidos.filter((p) => p.status === 'entregue').forEach((p) => p.itens.forEach((i) => {
    const chave = i.produto.trim().toLowerCase();
    const atual = mapa.get(chave) || { produto: i.produto, quantidade: 0, valor: 0 };
    atual.quantidade += i.quantidade;
    atual.valor = centavos(atual.valor + i.quantidade * i.preco);
    mapa.set(chave, atual);
  }));
  return [...mapa.values()].sort((a, b) => b.quantidade - a.quantidade || a.produto.localeCompare(b.produto, 'pt-BR'));
}

// Soma, por forma de pagamento, o que foi entregue. Todas as formas aparecem sempre;
// "Não informado" só aparece se houver alguma entrega sem forma de pagamento.
function totaisPorPagamento(pedidos) {
  const feitos = pedidos.filter((p) => p.status === 'entregue');
  return [...Object.keys(PAGAMENTOS), ''].map((id) => {
    const lista = feitos.filter((p) => (p.pagamento || '') === id);
    return {
      id,
      nome: PAGAMENTOS[id] || SEM_PAGAMENTO,
      pedidos: lista.length,
      valor: centavos(lista.reduce((s, p) => s + p.valor, 0))
    };
  }).filter((x) => x.id || x.pedidos);
}

// ---- Combustível ----
/*
  O gasto com combustível é calculado só na hora de gerar o PDF e aparece
  apenas no relatório (nenhuma tela do app mostra esse valor).
  Para mudar o carro, o preço da gasolina ou o consumo, altere os números abaixo.
*/
const COMBUSTIVEL = {
  veiculo: 'Ford Ka 1.0 Flex (manual)',
  precoLitro: 6.99,               // R$ por litro de gasolina
  consumoKmL: (13.0 + 13.5) / 2   // média de 13,0 a 13,5 km/l na cidade = 13,25 km/l
};

// Distância por ruas de um trajeto (pontos em sequência), em metros.
// Usa o OSRM; sem resposta, estima em linha reta (+30%, porque ruas não são retas).
async function distanciaDoTrajeto(pontos) {
  const coords = pontos.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(';');
  for (const servidor of SERVIDORES_ROTA) {
    try {
      const resp = await fetch(`${servidor}/route/v1/driving/${coords}?overview=false`);
      const dados = await resp.json();
      if (resp.ok && dados.code === 'Ok' && dados.routes && dados.routes.length) {
        return { metros: dados.routes[0].distance, estimada: false };
      }
    } catch (e) { /* tenta o próximo servidor */ }
  }
  let metros = 0;
  for (let k = 1; k < pontos.length; k++) metros += distanciaReta(pontos[k - 1], pontos[k]) * 1.3;
  return { metros, estimada: true };
}

// Trajeto real do dia: sai de casa, passa pelas entregas na ordem em que
// foram marcadas como feitas e volta para casa.
async function calcularCombustivel(dia) {
  const base = dia.baseLat != null
    ? { lat: dia.baseLat, lng: dia.baseLng }
    : (estado.config.baseLat != null ? { lat: estado.config.baseLat, lng: estado.config.baseLng } : null);
  const feitos = dia.pedidos
    .filter((p) => p.status === 'entregue' && p.lat != null)
    .sort((a, b) => String(a.entregueEm).localeCompare(String(b.entregueEm)));
  if (!base || !feitos.length) return null;

  let distancia;
  const r = dia.rota;
  const mesmaSequencia = r && r.origemPos && distanciaReta(r.origemPos, base) < 30 &&
    r.ordem.length === feitos.length && r.ordem.every((id, i) => feitos[i].id === id);
  if (mesmaSequencia) {
    // Fez exatamente a rota calculada (ida e volta): reaproveita a distância dela.
    distancia = { metros: r.distanciaM, estimada: !!r.aproximada };
  } else {
    distancia = await distanciaDoTrajeto([base, ...feitos.map((p) => ({ lat: p.lat, lng: p.lng })), base]);
  }
  const litros = distancia.metros / 1000 / COMBUSTIVEL.consumoKmL;
  return {
    distanciaM: distancia.metros,
    estimada: distancia.estimada,
    precoLitro: COMBUSTIVEL.precoLitro,
    consumoKmL: COMBUSTIVEL.consumoKmL,
    valor: centavos(litros * COMBUSTIVEL.precoLitro)
  };
}

function diaAtual() {
  return {
    data: estado.diaSel,
    base: estado.config.base,
    baseLat: estado.config.baseLat,
    baseLng: estado.config.baseLng,
    pedidos: JSON.parse(JSON.stringify(pedidosDoDia())),
    rota: estado.rota ? JSON.parse(JSON.stringify(estado.rota)) : null
  };
}

let diaAberto = null; // dia anterior com os pedidos à mostra

// Pedidos entregues de um dia finalizado, com o total de cada forma de pagamento e o do dia.
function htmlDiaAnterior(h) {
  const feitos = h.pedidos.filter((p) => p.status === 'entregue')
    .sort((a, b) => String(a.entregueEm).localeCompare(String(b.entregueEm)));
  const naoFeitos = h.pedidos.length - feitos.length;
  return `
    <div class="dia-aberto">
      <ul class="dia-pedidos">${feitos.map((p) => `
        <li>
          <div class="item-topo">
            <span class="item-nome">${p.codigoCliente != null ? `<span class="codigo">${codigoTexto(p.codigoCliente)}</span> ` : ''}${esc(p.cliente)}</span>
            <span class="item-valor">${dinheiro(p.valor)}</span>
          </div>
          <p class="item-end">${esc(textoEndereco(p))}</p>
          <p class="item-desc">${esc(p.itens.map((i) => `${i.quantidade}× ${i.produto}`).join(', '))}</p>
          <p class="item-desc">Pagamento: <b>${nomePagamento(p)}</b>${p.entregueEm ? ` · entregue às ${hora(p.entregueEm)}` : ''}</p>
          ${p.obs ? `<p class="obs"><b>Obs.:</b> ${esc(p.obs)}</p>` : ''}
        </li>`).join('')}
      </ul>
      ${naoFeitos ? `<p class="item-desc">${naoFeitos} ${naoFeitos === 1 ? 'pedido não entregue passou' : 'pedidos não entregues passaram'} para o dia seguinte.</p>` : ''}
      <ul class="resumo-produtos">
        ${totaisPorPagamento(h.pedidos).filter((x) => x.pedidos).map((x) => `<li><span>${x.nome}</span><b>${dinheiro(x.valor)}</b></li>`).join('')}
        <li class="dia-total"><span>Total do dia</span><b>${dinheiro(resumoDe(h.pedidos).valorEntregue)}</b></li>
      </ul>
    </div>`;
}

function renderizarRelatorio() {
  $('#rel-titulo').textContent = 'Resumo de ' + rotuloDia(estado.diaSel).replace(' · ', ', ');
  const s = resumoDe(pedidosDoDia());
  $('#rel-resumo').innerHTML = `
    <div class="numero"><b>${s.entregues} de ${s.total}</b><span>pedidos entregues</span></div>
    <div class="numero"><b>${dinheiro(s.valorEntregue)}</b><span>valor entregue</span></div>
    <div class="numero"><b>${s.itensEntregues}</b><span>itens entregues</span></div>
    <div class="numero"><b>${estado.rota ? km(estado.rota.distanciaM) : '—'}</b><span>rota planejada</span></div>`;

  const prods = produtosEntregues(pedidosDoDia());
  $('#rel-produtos').innerHTML = prods.length
    ? prods.map((x) => `<li><span>${x.quantidade}× ${esc(x.produto)}</span><b>${dinheiro(x.valor)}</b></li>`).join('')
    : '<li class="sub">Nenhuma entrega marcada ainda.</li>';

  $('#rel-pagamentos').innerHTML = totaisPorPagamento(pedidosDoDia())
    .map((x) => `<li><span>${x.nome} <small class="sub">(${x.pedidos} ${x.pedidos === 1 ? 'pedido' : 'pedidos'})</small></span><b>${dinheiro(x.valor)}</b></li>`).join('');

  const lista = $('#lista-historico');
  if (!estado.historico.length) {
    lista.innerHTML = '<li class="vazio">Os dias finalizados aparecem aqui, com o PDF para baixar de novo.</li>';
    return;
  }
  lista.innerHTML = estado.historico.map((h) => {
    const r = resumoDe(h.pedidos);
    const aberto = diaAberto === String(h.id);
    return `
      <li class="item">
        <button type="button" class="dia-botao" data-acao="ver-historico" data-id="${esc(h.id)}" aria-expanded="${aberto}">
          <span class="item-topo">
            <span class="item-nome">${esc(dataCurta(h.data))}</span>
            <span class="item-valor">${dinheiro(r.valorEntregue)}</span>
          </span>
          <span class="item-desc">${r.entregues} ${r.entregues === 1 ? 'entrega' : 'entregas'} · ${textoItens(r.itensEntregues)}${h.rota ? ' · ' + km(h.rota.distanciaM) : ''}</span>
          <span class="dia-ver">${aberto ? 'Esconder pedidos ▴' : 'Ver pedidos ▾'}</span>
        </button>
        ${aberto ? htmlDiaAnterior(h) : ''}
        <div class="item-acoes">
          <button type="button" class="btn-texto" data-acao="pdf-historico" data-id="${esc(h.id)}">Baixar PDF</button>
          <button type="button" class="btn-texto" data-acao="excluir-historico" data-id="${esc(h.id)}">Excluir</button>
        </div>
      </li>`;
  }).join('');
}

// Carrega a biblioteca de PDF só quando precisa (deixa o app abrir mais rápido).
let promessaPdfLib = null;
function carregarPdfLib() {
  if (window.PDFLib) return Promise.resolve(window.PDFLib);
  if (!promessaPdfLib) {
    promessaPdfLib = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'lib/pdf-lib.min.js';
      s.onload = () => resolve(window.PDFLib);
      s.onerror = () => { promessaPdfLib = null; reject(new Error('Não consegui carregar o gerador de PDF.')); };
      document.head.appendChild(s);
    });
  }
  return promessaPdfLib;
}

// As fontes padrão do PDF só aceitam letras do português/latim. Troca o resto.
function textoPdf(s) {
  return String(s ?? '')
    .replace(/[  ]/g, ' ')
    .replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-').replace(/…/g, '...')
    .replace(/\s+/g, ' ')
    .replace(/[^\x20-\x7E\xA1-\xFF]/g, '?')
    .trim();
}

async function gerarPdf(dia) {
  const { PDFDocument, StandardFonts, rgb } = await carregarPdfLib();
  // Dias finalizados já guardam o cálculo (com o preço daquele dia); senão, calcula agora.
  const listaDeClientes = dia.tipo === 'clientes';
  const combustivel = listaDeClientes ? null
    : (dia.combustivel !== undefined ? dia.combustivel : await calcularCombustivel(dia));
  const doc = await PDFDocument.create();
  doc.setTitle(listaDeClientes ? `Lista de clientes ${dataCurta(dia.data)}` : `Relatório de entregas ${dataCurta(dia.data)}`);
  const fonte = await doc.embedFont(StandardFonts.Helvetica);
  const negrito = await doc.embedFont(StandardFonts.HelveticaBold);

  const L = 595.28, A = 841.89, M = 40; // tamanho A4 e margem, em pontos
  const larguraUtil = L - 2 * M;
  const cinza = rgb(0.38, 0.4, 0.44), tinta = rgb(0.11, 0.13, 0.15), laranja = rgb(0.91, 0.35, 0.05), linhaCor = rgb(0.86, 0.87, 0.89);
  let pagina, y;

  const novaPagina = () => { pagina = doc.addPage([L, A]); y = A - M; };
  const escrever = (txt, x, yy, { tam = 10, f = fonte, cor = tinta } = {}) =>
    pagina.drawText(textoPdf(txt), { x, y: yy, size: tam, font: f, color: cor });

  // Quebra um texto em linhas que cabem na largura informada.
  function quebrar(txt, f, tam, largura) {
    const palavras = textoPdf(txt).split(' ');
    const linhas = [];
    let atual = '';
    palavras.forEach((p) => {
      const teste = atual ? atual + ' ' + p : p;
      if (f.widthOfTextAtSize(teste, tam) <= largura) { atual = teste; return; }
      if (atual) linhas.push(atual);
      // palavra maior que a coluna: corta em pedaços
      let resto = p;
      while (f.widthOfTextAtSize(resto, tam) > largura && resto.length > 1) {
        let n = resto.length - 1;
        while (n > 1 && f.widthOfTextAtSize(resto.slice(0, n), tam) > largura) n--;
        linhas.push(resto.slice(0, n));
        resto = resto.slice(n);
      }
      atual = resto;
    });
    if (atual) linhas.push(atual);
    return linhas.length ? linhas : [''];
  }

  const garantirEspaco = (altura) => { if (y - altura < M + 20) novaPagina(); };

  function titulo(txt) {
    garantirEspaco(40);
    y -= 14;
    escrever(txt, M, y, { tam: 13, f: negrito });
    y -= 10;
  }

  // Tabela simples: colunas = [{titulo, largura, alinhar:'dir'?}], linhas = [[...textos]]
  function tabela(colunas, linhas, rodape) {
    const tam = 9, alturaLinha = 11, pad = 4;
    const cabecalho = () => {
      garantirEspaco(24);
      pagina.drawRectangle({ x: M, y: y - 16, width: larguraUtil, height: 18, color: rgb(0.95, 0.95, 0.96) });
      let x = M;
      colunas.forEach((c) => {
        const w = negrito.widthOfTextAtSize(textoPdf(c.titulo), tam);
        escrever(c.titulo, c.alinhar === 'dir' ? x + c.largura - pad - w : x + pad, y - 11, { tam, f: negrito, cor: cinza });
        x += c.largura;
      });
      y -= 18;
    };
    cabecalho();
    const todas = rodape ? [...linhas, rodape] : linhas;
    todas.forEach((linha, li) => {
      const ehRodape = rodape && li === todas.length - 1;
      const f = ehRodape ? negrito : fonte;
      // Uma célula pode ser um texto ou uma lista de textos (cada um começa numa linha nova).
      const celulas = linha.map((txt, i) => [].concat(txt).flatMap((t) => quebrar(t, f, tam, colunas[i].largura - 2 * pad)));
      const altura = Math.max(...celulas.map((c) => c.length)) * alturaLinha + 2 * pad;
      if (y - altura < M + 20) { novaPagina(); cabecalho(); }
      let x = M;
      celulas.forEach((linhasCel, i) => {
        const c = colunas[i];
        linhasCel.forEach((t, k) => {
          const yy = y - pad - 8 - k * alturaLinha;
          const w = f.widthOfTextAtSize(t, tam);
          escrever(t, c.alinhar === 'dir' ? x + c.largura - pad - w : x + pad, yy, { tam, f });
        });
        x += c.largura;
      });
      y -= altura;
      pagina.drawLine({ start: { x: M, y }, end: { x: M + larguraUtil, y }, thickness: ehRodape ? 1 : 0.5, color: linhaCor });
    });
  }

  if (listaDeClientes) {
    // ---- PDF da agenda: código, nome, endereço e telefone de cada cliente ----
    novaPagina();
    pagina.drawRectangle({ x: 0, y: A - 6, width: L, height: 6, color: laranja });
    escrever('Lista de clientes', M, y - 18, { tam: 20, f: negrito });
    y -= 36;
    escrever(`${dia.clientes.length} ${dia.clientes.length === 1 ? 'cliente' : 'clientes'} · ${dataLonga(dia.data)}`, M, y, { tam: 11, cor: cinza });
    y -= 10;
    tabela([
      { titulo: 'Código', largura: 50 },
      { titulo: 'Nome', largura: 130 },
      { titulo: 'Endereço', largura: 230 },
      { titulo: 'Telefone', largura: 105 }
    ], dia.clientes.map((c) => [
      codigoTexto(c.codigo),
      c.nome,
      [textoEndereco(c), ...(c.referencia ? ['Ref.: ' + c.referencia] : [])],
      c.telefone || '-'
    ]));
  } else {
    // ---- Cabeçalho ----
    novaPagina();
    pagina.drawRectangle({ x: 0, y: A - 6, width: L, height: 6, color: laranja });
    escrever('Relatório de entregas', M, y - 18, { tam: 20, f: negrito });
    y -= 36;
    escrever(dataLonga(dia.data), M, y, { tam: 11, cor: cinza });
    y -= 14;
    if (dia.base) { escrever('Ponto de saída: ' + dia.base, M, y, { tam: 9.5, cor: cinza }); y -= 12; }

    // ---- Quadro de resumo ----
    const s = resumoDe(dia.pedidos);
    const caixas = [
      [`${s.entregues} de ${s.total}`, 'pedidos entregues'],
      [dinheiro(s.valorEntregue), 'valor entregue'],
      [String(s.itensEntregues), 'itens entregues'],
      [dia.rota ? km(dia.rota.distanciaM) : '-', dia.rota ? 'rota planejada (' + duracao(dia.rota.duracaoMs) + ')' : 'rota planejada']
    ];
    y -= 12;
    const lc = larguraUtil / 4;
    caixas.forEach(([v, rot], i) => {
      const x = M + i * lc;
      pagina.drawRectangle({ x: x + 2, y: y - 44, width: lc - 4, height: 46, color: rgb(0.96, 0.96, 0.97) });
      escrever(v, x + 10, y - 20, { tam: 14, f: negrito });
      escrever(rot, x + 10, y - 35, { tam: 8, cor: cinza });
    });
    y -= 56;

    // ---- Gasto estimado com combustível (só aparece aqui, no PDF) ----
    if (combustivel) {
      pagina.drawRectangle({ x: M + 2, y: y - 30, width: larguraUtil - 4, height: 32, color: rgb(1, 0.945, 0.902) });
      escrever('Gasto estimado com combustível', M + 12, y - 19, { tam: 11, f: negrito });
      const valorTxt = dinheiro(combustivel.valor);
      escrever(valorTxt, M + larguraUtil - 12 - negrito.widthOfTextAtSize(textoPdf(valorTxt), 14), y - 20, { tam: 14, f: negrito, cor: laranja });
      y -= 42;
    }

    const colunas = [
      { titulo: '#', largura: 20 },
      { titulo: 'Hora', largura: 34 },
      { titulo: 'Cliente', largura: 82 },
      { titulo: 'Endereço', largura: 128 },
      { titulo: 'Produtos', largura: 165 },
      { titulo: 'Itens', largura: 26, alinhar: 'dir' },
      { titulo: 'Total', largura: 60, alinhar: 'dir' }
    ];
    // Cada produto numa linha: "2x Botijão 13 kg (R$ 110,00 cada)" e a observação no fim.
    const celulaProdutos = (p) => [
      ...p.itens.map((i) => `${i.quantidade}x ${i.produto} (${dinheiro(i.preco)} cada)`),
      'Pagamento: ' + nomePagamento(p),
      ...(p.obs ? ['Obs.: ' + p.obs] : [])
    ];

    // ---- Entregas feitas (na ordem real em que aconteceram) ----
    const feitos = dia.pedidos.filter((p) => p.status === 'entregue')
      .sort((a, b) => String(a.entregueEm).localeCompare(String(b.entregueEm)));
    titulo('Entregas realizadas (na ordem em que foram feitas)');
    if (feitos.length) {
      tabela(colunas,
        feitos.map((p, i) => [String(i + 1), hora(p.entregueEm), nomeComCodigo(p), textoEndereco(p), celulaProdutos(p), String(p.quantidade), dinheiro(p.valor)]),
        ['', '', 'Total', '', '', String(s.itensEntregues), dinheiro(s.valorEntregue)]);
    } else {
      y -= 6; escrever('Nenhuma entrega registrada.', M, y, { cor: cinza }); y -= 10;
    }

    // ---- Total de cada forma de pagamento ----
    if (feitos.length) {
      titulo('Total por forma de pagamento');
      tabela([
        { titulo: 'Forma de pagamento', largura: 355 },
        { titulo: 'Pedidos', largura: 70, alinhar: 'dir' },
        { titulo: 'Valor', largura: 90, alinhar: 'dir' }
      ], totaisPorPagamento(dia.pedidos).map((x) => [x.nome, String(x.pedidos), dinheiro(x.valor)]),
      ['Total', String(s.entregues), dinheiro(s.valorEntregue)]);
    }

    // ---- Produtos entregues (somados) ----
    const prods = produtosEntregues(dia.pedidos);
    if (prods.length) {
      titulo('Produtos entregues no dia');
      tabela([
        { titulo: 'Produto', largura: 355 },
        { titulo: 'Quantidade', largura: 70, alinhar: 'dir' },
        { titulo: 'Valor', largura: 90, alinhar: 'dir' }
      ], prods.map((x) => [x.produto, String(x.quantidade), dinheiro(x.valor)]),
      ['Total', String(s.itensEntregues), dinheiro(s.valorEntregue)]);
    }

    // ---- Pendentes ----
    const naoFeitos = dia.pedidos.filter((p) => p.status !== 'entregue');
    if (naoFeitos.length) {
      titulo('Pedidos não entregues');
      tabela(colunas.map((c) => (c.titulo === 'Hora' ? { ...c, titulo: '' } : c)),
        naoFeitos.map((p, i) => [String(i + 1), '', nomeComCodigo(p), textoEndereco(p), celulaProdutos(p), String(p.quantidade), dinheiro(p.valor)]),
        ['', '', 'Total', '', '', String(naoFeitos.reduce((t, p) => t + p.quantidade, 0)), dinheiro(naoFeitos.reduce((t, p) => t + p.valor, 0))]);
    }

    // ---- Rota planejada ----
    if (dia.rota) {
      const r = dia.rota;
      const porId = Object.fromEntries(dia.pedidos.map((p) => [p.id, p]));
      titulo('Rota planejada pelo app');
      y -= 4;
      const opPdf = r.opcoes && r.opcoes[r.opcao];
    escrever(`Calculada às ${hora(r.calculadaEm)} · ${km(r.distanciaM)} · ${duracao(r.duracaoMs)} dirigindo` +
      (opPdf ? ` · opção: ${nomeDaOpcao(opPdf).titulo}` : '') +
      (r.aproximada ? ' (estimativa em linha reta)' : ' (distâncias reais pelas ruas)'), M, y, { tam: 9, cor: cinza });
    if (opPdf && r.cadastro && !r.aproximada && r.cadastro.distanciaM - opPdf.distanciaM >= 100) {
      y -= 12;
      escrever(`Economia em relação à ordem de cadastro: ${km(r.cadastro.distanciaM - opPdf.distanciaM)} e ${duracao(Math.max(0, r.cadastro.duracaoMs - opPdf.duracaoMs))}.`, M, y, { tam: 9, cor: cinza });
    }
      y -= 6;
      const linhasRota = [['S', 'Saída', r.origemTexto || '', '']];
      r.ordem.forEach((id, i) => {
        const p = porId[id];
        const t = (r.trechos || [])[i];
        if (p) linhasRota.push([String(i + 1), nomeComCodigo(p), textoEndereco(p), t ? `${km(t.distanciaM)} · ${duracao(t.duracaoMs)}` : '']);
      });
      const tv = (r.trechos || [])[r.ordem.length];
      linhasRota.push(['S', 'Volta', r.destinoTexto || '', tv ? `${km(tv.distanciaM)} · ${duracao(tv.duracaoMs)}` : '']);
      tabela([
        { titulo: 'Ordem', largura: 40 },
        { titulo: 'Parada', largura: 120 },
        { titulo: 'Endereço', largura: 245 },
        { titulo: 'Trecho', largura: 110, alinhar: 'dir' }
      ], linhasRota);
    }
  }

  // ---- Rodapé com número das páginas ----
  const paginas = doc.getPages();
  const geradoEm = new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  paginas.forEach((pg, i) => {
    pg.drawText(textoPdf(`Entregas do Dia · gerado em ${geradoEm}`), { x: M, y: 22, size: 8, font: fonte, color: cinza });
    const t = `Página ${i + 1} de ${paginas.length}`;
    pg.drawText(textoPdf(t), { x: L - M - fonte.widthOfTextAtSize(textoPdf(t), 8), y: 22, size: 8, font: fonte, color: cinza });
  });

  const bytes = await doc.save();
  return new Blob([bytes], { type: 'application/pdf' });
}

async function baixarPdf(dia) {
  try {
    const blob = await gerarPdf(dia);
    baixarArquivo(blob, dia.arquivo || `entregas-${dia.data}.pdf`);
    return true;
  } catch (e) {
    console.error(e);
    avisar('Não consegui gerar o PDF: ' + (e.message || e), 'erro');
    return false;
  }
}

$('#btn-pdf').addEventListener('click', async () => {
  if (!pedidosDoDia().length) { avisar('Não há pedidos neste dia para o relatório.', 'erro'); return; }
  if (await baixarPdf(diaAtual())) avisar('PDF gerado.', 'ok');
});

$('#btn-finalizar').addEventListener('click', async () => {
  const s = resumoDe(pedidosDoDia());
  if (!s.entregues) { avisar('Nenhuma entrega marcada como feita neste dia ainda.', 'erro'); return; }
  const diaFinal = estado.diaSel;
  const seguinte = somarDias(diaFinal, 1);
  const semPagamento = entregues().filter((p) => !p.pagamento).length;
  const msg = `Finalizar ${rotuloDia(diaFinal)} com ${s.entregues} ${s.entregues === 1 ? 'entrega' : 'entregas'} (${dinheiro(s.valorEntregue)})?` +
    (s.pendentes ? `\n\n${s.pendentes} pedido(s) não entregue(s) passam para ${rotuloDia(seguinte)}.` : '') +
    (semPagamento ? `\n\nAtenção: ${semPagamento} entrega(s) sem forma de pagamento informada.` : '');
  if (!confirm(msg)) return;

  const dia = diaAtual();
  // Calcula o combustível uma vez e guarda junto com o dia (o PDF do histórico usa este valor).
  try { dia.combustivel = await calcularCombustivel(dia); } catch (e) { dia.combustivel = null; }
  const registro = normalizarDia(JSON.parse(JSON.stringify(
    Object.assign({ id: novoId(), finalizadoEm: new Date().toISOString() }, dia))));
  await historicoPronto; // garante que o histórico já foi carregado antes de acrescentar
  estado.historico.unshift(registro);
  // Tira as entregas feitas DESTE dia; as não entregues deste dia passam para o dia seguinte.
  estado.pedidos = estado.pedidos.filter((p) => !(p.dataEntrega === diaFinal && p.status === 'entregue'));
  estado.pedidos.forEach((p) => { if (p.dataEntrega === diaFinal) p.dataEntrega = seguinte; });
  if (s.pendentes && estado.rotas[seguinte]) estado.rotas[seguinte].alterada = true;
  estado.rota = null;
  salvarHistorico();
  salvarPedidos();
  salvarRota();
  limparMapa();
  renderizarTudo();
  await baixarPdf(dia);
  avisar('Dia finalizado e relatório salvo no histórico.', 'ok');
});

function pdfDoHistorico(id) {
  const h = estado.historico.find((x) => x.id === id);
  if (h) baixarPdf(h);
}

function excluirHistorico(id) {
  const h = estado.historico.find((x) => x.id === id);
  if (!h || !confirm(`Excluir o relatório de ${dataCurta(h.data)}? Isso não pode ser desfeito.`)) return;
  estado.historico = estado.historico.filter((x) => x.id !== id);
  salvarHistorico();
  renderizarRelatorio();
}

// ================= 7. AJUSTES E BACKUP =================

const formConfig = $('#form-config');

// Local do ponto de saída escolhido na tela (ainda não salvo).
let baseLocal = null;
const seletorBase = criarSeletorEndereco('c-base', (pos) => { baseLocal = pos; });

function preencherAjustes() {
  $('#c-base').value = estado.config.base;
  baseLocal = null;
  seletorBase.limpar();
  if (estado.config.baseLat != null) {
    seletorBase.mostrar({ lat: estado.config.baseLat, lng: estado.config.baseLng, precisao: estado.config.basePrecisao }, 'Ponto de saída salvo. Arraste o pino se precisar ajustar.');
  }
}

$('#btn-base-gps').addEventListener('click', async () => {
  try {
    const pos = await posicaoAtual();
    // GPS de celular costuma acertar em poucos metros; computador pode errar por quilômetros.
    pos.precisao = pos.precisaoM > 100 ? 'aproximado' : 'gps';
    if (!$('#c-base').value.trim()) $('#c-base').value = 'Minha casa';
    seletorBase.mostrar(pos, 'Localização atual capturada. Toque em Salvar configurações.');
  } catch (e) {
    avisar(e.message, 'erro');
  }
});

formConfig.addEventListener('submit', async (e) => {
  e.preventDefault();
  const base = $('#c-base').value.trim();
  let pos = baseLocal;
  if (!pos && base) {
    try { pos = await seletorBase.buscarPrimeiro(); } catch (err) { /* tratado abaixo */ }
  }
  if (!pos) {
    avisar('Localize o ponto de saída: toque em Localizar, use sua localização ou marque no mapa.', 'erro');
    return;
  }
  const mudou = pos.lat !== estado.config.baseLat || pos.lng !== estado.config.baseLng;
  estado.config.base = base || 'Ponto de saída';
  estado.config.baseLat = pos.lat;
  estado.config.baseLng = pos.lng;
  estado.config.basePrecisao = pos.precisao || null;
  salvarConfig();
  if (mudou && estado.rota) { estado.rota.alterada = true; salvarRota(); renderizarRota(); }
  avisar('Configurações salvas.', 'ok');
});

$('#btn-exportar').addEventListener('click', () => {
  const dados = {
    app: 'entregas-do-dia', versao: 2, exportadoEm: new Date().toISOString(),
    pedidos: estado.pedidos, rotas: estado.rotas, historico: estado.historico, config: estado.config,
    clientes: estado.clientes, proximoCodigo: estado.proximoCodigo
  };
  baixarArquivo(new Blob([JSON.stringify(dados, null, 2)], { type: 'application/json' }), `backup-entregas-${hojeISO()}.json`);
});

$('#arquivo-importar').addEventListener('change', async (e) => {
  const arquivo = e.target.files[0];
  e.target.value = '';
  if (!arquivo) return;
  try {
    const dados = JSON.parse(await arquivo.text());
    if (dados.app !== 'entregas-do-dia' || !Array.isArray(dados.pedidos)) throw new Error('Arquivo não reconhecido.');
    if (!confirm('Substituir os dados deste aparelho pelos do backup?')) return;
    estado.pedidos = dados.pedidos.map(normalizarPedido);
    estado.rotas = dados.rotas && typeof dados.rotas === 'object' ? dados.rotas : (dados.rota ? { [hojeISO()]: dados.rota } : {});
    await historicoPronto;
    estado.historico = (Array.isArray(dados.historico) ? dados.historico : []).map(normalizarDia);
    estado.clientes = Array.isArray(dados.clientes) ? dados.clientes : [];
    estado.proximoCodigo = Math.max(Number(dados.proximoCodigo) || 1, ...estado.clientes.map((x) => x.codigo + 1), 1);
    salvarClientes();
    const c = dados.config || {};
    estado.config = { base: c.base || '', baseLat: c.baseLat ?? null, baseLng: c.baseLng ?? null };
    salvarPedidos(); salvarRota(); salvarHistorico(); salvarConfig();
    preencherAjustes();
    limparMapa();
    renderizarTudo();
    avisar('Backup importado.', 'ok');
  } catch (err) {
    avisar('Não consegui importar: ' + err.message, 'erro');
  }
});

// ================= 8. ABAS E INICIALIZAÇÃO =================

function mostrarAba(nome) {
  document.querySelectorAll('.aba').forEach((s) => s.classList.toggle('ativa', s.id === 'aba-' + nome));
  document.querySelectorAll('.tab').forEach((t) => {
    const ativa = t.dataset.aba === nome;
    t.classList.toggle('ativa', ativa);
    t.setAttribute('aria-selected', String(ativa));
  });
  window.scrollTo(0, 0);
  reajustarMapas();
  if (nome === 'rota') { if (estado.rota) desenharRotaNoMapa(); else limparMapa(); }
}
document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => mostrarAba(t.dataset.aba)));

function renderizarTopo() {
  const d = dataLonga(hojeISO());
  $('#data-hoje').textContent = d.charAt(0).toUpperCase() + d.slice(1);
  const aFazer = (dia) => estado.pedidos.filter((p) => p.dataEntrega === dia && p.status !== 'entregue');
  const hoje = aFazer(hojeISO());
  const amanha = aFazer(somarDias(hojeISO(), 1));
  $('#resumo-topo').innerHTML = `Hoje: <b>${hoje.length}</b> a entregar · <b>${dinheiro(hoje.reduce((s, p) => s + p.valor, 0))}</b>` +
    (amanha.length ? ` · Amanhã: <b>${amanha.length}</b>` : '');
  renderizarBarraDia();
}

// ---- Barra do dia escolhido ----
function renderizarBarraDia() {
  $('#dia-rotulo').textContent = rotuloDia(estado.diaSel, false).split(',')[0];
  $('#dia-escolhido').value = estado.diaSel;
  document.querySelectorAll('[data-ir]').forEach((b) => {
    const alvo = b.dataset.ir === 'hoje' ? hojeISO() : somarDias(hojeISO(), 1);
    b.classList.toggle('ativo', alvo === estado.diaSel);
  });
}

function mudarDia(dia) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return;
  estado.diaSel = dia;
  estado.filtroStatus = 'todos';
  if (!estado.editandoId) { $('#f-data').value = dia; atualizarDicaData(); }
  renderizarTudo();
  if ($('#aba-rota').classList.contains('ativa')) {
    if (estado.rota) desenharRotaNoMapa();
    else limparMapa();
  }
}
$('#dia-anterior').addEventListener('click', () => mudarDia(somarDias(estado.diaSel, -1)));
$('#dia-proximo').addEventListener('click', () => mudarDia(somarDias(estado.diaSel, 1)));
$('#dia-escolhido').addEventListener('change', (e) => { if (e.target.value) mudarDia(e.target.value); });
document.querySelectorAll('[data-ir]').forEach((b) => b.addEventListener('click', () => {
  estado.vista = 'dia';
  mudarDia(b.dataset.ir === 'hoje' ? hojeISO() : somarDias(hojeISO(), 1));
}));

function renderizarTudo() {
  renderizarTopo();
  renderizarCatalogo();
  renderizarPedidos();
  renderizarClientes();
  renderizarRota();
  renderizarRelatorio();
}

salvarPedidos(); // grava já convertidos os pedidos de versões antigas (data e status)
adicionarLinhaItem();
$('#f-data').value = estado.diaSel;
atualizarDicaData();
renderizarTudo();
if (estado.config.baseLat == null) mostrarAba('ajustes');
preencherAjustes();

// O histórico chega um instante depois (vem do IndexedDB).
const historicoPronto = carregarHistorico().then(() => { renderizarRelatorio(); renderizarCatalogo(); });

// Pede ao navegador para não apagar os dados do app quando o celular ficar sem espaço.
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

// Permite instalar o app e abrir sem internet (só funciona em https ou localhost).
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

}
