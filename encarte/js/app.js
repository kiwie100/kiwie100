import { FORMATOS, TEMAS, gradeDe, paginar, desenharPagina, carregarFontes, lerPreco, formatarPreco } from './render.js';
import { montarPdf } from './pdf.js';
import * as db from './store.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const chave = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

function dataISO(dias = 0) {
  const x = new Date();
  x.setDate(x.getDate() + dias);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}
const ddmm = (iso) => (iso ? iso.split('-').reverse().slice(0, 2).join('/') : '');

const AVISO = 'Ofertas válidas enquanto durarem os estoques. Imagens meramente ilustrativas.';

function estadoPadrao() {
  return {
    v: 1,
    mercado: { nome: 'Seu Mercado', logo: null, whatsapp: '', endereco: '', instagram: '', aviso: AVISO },
    encarte: {
      formato: 'story',
      porPagina: { story: FORMATOS.story.padrao, a4: FORMATOS.a4.padrao },
      titulo: 'Ofertas',
      subtitulo: 'da semana',
      de: dataISO(),
      ate: dataISO(6),
      tema: 'vermelho',
      cores: { fundo: TEMAS.vermelho.fundo, preco: TEMAS.vermelho.preco },
      itens: [],
    },
    produtos: {},
  };
}

function mesclar(d, s) {
  if (!s || typeof s !== 'object') return d;
  const e = s.encarte || {};
  return {
    ...d,
    mercado: { ...d.mercado, ...(s.mercado || {}) },
    encarte: {
      ...d.encarte,
      ...e,
      porPagina: { ...d.encarte.porPagina, ...(e.porPagina || {}) },
      cores: { ...d.encarte.cores, ...(e.cores || {}) },
      itens: Array.isArray(e.itens) ? e.itens : [],
    },
    produtos: s.produtos && typeof s.produtos === 'object' ? s.produtos : {},
  };
}

const DEMO = [
  { nome: 'Mortadela fatiada', detalhe: 'Tradicional', preco: '19,90', unidade: 'kg', foto: 'mortadela' },
  { nome: 'Queijo mussarela', detalhe: 'Fatiado na hora', preco: '39,90', precoDe: '46,90', unidade: 'kg', foto: 'mussarela' },
  { nome: 'Peito de peru', detalhe: 'Defumado', preco: '59,90', unidade: 'kg', selo: 'Só hoje', foto: 'peru' },
  { nome: 'Presunto cozido', detalhe: 'Fatiado', preco: '29,90', unidade: 'kg', foto: 'presunto' },
  { nome: 'Arroz branco tipo 1', detalhe: 'Pacote 5kg', preco: '24,90', unidade: 'un' },
  { nome: 'Feijão carioca', detalhe: 'Pacote 1kg', preco: '7,49', unidade: 'un' },
];

let S = estadoPadrao();
const bitmaps = new Map(); // id → ImageBitmap (para desenhar)
const urls = new Map(); // id → object URL (miniaturas)

// ---------------- imagens ----------------
async function blobDe(canvas, tipo, q) {
  return new Promise((res) => canvas.toBlob(res, tipo, q));
}

// caixa do conteúdo, ignorando bordas brancas ou transparentes
function caixaConteudo(cx, w, h) {
  const d = cx.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (d[i + 3] > 20 && !(d[i] > 240 && d[i + 1] > 240 && d[i + 2] > 240)) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

// reduz a foto, corta as sobras brancas e guarda como WebP (mantém transparência)
async function prepararImagem(arquivo, max = 1000) {
  const url = URL.createObjectURL(arquivo);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * s)), h = Math.max(1, Math.round(img.naturalHeight * s));
    let cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const cx = cv.getContext('2d', { willReadFrequently: true });
    cx.drawImage(img, 0, 0, w, h);
    const b = caixaConteudo(cx, w, h);
    if (b && (b.w < w * 0.97 || b.h < h * 0.97)) {
      const m = Math.round(Math.max(b.w, b.h) * 0.03);
      const x = Math.max(0, b.x - m), y = Math.max(0, b.y - m);
      const x2 = Math.min(w, b.x + b.w + m), y2 = Math.min(h, b.y + b.h + m);
      const c2 = document.createElement('canvas');
      c2.width = x2 - x;
      c2.height = y2 - y;
      c2.getContext('2d').drawImage(cv, x, y, x2 - x, y2 - y, 0, 0, x2 - x, y2 - y);
      cv = c2;
    }
    return (await blobDe(cv, 'image/webp', 0.9)) || (await blobDe(cv, 'image/png'));
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function guardarImagem(arquivo, max) {
  const blob = await prepararImagem(arquivo, max);
  const id = 'i' + uid();
  await db.imgSet(id, blob);
  return id;
}

