// Documentos do cliente: checklist pronto por tipo de negócio, envio de foto/PDF,
// aviso de vencimento. Os arquivos ficam numa pasta PRIVADA do Supabase e só são
// baixados quando ela clica em "Ver" (não gasta egress à toa).

// dias = quantos dias o documento costuma valer depois de emitido
const MODELOS_CHECKLIST = {
  compra_financiada: { nome:'Compra financiada', itens: [
    ['pessoa','RG e CPF (ou CNH)'], ['pessoa','Certidão de nascimento ou casamento'], ['pessoa','Comprovante de residência'],
    ['pessoa','Comprovante de renda (3 últimos holerites)'], ['pessoa','Declaração de IR com recibo'], ['pessoa','Extrato do FGTS (se for usar)'],
    ['pessoa','Carta de aprovação do crédito'],
    ['imovel','Matrícula atualizada', 30], ['imovel','IPTU (capa do carnê)'], ['imovel','Certidões negativas do vendedor', 30],
    ['imovel','Habite-se'], ['imovel','Declaração de quitação do condomínio', 30]
  ]},
  compra_vista: { nome:'Compra à vista', itens: [
    ['pessoa','RG e CPF (ou CNH)'], ['pessoa','Certidão de nascimento ou casamento'], ['pessoa','Comprovante de residência'],
    ['imovel','Matrícula atualizada', 30], ['imovel','IPTU (capa do carnê)'], ['imovel','Certidões negativas do vendedor', 30],
    ['imovel','Declaração de quitação do condomínio', 30]
  ]},
  venda: { nome:'Venda (proprietário)', itens: [
    ['pessoa','RG e CPF dos proprietários'], ['pessoa','Certidão de nascimento ou casamento'], ['pessoa','Comprovante de residência'],
    ['imovel','Matrícula atualizada', 30], ['imovel','IPTU (capa do carnê)'], ['imovel','Habite-se'],
    ['imovel','Certidões negativas dos proprietários', 30], ['imovel','Declaração de quitação do condomínio', 30]
  ]}
};

// (05/12/2026) Documentos só a partir da Proposta, sem envio de arquivos:
// cada item é só Pendente ↔ Entregue (o cliente manda pelo WhatsApp).
// (ETAPAS_COM_DOCS fica em dados.js)

// Cliente chegou em Proposta (ou depois) e ainda não tem lista → monta sozinho, tudo Pendente
async function garantirChecklist(c){
  if(!c || !ETAPAS_COM_DOCS.includes(c.etapa) || c.arquivado) return null;
  const { count, error: eC } = await supa.from('documentos').select('id', { count:'exact', head:true }).eq('cliente_id', c.id);
  if(eC || count > 0) return null;
  const m = MODELOS_CHECKLIST[modeloSugerido(c)];
  const linhas = m.itens.map(([grupo, nome, dias], i) => ({ cliente_id:c.id, grupo, nome, validade_dias: dias || null, ordem: i }));
  const { data, error } = await supa.from('documentos').insert(linhas).select('*');
  if(error){ erroSupa(error, 'montar a lista de documentos'); return null; }
  data.forEach(x => atualizarAvisoDoc(x));
  return data.sort((a, b) => a.ordem - b.ordem);
}

function modeloSugerido(c){
  if(c.tipo === 'vendedor') return 'venda';
  return /financ/i.test(c.pagamento || '') ? 'compra_financiada' : 'compra_vista';
}

function atualizarAvisoDoc(d, apagado = false){
  DADOS.docsAviso = DADOS.docsAviso.filter(x => x.id !== d.id);
  if(!apagado && (d.status === 'pendente' || d.validade))
    DADOS.docsAviso.push({ id:d.id, cliente_id:d.cliente_id, nome:d.nome, status:d.status, validade:d.validade });
}

