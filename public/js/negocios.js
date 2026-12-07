// Negócios: o IMÓVEL tem o funil de venda; o COMPRADOR acompanha.
// Desde 07/12/2026 um comprador pode negociar VÁRIOS imóveis ao mesmo tempo.
// Etapa do comprador = a do imóvel mais adiantado que ainda está em andamento:
//   algum em Documentação → Documentação · algum em Proposta → Proposta
//   nada em andamento e comprou algum → Fechado · nada → pergunta Visitando/Perdido
// Comprador desiste (Novo/Visitando/Perdido) → todos os imóveis dele em andamento voltam p/ Disponível.

const ETAPA_CLI_PARA_IMO = { proposta:'proposta', documentacao:'documentacao', fechado:'vendido' };
const ETAPA_IMO_PARA_CLI = { proposta:'proposta', documentacao:'documentacao', vendido:'fechado' };
const ETAPAS_IMO_ABERTAS = ['proposta','documentacao'];
const imoveisAbertos   = c => (DADOS.imoveis || []).filter(i => i.comprador_id === c.id && ETAPAS_IMO_ABERTAS.includes(i.status));
const imoveisComprados = c => (DADOS.imoveis || []).filter(i => i.comprador_id === c.id && i.status === 'vendido');
const nomeImovelLongo = i => `${i.titulo}${i.bairro ? ' · ' + i.bairro : ''}${i.valor ? ' · ' + fmtDinheiro(i.valor) : ''}`;

// ---------- janela "escolha um" ----------
let _escolherResolver = null;
function escolher(titulo, texto, opcoes, { sim = 'Confirmar', valor = '' } = {}){
  return new Promise(resolve => {
    $('#esc-titulo').textContent = titulo;
    $('#esc-texto').textContent = texto;
    $('#esc-lista').innerHTML = opcoes.map(o => o.grupo
      ? `<optgroup label="${esc(o.grupo)}">${o.itens.map(x => `<option value="${x.v}">${esc(x.t)}</option>`).join('')}</optgroup>`
      : `<option value="${o.v}">${esc(o.t)}</option>`).join('');
    if(valor) $('#esc-lista').value = valor;
    $('#esc-sim').textContent = sim;
    _escolherResolver = resolve;
    abrirModal('modal-escolher');
  });
}
$('#esc-sim').addEventListener('click', () => {
  const r = _escolherResolver; _escolherResolver = null;
  const v = $('#esc-lista').value;
  fecharModal('modal-escolher');
  if(r) r(v);
});

// Comprador vai para Proposta: em qual imóvel? (id do imóvel | 'fora' | null = cancelou)
async function escolherImovelDoComprador(c, { semFora = false } = {}){
  const disp = (DADOS.imoveis || []).filter(i => i.status === 'disponivel');
  if(!disp.length){ if(semFora){ avisar('Não há imóvel seu disponível para essa proposta.', true); return null; } return 'fora'; }
  const interesse = new Set((DADOS.interessados || []).filter(x => x.cliente_id === c.id).map(x => x.imovel_id));
  const nome = nomeImovelLongo;
  const deInteresse = disp.filter(i => interesse.has(i.id)), outros = disp.filter(i => !interesse.has(i.id));
  const opcoes = [];
  if(deInteresse.length) opcoes.push({ grupo:'De interesse dele', itens: deInteresse.map(i => ({ v:i.id, t:nome(i) })) });
  if(outros.length) opcoes.push({ grupo: deInteresse.length ? 'Outros imóveis seus' : 'Seus imóveis disponíveis', itens: outros.map(i => ({ v:i.id, t:nome(i) })) });
  if(!semFora) opcoes.push({ grupo:'Fora da sua lista', itens:[{ v:'fora', t:'Imóvel de fora (outra imobiliária ou corretor)' }] });
  return escolher(`${primeiroNome(c.nome)} está fazendo proposta em qual imóvel?`,
    'Se for um imóvel seu, ele vai junto para a mesma etapa.', opcoes,
    { sim:'Confirmar', valor: deInteresse.length ? deInteresse[0].id : (outros[0] ? outros[0].id : 'fora') });
}

