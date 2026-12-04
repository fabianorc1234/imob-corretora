// WhatsApp: abre a conversa do cliente com a mensagem pronta.
// Ela só confere e aperta "enviar" no próprio WhatsApp (nada é enviado sozinho).

function numeroWhats(tel){
  let n = String(tel || '').replace(/\D/g, '');
  if(!n) return '';
  if(n.startsWith('0')) n = n.replace(/^0+/, '');
  if(n.length === 10 || n.length === 11) n = '55' + n; // número brasileiro sem o 55
  return n.length >= 12 ? n : '';
}

function assinatura(){
  const nome = (DADOS.perfil.nome || '').trim();
  return nome ? `\n\n${nome}` : '';
}

const MODELOS_WHATS = {
  livre: c => `Olá ${primeiroNome(c.nome)}, tudo bem?`,

  confirmar_hoje: (c, comp) =>
    `Olá ${primeiroNome(c.nome)}, tudo bem? Passando para confirmar nosso compromisso hoje às ${fmtHora(comp.inicio)}` +
    (comp.endereco ? ` no endereço ${comp.endereco}` : '') + `. Qualquer imprevisto, me avise por aqui.` + assinatura(),

  lembrete_amanha: (c, comp) =>
    `Olá ${primeiroNome(c.nome)}, tudo bem? Lembrando do nosso compromisso amanhã (${DIAS_SEMANA[new Date(comp.inicio).getDay()]}) às ${fmtHora(comp.inicio)}` +
    (comp.endereco ? ` no endereço ${comp.endereco}` : '') + `. Posso confirmar?` + assinatura(),

  cobrar_docs: (c, docs) =>
    `Olá ${primeiroNome(c.nome)}, tudo bem? Para seguirmos com o processo, ainda preciso destes documentos:\n` +
    docs.map(d => `• ${d.nome}`).join('\n') +
    `\n\nPode me enviar por aqui mesmo (foto ou PDF). Obrigada!` + assinatura(),

  retomar: c => c.tipo === 'vendedor'
    ? `Olá ${primeiroNome(c.nome)}, tudo bem? Passando para dar notícias sobre a venda do seu imóvel. Podemos conversar?` + assinatura()
    : `Olá ${primeiroNome(c.nome)}, tudo bem? Faz alguns dias que não conversamos. Você ainda está procurando imóvel` +
      (c.procura_bairros ? ` em ${c.procura_bairros}` : '') + `? Tenho algumas opções que podem te interessar.` + assinatura()
};

// Abre o WhatsApp e registra no histórico do cliente
// opcoes: { modelo, comp, docs, lembrete ('docs'|'contato'), registro (texto para o histórico) }
async function abrirWhats(cliente, opcoes = {}){
  const numero = numeroWhats(cliente.telefone);
  if(!numero){
    avisar('Este cliente está sem um número de WhatsApp válido. Edite o cadastro e coloque o número com DDD.', true);
    return false;
  }
  const modelo = MODELOS_WHATS[opcoes.modelo || 'livre'];
  const texto = modelo(cliente, opcoes.comp || opcoes.docs);
  // Abre primeiro (o navegador do celular só deixa abrir logo após o toque)
  window.open(`https://wa.me/${numero}?text=${encodeURIComponent(texto)}`, '_blank', 'noopener');

  if(opcoes.registro){
    const agora = new Date().toISOString();
    const { error } = await supa.from('anotacoes').insert({
      cliente_id: cliente.id, tipo:'whatsapp', texto: opcoes.registro, lembrete: opcoes.lembrete || null, criado_em: agora
    });
    if(!error){
      cliente.ultimo_contato = agora;
      guardarClienteLocal({ id: cliente.id, ultimo_contato: agora });
      if(opcoes.lembrete) DADOS.lembretesRecentes.push({ cliente_id: cliente.id, lembrete: opcoes.lembrete, criado_em: agora });
    }
  }
  if(opcoes.comp && opcoes.modelo === 'lembrete_amanha'){
    const agora = new Date().toISOString();
    const { error } = await supa.from('compromissos').update({ lembrete_enviado_em: agora }).eq('id', opcoes.comp.id);
    if(!error) opcoes.comp.lembrete_enviado_em = agora;
  }
  return true;
}