function desenharDocumentos(){
  const box = $('#ficha-docs');
  if(!box || !ficha) return;
  const { c, docs } = ficha;
  const vend = c.tipo === 'vendedor';
  const etapaComDocs = ETAPAS_COM_DOCS.includes(c.etapa);

  // Antes da Proposta (ou se voltou para Novo contato/Visitando/Perdido) a parte fica escondida.
  // A lista não é apagada: se voltar para Proposta, aparece de novo como estava.
  box.hidden = !etapaComDocs && !(c.arquivado && docs.length);
  if(box.hidden) return;

  // Chegou na Proposta sem lista (ex.: mudou de etapa no outro aparelho) → monta sozinho
  if(!docs.length && etapaComDocs && !c.arquivado && !ficha.montandoAuto){
    ficha.montandoAuto = true;
    box.innerHTML = '<div class="docs-cab"><h2>Documentos</h2></div><div class="dim pequeno">Montando a lista de documentos…</div>';
    const id = c.id;
    // Espera um pouco: se o outro aparelho já estiver montando, não duplica a lista
    new Promise(r => setTimeout(r, 1500)).then(() => garantirChecklist(c)).then(async lista => {
      if(!lista && ficha && ficha.c.id === id && !ficha.docs.length){
        const { data } = await supa.from('documentos').select('*').eq('cliente_id', id).order('ordem');
        lista = data && data.length ? data : null;
      }
      if(!ficha || ficha.c.id !== id) return;
      if(lista) ficha.docs = lista;
      desenharDocumentos();
    });
    return;
  }

  if(!docs.length){
    const sug = modeloSugerido(c);
    box.innerHTML = `
      <div class="docs-cab"><h2>Documentos</h2></div>
      <div class="modelo-checklist">
        <div>Ainda não tem lista de documentos. Escolha o tipo de negócio e o sistema monta o checklist:</div>
        <label class="campo"><span hidden>Modelo</span><select id="doc-modelo">
          ${Object.entries(MODELOS_CHECKLIST).map(([id, m]) => `<option value="${id}" ${id === sug ? 'selected' : ''}>${m.nome}</option>`).join('')}
        </select></label>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn btn-primario" data-doc="montar">Montar checklist</button>
          <button type="button" class="btn" data-doc="novo">Adicionar um documento avulso</button>
        </div>
      </div>`;
    return;
  }

  const painelTroca = ficha.trocandoModelo ? `
    <div class="modelo-checklist">
      <div><strong>Trocar o tipo de negócio</strong><br><span class="dim pequeno">Os documentos que faltarem no novo tipo são adicionados. Os que não fazem parte dele são retirados, mas só se ainda estiverem pendentes. O que já foi entregue nunca é apagado.</span></div>
      <label class="campo"><span hidden>Novo tipo</span><select id="doc-modelo-novo">
        ${Object.entries(MODELOS_CHECKLIST).map(([id, m]) => `<option value="${id}" ${id === modeloSugerido(c) ? 'selected' : ''}>${m.nome}</option>`).join('')}
      </select></label>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button type="button" class="btn btn-primario" data-doc="trocar-aplicar">Aplicar</button>
        <button type="button" class="btn btn-fantasma" data-doc="trocar-cancelar">Cancelar</button>
      </div>
    </div>` : '';
  const recebidos = docs.filter(d => d.status === 'recebido').length;
  const pct = Math.round(recebidos / docs.length * 100);
  const grupo = (g, titulo) => {
    const lista = docs.filter(d => d.grupo === g);
    if(!lista.length) return '';
    return `<div class="docs-grupo">${titulo}</div>` + lista.map(d => {
      const s = situacaoDoc(d);
      return `<div class="doc" data-id="${d.id}">
        <div class="doc-nome">${esc(d.nome)}
          ${d.arquivo_path ? `<small>${esc(d.arquivo_nome)} · ${(d.arquivo_tamanho / 1048576).toFixed(1)} MB</small>` : ''}
          ${d.validade ? `<small>válido até ${deISO(d.validade).toLocaleDateString('pt-BR')}</small>` : ''}
        </div>
        <button type="button" class="doc-status ${d.status === 'recebido' ? 'entregue' : 'pendente'} ${s.alerta ? 'alerta' : ''}" data-doc="status" aria-pressed="${d.status === 'recebido'}" title="Toque para marcar como ${d.status === 'recebido' ? 'pendente' : 'entregue'}">${esc(s.txt)}</button>
        <div class="doc-acoes">
          ${d.arquivo_path ? `<button type="button" class="btn" data-doc="ver">Ver</button>` : ''}
          <button type="button" class="btn" data-doc="editar" aria-label="Editar ${esc(d.nome)}">⋯</button>
        </div>
      </div>`;
    }).join('');
  };

  box.innerHTML = `
    <div class="docs-cab"><h2>Documentos</h2>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        ${docs.some(d => d.status === 'pendente') && c.telefone ? '<button type="button" class="btn btn-whats btn-pequeno" data-doc="cobrar">Cobrar pendentes no WhatsApp</button>' : ''}
        <button type="button" class="btn btn-pequeno" data-doc="novo">+ Documento</button>
        ${!c.arquivado && !ficha.trocandoModelo ? '<button type="button" class="btn btn-pequeno" data-doc="trocar">Trocar tipo de negócio</button>' : ''}
      </div>
    </div>
    ${painelTroca}
    <div><div class="barra"><div class="barra-cheia" style="width:${pct}%"></div></div>
    <div class="dim pequeno" style="margin-top:6px">${recebidos} de ${docs.length} entregues</div></div>
    ${grupo('pessoa', vend ? 'DO PROPRIETÁRIO' : 'DO COMPRADOR')}
    ${grupo('imovel', 'DO IMÓVEL')}
    <p class="dim pequeno" style="margin:0">Toque em <strong>Pendente</strong> / <strong>Entregue</strong> para trocar. Documentos que vencem (matrícula, certidões…) valem ${30} dias a partir do dia marcado como entregue.</p>`;
}

