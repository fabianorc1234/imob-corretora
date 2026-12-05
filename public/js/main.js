// Inicia o sistema (sempre o último arquivo carregado)

(async function iniciar(){
  initSupabase();
  const { data } = await supa.auth.getSession();
  const sessao = data && data.session;
  if(!sessao) return mostrarLogin();

  // (05/12/2026) Não pede mais o login de novo depois de 1 hora parado:
  // ela continua logada até clicar em "Sair do sistema".
  try { localStorage.removeItem(INATIVIDADE_CHAVE); } catch(e){}
  depoisDoLogin(sessao.user);
})();
