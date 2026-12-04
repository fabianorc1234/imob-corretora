// Imóveis (captações): 1 foto de capa + link do anúncio no site da imobiliária.
// Os dados completos e as outras fotos ficam no sistema da imobiliária.
// A foto de capa fica numa pasta pública própria: o navegador guarda a foto e não
// baixa de novo a cada visita (economiza egress).

const BUCKET_FOTOS = 'fotos-imoveis';
const STATUS_IMOVEL = {
  disponivel: { nome:'Disponível',    tag:'tag-verde' },
  negociacao: { nome:'Em negociação', tag:'tag-ambar' },
  vendido:    { nome:'Vendido',       tag:'tag-azul' },
  suspenso:   { nome:'Suspenso',      tag:'' }
};
const COLS_IMOVEL = 'id,titulo,tipo,bairro,endereco,valor,quartos,vagas,area,codigo,link_anuncio,status,proprietario_id,foto_path,observacoes,criado_em';

// Carrega imóveis + interessados uma vez (lista pequena) e guarda
async function carregarImoveis(forcar = false){
  if(DADOS.imoveis && !forcar) return true;
  const [ri, rn] = await Promise.all([
    supa.from('imoveis').select(COLS_IMOVEL).order('criado_em', { ascending:false }),
    supa.from('imovel_interessados').select('id,imovel_id,cliente_id')
  ]);
  if(ri.error || rn.error){ erroSupa(ri.error || rn.error, 'carregar os imóveis'); return false; }
  DADOS.imoveis = ri.data || [];
  DADOS.interessados = rn.data || [];
  return true;
}
const imovelPorId = id => (DADOS.imoveis || []).find(i => i.id === id) || null;
const fotoUrl = path => path ? supa.storage.from(BUCKET_FOTOS).getPublicUrl(path).data.publicUrl : '';
function resumoImovel(i){
  return [i.tipo, i.quartos ? `${i.quartos} qts` : '', i.area ? `${Number(i.area).toLocaleString('pt-BR')} m²` : '', i.vagas ? `${i.vagas} vaga${i.vagas > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ');
}

// ---------- TELA ----------
const filtroImo = { status:'ativos', busca:'' };

async function telaImoveis(){
  if(!DADOS.imoveis) $('#tela-imoveis').innerHTML = '<div class="carregando">Carregando…</div>';
  if(await carregarImoveis()) desenharImoveis();
}

function desenharImoveis(){
  const el = $('#tela-imoveis');
  const buscaAntes = $('#imo-busca');
  const tinhaFoco = buscaAntes && document.activeElement === buscaAntes;
  const todos = DADOS.imoveis || [];
  const b = filtroImo.busca.trim().toLowerCase();
  const lista = todos.filter(i => {
    if(filtroImo.status === 'ativos' && !['disponivel','negociacao'].includes(i.status)) return false;
    if(filtroImo.status !== 'ativos' && filtroImo.status !== 'todos' && i.status !== filtroImo.status) return false;
    if(b && ![i.titulo, i.bairro, i.endereco, i.codigo, i.tipo].join(' ').toLowerCase().includes(b)) return false;
    return true;
  });
  const chips = [['ativos','Ativos'],['disponivel','Disponíveis'],['negociacao','Em negociação'],['vendido','Vendidos'],['suspenso','Suspensos'],['todos','Todos']];
  el.innerHTML = `
    <div class="cab-tela">
      <div><h1>Imóveis</h1><div class="dim">Suas captações: foto de capa + link do anúncio no site da imobiliária</div></div>
      <div class="acoes"><button type="button" class="btn btn-primario" data-imo="novo">+ Nova captação</button></div>
    </div>
    <div class="filtros">
      <label style="flex:1 1 240px;display:flex"><span hidden>Buscar imóvel</span>
        <input type="search" class="busca" id="imo-busca" placeholder="Buscar por título, bairro ou código" value="${esc(filtroImo.busca)}"></label>
      ${chips.map(([id, nome]) => `<button type="button" class="chip ${filtroImo.status === id ? 'ativo' : ''}" data-imo-chip="${id}">${nome}${id === 'todos' ? ` (${todos.length})` : ''}</button>`).join('')}
    </div>
    ${lista.length ? `<div class="grade-imoveis">${lista.map(i => {
      const st = STATUS_IMOVEL[i.status] || STATUS_IMOVEL.disponivel;
      const nInt = (DADOS.interessados || []).filter(x => x.imovel_id === i.id).length;
      const dono = i.proprietario_id ? clientePorId(i.proprietario_id) : null;
      return `<article class="card-imovel" data-id="${i.id}">
        <div class="capa">${i.foto_path ? `<img src="${esc(fotoUrl(i.foto_path))}" alt="" loading="lazy">` : '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-8 8"/></svg>'}
          <span class="tag ${st.tag} capa-status">${st.nome}</span>${i.codigo ? `<span class="capa-codigo">Cód. ${esc(i.codigo)}</span>` : ''}</div>
        <div class="corpo">
          <h2>${esc(i.titulo)}</h2>
          <div class="dim pequeno">${esc([i.bairro, i.endereco].filter(Boolean).join(' · ') || ' ')}</div>
          ${i.valor ? `<div class="preco">${fmtDinheiro(i.valor)}</div>` : ''}
          <div class="linha-info"><span>${esc(resumoImovel(i))}</span>
            <button type="button" class="link-btn" data-imo="interessados">${nInt ? `${nInt} interessado${nInt > 1 ? 's' : ''}` : '+ interessado'}</button></div>
          ${dono ? `<div class="pequeno">Proprietário: <a href="#cliente/${dono.id}">${esc(dono.nome)}</a></div>` : ''}
          <div class="acoes-card">
            ${i.link_anuncio ? `<a class="btn btn-pequeno btn-whats" href="${esc(i.link_anuncio)}" target="_blank" rel="noopener">Ver anúncio no site ↗</a>` : '<span class="dim pequeno">Sem link do anúncio</span>'}
            <button type="button" class="btn btn-pequeno" data-imo="editar">Editar</button>
          </div>
        </div>
      </article>`;
    }).join('')}</div>` : `<div class="vazio">${todos.length ? 'Nenhum imóvel neste filtro.' : 'Nenhuma captação cadastrada ainda. Clique em "+ Nova captação".'}</div>`}`;
  if(tinhaFoco){ const x = $('#imo-busca'); x.focus(); x.setSelectionRange(x.value.length, x.value.length); }
}

const telaImo = $('#tela-imoveis');
telaImo.addEventListener('input', e => { if(e.target.id === 'imo-busca'){ filtroImo.busca = e.target.value; desenharImoveis(); } });
telaImo.addEventListener('click', e => {
  const chip = e.target.closest('[data-imo-chip]');
  if(chip){ filtroImo.status = chip.dataset.imoChip; desenharImoveis(); return; }
  const b = e.target.closest('[data-imo]'); if(!b) return;
  const card = b.closest('.card-imovel');
  const i = card ? imovelPorId(card.dataset.id) : null;
  if(b.dataset.imo === 'novo') abrirFormImovel(null);
  else if(b.dataset.imo === 'editar' && i) abrirFormImovel(i);
  else if(b.dataset.imo === 'interessados' && i) abrirInteressados(i);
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
    titulo, tipo: $('#imo-tipo').value, status: $('#imo-status').value,
    bairro: $('#imo-bairro').value.trim(), endereco: $('#imo-endereco').value.trim(),
    valor: lerNumero($('#imo-valor').value), quartos: num($('#imo-quartos').value), vagas: num($('#imo-vagas').value),
    area: lerNumero($('#imo-area').value.replace('.', ',')), codigo: $('#imo-codigo').value.trim(), link_anuncio: link,
    proprietario_id: $('#imo-proprietario').value || null, observacoes: $('#imo-obs').value.trim()
  };
  let im;
  if(imoEditando){
    const { data, error } = await supa.from('imoveis').update(dados).eq('id', imoEditando.id).select(COLS_IMOVEL).single();
    if(error) return erroSupa(error, 'salvar o imóvel');
    im = data;
  } else {
    const { data, error } = await supa.from('imoveis').insert(dados).select(COLS_IMOVEL).single();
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
  mostrarTelaAtual();
}));

$('#btn-excluir-imovel').addEventListener('click', async () => {
  const i = imoEditando; if(!i) return;
  const ok = await confirmar(`Excluir "${i.titulo}"?`, 'Apaga a captação, a foto de capa e a lista de interessados. Comissões ligadas a ele continuam, só sem o imóvel.', { sim:'Excluir', perigo:true });
  if(!ok) return;
  const { error } = await supa.from('imoveis').delete().eq('id', i.id);
  if(error) return erroSupa(error, 'excluir o imóvel');
  if(i.foto_path) await supa.storage.from(BUCKET_FOTOS).remove([i.foto_path]);
  DADOS.imoveis = DADOS.imoveis.filter(x => x.id !== i.id);
  DADOS.interessados = DADOS.interessados.filter(x => x.imovel_id !== i.id);
  fecharModal('modal-imovel');
  mostrarTelaAtual();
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
  const r = rotaAtual().tela; if(r === 'imoveis') desenharImoveis(); else if(r === 'cliente') desenharFicha();
  return true;
}
async function desligarInteresse(id){
  const { error } = await supa.from('imovel_interessados').delete().eq('id', id);
  if(error){ erroSupa(error, 'tirar o interessado'); return false; }
  DADOS.interessados = DADOS.interessados.filter(x => x.id !== id);
  const r = rotaAtual().tela; if(r === 'imoveis') desenharImoveis(); else if(r === 'cliente') desenharFicha();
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
  const ligs = DADOS.interessados.filter(x => x.cliente_id === c.id).map(x => ({ x, i: imovelPorId(x.imovel_id) })).filter(y => y.i);
  const ja = new Set(ligs.map(y => y.i.id));
  const opc = DADOS.imoveis.filter(i => !ja.has(i.id) && ['disponivel','negociacao'].includes(i.status));
  return (ligs.length ? ligs.map(({ x, i }) => miniImovel(i, x.id)).join('') : '<div class="dim pequeno">Nenhum imóvel ligado.</div>') +
    (opc.length && !c.arquivado ? `<div style="display:flex;gap:8px"><label style="flex:1"><span hidden>Imóvel</span><select id="ficha-imovel-add" class="select-etapa" style="width:100%;border-radius:10px">
      <option value="">Ligar a um imóvel…</option>${opc.map(i => `<option value="${i.id}">${esc(i.titulo)}${i.bairro ? ' · ' + esc(i.bairro) : ''}</option>`).join('')}</select></label>
      <button type="button" class="btn btn-pequeno" data-acao="ligar-imovel">Ligar</button></div>` : '');
}
function miniImovel(i, ligacaoId){
  const st = STATUS_IMOVEL[i.status] || STATUS_IMOVEL.disponivel;
  return `<div class="mini-imovel">
    ${i.foto_path ? `<img src="${esc(fotoUrl(i.foto_path))}" alt="" loading="lazy">` : '<div class="mini-sem-foto"></div>'}
    <div class="info"><a href="#imoveis">${esc(i.titulo)}</a><div class="dim pequeno">${esc([i.bairro, i.valor ? fmtDinheiro(i.valor) : ''].filter(Boolean).join(' · '))} <span class="tag ${st.tag}">${st.nome}</span></div>
      ${i.link_anuncio ? `<a class="pequeno" href="${esc(i.link_anuncio)}" target="_blank" rel="noopener">Ver anúncio ↗</a>` : ''}</div>
    ${ligacaoId ? `<button type="button" class="btn-fechar" style="width:36px;height:36px;font-size:20px" data-acao="desligar-imovel" data-id="${ligacaoId}" aria-label="Tirar ligação">×</button>` : ''}
  </div>`;
}