async function bitmapDe(id) {
  if (!id) return null;
  if (bitmaps.has(id)) return bitmaps.get(id);
  const blob = await db.imgGet(id).catch(() => null);
  let bmp = null;
  if (blob) {
    try {
      bmp = await createImageBitmap(blob);
    } catch {
      bmp = null;
    }
  }
  bitmaps.set(id, bmp);
  return bmp;
}

async function urlDe(id) {
  if (urls.has(id)) return urls.get(id);
  const blob = await db.imgGet(id).catch(() => null);
  const u = blob ? URL.createObjectURL(blob) : '';
  urls.set(id, u);
  return u;
}

async function garantirImagens() {
  const ids = new Set(S.encarte.itens.map((i) => i.foto).filter(Boolean));
  if (S.mercado.logo) ids.add(S.mercado.logo);
  await Promise.all([...ids].map(bitmapDe));
}

function referenciadas() {
  const r = new Set();
  S.encarte.itens.forEach((i) => i.foto && r.add(i.foto));
  Object.values(S.produtos).forEach((p) => p.foto && r.add(p.foto));
  if (S.mercado.logo) r.add(S.mercado.logo);
  return r;
}

let gcTimer;
function limparImagensDepois() {
  clearTimeout(gcTimer);
  gcTimer = setTimeout(async () => {
    try {
      const usadas = referenciadas();
      for (const id of await db.imgChaves()) {
        if (usadas.has(id) || (dlgItem.open && id === fotoTemp)) continue;
        await db.imgDel(id);
        bitmaps.delete(id);
        if (urls.has(id)) URL.revokeObjectURL(urls.get(id));
        urls.delete(id);
      }
    } catch (e) {
      console.warn(e);
    }
  }, 3000);
}

// ---------------- salvar ----------------
let salvarTimer;
function salvar() {
  clearTimeout(salvarTimer);
  salvarTimer = setTimeout(salvarAgora, 300);
}
function salvarAgora() {
  clearTimeout(salvarTimer);
  return db.kvSet('estado', S).catch((e) => {
    console.warn(e);
    toast('Não consegui salvar neste aparelho.');
  });
}
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && salvarAgora());

function mudou({ lista = false } = {}) {
  salvar();
  if (lista) renderLista();
  agendarRender();
}

// ---------------- biblioteca "Meus produtos" ----------------
function guardarNaBiblioteca(it) {
  const k = chave(it.nome);
  if (!k) return;
  S.produtos[k] = { nome: it.nome.trim(), detalhe: it.detalhe || '', unidade: it.unidade || '', preco: it.preco || '', foto: it.foto || null, usado: Date.now() };
  atualizarDatalist();
}

function atualizarDatalist() {
  $('#dl-produtos').innerHTML = Object.values(S.produtos)
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
    .map((p) => `<option value="${esc(p.nome)}">`)
    .join('');
}

// ---------------- prévia ----------------
const porPagina = () => S.encarte.porPagina[S.encarte.formato] || FORMATOS[S.encarte.formato].padrao;
function paginasAtuais() {
  const [cols, rows] = gradeDe(porPagina());
  return { grade: [cols, rows], paginas: paginar(S.encarte.itens, cols, rows) };
}

function opcoesDesenho(pg, i, total, grade, escala, previa) {
  return {
    formato: S.encarte.formato,
    escala,
    pagina: pg,
    indice: i,
    total,
    grade,
    encarte: S.encarte,
    mercado: S.mercado,
    imagens: bitmaps,
    logo: S.mercado.logo ? bitmaps.get(S.mercado.logo) : null,
    previa,
  };
}

let renderTimer, renderSeq = 0, fontesProntas = false;
function agendarRender() {
  clearTimeout(renderTimer);
  renderTimer = setTimeout(renderPrevia, 60);
}

