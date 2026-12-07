// Documentos: checklist Pendente ↔ Entregue (sem envio de arquivos — o cliente manda
// pelo WhatsApp). Desde 05/12/2026 há duas listas:
//  - do COMPRADOR (RG, renda, FGTS...) → na ficha do cliente, a partir da Proposta
//  - do IMÓVEL (matrícula, IPTU, certidões, documentos do proprietário) → na ficha do imóvel,
//    a partir da Proposta do imóvel
// Documentos que vencem valem N dias a partir do dia marcado como Entregue.

const MODELOS_CHECKLIST = {
  compra_financiada: { nome:'Compra financiada', itens: [
    ['pessoa','RG e CPF (ou CNH)'], ['pessoa','Certidão de nascimento ou casamento'], ['pessoa','Comprovante de residência'],
    ['pessoa','Comprovante de renda (3 últimos holerites)'], ['pessoa','Declaração de IR com recibo'], ['pessoa','Extrato do FGTS (se for usar)'],
    ['pessoa','Carta de aprovação do crédito']
  ]},
  compra_vista: { nome:'Compra à vista', itens: [
    ['pessoa','RG e CPF (ou CNH)'], ['pessoa','Certidão de nascimento ou casamento'], ['pessoa','Comprovante de residência']
  ]},
  imovel: { nome:'Imóvel e proprietário', itens: [
    ['pessoa','RG e CPF dos proprietários'], ['pessoa','Certidão de nascimento ou casamento dos proprietários'], ['pessoa','Comprovante de residência dos proprietários'],
    ['pessoa','Certidões negativas dos proprietários', 30],
    ['imovel','Matrícula atualizada', 30], ['imovel','IPTU (capa do carnê)'], ['imovel','Habite-se'],
    ['imovel','Declaração de quitação do condomínio', 30]
  ]}
};
// Comprador de imóvel "de fora" (de outra imobiliária): a lista dele leva também os do imóvel
const ITENS_IMOVEL_DE_FORA = [
  ['imovel','Matrícula atualizada', 30], ['imovel','IPTU (capa do carnê)'], ['imovel','Certidões negativas do vendedor', 30],
  ['imovel','Declaração de quitação do condomínio', 30]
];
const ETAPAS_IMOVEL_COM_DOCS = ['proposta','documentacao','vendido'];

function modeloSugerido(c){
  return /financ/i.test(c.pagamento || '') ? 'compra_financiada' : 'compra_vista';
}
const imovelDoComprador = c => (DADOS.imoveis || []).find(i => i.comprador_id === c.id && ETAPAS_IMOVEL_COM_DOCS.includes(i.status)) || null;

function itensDoComprador(c, idModelo){
  const m = MODELOS_CHECKLIST[idModelo];
  return imovelDoComprador(c) ? m.itens : m.itens.concat(ITENS_IMOVEL_DE_FORA);
}

function atualizarAvisoDoc(d, apagado = false){
  DADOS.docsAviso = DADOS.docsAviso.filter(x => x.id !== d.id);
  if(!apagado && (d.status === 'pendente' || d.validade))
    DADOS.docsAviso.push({ id:d.id, cliente_id:d.cliente_id, imovel_id:d.imovel_id, nome:d.nome, status:d.status, validade:d.validade });
}

