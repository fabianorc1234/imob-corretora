// Ficha do IMÓVEL (#imovel/ID): etapa, proprietário, comprador, documentos do imóvel,
// interessados e comissão. Os imóveis já estão guardados (lista pequena); aqui só
// busca os documentos deste imóvel.

let fichaImo = null; // { i, docs }

async function telaImovel(id){
  const el = $('#tela-imovel');
  if(!fichaImo || fichaImo.i.id !== id) el.innerHTML = '<div class="carregando">Carregando…</div>';
  if(!(await carregarImoveis())) return;
  const i = imovelPorId(id);
  if(!i){ fichaImo = null; el.innerHTML = '<div class="vazio">Imóvel não encontrado. <a href="#imoveis">Voltar para Imóveis</a></div>'; return; }
  const { data, error } = await supa.from('documentos')
    .select('id,cliente_id,imovel_id,grupo,nome,status,validade,validade_dias,arquivo_path,ordem,criado_em')
    .eq('imovel_id', id).order('ordem').order('criado_em');
  if(error) return erroSupa(error, 'abrir o imóvel');
  fichaImo = { i, docs: data || [] };
  desenharFichaImovel();
}

function desenharFichaImovel(){
  const el = $('#tela-imovel');
  if(!fichaImo) return;
  const i = imovelPorId(fichaImo.i.id) || fichaImo.i;
  fichaImo.i = i;
  const negocio = ETAPAS_IMO_NEGOCIO.includes(i.status);
  const dono = i.proprietario_id ? clientePorId(i.proprietario_id) : null;
  const comp = i.comprador_id ? clientePorId(i.comprador_id) : null;
  const k = (DADOS.comissoes || []).find(x => x.imovel_id === i.id && x.status !== 'recebido')
         || (DADOS.comissoes || []).find(x => x.imovel_id === i.id) || null;
  const inter = (DADOS.interessados || []).filter(x => x.imovel_id === i.id).map(x => clientePorId(x.cliente_id)).filter(Boolean);
  const dado = (rot, v) => v ? `<div class="dado"><div class="rot">${rot}</div>${esc(v)}</div>` : '';
  const desde = i.etapa_desde ? new Date(i.etapa_desde).toLocaleDateString('pt-BR') : '';

  el.innerHTML = `
    <a href="#imoveis" class="voltar">← Imóveis</a>
    <div class="ficha-cab">
      <div class="ficha-nome">
        <div class="imo-capa-ficha">${i.foto_path ? `<img src="${esc(fotoUrl(i.foto_path))}" alt="">` : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>'}</div>
        <div><h1>${esc(i.titulo)}</h1>
          <div class="tags">
            ${i.codigo ? `<span class="tag">Cód. ${esc(i.codigo)}</span>` : ''}
            <label><span hidden>Etapa</span><select class="select-etapa" id="imo-ficha-etapa">
              ${Object.entries(STATUS_IMOVEL).map(([id, st]) => `<option value="${id}" ${id === i.status ? 'selected' : ''}>Etapa: ${st.nome}</option>`).join('')}
            </select></label>
          </div>
        </div>
      </div>
      <div class="acoes" style="display:flex;gap:8px;flex-wrap:wrap">
        ${i.link_anuncio ? `<a class="btn btn-whats" href="${esc(i.link_anuncio)}" target="_blank" rel="noopener">Ver anúncio ↗</a>` : ''}
        <button type="button" class="btn" data-imof="editar">Editar</button>
      </div>
    </div>

    <div class="ficha-grade">
      <section class="cartao" style="flex:1 1 250px">
        <h2>Dados</h2>
        ${dado('Valor', i.valor ? fmtDinheiro(i.valor) : '')}${dado('Bairro', i.bairro)}${dado('Endereço', i.endereco)}
        ${dado('Características', resumoImovel(i))}${dado('Nesta etapa desde', desde)}
        ${i.observacoes ? dado('Observações', i.observacoes) : ''}

        <h2 style="margin-top:6px">Proprietário</h2>
        ${dono ? `<div><a href="#cliente/${dono.id}"><strong>${esc(dono.nome)}</strong></a>${dono.telefone ? `<div class="dim pequeno">${esc(dono.telefone)}</div>` : ''}</div>
          ${dono.telefone ? `<div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn btn-whats btn-pequeno" data-imof="whats-dono">WhatsApp</button>
            <a class="btn btn-pequeno" href="tel:${esc(dono.telefone.replace(/[^\d+]/g, ''))}">Ligar</a></div>` : ''}`
          : '<div class="dim pequeno">Sem proprietário cadastrado. Use "Editar".</div>'}

        ${negocio ? `<h2 style="margin-top:6px">Comprador</h2>
          <div>${comp ? `<a href="#cliente/${comp.id}"><strong>${esc(comp.nome)}</strong></a> <span class="tag">${esc(nomeEtapa(comp.etapa))}</span>` : '<strong>Outro corretor</strong> <span class="dim pequeno">(comprador não é seu cliente)</span>'}</div>
          ${i.status !== 'vendido' ? '<button type="button" class="btn btn-pequeno" data-imof="trocar-comprador">Trocar comprador</button>' : ''}` : ''}

        ${k ? `<h2 style="margin-top:6px">Comissão</h2>
          <button type="button" class="linha-item" style="text-align:left;width:100%;border:1px solid var(--borda);background:#fff;cursor:pointer" data-imof="comissao">
            <div class="info"><div class="titulo">${fmtDinheiro(k.valor_comissao) || 'Falta o valor'} · ${PAPEIS[k.papel] || ''}</div>
            <div class="det">${(STATUS_COM[k.status] || {}).nome || ''}${k.valor_venda ? ' · venda ' + fmtDinheiro(k.valor_venda) : ''}</div></div></button>` : ''}
      </section>

      <section class="cartao" style="flex:2 1 380px" id="imovel-docs"></section>

      <section class="cartao" style="flex:1 1 260px">
        <h2>Interessados</h2>
        ${inter.length ? inter.map(c => `<div class="linha-item"><div class="info"><a href="#cliente/${c.id}">${esc(c.nome)}</a><div class="det">${esc(nomeEtapa(c.etapa))}</div></div></div>`).join('')
          : '<div class="dim pequeno">Ninguém ligado a este imóvel ainda.</div>'}
        <button type="button" class="btn btn-pequeno" data-imof="interessados">${inter.length ? 'Gerenciar interessados' : '+ Interessado'}</button>
      </section>
    </div>`;
  desenharDocumentos();
}