// Imóvel vai para Proposta: quem é o comprador? (id do cliente | 'fora' | null = cancelou)
async function escolherComprador(im){
  const ativos = DADOS.clientes.filter(c => c.tipo !== 'vendedor' && c.etapa !== 'perdido' && !c.arquivado)
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const interesse = new Set((DADOS.interessados || []).filter(x => x.imovel_id === im.id).map(x => x.cliente_id));
  const deInteresse = ativos.filter(c => interesse.has(c.id)), outros = ativos.filter(c => !interesse.has(c.id));
  const opcoes = [];
  const rot = c => { const n = imoveisAbertos(c).filter(i => i.id !== im.id).length; return c.nome + (n ? ` (já negocia ${n} imóve${n > 1 ? 'is' : 'l'})` : ''); };
  if(deInteresse.length) opcoes.push({ grupo:'Interessados neste imóvel', itens: deInteresse.map(c => ({ v:c.id, t:rot(c) })) });
  if(outros.length) opcoes.push({ grupo: deInteresse.length ? 'Outros compradores' : 'Seus compradores', itens: outros.map(c => ({ v:c.id, t:rot(c) })) });
  opcoes.push({ grupo:'Não é seu cliente', itens:[{ v:'fora', t:'Outro corretor / comprador de fora' }] });
  return escolher(`Quem está comprando "${im.titulo}"?`,
    'Se for um cliente seu, ele vai junto para a mesma etapa e a comissão fica "captou e vendeu".', opcoes,
    { sim:'Confirmar', valor: deInteresse.length ? deInteresse[0].id : 'fora' });
}

// ---------- muda a etapa do IMÓVEL e leva junto comprador, documentos e comissão ----------
// comprador: undefined = perguntar se precisar · null = outro corretor · cliente = esse comprador
// deComprador: a mudança veio do comprador (ele mesmo acerta a etapa dele depois)
async function mudarEtapaImovel(im, nova, { comprador, deComprador = false } = {}){
  const antes = im.status;
  const entrando = ETAPAS_IMO_NEGOCIO.includes(nova);
  let compradorId = entrando ? im.comprador_id : null;
  if(entrando){
    if(comprador !== undefined) compradorId = comprador ? comprador.id : null;
    else if(!ETAPAS_IMO_NEGOCIO.includes(antes)){
      const v = await escolherComprador(im);
      if(v === null) return false; // fechou a janela: nada muda
      compradorId = v === 'fora' ? null : v;
    }
  }
  if(antes === nova && compradorId === im.comprador_id) return true;
  const compradorAntes = im.comprador_id ? clientePorId(im.comprador_id) : null;

  const { data, error } = await supa.from('imoveis').update({ status: nova, comprador_id: compradorId }).eq('id', im.id).select(COLS_IMOVEL).single();
  if(error){ erroSupa(error, 'mudar a etapa do imóvel'); return false; }
  Object.assign(im, data);
  const ii = (DADOS.imoveis || []).findIndex(x => x.id === im.id);
  if(ii >= 0 && DADOS.imoveis[ii] !== im) Object.assign(DADOS.imoveis[ii], data);
  imoveisMudouAqui();
  const comp = compradorId ? clientePorId(compradorId) : null;
  if(antes !== nova){
    avisar(`"${im.titulo}" foi para "${STATUS_IMOVEL[nova].nome}".`);
    if(im.proprietario_id) supa.from('anotacoes').insert({ cliente_id: im.proprietario_id, tipo:'etapa',
      texto:`Imóvel "${im.titulo}": ${(STATUS_IMOVEL[antes] || {}).nome || antes} → ${STATUS_IMOVEL[nova].nome}${comp ? ' (comprador: ' + comp.nome + ')' : (entrando ? ' (outro corretor)' : '')}` }).then(() => {});
  }

  // Comprador que saiu deste imóvel: fica registrado no histórico dele
  if(compradorAntes && compradorAntes.id !== compradorId) await registrarDesistencia(compradorAntes, im, antes === 'vendido');
  // Comprador novo neste imóvel: fica registrado também
  if(comp && (!compradorAntes || compradorAntes.id !== comp.id))
    await supa.from('anotacoes').insert({ cliente_id: comp.id, tipo:'etapa', texto:`Proposta no imóvel "${nomeImovelLongo(im)}"` });

  if(entrando) await garantirChecklistImovel(im);
  if(antes === 'vendido' && nova !== 'vendido') await comissaoDaVendaDesfeita(im, nova);
  await aoMudarNegocio({ imovel: im, comprador: comp, etapa: nova });

  // Comprador(es) dela acompanham: etapa = a do imóvel mais adiantado em andamento
  if(!deComprador){
    if(comp) await acertarEtapaDoComprador(comp);
    if(compradorAntes && compradorAntes.id !== compradorId) await acertarEtapaDoComprador(compradorAntes);
  }
  return true;
}