// ---------- monta a lista sozinho ----------
async function inserirChecklist(chave, itens){
  const linhas = itens.map(([grupo, nome, dias], i) => ({ ...chave, grupo, nome, validade_dias: dias || null, ordem: i }));
  const { data, error } = await supa.from('documentos').insert(linhas).select('*');
  if(error){ erroSupa(error, 'montar a lista de documentos'); return null; }
  data.forEach(x => atualizarAvisoDoc(x));
  return data.sort((a, b) => a.ordem - b.ordem);
}
async function jaTemDocs(campo, id){
  const { count, error } = await supa.from('documentos').select('id', { count:'exact', head:true }).eq(campo, id);
  return error ? true : count > 0;
}
// Comprador chegou em Proposta (ou depois) sem lista → monta, tudo Pendente
async function garantirChecklist(c){
  if(!c || c.tipo === 'vendedor' || !ETAPAS_COM_DOCS.includes(c.etapa) || c.arquivado) return null;
  if(await jaTemDocs('cliente_id', c.id)) return null;
  return inserirChecklist({ cliente_id: c.id }, itensDoComprador(c, modeloSugerido(c)));
}
// Imóvel chegou em Proposta (ou depois) sem lista → monta, tudo Pendente
async function garantirChecklistImovel(im){
  if(!im || !ETAPAS_IMOVEL_COM_DOCS.includes(im.status)) return null;
  if(await jaTemDocs('imovel_id', im.id)) return null;
  return inserirChecklist({ imovel_id: im.id }, MODELOS_CHECKLIST.imovel.itens);
}

// ---------- de quem é a lista que está na tela ----------
// ficha (cliente) → #ficha-docs · fichaImo (imóvel) → #imovel-docs
function ctxDocs(){
  const tela = rotaAtual().tela;
  if(tela === 'imovel' && typeof fichaImo !== 'undefined' && fichaImo){
    const im = fichaImo.i;
    return { tipo:'imovel', h: fichaImo, box: $('#imovel-docs'), chave:{ imovel_id: im.id },
      mostrar: ETAPAS_IMOVEL_COM_DOCS.includes(im.status), arquivado:false,
      contato: im.proprietario_id ? clientePorId(im.proprietario_id) : null };
  }
  if(tela === 'cliente' && ficha){
    const c = ficha.c;
    return { tipo:'cliente', h: ficha, box: $('#ficha-docs'), chave:{ cliente_id: c.id },
      mostrar: c.tipo !== 'vendedor' && (ETAPAS_COM_DOCS.includes(c.etapa) || (c.arquivado && ficha.docs.length)),
      arquivado: c.arquivado, contato: c };
  }
  return null;
}

