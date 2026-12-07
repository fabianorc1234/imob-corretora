// Coisas usadas em todo o sistema: conexão, atalhos, datas, avisos, janelas

let supa = null;
let CURRENT_USER = null;

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));

// Evita que texto digitado vire código na tela
function esc(v){
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
}

// ---------- Listas fixas ----------
const ETAPAS = [
  { id:'novo',         nome:'Novo contato' },
  { id:'visitando',    nome:'Visitando' },
  { id:'proposta',     nome:'Proposta' },
  { id:'documentacao', nome:'Documentação' },
  { id:'fechado',      nome:'Fechado' },
  { id:'perdido',      nome:'Perdido' }
];
const ETAPAS_ATIVAS = ['novo','visitando','proposta','documentacao'];
const nomeEtapa = id => (ETAPAS.find(e => e.id === id) || {}).nome || id;

const TIPOS_COMP = {
  visita:     { nome:'Visita',              cor:'#0F5C4D', tag:'tag-verde' },
  reuniao:    { nome:'Reunião / proposta',  cor:'#1D4ED8', tag:'tag-azul' },
  assinatura: { nome:'Assinatura / cartório', cor:'#B45309', tag:'tag-ambar' },
  captacao:   { nome:'Captação / vistoria', cor:'#6B21A8', tag:'tag-roxo' },
  outro:      { nome:'Outro',               cor:'#5B6660', tag:'' }
};

// ---------- Datas ----------
const DIAS_SEMANA = ['domingo','segunda-feira','terça-feira','quarta-feira','quinta-feira','sexta-feira','sábado'];
const DIAS_CURTOS = ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
const MESES = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];