const telaFichaImo = $('#tela-imovel');
telaFichaImo.addEventListener('change', async e => {
  if(e.target.id !== 'imo-ficha-etapa' || !fichaImo) return;
  const i = fichaImo.i, nova = e.target.value;
  if(await mudarEtapaImovel(i, nova)) telaImovel(i.id);
  else e.target.value = i.status;
});

telaFichaImo.addEventListener('click', async e => {
  const b = e.target.closest('[data-imof]');
  if(!b || !fichaImo) return;
  const i = fichaImo.i;
  switch(b.dataset.imof){
    case 'editar': abrirFormImovel(i); break;
    case 'interessados': abrirInteressados(i); break;
    case 'whats-dono': { const d = clientePorId(i.proprietario_id); if(d) abrirWhats(d, { modelo:'livre' }); break; }
    case 'comissao': {
      const k = (DADOS.comissoes || []).find(x => x.imovel_id === i.id && x.status !== 'recebido') || (DADOS.comissoes || []).find(x => x.imovel_id === i.id);
      if(k) abrirFormComissao(k);
      break;
    }
    case 'trocar-comprador': {
      const antes = i.comprador_id ? clientePorId(i.comprador_id) : null;
      const v = await escolherComprador(i);
      if(v === null) return;
      const novoId = v === 'fora' ? null : v;
      if(novoId === i.comprador_id) return;
      const { data, error } = await supa.from('imoveis').update({ comprador_id: novoId }).eq('id', i.id).select(COLS_IMOVEL).single();
      if(error) return erroSupa(error, 'trocar o comprador');
      Object.assign(i, data);
      const novo = novoId ? clientePorId(novoId) : null;
      if(antes) await registrarDesistencia(antes, i);
      if(novo) await supa.from('anotacoes').insert({ cliente_id: novo.id, tipo:'etapa', texto:`Proposta no imóvel "${nomeImovelLongo(i)}"` });
      // Etapa de cada comprador = a do imóvel mais adiantado dele em andamento
      if(novo){ await acertarEtapaDoComprador(novo); await garantirChecklist(novo); }
      if(antes) await acertarEtapaDoComprador(antes);
      await garantirComissaoPrevista({ imovel: i, comprador: novo });
      desenharFichaImovel();
      break;
    }
  }
});
