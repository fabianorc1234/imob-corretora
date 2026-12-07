// Busca de dados no Supabase — sempre só o necessário (economiza egress)
//  - Clientes ativos: uma vez ao entrar (lista pequena) e de novo só se a tela
//    ficar 5+ minutos sem ser usada (ex.: mexeu no celular e voltou ao computador).
//  - Documentos: na lista geral só os pendentes/com validade (para os avisos);
//    o checklist completo só quando abre a ficha do cliente.
//  - Agenda: só a semana que está na tela.

const DADOS = {
  clientes: [],          // ativos (não arquivados)
  docsAviso: [],         // documentos pendentes ou com validade
  lembretesRecentes: [], // lembretes de WhatsApp enviados nos últimos dias
  perfil: { nome:'' },
  comissoes: [],
  imoveis: null,         // Imóveis: carregados na 1ª vez que precisar
  interessados: [],
  carregadoEm: 0
};

const COLS_CLIENTE = 'id,nome,telefone,email,cpf,tipo,etapa,etapa_desde,origem,procura_tipo,procura_bairros,procura_valor_max,procura_quartos,procura_vagas,pagamento,observacoes,motivo_perda,ultimo_contato,arquivado,criado_em';

async function carregarBase(){
  const desde = somaDias(inicioDoDia(), -8).toISOString();
  const [cli, docs, lem, per] = await Promise.all([
    supa.from('clientes').select(COLS_CLIENTE).eq('arquivado', false).order('etapa_desde', { ascending:false }),
    supa.from('documentos').select('id,cliente_id,imovel_id,nome,status,validade').or('status.eq.pendente,validade.not.is.null'),
    supa.from('anotacoes').select('cliente_id,lembrete,criado_em').not('lembrete', 'is', null).gte('criado_em', desde),
    supa.from('perfil').select('*').maybeSingle()
  ]);
  // Comissões: poucas por ano — carrega todas (se a tabela ainda não existir, segue sem elas)
  const com = await supa.from('comissoes').select('*').order('criado_em', { ascending:false });
  DADOS.comissoes = com.error ? [] : (com.data || []);
  const erro = cli.error || docs.error || lem.error || per.error;
  if(erro){ erroSupa(erro, 'carregar os dados'); return false; }
  DADOS.clientes = cli.data || [];
  DADOS.docsAviso = docs.data || [];
  DADOS.lembretesRecentes = lem.data || [];
  DADOS.perfil = per.data || { nome:'' };
  // Imóveis: lista pequena, sempre junto (o funil dos imóveis aparece no Meu dia)
  if(!(await carregarImoveis(true))) return false;
  DADOS.carregadoEm = Date.now();
  return true;
}

function clientePorId(id){ return DADOS.clientes.find(c => c.id === id) || null; }

function guardarClienteLocal(c){
  const i = DADOS.clientes.findIndex(x => x.id === c.id);
  if(c.arquivado){ if(i >= 0) DADOS.clientes.splice(i, 1); return; }
  if(i >= 0) DADOS.clientes[i] = { ...DADOS.clientes[i], ...c };
  else DADOS.clientes.unshift(c);
}

async function carregarCompromissos(de, ate){
  const { data, error } = await supa.from('compromissos')
    .select('id,cliente_id,tipo,titulo,inicio,endereco,observacao,concluido,lembrete_enviado_em')
    .gte('inicio', de.toISOString()).lt('inicio', ate.toISOString())
    .order('inicio');
  if(error){ erroSupa(error, 'carregar a agenda'); return []; }
  return data || [];
}

// Situação de um documento a partir da validade
function situacaoDoc(d){
  if(d.validade){
    const n = diasEntre(new Date(), deISO(d.validade));
    if(n < 0) return { txt:'Vencido', cls:'tag-vermelho', alerta:true, dias:n };
    if(n <= 5) return { txt: n === 0 ? 'Vence hoje' : `Vence em ${n} dia${n > 1 ? 's' : ''}`, cls:'tag-vermelho', alerta:true, dias:n };
  }
  if(d.status === 'recebido') return { txt:'✓ Entregue', cls:'tag-verde', alerta:false };
  return { txt:'Pendente', cls:'tag-ambar', alerta:false };
}

// Documentos só contam (avisos, lembretes, "pendentes") com o cliente de Proposta em diante
const ETAPAS_COM_DOCS = ['proposta','documentacao','fechado'];
// (comprador de Proposta em diante; imóvel de Proposta até Vendido)
function docsQueContam(){
  const ok = new Set(DADOS.clientes.filter(c => c.tipo !== 'vendedor' && ETAPAS_COM_DOCS.includes(c.etapa)).map(c => c.id));
  const okImo = new Set((DADOS.imoveis || []).filter(i => ['proposta','documentacao','vendido'].includes(i.status)).map(i => i.id));
  return DADOS.docsAviso.filter(d => d.cliente_id ? ok.has(d.cliente_id) : okImo.has(d.imovel_id));
}
function docsPendentesDoCliente(id){
  return docsQueContam().filter(d => d.cliente_id === id && d.status === 'pendente');
}

function semContatoHa(c){ return diasEntre(new Date(c.ultimo_contato || c.criado_em), new Date()); }

// Lembrete já enviado hoje / nos últimos N dias?
function lembreteEnviado(clienteId, tipo, dias){
  const limite = somaDias(inicioDoDia(), -(dias - 1));
  return DADOS.lembretesRecentes.find(l => l.cliente_id === clienteId && l.lembrete === tipo && new Date(l.criado_em) >= limite) || null;
}

// (05/12/2026) A recarga ao voltar para a tela agora fica em tempo-real.js (trAoVoltar),
// junto com a recuperação do que chegou enquanto o app estava em segundo plano.
