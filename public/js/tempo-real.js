// Tempo real: o que muda no computador aparece no celular (e vice-versa) sozinho.
// Usa o Supabase Realtime: o banco avisa só a LINHA que mudou (pouquíssimo egress),
// e a tela é atualizada sem baixar tudo de novo.
// Se ela estiver digitando ou com uma janela aberta, espera terminar para redesenhar.

let canalTempoReal = null;
let trRedesenharPendente = false;
let trTimer = null;
let trJaConectou = false;
let trTelaInteira = false;

function iniciarTempoReal(){
  if(canalTempoReal || !CURRENT_USER) return;
  const filtro = `dono=eq.${CURRENT_USER.id}`;
  canalTempoReal = supa.channel('corretora-' + CURRENT_USER.id)
    .on('postgres_changes', { event:'*', schema:'public', table:'clientes', filter: filtro }, p => trCliente(p))
    .on('postgres_changes', { event:'DELETE', schema:'public', table:'clientes' }, p => trCliente(p))
    .on('postgres_changes', { event:'*', schema:'public', table:'documentos', filter: filtro }, p => trDocumento(p))
    .on('postgres_changes', { event:'DELETE', schema:'public', table:'documentos' }, p => trDocumento(p))
    .on('postgres_changes', { event:'*', schema:'public', table:'anotacoes', filter: filtro }, p => trAnotacao(p))
    .on('postgres_changes', { event:'DELETE', schema:'public', table:'anotacoes' }, p => trAnotacao(p))
    .on('postgres_changes', { event:'*', schema:'public', table:'imoveis', filter: filtro }, p => trImovel(p))
    .on('postgres_changes', { event:'DELETE', schema:'public', table:'imoveis' }, p => trImovel(p))
    .on('postgres_changes', { event:'*', schema:'public', table:'imovel_interessados', filter: filtro }, p => trInteresse(p))
    .on('postgres_changes', { event:'DELETE', schema:'public', table:'imovel_interessados' }, p => trInteresse(p))
    .on('postgres_changes', { event:'*', schema:'public', table:'comissoes', filter: filtro }, p => trComissao(p))
    .on('postgres_changes', { event:'DELETE', schema:'public', table:'comissoes' }, p => trComissao(p))
    .on('postgres_changes', { event:'*', schema:'public', table:'compromissos', filter: filtro }, () => trAgendar())
    .on('postgres_changes', { event:'DELETE', schema:'public', table:'compromissos' }, () => trAgendar())
    .subscribe(status => {
      if(status === 'SUBSCRIBED'){
        // Reconectou depois de cair (ex.: celular ficou sem internet): busca o que perdeu
        if(trJaConectou) trRecuperar();
        trJaConectou = true;
      }
    });
}

// ---- Recupera o que mudou enquanto o aparelho estava "dormindo" ----
// No celular, com o app em segundo plano ou a tela apagada, o aviso em tempo real
// fica pausado e as mudanças feitas no computador não chegam. Ao voltar, busca de novo
// só as listas pequenas (clientes ativos, avisos, comissões) e, se estiver na tela de
// Imóveis/ficha, os imóveis. No máximo uma vez a cada 30 segundos.
let trRecuperando = false;
let trSaiuEm = 0;
async function trRecuperar(){
  if(!CURRENT_USER || trRecuperando) return;
  if(Date.now() - DADOS.carregadoEm < 30 * 1000) return;
  trRecuperando = true;
  try {
    if(!(await carregarBase())) return;
    // (imóveis já vêm junto no carregarBase)
    arquivadosCache = null;          // lista de arquivados: busca de novo quando abrir
    trTelaInteira = true;            // ficha do cliente: recarrega documentos e histórico
    trAgendar();
  } finally { trRecuperando = false; }
}
function trAoVoltar(){
  if(!CURRENT_USER) return;
  // Garante que o aviso em tempo real volte a funcionar
  try { if(supa.realtime && !supa.realtime.isConnected()) supa.realtime.connect(); } catch(e){}
  const ficouFora = trSaiuEm && Date.now() - trSaiuEm > 20 * 1000;  // app em segundo plano
  const antigo = Date.now() - DADOS.carregadoEm > 5 * 60 * 1000;    // regra antiga
  trSaiuEm = 0;
  if(ficouFora || antigo) trRecuperar();
}
document.addEventListener('visibilitychange', () => {
  if(document.visibilityState === 'hidden') trSaiuEm = Date.now();
  else trAoVoltar();
});
window.addEventListener('focus', trAoVoltar);
window.addEventListener('pageshow', e => { if(e.persisted) { trSaiuEm = trSaiuEm || 1; trAoVoltar(); } });

