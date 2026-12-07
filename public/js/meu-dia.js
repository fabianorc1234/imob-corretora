// Tela "Meu dia": compromissos, avisos, lembretes de WhatsApp e resumo dos negócios

let mdComps = []; // compromissos de hoje e amanhã

async function telaMeuDia(){
  const el = $('#tela-meu-dia');
  const hoje = inicioDoDia();
  mdComps = await carregarCompromissos(hoje, somaDias(hoje, 2));
  desenharMeuDia();
}

function desenharMeuDia(){
  const el = $('#tela-meu-dia');
  const hoje = inicioDoDia(), amanha = somaDias(hoje, 1);
  const ativos = DADOS.clientes.filter(c => ETAPAS_ATIVAS.includes(c.etapa));
  const idsAtivos = new Set(DADOS.clientes.map(c => c.id));
  const compsHoje = mdComps.filter(c => mesmoDia(new Date(c.inicio), hoje));
  const compsAmanha = mdComps.filter(c => mesmoDia(new Date(c.inicio), amanha));
  const pendentes = docsQueContam().filter(d => d.status === 'pendente' && (d.imovel_id || idsAtivos.has(d.cliente_id)));
  const semContato = ativos.filter(c => semContatoHa(c) >= DIAS_SEM_CONTATO);
  const negociando = DADOS.clientes.filter(c => c.tipo !== 'vendedor' && ['visitando','proposta','documentacao'].includes(c.etapa));
  const h = new Date().getHours();
  const saud = h < 12 ? 'Bom dia!' : h < 18 ? 'Boa tarde!' : 'Boa noite!';
  const abertosHoje = compsHoje.filter(c => !c.concluido).length;

  // ---- avisos de documentos ----
  const docsAlerta = docsQueContam()
    .map(d => { const im = d.imovel_id ? imovelPorId(d.imovel_id) : null; const c = d.cliente_id ? clientePorId(d.cliente_id) : null;
      return { d, s: situacaoDoc(d), nome: im ? im.titulo : (c ? c.nome : ''), link: im ? `#imovel/${im.id}` : (c ? `#cliente/${c.id}` : '') }; })
    .filter(x => x.s.alerta && x.link)
    .sort((a, b) => a.s.dias - b.s.dias)
    .slice(0, 6);

  // ---- comissões que podem ser esquecidas ----
  const hojeISO = dataISO(hoje);
  const comIds = new Set((DADOS.comissoes || []).map(k => k.cliente_id));
  const comImoIds = new Set((DADOS.comissoes || []).map(k => k.imovel_id).filter(Boolean));
  const fechadosSemCom = DADOS.clientes.filter(c => c.tipo !== 'vendedor' && c.etapa === 'fechado' && !comIds.has(c.id));
  // (comprador pode ter comprado mais de um: só conta comissão dele lançada sem imóvel)
  const comSemImoIds = new Set((DADOS.comissoes || []).filter(k => !k.imovel_id).map(k => k.cliente_id));
  const vendidosSemCom = (DADOS.imoveis || []).filter(i => i.status === 'vendido' && !comImoIds.has(i.id) && !(i.comprador_id && comSemImoIds.has(i.comprador_id)));
  const comAtrasadas = (DADOS.comissoes || []).filter(k => k.status === 'a_receber' && k.data_prevista && k.data_prevista < hojeISO);
  const temAtencao = docsAlerta.length || fechadosSemCom.length || vendidosSemCom.length || comAtrasadas.length;

  // ---- lembretes de WhatsApp ----
  const lembretes = [];
  compsAmanha.filter(cp => cp.cliente_id && !cp.concluido).forEach(cp => {
    const c = clientePorId(cp.cliente_id); if(!c) return;
    lembretes.push({ tipo:'amanha', c, cp, feito: !!cp.lembrete_enviado_em, quando: cp.lembrete_enviado_em });
  });
  DADOS.clientes.filter(c => ['visitando','proposta','documentacao'].includes(c.etapa)).forEach(c => {
    const docs = docsPendentesDoCliente(c.id);
    if(!docs.length) return;
    const hojeEnv = lembreteEnviado(c.id, 'docs', 1);
    if(hojeEnv) lembretes.push({ tipo:'docs', c, docs, feito:true, quando: hojeEnv.criado_em });
    else if(!lembreteEnviado(c.id, 'docs', 3)) lembretes.push({ tipo:'docs', c, docs, feito:false });
  });
  ativos.forEach(c => {
    const hojeEnv = lembreteEnviado(c.id, 'contato', 1);
    if(hojeEnv) lembretes.push({ tipo:'contato', c, feito:true, quando: hojeEnv.criado_em });
    else if(semContatoHa(c) >= DIAS_SEM_CONTATO && !lembreteEnviado(c.id, 'contato', DIAS_SEM_CONTATO)) lembretes.push({ tipo:'contato', c, feito:false });
  });
  lembretes.sort((a, b) => a.feito - b.feito);
  const feitos = lembretes.filter(l => l.feito).length;

  const ROT = {
    amanha: { tag:'tag-verde', txt:'COMPROMISSO AMANHÃ', btn:'Enviar lembrete' },
    docs:   { tag:'tag-ambar', txt:'DOCUMENTOS',         btn:'Cobrar documentos' },
    contato:{ tag:'tag-vermelho', txt:'SEM CONTATO',      btn:'Retomar contato' }
  };
  const detLembrete = l => l.tipo === 'amanha'
    ? `${DIAS_CURTOS[new Date(l.cp.inicio).getDay()]} ${fmtHora(l.cp.inicio)} · ${esc(l.cp.titulo || TIPOS_COMP[l.cp.tipo].nome)}`
    : l.tipo === 'docs' ? `falta${l.docs.length > 1 ? 'm' : ''}: ${esc(l.docs.map(d => d.nome).join(', '))}`
    : (l.feito ? 'mensagem enviada' : `${semContatoHa(l.c)} dias sem conversar`);

  el.innerHTML = `
    <div class="cab-tela">
      <div><div class="dim">${esc(fmtDataLonga(hoje))}</div>
      <h1>${saud} ${abertosHoje ? `Você tem ${abertosHoje} compromisso${abertosHoje > 1 ? 's' : ''} hoje.` : 'Nenhum compromisso hoje.'}</h1></div>
      <div class="acoes">
        <button type="button" class="btn" data-acao="novo-cliente">+ Novo cliente</button>
        <button type="button" class="btn btn-primario" data-acao="novo-comp">+ Agendar</button>
      </div>
    </div>

    <div class="kpis">
      <a class="kpi" href="#agenda"><div class="kpi-rot">Compromissos hoje</div><div class="kpi-num">${compsHoje.length}</div></a>
      <a class="kpi" href="#clientes"><div class="kpi-rot">Documentos pendentes</div><div class="kpi-num" style="color:var(--ambar)">${pendentes.length}</div></a>
      <a class="kpi" href="#clientes/semcontato"><div class="kpi-rot">Sem contato há +${DIAS_SEM_CONTATO} dias</div><div class="kpi-num" style="color:var(--vermelho)">${semContato.length}</div></a>
      <a class="kpi" href="#clientes"><div class="kpi-rot">Em negociação</div><div class="kpi-num" style="color:var(--verde)">${negociando.length}</div></a>
    </div>

    <div class="colunas-dia">
      <section class="cartao" style="flex:3 1 420px">
        <h2>Agenda de hoje</h2>
        ${compsHoje.length ? compsHoje.map(cp => {
          const c = cp.cliente_id ? clientePorId(cp.cliente_id) : null;
          const t = TIPOS_COMP[cp.tipo] || TIPOS_COMP.outro;
          return `<div class="linha-item ${cp.concluido ? 'feito' : ''}">
            <div class="hora">${fmtHora(cp.inicio)}</div>
            <div class="info">
              <div class="titulo"><span class="tag ${t.tag}">${esc(t.nome)}</span> ${esc(cp.titulo)}</div>
              <div class="det">${c ? `<a href="#cliente/${c.id}">${esc(c.nome)}</a>` : ''}${c && cp.endereco ? ' · ' : ''}${esc(cp.endereco)}</div>
            </div>
            ${cp.concluido ? '<span class="dim pequeno">Concluído ✓</span>'
              : `<div style="display:flex;gap:6px;flex-wrap:wrap">${c && c.telefone ? `<button type="button" class="btn btn-whats btn-pequeno" data-acao="confirmar" data-id="${cp.id}">Confirmar no WhatsApp</button>` : ''}
                 <button type="button" class="btn btn-pequeno" data-acao="editar-comp" data-id="${cp.id}">Abrir</button></div>`}
          </div>`;
        }).join('') : '<div class="vazio">Nada marcado para hoje.</div>'}
      </section>

      <section class="cartao" style="flex:2 1 300px">
        <h2>Precisa de atenção</h2>
        ${comAtrasadas.map(k => { const c = k.cliente_id ? clientePorId(k.cliente_id) : null; return `
          <div class="alerta alerta-vermelho">
            <div><small>COMISSÃO ATRASADA</small>${fmtDinheiro(k.valor_comissao)}${c ? ' · ' + esc(c.nome) : ''} — previsto ${deISO(k.data_prevista).toLocaleDateString('pt-BR')}</div>
            <button type="button" class="btn btn-pequeno" data-acao="com-recebida" data-id="${k.id}">Recebida</button>
          </div>`; }).join('')}
        ${fechadosSemCom.map(c => `
          <div class="alerta alerta-ambar">
            <div><small>VENDA FECHADA SEM COMISSÃO</small>${esc(c.nome)}</div>
            <button type="button" class="btn btn-pequeno" data-acao="com-lancar" data-id="${c.id}">Lançar</button>
          </div>`).join('')}
        ${vendidosSemCom.map(i => `
          <div class="alerta alerta-ambar">
            <div><small>IMÓVEL VENDIDO SEM COMISSÃO</small><a href="#imovel/${i.id}">${esc(i.titulo)}</a></div>
            <button type="button" class="btn btn-pequeno" data-acao="com-lancar-imo" data-id="${i.id}">Lançar</button>
          </div>`).join('')}
        ${docsAlerta.length ? docsAlerta.map(x => `
          <a class="alerta alerta-${x.s.dias < 0 ? 'vermelho' : 'ambar'}" href="${x.link}">
            <div><small>${x.s.dias < 0 ? 'DOCUMENTO VENCIDO' : 'DOCUMENTO VENCENDO'}</small>${esc(x.d.nome)} · ${esc(x.nome)}</div>
            <span class="tag ${x.s.cls}">${esc(x.s.txt)}</span>
          </a>`).join('') : (temAtencao ? '' : '<div class="vazio">Tudo em dia. 👍</div>')}
      </section>
    </div>

    <section class="cartao" style="display:flex;flex-direction:column;gap:10px;margin-bottom:20px">
      <div style="display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:8px">
        <h2>Lembretes para enviar hoje</h2>
        <span class="dim pequeno">${lembretes.length ? `${feitos} de ${lembretes.length} enviados · ` : ''}o WhatsApp abre com a mensagem pronta</span>
      </div>
      ${lembretes.length ? lembretes.map((l, i) => `
        <div class="linha-item ${l.feito ? 'feito' : ''}">
          <span class="tag ${l.feito ? '' : ROT[l.tipo].tag}">${ROT[l.tipo].txt}</span>
          <div class="info"><a href="#cliente/${l.c.id}"><strong>${esc(l.c.nome)}</strong></a> · <span class="det">${detLembrete(l)}</span></div>
          ${l.feito ? `<span class="pequeno" style="color:var(--verde);font-weight:600">Enviado${l.quando ? ' às ' + fmtHora(l.quando) : ''} ✓</span>`
            : `<button type="button" class="btn btn-primario btn-pequeno" data-acao="lembrete" data-i="${i}">${ROT[l.tipo].btn}</button>`}
        </div>`).join('') : '<div class="vazio">Nenhum lembrete para hoje.</div>'}
    </section>

    <section class="cartao">
      <div style="display:flex;justify-content:space-between;align-items:center"><h2>Negócios em andamento</h2></div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:4px"><strong class="pequeno">Compradores</strong><a href="#clientes" class="pequeno">Abrir etapas →</a></div>
      <div class="funil-mini">
        ${ETAPAS.filter(e => e.id !== 'perdido').map(e => `<a href="#clientes"><div class="dim pequeno">${e.nome}</div><div class="n">${DADOS.clientes.filter(c => c.tipo !== 'vendedor' && c.etapa === e.id).length}</div></a>`).join('')}
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px"><strong class="pequeno">Imóveis (captações)</strong><a href="#imoveis" class="pequeno">Abrir etapas →</a></div>
      <div class="funil-mini">
        ${Object.entries(STATUS_IMOVEL).filter(([id]) => id !== 'suspenso').map(([id, st]) => `<a href="#imoveis"><div class="dim pequeno">${st.nome}</div><div class="n">${(DADOS.imoveis || []).filter(i => i.status === id).length}</div></a>`).join('')}
      </div>
    </section>`;

  el._lembretes = lembretes;
}

