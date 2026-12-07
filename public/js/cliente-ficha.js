// Ficha do cliente: dados, o que procura, documentos, histórico e próximos compromissos

let ficha = null; // { c, docs, anot, comps }
const TIPOS_ANOT = { nota:'Anotação', ligacao:'Ligação', visita:'Visita', whatsapp:'WhatsApp', proposta:'Proposta', etapa:'Etapa' };

async function telaCliente(id){
  const el = $('#tela-cliente');
  if(!ficha || ficha.c.id !== id) el.innerHTML = '<div class="carregando">Carregando…</div>';
  let c = clientePorId(id);
  const hoje = inicioDoDia().toISOString();
  const [rc, rd, ra, rp] = await Promise.all([
    // (imóveis: lista pequena, carregada uma vez e reaproveitada)

    c ? Promise.resolve({ data:c }) : supa.from('clientes').select(COLS_CLIENTE).eq('id', id).maybeSingle(),
    supa.from('documentos').select('id,cliente_id,grupo,nome,status,validade,validade_dias,arquivo_path,arquivo_nome,arquivo_tamanho,arquivo_tipo,ordem,criado_em').eq('cliente_id', id).order('ordem').order('criado_em'),
    supa.from('anotacoes').select('id,tipo,texto,criado_em').eq('cliente_id', id).order('criado_em', { ascending:false }).limit(60),
    supa.from('compromissos').select('id,cliente_id,tipo,titulo,inicio,endereco,observacao,concluido,lembrete_enviado_em').eq('cliente_id', id).gte('inicio', hoje).order('inicio').limit(10)
  ]);
  await carregarImoveis();
  const erro = rc.error || rd.error || ra.error || rp.error;
  if(erro) return erroSupa(erro, 'abrir o cliente');
  if(!rc.data){ el.innerHTML = '<div class="vazio">Cliente não encontrado. <a href="#clientes">Voltar para Clientes</a></div>'; return; }
  ficha = { c: rc.data, docs: rd.data || [], anot: ra.data || [], comps: rp.data || [] };
  desenharFicha();
  if(abrirCaptacaoDepois && abrirCaptacaoDepois.clienteId === id){
    const p = abrirCaptacaoDepois; abrirCaptacaoDepois = null;
    abrirFormImovel(null, { proprietarioId: id, sugestao: p.sugestao, aviso: true });
  }
}