function desenharDocumentos(){
  const x = ctxDocs();
  if(!x || !x.box) return;
  const { h, box } = x;
  const docs = h.docs;

  // Antes da Proposta a parte fica escondida (a lista não é apagada)
  box.hidden = !x.mostrar;
  if(box.hidden) return;

  // Chegou na Proposta sem lista (ex.: mudou de etapa no outro aparelho) → monta sozinho
  if(!docs.length && !x.arquivado && !h.montandoAuto){
    h.montandoAuto = true;
    box.innerHTML = '<div class="docs-cab"><h2>Documentos</h2></div><div class="dim pequeno">Montando a lista de documentos…</div>';
    const alvo = x.tipo === 'imovel' ? h.i : h.c;
    const campo = x.tipo === 'imovel' ? 'imovel_id' : 'cliente_id';
    // Espera um pouco: se o outro aparelho já estiver montando, não duplica a lista
    new Promise(r => setTimeout(r, 1500))
      .then(() => x.tipo === 'imovel' ? garantirChecklistImovel(alvo) : garantirChecklist(alvo))
      .then(async lista => {
        if(!lista){
          const { data } = await supa.from('documentos').select('*').eq(campo, alvo.id).order('ordem');
          lista = data && data.length ? data : null;
        }
        if(lista && h.docs && !h.docs.length) h.docs = lista;
        desenharDocumentos();
      });
    return;
  }

  if(!docs.length){
    box.innerHTML = `
      <div class="docs-cab"><h2>Documentos</h2></div>
      <div class="modelo-checklist">
        <div>Ainda não tem lista de documentos.</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn btn-primario" data-doc="montar">Montar lista</button>
          <button type="button" class="btn" data-doc="novo">Adicionar um documento avulso</button>
        </div>
      </div>`;
    return;
  }

  const ehCli = x.tipo === 'cliente';
  const painelTroca = ehCli && h.trocandoModelo ? `
    <div class="modelo-checklist">
      <div><strong>Trocar o tipo de pagamento</strong><br><span class="dim pequeno">Os documentos que faltarem no novo tipo são adicionados. Os que não fazem parte dele são retirados, mas só se ainda estiverem pendentes. O que já foi entregue nunca é apagado.</span></div>
      <label class="campo"><span hidden>Novo tipo</span><select id="doc-modelo-novo">
        ${['compra_financiada','compra_vista'].map(id => `<option value="${id}" ${id === modeloSugerido(h.c) ? 'selected' : ''}>${MODELOS_CHECKLIST[id].nome}</option>`).join('')}
      </select></label>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button type="button" class="btn btn-primario" data-doc="trocar-aplicar">Aplicar</button>
        <button type="button" class="btn btn-fantasma" data-doc="trocar-cancelar">Cancelar</button>
      </div>
    </div>` : '';
  const entregues = docs.filter(d => d.status === 'recebido').length;
  const pct = Math.round(entregues / docs.length * 100);
  const grupo = (g, titulo) => {
    const lista = docs.filter(d => d.grupo === g);
    if(!lista.length) return '';
    return `<div class="docs-grupo">${titulo}</div>` + lista.map(d => {
      const s = situacaoDoc(d);
      return `<div class="doc" data-id="${d.id}">
        <div class="doc-nome">${esc(d.nome)}
          ${d.validade ? `<small>válido até ${deISO(d.validade).toLocaleDateString('pt-BR')}</small>` : ''}
        </div>
        <button type="button" class="doc-status ${d.status === 'recebido' ? 'entregue' : 'pendente'} ${s.alerta ? 'alerta' : ''}" data-doc="status" aria-pressed="${d.status === 'recebido'}" title="Toque para marcar como ${d.status === 'recebido' ? 'pendente' : 'entregue'}">${esc(s.txt)}</button>
        <div class="doc-acoes"><button type="button" class="btn" data-doc="editar" aria-label="Editar ${esc(d.nome)}">⋯</button></div>
      </div>`;
    }).join('');
  };
  const contato = x.contato;
  const temPend = docs.some(d => d.status === 'pendente');

  box.innerHTML = `
    <div class="docs-cab"><h2>Documentos</h2>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        ${temPend && contato && contato.telefone ? `<button type="button" class="btn btn-whats btn-pequeno" data-doc="cobrar">Cobrar pendentes${ehCli ? '' : ' do proprietário'} no WhatsApp</button>` : ''}
        <button type="button" class="btn btn-pequeno" data-doc="novo">+ Documento</button>
        ${ehCli && !x.arquivado && !h.trocandoModelo ? '<button type="button" class="btn btn-pequeno" data-doc="trocar">Trocar tipo de pagamento</button>' : ''}
      </div>
    </div>
    ${painelTroca}
    <div><div class="barra"><div class="barra-cheia" style="width:${pct}%"></div></div>
    <div class="dim pequeno" style="margin-top:6px">${entregues} de ${docs.length} entregues</div></div>
    ${ehCli ? grupo('pessoa', 'DO COMPRADOR') + grupo('imovel', 'DO IMÓVEL (comprado de fora)') : grupo('pessoa', 'DO PROPRIETÁRIO') + grupo('imovel', 'DO IMÓVEL')}
    <p class="dim pequeno" style="margin:0">Toque em <strong>Pendente</strong> / <strong>Entregue</strong> para trocar. Documentos que vencem (matrícula, certidões…) valem 30 dias a partir do dia marcado como entregue.</p>`;
}

// ---------- ações ----------
let docEditando = null;  // documento aberto na janela de edição