// ---------- ações ----------
let docAlvo = null;      // documento que vai receber o arquivo
let docEditando = null;  // documento aberto na janela de edição

$('#tela-cliente').addEventListener('click', async e => {
  const b = e.target.closest('[data-doc]');
  if(!b || !ficha) return;
  const linha = b.closest('.doc');
  const d = linha ? ficha.docs.find(x => x.id === linha.dataset.id) : null;
  const c = ficha.c;

  switch(b.dataset.doc){
    case 'montar': await comTrava(b, async () => {
      const m = MODELOS_CHECKLIST[$('#doc-modelo').value];
      const linhas = m.itens.map(([grupo, nome, dias], i) => ({ cliente_id:c.id, grupo, nome, validade_dias: dias || null, ordem: i }));
      const { data, error } = await supa.from('documentos').insert(linhas).select('*');
      if(error) return erroSupa(error, 'montar o checklist');
      ficha.docs = data.sort((a, b) => a.ordem - b.ordem);
      ficha.docs.forEach(x => atualizarAvisoDoc(x));
      desenharDocumentos();
    }); break;

    case 'novo':
      abrirFormDoc(null);
      break;

    case 'trocar':
      ficha.trocandoModelo = true; desenharDocumentos();
      break;

    case 'trocar-cancelar':
      ficha.trocandoModelo = false; desenharDocumentos();
      break;

    case 'trocar-aplicar': await comTrava(b, async () => {
      const novo = MODELOS_CHECKLIST[$('#doc-modelo-novo').value];
      const norm = t => String(t).trim().toLowerCase();
      const nomesNovo = new Set(novo.itens.map(i => norm(i[1])));
      const nomesDeModelos = new Set(Object.values(MODELOS_CHECKLIST).flatMap(m => m.itens.map(i => norm(i[1]))));
      const existentes = new Set(ficha.docs.map(d => norm(d.nome)));
      // Sai: item de outro modelo, que não existe no novo, pendente e sem arquivo (avulsos dela ficam)
      const sair = ficha.docs.filter(d => nomesDeModelos.has(norm(d.nome)) && !nomesNovo.has(norm(d.nome)) && d.status === 'pendente' && !d.arquivo_path);
      const entrar = novo.itens.filter(i => !existentes.has(norm(i[1])));
      if(!sair.length && !entrar.length){
        ficha.trocandoModelo = false; desenharDocumentos();
        return avisar('A lista já está igual a esse tipo de negócio.');
      }
      const ok = await confirmar(`Trocar para "${novo.nome}"?`,
        (entrar.length ? `Entram: ${entrar.map(i => i[1]).join(', ')}.\n` : '') +
        (sair.length ? `Saem: ${sair.map(d => d.nome).join(', ')}.` : ''), { sim:'Trocar' });
      if(!ok) return;
      if(sair.length){
        const { error } = await supa.from('documentos').delete().in('id', sair.map(d => d.id));
        if(error) return erroSupa(error, 'retirar os documentos');
        sair.forEach(d => atualizarAvisoDoc(d, true));
        ficha.docs = ficha.docs.filter(d => !sair.includes(d));
      }
      if(entrar.length){
        // Mantém a ordem do novo modelo; avulsos dela vão para o fim
        const linhas = entrar.map(([grupo, nome, dias]) => ({ cliente_id:c.id, grupo, nome, validade_dias: dias || null,
          ordem: novo.itens.findIndex(i => i[1] === nome) }));
        const { data, error } = await supa.from('documentos').insert(linhas).select('*');
        if(error) return erroSupa(error, 'adicionar os documentos');
        data.forEach(d => { ficha.docs.push(d); atualizarAvisoDoc(d); });
      }
      // Reorganiza na ordem do novo tipo (documentos avulsos dela ficam no fim)
      const posNovo = d => { const i = novo.itens.findIndex(x => norm(x[1]) === norm(d.nome)); return i >= 0 ? i : 100 + d.ordem; };
      ficha.docs.sort((a, b) => posNovo(a) - posNovo(b));
      const mudar = ficha.docs.map((d, i) => ({ d, i })).filter(x => x.d.ordem !== x.i);
      await Promise.all(mudar.map(x => supa.from('documentos').update({ ordem: x.i }).eq('id', x.d.id)));
      mudar.forEach(x => x.d.ordem = x.i);
      ficha.trocandoModelo = false;
      desenharDocumentos();
      avisar(`Lista trocada para "${novo.nome}".`);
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

    case 'enviar':
      docAlvo = d;
      $('#input-arquivo').value = '';
      $('#input-arquivo').click();
      break;

    case 'ver':
      abrirVisualizador(d);
      break;

    case 'cobrar': {
      const pend = ficha.docs.filter(x => x.status === 'pendente');
      abrirWhats(c, { modelo:'cobrar_docs', docs: pend, lembrete:'docs', registro:`Cobrou documentos: ${pend.map(x => x.nome).join(', ')}` })
        .then(ok => { if(ok) telaCliente(c.id); });
      break;
    }
  }
});

// ---------- envio do arquivo ----------
$('#input-arquivo').addEventListener('change', async e => {
  const arquivoOriginal = e.target.files && e.target.files[0];
  const d = docAlvo; docAlvo = null;
  if(!arquivoOriginal || !d) return;
  const ehPdf = arquivoOriginal.type === 'application/pdf' || /\.pdf$/i.test(arquivoOriginal.name);
  const ehImg = arquivoOriginal.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif)$/i.test(arquivoOriginal.name);
  if(!ehPdf && !ehImg) return avisar('Envie uma foto ou um PDF.', true);

  avisar('Enviando…');
  const arquivo = ehImg ? await comprimirImagem(arquivoOriginal) : arquivoOriginal;
  if(arquivo.size > LIMITE_ARQUIVO_MB * 1048576)
    return avisar(`Arquivo muito grande (${(arquivo.size / 1048576).toFixed(1)} MB). O limite é ${LIMITE_ARQUIVO_MB} MB. Se for PDF escaneado, tente tirar uma foto da página.`, true);

  const ext = ehPdf ? 'pdf' : (arquivo.type === 'image/jpeg' ? 'jpg' : (arquivo.name.split('.').pop() || 'jpg').toLowerCase());
  const caminho = `${CURRENT_USER.id}/${d.cliente_id}/${d.id}-${Date.now()}.${ext}`;
  const tipo = ehPdf ? 'application/pdf' : (arquivo.type || 'image/jpeg');
  const { error: eUp } = await supa.storage.from(BUCKET_DOCS).upload(caminho, arquivo, { contentType: tipo, upsert:false });
  if(eUp) return erroSupa(eUp, 'enviar o arquivo');

  const dados = {
    arquivo_path: caminho, arquivo_nome: arquivoOriginal.name.slice(0, 120), arquivo_tamanho: arquivo.size, arquivo_tipo: tipo,
    status: 'recebido'
  };
  if(d.validade_dias) dados.validade = dataISO(somaDias(new Date(), d.validade_dias));
  const { error } = await supa.from('documentos').update(dados).eq('id', d.id);
  if(error){
    await supa.storage.from(BUCKET_DOCS).remove([caminho]);
    return erroSupa(error, 'salvar o documento');
  }
  const antigo = d.arquivo_path;
  Object.assign(d, dados);
  if(antigo) await supa.storage.from(BUCKET_DOCS).remove([antigo]);
  atualizarAvisoDoc(d);
  desenharDocumentos();
  avisar(d.validade_dias ? `Documento recebido. Vale até ${deISO(d.validade).toLocaleDateString('pt-BR')} (dá para mudar no ⋯).` : 'Documento recebido.');
});

// Reduz fotos do celular (3–5 MB) para ~200–400 KB, mantendo legível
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
    img.onerror = () => { URL.revokeObjectURL(url); resolve(file); }; // formato que o navegador não abre: envia como está
    img.src = url;
  });
}