function desenharFicha(){
  const el = $('#tela-cliente');
  const { c, anot, comps } = ficha;
  const vend = c.tipo === 'vendedor';
  const procura = [c.procura_tipo, c.procura_bairros, c.procura_valor_max ? (vend ? 'pede ' : 'até ') + fmtDinheiro(c.procura_valor_max) : '',
    c.procura_quartos ? `${c.procura_quartos} quarto${c.procura_quartos > 1 ? 's' : ''}` : '', c.procura_vagas ? `${c.procura_vagas} vaga${c.procura_vagas > 1 ? 's' : ''}` : '', c.pagamento].filter(Boolean);
  const dado = (rot, v) => v ? `<div class="dado"><div class="rot">${rot}</div>${esc(v)}</div>` : '';

  el.innerHTML = `
    <a href="#clientes" class="voltar">← Clientes</a>
    ${c.arquivado ? '<div class="alerta alerta-ambar" style="margin-bottom:16px"><div><small>NEGÓCIO ARQUIVADO</small>Os dados e o histórico continuam aqui.</div><button type="button" class="btn btn-pequeno" data-acao="desarquivar">Reativar</button></div>' : ''}
    <div class="ficha-cab">
      <div class="ficha-nome">
        <div class="avatar">${esc(iniciais(c.nome))}</div>
        <div><h1>${esc(c.nome)}</h1>
          <div class="tags">
            <span class="tag tag-azul">${vend ? 'Vendedor' : 'Comprador'}</span>
            ${vend ? '' : `<label><span hidden>Etapa</span><select class="select-etapa" id="ficha-etapa" ${c.arquivado ? 'disabled' : ''}>
              ${ETAPAS.map(e => `<option value="${e.id}" ${e.id === c.etapa ? 'selected' : ''}>Etapa: ${e.nome}</option>`).join('')}
            </select></label>`}
          </div>
        </div>
      </div>
      <div class="acoes" style="display:flex;gap:8px;flex-wrap:wrap">
        ${c.telefone ? `<button type="button" class="btn btn-primario" data-acao="whats">WhatsApp</button>
          <a class="btn" href="tel:${esc(c.telefone.replace(/[^\d+]/g, ''))}">Ligar</a>` : ''}
        ${vend && !c.arquivado ? '<button type="button" class="btn" data-acao="captar">+ Imóvel dele</button>' : ''}
        <button type="button" class="btn" data-acao="agendar">Agendar</button>
        <button type="button" class="btn" data-acao="editar">Editar</button>
      </div>
    </div>

    <div class="ficha-grade">
      <section class="cartao" style="flex:1 1 250px">
        <h2>Dados</h2>
        ${dado('Telefone', c.telefone)}${dado('E-mail', c.email)}${dado('CPF', c.cpf)}${dado('Veio por', c.origem)}
        ${dado('Cadastrado em', new Date(c.criado_em).toLocaleDateString('pt-BR'))}
        ${c.observacoes ? dado('Observações', c.observacoes) : ''}
        <h2 style="margin-top:6px">${vend ? 'Imóvel dele' : 'O que procura'}</h2>
        ${procura.length ? `<div class="tags-procura">${procura.map(p => `<span>${esc(p)}</span>`).join('')}</div>` : '<div class="dim pequeno">Nada preenchido. Use "Editar".</div>'}
        <div style="margin-top:auto;display:flex;flex-direction:column;gap:8px;padding-top:12px">
          ${!vend && ['fechado','perdido'].includes(c.etapa) && !c.arquivado ? '<button type="button" class="btn" data-acao="arquivar">Arquivar negócio</button>' : ''}
          <button type="button" class="btn btn-perigo-leve btn-pequeno" data-acao="excluir">Excluir cliente</button>
        </div>
      </section>

      <section class="cartao" style="flex:2 1 380px" id="ficha-docs"></section>

      <section class="cartao" style="flex:1 1 280px">
        <h2>${vend ? 'Imóveis dele' : 'Imóveis'}</h2>
        ${htmlImoveisDaFicha(c)}
        ${!vend && ['proposta','documentacao','fechado'].includes(c.etapa) ? '<button type="button" class="btn btn-pequeno" data-acao="comissao">+ Lançar comissão deste negócio</button>' : ''}

        <h2 style="margin-top:8px">Próximos compromissos</h2>
        ${comps.length ? comps.map(cp => { const t = TIPOS_COMP[cp.tipo] || TIPOS_COMP.outro; return `
          <button type="button" class="evento" style="border-left-color:${t.cor}" data-acao="abrir-comp" data-id="${cp.id}">
            <div class="h">${DIAS_CURTOS[new Date(cp.inicio).getDay()]} ${fmtData(cp.inicio)} · ${fmtHora(cp.inicio)}</div>
            <div class="t">${esc(t.nome)}${cp.titulo ? ' · ' + esc(cp.titulo) : ''}</div>
            ${cp.endereco ? `<div class="q">${esc(cp.endereco)}</div>` : ''}
          </button>`; }).join('') : '<div class="dim pequeno">Nada agendado.</div>'}

        <h2 style="margin-top:8px">Histórico</h2>
        <div class="nova-anot">
          <label class="campo"><span hidden>Nova anotação</span><textarea id="anot-texto" rows="2" placeholder="Ex.: ligou, quer ver o apto de novo com o marido" maxlength="2000"></textarea></label>
          <div class="linha">
            <label><span hidden>Tipo</span><select id="anot-tipo">${['nota','ligacao','visita','whatsapp','proposta'].map(t => `<option value="${t}">${TIPOS_ANOT[t]}</option>`).join('')}</select></label>
            <button type="button" class="btn btn-primario" style="flex:1" data-acao="anotar">Salvar anotação</button>
          </div>
        </div>
        <div class="historico">
          ${anot.length ? anot.map(a => `<div class="anot"><div class="quando">${new Date(a.criado_em).toLocaleDateString('pt-BR')} ${fmtHora(a.criado_em)} · ${TIPOS_ANOT[a.tipo] || a.tipo}${a.tipo !== 'etapa' ? `<button type="button" class="anot-apagar" data-acao="apagar-anot" data-id="${a.id}" aria-label="Apagar esta anotação" title="Apagar esta anotação">×</button>` : ''}</div><div class="txt">${esc(a.texto)}</div></div>`).join('') : '<div class="dim pequeno">Nenhuma anotação ainda.</div>'}
        </div>
      </section>
    </div>`;
  desenharDocumentos();
}

const telaFicha = $('#tela-cliente');
telaFicha.addEventListener('change', async e => {
  if(e.target.id !== 'ficha-etapa') return;
  const nova = e.target.value, c = ficha.c;
  // (com imóvel em negociação, a pergunta sobre os imóveis já faz as vezes desta)
  if(nova === 'perdido' && !imoveisAbertos(c).length && !(await confirmar('Marcar como perdido?', 'O cliente sai das colunas e fica no filtro "Perdidos". Dá para voltar depois.'))){
    e.target.value = c.etapa; return;
  }
  if(await mudarEtapa(c, nova)) telaCliente(c.id);
  else e.target.value = c.etapa;
});

