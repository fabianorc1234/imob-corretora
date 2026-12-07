// Tela "Clientes": colunas por etapa da venda (arrastar no computador) + cadastro

const filtroCli = { busca:'', chip:'todos' };
let arquivadosCache = null;

function resumoCliente(c){
  const partes = [];
  if(c.tipo === 'vendedor') partes.push('Vendedor');
  if(c.procura_tipo) partes.push(c.procura_tipo);
  if(c.procura_quartos) partes.push(`${c.procura_quartos} qts`);
  if(c.procura_bairros) partes.push(c.procura_bairros);
  if(c.procura_valor_max) partes.push((c.tipo === 'vendedor' ? '' : 'até ') + fmtDinheiro(c.procura_valor_max));
  return partes.join(' · ') || (c.telefone || 'Sem detalhes');
}

function cardCliente(c, arrastavel){
  const dias = semContatoHa(c);
  const pend = docsPendentesDoCliente(c.id).length;
  const ativo = ETAPAS_ATIVAS.includes(c.etapa);
  const nImo = c.tipo === 'vendedor' ? (DADOS.imoveis || []).filter(i => i.proprietario_id === c.id) : [];
  const nNeg = c.tipo !== 'vendedor' ? imoveisAbertos(c).length : 0;
  const nComp = c.tipo !== 'vendedor' && nNeg ? imoveisComprados(c).length : 0;
  return `<a class="card-cli" href="#cliente/${c.id}" data-id="${c.id}" ${arrastavel ? 'draggable="true"' : ''}>
    <div class="nome">${esc(c.nome)}</div>
    <div class="res">${esc(resumoCliente(c))}</div>
    <div class="tags">
      ${c.origem ? `<span class="tag tag-azul">${esc(c.origem)}</span>` : ''}
      ${ativo ? `<span class="tag ${dias >= DIAS_SEM_CONTATO ? 'tag-vermelho' : ''}">${dias >= DIAS_SEM_CONTATO ? dias + ' dias sem contato' : 'contato ' + quandoFoi(c.ultimo_contato)}</span>` : ''}
      ${pend ? `<span class="tag tag-ambar">${pend} doc${pend > 1 ? 's' : ''} pendente${pend > 1 ? 's' : ''}</span>` : ''}
      ${c.tipo !== 'vendedor' && nNeg > 1 ? `<span class="tag tag-ambar">${nNeg} imóveis em negociação</span>` : ''}
      ${c.tipo !== 'vendedor' && nComp && c.etapa !== 'fechado' ? `<span class="tag tag-verde">${nComp} comprado${nComp > 1 ? 's' : ''}</span>` : ''}
      ${c.tipo === 'vendedor' ? `<span class="tag tag-verde">${nImo.length} imóve${nImo.length !== 1 ? 'is' : 'l'}${nImo.some(i => ['proposta','documentacao'].includes(i.status)) ? ' · em negociação' : ''}</span>` : ''}
      ${c.etapa === 'perdido' && c.motivo_perda ? `<span class="tag">${esc(c.motivo_perda)}</span>` : ''}
    </div>
  </a>`;
}

function passaFiltro(c){
  const b = filtroCli.busca.trim().toLowerCase();
  if(b){
    const alvo = [c.nome, c.telefone, c.email, c.procura_bairros, c.origem, c.observacoes].join(' ').toLowerCase();
    const soNum = b.replace(/\D/g, '');
    if(!alvo.includes(b) && !(soNum.length >= 4 && String(c.telefone).replace(/\D/g, '').includes(soNum))) return false;
  }
  if(filtroCli.chip === 'vendedor') return c.tipo === 'vendedor';
  if(filtroCli.chip === 'semcontato') return ETAPAS_ATIVAS.includes(c.etapa) && semContatoHa(c) >= DIAS_SEM_CONTATO;
  return true;
}

async function telaClientes(param){
  if(param === 'semcontato') filtroCli.chip = 'semcontato';
  if(filtroCli.chip === 'arquivados' && !arquivadosCache){
    const { data, error } = await supa.from('clientes').select(COLS_CLIENTE).eq('arquivado', true).order('atualizado_em', { ascending:false }).limit(200);
    if(error) return erroSupa(error, 'carregar os arquivados');
    arquivadosCache = data || [];
  }
  desenharClientes();
}

