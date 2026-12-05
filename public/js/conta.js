// Janela "Sua conta": nome que assina as mensagens, espaço usado, trocar senha, sair

async function abrirConta(){
  $('#conta-email').textContent = CURRENT_USER ? CURRENT_USER.email : '';
  $('#conta-nome').value = DADOS.perfil.nome || '';
  const cfg = cfgCom(), br = v => String(v).replace('.', ',');
  $('#conta-com-total').value = br(cfg.total); $('#conta-com-captou').value = br(cfg.captou);
  $('#conta-com-vendeu').value = br(cfg.vendeu); $('#conta-com-ambos').value = br(cfg.ambos);
  $('#conta-senha1').value = ''; $('#conta-senha2').value = '';
  $('#conta-espaco-txt').textContent = '…';
  abrirModal('modal-conta');
  // Espaço usado = soma do tamanho dos arquivos guardados (consulta pequena)
  const { data, error } = await supa.from('documentos').select('arquivo_tamanho').not('arquivo_path', 'is', null);
  if(error){ $('#conta-espaco-txt').textContent = '(não consegui calcular)'; return; }
  const mb = (data || []).reduce((s, d) => s + (d.arquivo_tamanho || 0), 0) / 1048576;
  const pct = Math.min(100, mb / LIMITE_ESPACO_MB * 100);
  $('#conta-espaco-txt').textContent = `— ${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB de 1 GB (${pct.toFixed(0)}%)`;
  $('#conta-espaco-barra').style.width = pct + '%';
  $('#conta-espaco-barra').style.background = pct > 80 ? 'var(--vermelho)' : 'var(--verde)';
}
$('#btn-usuario').addEventListener('click', abrirConta);
$('#btn-usuario-mb').addEventListener('click', () => { fecharModal('modal-menu'); abrirConta(); });
$('#btn-sair-menu').addEventListener('click', pedirSair);
$('#btn-sair-mb').addEventListener('click', () => { fecharModal('modal-menu'); pedirSair(); });

$('#btn-salvar-conta').addEventListener('click', () => comTrava($('#btn-salvar-conta'), async () => {
  const nome = $('#conta-nome').value.trim();
  const pct = s => { const v = lerNumero($(s).value.replace('.', ',')); return v === null ? null : v; };
  const dados = { id: CURRENT_USER.id, nome, atualizado_em: new Date().toISOString(),
    com_total: pct('#conta-com-total') ?? 6, com_captou: pct('#conta-com-captou') ?? 15,
    com_vendeu: pct('#conta-com-vendeu') ?? 30, com_ambos: pct('#conta-com-ambos') ?? 45 };
  const { error } = await supa.from('perfil').upsert(dados);
  if(error) return erroSupa(error, 'salvar');
  Object.assign(DADOS.perfil, dados);
  fecharModal('modal-conta');
  avisar('Salvo.');
}));

$('#btn-trocar-senha').addEventListener('click', () => comTrava($('#btn-trocar-senha'), async () => {
  const p1 = $('#conta-senha1').value, p2 = $('#conta-senha2').value;
  if(p1.length < 8) return avisar('A senha precisa ter pelo menos 8 caracteres.', true);
  if(p1 !== p2) return avisar('As duas senhas não são iguais.', true);
  const { error } = await supa.auth.updateUser({ password: p1 });
  if(error) return erroSupa(error, 'trocar a senha');
  $('#conta-senha1').value = ''; $('#conta-senha2').value = '';
  avisar('Senha trocada.');
}));