// Imóveis: aplica só a linha que mudou (não busca a lista de novo)
let trImoveisMudou = false;
function trImoveis(){ trImoveisMudou = true; trAgendar(); }
function trImovel(p){
  if(!DADOS.imoveis){ trAgendar(); return; }
  if(p.eventType === 'DELETE'){
    const id = p.old && p.old.id; if(!id) return;
    DADOS.imoveis = DADOS.imoveis.filter(i => i.id !== id);
    DADOS.interessados = (DADOS.interessados || []).filter(x => x.imovel_id !== id);
    DADOS.docsAviso = DADOS.docsAviso.filter(d => d.imovel_id !== id);
  } else {
    const i = DADOS.imoveis.findIndex(x => x.id === p.new.id);
    if(i >= 0) Object.assign(DADOS.imoveis[i], p.new); else DADOS.imoveis.unshift(p.new);
  }
  trAgendar();
}
function trInteresse(p){
  DADOS.interessados = DADOS.interessados || [];
  if(p.eventType === 'DELETE'){ const id = p.old && p.old.id; if(id) DADOS.interessados = DADOS.interessados.filter(x => x.id !== id); }
  else if(!DADOS.interessados.find(x => x.id === p.new.id)) DADOS.interessados.push({ id:p.new.id, imovel_id:p.new.imovel_id, cliente_id:p.new.cliente_id });
  trAgendar();
}
function trComissao(p){
  if(p.eventType === 'DELETE'){ const id = p.old && p.old.id; if(id) DADOS.comissoes = (DADOS.comissoes || []).filter(k => k.id !== id); }
  else guardarComissaoLocal(p.new);
  trAgendar();
}

// ---- aplica a mudança só no que já está guardado na tela ----
function trCliente(p){
  if(p.eventType === 'DELETE'){
    const id = p.old && p.old.id; if(!id) return;
    DADOS.clientes = DADOS.clientes.filter(c => c.id !== id);
    DADOS.docsAviso = DADOS.docsAviso.filter(d => d.cliente_id !== id);
  } else {
    if(p.new.arquivado || (p.old && p.old.arquivado)) arquivadosCache = null;
    guardarClienteLocal(p.new);
    if(ficha && ficha.c.id === p.new.id) Object.assign(ficha.c, p.new);
  }
  trAgendar();
}

function trDocumento(p){
  if(p.eventType === 'DELETE'){
    const id = p.old && p.old.id; if(!id) return;
    DADOS.docsAviso = DADOS.docsAviso.filter(d => d.id !== id);
    if(ficha) ficha.docs = ficha.docs.filter(d => d.id !== id);
    if(fichaImo) fichaImo.docs = fichaImo.docs.filter(d => d.id !== id);
  } else {
    const d = p.new;
    atualizarAvisoDoc(d);
    const alvo = (ficha && d.cliente_id && ficha.c.id === d.cliente_id) ? ficha
               : (fichaImo && d.imovel_id && fichaImo.i.id === d.imovel_id) ? fichaImo : null;
    if(alvo){
      const i = alvo.docs.findIndex(x => x.id === d.id);
      if(i >= 0) alvo.docs[i] = d; else alvo.docs.push(d);
      alvo.docs.sort((a, b) => a.ordem - b.ordem);
    }
  }
  trAgendar();
}

