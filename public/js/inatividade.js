// Sai sozinho depois de 1 hora sem uso (mesma regra do Controle de Veículos).
// Tela parada aberta não gasta egress à toa e o celular esquecido não fica logado.
// Vale para todas as abas do mesmo navegador; não derruba o login de outro aparelho.

const INATIVIDADE_LIMITE_MIN = 60;
const INATIVIDADE_CHAVE = 'cor_ultima_atividade';
const INATIVIDADE_AVISO = 'cor_saiu_por_inatividade';

let inatividadeIniciada = false;
let inatividadeSaindo = false;
let ultimaAtividadeLocal = Date.now();
let ultimaGravacaoAtividade = 0;

function lerUltimaAtividade(){
  let compartilhada = 0;
  try { compartilhada = Number(localStorage.getItem(INATIVIDADE_CHAVE)) || 0; } catch(e){}
  return Math.max(ultimaAtividadeLocal, compartilhada);
}

function marcarAtividade(){
  ultimaAtividadeLocal = Date.now();
  if(ultimaAtividadeLocal - ultimaGravacaoAtividade < 30 * 1000) return;
  ultimaGravacaoAtividade = ultimaAtividadeLocal;
  try { localStorage.setItem(INATIVIDADE_CHAVE, String(ultimaAtividadeLocal)); } catch(e){}
}

async function verificarInatividade(){
  if(inatividadeSaindo || !CURRENT_USER) return;
  if(Date.now() - lerUltimaAtividade() < INATIVIDADE_LIMITE_MIN * 60 * 1000) return;
  inatividadeSaindo = true;
  try { sessionStorage.setItem(INATIVIDADE_AVISO, '1'); } catch(e){}
  await sair();
}

function iniciarControleInatividade(){
  if(inatividadeIniciada) return;
  inatividadeIniciada = true;
  marcarAtividade();
  ['mousemove','mousedown','keydown','wheel','scroll','touchstart'].forEach(ev =>
    document.addEventListener(ev, marcarAtividade, { passive:true, capture:true })
  );
  setInterval(verificarInatividade, 60 * 1000);
  // Ao voltar para a aba, confere ANTES de recarregar dados
  window.addEventListener('focus', verificarInatividade, true);
  window.addEventListener('pageshow', verificarInatividade, true);
  document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'visible') verificarInatividade(); }, true);
}

// Depois de sair por inatividade, explica o motivo na tela de login
(function(){
  let saiu = false;
  try { saiu = sessionStorage.getItem(INATIVIDADE_AVISO) === '1'; sessionStorage.removeItem(INATIVIDADE_AVISO); } catch(e){}
  if(!saiu) return;
  const el = $('#login-erro');
  el.textContent = 'Você saiu automaticamente após 1 hora sem uso. Entre novamente.';
  el.style.color = 'var(--dim)';
  el.hidden = false;
})();