async function registrarDesistencia(c, im, compraCancelada = false){
  await supa.from('anotacoes').insert({ cliente_id: c.id, tipo:'etapa',
    texto: compraCancelada ? `Compra cancelada: imóvel "${nomeImovelLongo(im)}"` : `Desistiu do imóvel "${nomeImovelLongo(im)}"` });
}

// Imóvel saiu de Vendido: e a comissão que já estava "A receber"?
//  - voltou para Proposta/Documentação → pergunta se volta para "Previsto"
//  - voltou para Disponível/Suspenso   → pergunta se apaga
//  - já "Recebida" → nunca mexe, só avisa
async function comissaoDaVendaDesfeita(im, nova){
  const ks = (DADOS.comissoes || []).filter(k => k.imovel_id === im.id && k.status !== 'previsto');
  for(const k of ks){
    const valor = fmtDinheiro(k.valor_comissao) || 'sem valor';
    if(k.status === 'recebido'){ avisar(`A comissão desta venda (${valor}) já está como Recebida e foi mantida.`); continue; }
    if(ETAPAS_IMO_ABERTAS.includes(nova)){
      const ok = await confirmar(`"${im.titulo}" voltou para ${STATUS_IMOVEL[nova].nome}`,
        `A comissão de ${valor} estava "A receber". Ela volta para "Previsto"?`, { sim:'Voltar para Previsto', nao:'Manter A receber' });
      if(!ok) continue;
      const { error } = await supa.from('comissoes').update({ status:'previsto' }).eq('id', k.id);
      if(error){ erroSupa(error, 'acertar a comissão'); continue; }
      k.status = 'previsto';
      avisar('Comissão voltou para Previsto.');
    } else {
      const ok = await confirmar(`A venda de "${im.titulo}" foi cancelada?`,
        `Existe uma comissão de ${valor} "A receber" desta venda. Apagar essa comissão?`, { sim:'Apagar', nao:'Manter', perigo:true });
      if(!ok) continue;
      const { error } = await supa.from('comissoes').delete().eq('id', k.id);
      if(error){ erroSupa(error, 'apagar a comissão'); continue; }
      DADOS.comissoes = DADOS.comissoes.filter(x => x.id !== k.id);
      avisar('Comissão apagada.');
    }
  }
}

// ---------- etapa do comprador a partir dos imóveis dele ----------
// Retorna a etapa em que ele ficou.
async function acertarEtapaDoComprador(c, { perguntar = true } = {}){
  if(!c || c.tipo === 'vendedor') return c && c.etapa;
  // Busca no banco só os imóveis dele (poucas linhas): a lista na tela pode estar
  // sendo trocada pelo tempo real bem nessa hora, com uma cópia de um instante antes.
  let lista = (DADOS.imoveis || []).filter(i => i.comprador_id === c.id);
  const { data, error } = await supa.from('imoveis').select('id,status,comprador_id').eq('comprador_id', c.id);
  if(!error && data){
    lista = data;
    data.forEach(r => { const i = imovelPorId(r.id); if(i) Object.assign(i, r); });
  }
  const abertos = lista.filter(i => ETAPAS_IMO_ABERTAS.includes(i.status));
  let alvo;
  if(abertos.length) alvo = abertos.some(i => i.status === 'documentacao') ? 'documentacao' : 'proposta';
  else if(lista.some(i => i.status === 'vendido')) alvo = 'fechado';
  else {
    // Nenhum imóvel dela em andamento. Se ele já estava fora de negociação, nada muda.
    if(!['proposta','documentacao','fechado'].includes(c.etapa) || !perguntar) return c.etapa;
    const v = await escolher(`${primeiroNome(c.nome)} não tem mais imóvel seu em negociação`,
      'Para qual etapa ele vai?',
      [{ v:'visitando', t:'Visitando (continua procurando)' },
       { v:'perdido',   t:'Perdido (desistiu de comprar)' },
       { v:'manter',    t:`Continua em "${nomeEtapa(c.etapa)}" (${c.etapa === 'fechado' ? 'comprou' : 'está negociando'} um imóvel de fora)` }],
      { sim:'Confirmar', valor:'visitando' });
    if(v === null){ avisar(`${primeiroNome(c.nome)} continua em "${nomeEtapa(c.etapa)}". Mude a etapa na ficha dele se precisar.`); return c.etapa; }
    if(v === 'manter') return c.etapa;
    alvo = v;
  }
  if(alvo !== c.etapa) await mudarEtapa(c, alvo, null, { deImovel:true });
  return alvo;
}

