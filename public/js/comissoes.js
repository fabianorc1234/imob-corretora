// Comissões: quanto ela já recebeu no ano, quanto tem a receber e quanto está previsto
// nos negócios em andamento. Lançamento manual (a parte dela pode variar por negócio).

const STATUS_COM = {
  previsto:  { nome:'Previsto',  tag:'' },
  a_receber: { nome:'A receber', tag:'tag-ambar' },
  recebido:  { nome:'Recebido',  tag:'tag-verde' }
};
let comAno = new Date().getFullYear();
let comLista = null;

async function telaComissoes(){
  const el = $('#tela-comissoes');
  if(!comLista) el.innerHTML = '<div class="carregando">Carregando…</div>';
  await carregarImoveis();
  // Busca só: o que ainda não foi recebido + o que foi recebido no ano escolhido
  const { data, error } = await supa.from('comissoes')
    .select('id,cliente_id,imovel_id,descricao,valor_venda,percentual,valor_comissao,status,data_prevista,data_recebida,observacao,criado_em')
    .or(`status.neq.recebido,and(data_recebida.gte.${comAno}-01-01,data_recebida.lte.${comAno}-12-31)`)
    .order('criado_em', { ascending:false });
  if(error) return erroSupa(error, 'carregar as comissões');
  comLista = data || [];
  desenharComissoes();
}

function nomeComissao(k){
  const i = k.imovel_id ? imovelPorId(k.imovel_id) : null;
  return k.descricao || (i ? i.titulo : '') || '—';
}