async function cliqueDocs(e){
  const b = e.target.closest('[data-doc]');
  const x = ctxDocs();
  if(!b || !x) return;
  const { h } = x;
  const linha = b.closest('.doc');
  const d = linha ? h.docs.find(y => y.id === linha.dataset.id) : null;

  switch(b.dataset.doc){
    case 'montar': await comTrava(b, async () => {
      const itens = x.tipo === 'imovel' ? MODELOS_CHECKLIST.imovel.itens : itensDoComprador(h.c, modeloSugerido(h.c));
      const lista = await inserirChecklist(x.chave, itens);
      if(lista){ h.docs = lista; desenharDocumentos(); }
    }); break;

    case 'novo':
      abrirFormDoc(null);
      break;

    case 'trocar':
      h.trocandoModelo = true; desenharDocumentos();
      break;

    case 'trocar-cancelar':
      h.trocandoModelo = false; desenharDocumentos();
      break;

    case 'trocar-aplicar': await comTrava(b, async () => {
      const idNovo = $('#doc-modelo-novo').value;
      const novoItens = itensDoComprador(h.c, idNovo);
      const nomeNovo = MODELOS_CHECKLIST[idNovo].nome;
      const norm = t => String(t).trim().toLowerCase();
      const nomesNovo = new Set(novoItens.map(i => norm(i[1])));
      const nomesDeModelos = new Set(['compra_financiada','compra_vista'].flatMap(m => MODELOS_CHECKLIST[m].itens.map(i => norm(i[1]))));
      const existentes = new Set(h.docs.map(y => norm(y.nome)));
      const sair = h.docs.filter(y => nomesDeModelos.has(norm(y.nome)) && !nomesNovo.has(norm(y.nome)) && y.status === 'pendente');
      const entrar = novoItens.filter(i => !existentes.has(norm(i[1])));
      if(!sair.length && !entrar.length){
        h.trocandoModelo = false; desenharDocumentos();
        return avisar('A lista já está igual a esse tipo de pagamento.');
      }
      const ok = await confirmar(`Trocar para "${nomeNovo}"?`,
        (entrar.length ? `Entram: ${entrar.map(i => i[1]).join(', ')}.\n` : '') +
        (sair.length ? `Saem: ${sair.map(y => y.nome).join(', ')}.` : ''), { sim:'Trocar' });
      if(!ok) return;
      if(sair.length){
        const { error } = await supa.from('documentos').delete().in('id', sair.map(y => y.id));
        if(error) return erroSupa(error, 'retirar os documentos');
        sair.forEach(y => atualizarAvisoDoc(y, true));
        h.docs = h.docs.filter(y => !sair.includes(y));
      }
      if(entrar.length){
        const linhas = entrar.map(([grupo, nome, dias]) => ({ ...x.chave, grupo, nome, validade_dias: dias || null,
          ordem: novoItens.findIndex(i => i[1] === nome) }));
        const { data, error } = await supa.from('documentos').insert(linhas).select('*');
        if(error) return erroSupa(error, 'adicionar os documentos');
        data.forEach(y => { h.docs.push(y); atualizarAvisoDoc(y); });
      }
      const posNovo = y => { const i = novoItens.findIndex(z => norm(z[1]) === norm(y.nome)); return i >= 0 ? i : 100 + y.ordem; };
      h.docs.sort((a, b2) => posNovo(a) - posNovo(b2));
      const mudar = h.docs.map((y, i) => ({ y, i })).filter(z => z.y.ordem !== z.i);
      await Promise.all(mudar.map(z => supa.from('documentos').update({ ordem: z.i }).eq('id', z.y.id)));
      mudar.forEach(z => z.y.ordem = z.i);
      h.trocandoModelo = false;
      desenharDocumentos();
      avisar(`Lista trocada para "${nomeNovo}".`);
    }); break;

    case 'editar':
      if(d) abrirFormDoc(d);
      break;

    case 'status': await comTrava(b, async () => {
      const novo = d.status === 'recebido' ? 'pendente' : 'recebido';
      const dados = { status: novo };
      // Validade conta a partir do dia em que foi entregue; voltando para pendente, limpa
      if(d.validade_dias) dados.validade = novo === 'recebido' ? dataISO(somaDias(new Date(), d.validade_dias)) : null;
      const { error } = await supa.from('documentos').update(dados).eq('id', d.id);
      if(error) return erroSupa(error, 'mudar a situação do documento');
      Object.assign(d, dados); atualizarAvisoDoc(d); desenharDocumentos();
    }); break;

    case 'cobrar': {
      const c = x.contato; if(!c) return;
      const pend = h.docs.filter(y => y.status === 'pendente');
      abrirWhats(c, { modelo:'cobrar_docs', docs: pend, lembrete: x.tipo === 'cliente' ? 'docs' : null, registro:`Cobrou documentos: ${pend.map(y => y.nome).join(', ')}` })
        .then(ok => { if(ok && x.tipo === 'cliente') telaCliente(c.id); });
      break;
    }
  }
}
$('#tela-cliente').addEventListener('click', cliqueDocs);
$('#tela-imovel').addEventListener('click', cliqueDocs);