$('#tela-meu-dia').addEventListener('click', e => {
  const b = e.target.closest('[data-acao]');
  if(!b) return;
  const el = $('#tela-meu-dia');
  const acao = b.dataset.acao;
  if(acao === 'novo-cliente') return abrirFormCliente();
  if(acao === 'com-recebida'){ const k = (DADOS.comissoes || []).find(x => x.id === b.dataset.id); if(k) marcarComissaoRecebida(k); return; }
  if(acao === 'com-lancar') return abrirFormComissao(null, { clienteId: b.dataset.id, fechamento: true });
  if(acao === 'com-lancar-imo'){ const im = imovelPorId(b.dataset.id); if(im) garantirComissaoPrevista({ imovel: im, comprador: im.comprador_id ? clientePorId(im.comprador_id) : null }).then(k => k && abrirFormComissao(k, { fechamento:true })); return; }
  if(acao === 'novo-comp') return abrirFormCompromisso({ data: new Date() });
  if(acao === 'editar-comp'){ const cp = mdComps.find(x => x.id === b.dataset.id); if(cp) abrirFormCompromisso({ comp: cp }); return; }
  if(acao === 'confirmar'){
    const cp = mdComps.find(x => x.id === b.dataset.id); if(!cp) return;
    const c = clientePorId(cp.cliente_id); if(!c) return;
    abrirWhats(c, { modelo:'confirmar_hoje', comp:cp, registro:`Confirmação do compromisso de hoje às ${fmtHora(cp.inicio)}` });
    return;
  }
  if(acao === 'lembrete'){
    const l = (el._lembretes || [])[Number(b.dataset.i)]; if(!l) return;
    let p;
    if(l.tipo === 'amanha') p = abrirWhats(l.c, { modelo:'lembrete_amanha', comp:l.cp, registro:`Lembrete do compromisso de amanhã às ${fmtHora(l.cp.inicio)}` });
    else if(l.tipo === 'docs') p = abrirWhats(l.c, { modelo:'cobrar_docs', docs:l.docs, lembrete:'docs', registro:`Cobrou documentos: ${l.docs.map(d => d.nome).join(', ')}` });
    else p = abrirWhats(l.c, { modelo:'retomar', lembrete:'contato', registro:'Mensagem para retomar o contato' });
    Promise.resolve(p).then(ok => { if(ok) desenharMeuDia(); });
  }
});