async function renderPrevia() {
  if (!fontesProntas) return;
  const seq = ++renderSeq;
  const f = S.encarte.formato, F = FORMATOS[f];
  const { grade, paginas } = paginasAtuais();
  await garantirImagens();
  if (seq !== renderSeq) return;

  const caixa = $('#paginas');
  caixa.dataset.formato = f;
  caixa.dataset.qtd = paginas.length;
  while (caixa.children.length > paginas.length) caixa.lastElementChild.remove();
  while (caixa.children.length < paginas.length) {
    const fig = document.createElement('figure');
    fig.innerHTML = '<canvas></canvas><figcaption></figcaption>';
    caixa.append(fig);
  }
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  paginas.forEach((pg, i) => {
    const fig = caixa.children[i];
    const cv = $('canvas', fig);
    const cssW = cv.clientWidth;
    $('figcaption', fig).textContent = paginas.length > 1 ? `${f === 'story' ? 'Imagem' : 'Página'} ${i + 1} de ${paginas.length}` : '';
    if (!cssW) return; // prévia escondida (celular em outra aba)
    const escala = (cssW * dpr) / F.w;
    const W = Math.round(F.w * escala), H = Math.round(F.h * escala);
    if (cv.width !== W) cv.width = W;
    if (cv.height !== H) cv.height = H;
    desenharPagina(cv.getContext('2d'), opcoesDesenho(pg, i, paginas.length, grade, escala, true));
  });

  if (f === 'story') $('#btn-baixar').textContent = paginas.length > 1 ? 'Baixar imagens' : 'Baixar imagem';
  const n = S.encarte.itens.length;
  const tipo = f === 'story' ? (paginas.length > 1 ? 'imagens' : 'imagem') : paginas.length > 1 ? 'páginas' : 'página';
  $('#previa-info').textContent = `· ${n} produto${n === 1 ? '' : 's'} · ${paginas.length} ${tipo} ${f === 'story' ? '1080×1920' : 'A4'}`;
  const al = $('#alerta-validade');
  const venceu = S.encarte.ate && S.encarte.ate < dataISO();
  al.hidden = !venceu;
  if (venceu) al.textContent = `A validade terminou em ${ddmm(S.encarte.ate)}. Atualize as datas na aba Visual.`;
}

let resizeTimer;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(agendarRender, 150);
});

// ---------------- exportar ----------------
async function gerarImagens() {
  const f = S.encarte.formato, F = FORMATOS[f];
  const { grade, paginas } = paginasAtuais();
  await garantirImagens();
  const out = [];
  for (let i = 0; i < paginas.length; i++) {
    let blob = null, w = 0, h = 0;
    for (const escala of [F.escala, 1.5, 1]) {
      if (escala > F.escala) continue;
      const cv = document.createElement('canvas');
      w = cv.width = Math.round(F.w * escala);
      h = cv.height = Math.round(F.h * escala);
      try {
        desenharPagina(cv.getContext('2d'), opcoesDesenho(paginas[i], i, paginas.length, grade, escala, false));
        blob = await blobDe(cv, 'image/jpeg', 0.93);
      } catch (e) {
        console.warn('falhou na escala', escala, e);
      }
      cv.width = cv.height = 0;
      if (blob) break;
    }
    if (!blob) throw new Error('o aparelho ficou sem memória para gerar a imagem');
    out.push({ blob, w, h });
  }
  return out;
}

function nomeArquivo(ext, i, total) {
  const base = 'ofertas' + (S.encarte.de ? '-' + ddmm(S.encarte.de).replace('/', '-') : '');
  if (ext === 'pdf') return base + '-a4.pdf';
  return `${base}-${S.encarte.formato}${total > 1 ? '-' + (i + 1) : ''}.jpg`;
}

function baixarArquivo(blob, nome) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nome;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

function ocupado(sim, texto = 'Gerando…') {
  $('#ocupado').hidden = !sim;
  $('#ocupado-texto').textContent = texto;
}

async function arquivosParaEnviar(tipo) {
  const imgs = await gerarImagens();
  if (tipo === 'pdf') return [new File([await montarPdf(imgs)], nomeArquivo('pdf'), { type: 'application/pdf' })];
  return imgs.map((im, i) => new File([im.blob], nomeArquivo('jpg', i, imgs.length), { type: 'image/jpeg' }));
}

const tipoPadrao = () => (S.encarte.formato === 'a4' ? 'pdf' : 'jpg');

async function baixar(tipo = tipoPadrao()) {
  if (!S.encarte.itens.length) return toast('Adicione pelo menos um produto.');
  ocupado(true);
  try {
    const arquivos = await arquivosParaEnviar(tipo);
    for (const [i, f] of arquivos.entries()) {
      if (i) await espera(400);
      baixarArquivo(f, f.name);
    }
    toast(arquivos.length > 1 ? `${arquivos.length} imagens baixadas.` : tipo === 'pdf' ? 'PDF baixado.' : 'Imagem baixada.');
  } catch (e) {
    console.error(e);
    toast('Não foi possível gerar: ' + e.message);
  } finally {
    ocupado(false);
  }
}

let prontosParaEnviar = null;
async function compartilhar() {
  if (!S.encarte.itens.length) return toast('Adicione pelo menos um produto.');
  let arquivos;
  ocupado(true);
  try {
    arquivos = await arquivosParaEnviar(tipoPadrao());
  } catch (e) {
    ocupado(false);
    return toast('Não foi possível gerar: ' + e.message);
  }
  ocupado(false);
  await enviar(arquivos);
}

