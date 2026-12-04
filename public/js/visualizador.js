// Visualizador de documentos dentro do sistema (sem abrir outra aba).
// - Foto: mostra na tela, com zoom (clique/toque na foto).
// - PDF: desenha as páginas com o PDF.js, que funciona igual no computador e no
//   celular (o iPhone não mostra PDF dentro da página sozinho).
// O arquivo só é baixado quando ela abre (egress só na hora de ver).

const PDFJS_URL = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
const PDFJS_WORKER = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
let _pdfjsCarregando = null;
let visuSeq = 0; // evita misturar páginas se ela abrir outro documento antes de terminar

function carregarPdfJs(){
  if(window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  if(_pdfjsCarregando) return _pdfjsCarregando;
  _pdfjsCarregando = new Promise((ok, falha) => {
    const s = document.createElement('script');
    s.src = PDFJS_URL;
    s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER; ok(window.pdfjsLib); };
    s.onerror = () => { _pdfjsCarregando = null; falha(new Error('Não consegui carregar o leitor de PDF.')); };
    document.head.appendChild(s);
  });
  return _pdfjsCarregando;
}

async function abrirVisualizador(d){
  const seq = ++visuSeq;
  const corpo = $('#visu-corpo');
  $('#visu-titulo').textContent = d.nome;
  corpo.innerHTML = '<div class="carregando" style="color:#fff">Abrindo…</div>';
  $('#visu-baixar').removeAttribute('href');
  abrirModal('modal-visualizar');

  // Um endereço para ver e outro para baixar (com o nome do documento)
  const nomeBaixar = `${d.nome}.${d.arquivo_path.split('.').pop()}`.replace(/[\\/:*?"<>|]/g, '-');
  const [ver, baixar] = await Promise.all([
    supa.storage.from(BUCKET_DOCS).createSignedUrl(d.arquivo_path, 300),
    supa.storage.from(BUCKET_DOCS).createSignedUrl(d.arquivo_path, 300, { download: nomeBaixar })
  ]);
  if(seq !== visuSeq) return;
  if(ver.error || !ver.data){ fecharModal('modal-visualizar'); return erroSupa(ver.error, 'abrir o arquivo'); }
  if(baixar.data) $('#visu-baixar').href = baixar.data.signedUrl;

  const ehPdf = (d.arquivo_tipo || '').includes('pdf') || /\.pdf$/i.test(d.arquivo_path);
  if(!ehPdf){
    corpo.innerHTML = '';
    const img = document.createElement('img');
    img.className = 'visu-img';
    img.alt = d.nome;
    img.src = ver.data.signedUrl;
    img.addEventListener('click', () => img.classList.toggle('zoom'));
    img.onerror = () => { corpo.innerHTML = '<div class="carregando" style="color:#fff">Não consegui mostrar esta imagem. Use "Baixar".</div>'; };
    corpo.appendChild(img);
    return;
  }

  try {
    const pdfjs = await carregarPdfJs();
    const pdf = await pdfjs.getDocument({ url: ver.data.signedUrl }).promise;
    if(seq !== visuSeq) return;
    corpo.innerHTML = '';
    const largura = Math.min(corpo.clientWidth - 24, 1000);
    const nitidez = Math.min(window.devicePixelRatio || 1, 2);
    for(let n = 1; n <= pdf.numPages; n++){
      const pagina = await pdf.getPage(n);
      if(seq !== visuSeq) return;
      const base = pagina.getViewport({ scale: 1 });
      const escala = largura / base.width;
      const vp = pagina.getViewport({ scale: escala * nitidez });
      const cv = document.createElement('canvas');
      cv.className = 'visu-pagina';
      cv.width = vp.width; cv.height = vp.height;
      cv.style.width = Math.round(vp.width / nitidez) + 'px';
      cv.setAttribute('aria-label', `Página ${n} de ${pdf.numPages}`);
      corpo.appendChild(cv);
      await pagina.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
    }
    if(pdf.numPages > 1){
      const fim = document.createElement('div');
      fim.className = 'dim pequeno'; fim.style.color = '#cfd8d4'; fim.style.textAlign = 'center';
      fim.textContent = `${pdf.numPages} páginas`;
      corpo.appendChild(fim);
    }
  } catch(e){
    console.error(e);
    if(seq !== visuSeq) return;
    corpo.innerHTML = '<div class="carregando" style="color:#fff">Não consegui mostrar este PDF aqui. Use "Baixar" para abrir no aparelho.</div>';
  }
}

// Ao fechar, limpa (libera memória das páginas desenhadas)
$('#modal-visualizar').addEventListener('click', e => {
  if(e.target.closest('[data-fechar]')){ visuSeq++; $('#visu-corpo').innerHTML = ''; }
});