// Reduz fotos do celular (3–5 MB) para poucos KB, mantendo legível (usado na foto de capa do imóvel)
function comprimirImagem(file, maxLado = 1800, qualidade = 0.72){
  return new Promise(resolve => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const fator = Math.min(1, maxLado / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.round(img.naturalWidth * fator), h = Math.round(img.naturalHeight * fator);
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      cv.toBlob(b => {
        if(!b || (b.size >= file.size && file.type === 'image/jpeg')) return resolve(file);
        resolve(new File([b], file.name.replace(/\.\w+$/, '') + '.jpg', { type:'image/jpeg' }));
      }, 'image/jpeg', qualidade);
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(file); };
    img.src = url;
  });
}

// ---------- janela de documento (novo / editar) ----------
function abrirFormDoc(d){
  docEditando = d;
  $('#t-doc').textContent = d ? 'Editar documento' : 'Novo documento';
  $('#doc-nome').value = d ? d.nome : '';
  $('#doc-grupo').value = d ? d.grupo : (rotaAtual().tela === 'imovel' ? 'imovel' : 'pessoa');
  $('#doc-validade').value = d && d.validade ? d.validade : '';
  $('#btn-excluir-doc').hidden = !d;
  $('#doc-arquivo-box').hidden = true;
  abrirModal('modal-doc');
}

$('#btn-salvar-doc').addEventListener('click', () => comTrava($('#btn-salvar-doc'), async () => {
  const x = ctxDocs(); if(!x) return;
  const nome = $('#doc-nome').value.trim();
  if(!nome) return avisar('Escreva o nome do documento.', true);
  const dados = { nome, grupo: $('#doc-grupo').value, validade: $('#doc-validade').value || null };
  if(docEditando){
    const { error } = await supa.from('documentos').update(dados).eq('id', docEditando.id);
    if(error) return erroSupa(error, 'salvar o documento');
    Object.assign(docEditando, dados);
    atualizarAvisoDoc(docEditando);
  } else {
    const ordem = x.h.docs.reduce((m, y) => Math.max(m, y.ordem), -1) + 1;
    const { data, error } = await supa.from('documentos').insert({ ...dados, ...x.chave, ordem }).select('*').single();
    if(error) return erroSupa(error, 'adicionar o documento');
    x.h.docs.push(data);
    atualizarAvisoDoc(data);
  }
  fecharModal('modal-doc');
  desenharDocumentos();
}));

$('#btn-excluir-doc').addEventListener('click', async () => {
  const x = ctxDocs();
  const d = docEditando; if(!d || !x) return;
  const ok = await confirmar(`Excluir "${d.nome}" da lista?`, 'O item sai da lista de documentos.', { sim:'Excluir da lista', perigo:true });
  if(!ok) return;
  if(d.arquivo_path) await supa.storage.from(BUCKET_DOCS).remove([d.arquivo_path]);
  const { error } = await supa.from('documentos').delete().eq('id', d.id);
  if(error) return erroSupa(error, 'excluir o documento');
  x.h.docs = x.h.docs.filter(y => y.id !== d.id);
  atualizarAvisoDoc(d, true);
  fecharModal('modal-doc');
  desenharDocumentos();
});
