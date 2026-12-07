// Comissões: criadas e atualizadas SOZINHAS conforme o cliente anda nas etapas,
// para não esquecer nenhuma.
//   Proposta/Documentação → cria "Previsto" (valor do imóvel × regra da imobiliária)
//   Fechado               → janela "Venda fechada! Confirme a comissão" → "A receber"
//   Volta p/ Novo/Visitando ou Perdido → apaga a comissão PREVISTA desse cliente
// Regra (muda em "Sua conta"): 6% da venda; corretora 15% captou / 30% vendeu / 45% os dois.

const STATUS_COM = {
  previsto:  { nome:'Previsto',  tag:'' },
  a_receber: { nome:'A receber', tag:'tag-ambar' },
  recebido:  { nome:'Recebido',  tag:'tag-verde' }
};
const PAPEIS = { captou:'Captou', vendeu:'Vendeu', ambos:'Captou e vendeu' };
let comAno = new Date().getFullYear();

function cfgCom(){
  const p = DADOS.perfil || {};
  const n = (v, d) => (v === null || v === undefined || v === '' || isNaN(Number(v))) ? d : Number(v);
  return { total: n(p.com_total, 6), captou: n(p.com_captou, 15), vendeu: n(p.com_vendeu, 30), ambos: n(p.com_ambos, 45) };
}
const pctPapel = papel => cfgCom()[papel] || 0;
function calcComissao(venda, total, papel){
  if(!venda || !total || !papel) return 0;
  return Math.round(venda * total / 100 * pctPapel(papel)) / 100;
}

// ---------- AUTOMÁTICO (uma comissão por negócio) ----------
// Desde 05/12/2026 o negócio é do IMÓVEL: cada imóvel vendido tem a própria comissão.
//  - imóvel dela + comprador dela → captou e vendeu
//  - imóvel dela + outro corretor → captou
//  - comprador dela + imóvel de fora → vendeu (comissão ligada só ao cliente)
function papelDoNegocio(imovel, comprador){ return imovel && comprador ? 'ambos' : (imovel ? 'captou' : 'vendeu'); }

function comissaoDoNegocio({ imovel = null, comprador = null }){
  const ks = DADOS.comissoes || [];
  if(imovel) return ks.find(k => k.imovel_id === imovel.id && k.status !== 'recebido') || null;
  if(comprador) return ks.find(k => k.cliente_id === comprador.id && !k.imovel_id && k.status === 'previsto') || null;
  return null;
}

// Para "+ Lançar comissão" feito à mão a partir de um cliente
function sugerirComissao(c){
  const imos = DADOS.imoveis || [];
  let im = null;
  if(c.tipo === 'vendedor'){
    const dele = imos.filter(i => i.proprietario_id === c.id);
    im = dele.find(i => ['proposta','documentacao','vendido'].includes(i.status)) || dele.find(i => i.status === 'disponivel') || dele[0] || null;
    return { imovel_id: im ? im.id : null, papel:'captou', valor_venda: (im && im.valor) || null };
  }
  im = imos.find(i => i.comprador_id === c.id && ['proposta','documentacao','vendido'].includes(i.status)) || null;
  return { imovel_id: im ? im.id : null, papel: im ? 'ambos' : 'vendeu', valor_venda: (im && im.valor) || c.procura_valor_max || null };
}