// ---------- janela de documento (novo / editar) ----------
function abrirFormDoc(d){
  docEditando = d;
  $('#t-doc').textContent = d ? 'Editar documento' : 'Novo documento';
  $('#doc-nome').value = d ? d.nome : '';
  $('#doc-grupo').value = d ? d.grupo : 'pessoa';
  $('#doc-validade').value = d && d.validade ? d.validade : '';
  $('#btn-excluir-doc').hidden = !d;
  $('#doc-arquivo-box').hidden = !(d && d.arquivo_path);
  $('#doc-arquivo-nome').textContent = d && d.arquivo_path ? `${d.arquivo_nome || 'arquivo'} (${(d.arquivo_tamanho / 1048576).toFixed(1)} MB)` : '';
  abrirModal('modal-doc');
}

$('#btn-salvar-doc').addEventListener('click', () => comTrava($('#btn-salvar-doc'), async () => {
  const nome = $('#doc-nome').value.trim();
  if(!nome) return avisar('Escreva o nome do documento.', true);
  const dados = { nome, grupo: $('#doc-grupo').value, validade: $('#doc-validade').value || null };
  if(docEditando){
    const { error } = await supa.from('documentos').update(dados).eq('id', docEditando.id);
    if(error) return erroSupa(error, 'salvar o documento');
    Object.assign(docEditando, dados);
    atualizarAvisoDoc(docEditando);
  } else {
    const ordem = ficha.docs.reduce((m, x) => Math.max(m, x.ordem), -1) + 1;
    const { data, error } = await supa.from('documentos').insert({ ...dados, cliente_id: ficha.c.id, ordem }).select('*').single();
    if(error) return erroSupa(error, 'adicionar o documento');
    ficha.docs.push(data);
    atualizarAvisoDoc(data);
  }
  fecharModal('modal-doc');
  desenharDocumentos();
}));

