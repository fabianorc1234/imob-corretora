// Imóveis (captações): 1 foto de capa + link do anúncio no site da imobiliária.
// Os dados completos e as outras fotos ficam no sistema da imobiliária.
// A foto de capa fica numa pasta pública própria: o navegador guarda a foto e não
// baixa de novo a cada visita (economiza egress).

const BUCKET_FOTOS = 'fotos-imoveis';
// Etapas do imóvel (funil de venda da captação) — desde 05/12/2026
const STATUS_IMOVEL = {
  disponivel:   { nome:'Disponível',   tag:'tag-verde' },
  proposta:     { nome:'Proposta',     tag:'tag-ambar' },
  documentacao: { nome:'Documentação', tag:'tag-roxo' },
  vendido:      { nome:'Vendido',      tag:'tag-azul' },
  suspenso:     { nome:'Suspenso',     tag:'' }
};
const ETAPAS_IMO_NEGOCIO = ['proposta','documentacao','vendido'];
const COLS_IMOVEL = 'id,titulo,tipo,bairro,endereco,valor,quartos,vagas,area,codigo,link_anuncio,status,proprietario_id,comprador_id,etapa_desde,foto_path,observacoes,criado_em';

// Carrega imóveis + interessados uma vez (lista pequena) e guarda
// imoVersao: sobe a cada mudança de imóvel feita neste aparelho. Se mudar enquanto a
// lista está sendo buscada, a cópia que chegou é de antes da mudança e é descartada.
let imoVersao = 0;
function imoveisMudouAqui(){ imoVersao++; }
async function carregarImoveis(forcar = false){
  if(DADOS.imoveis && !forcar) return true;
  const v = imoVersao;
  const [ri, rn] = await Promise.all([
    supa.from('imoveis').select(COLS_IMOVEL).order('criado_em', { ascending:false }),
    supa.from('imovel_interessados').select('id,imovel_id,cliente_id')
  ]);
  if(ri.error || rn.error){ erroSupa(ri.error || rn.error, 'carregar os imóveis'); return false; }
  if(DADOS.imoveis && v !== imoVersao) return true;   // cópia velha: fica com a lista atual
  DADOS.imoveis = ri.data || [];
  DADOS.interessados = rn.data || [];
  return true;
}
const imovelPorId = id => (DADOS.imoveis || []).find(i => i.id === id) || null;
const fotoUrl = path => path ? supa.storage.from(BUCKET_FOTOS).getPublicUrl(path).data.publicUrl : '';
function resumoImovel(i){
  return [i.tipo, i.quartos ? `${i.quartos} qts` : '', i.area ? `${Number(i.area).toLocaleString('pt-BR')} m²` : '', i.vagas ? `${i.vagas} vaga${i.vagas > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ');
}

// ---------- TELA (colunas por etapa) ----------
const filtroImo = { busca:'' };

async function telaImoveis(){
  if(!DADOS.imoveis) $('#tela-imoveis').innerHTML = '<div class="carregando">Carregando…</div>';
  if(await carregarImoveis()) desenharImoveis();
}

function nomeComprador(i){
  if(!ETAPAS_IMO_NEGOCIO.includes(i.status)) return '';
  const c = i.comprador_id ? clientePorId(i.comprador_id) : null;
  return c ? c.nome : 'Outro corretor';
}

function cardImovel(i, arrastavel){
  const dono = i.proprietario_id ? clientePorId(i.proprietario_id) : null;
  const comp = nomeComprador(i);
  const pend = docsQueContam().filter(d => d.imovel_id === i.id && d.status === 'pendente').length;
  return `<a class="card-imo" href="#imovel/${i.id}" data-id="${i.id}" ${arrastavel ? 'draggable="true"' : ''}>
    <div class="capa-mini">${i.foto_path ? `<img src="${esc(fotoUrl(i.foto_path))}" alt="" loading="lazy">` : ''}${i.codigo ? `<span>Cód. ${esc(i.codigo)}</span>` : ''}</div>
    <div class="nome">${esc(i.titulo)}</div>
    <div class="res">${esc([i.bairro, i.valor ? fmtDinheiro(i.valor) : ''].filter(Boolean).join(' · '))}</div>
    ${dono ? `<div class="res">Prop.: ${esc(dono.nome)}</div>` : ''}
    ${comp ? `<div class="res comprador">Comprador: ${esc(comp)}</div>` : ''}
    ${pend ? `<div class="tags"><span class="tag tag-ambar">${pend} doc${pend > 1 ? 's' : ''} pendente${pend > 1 ? 's' : ''}</span></div>` : ''}
  </a>`;
}

function desenharImoveis(){
  const el = $('#tela-imoveis');
  const buscaAntes = $('#imo-busca');
  const tinhaFoco = buscaAntes && document.activeElement === buscaAntes;
  const todos = DADOS.imoveis || [];
  const b = filtroImo.busca.trim().toLowerCase();
  const passa = i => !b || [i.titulo, i.bairro, i.endereco, i.codigo, i.tipo,
    (clientePorId(i.proprietario_id) || {}).nome].join(' ').toLowerCase().includes(b);
  const computador = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  el.innerHTML = `
    <div class="cab-tela">
      <div><h1>Imóveis</h1><div class="dim">Suas captações · ${todos.length} imóve${todos.length !== 1 ? 'is' : 'l'}</div></div>
      <div class="acoes"><button type="button" class="btn btn-primario" data-imo="novo">+ Nova captação</button></div>
    </div>
    <div class="filtros">
      <label style="flex:1 1 240px;display:flex"><span hidden>Buscar imóvel</span>
        <input type="search" class="busca" id="imo-busca" placeholder="Buscar por título, bairro, código ou proprietário" value="${esc(filtroImo.busca)}"></label>
    </div>
    ${todos.length ? `<div class="quadro"><div class="quadro-colunas">
      ${Object.entries(STATUS_IMOVEL).map(([id, st]) => {
        const lista = todos.filter(i => i.status === id && passa(i))
          .sort((a, b2) => new Date(b2.etapa_desde || b2.criado_em) - new Date(a.etapa_desde || a.criado_em));
        return `<section class="coluna coluna-imo ${id}" data-etapa-imo="${id}">
          <h2>${st.nome} <span>${lista.length}</span></h2>
          ${lista.map(i => cardImovel(i, computador)).join('')}
          ${!lista.length ? '<div class="dim pequeno" style="padding:6px">Vazio</div>' : ''}
        </section>`;
      }).join('')}
    </div></div>
    ${computador ? '<p class="dim pequeno">Arraste o cartão para outra coluna para mudar a etapa. No celular, mude a etapa dentro do imóvel.</p>' : ''}`
    : '<div class="vazio">Nenhuma captação cadastrada ainda. Clique em "+ Nova captação".</div>'}`;
  if(tinhaFoco){ const x = $('#imo-busca'); x.focus(); x.setSelectionRange(x.value.length, x.value.length); }
}

const telaImo = $('#tela-imoveis');
telaImo.addEventListener('input', e => { if(e.target.id === 'imo-busca'){ filtroImo.busca = e.target.value; desenharImoveis(); } });
telaImo.addEventListener('click', e => {
  const b = e.target.closest('[data-imo]'); if(!b) return;
  if(b.dataset.imo === 'novo') abrirFormImovel(null);
});

// Arrastar e soltar (computador)
let arrastandoImo = null;
telaImo.addEventListener('dragstart', e => {
  const card = e.target.closest('.card-imo'); if(!card) return;
  arrastandoImo = card.dataset.id;
  card.classList.add('arrastando');
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', arrastandoImo);
});
telaImo.addEventListener('dragend', () => {
  arrastandoImo = null;
  $$('.card-imo.arrastando, .coluna.arrastando-sobre', telaImo).forEach(x => x.classList.remove('arrastando', 'arrastando-sobre'));
});
telaImo.addEventListener('dragover', e => {
  const col = e.target.closest('.coluna'); if(!col || !arrastandoImo) return;
  e.preventDefault();
  $$('.coluna.arrastando-sobre', telaImo).forEach(x => x !== col && x.classList.remove('arrastando-sobre'));
  col.classList.add('arrastando-sobre');
});
telaImo.addEventListener('drop', async e => {
  const col = e.target.closest('.coluna'); if(!col || !arrastandoImo) return;
  e.preventDefault();
  const im = imovelPorId(arrastandoImo); arrastandoImo = null;
  if(im && im.status !== col.dataset.etapaImo) await mudarEtapaImovel(im, col.dataset.etapaImo);
  desenharImoveis();
});

// O que ela digitou em "Imóvel dele" no cadastro do vendedor vira o rascunho do imóvel
function sugestaoDoCliente(c){
  return { titulo: [c.procura_tipo, c.procura_bairros].filter(Boolean).join(' · '),
    tipo: c.procura_tipo, bairro: c.procura_bairros, valor: c.procura_valor_max,
    quartos: c.procura_quartos, vagas: c.procura_vagas };
}
const vendedorSemImovel = c => c.tipo === 'vendedor' && DADOS.imoveis && !DADOS.imoveis.some(i => i.proprietario_id === c.id);

// ---------- JANELA DO IMÓVEL ----------
let imoEditando = null;
let imoFotoNova = null;      // arquivo escolhido (ainda não enviado)
let imoFotoRemover = false;  // pediu para tirar a foto atual

function preencherSelectClientes(sel, { tipo = null, vazio = '— Nenhum —', incluir = null } = {}){
  let lista = DADOS.clientes.filter(c => !tipo || c.tipo === tipo).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  if(incluir && !lista.find(c => c.id === incluir)){ const c = clientePorId(incluir); if(c) lista.unshift(c); }
  sel.innerHTML = `<option value="">${vazio}</option>` + lista.map(c => `<option value="${c.id}">${esc(c.nome)}</option>`).join('');
}

function mostrarPrevFoto(url){
  $('#imo-foto-prev').innerHTML = url ? `<img src="${esc(url)}" alt="Foto de capa">` : '<span>Sem foto de capa</span>';
  $('#btn-imo-foto-remover').hidden = !url;
  $('#btn-imo-foto').textContent = url ? 'Trocar foto' : 'Escolher foto de capa';
}

async function abrirFormImovel(i, { proprietarioId = null, sugestao = null, aviso = false } = {}){
  if(!(await carregarImoveis())) return;
  imoEditando = i; imoFotoNova = null; imoFotoRemover = false;
  $('#t-imovel').textContent = i ? 'Editar captação' : (aviso ? 'Agora o imóvel dele' : 'Nova captação');
  $('#imo-titulo').value = i ? i.titulo : '';
  $('#imo-tipo').value = i ? i.tipo : '';
  $('#imo-status').value = i ? i.status : 'disponivel';
  $('#imo-bairro').value = i ? i.bairro : '';
  $('#imo-endereco').value = i ? i.endereco : '';
  $('#imo-valor').value = i && i.valor ? Number(i.valor).toLocaleString('pt-BR') : '';
  $('#imo-quartos').value = i && i.quartos != null ? i.quartos : '';
  $('#imo-vagas').value = i && i.vagas != null ? i.vagas : '';
  $('#imo-area').value = i && i.area ? String(i.area).replace('.', ',') : '';
  $('#imo-codigo').value = i ? i.codigo : '';
  $('#imo-link').value = i ? i.link_anuncio : '';
  $('#imo-obs').value = i ? i.observacoes : '';
  const prop = i ? i.proprietario_id : proprietarioId;
  preencherSelectClientes($('#imo-proprietario'), { tipo:'vendedor', incluir: prop });
  $('#imo-proprietario').value = prop || '';
  mostrarPrevFoto(i && i.foto_path ? fotoUrl(i.foto_path) : '');
  // Novo imóvel de um vendedor: aproveita o que já foi digitado no cadastro do cliente
  if(!i && sugestao){
    const sv = (sel, v) => { if(v !== null && v !== undefined && v !== '') $(sel).value = v; };
    sv('#imo-titulo', sugestao.titulo); sv('#imo-tipo', sugestao.tipo); sv('#imo-bairro', sugestao.bairro);
    if(sugestao.valor) $('#imo-valor').value = Number(sugestao.valor).toLocaleString('pt-BR');
    sv('#imo-quartos', sugestao.quartos); sv('#imo-vagas', sugestao.vagas);
  }
  $('#imo-dica').hidden = !aviso;
  $('#btn-excluir-imovel').hidden = !i;
  abrirModal('modal-imovel');
}

$('#btn-imo-foto').addEventListener('click', () => { $('#imo-foto-arquivo').value = ''; $('#imo-foto-arquivo').click(); });
$('#imo-foto-arquivo').addEventListener('change', async e => {
  const f = e.target.files && e.target.files[0]; if(!f) return;
  // Capa: 1000 px já fica ótima na tela e ocupa ~100 KB
  imoFotoNova = await comprimirImagem(f, 1000, 0.75);
  if(imoFotoNova.size > 2 * 1048576){ imoFotoNova = null; return avisar('Foto muito grande. Tente outra.', true); }
  imoFotoRemover = false;
  mostrarPrevFoto(URL.createObjectURL(imoFotoNova));
});
$('#btn-imo-foto-remover').addEventListener('click', () => { imoFotoNova = null; imoFotoRemover = true; mostrarPrevFoto(''); });

$('#btn-salvar-imovel').addEventListener('click', () => comTrava($('#btn-salvar-imovel'), async () => {
  const titulo = $('#imo-titulo').value.trim();
  if(!titulo) return avisar('Preencha o título do imóvel.', true);
  let link = $('#imo-link').value.trim();
  if(link && !/^https?:\/\//i.test(link)) link = 'https://' + link;
  const num = v => v === '' ? null : Number(v);
  const dados = {
    titulo, tipo: $('#imo-tipo').value,
    bairro: $('#imo-bairro').value.trim(), endereco: $('#imo-endereco').value.trim(),
    valor: lerNumero($('#imo-valor').value), quartos: num($('#imo-quartos').value), vagas: num($('#imo-vagas').value),
    area: lerNumero($('#imo-area').value.replace('.', ',')), codigo: $('#imo-codigo').value.trim(), link_anuncio: link,
    proprietario_id: $('#imo-proprietario').value || null, observacoes: $('#imo-obs').value.trim()
  };
  const etapaEscolhida = $('#imo-status').value;
  let im;
  if(imoEditando){
    const { data, error } = await supa.from('imoveis').update(dados).eq('id', imoEditando.id).select(COLS_IMOVEL).single();
    if(error) return erroSupa(error, 'salvar o imóvel');
    im = data;
  } else {
    const { data, error } = await supa.from('imoveis').insert({ ...dados, status:'disponivel' }).select(COLS_IMOVEL).single();
    if(error) return erroSupa(error, 'cadastrar o imóvel');
    im = data;
  }

  // Foto: envia a nova e apaga a antiga
  const antiga = im.foto_path;
  if(imoFotoNova || imoFotoRemover){
    let novoPath = null;
    if(imoFotoNova){
      novoPath = `${CURRENT_USER.id}/${im.id}-${Date.now()}.jpg`;
      const { error: eUp } = await supa.storage.from(BUCKET_FOTOS).upload(novoPath, imoFotoNova, { contentType:'image/jpeg', cacheControl:'31536000', upsert:false });
      if(eUp){ erroSupa(eUp, 'enviar a foto (o imóvel foi salvo sem ela)'); novoPath = antiga; }
    }
    if(novoPath !== antiga){
      const { error: eF } = await supa.from('imoveis').update({ foto_path: novoPath }).eq('id', im.id);
      if(!eF){ im.foto_path = novoPath; if(antiga) await supa.storage.from(BUCKET_FOTOS).remove([antiga]); }
    }
  }

  const k = DADOS.imoveis.findIndex(x => x.id === im.id);
  if(k >= 0) DADOS.imoveis[k] = im; else DADOS.imoveis.unshift(im);
  fecharModal('modal-imovel');
  avisar('Imóvel salvo.');
  // Mudou a etapa pela janela → mesmo caminho do arrastar (comprador, documentos, comissão)
  if(etapaEscolhida !== im.status) await mudarEtapaImovel(im, etapaEscolhida);
  mostrarTelaAtual();
}));

$('#btn-excluir-imovel').addEventListener('click', async () => {
  const i = imoEditando; if(!i) return;
  const ok = await confirmar(`Excluir "${i.titulo}"?`, 'Apaga a captação, a foto de capa, a lista de documentos e de interessados. Comissões ligadas a ele continuam, só sem o imóvel.', { sim:'Excluir', perigo:true });
  if(!ok) return;
  const { error } = await supa.from('imoveis').delete().eq('id', i.id);
  if(error) return erroSupa(error, 'excluir o imóvel');
  if(i.foto_path) await supa.storage.from(BUCKET_FOTOS).remove([i.foto_path]);
  DADOS.imoveis = DADOS.imoveis.filter(x => x.id !== i.id);
  DADOS.interessados = DADOS.interessados.filter(x => x.imovel_id !== i.id);
  DADOS.docsAviso = DADOS.docsAviso.filter(d => d.imovel_id !== i.id);
  fecharModal('modal-imovel');
  if(rotaAtual().tela === 'imovel') location.hash = '#imoveis'; else mostrarTelaAtual();
});

// ---------- INTERESSADOS ----------
let interImovel = null;
function abrirInteressados(i){
  interImovel = i;
  $('#t-inter').textContent = `Interessados · ${i.titulo}`;
  desenharInteressados();
  abrirModal('modal-interessados');
}
function desenharInteressados(){
  const i = interImovel; if(!i) return;
  const ligados = DADOS.interessados.filter(x => x.imovel_id === i.id).map(x => ({ x, c: clientePorId(x.cliente_id) })).filter(y => y.c);
  $('#inter-lista').innerHTML = ligados.length ? ligados.map(({ x, c }) => `
    <div class="linha-item"><div class="info"><a href="#cliente/${c.id}" data-fechar>${esc(c.nome)}</a><div class="det">${esc(nomeEtapa(c.etapa))}</div></div>
      <button type="button" class="btn btn-pequeno btn-perigo-leve" data-inter-tirar="${x.id}">Tirar</button></div>`).join('')
    : '<div class="vazio">Ninguém ligado a este imóvel ainda.</div>';
  const ja = new Set(ligados.map(y => y.c.id));
  const opc = DADOS.clientes.filter(c => c.tipo === 'comprador' && !ja.has(c.id) && c.etapa !== 'perdido').sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  $('#inter-cliente').innerHTML = '<option value="">Escolha um cliente comprador…</option>' + opc.map(c => `<option value="${c.id}">${esc(c.nome)}</option>`).join('');
}
$('#btn-inter-add').addEventListener('click', () => comTrava($('#btn-inter-add'), async () => {
  const cid = $('#inter-cliente').value; if(!cid || !interImovel) return;
  await ligarInteresse(interImovel.id, cid);
  desenharInteressados();
}));
$('#inter-lista').addEventListener('click', async e => {
  const b = e.target.closest('[data-inter-tirar]'); if(!b) return;
  await desligarInteresse(b.dataset.interTirar);
  desenharInteressados();
});

async function ligarInteresse(imovelId, clienteId){
  const { data, error } = await supa.from('imovel_interessados').insert({ imovel_id: imovelId, cliente_id: clienteId }).select('id,imovel_id,cliente_id').single();
  if(error){ erroSupa(error, 'ligar o cliente ao imóvel'); return false; }
  DADOS.interessados.push(data);
  redesenharImoveisNaTela();
  return true;
}
function redesenharImoveisNaTela(){
  const r = rotaAtual().tela;
  if(r === 'imoveis') desenharImoveis(); else if(r === 'cliente' && ficha) desenharFicha(); else if(r === 'imovel' && fichaImo) desenharFichaImovel();
}
async function desligarInteresse(id){
  const { error } = await supa.from('imovel_interessados').delete().eq('id', id);
  if(error){ erroSupa(error, 'tirar o interessado'); return false; }
  DADOS.interessados = DADOS.interessados.filter(x => x.id !== id);
  redesenharImoveisNaTela();
  return true;
}

// ---------- quadro "Imóveis" dentro da ficha do cliente ----------
function htmlImoveisDaFicha(c){
  if(!DADOS.imoveis) return '<div class="dim pequeno">Carregando…</div>';
  if(c.tipo === 'vendedor'){
    const dele = DADOS.imoveis.filter(i => i.proprietario_id === c.id);
    return (dele.length ? dele.map(i => miniImovel(i)).join('') : '<div class="dim pequeno">Nenhum imóvel cadastrado para ele.</div>') +
      (c.arquivado ? '' : '<button type="button" class="btn btn-pequeno" data-acao="captar">+ Cadastrar imóvel dele</button>');
  }
  const abertos = imoveisAbertos(c), comprados = imoveisComprados(c);
  const emNegocio = new Set([...abertos, ...comprados].map(i => i.id));
  const ligs = DADOS.interessados.filter(x => x.cliente_id === c.id).map(x => ({ x, i: imovelPorId(x.imovel_id) }))
    .filter(y => y.i && !emNegocio.has(y.i.id));
  const ja = new Set(ligs.map(y => y.i.id)); emNegocio.forEach(id => ja.add(id));
  const opc = DADOS.imoveis.filter(i => !ja.has(i.id) && i.status === 'disponivel');
  const titulo = t => `<div class="dim pequeno" style="font-weight:600;margin-top:4px">${t}</div>`;
  const temDisponivel = DADOS.imoveis.some(i => i.status === 'disponivel');
  return (abertos.length ? titulo(`NEGOCIANDO${abertos.length > 1 ? ' (' + abertos.length + ')' : ''}`) + abertos.map(i => miniImovel(i, null, c.arquivado ? '' : 'desistiu')).join('') : '') +
    (!c.arquivado && temDisponivel && (abertos.length || comprados.length || ['proposta','documentacao','fechado'].includes(c.etapa))
      ? '<button type="button" class="btn btn-pequeno" data-acao="nova-proposta">+ Proposta em outro imóvel</button>' : '') +
    (comprados.length ? titulo('COMPROU') + comprados.map(i => miniImovel(i, null, c.arquivado ? '' : 'cancelar')).join('') : '') +
    titulo((abertos.length || comprados.length) ? 'OUTROS DE INTERESSE' : 'DE INTERESSE (quer conhecer / avaliando)') +
    (ligs.length ? ligs.map(({ x, i }) => miniImovel(i, x.id)).join('') : '<div class="dim pequeno">Nenhum imóvel ligado.</div>') +
    (opc.length && !c.arquivado ? `<div style="display:flex;gap:8px"><label style="flex:1"><span hidden>Imóvel</span><select id="ficha-imovel-add" class="select-etapa" style="width:100%;border-radius:10px">
      <option value="">Ligar a um imóvel…</option>${opc.map(i => `<option value="${i.id}">${esc(i.titulo)}${i.bairro ? ' · ' + esc(i.bairro) : ''}</option>`).join('')}</select></label>
      <button type="button" class="btn btn-pequeno" data-acao="ligar-imovel">Ligar</button></div>` : '');
}
function miniImovel(i, ligacaoId, extra){
  const st = STATUS_IMOVEL[i.status] || STATUS_IMOVEL.disponivel;
  return `<div class="mini-imovel">
    ${i.foto_path ? `<img src="${esc(fotoUrl(i.foto_path))}" alt="" loading="lazy">` : '<div class="mini-sem-foto"></div>'}
    <div class="info"><a href="#imovel/${i.id}">${esc(i.titulo)}</a><div class="dim pequeno">${esc([i.bairro, i.valor ? fmtDinheiro(i.valor) : ''].filter(Boolean).join(' · '))} <span class="tag ${st.tag}">${st.nome}</span></div>
      ${i.link_anuncio ? `<a class="pequeno" href="${esc(i.link_anuncio)}" target="_blank" rel="noopener">Ver anúncio ↗</a>` : ''}</div>
    ${extra === 'cancelar' ? `<button type="button" class="btn btn-pequeno btn-perigo-leve" data-acao="cancelar-compra" data-id="${i.id}">Cancelar compra</button>` : ''}
    ${extra === 'desistiu' ? `<button type="button" class="btn btn-pequeno btn-perigo-leve" data-acao="desistiu-imovel" data-id="${i.id}">Desistiu</button>` : ''}
    ${ligacaoId ? `<button type="button" class="btn-fechar" style="width:36px;height:36px;font-size:20px" data-acao="desligar-imovel" data-id="${ligacaoId}" aria-label="Tirar da lista de interesse" title="Tirar da lista de interesse">×</button>` : ''}
  </div>`;
}