async function garantirComissaoPrevista({ imovel = null, comprador = null }){
  if(!imovel && !comprador) return null;
  const papel = papelDoNegocio(imovel, comprador);
  const venda = (imovel && imovel.valor) || (comprador && comprador.procura_valor_max) || null;
  const total = cfgCom().total;
  const k = comissaoDoNegocio({ imovel, comprador });
  if(k){
    // Já existe: só acerta o comprador e o papel (ex.: apareceu o comprador dela)
    const dados = {};
    const cid = comprador ? comprador.id : null;
    if(imovel && k.cliente_id !== cid) dados.cliente_id = cid;
    if(k.papel !== papel){
      dados.papel = papel;
      dados.valor_comissao = calcComissao(k.valor_venda || venda, k.percentual || total, papel) || k.valor_comissao;
    }
    if(Object.keys(dados).length){
      const { error } = await supa.from('comissoes').update(dados).eq('id', k.id);
      if(!error){ Object.assign(k, dados); if(dados.papel) avisar(`Comissão atualizada: ${PAPEIS[papel].toLowerCase()} (${fmtDinheiro(k.valor_comissao) || 'falta o valor'}).`); }
    }
    return k;
  }
  const dados = { cliente_id: comprador ? comprador.id : null, imovel_id: imovel ? imovel.id : null, papel, valor_venda: venda,
    percentual: total, valor_comissao: calcComissao(venda, total, papel), status:'previsto', descricao:'', observacao:'' };
  const { data, error } = await supa.from('comissoes').insert(dados).select('*').single();
  if(error){ erroSupa(error, 'lançar a comissão prevista'); return null; }
  guardarComissaoLocal(data);
  avisar(data.valor_comissao ? `Comissão prevista lançada: ${fmtDinheiro(data.valor_comissao)}.` : 'Comissão prevista lançada (falta o valor da venda).');
  return data;
}

// etapa: proposta | documentacao | vendido (ou fechado) | qualquer outra = negócio voltou/caiu
async function aoMudarNegocio({ imovel = null, comprador = null, etapa }){
  try {
    if(etapa === 'proposta' || etapa === 'documentacao'){
      await garantirComissaoPrevista({ imovel, comprador });
    } else if(etapa === 'vendido' || etapa === 'fechado'){
      const k = await garantirComissaoPrevista({ imovel, comprador });
      if(k && k.status === 'previsto') abrirFormComissao(k, { clienteId: comprador ? comprador.id : null, fechamento: true });
    } else {
      const prev = (DADOS.comissoes || []).filter(k => k.status === 'previsto' &&
        (imovel ? k.imovel_id === imovel.id : (comprador && k.cliente_id === comprador.id && !k.imovel_id)));
      if(!prev.length) return;
      const { error } = await supa.from('comissoes').delete().in('id', prev.map(k => k.id));
      if(!error){ DADOS.comissoes = DADOS.comissoes.filter(k => !prev.includes(k)); avisar('Comissão prevista retirada.'); }
    }
  } catch(e){ console.error(e); }
}

function guardarComissaoLocal(k){
  DADOS.comissoes = DADOS.comissoes || [];
  const i = DADOS.comissoes.findIndex(x => x.id === k.id);
  if(i >= 0) DADOS.comissoes[i] = { ...DADOS.comissoes[i], ...k }; else DADOS.comissoes.unshift(k);
}

async function marcarComissaoRecebida(k){
  const dados = { status:'recebido', data_recebida: dataISO(new Date()) };
  const { error } = await supa.from('comissoes').update(dados).eq('id', k.id);
  if(error) return erroSupa(error, 'marcar como recebida');
  Object.assign(k, dados);
  avisar(`Comissão de ${fmtDinheiro(k.valor_comissao)} marcada como recebida.`);
  mostrarTelaAtual();
}

// ---------- TELA ----------
async function telaComissoes(){
  await carregarImoveis();
  desenharComissoes();
}

function nomeComissao(k){
  const i = k.imovel_id ? imovelPorId(k.imovel_id) : null;
  return k.descricao || (i ? i.titulo : '') || '—';
}

