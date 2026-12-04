// Arquivar negócio fechado/perdido: baixa um ZIP com todos os arquivos do cliente
// (para guardar no OneDrive) e, só depois que ela confirmar, apaga os arquivos do
// Supabase para liberar espaço. Os dados, a lista de documentos e o histórico ficam.

async function arquivarNegocio(c, docs){
  const comArquivo = docs.filter(d => d.arquivo_path);
  const mb = comArquivo.reduce((s, d) => s + (d.arquivo_tamanho || 0), 0) / 1048576;

  if(!comArquivo.length){
    const ok = await confirmar(`Arquivar ${c.nome}?`, 'Este cliente não tem arquivos enviados. Ele sai das colunas e fica no filtro "Arquivados".', { sim:'Arquivar' });
    if(ok) await marcarArquivado(c);
    return;
  }
  const ok = await confirmar(`Arquivar ${c.nome}?`,
    `1) Vou baixar um ZIP com ${comArquivo.length} arquivo${comArquivo.length > 1 ? 's' : ''} (${mb.toFixed(1)} MB) para você guardar.\n` +
    `2) Depois de você conferir que o ZIP foi salvo, os arquivos são apagados do sistema para liberar espaço.`, { sim:'Baixar ZIP' });
  if(!ok) return;
  if(!window.JSZip) return avisar('O componente de ZIP ainda não carregou. Tente de novo em alguns segundos.', true);

  avisar('Preparando o ZIP…');
  const zip = new JSZip();
  const usados = new Set();
  for(const d of comArquivo){
    const { data, error } = await supa.storage.from(BUCKET_DOCS).download(d.arquivo_path);
    if(error || !data) return erroSupa(error, `baixar "${d.nome}" (nada foi apagado)`);
    const ext = d.arquivo_path.split('.').pop();
    let nome = `${d.grupo === 'imovel' ? 'Imovel' : 'Cliente'} - ${d.nome}`.replace(/[\\/:*?"<>|]/g, '-').slice(0, 90);
    let final = `${nome}.${ext}`, n = 2;
    while(usados.has(final)) final = `${nome} (${n++}).${ext}`;
    usados.add(final);
    zip.file(final, data);
  }
  const blob = await zip.generateAsync({ type:'blob' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${c.nome.replace(/[\\/:*?"<>|]/g, '-')} - documentos.zip`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);

  const apagar = await confirmar('O ZIP foi salvo?', `Confira na pasta Downloads se o arquivo "${a.download}" abriu certinho.\nSó então apague os arquivos do sistema.`, { sim:'Sim, apagar do sistema', perigo:true });
  if(!apagar) return avisar('Nada foi apagado. Quando quiser, é só arquivar de novo.');

  const { error: eRem } = await supa.storage.from(BUCKET_DOCS).remove(comArquivo.map(d => d.arquivo_path));
  if(eRem) return erroSupa(eRem, 'apagar os arquivos');
  const ids = comArquivo.map(d => d.id);
  const { error: eUp } = await supa.from('documentos').update({ arquivo_path:null, arquivo_tamanho:0 }).in('id', ids);
  if(eUp) return erroSupa(eUp, 'atualizar a lista de documentos');
  await marcarArquivado(c, `Arquivado: ${comArquivo.length} arquivo(s) baixados no ZIP e apagados do sistema (${mb.toFixed(1)} MB).`);
}

async function marcarArquivado(c, texto = 'Negócio arquivado.'){
  const { error } = await supa.from('clientes').update({ arquivado:true }).eq('id', c.id);
  if(error) return erroSupa(error, 'arquivar');
  await supa.from('anotacoes').insert({ cliente_id: c.id, tipo:'etapa', texto });
  c.arquivado = true;
  guardarClienteLocal(c);
  DADOS.docsAviso = DADOS.docsAviso.filter(d => d.cliente_id !== c.id);
  arquivadosCache = null;
  avisar('Negócio arquivado.');
  telaCliente(c.id);
}