telaFicha.addEventListener('click', async e => {
  const b = e.target.closest('[data-acao]');
  if(!b || !ficha) return;
  const c = ficha.c;
  switch(b.dataset.acao){
    case 'whats':
      abrirWhats(c, { modelo:'livre' });
      break;
    case 'agendar':
      abrirFormCompromisso({ clienteId: c.id, data: somaDias(new Date(), 1) });
      break;
    case 'editar':
      abrirFormCliente(c);
      break;
    case 'abrir-comp': {
      const cp = ficha.comps.find(x => x.id === b.dataset.id);
      if(cp) abrirFormCompromisso({ comp: cp });
      break;
    }
    case 'anotar': await comTrava(b, async () => {
      const texto = $('#anot-texto').value.trim();
      if(!texto) return avisar('Escreva a anotação.', true);
      const { data, error } = await supa.from('anotacoes').insert({ cliente_id: c.id, tipo: $('#anot-tipo').value, texto }).select('id,tipo,texto,criado_em').single();
      if(error) return erroSupa(error, 'salvar a anotação');
      ficha.anot.unshift(data);
      c.ultimo_contato = data.criado_em;
      guardarClienteLocal({ id: c.id, ultimo_contato: data.criado_em });
      desenharFicha();
    }); break;
    case 'captar':
      abrirFormImovel(null, { proprietarioId: c.id, sugestao: vendedorSemImovel(c) ? sugestaoDoCliente(c) : null });
      break;
    case 'ligar-imovel': {
      const iid = $('#ficha-imovel-add') && $('#ficha-imovel-add').value;
      if(!iid) return avisar('Escolha o imóvel na lista.', true);
      await comTrava(b, () => ligarInteresse(iid, c.id));
      break;
    }
    case 'desistiu-imovel': {
      const im = imovelPorId(b.dataset.id);
      if(im && await desistirDoImovel(c, im)) telaCliente(c.id);
      break;
    }
    case 'apagar-anot': {
      const a = ficha.anot.find(x => x.id === b.dataset.id);
      if(!a || a.tipo === 'etapa') return;
      const ok = await confirmar('Apagar esta anotação?', `"${a.texto.length > 80 ? a.texto.slice(0, 80) + '…' : a.texto}"`, { sim:'Apagar', perigo:true });
      if(!ok) return;
      const { error } = await supa.from('anotacoes').delete().eq('id', a.id);
      if(error) return erroSupa(error, 'apagar a anotação');
      ficha.anot = ficha.anot.filter(x => x.id !== a.id);
      avisar('Anotação apagada.');
      desenharFicha();
      break;
    }
    case 'cancelar-compra': {
      const im = imovelPorId(b.dataset.id);
      if(im && await cancelarCompra(c, im)) telaCliente(c.id);
      break;
    }
    case 'nova-proposta':
      if(await novaPropostaDoComprador(c)) telaCliente(c.id);
      break;
    case 'desligar-imovel':
      await desligarInteresse(b.dataset.id);
      break;
    case 'comissao':
      abrirFormComissao(null, { clienteId: c.id });
      break;
    case 'arquivar':
      arquivarNegocio(c, ficha.docs);
      break;
    case 'desarquivar': {
      const { error } = await supa.from('clientes').update({ arquivado:false }).eq('id', c.id);
      if(error) return erroSupa(error, 'reativar');
      c.arquivado = false; guardarClienteLocal(c); arquivadosCache = null;
      telaCliente(c.id);
      break;
    }
    case 'excluir': {
      const ok = await confirmar(`Excluir ${c.nome}?`, 'Apaga o cliente, o histórico e a lista de documentos dele. Se for proprietário, os imóveis dele continuam, só sem o proprietário. Não dá para desfazer.', { sim:'Excluir', perigo:true });
      if(!ok) return;
      const caminhos = ficha.docs.filter(d => d.arquivo_path).map(d => d.arquivo_path);
      if(caminhos.length){
        const { error: eArq } = await supa.storage.from(BUCKET_DOCS).remove(caminhos);
        if(eArq) return erroSupa(eArq, 'apagar os arquivos do cliente');
      }
      const { error } = await supa.from('clientes').delete().eq('id', c.id);
      if(error) return erroSupa(error, 'excluir o cliente');
      DADOS.clientes = DADOS.clientes.filter(x => x.id !== c.id);
      DADOS.docsAviso = DADOS.docsAviso.filter(d => d.cliente_id !== c.id);
      ficha = null;
      avisar('Cliente excluído.');
      location.hash = '#clientes';
      break;
    }
  }
});