function desenharComissoes(){
  const el = $('#tela-comissoes');
  // Mostra: o que ainda não foi recebido + o que foi recebido no ano escolhido
  const doAno = (DADOS.comissoes || []).filter(k => k.status !== 'recebido' || (k.data_recebida && k.data_recebida.startsWith(String(comAno))));
  const soma = st => doAno.filter(k => k.status === st).reduce((s, k) => s + Number(k.valor_comissao || 0), 0);
  const recebidos = doAno.filter(k => k.status === 'recebido');
  const ordem = { a_receber:0, previsto:1, recebido:2 };
  const lista = [...doAno].sort((a, b) => ordem[a.status] - ordem[b.status] || String(b.data_recebida || b.data_prevista || '').localeCompare(String(a.data_recebida || a.data_prevista || '')));
  const fmtD = d => d ? deISO(d).toLocaleDateString('pt-BR') : '';
  const hoje = dataISO(new Date());
  const cfg = cfgCom();

  el.innerHTML = `
    <div class="cab-tela">
      <div><h1>Comissões</h1>
        <div class="agenda-nav" style="margin-top:6px">
          <button type="button" class="btn btn-pequeno" data-com="ano-" aria-label="Ano anterior">←</button>
          <span class="periodo" style="min-width:60px">${comAno}</span>
          <button type="button" class="btn btn-pequeno" data-com="ano+" aria-label="Próximo ano">→</button>
        </div></div>
      <div class="acoes"><button type="button" class="btn btn-primario" data-com="novo">+ Lançar comissão</button></div>
    </div>
    <div class="kpis">
      <div class="kpi"><div class="kpi-rot">Recebido em ${comAno}</div><div class="kpi-num" style="color:var(--verde)">${fmtDinheiro(soma('recebido')) || 'R$ 0'}</div><div class="dim pequeno">${recebidos.length} venda${recebidos.length !== 1 ? 's' : ''}</div></div>
      <div class="kpi"><div class="kpi-rot">A receber</div><div class="kpi-num" style="color:var(--ambar)">${fmtDinheiro(soma('a_receber')) || 'R$ 0'}</div><div class="dim pequeno">vendas fechadas, aguardando pagamento</div></div>
      <div class="kpi"><div class="kpi-rot">Previsto em negociação</div><div class="kpi-num">${fmtDinheiro(soma('previsto')) || 'R$ 0'}</div><div class="dim pequeno">negócios em proposta e documentação</div></div>
    </div>
    <section class="cartao">
      <h2 style="margin-bottom:6px">Lançamentos</h2>
      <p class="dim pequeno" style="margin:0 0 12px">Regra: ${String(cfg.total).replace('.', ',')}% da venda · sua parte ${cfg.captou}% se captou, ${cfg.vendeu}% se vendeu, ${cfg.ambos}% se captou e vendeu (muda em "Sua conta"). As comissões são lançadas sozinhas quando um imóvel ou um comprador vai para Proposta — uma por imóvel vendido.</p>
      ${lista.length ? `<div class="tabela-box"><table class="tabela">
        <thead><tr><th>Imóvel / descrição</th><th>Cliente</th><th>Papel</th><th class="num">Venda</th><th class="num">Comissão</th><th>Situação</th><th>Data</th><th></th></tr></thead>
        <tbody>${lista.map(k => {
          const c = k.cliente_id ? clientePorId(k.cliente_id) : null;
          const st = STATUS_COM[k.status];
          const atrasada = k.status === 'a_receber' && k.data_prevista && k.data_prevista < hoje;
          const data = k.status === 'recebido' ? fmtD(k.data_recebida) : (k.data_prevista ? 'prev. ' + fmtD(k.data_prevista) : '');
          return `<tr data-id="${k.id}" tabindex="0">
            <td>${esc(nomeComissao(k))}</td>
            <td>${c ? esc(c.nome) : '<span class="dim">—</span>'}</td>
            <td class="dim">${k.papel ? PAPEIS[k.papel] : ''}</td>
            <td class="num">${k.valor_venda ? fmtDinheiro(k.valor_venda) : '<span class="tag tag-ambar">falta valor</span>'}</td>
            <td class="num"><strong>${fmtDinheiro(k.valor_comissao) || 'R$ 0'}</strong></td>
            <td><span class="tag ${atrasada ? 'tag-vermelho' : st.tag}">${atrasada ? 'Atrasada' : st.nome}</span></td>
            <td class="dim">${data}</td>
            <td>${k.status === 'a_receber' ? `<button type="button" class="btn btn-pequeno" data-com="recebida">Recebida</button>` : ''}</td></tr>`;
        }).join('')}</tbody></table></div>
        <p class="dim pequeno" style="margin:10px 0 0">Clique numa linha para editar. Os recebidos de outros anos aparecem trocando o ano no topo.</p>`
      : '<div class="vazio">Nenhuma comissão ainda. Elas aparecem sozinhas quando um cliente vai para Proposta.</div>'}
    </section>`;
}