// Topo da tela: "3 compradores · 2 proprietários · 1 perdido" (só o que existir)
function contagemClientes(){
  const cs = DADOS.clientes;
  const nV = cs.filter(c => c.tipo === 'vendedor').length;
  const nP = cs.filter(c => c.tipo !== 'vendedor' && c.etapa === 'perdido').length;
  const nC = cs.length - nV - nP;
  const partes = [];
  if(nC) partes.push(`${nC} comprador${nC !== 1 ? 'es' : ''}`);
  if(nV) partes.push(`${nV} proprietário${nV !== 1 ? 's' : ''}`);
  if(nP) partes.push(`${nP} perdido${nP !== 1 ? 's' : ''}`);
  return partes.join(' · ') || 'Nenhum cliente ainda';
}

function desenharClientes(){
  const el = $('#tela-clientes');
  const buscaAntes = $('#cli-busca');
  const tinhaFoco = buscaAntes && document.activeElement === buscaAntes;
  const chips = [['todos','Compradores'],['vendedor','Proprietários'],['semcontato',`Sem contato +${DIAS_SEM_CONTATO} dias`],['perdidos','Perdidos'],['arquivados','Arquivados']];
  const computador = window.matchMedia('(min-width: 761px)').matches;
  let corpo;

  if(filtroCli.chip === 'perdidos' || filtroCli.chip === 'arquivados' || filtroCli.chip === 'vendedor'){
    const base = filtroCli.chip === 'perdidos' ? DADOS.clientes.filter(c => c.etapa === 'perdido')
      : filtroCli.chip === 'vendedor' ? DADOS.clientes.filter(c => c.tipo === 'vendedor').sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
      : (arquivadosCache || []);
    const lista = base.filter(passaFiltro);
    corpo = `<div class="lista-simples" style="max-width:640px">
      ${filtroCli.chip === 'arquivados' ? '<p class="dim pequeno" style="margin:0">Negócios arquivados: os dados e o histórico ficam guardados.</p>' : ''}
      ${filtroCli.chip === 'vendedor' ? '<p class="dim pequeno" style="margin:0">Proprietários não têm etapa: quem anda no funil é cada imóvel deles (tela Imóveis).</p>' : ''}
      ${lista.length ? lista.map(c => cardCliente(c, false)).join('') : '<div class="vazio">Nenhum cliente aqui.</div>'}</div>`;
  } else {
    const colunas = ETAPAS.filter(e => e.id !== 'perdido');
    corpo = `<div class="quadro"><div class="quadro-colunas">
      ${colunas.map(e => {
        const lista = DADOS.clientes.filter(c => c.tipo !== 'vendedor' && c.etapa === e.id && passaFiltro(c))
          .sort((a, b) => new Date(b.etapa_desde) - new Date(a.etapa_desde));
        return `<section class="coluna ${e.id === 'fechado' ? 'fechado' : ''}" data-etapa="${e.id}">
          <h2>${e.nome} <span>${lista.length}</span></h2>
          ${lista.map(c => cardCliente(c, computador)).join('')}
          ${!lista.length ? '<div class="dim pequeno" style="padding:6px">Vazio</div>' : ''}
        </section>`;
      }).join('')}
    </div></div>
    ${computador ? '<p class="dim pequeno">Arraste o cartão para outra coluna para mudar a etapa. No celular, mude a etapa dentro da ficha do cliente.</p>' : ''}`;
  }

  el.innerHTML = `
    <div class="cab-tela">
      <div><h1>Clientes</h1><div class="dim">${contagemClientes()}</div></div>
      <div class="acoes"><button type="button" class="btn btn-primario" data-acao="novo-cliente">+ Novo cliente</button></div>
    </div>
    <div class="filtros">
      <label style="flex:1 1 260px;display:flex"><span hidden>Buscar cliente</span>
        <input type="search" class="busca" id="cli-busca" placeholder="Buscar por nome, telefone ou bairro" value="${esc(filtroCli.busca)}"></label>
      ${chips.map(([id, nome]) => `<button type="button" class="chip ${filtroCli.chip === id ? 'ativo' : ''}" data-chip="${id}">${nome}</button>`).join('')}
    </div>
    ${corpo}`;

  if(tinhaFoco){ const b = $('#cli-busca'); b.focus(); b.setSelectionRange(b.value.length, b.value.length); }
}

