// Inicia o sistema (sempre o último arquivo carregado)

(async function iniciar(){
  initSupabase();
  const { data } = await supa.auth.getSession();
  const sessao = data && data.session;
  if(!sessao) return mostrarLogin();

  // Computador/celular ficou parado mais de 1 hora (ex.: tampa do Mac fechada):
  // pede o login de novo em vez de entrar direto.
  let ultima = 0;
  try { ultima = Number(localStorage.getItem(INATIVIDADE_CHAVE)) || 0; } catch(e){}
  if(ultima && Date.now() - ultima > INATIVIDADE_LIMITE_MIN * 60 * 1000){
    try { sessionStorage.setItem(INATIVIDADE_AVISO, '1'); } catch(e){}
    return sair();
  }
  depoisDoLogin(sessao.user);
})();