async function enviar(arquivos) {
  if (!navigator.canShare?.({ files: arquivos })) {
    arquivos.forEach((f) => baixarArquivo(f, f.name));
    return;
  }
  try {
    await navigator.share({ files: arquivos, title: 'Ofertas' });
    prontosParaEnviar = null;
  } catch (e) {
    if (e.name === 'NotAllowedError') {
      // demorou para gerar e o navegador pediu um novo toque
      prontosParaEnviar = arquivos;
      toast('Pronto! Toque aqui para compartilhar.', () => enviar(prontosParaEnviar), 12000);
    } else if (e.name !== 'AbortError') toast('Não foi possível compartilhar.');
  }
}

// ---------------- lista de produtos ----------------
function resumo(it) {
  const de = lerPreco(it.precoDe);
  return [it.detalhe, it.unidade && `por ${it.unidade}`, de != null && `de R$ ${formatarPreco(de)}`, it.selo && `selo “${it.selo}”`, it.destaque && '★ destaque']
    .filter(Boolean)
    .join(' · ');
}

function renderLista() {
  const lista = $('#lista');
  const itens = S.encarte.itens;
  $('#contador').textContent = itens.length || '';
  if (!itens.length) {
    lista.innerHTML = '<div class="vazio"><b>Nenhum produto ainda</b><span>Toque em “+ Novo produto” ou escolha em “Meus produtos”.</span></div>';
    return;
  }
  lista.innerHTML = itens
    .map(
      (it, i) => `
    <div class="item" data-id="${it.id}">
      <button type="button" class="thumb" data-acao="editar" aria-label="Editar ${esc(it.nome)}">${it.foto ? `<img data-foto="${esc(it.foto)}" alt="">` : '<span>sem foto</span>'}</button>
      <button type="button" class="info" data-acao="editar"><b>${esc(it.nome) || 'Sem nome'}</b><small>${esc(resumo(it))}</small></button>
      <label class="preco"><span>R$</span><input value="${esc(it.preco)}" inputmode="decimal" data-acao="preco" aria-label="Preço de ${esc(it.nome)}" placeholder="0,00" maxlength="12" autocomplete="off"></label>
      <div class="mover">
        <button type="button" data-acao="subir" ${i === 0 ? 'disabled' : ''} aria-label="Subir">▲</button>
        <button type="button" data-acao="descer" ${i === itens.length - 1 ? 'disabled' : ''} aria-label="Descer">▼</button>
      </div>
    </div>`
    )
    .join('');
  $$('img[data-foto]', lista).forEach(async (img) => (img.src = await urlDe(img.dataset.foto)));
}

const achar = (id) => S.encarte.itens.find((i) => i.id === id);

$('#lista').addEventListener('click', (e) => {
  const b = e.target.closest('[data-acao]');
  if (!b || b.tagName === 'INPUT') return;
  const id = b.closest('.item')?.dataset.id;
  const itens = S.encarte.itens;
  const i = itens.findIndex((x) => x.id === id);
  if (i < 0) return;
  if (b.dataset.acao === 'editar') abrirItem(id);
  if (b.dataset.acao === 'subir' && i > 0) {
    [itens[i - 1], itens[i]] = [itens[i], itens[i - 1]];
    mudou({ lista: true });
  }
  if (b.dataset.acao === 'descer' && i < itens.length - 1) {
    [itens[i + 1], itens[i]] = [itens[i], itens[i + 1]];
    mudou({ lista: true });
  }
});

$('#lista').addEventListener('input', (e) => {
  if (e.target.dataset.acao !== 'preco') return;
  const it = achar(e.target.closest('.item').dataset.id);
  if (!it) return;
  it.preco = e.target.value;
  mudou();
});

$('#lista').addEventListener('change', (e) => {
  if (e.target.dataset.acao !== 'preco') return;
  const it = achar(e.target.closest('.item').dataset.id);
  if (!it) return;
  const v = lerPreco(e.target.value);
  if (v != null) e.target.value = it.preco = formatarPreco(v);
  if (S.produtos[chave(it.nome)]) guardarNaBiblioteca(it);
  mudou();
});

// ---------------- editar produto ----------------
const dlgItem = $('#dlg-item');
let editandoId = null;
let fotoTemp = null;

function mostrarFoto(id) {
  const box = $('#foto-prev');
  $('#btn-foto-rm').hidden = !id;
  if (!id) {
    box.innerHTML = '<span>Toque para<br>escolher foto</span>';
    return;
  }
  box.innerHTML = '<img alt="">';
  urlDe(id).then((u) => ($('img', box).src = u));
}