function desenharComissoes(){
  const el = $('#tela-comissoes');
  const soma = st => comLista.filter(k => k.status === st).reduce((s, k) => s + Number(k.valor_comissao || 0), 0);
  const recebidos = comLista.filter(k => k.status === 'recebido');
  const ordem = { a_receber:0, previsto:1, recebido:2 };
  const lista = [...comLista].sort((a, b) => ordem[a.status] - ordem[b.status] || String(b.data_recebida || b.data_prevista || '').localeCompare(String(a.data_recebida || a.data_prevista || '')));
  const fmtD = d => d ? deISO(d).toLocaleDateString('pt-BR') : '';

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
      <div class="kpi"><div class="kpi-rot">A receber</div><div class="kpi-num" style="color:var(--ambar)">${fmtDinheiro(soma('a_receber')) || 'R$ 0'}</div><div class="dim pequeno">vendas assinadas, aguardando pagamento</div></div>
      <div class="kpi"><div class="kpi-rot">Previsto em negociação</div><div class="kpi-num">${fmtDinheiro(soma('previsto')) || 'R$ 0'}</div><div class="dim pequeno">propostas e documentação</div></div>
    </div>
    <section class="cartao">
      <h2 style="margin-bottom:12px">Lançamentos</h2>
      ${lista.length ? `<div class="tabela-box"><table class="tabela">
        <thead><tr><th>Imóvel / descrição</th><th>Cliente</th><th class="num">Venda</th><th class="num">%</th><th class="num">Comissão</th><th>Situação</th><th>Data</th></tr></thead>
        <tbody>${lista.map(k => {
          const c = k.cliente_id ? clientePorId(k.cliente_id) : null;
          const st = STATUS_COM[k.status];
          const data = k.status === 'recebido' ? fmtD(k.data_recebida) : (k.data_prevista ? 'prev. ' + fmtD(k.data_prevista) : '');
          return `<tr data-id="${k.id}" tabindex="0">
            <td>${esc(nomeComissao(k))}</td>
            <td>${c ? esc(c.nome) : '<span class="dim">—</span>'}</td>
            <td class="num">${k.valor_venda ? fmtDinheiro(k.valor_venda) : ''}</td>
            <td class="num">${k.percentual ? String(k.percentual).replace('.', ',') + '%' : ''}</td>
            <td class="num"><strong>${fmtDinheiro(k.valor_comissao)}</strong></td>
            <td><span class="tag ${st.tag}">${st.nome}</span></td>
            <td class="dim">${data}</td></tr>`;
        }).join('')}</tbody></table></div>
        <p class="dim pequeno" style="margin:10px 0 0">Clique numa linha para editar. Os recebidos de outros anos aparecem trocando o ano no topo.</p>`
      : '<div class="vazio">Nenhuma comissão lançada. Use "+ Lançar comissão" — ou o botão na ficha de um cliente em Proposta, Documentação ou Fechado.</div>'}
    </section>`;
}

const telaCom = $('#tela-comissoes');
telaCom.addEventListener('click', e => {
  const b = e.target.closest('[data-com]');
  if(b){
    if(b.dataset.com === 'novo') return abrirFormComissao(null);
    comAno += b.dataset.com === 'ano+' ? 1 : -1;
    return telaComissoes();
  }
  const tr = e.target.closest('tr[data-id]');
  if(tr){ const k = comLista.find(x => x.id === tr.dataset.id); if(k) abrirFormComissao(k); }
});
telaCom.addEventListener('keydown', e => {
  if(e.key !== 'Enter') return;
  const tr = e.target.closest('tr[data-id]');
  if(tr){ const k = comLista.find(x => x.id === tr.dataset.id); if(k) abrirFormComissao(k); }
});

// ---------- JANELA ----------
let comEditando = null;

async function abrirFormComissao(k, { clienteId = null } = {}){
  await carregarImoveis();
  comEditando = k;
  $('#t-com').textContent = k ? 'Editar comissão' : 'Nova comissão';
  const cid = k ? k.cliente_id : clienteId;
  preencherSelectClientes($('#com-cliente'), { incluir: cid, vazio:'— Sem cliente —' });
  $('#com-cliente').value = cid || '';
  const imos = (DADOS.imoveis || []);
  let imoId = k ? k.imovel_id : null;
  if(!k && cid){ // sugere o imóvel ligado ao cliente
    const lig = (DADOS.interessados || []).find(x => x.cliente_id === cid);
    const dele = imos.find(i => i.proprietario_id === cid);
    imoId = (lig && lig.imovel_id) || (dele && dele.id) || null;
  }
  $('#com-imovel').innerHTML = '<option value="">— Sem imóvel —</option>' + imos.map(i => `<option value="${i.id}">${esc(i.titulo)}${i.bairro ? ' · ' + esc(i.bairro) : ''}</option>`).join('');
  $('#com-imovel').value = imoId || '';
  const im = imoId ? imovelPorId(imoId) : null;
  const br = v => v === null || v === undefined || v === '' ? '' : Number(v).toLocaleString('pt-BR', { maximumFractionDigits:2 });
  $('#com-descricao').value = k ? k.descricao : '';
  $('#com-venda').value = k ? br(k.valor_venda) : (im && im.valor ? br(im.valor) : '');
  $('#com-pct').value = k ? br(k.percentual) : '';
  $('#com-valor').value = k ? br(k.valor_comissao) : '';
  const etapa = cid && clientePorId(cid) ? clientePorId(cid).etapa : '';
  $('#com-status').value = k ? k.status : (etapa === 'fechado' ? 'a_receber' : 'previsto');
  $('#com-data-prev').value = k && k.data_prevista ? k.data_prevista : '';
  $('#com-data-rec').value = k && k.data_recebida ? k.data_recebida : '';
  $('#com-obs').value = k ? k.observacao : '';
  $('#btn-excluir-comissao').hidden = !k;
  ajustarStatusCom();
  abrirModal('modal-comissao');
}

function ajustarStatusCom(){
  const rec = $('#com-status').value === 'recebido';
  $('#com-data-rec-box').hidden = !rec;
  if(rec && !$('#com-data-rec').value) $('#com-data-rec').value = dataISO(new Date());
}
$('#com-status').addEventListener('change', ajustarStatusCom);

// Valor da venda × % → comissão (ela pode mudar o resultado à mão)
function calcularComissao(){
  const v = lerNumero($('#com-venda').value), p = lerNumero($('#com-pct').value.replace('.', ','));
  if(v && p) $('#com-valor').value = (Math.round(v * p) / 100).toLocaleString('pt-BR', { maximumFractionDigits:2 });
}
$('#com-venda').addEventListener('input', calcularComissao);
$('#com-pct').addEventListener('input', calcularComissao);
$('#com-imovel').addEventListener('change', () => {
  const im = imovelPorId($('#com-imovel').value);
  if(im && im.valor && !$('#com-venda').value){ $('#com-venda').value = Number(im.valor).toLocaleString('pt-BR'); calcularComissao(); }
});

$('#btn-salvar-comissao').addEventListener('click', () => comTrava($('#btn-salvar-comissao'), async () => {
  const valor = lerNumero($('#com-valor').value);
  if(!valor) return avisar('Preencha o valor da sua comissão (ou a venda e o %).', true);
  const status = $('#com-status').value;
  const dados = {
    cliente_id: $('#com-cliente').value || null,
    imovel_id: $('#com-imovel').value || null,
    descricao: $('#com-descricao').value.trim(),
    valor_venda: lerNumero($('#com-venda').value),
    percentual: lerNumero($('#com-pct').value.replace('.', ',')),
    valor_comissao: valor,
    status,
    data_prevista: $('#com-data-prev').value || null,
    data_recebida: status === 'recebido' ? ($('#com-data-rec').value || dataISO(new Date())) : null,
    observacao: $('#com-obs').value.trim()
  };
  const req = comEditando ? supa.from('comissoes').update(dados).eq('id', comEditando.id) : supa.from('comissoes').insert(dados);
  const { error } = await req;
  if(error) return erroSupa(error, 'salvar a comissão');
  fecharModal('modal-comissao');
  avisar('Comissão salva.');
  if(rotaAtual().tela === 'comissoes') telaComissoes();
}));

$('#btn-excluir-comissao').addEventListener('click', async () => {
  if(!comEditando) return;
  const ok = await confirmar('Excluir esta comissão?', '', { sim:'Excluir', perigo:true });
  if(!ok) return;
  const { error } = await supa.from('comissoes').delete().eq('id', comEditando.id);
  if(error) return erroSupa(error, 'excluir a comissão');
  fecharModal('modal-comissao');
  if(rotaAtual().tela === 'comissoes') telaComissoes();
});