function trAnotacao(p){
  if(p.eventType === 'DELETE'){
    const id = p.old && p.old.id; if(!id) return;
    if(ficha) ficha.anot = ficha.anot.filter(a => a.id !== id);
  } else if(p.eventType === 'INSERT'){
    const a = p.new;
    if(a.lembrete && !DADOS.lembretesRecentes.find(l => l.cliente_id === a.cliente_id && l.lembrete === a.lembrete && l.criado_em === a.criado_em))
      DADOS.lembretesRecentes.push({ cliente_id: a.cliente_id, lembrete: a.lembrete, criado_em: a.criado_em });
    if(ficha && ficha.c.id === a.cliente_id && !ficha.anot.find(x => x.id === a.id)) ficha.anot.unshift(a);
  }
  trAgendar();
}

// ---- redesenha a tela (junta várias mudanças seguidas numa só) ----
function trAgendar(){
  clearTimeout(trTimer);
  trTimer = setTimeout(trRedesenhar, 700);
}

function trOcupada(){
  if(pilhaModais.length) return true;
  const ativo = document.activeElement;
  // Digitando (busca, anotação): não apaga o que está sendo escrito
  return !!(ativo && $('#conteudo').contains(ativo) && /^(INPUT|TEXTAREA|SELECT)$/.test(ativo.tagName) && ativo.value);
}

async function trRedesenhar(){
  if(!CURRENT_USER) return;
  if(trOcupada()){ trRedesenharPendente = true; return; }
  trRedesenharPendente = false;
  const { tela } = rotaAtual();
  if(trImoveisMudou){
    trImoveisMudou = false;
    await carregarImoveis(true);
  }
  if(tela === 'comissoes') return desenharComissoes();
  if(tela === 'imoveis') return desenharImoveis();
  if(tela === 'imovel' && fichaImo){
    if(!imovelPorId(fichaImo.i.id)){ fichaImo = null; avisar('Este imóvel foi excluído em outro aparelho.'); location.hash = '#imoveis'; return; }
    if(trTelaInteira){ trTelaInteira = false; return mostrarTelaAtual(); }
    return desenharFichaImovel();
  }
  if(tela === 'clientes') desenharClientes();
  // Meu dia e Agenda: busca só os compromissos da tela (lista pequena)
  else if(tela === 'meu-dia' || tela === 'agenda') mostrarTelaAtual();
  else if(tela === 'cliente' && ficha){
    if(trTelaInteira){ trTelaInteira = false; if(!DADOS.clientes.find(c => c.id === ficha.c.id) && !ficha.c.arquivado) trAtualizarFicha(); else mostrarTelaAtual(); }
    else trAtualizarFicha();
  }
  trTelaInteira = false;
}

async function trAtualizarFicha(){
  const id = ficha.c.id;
  const { data, error } = await supa.from('compromissos')
    .select('id,cliente_id,tipo,titulo,inicio,endereco,observacao,concluido,lembrete_enviado_em')
    .eq('cliente_id', id).gte('inicio', inicioDoDia().toISOString()).order('inicio').limit(10);
  if(!ficha || ficha.c.id !== id) return;
  if(!error) ficha.comps = data || [];
  if(!DADOS.clientes.find(c => c.id === id) && !ficha.c.arquivado){
    // Cliente foi excluído no outro aparelho
    ficha = null;
    avisar('Este cliente foi excluído em outro aparelho.');
    location.hash = '#clientes';
    return;
  }
  desenharFicha();
}

// Terminou o que estava fazendo → aplica o que chegou enquanto isso
setInterval(() => { if(trRedesenharPendente && !trOcupada()) trRedesenhar(); }, 1500);

async function pararTempoReal(){
  if(canalTempoReal){ try { await supa.removeChannel(canalTempoReal); } catch(e){} }
  canalTempoReal = null;
}