// ---------- comprador mudou de etapa (arrastou o cartão ou trocou na ficha) ----------
async function mudarEtapaComprador(c, nova, motivo){
  const abertos = imoveisAbertos(c);
  const alvoImo = ETAPA_CLI_PARA_IMO[nova];
  const p = primeiroNome(c.nome);

  // Voltou / desistiu: todos os imóveis dela em andamento voltam para Disponível
  if(!alvoImo){
    if(abertos.length && !(await confirmar(
      abertos.length > 1 ? `${p} desistiu dos ${abertos.length} imóveis?` : `${p} desistiu do imóvel?`,
      `${abertos.map(i => '"' + i.titulo + '"').join(' e ')} ${abertos.length > 1 ? 'voltam' : 'volta'} para Disponível e a comissão prevista sai. Se ele desistiu de só um, use o botão "Desistiu" na lista de imóveis da ficha dele.`,
      { sim:'Confirmar' }))) return false;
    if(!(await salvarEtapaCliente(c, nova, motivo))) return false;
    for(const im of abertos) await mudarEtapaImovel(im, 'disponivel', { deComprador:true });
    await aoMudarNegocio({ comprador:c, etapa: nova });   // imóvel de fora: tira a prevista
    return true;
  }

  // Sem imóvel dela em andamento
  if(!abertos.length){
    let escolha = undefined;
    // Já estava negociando um imóvel de fora (Proposta/Documentação) → não pergunta de novo
    if(!['proposta','documentacao'].includes(c.etapa)){
      escolha = await escolherImovelDoComprador(c);
      if(escolha === null) return false;
    }
    if(escolha && escolha !== 'fora'){
      const im = imovelPorId(escolha);
      if(!(await salvarEtapaCliente(c, nova, motivo))) return false;
      if(im) await mudarEtapaImovel(im, alvoImo, { comprador:c, deComprador:true });
      return true;
    }
    if(!(await salvarEtapaCliente(c, nova, motivo))) return false;
    await aoMudarNegocio({ comprador:c, etapa: nova });   // imóvel de fora
    return true;
  }

  // Com imóvel(is) dela em andamento: qual andou?
  let mover = abertos;
  if(abertos.length > 1){
    const fechando = alvoImo === 'vendido';
    const opcoes = abertos.map(i => ({ v:i.id, t:`${nomeImovelLongo(i)} (agora: ${STATUS_IMOVEL[i.status].nome})` }));
    if(!fechando) opcoes.push({ v:'todos', t:'Todos' });
    const v = await escolher(`Qual imóvel de ${p} foi para "${nomeEtapa(nova)}"?`,
      fechando ? 'Feche uma venda de cada vez (cada uma tem a sua comissão). Os outros continuam onde estão.' : 'Os outros continuam na etapa em que estão.',
      opcoes, { sim:'Confirmar', valor: abertos[0].id });
    if(v === null) return false;
    mover = v === 'todos' ? abertos : abertos.filter(i => i.id === v);
  }
  for(const im of mover) if(im.status !== alvoImo) await mudarEtapaImovel(im, alvoImo, { comprador:c, deComprador:true });
  const ficou = await acertarEtapaDoComprador(c);
  if(ficou !== nova){
    const resto = imoveisAbertos(c);
    if(resto.length) avisar(`${p} fica em "${nomeEtapa(ficou)}" porque ainda negocia ${resto.map(i => '"' + i.titulo + '"').join(' e ')}.`);
  }
  return true;
}

// ---------- ações da ficha do comprador ----------
async function desistirDoImovel(c, im){
  const outros = imoveisAbertos(c).filter(i => i.id !== im.id);
  const ok = await confirmar(`${primeiroNome(c.nome)} desistiu de "${im.titulo}"?`,
    `O imóvel volta para Disponível e a comissão prevista dele sai.${outros.length ? ' Ele continua negociando ' + outros.map(i => '"' + i.titulo + '"').join(' e ') + '.' : ''}`,
    { sim:'Confirmar' });
  if(!ok) return false;
  return mudarEtapaImovel(im, 'disponivel');
}
async function cancelarCompra(c, im){
  const ok = await confirmar(`Cancelar a compra de "${im.titulo}"?`,
    'O imóvel volta para Disponível. Em seguida o sistema pergunta o que fazer com a comissão desta venda.', { sim:'Cancelar a compra', nao:'Voltar', perigo:true });
  if(!ok) return false;
  return mudarEtapaImovel(im, 'disponivel');
}
async function novaPropostaDoComprador(c){
  const v = await escolherImovelDoComprador(c, { semFora:true });
  if(!v || v === 'fora') return false;
  const im = imovelPorId(v);
  return im ? mudarEtapaImovel(im, 'proposta', { comprador:c }) : false;
}
