// Agenda: semana de segunda a domingo + janela de compromisso (novo / editar)

let agInicio = segundaDaSemana(new Date());
let agComps = [];

function segundaDaSemana(d){
  const x = inicioDoDia(d);
  const dia = x.getDay(); // 0 = domingo
  return somaDias(x, dia === 0 ? -6 : 1 - dia);
}

async function telaAgenda(){
  agComps = await carregarCompromissos(agInicio, somaDias(agInicio, 7));
  desenharAgenda();
}

function desenharAgenda(){
  const el = $('#tela-agenda');
  const hoje = inicioDoDia();
  const fim = somaDias(agInicio, 6);
  const periodo = agInicio.getMonth() === fim.getMonth()
    ? `${agInicio.getDate()} a ${fim.getDate()} de ${MESES[fim.getMonth()]}`
    : `${agInicio.getDate()} de ${MESES[agInicio.getMonth()].slice(0,3)} a ${fim.getDate()} de ${MESES[fim.getMonth()].slice(0,3)}`;

  const dias = [...Array(7)].map((_, i) => somaDias(agInicio, i));
  el.innerHTML = `
    <div class="cab-tela">
      <div><h1>Agenda</h1><div class="dim">Semana de ${periodo}</div></div>
      <div class="acoes"><button type="button" class="btn btn-primario" data-ag="novo">+ Novo compromisso</button></div>
    </div>
    <div class="filtros" style="justify-content:space-between">
      <div class="agenda-nav">
        <button type="button" class="btn" data-ag="anterior" aria-label="Semana anterior">←</button>
        <button type="button" class="btn" data-ag="hoje">Hoje</button>
        <button type="button" class="btn" data-ag="proxima" aria-label="Próxima semana">→</button>
      </div>
      <div class="legenda">${Object.values(TIPOS_COMP).filter(t => t.nome !== 'Outro').map(t => `<span><i style="background:${t.cor}"></i>${t.nome}</span>`).join('')}</div>
    </div>
    <div class="semana"><div class="semana-dias">
      ${dias.map(d => {
        const doDia = agComps.filter(cp => mesmoDia(new Date(cp.inicio), d));
        const ehHoje = mesmoDia(d, hoje);
        return `<section class="dia ${ehHoje ? 'hoje' : ''} ${!doDia.length && !ehHoje ? 'vazio-cel' : ''}">
          <h2>${DIAS_CURTOS[d.getDay()]} ${d.getDate()}${ehHoje ? ' · hoje' : ''}</h2>
          ${doDia.map(cp => {
            const t = TIPOS_COMP[cp.tipo] || TIPOS_COMP.outro;
            const c = cp.cliente_id ? clientePorId(cp.cliente_id) : null;
            return `<button type="button" class="evento ${cp.concluido ? 'concluido' : ''}" style="border-left-color:${t.cor}" data-ag="abrir" data-id="${cp.id}">
              <div class="h">${fmtHora(cp.inicio)}${cp.concluido ? ' · ✓' : ''}</div>
              <div class="t">${esc(cp.titulo || t.nome)}</div>
              ${c ? `<div class="q">${esc(c.nome)}</div>` : ''}
            </button>`;
          }).join('')}
          <button type="button" class="add-dia" data-ag="novo-dia" data-dia="${dataISO(d)}">+ adicionar</button>
        </section>`;
      }).join('')}
    </div></div>`;
}

$('#tela-agenda').addEventListener('click', e => {
  const b = e.target.closest('[data-ag]'); if(!b) return;
  switch(b.dataset.ag){
    case 'anterior': agInicio = somaDias(agInicio, -7); telaAgenda(); break;
    case 'proxima':  agInicio = somaDias(agInicio, 7);  telaAgenda(); break;
    case 'hoje':     agInicio = segundaDaSemana(new Date()); telaAgenda(); break;
    case 'novo':     abrirFormCompromisso({ data: new Date() }); break;
    case 'novo-dia': abrirFormCompromisso({ data: deISO(b.dataset.dia) }); break;
    case 'abrir': { const cp = agComps.find(x => x.id === b.dataset.id); if(cp) abrirFormCompromisso({ comp: cp }); break; }
  }
});

// ---------- janela de compromisso ----------
let compEditando = null;
$('#comp-tipo').innerHTML = Object.entries(TIPOS_COMP).map(([id, t]) => `<option value="${id}">${t.nome}</option>`).join('');

function abrirFormCompromisso({ comp = null, clienteId = null, data = null } = {}){
  compEditando = comp;
  const idCliente = comp ? comp.cliente_id : clienteId;
  const lista = DADOS.clientes.filter(c => c.etapa !== 'perdido').sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  if(idCliente && !lista.find(c => c.id === idCliente)){ const c = clientePorId(idCliente) || (ficha && ficha.c.id === idCliente ? ficha.c : null); if(c) lista.unshift(c); }
  $('#comp-cliente').innerHTML = '<option value="">— Sem cliente —</option>' + lista.map(c => `<option value="${c.id}">${esc(c.nome)}</option>`).join('');
  $('#comp-cliente').value = idCliente || '';

  $('#t-comp').textContent = comp ? 'Compromisso' : 'Novo compromisso';
  $('#comp-tipo').value = comp ? comp.tipo : 'visita';
  const quando = comp ? new Date(comp.inicio) : null;
  $('#comp-data').value = dataISO(quando || data || new Date());
  $('#comp-hora').value = quando ? fmtHora(quando) : '10:00';
  $('#comp-titulo').value = comp ? comp.titulo : '';
  $('#comp-endereco').value = comp ? comp.endereco : '';
  $('#comp-obs').value = comp ? comp.observacao : '';
  $('#comp-concluido').checked = comp ? comp.concluido : false;
  $('#btn-excluir-comp').hidden = !comp;
  abrirModal('modal-compromisso');
}

$('#btn-salvar-comp').addEventListener('click', () => comTrava($('#btn-salvar-comp'), async () => {
  const dia = $('#comp-data').value, hora = $('#comp-hora').value;
  if(!dia || !hora) return avisar('Preencha o dia e a hora.', true);
  const [a, m, d] = dia.split('-').map(Number), [hh, mm] = hora.split(':').map(Number);
  const inicio = new Date(a, m - 1, d, hh, mm);
  const dados = {
    tipo: $('#comp-tipo').value,
    cliente_id: $('#comp-cliente').value || null,
    inicio: inicio.toISOString(),
    titulo: $('#comp-titulo').value.trim(),
    endereco: $('#comp-endereco').value.trim(),
    observacao: $('#comp-obs').value.trim(),
    concluido: $('#comp-concluido').checked
  };
  // Mudou dia/hora: o lembrete precisa ser enviado de novo
  if(compEditando && new Date(compEditando.inicio).getTime() !== inicio.getTime()) dados.lembrete_enviado_em = null;
  const req = compEditando
    ? supa.from('compromissos').update(dados).eq('id', compEditando.id)
    : supa.from('compromissos').insert(dados);
  const { error } = await req;
  if(error) return erroSupa(error, 'salvar o compromisso');
  fecharModal('modal-compromisso');
  avisar('Compromisso salvo.');
  mostrarTelaAtual();
}));

$('#btn-excluir-comp').addEventListener('click', async () => {
  if(!compEditando) return;
  const ok = await confirmar('Excluir este compromisso?', '', { sim:'Excluir', perigo:true });
  if(!ok) return;
  const { error } = await supa.from('compromissos').delete().eq('id', compEditando.id);
  if(error) return erroSupa(error, 'excluir o compromisso');
  fecharModal('modal-compromisso');
  mostrarTelaAtual();
});
