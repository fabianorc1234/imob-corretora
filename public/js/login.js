// Login (só e-mail e senha — não existe "criar conta" no site)

$('#btn-login').addEventListener('click', () => comTrava($('#btn-login'), async () => {
  const email = $('#login-email').value.trim();
  const senha = $('#login-senha').value;
  const erro = $('#login-erro');
  erro.hidden = true;
  erro.style.color = '';
  if(!email || !senha){ erro.textContent = 'Preencha e-mail e senha.'; erro.hidden = false; return; }
  const { data, error } = await supa.auth.signInWithPassword({ email, password: senha });
  if(error){
    erro.textContent = /invalid login credentials/i.test(error.message) ? 'E-mail ou senha incorretos.' : 'Erro ao entrar: ' + error.message;
    erro.hidden = false;
    return;
  }
  $('#login-senha').value = '';
  await depoisDoLogin(data.user);
}));
['#login-email', '#login-senha'].forEach(s => $(s).addEventListener('keydown', e => { if(e.key === 'Enter') $('#btn-login').click(); }));

function mostrarLogin(){
  $('#app').hidden = true;
  $('#tela-login').hidden = false;
}

// Botão "Sair do sistema": pergunta antes, para não sair sem querer
async function pedirSair(){
  const ok = await confirmar('Sair do sistema?', 'Para entrar de novo, será preciso digitar o e-mail e a senha.', { sim:'Sair', perigo:true });
  if(ok) sair();
}

async function sair(){
  // 'local' = sai só deste aparelho (o celular continua logado)
  try { await supa.removeAllChannels(); } catch(e){}
  try { await supa.auth.signOut({ scope:'local' }); } catch(e){}
  CURRENT_USER = null;
  location.hash = '';
  location.reload();
}

async function depoisDoLogin(user){
  CURRENT_USER = user;
  $('#tela-login').hidden = true;
  $('#app').hidden = false;
  $('#usuario-email').textContent = user.email;
  $('#usuario-letra').textContent = (user.email || '?')[0].toUpperCase();
  // Saída automática após 1h parado: DESLIGADA (05/12/2026) — ela usa o tempo todo.
  // Para religar, é só voltar a chamar: iniciarControleInatividade();
  $('#conteudo').querySelectorAll('.tela').forEach(t => t.hidden = true);
  $('#tela-meu-dia').hidden = false;
  $('#tela-meu-dia').innerHTML = '<div class="carregando">Carregando…</div>';
  if(await carregarBase()){ mostrarTelaAtual(); iniciarTempoReal(); }
}