function abrirItem(id = null) {
  editandoId = id;
  const it = id ? achar(id) : { nome: '', detalhe: '', preco: '', unidade: '', precoDe: '', selo: '', foto: null, destaque: false };
  $('#dlg-item-titulo').textContent = id ? 'Editar produto' : 'Novo produto';
  $('#f-nome').value = it.nome || '';
  $('#f-detalhe').value = it.detalhe || '';
  $('#f-preco').value = it.preco || '';
  $('#f-unidade').value = it.unidade || '';
  $('#f-de').value = it.precoDe || '';
  $('#f-selo').value = it.selo || '';
  $('#f-destaque').checked = !!it.destaque;
  $('#btn-excluir').hidden = !id;
  $('#f-erro').hidden = true;
  fotoTemp = it.foto || null;
  mostrarFoto(fotoTemp);
  dlgItem.showModal();
  if (!id) setTimeout(() => $('#f-nome').focus(), 50);
}

async function trocarFoto(arquivo) {
  if (!arquivo || !arquivo.type.startsWith('image/')) return toast('Escolha um arquivo de imagem.');
  $('#foto-prev').innerHTML = '<span>Carregando…</span>';
  try {
    fotoTemp = await guardarImagem(arquivo, 1000);
    mostrarFoto(fotoTemp);
  } catch (e) {
    console.error(e);
    mostrarFoto(fotoTemp);
    toast('Não consegui abrir essa imagem.');
  }
}

$('#btn-foto').onclick = $('#foto-prev').onclick = () => $('#foto-arquivo').click();
$('#foto-arquivo').onchange = (e) => {
  trocarFoto(e.target.files[0]);
  e.target.value = '';
};
$('#btn-foto-rm').onclick = () => {
  fotoTemp = null;
  mostrarFoto(null);
};
const fotoArea = $('#foto-area');
fotoArea.addEventListener('dragover', (e) => {
  e.preventDefault();
  fotoArea.classList.add('soltar');
});
fotoArea.addEventListener('dragleave', () => fotoArea.classList.remove('soltar'));
fotoArea.addEventListener('drop', (e) => {
  e.preventDefault();
  fotoArea.classList.remove('soltar');
  trocarFoto(e.dataTransfer.files[0]);
});
document.addEventListener('paste', (e) => {
  if (!dlgItem.open) return;
  const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith('image/'));
  if (f) {
    e.preventDefault();
    trocarFoto(f);
  }
});

// escolheu um produto já salvo pelo nome: completa o resto
$('#f-nome').addEventListener('input', (e) => {
  const p = S.produtos[chave(e.target.value)];
  if (!p || editandoId) return;
  if (!$('#f-detalhe').value) $('#f-detalhe').value = p.detalhe || '';
  if (!$('#f-unidade').value) $('#f-unidade').value = p.unidade || '';
  if (!$('#f-preco').value) $('#f-preco').value = p.preco || '';
  if (!fotoTemp && p.foto) {
    fotoTemp = p.foto;
    mostrarFoto(fotoTemp);
  }
});

$$('.chips').forEach((c) =>
  c.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const alvo = $('#' + c.dataset.alvo);
    alvo.value = alvo.value === b.textContent ? '' : b.textContent;
  })
);

for (const id of ['#f-preco', '#f-de'])
  $(id).addEventListener('change', (e) => {
    const v = lerPreco(e.target.value);
    if (v != null) e.target.value = formatarPreco(v);
  });

$('#form-item').addEventListener('submit', (e) => {
  e.preventDefault();
  const nome = $('#f-nome').value.trim();
  const preco = $('#f-preco').value.trim();
  const erro = $('#f-erro');
  if (!nome) {
    erro.textContent = 'Escreva o nome do produto.';
    erro.hidden = false;
    return $('#f-nome').focus();
  }
  if (lerPreco(preco) == null && !confirm('Sem preço, o encarte mostra “CONSULTE”. Salvar assim mesmo?')) return $('#f-preco').focus();
  const dados = {
    nome,
    detalhe: $('#f-detalhe').value.trim(),
    preco: lerPreco(preco) != null ? formatarPreco(lerPreco(preco)) : '',
    unidade: $('#f-unidade').value.trim(),
    precoDe: lerPreco($('#f-de').value) != null ? formatarPreco(lerPreco($('#f-de').value)) : '',
    selo: $('#f-selo').value.trim(),
    destaque: $('#f-destaque').checked,
    foto: fotoTemp,
  };
  let it;
  if (editandoId) Object.assign((it = achar(editandoId)), dados);
  else S.encarte.itens.push((it = { id: uid(), ...dados }));
  guardarNaBiblioteca(it);
  dlgItem.close();
  mudou({ lista: true });
  limparImagensDepois();
  toast(editandoId ? 'Produto atualizado.' : 'Produto adicionado.');
});