// ---- eventos da tela ----
const telaCli = $('#tela-clientes');
telaCli.addEventListener('input', e => {
  if(e.target.id !== 'cli-busca') return;
  filtroCli.busca = e.target.value;
  desenharClientes();
});
telaCli.addEventListener('click', e => {
  const chip = e.target.closest('[data-chip]');
  if(chip){
    filtroCli.chip = chip.dataset.chip;
    if(filtroCli.chip === 'arquivados') arquivadosCache = null;
    if(location.hash !== '#clientes') history.replaceState(null, '', '#clientes');
    telaClientes();
    return;
  }
  if(e.target.closest('[data-acao="novo-cliente"]')) abrirFormCliente();
});

// Arrastar e soltar (computador)
let arrastandoId = null;
telaCli.addEventListener('dragstart', e => {
  const card = e.target.closest('.card-cli'); if(!card) return;
  arrastandoId = card.dataset.id;
  card.classList.add('arrastando');
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', arrastandoId);
});
telaCli.addEventListener('dragend', () => {
  arrastandoId = null;
  $$('.card-cli.arrastando, .coluna.arrastando-sobre', telaCli).forEach(x => x.classList.remove('arrastando', 'arrastando-sobre'));
});
telaCli.addEventListener('dragover', e => {
  const col = e.target.closest('.coluna'); if(!col || !arrastandoId) return;
  e.preventDefault();
  $$('.coluna.arrastando-sobre', telaCli).forEach(x => x !== col && x.classList.remove('arrastando-sobre'));
  col.classList.add('arrastando-sobre');
});
telaCli.addEventListener('drop', async e => {
  const col = e.target.closest('.coluna'); if(!col || !arrastandoId) return;
  e.preventDefault();
  const id = arrastandoId; arrastandoId = null;
  const c = clientePorId(id);
  if(c && c.etapa !== col.dataset.etapa) await mudarEtapa(c, col.dataset.etapa);
  desenharClientes();
});

// deImovel: a mudança veio do imóvel (ele já cuidou do imóvel e da comissão; só grava a etapa)
async function mudarEtapa(c, nova, motivo, { deImovel = false } = {}){
  if(c.etapa === nova) return true;
  const ok = (!deImovel && c.tipo !== 'vendedor') ? await mudarEtapaComprador(c, nova, motivo) : await salvarEtapaCliente(c, nova, motivo);
  if(ok) await garantirChecklist(c);
  return ok;
}
// Só grava a etapa do cliente (+ histórico). Imóveis e comissão ficam com negocios.js
async function salvarEtapaCliente(c, nova, motivo){
  const antes = c.etapa;
  if(antes === nova) return true;
  const dados = { etapa: nova };
  if(nova === 'perdido') dados.motivo_perda = motivo || '';
  const { error } = await supa.from('clientes').update(dados).eq('id', c.id);
  if(error){ erroSupa(error, 'mudar a etapa'); return false; }
  Object.assign(c, dados, { etapa_desde: new Date().toISOString() });
  guardarClienteLocal(c);
  await supa.from('anotacoes').insert({ cliente_id: c.id, tipo:'etapa', texto:`Etapa: ${nomeEtapa(antes)} → ${nomeEtapa(nova)}${motivo ? ' (' + motivo + ')' : ''}` });
  avisar(`${primeiroNome(c.nome)} foi para "${nomeEtapa(nova)}".`);
  return true;
}

// ---------- Cadastro (novo / editar) ----------
let cliEditando = null;
let abrirCaptacaoDepois = null; // { clienteId, sugestao } — abre a janela do imóvel quando a ficha aparecer
$('#cli-etapa').innerHTML = ETAPAS.map(e => `<option value="${e.id}">${e.nome}</option>`).join('');

function ajustarRotulosTipo(){
  const vend = $('#cli-tipo').value === 'vendedor';
  $('#cli-etapa').closest('label').hidden = vend; // proprietário não tem etapa (o imóvel tem)
  $('#cli-procura-titulo').textContent = vend ? 'Imóvel dele (que está à venda)' : 'O que procura';
  $('#cli-valor-rotulo').firstChild.textContent = vend ? 'Valor pedido (R$)' : 'Valor até (R$)';
}
$('#cli-tipo').addEventListener('change', ajustarRotulosTipo);