const telaCom = $('#tela-comissoes');
telaCom.addEventListener('click', e => {
  const b = e.target.closest('[data-com]');
  const tr = e.target.closest('tr[data-id]');
  const k = tr ? (DADOS.comissoes || []).find(x => x.id === tr.dataset.id) : null;
  if(b){
    if(b.dataset.com === 'novo') return abrirFormComissao(null);
    if(b.dataset.com === 'recebida') return k && marcarComissaoRecebida(k);
    comAno += b.dataset.com === 'ano+' ? 1 : -1;
    return desenharComissoes();
  }
  if(k) abrirFormComissao(k);
});
telaCom.addEventListener('keydown', e => {
  if(e.key !== 'Enter') return;
  const tr = e.target.closest('tr[data-id]');
  const k = tr ? (DADOS.comissoes || []).find(x => x.id === tr.dataset.id) : null;
  if(k) abrirFormComissao(k);
});

// ---------- JANELA ----------
let comEditando = null;
let comFechamento = false;
const brNum = v => v === null || v === undefined || v === '' ? '' : Number(v).toLocaleString('pt-BR', { maximumFractionDigits:2 });

async function abrirFormComissao(k, { clienteId = null, fechamento = false } = {}){
  await carregarImoveis();
  comEditando = k; comFechamento = fechamento;
  const cfg = cfgCom();
  $('#t-com').textContent = fechamento ? 'Venda fechada! Confirme a comissão' : (k ? 'Editar comissão' : 'Nova comissão');
  $('#com-dica').hidden = !fechamento;
  const cid = k ? k.cliente_id : clienteId;
  const c = cid ? clientePorId(cid) : null;
  const s = !k && c ? sugerirComissao(c) : null;
  preencherSelectClientes($('#com-cliente'), { incluir: cid, vazio:'— Sem cliente —' });
  $('#com-cliente').value = cid || '';
  const imos = DADOS.imoveis || [];
  const imoId = k ? k.imovel_id : (s ? s.imovel_id : null);
  $('#com-imovel').innerHTML = '<option value="">— Sem imóvel —</option>' + imos.map(i => `<option value="${i.id}">${esc(i.titulo)}${i.bairro ? ' · ' + esc(i.bairro) : ''}</option>`).join('');
  $('#com-imovel').value = imoId || '';
  $('#com-papel').innerHTML = Object.entries(PAPEIS).map(([id, n]) => `<option value="${id}">${n} (${cfg[id]}% da comissão)</option>`).join('');
  $('#com-papel').value = (k && k.papel) || (s && s.papel) || 'vendeu';
  $('#com-descricao').value = (k && k.descricao) || '';
  $('#com-venda').value = brNum(k ? k.valor_venda : (s && s.valor_venda));
  $('#com-pct').value = brNum(k && k.percentual ? k.percentual : cfg.total);
  $('#com-valor').value = k ? brNum(k.valor_comissao) : '';
  if(!k) calcularComissaoForm();
  $('#com-status').value = fechamento ? (k && k.status === 'recebido' ? 'recebido' : 'a_receber') : (k ? k.status : 'previsto');
  $('#com-data-prev').value = k && k.data_prevista ? k.data_prevista : '';
  $('#com-data-rec').value = k && k.data_recebida ? k.data_recebida : '';
  $('#com-obs').value = (k && k.observacao) || '';
  $('#btn-excluir-comissao').hidden = !k;
  // A etapa do imóvel agora muda pela tela do imóvel (que já marca Vendido)
  $('#com-vendido-box').hidden = true;
  $('#com-vendido').checked = true;
  ajustarStatusCom();
  abrirModal('modal-comissao');
}