$('#btn-excluir').onclick = () => {
  const it = achar(editandoId);
  if (!it || !confirm(`Tirar “${it.nome}” deste encarte? (Ele continua em Meus produtos.)`)) return;
  S.encarte.itens = S.encarte.itens.filter((x) => x.id !== editandoId);
  dlgItem.close();
  mudou({ lista: true });
  limparImagensDepois();
};

$$('dialog').forEach((d) => {
  d.addEventListener('click', (e) => {
    if (e.target.closest('[data-fechar]') || e.target === d) d.close();
  });
});
dlgItem.addEventListener('close', limparImagensDepois);

$('#btn-novo').onclick = () => abrirItem();

// ---------------- meus produtos ----------------
const dlgMeus = $('#dlg-meus');
const escolhidos = new Set();

function renderMeus() {
  const busca = chave($('#busca-meus').value);
  const noEncarte = new Set(S.encarte.itens.map((i) => chave(i.nome)));
  const lista = Object.entries(S.produtos)
    .filter(([k]) => !busca || k.includes(busca))
    .sort((a, b) => a[1].nome.localeCompare(b[1].nome, 'pt-BR'));
  const caixa = $('#lista-meus');
  if (!Object.keys(S.produtos).length) {
    caixa.innerHTML = '<div class="vazio"><b>Ainda não há produtos salvos</b><span>Todo produto que você cadastrar fica guardado aqui para os próximos encartes, com foto e último preço.</span></div>';
  } else if (!lista.length) {
    caixa.innerHTML = '<div class="vazio"><span>Nada encontrado.</span></div>';
  } else {
    caixa.innerHTML = lista
      .map(([k, p]) => {
        const ja = noEncarte.has(k);
        return `<div class="meu ${ja ? 'ja' : ''}">
          <label>
            <input type="checkbox" value="${esc(k)}" ${ja ? 'disabled' : escolhidos.has(k) ? 'checked' : ''}>
            <span class="thumb">${p.foto ? `<img data-foto="${esc(p.foto)}" alt="">` : ''}</span>
            <span class="info"><b>${esc(p.nome)}</b><small>${ja ? 'já está no encarte' : esc([p.detalhe, p.preco && `último preço R$ ${p.preco}${p.unidade ? ' ' + p.unidade : ''}`].filter(Boolean).join(' · '))}</small></span>
          </label>
          <button type="button" class="apagar" data-apagar="${esc(k)}" aria-label="Apagar ${esc(p.nome)} de Meus produtos">Apagar</button>
        </div>`;
      })
      .join('');
    $$('img[data-foto]', caixa).forEach(async (img) => (img.src = await urlDe(img.dataset.foto)));
  }
  const n = escolhidos.size;
  $('#btn-add-meus').disabled = !n;
  $('#btn-add-meus').textContent = n ? `Adicionar ${n}` : 'Adicionar';
}

$('#btn-meus').onclick = () => {
  escolhidos.clear();
  $('#busca-meus').value = '';
  renderMeus();
  dlgMeus.showModal();
};
$('#busca-meus').addEventListener('input', renderMeus);
$('#lista-meus').addEventListener('change', (e) => {
  if (e.target.type !== 'checkbox') return;
  e.target.checked ? escolhidos.add(e.target.value) : escolhidos.delete(e.target.value);
  renderMeus();
});
$('#lista-meus').addEventListener('click', (e) => {
  const k = e.target.closest('[data-apagar]')?.dataset.apagar;
  if (!k || !confirm(`Apagar “${S.produtos[k]?.nome}” de Meus produtos?`)) return;
  delete S.produtos[k];
  escolhidos.delete(k);
  atualizarDatalist();
  salvar();
  renderMeus();
  limparImagensDepois();
});
$('#btn-add-meus').onclick = () => {
  for (const k of escolhidos) {
    const p = S.produtos[k];
    if (p) S.encarte.itens.push({ id: uid(), nome: p.nome, detalhe: p.detalhe, preco: p.preco, unidade: p.unidade, precoDe: '', selo: '', destaque: false, foto: p.foto });
  }
  toast(`${escolhidos.size} produto${escolhidos.size > 1 ? 's' : ''} adicionado${escolhidos.size > 1 ? 's' : ''}. Confira os preços!`);
  escolhidos.clear();
  dlgMeus.close();
  mudou({ lista: true });
};