function inicioDoDia(d = new Date()){ const x = new Date(d); x.setHours(0,0,0,0); return x; }
function somaDias(d, n){ const x = new Date(d); x.setDate(x.getDate() + n); return x; }
function mesmoDia(a, b){ return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate(); }
function dataISO(d){ // aaaa-mm-dd no horário local
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`;
}
function deISO(s){ const [a,m,d] = String(s).split('-').map(Number); return new Date(a, m-1, d); }
function fmtData(d){ const x = new Date(d); return `${String(x.getDate()).padStart(2,'0')}/${String(x.getMonth()+1).padStart(2,'0')}`; }
function fmtDataLonga(d){ const x = new Date(d); return `${DIAS_SEMANA[x.getDay()]}, ${x.getDate()} de ${MESES[x.getMonth()]}`; }
function fmtHora(d){ const x = new Date(d); return `${String(x.getHours()).padStart(2,'0')}:${String(x.getMinutes()).padStart(2,'0')}`; }
function diasEntre(a, b){ return Math.round((inicioDoDia(b) - inicioDoDia(a)) / 86400000); }
function quandoFoi(d){
  const n = diasEntre(d, new Date());
  if(n <= 0) return 'hoje';
  if(n === 1) return 'ontem';
  return `${n} dias`;
}
function fmtDinheiro(v){
  if(v === null || v === undefined || v === '') return '';
  return Number(v).toLocaleString('pt-BR', { style:'currency', currency:'BRL', maximumFractionDigits:0 });
}
function lerNumero(s){ // "850.000" ou "850000,50" → número
  const t = String(s || '').replace(/[^\d,]/g, '').replace(',', '.');
  return t ? Number(t) : null;
}
function iniciais(nome){
  const p = String(nome || '').trim().split(/\s+/).filter(Boolean);
  return ((p[0] || '?')[0] + (p.length > 1 ? p[p.length-1][0] : '')).toUpperCase();
}
function primeiroNome(nome){ return String(nome || '').trim().split(/\s+/)[0] || ''; }

// ---------- Avisos rápidos ----------
function avisar(msg, erro = false){
  const el = document.createElement('div');
  el.className = 'aviso' + (erro ? ' aviso-erro' : '');
  el.textContent = msg;
  $('#avisos').appendChild(el);
  setTimeout(() => el.remove(), erro ? 6000 : 3000);
}
function erroSupa(error, oQue){
  console.error(oQue, error);
  avisar(`Não consegui ${oQue}. ${error && error.message ? '(' + error.message + ')' : 'Confira a internet.'}`, true);
}

// ---------- Janelas ----------
let pilhaModais = [];

// Janelas de cadastro/edição: ao fechar sem salvar (Cancelar, ×, Esc ou clique fora),
// se algo foi alterado, pergunta antes de descartar.
const MODAIS_COM_FORMULARIO = new Set(['modal-cliente','modal-compromisso','modal-doc','modal-imovel','modal-comissao','modal-conta']);
const _estadoInicialForm = {};
function estadoDoForm(m){
  const campos = [...m.querySelectorAll('input,select,textarea')]
    .map(x => (x.type === 'checkbox' || x.type === 'radio') ? x.checked : x.value);
  const fotos = [...m.querySelectorAll('img')].map(i => i.getAttribute('src'));
  return JSON.stringify([campos, fotos]);
}
function formAlterado(id){
  const m = document.getElementById(id);
  if(!m || m.hidden || !(id in _estadoInicialForm)) return false;
  return estadoDoForm(m) !== _estadoInicialForm[id];
}
async function fecharPeloUsuario(id){
  id = id || pilhaModais[pilhaModais.length - 1];
  if(!id) return;
  if(id !== 'modal-confirmar' && formAlterado(id)){
    const ok = await confirmar('Descartar as alterações?', 'O que você mudou nesta janela não será salvo.', { sim:'Descartar', nao:'Continuar editando', perigo:true });
    if(!ok) return; // continua na janela, nada se perde
  }
  fecharModal(id);
}

function abrirModal(id){
  const m = document.getElementById(id);
  if(!m) return;
  m.hidden = false;
  if(MODAIS_COM_FORMULARIO.has(id)) _estadoInicialForm[id] = estadoDoForm(m);
  $('#fundo-modal').hidden = false;
  pilhaModais = pilhaModais.filter(x => x !== id).concat(id);
  const foco = m.querySelector('input:not([type=hidden]),select,textarea');
  if(foco && window.innerWidth > 760) setTimeout(() => foco.focus(), 30);
}
function fecharModal(id){
  const m = document.getElementById(id || pilhaModais[pilhaModais.length - 1]);
  if(!m) return;
  m.hidden = true;
  pilhaModais = pilhaModais.filter(x => x !== m.id);
  delete _estadoInicialForm[m.id];
  if(!pilhaModais.length) $('#fundo-modal').hidden = true;
  if(m.id === 'modal-confirmar' && _confirmarResolver){ _confirmarResolver(false); _confirmarResolver = null; }
  if(m.id === 'modal-escolher' && typeof _escolherResolver !== 'undefined' && _escolherResolver){ const r = _escolherResolver; _escolherResolver = null; r(null); }
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-fechar]');
  if(b){ fecharPeloUsuario(b.closest('.modal').id); }
});
$('#fundo-modal').addEventListener('click', () => fecharPeloUsuario());
document.addEventListener('keydown', e => { if(e.key === 'Escape' && pilhaModais.length) fecharPeloUsuario(); });

// Pergunta Sim/Não no estilo do sistema (sem a caixa do navegador)
let _confirmarResolver = null;
function confirmar(titulo, texto = '', { sim = 'Sim', nao = 'Cancelar', perigo = false } = {}){
  return new Promise(resolve => {
    $('#conf-titulo').textContent = titulo;
    $('#conf-texto').textContent = texto;
    $('#conf-nao').textContent = nao;
    const bSim = $('#conf-sim');
    bSim.textContent = sim;
    bSim.className = 'btn ' + (perigo ? 'btn-perigo-leve' : 'btn-primario');
    _confirmarResolver = resolve;
    abrirModal('modal-confirmar');
  });
}
$('#conf-sim').addEventListener('click', () => {
  const r = _confirmarResolver; _confirmarResolver = null;
  fecharModal('modal-confirmar');
  if(r) r(true);
});
$('#conf-nao').addEventListener('click', () => fecharModal('modal-confirmar'));

// Trava botão enquanto salva (evita salvar duas vezes com clique duplo)
async function comTrava(botao, fn){
  if(botao.disabled) return;
  botao.disabled = true;
  try { return await fn(); } finally { botao.disabled = false; }
}

function initSupabase(){
  supa = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true }
  });
}
