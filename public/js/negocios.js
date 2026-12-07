// Negócios (05/12/2026): o IMÓVEL tem o funil de venda; o COMPRADOR tem o dele.
// Quando os dois estão no mesmo negócio, andam juntos:
//   comprador Proposta/Documentação/Fechado  ↔  imóvel Proposta/Documentação/Vendido
// Comprador desiste (volta para Novo/Visitando/Perdido) → imóvel volta para Disponível.

const ETAPA_CLI_PARA_IMO = { proposta:'proposta', documentacao:'documentacao', fechado:'vendido' };
const ETAPA_IMO_PARA_CLI = { proposta:'proposta', documentacao:'documentacao', vendido:'fechado' };
const negocioDoComprador = c => (DADOS.imoveis || []).find(i => i.comprador_id === c.id && ETAPAS_IMO_NEGOCIO.includes(i.status)) || null;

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
async function escolherImovelDoComprador(c){
  const disp = (DADOS.imoveis || []).filter(i => i.status === 'disponivel');
  if(!disp.length) return 'fora';
  const interesse = new Set((DADOS.interessados || []).filter(x => x.cliente_id === c.id).map(x => x.imovel_id));
  const nome = i => `${i.titulo}${i.bairro ? ' · ' + i.bairro : ''}${i.valor ? ' · ' + fmtDinheiro(i.valor) : ''}`;
  const deInteresse = disp.filter(i => interesse.has(i.id)), outros = disp.filter(i => !interesse.has(i.id));
  const opcoes = [];
  if(deInteresse.length) opcoes.push({ grupo:'De interesse dele', itens: deInteresse.map(i => ({ v:i.id, t:nome(i) })) });
  if(outros.length) opcoes.push({ grupo: deInteresse.length ? 'Outros imóveis seus' : 'Seus imóveis disponíveis', itens: outros.map(i => ({ v:i.id, t:nome(i) })) });
  opcoes.push({ grupo:'Fora da sua lista', itens:[{ v:'fora', t:'Imóvel de fora (outra imobiliária ou corretor)' }] });
  return escolher(`${primeiroNome(c.nome)} está fazendo proposta em qual imóvel?`,
    'Se for um imóvel seu, ele vai junto para a mesma etapa.', opcoes,
    { sim:'Confirmar', valor: deInteresse.length ? deInteresse[0].id : (outros[0] ? outros[0].id : 'fora') });
}

// Imóvel vai para Proposta: quem é o comprador? (id do cliente | 'fora' | null = cancelou)
async function escolherComprador(im){
  const ativos = DADOS.clientes.filter(c => c.tipo !== 'vendedor' && c.etapa !== 'perdido' && !negocioDoComprador(c))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const interesse = new Set((DADOS.interessados || []).filter(x => x.imovel_id === im.id).map(x => x.cliente_id));
  const deInteresse = ativos.filter(c => interesse.has(c.id)), outros = ativos.filter(c => !interesse.has(c.id));
  const opcoes = [];
  if(deInteresse.length) opcoes.push({ grupo:'Interessados neste imóvel', itens: deInteresse.map(c => ({ v:c.id, t:c.nome })) });
  if(outros.length) opcoes.push({ grupo: deInteresse.length ? 'Outros compradores' : 'Seus compradores', itens: outros.map(c => ({ v:c.id, t:c.nome })) });
  opcoes.push({ grupo:'Não é seu cliente', itens:[{ v:'fora', t:'Outro corretor / comprador de fora' }] });
  return escolher(`Quem está comprando "${im.titulo}"?`,
    'Se for um cliente seu, ele vai junto para a mesma etapa e a comissão fica "captou e vendeu".', opcoes,
    { sim:'Confirmar', valor: deInteresse.length ? deInteresse[0].id : 'fora' });
}

// ---------- muda a etapa do IMÓVEL e leva junto comprador, documentos e comissão ----------
// comprador: undefined = perguntar se precisar · null = outro corretor · cliente = esse comprador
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
  const comp = compradorId ? clientePorId(compradorId) : null;
  if(antes !== nova){
    avisar(`"${im.titulo}" foi para "${STATUS_IMOVEL[nova].nome}".`);
    if(im.proprietario_id) supa.from('anotacoes').insert({ cliente_id: im.proprietario_id, tipo:'etapa',
      texto:`Imóvel "${im.titulo}": ${(STATUS_IMOVEL[antes] || {}).nome || antes} → ${STATUS_IMOVEL[nova].nome}${comp ? ' (comprador: ' + comp.nome + ')' : (entrando ? ' (outro corretor)' : '')}` }).then(() => {});
  }

  // Comprador que saiu deste imóvel: fica registrado no histórico dele
  if(compradorAntes && compradorAntes.id !== compradorId)
    await supa.from('anotacoes').insert({ cliente_id: compradorAntes.id, tipo:'etapa',
      texto:`Desistiu do imóvel "${im.titulo}"${im.bairro ? ' · ' + im.bairro : ''}${im.valor ? ' · ' + fmtDinheiro(im.valor) : ''}` });

  // Comprador dela acompanha a etapa do imóvel
  if(comp && !deComprador){
    const alvo = ETAPA_IMO_PARA_CLI[nova];
    if(alvo && comp.etapa !== alvo) await mudarEtapa(comp, alvo, null, { deImovel:true });
  }
  if(!deComprador && compradorAntes && compradorAntes.id !== compradorId && ['proposta','documentacao'].includes(compradorAntes.etapa))
    avisar(`${primeiroNome(compradorAntes.nome)} continua em "${nomeEtapa(compradorAntes.etapa)}". Se o negócio dele caiu, mude a etapa dele também.`);

  if(entrando) await garantirChecklistImovel(im);
  await aoMudarNegocio({ imovel: im, comprador: comp, etapa: nova });
  return true;
}

// ---------- comprador mudou de etapa ----------
// Antes de salvar: se está entrando em negociação sem imóvel, pergunta qual
// (undefined = não precisa perguntar · 'fora' · id do imóvel · null = cancelou)
async function prepararNegocioDoComprador(c, nova){
  if(c.tipo === 'vendedor' || !ETAPA_CLI_PARA_IMO[nova]) return undefined;
  if(negocioDoComprador(c) || ETAPAS_COM_DOCS.includes(c.etapa)) return undefined;
  return escolherImovelDoComprador(c);
}
// Depois de salvar: leva o imóvel junto e acerta a comissão
async function sincronizarNegocioDoComprador(c, nova, escolha){
  const im = negocioDoComprador(c);
  const alvo = ETAPA_CLI_PARA_IMO[nova];
  if(alvo){
    const imovel = im || (escolha && escolha !== 'fora' ? imovelPorId(escolha) : null);
    if(imovel){
      if(imovel.status !== alvo || imovel.comprador_id !== c.id) await mudarEtapaImovel(imovel, alvo, { comprador:c, deComprador:true });
    } else {
      await aoMudarNegocio({ comprador:c, etapa: nova });   // imóvel de fora
    }
  } else {
    // Desistiu / voltou: o imóvel dela volta para Disponível e sai a comissão prevista
    if(im && im.status !== 'vendido') await mudarEtapaImovel(im, 'disponivel', { deComprador:true });
    await aoMudarNegocio({ comprador:c, etapa: nova });
  }
}