$('#btn-limpar').onclick = () => {
  if (!S.encarte.itens.length) return;
  if (!confirm('Limpar a lista para montar um encarte novo? Os produtos continuam salvos em “Meus produtos”.')) return;
  S.encarte.itens.forEach(guardarNaBiblioteca);
  S.encarte.itens = [];
  S.encarte.de = dataISO();
  S.encarte.ate = dataISO(6);
  preencherCampos();
  mudou({ lista: true });
  limparImagensDepois();
};

// ---------------- visual e mercado ----------------
function lerCaminho(c) {
  return c.split('.').reduce((o, k) => o?.[k], S);
}
function gravarCaminho(c, v) {
  const ks = c.split('.');
  const ultimo = ks.pop();
  ks.reduce((o, k) => o[k], S)[ultimo] = v;
}

$$('[data-bind]').forEach((el) =>
  el.addEventListener('input', () => {
    gravarCaminho(el.dataset.bind, el.value);
    if (el.dataset.bind === 'mercado.nome') $('#topo-mercado').textContent = S.mercado.nome;
    mudou();
  })
);

function renderFormato() {
  const f = S.encarte.formato;
  $$('.formato').forEach((b) => b.setAttribute('aria-pressed', b.dataset.formato === f));
  $('#lg-por-pagina').textContent = f === 'story' ? 'Produtos por imagem' : 'Produtos por página';
  $('#dica-paginas').textContent = f === 'story' ? 'imagens' : 'páginas';
  $('#por-pagina').innerHTML = FORMATOS[f].opcoes.map((n) => `<button type="button" data-n="${n}" aria-pressed="${n === porPagina()}">${n}</button>`).join('');
  $('#btn-baixar').textContent = f === 'story' ? 'Baixar imagem' : 'Baixar PDF';
  $('#btn-jpg').hidden = f !== 'a4';
}

$$('.formato').forEach((b) =>
  b.addEventListener('click', () => {
    S.encarte.formato = b.dataset.formato;
    renderFormato();
    mudou();
  })
);
$('#por-pagina').addEventListener('click', (e) => {
  const b = e.target.closest('[data-n]');
  if (!b) return;
  S.encarte.porPagina[S.encarte.formato] = +b.dataset.n;
  renderFormato();
  mudou();
});

function renderTemas() {
  $('#temas').innerHTML =
    Object.entries(TEMAS)
      .map(
        ([id, t]) =>
          `<button type="button" class="tema" data-tema="${id}" aria-pressed="${S.encarte.tema === id}"><span class="bola" style="background:${t.fundo}"><i style="background:${t.preco}"></i></span>${t.nome}</button>`
      )
      .join('') +
    `<button type="button" class="tema" data-tema="custom" aria-pressed="${!TEMAS[S.encarte.tema]}"><span class="bola" style="background:${S.encarte.cores.fundo}"><i style="background:${S.encarte.cores.preco}"></i></span>Minhas cores</button>`;
  const t = TEMAS[S.encarte.tema];
  $('#cor-fundo').value = t ? t.fundo : S.encarte.cores.fundo;
  $('#cor-preco').value = t ? t.preco : S.encarte.cores.preco;
}

$('#temas').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tema]');
  if (!b) return;
  S.encarte.tema = b.dataset.tema;
  renderTemas();
  mudou();
});
for (const [id, campo] of [['#cor-fundo', 'fundo'], ['#cor-preco', 'preco']])
  $(id).addEventListener('input', (e) => {
    const t = TEMAS[S.encarte.tema];
    if (t) S.encarte.cores = { fundo: t.fundo, preco: t.preco };
    S.encarte.cores[campo] = e.target.value;
    S.encarte.tema = 'custom';
    renderTemas();
    mudou();
  });

function renderLogo() {
  const box = $('#logo-prev');
  $('#btn-logo-rm').hidden = !S.mercado.logo;
  $('#btn-logo').textContent = S.mercado.logo ? 'Trocar logo' : 'Escolher logo';
  if (!S.mercado.logo) {
    box.innerHTML = '<span>sem logo</span>';
    return;
  }
  box.innerHTML = '<img alt="Logo do mercado">';
  urlDe(S.mercado.logo).then((u) => ($('img', box).src = u));
}
$('#btn-logo').onclick = () => $('#logo-arquivo').click();
$('#logo-arquivo').onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    S.mercado.logo = await guardarImagem(f, 700);
    renderLogo();
    mudou();
    limparImagensDepois();
  } catch (err) {
    console.error(err);
    toast('Não consegui abrir essa imagem.');
  }
};
$('#btn-logo-rm').onclick = () => {
  S.mercado.logo = null;
  renderLogo();
  mudou();
  limparImagensDepois();
};