$('#btn-excluir-doc').addEventListener('click', async () => {
  const d = docEditando; if(!d) return;
  const ok = await confirmar(`Excluir "${d.nome}" da lista?`, 'O item sai da lista de documentos' + (d.arquivo_path ? ' e o arquivo enviado também é apagado.' : '.') + '\nPara apagar só o arquivo, use "Apagar só o arquivo".', { sim:'Excluir da lista', perigo:true });
  if(!ok) return;
  if(d.arquivo_path){
    const { error: eArq } = await supa.storage.from(BUCKET_DOCS).remove([d.arquivo_path]);
    if(eArq) return erroSupa(eArq, 'apagar o arquivo');
  }
  const { error } = await supa.from('documentos').delete().eq('id', d.id);
  if(error) return erroSupa(error, 'excluir o documento');
  ficha.docs = ficha.docs.filter(x => x.id !== d.id);
  atualizarAvisoDoc(d, true);
  fecharModal('modal-doc');
  desenharDocumentos();
});

// Apaga só o arquivo (foto/PDF): o documento fica na lista e volta para Pendente
$('#btn-apagar-arquivo').addEventListener('click', async () => {
  const d = docEditando; if(!d || !d.arquivo_path) return;
  const ok = await confirmar(`Apagar o arquivo de "${d.nome}"?`, 'O documento continua na lista e volta para "Pendente". Depois é só enviar outro arquivo.', { sim:'Apagar arquivo', perigo:true });
  if(!ok) return;
  const { error: eArq } = await supa.storage.from(BUCKET_DOCS).remove([d.arquivo_path]);
  if(eArq) return erroSupa(eArq, 'apagar o arquivo');
  // A validade contada a partir do envio deixa de valer junto com o arquivo
  const dados = { arquivo_path:null, arquivo_nome:null, arquivo_tamanho:0, arquivo_tipo:null, status:'pendente' };
  if(d.validade_dias) dados.validade = null;
  const { error } = await supa.from('documentos').update(dados).eq('id', d.id);
  if(error) return erroSupa(error, 'atualizar o documento');
  Object.assign(d, dados);
  atualizarAvisoDoc(d);
  fecharModal('modal-doc');
  desenharDocumentos();
  avisar('Arquivo apagado. O documento continua na lista.');
});