function ajustarStatusCom(){
  const rec = $('#com-status').value === 'recebido';
  $('#com-data-rec-box').hidden = !rec;
  if(rec && !$('#com-data-rec').value) $('#com-data-rec').value = dataISO(new Date());
}
$('#com-status').addEventListener('change', ajustarStatusCom);

// Venda × comissão total × papel → sua comissão (ela pode mudar o resultado à mão)
function calcularComissaoForm(){
  const v = lerNumero($('#com-venda').value), t = lerNumero($('#com-pct').value.replace('.', ','));
  const valor = calcComissao(v, t, $('#com-papel').value);
  if(valor) $('#com-valor').value = brNum(valor);
}
['#com-venda', '#com-pct'].forEach(s => $(s).addEventListener('input', calcularComissaoForm));
$('#com-papel').addEventListener('change', calcularComissaoForm);
$('#com-imovel').addEventListener('change', () => {
  const im = imovelPorId($('#com-imovel').value);
  if(im && im.valor){ $('#com-venda').value = brNum(im.valor); calcularComissaoForm(); }
});

$('#btn-salvar-comissao').addEventListener('click', () => comTrava($('#btn-salvar-comissao'), async () => {
  const valor = lerNumero($('#com-valor').value);
  const status = $('#com-status').value;
  if(!valor && status !== 'previsto') return avisar('Preencha o valor da venda (ou o valor da sua comissão).', true);
  const dados = {
    cliente_id: $('#com-cliente').value || null,
    imovel_id: $('#com-imovel').value || null,
    descricao: $('#com-descricao').value.trim(),
    papel: $('#com-papel').value,
    valor_venda: lerNumero($('#com-venda').value),
    percentual: lerNumero($('#com-pct').value.replace('.', ',')),
    valor_comissao: valor || 0,
    status,
    data_prevista: $('#com-data-prev').value || null,
    data_recebida: status === 'recebido' ? ($('#com-data-rec').value || dataISO(new Date())) : null,
    observacao: $('#com-obs').value.trim()
  };
  const req = comEditando
    ? supa.from('comissoes').update(dados).eq('id', comEditando.id).select('*').single()
    : supa.from('comissoes').insert(dados).select('*').single();
  const { data, error } = await req;
  if(error) return erroSupa(error, 'salvar a comissão');
  guardarComissaoLocal(data);
  // Fechou a venda: marca o imóvel como vendido
  if(comFechamento && dados.imovel_id && !$('#com-vendido-box').hidden && $('#com-vendido').checked){
    const { error: eI } = await supa.from('imoveis').update({ status:'vendido' }).eq('id', dados.imovel_id);
    const im = imovelPorId(dados.imovel_id);
    if(!eI && im) im.status = 'vendido';
  }
  fecharModal('modal-comissao');
  avisar('Comissão salva.');
  mostrarTelaAtual();
}));

$('#btn-excluir-comissao').addEventListener('click', async () => {
  if(!comEditando) return;
  const ok = await confirmar('Excluir esta comissão?', '', { sim:'Excluir', perigo:true });
  if(!ok) return;
  const { error } = await supa.from('comissoes').delete().eq('id', comEditando.id);
  if(error) return erroSupa(error, 'excluir a comissão');
  DADOS.comissoes = DADOS.comissoes.filter(k => k.id !== comEditando.id);
  fecharModal('modal-comissao');
  mostrarTelaAtual();
});