function abrirFormCliente(c = null){
  cliEditando = c;
  $('#t-cliente').textContent = c ? 'Editar cliente' : 'Novo cliente';
  $('#cli-nome').value = c ? c.nome : '';
  $('#cli-telefone').value = c ? c.telefone : '';
  $('#cli-email').value = c ? c.email : '';
  $('#cli-cpf').value = c ? c.cpf : '';
  $('#cli-tipo').value = c ? c.tipo : 'comprador';
  $('#cli-origem').value = c ? c.origem : '';
  $('#cli-etapa').value = c ? c.etapa : 'novo';
  $('#cli-procura-tipo').value = c ? c.procura_tipo : '';
  $('#cli-bairros').value = c ? c.procura_bairros : '';
  $('#cli-valor').value = c && c.procura_valor_max ? Number(c.procura_valor_max).toLocaleString('pt-BR') : '';
  $('#cli-quartos').value = c && c.procura_quartos != null ? c.procura_quartos : '';
  $('#cli-vagas').value = c && c.procura_vagas != null ? c.procura_vagas : '';
  $('#cli-pagamento').value = c ? c.pagamento : '';
  $('#cli-obs').value = c ? c.observacoes : '';
  ajustarRotulosTipo();
  abrirModal('modal-cliente');
}

$('#btn-salvar-cliente').addEventListener('click', () => comTrava($('#btn-salvar-cliente'), async () => {
  const nome = $('#cli-nome').value.trim();
  if(!nome) return avisar('Preencha o nome do cliente.', true);
  const num = v => v === '' ? null : Number(v);
  const dados = {
    nome,
    telefone: $('#cli-telefone').value.trim(),
    email: $('#cli-email').value.trim(),
    cpf: $('#cli-cpf').value.trim(),
    tipo: $('#cli-tipo').value,
    origem: $('#cli-origem').value,
    procura_tipo: $('#cli-procura-tipo').value,
    procura_bairros: $('#cli-bairros').value.trim(),
    procura_valor_max: lerNumero($('#cli-valor').value),
    procura_quartos: num($('#cli-quartos').value),
    procura_vagas: num($('#cli-vagas').value),
    pagamento: $('#cli-pagamento').value,
    observacoes: $('#cli-obs').value.trim()
  };
  const etapaEscolhida = dados.tipo === 'vendedor' ? null : $('#cli-etapa').value;
  if(cliEditando){
    const { data, error } = await supa.from('clientes').update(dados).eq('id', cliEditando.id).select(COLS_CLIENTE).single();
    if(error) return erroSupa(error, 'salvar o cliente');
    Object.assign(cliEditando, data);
    guardarClienteLocal(data);
    fecharModal('modal-cliente');
    // Mudou a etapa pela janela → mesmo caminho da ficha (imóvel, documentos, comissão)
    const cc = clientePorId(data.id) || cliEditando;
    if(etapaEscolhida && etapaEscolhida !== cc.etapa) await mudarEtapa(cc, etapaEscolhida);
    avisar('Cliente salvo.');
    mostrarTelaAtual();
    if(data.tipo === 'vendedor' && await carregarImoveis() && vendedorSemImovel(data))
      abrirFormImovel(null, { proprietarioId: data.id, sugestao: sugestaoDoCliente(data), aviso: true });
  } else {
    const { data, error } = await supa.from('clientes').insert({ ...dados, etapa:'novo' }).select(COLS_CLIENTE).single();
    if(error) return erroSupa(error, 'cadastrar o cliente');
    guardarClienteLocal(data);
    fecharModal('modal-cliente');
    avisar('Cliente cadastrado.');
    // Já cadastrou em outra etapa → mesmo caminho da ficha (pergunta o imóvel se for Proposta)
    if(etapaEscolhida && etapaEscolhida !== 'novo') await mudarEtapa(clientePorId(data.id) || data, etapaEscolhida);
    // Vendedor: já abre o cadastro do imóvel dele, com o que foi digitado aqui
    if(data.tipo === 'vendedor') abrirCaptacaoDepois = { clienteId: data.id, sugestao: sugestaoDoCliente(data) };
    location.hash = '#cliente/' + data.id;
  }
}));
