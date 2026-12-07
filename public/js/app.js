// Navegação entre as telas pelo endereço (#meu-dia, #clientes, #cliente/ID, #agenda).
// Assim o botão "voltar" do celular funciona normalmente.

const TELAS = {
  'meu-dia': () => telaMeuDia(),
  'clientes': p => telaClientes(p),
  'cliente': p => telaCliente(p),
  'agenda': () => telaAgenda(),
  'imoveis': () => telaImoveis(),
  'imovel': p => telaImovel(p),
  'comissoes': () => telaComissoes()
};

function rotaAtual(){
  const [tela, param] = (location.hash.replace(/^#/, '') || 'meu-dia').split('/');
  return TELAS[tela] ? { tela, param } : { tela:'meu-dia', param:null };
}

function mostrarTelaAtual(){
  if(!CURRENT_USER) return;
  const { tela, param } = rotaAtual();
  $$('.tela').forEach(t => t.hidden = t.id !== 'tela-' + tela);
  const menu = tela === 'cliente' ? 'clientes' : (tela === 'imovel' ? 'imoveis' : tela);
  $$('[data-tela]').forEach(a => a.classList.toggle('ativo', a.dataset.tela === menu));
  $('#btn-menu-mb').classList.toggle('ativo', ['imoveis','imovel','comissoes'].includes(tela));
  TELAS[tela](param);
}

window.addEventListener('hashchange', () => {
  // Fecha janelas abertas ao trocar de tela (ex.: botão voltar do celular)
  while(pilhaModais.length) fecharModal();
  mostrarTelaAtual();
  window.scrollTo(0, 0);
});

// Botão "Mais" do celular (Imóveis, Comissões, Conta)
$('#btn-menu-mb').addEventListener('click', () => abrirModal('modal-menu'));

// Botão "+" do celular
$('#btn-mais').addEventListener('click', () => abrirModal('modal-mais'));
$('#mais-cliente').addEventListener('click', () => { fecharModal('modal-mais'); abrirFormCliente(); });
$('#mais-compromisso').addEventListener('click', () => {
  fecharModal('modal-mais');
  const { tela, param } = rotaAtual();
  abrirFormCompromisso({ clienteId: tela === 'cliente' ? param : null, data: new Date() });
});

// Redesenha as colunas se a tela mudar de computador para celular (girar o tablet etc.)
let _larguraAntes = window.innerWidth > 760;
window.addEventListener('resize', () => {
  const agora = window.innerWidth > 760;
  if(agora !== _larguraAntes && rotaAtual().tela === 'clientes') desenharClientes();
  _larguraAntes = agora;
});