function preencherCampos() {
  $$('[data-bind]').forEach((el) => (el.value = lerCaminho(el.dataset.bind) ?? ''));
  $('#topo-mercado').textContent = S.mercado.nome || '';
  renderFormato();
  renderTemas();
  renderLogo();
  atualizarDatalist();
}

// ---------------- cópia de segurança ----------------
const blobParaDataURL = (b) =>
  new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(b);
  });

$('#btn-backup').onclick = async () => {
  ocupado(true, 'Preparando cópia…');
  try {
    const imagens = {};
    for (const id of referenciadas()) {
      const b = await db.imgGet(id);
      if (b) imagens[id] = await blobParaDataURL(b);
    }
    const dados = { app: 'encarte-ofertas', v: 1, salvoEm: new Date().toISOString(), estado: S, imagens };
    baixarArquivo(new Blob([JSON.stringify(dados)], { type: 'application/json' }), `encarte-copia-${dataISO()}.json`);
    toast('Cópia salva. Guarde o arquivo num lugar seguro.');
  } catch (e) {
    toast('Não consegui criar a cópia: ' + e.message);
  } finally {
    ocupado(false);
  }
};
$('#btn-restaurar').onclick = () => $('#backup-arquivo').click();
$('#backup-arquivo').onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const dados = JSON.parse(await f.text());
    if (dados.app !== 'encarte-ofertas' || !dados.estado) throw new Error('esse arquivo não é uma cópia do Encarte');
    if (!confirm('Restaurar a cópia? Os dados atuais deste aparelho serão substituídos.')) return;
    ocupado(true, 'Restaurando…');
    for (const [id, u] of Object.entries(dados.imagens || {})) await db.imgSet(id, await (await fetch(u)).blob());
    bitmaps.clear();
    urls.forEach((u) => u && URL.revokeObjectURL(u));
    urls.clear();
    S = mesclar(estadoPadrao(), dados.estado);
    await salvarAgora();
    preencherCampos();
    renderLista();
    agendarRender();
    toast('Cópia restaurada.');
  } catch (err) {
    toast('Não consegui restaurar: ' + err.message);
  } finally {
    ocupado(false);
  }
};

// ---------------- abas, toast ----------------
function abrirAba(a) {
  if (a === 'previa' && matchMedia('(min-width: 960px)').matches) a = 'produtos';
  document.body.dataset.aba = a;
  $$('.abas [data-aba]').forEach((b) => b.setAttribute('aria-selected', b.dataset.aba === a));
  if (a === 'previa') agendarRender();
}
$$('.abas [data-aba]').forEach((b) => b.addEventListener('click', () => abrirAba(b.dataset.aba)));

let toastTimer;
function toast(msg, acao = null, ms = 3200) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('mostrar');
  t.classList.toggle('clicavel', !!acao);
  t.onclick = acao
    ? () => {
        t.classList.remove('mostrar');
        acao();
      }
    : null;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('mostrar'), ms);
}

$('#btn-baixar').onclick = () => baixar();
$('#btn-jpg').onclick = () => baixar('jpg');
$('#btn-compartilhar').onclick = compartilhar;
try {
  const teste = new File([new Blob(['x'], { type: 'image/jpeg' })], 'x.jpg', { type: 'image/jpeg' });
  $('#btn-compartilhar').hidden = !navigator.canShare?.({ files: [teste] });
} catch {
  /* sem compartilhamento */
}

// ---------------- início ----------------
async function exemplo() {
  const itens = [];
  for (const d of DEMO) {
    let foto = null;
    if (d.foto) {
      try {
        const r = await fetch(`demo/${d.foto}.webp`);
        if (r.ok) foto = await guardarImagem(await r.blob(), 1000);
      } catch (e) {
        console.warn(e);
      }
    }
    itens.push({ id: uid(), nome: d.nome, detalhe: d.detalhe, preco: d.preco, unidade: d.unidade, precoDe: d.precoDe || '', selo: d.selo || '', destaque: false, foto });
  }
  return itens;
}

async function iniciar() {
  let salvo = null;
  try {
    salvo = await db.kvGet('estado');
  } catch (e) {
    console.warn(e);
  }
  if (salvo) S = mesclar(estadoPadrao(), salvo);
  else {
    S = estadoPadrao();
    S.encarte.itens = await exemplo();
    salvarAgora();
  }
  preencherCampos();
  renderLista();
  abrirAba('produtos');
  await carregarFontes('./fonts/');
  fontesProntas = true;
  await renderPrevia();
  document.body.classList.add('pronto');
  if (!db.persistente) toast('Este navegador não deixa salvar. Os dados somem ao fechar.', null, 6000);
  limparImagensDepois();
}

iniciar();
