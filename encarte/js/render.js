// Desenha o encarte num <canvas>.
// Tudo é medido em "unidades do formato" (story 1080×1920, A4 1240×1754);
// a escala só muda a resolução: pequena na prévia, grande na hora de baixar.

export const FORMATOS = {
  story: {
    nome: 'Story', w: 1080, h: 1920, escala: 1, opcoes: [4, 6, 8, 9], padrao: 6,
    pad: 44, gap: 24, gapRodape: 26, raioY: 230,
  },
  a4: {
    nome: 'A4', w: 1240, h: 1754, escala: 2, opcoes: [6, 9, 12, 16, 20], padrao: 12,
    pad: 40, gap: 18, gapRodape: 20, raioY: 160,
  },
};

const GRADE = { 4: [2, 2], 6: [2, 3], 8: [2, 4], 9: [3, 3], 12: [3, 4], 16: [4, 4], 20: [4, 5] };
export const gradeDe = (n) => GRADE[n] || GRADE[6];

export const TEMAS = {
  vermelho: { nome: 'Vermelho', fundo: '#d9241c', preco: '#ffd60a' },
  amarelo: { nome: 'Amarelo', fundo: '#ffc714', preco: '#d9241c' },
  laranja: { nome: 'Laranja', fundo: '#ef5f0b', preco: '#ffe14d' },
  verde: { nome: 'Hortifruti', fundo: '#178a3c', preco: '#ffd60a' },
  azul: { nome: 'Azul', fundo: '#1456c4', preco: '#ffd60a' },
  natal: { nome: 'Natal', fundo: '#a3121c', preco: '#f2c14e', rodape: '#0f5a33', enfeite: 'estrelas' },
  black: { nome: 'Black', fundo: '#121212', preco: '#ffd60a' },
};

const ANTON = "Anton, Impact, 'Arial Narrow', sans-serif";
const MONT = "Montserrat, 'Segoe UI', Arial, sans-serif";

// ---------- fontes ----------
const capCache = new Map();
export async function carregarFontes(base = './fonts/') {
  const lista = [['Anton', '400', 'anton-400'], ...['500', '600', '700', '800', '900'].map((p) => ['Montserrat', p, 'montserrat-' + p])];
  await Promise.all(
    lista.map(async ([fam, peso, arq]) => {
      try {
        const f = new FontFace(fam, `url(${base}${arq}.woff2) format('woff2')`, { weight: peso });
        await f.load();
        document.fonts.add(f);
      } catch (e) {
        console.warn('fonte não carregou', arq, e);
      }
    })
  );
  capCache.clear();
}

// altura das maiúsculas em relação ao tamanho da fonte (para alinhar texto com precisão)
function cap(ctx, fam, peso) {
  const k = fam + peso;
  if (!capCache.has(k)) {
    ctx.save();
    ctx.font = `${peso} 100px ${fam}`;
    const m = ctx.measureText('H');
    capCache.set(k, (m.actualBoundingBoxAscent || 72) / 100);
    ctx.restore();
  }
  return capCache.get(k);
}

// ---------- preço ----------
export function lerPreco(txt) {
  if (txt == null) return null;
  let s = String(txt).replace(/[^\d.,]/g, '');
  if (!s || !/\d/.test(s)) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if ((s.match(/\./g) || []).length > 1 || /\.\d{3}$/.test(s)) s = s.replace(/\./g, '');
  const v = parseFloat(s);
  return Number.isFinite(v) ? v : null;
}

export function formatarPreco(v) {
  const c = Math.round(v * 100);
  return Math.floor(c / 100).toLocaleString('pt-BR') + ',' + String(c % 100).padStart(2, '0');
}

// ---------- cores ----------
function hex2rgb(h) {
  h = String(h || '#000').replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const rgb2hex = (a) => '#' + a.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
const mix = (a, b, t) => {
  const A = hex2rgb(a), B = hex2rgb(b);
  return rgb2hex(A.map((v, i) => v + (B[i] - v) * t));
};
function lum(h) {
  const w = [0.2126, 0.7152, 0.0722];
  return hex2rgb(h).reduce((s, v, i) => {
    v /= 255;
    return s + w[i] * (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  }, 0);
}
const contraste = (a, b) => {
  const x = lum(a), y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

export function paleta(enc) {
  const t = TEMAS[enc.tema];
  const fundo = t ? t.fundo : enc.cores?.fundo || '#d9241c';
  const preco = t ? t.preco : enc.cores?.preco || '#ffd60a';
  const escuro = lum(fundo) < 0.3;
  const precoEscuro = lum(preco) < 0.3;
  const P = { fundo, preco, enfeite: t?.enfeite || null };
  P.raio = mix(fundo, '#ffffff', escuro ? 0.07 : 0.3);
  P.vinheta = escuro ? 'rgba(0,0,0,0.24)' : 'rgba(110,50,0,0.14)';
  P.titulo = escuro ? '#ffffff' : precoEscuro ? preco : '#151515';
  P.tituloSombra = escuro ? mix(fundo, '#000000', 0.5) : mix(fundo, '#000000', 0.22);
  P.nomeMercado = P.titulo;
  P.precoTexto = lum(preco) > 0.4 ? (escuro ? mix(fundo, '#000000', 0.12) : '#151515') : '#ffffff';
  P.selo = escuro ? fundo : precoEscuro ? preco : '#151515';
  P.rodape = t?.rodape || (lum(fundo) < 0.02 ? '#262626' : escuro ? mix(fundo, '#000000', 0.4) : precoEscuro ? preco : '#1a1a1a');
  P.rodapeTexto = '#ffffff';
  P.rodapeDestaque = contraste(preco, P.rodape) >= 3 ? preco : contraste(fundo, P.rodape) >= 3 ? fundo : '#ffffff';
  P.pilula = escuro ? 'rgba(0,0,0,0.30)' : P.rodape;
  P.pilulaTexto = '#ffffff';
  return P;
}

// ---------- paginação ----------
// Preenche a grade linha a linha; produto em destaque ocupa 2 colunas.
export function paginar(itens, cols, rows) {
  const paginas = [];
  let pg = null, occ = null;
  const nova = () => {
    pg = { cells: [] };
    occ = Array.from({ length: rows }, () => Array(cols).fill(false));
    paginas.push(pg);
  };
  const achar = (span) => {
    for (let r = 0; r < rows; r++)
      for (let c = 0; c + span <= cols; c++) {
        let ok = true;
        for (let k = 0; k < span; k++) if (occ[r][c + k]) ok = false;
        if (ok) return [r, c];
      }
    return null;
  };
  for (const item of itens) {
    const span = item.destaque && cols >= 2 ? 2 : 1;
    if (!pg) nova();
    let pos = achar(span);
    if (!pos) {
      nova();
      pos = achar(span);
    }
    const [r, c] = pos;
    for (let k = 0; k < span; k++) occ[r][c + k] = true;
    pg.cells.push({ item, r, c, span });
  }
  if (!paginas.length) paginas.push({ cells: [] });
  return paginas;
}

// ---------- utilidades de desenho ----------
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function rr(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function sombra(ctx, k, blur, dy, cor = 'rgba(0,0,0,0.28)') {
  ctx.shadowColor = cor;
  ctx.shadowBlur = blur * k;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = dy * k;
}
function semSombra(ctx) {
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
}

// uma linha de texto que encolhe se não couber; devolve o tamanho usado
function linha(ctx, txt, { peso, fam = MONT, x, base, maxW, size, alinhar = 'left' }) {
  ctx.font = `${peso} ${size}px ${fam}`;
  const w = ctx.measureText(txt).width;
  if (w > maxW) {
    size *= maxW / w;
    ctx.font = `${peso} ${size}px ${fam}`;
  }
  ctx.textAlign = alinhar;
  ctx.fillText(txt, x, base);
  return size;
}

function quebrar(ctx, texto, maxW) {
  const palavras = texto.split(/\s+/).filter(Boolean);
  const linhas = [];
  let atual = '';
  for (const p of palavras) {
    const t = atual ? atual + ' ' + p : p;
    if (!atual || ctx.measureText(t).width <= maxW) atual = t;
    else {
      linhas.push(atual);
      atual = p;
    }
  }
  if (atual) linhas.push(atual);
  return linhas;
}

// distribui as palavras para as linhas ficarem parecidas (evita "TIPO / 1")
function equilibrar(ctx, texto, linhas, maxW) {
  if (linhas.length < 2) return linhas;
  let lo = 0, hi = maxW, melhor = linhas;
  for (let i = 0; i < 14; i++) {
    const meio = (lo + hi) / 2;
    const l = quebrar(ctx, texto, meio);
    if (l.length <= linhas.length && l.every((x) => ctx.measureText(x).width <= meio + 0.5)) {
      melhor = l;
      hi = meio;
    } else lo = meio;
  }
  return melhor;
}

// acha o maior tamanho em que o texto cabe em até maxLinhas linhas
function ajustar(ctx, texto, { peso, fam = MONT, maxW, maxLinhas, maxSize, minSize, lh = 1.12 }) {
  for (let s = maxSize; s >= minSize; s -= Math.max(0.5, s * 0.04)) {
    ctx.font = `${peso} ${s}px ${fam}`;
    const linhas = quebrar(ctx, texto, maxW);
    if (linhas.length <= maxLinhas && linhas.every((l) => ctx.measureText(l).width <= maxW)) return { size: s, linhas: equilibrar(ctx, texto, linhas, maxW), lh };
  }
  let s = minSize;
  ctx.font = `${peso} ${s}px ${fam}`;
  let linhas = quebrar(ctx, texto, maxW);
  if (linhas.length > maxLinhas) {
    linhas = linhas.slice(0, maxLinhas);
    let u = linhas[maxLinhas - 1];
    while (u.length > 1 && ctx.measureText(u + '…').width > maxW) u = u.slice(0, -1);
    linhas[maxLinhas - 1] = u.trim() + '…';
  }
  const larg = Math.max(...linhas.map((l) => ctx.measureText(l).width));
  if (larg > maxW) s *= maxW / larg; // palavra única muito comprida
  return { size: s, linhas, lh };
}

function desenharImagem(ctx, bmp, b) {
  const s = Math.min(b.w / bmp.width, b.h / bmp.height);
  const dw = bmp.width * s, dh = bmp.height * s;
  ctx.drawImage(bmp, b.x + (b.w - dw) / 2, b.y + (b.h - dh) / 2, dw, dh);
}

function semFoto(ctx, b) {
  if (b.w < 10 || b.h < 10) return;
  const s = Math.min(b.w, b.h) * 0.42;
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2 + s * 0.1;
  ctx.save();
  ctx.strokeStyle = '#ddd6cc';
  ctx.lineWidth = s * 0.07;
  ctx.lineJoin = 'round';
  rr(ctx, cx - s / 2, cy - s * 0.32, s, s * 0.78, s * 0.1);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy - s * 0.32, s * 0.22, Math.PI, 0);
  ctx.stroke();
  ctx.restore();
}

// ---------- preço em destaque: R$ 19,⁹⁰ kg ----------
function desenharPreco(ctx, box, item, cor, alinhar = 'center') {
  const v = lerPreco(item.preco);
  ctx.fillStyle = cor;
  ctx.textBaseline = 'alphabetic';
  const cM9 = cap(ctx, MONT, 900);
  if (v == null) {
    const s = Math.min(box.h * 0.42, box.w * 0.16);
    linha(ctx, 'CONSULTE', { peso: 900, x: box.x + box.w / 2, base: box.y + box.h / 2 + (cM9 * s) / 2, maxW: box.w * 0.9, size: s, alinhar: 'center' });
    return;
  }
  const cents = Math.round(v * 100);
  const inteiro = Math.floor(cents / 100).toLocaleString('pt-BR');
  const dec = ',' + String(cents % 100).padStart(2, '0');
  const un = String(item.unidade || '').trim();
  const cA = cap(ctx, ANTON, 400), cM8 = cap(ctx, MONT, 800);

  const medir = (dH) => {
    const m = { dH, sInt: dH / cA, sRs: (dH * 0.3) / cM9, sDec: (dH * 0.5) / cA, sUn: (dH * 0.22) / cM8, g1: dH * 0.07, g2: dH * 0.05 };
    ctx.font = `400 ${m.sInt}px ${ANTON}`;
    m.wInt = ctx.measureText(inteiro).width;
    ctx.font = `900 ${m.sRs}px ${MONT}`;
    m.wRs = ctx.measureText('R$').width;
    ctx.font = `400 ${m.sDec}px ${ANTON}`;
    m.wDec = ctx.measureText(dec).width;
    ctx.font = `800 ${m.sUn}px ${MONT}`;
    m.wUn = un ? ctx.measureText(un).width : 0;
    m.col = Math.max(m.wDec, m.wUn);
    m.total = m.wRs + m.g1 + m.wInt + m.g2 + m.col;
    return m;
  };
  let m = medir(box.h * 0.84);
  const maxW = box.w * 0.94;
  if (m.total > maxW) m = medir(m.dH * (maxW / m.total));

  let x = alinhar === 'center' ? box.x + (box.w - m.total) / 2 : box.x + box.w * 0.03;
  const base = box.y + box.h / 2 + m.dH / 2;
  const topo = base - m.dH;
  ctx.textAlign = 'left';
  ctx.font = `900 ${m.sRs}px ${MONT}`;
  ctx.fillText('R$', x, topo + m.dH * 0.3);
  x += m.wRs + m.g1;
  ctx.font = `400 ${m.sInt}px ${ANTON}`;
  ctx.fillText(inteiro, x, base);
  x += m.wInt + m.g2;
  ctx.font = `400 ${m.sDec}px ${ANTON}`;
  ctx.fillText(dec, x + (m.col - m.wDec) / 2, topo + m.dH * 0.5);
  if (un) {
    ctx.font = `800 ${m.sUn}px ${MONT}`;
    ctx.fillText(un, x + (m.col - m.wUn) / 2, base);
  }
}

// "DE R$ 46,90" riscado
function desenharDe(ctx, txt, x, base, size, maxW, alinhar) {
  ctx.fillStyle = '#7a746d';
  const s = linha(ctx, txt, { peso: 700, x, base, maxW, size, alinhar });
  const w = ctx.measureText(txt).width;
  const x0 = alinhar === 'center' ? x - w / 2 : x;
  const preco = txt.indexOf('R$');
  const xr = x0 + (preco > 0 ? ctx.measureText(txt.slice(0, preco)).width : 0);
  ctx.strokeStyle = '#d42a20';
  ctx.lineWidth = Math.max(1.5, s * 0.11);
  ctx.beginPath();
  ctx.moveTo(xr - s * 0.1, base - s * 0.33);
  ctx.lineTo(x0 + w + s * 0.1, base - s * 0.33);
  ctx.stroke();
}

function desenharSelo(ctx, k, x, y, w, h, texto, pal) {
  const T = texto.trim().toUpperCase();
  if (!T) return;
  let s = clamp(Math.min(w, h) * 0.065, 11, 30);
  ctx.font = `900 ${s}px ${MONT}`;
  let tw = ctx.measureText(T).width;
  const lim = w * 0.62;
  if (tw > lim) {
    s *= lim / tw;
    tw = lim;
    ctx.font = `900 ${s}px ${MONT}`;
  }
  const bh = s * 2, bw = tw + s * 1.6;
  ctx.save();
  ctx.translate(x + Math.min(w, h) * 0.04, y + Math.min(w, h) * 0.045);
  ctx.rotate(-0.06);
  sombra(ctx, k, 8, 3, 'rgba(0,0,0,0.25)');
  ctx.fillStyle = pal.selo;
  rr(ctx, 0, 0, bw, bh, bh / 2);
  ctx.fill();
  semSombra(ctx);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.fillText(T, bw / 2, bh / 2 + (cap(ctx, MONT, 900) * s) / 2);
  ctx.restore();
}

// ---------- cartão do produto ----------
function desenharCartao(ctx, k, r, item, pal, imgs) {
  const { x, y, w, h } = r;
  const raio = clamp(Math.min(w, h) * 0.07, 12, 30);
  ctx.save();
  sombra(ctx, k, 24, 8, 'rgba(0,0,0,0.30)');
  ctx.fillStyle = '#ffffff';
  rr(ctx, x, y, w, h, raio);
  ctx.fill();
  ctx.restore();

  const bmp = item.foto ? imgs.get(item.foto) : null;
  if (w / h > 1.45) cartaoDeitado(ctx, k, r, raio, item, pal, bmp);
  else cartaoEmPe(ctx, k, r, raio, item, pal, bmp);
  if (item.selo) desenharSelo(ctx, k, x, y, w, h, item.selo, pal);
}

function nomeDe(item) {
  return String(item.nome || '').trim().toUpperCase() || 'PRODUTO';
}

function cartaoEmPe(ctx, k, { x, y, w, h }, raio, item, pal, bmp) {
  const p = w * 0.055;
  const faixaH = Math.min(h * 0.29, w * 0.36);
  const faixaY = y + h - faixaH;
  const cM7 = cap(ctx, MONT, 700), cM8 = cap(ctx, MONT, 800);

  // faixa do preço no pé do cartão
  ctx.save();
  rr(ctx, x, y, w, h, raio);
  ctx.clip();
  ctx.fillStyle = pal.preco;
  ctx.fillRect(x, faixaY, w, faixaH);
  ctx.restore();
  desenharPreco(ctx, { x: x + p, y: faixaY + faixaH * 0.1, w: w - 2 * p, h: faixaH * 0.8 }, item, pal.precoTexto, 'center');

  const sNome = Math.min(w * 0.085, h * 0.075);
  let yb = faixaY - h * 0.035;
  const cx = x + w / 2;

  const de = lerPreco(item.precoDe);
  if (de != null) {
    const s = sNome * 0.72;
    desenharDe(ctx, 'DE R$ ' + formatarPreco(de), cx, yb, s, w - 2 * p, 'center');
    yb -= cM7 * s + h * 0.025;
  }
  const det = String(item.detalhe || '').trim();
  if (det) {
    const s = sNome * 0.7;
    yb -= s * 0.2;
    ctx.fillStyle = '#6b655f';
    linha(ctx, det, { peso: 600, x: cx, base: yb, maxW: w - 2 * p, size: s, alinhar: 'center' });
    yb -= cap(ctx, MONT, 600) * s + h * 0.022;
  }
  const n = ajustar(ctx, nomeDe(item), { peso: 800, maxW: w - 2 * p, maxLinhas: 2, maxSize: sNome, minSize: sNome * 0.6, lh: 1.1 });
  ctx.fillStyle = '#1b1917';
  ctx.font = `800 ${n.size}px ${MONT}`;
  ctx.textAlign = 'center';
  n.linhas.forEach((l, i) => ctx.fillText(l, cx, yb - (n.linhas.length - 1 - i) * n.size * n.lh));
  const topoNome = yb - (n.linhas.length - 1) * n.size * n.lh - cM8 * n.size;

  const box = { x: x + p, y: y + p, w: w - 2 * p, h: topoNome - h * 0.03 - (y + p) };
  if (box.h > 4) (bmp ? desenharImagem(ctx, bmp, box) : semFoto(ctx, box));
}

function cartaoDeitado(ctx, k, { x, y, w, h }, raio, item, pal, bmp) {
  const p = h * 0.075;
  const imgW = (w - 2 * p) * 0.46;
  const box = { x: x + p, y: y + p, w: imgW, h: h - 2 * p };
  bmp ? desenharImagem(ctx, bmp, box) : semFoto(ctx, box);

  const cx0 = x + p + imgW + p * 0.9;
  const cw = x + w - p - cx0;
  const precoH = Math.min(h * 0.34, cw * 0.36);
  const cM7 = cap(ctx, MONT, 700), cM8 = cap(ctx, MONT, 800);

  const sNome = Math.min(h * 0.13, cw * 0.11);
  const n = ajustar(ctx, nomeDe(item), { peso: 800, maxW: cw, maxLinhas: 3, maxSize: sNome, minSize: sNome * 0.55, lh: 1.1 });
  const det = String(item.detalhe || '').trim();
  const sDet = n.size * 0.72;
  const de = lerPreco(item.precoDe);
  const sDe = n.size * 0.72;

  const hNome = cM8 * n.size + (n.linhas.length - 1) * n.size * n.lh;
  const hDet = det ? h * 0.04 + cap(ctx, MONT, 600) * sDet + sDet * 0.2 : 0;
  const hDe = de != null ? h * 0.045 + cM7 * sDe : 0;
  const gapP = h * 0.06;
  const total = hNome + hDet + hDe + gapP + precoH;
  let yy = y + Math.max(p, (h - total) / 2);

  ctx.fillStyle = '#1b1917';
  ctx.font = `800 ${n.size}px ${MONT}`;
  ctx.textAlign = 'left';
  n.linhas.forEach((l, i) => ctx.fillText(l, cx0, yy + cM8 * n.size + i * n.size * n.lh));
  yy += hNome;
  if (det) {
    ctx.fillStyle = '#6b655f';
    linha(ctx, det, { peso: 600, x: cx0, base: yy + h * 0.04 + cap(ctx, MONT, 600) * sDet, maxW: cw, size: sDet });
    yy += hDet;
  }
  if (de != null) {
    desenharDe(ctx, 'DE R$ ' + formatarPreco(de), cx0, yy + h * 0.045 + cM7 * sDe, sDe, cw, 'left');
    yy += hDe;
  }
  yy += gapP;
  const pb = { x: cx0, y: Math.min(yy, y + h - p - precoH), w: cw, h: precoH };
  ctx.save();
  sombra(ctx, k, 10, 4, 'rgba(0,0,0,0.18)');
  ctx.fillStyle = pal.preco;
  rr(ctx, pb.x, pb.y, pb.w, pb.h, pb.h * 0.2);
  ctx.fill();
  ctx.restore();
  desenharPreco(ctx, { x: pb.x + pb.w * 0.04, y: pb.y + pb.h * 0.12, w: pb.w * 0.92, h: pb.h * 0.76 }, item, pal.precoTexto, 'center');
}

// ---------- fundo, cabeçalho e rodapé ----------
function fundo(ctx, F, pal) {
  const W = F.w, H = F.h, cx = W / 2, cy = F.raioY;
  ctx.fillStyle = pal.fundo;
  ctx.fillRect(0, 0, W, H);
  const n = 36, R = Math.hypot(W, H) * 1.1;
  ctx.fillStyle = pal.raio;
  ctx.beginPath();
  for (let i = 0; i < n; i += 2) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + R * Math.cos(a0), cy + R * Math.sin(a0));
    ctx.lineTo(cx + R * Math.cos(a1), cy + R * Math.sin(a1));
    ctx.closePath();
  }
  ctx.fill();
  const g = ctx.createRadialGradient(cx, cy, W * 0.15, cx, cy, Math.hypot(W, H) * 0.85);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, pal.vinheta);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

function estrelas(ctx, F) {
  let a = 1234567;
  const rnd = () => {
    a = (a * 16807) % 2147483647;
    return a / 2147483647;
  };
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  for (let i = 0; i < 34; i++) {
    const x = rnd() * F.w, y = rnd() * F.h, s = 5 + rnd() * 13;
    ctx.beginPath();
    ctx.moveTo(x, y - s);
    ctx.quadraticCurveTo(x, y, x + s, y);
    ctx.quadraticCurveTo(x, y, x, y + s);
    ctx.quadraticCurveTo(x, y, x - s, y);
    ctx.quadraticCurveTo(x, y, x, y - s);
    ctx.fill();
  }
}

function medirTitulo(ctx, txt, maxW, maxH) {
  const cA = cap(ctx, ANTON, 400);
  ctx.font = `400 100px ${ANTON}`;
  const w100 = ctx.measureText(txt).width || 1;
  const size = Math.min((maxW / w100) * 100, maxH / cA);
  return { size, h: cA * size };
}

function desenharTitulo(ctx, txt, cx, base, size, pal) {
  ctx.font = `400 ${size}px ${ANTON}`;
  ctx.textAlign = 'center';
  const d = size * 0.045;
  ctx.fillStyle = pal.tituloSombra;
  ctx.fillText(txt, cx + d, base + d);
  ctx.fillStyle = pal.titulo;
  ctx.fillText(txt, cx, base);
}

function faixa(ctx, k, txt, cx, y, h, maxW, pal) {
  let s = h * 0.5;
  ctx.font = `900 ${s}px ${MONT}`;
  let tw = ctx.measureText(txt).width;
  const lim = maxW - h * 1.2;
  if (tw > lim) {
    s *= lim / tw;
    tw = lim;
  }
  const w = tw + h * 1.1;
  ctx.save();
  ctx.translate(cx, y + h / 2);
  ctx.rotate(-0.035);
  sombra(ctx, k, 12, 5, 'rgba(0,0,0,0.25)');
  ctx.fillStyle = pal.preco;
  rr(ctx, -w / 2, -h / 2, w, h, h * 0.22);
  ctx.fill();
  semSombra(ctx);
  ctx.fillStyle = pal.precoTexto;
  ctx.font = `900 ${s}px ${MONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(txt, 0, (cap(ctx, MONT, 900) * s) / 2);
  ctx.restore();
}

function pilula(ctx, txt, cx, y, h, maxW, pal) {
  let s = h * 0.4;
  ctx.font = `800 ${s}px ${MONT}`;
  let tw = ctx.measureText(txt).width;
  const lim = maxW - h;
  if (tw > lim) {
    s *= lim / tw;
    tw = lim;
  }
  const w = tw + h * 1.1;
  ctx.fillStyle = pal.pilula;
  rr(ctx, cx - w / 2, y, w, h, h / 2);
  ctx.fill();
  ctx.fillStyle = pal.pilulaTexto;
  ctx.font = `800 ${s}px ${MONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(txt, cx, y + h / 2 + (cap(ctx, MONT, 800) * s) / 2);
}

export function textoValidade(de, ate) {
  const f = (s) => {
    const [, m, d] = String(s).split('-');
    return `${d}/${m}`;
  };
  if (de && ate) {
    if (de === ate) return `OFERTAS VÁLIDAS SOMENTE DIA ${f(de)}`;
    return `OFERTAS VÁLIDAS DE ${f(de)} A ${f(ate)}`;
  }
  if (ate) return `OFERTAS VÁLIDAS ATÉ ${f(ate)}`;
  if (de) return `OFERTAS A PARTIR DE ${f(de)}`;
  return '';
}

function placaLogo(ctx, k, x, y, L, logo) {
  ctx.save();
  sombra(ctx, k, 22, 8, 'rgba(0,0,0,0.3)');
  ctx.fillStyle = '#ffffff';
  rr(ctx, x, y, L, L, L * 0.14);
  ctx.fill();
  ctx.restore();
  const m = L * 0.08;
  desenharImagem(ctx, logo, { x: x + m, y: y + m, w: L - 2 * m, h: L - 2 * m });
}

function cabecalho(ctx, k, F, enc, mer, pal, logo) {
  const story = F.id === 'story';
  const G = story
    ? { top: 96, L: 250, gc: 36, rib: 82, rg: 22, pill: 66, gap: 28, nome: 46, tMax: 205 }
    : { top: 50, L: 220, gc: 34, rib: 70, rg: 18, pill: 56, gap: 22, nome: 40, tMax: 170 };
  const W = F.w, pad = F.pad;
  const titulo = String(enc.titulo || '').trim().toUpperCase();
  const sub = String(enc.subtitulo || '').trim().toUpperCase();
  ctx.textBaseline = 'alphabetic';
  let baixo;
  if (logo) {
    const L = G.L;
    placaLogo(ctx, k, pad, G.top, L, logo);
    const x0 = pad + L + G.gc, cw = W - pad - x0, cx = x0 + cw / 2;
    const t = titulo ? medirTitulo(ctx, titulo, cw * 0.96, Math.min(G.tMax, L - (sub ? G.rib + G.rg : 0) - 14)) : { h: 0 };
    const blocoH = t.h + (sub ? (titulo ? G.rg : 0) + G.rib : 0);
    let yy = G.top + (L - blocoH) / 2;
    if (titulo) {
      desenharTitulo(ctx, titulo, cx, yy + t.h, t.size, pal);
      yy += t.h + G.rg;
    }
    if (sub) faixa(ctx, k, sub, cx, yy, G.rib, cw, pal);
    baixo = G.top + L;
  } else {
    let yy = G.top;
    const cx = W / 2, cw = W - 2 * pad;
    const nome = String(mer.nome || '').trim().toUpperCase();
    if (nome) {
      const c = cap(ctx, MONT, 900);
      ctx.fillStyle = pal.nomeMercado;
      linha(ctx, nome, { peso: 900, x: cx, base: yy + c * G.nome, maxW: cw, size: G.nome, alinhar: 'center' });
      yy += c * G.nome + 26;
    }
    if (titulo) {
      const t = medirTitulo(ctx, titulo, cw * 0.94, G.tMax);
      desenharTitulo(ctx, titulo, cx, yy + t.h, t.size, pal);
      yy += t.h + G.rg;
    }
    if (sub) {
      faixa(ctx, k, sub, cx, yy, G.rib, cw, pal);
      yy += G.rib;
    }
    baixo = yy;
  }
  const val = textoValidade(enc.de, enc.ate);
  if (val) {
    const py = baixo + G.gap;
    pilula(ctx, val, W / 2, py, G.pill, W - 2 * pad, pal);
    baixo = py + G.pill;
  }
  return baixo + G.gap;
}

// o rodapé cresce conforme as linhas (endereço, contatos, aviso)
function prepararRodape(ctx, F, mer, pal, total) {
  const story = F.id === 'story';
  const G = story
    ? { faixa: 10, safe: 84, s1: 34, s3: 23, g: 14, badge: 44, padV: 26, min: 200 }
    : { faixa: 8, safe: 0, s1: 26, s3: 17, g: 10, badge: 34, padV: 18, min: 108 };
  const temBadge = total > 1;
  const folga = temBadge ? G.badge * 2 + 24 : 0;
  const maxW = F.w - 2 * (F.pad + folga);
  const l1 = String(mer.endereco || '').trim() || String(mer.nome || '').trim();
  const zap = String(mer.whatsapp || '').trim();
  const insta = String(mer.instagram || '').trim().replace(/^@+/, '');
  const contatos = [zap && `WhatsApp ${zap}`, insta && '@' + insta].filter(Boolean).join('   •   ');
  const aviso = String(mer.aviso || '').trim();

  const cM8 = cap(ctx, MONT, 800), cM5 = cap(ctx, MONT, 500);
  const linhas = [];
  if (l1) linhas.push({ t: l1, peso: 800, s: G.s1, cor: pal.rodapeTexto, c: cM8 });
  if (contatos) linhas.push({ t: contatos, peso: 800, s: G.s1, cor: pal.rodapeDestaque, c: cM8 });
  if (aviso) {
    const a = ajustar(ctx, aviso, { peso: 500, maxW, maxLinhas: 2, maxSize: G.s3, minSize: G.s3 * 0.8, lh: 1.3 });
    a.linhas.forEach((t, i) => linhas.push({ t, peso: 500, s: a.size, cor: 'rgba(255,255,255,0.8)', c: cM5, junto: i > 0 }));
  }
  const alt = linhas.reduce((s, l, i) => s + l.c * l.s + (i ? (l.junto ? l.s * 0.45 : G.g) : 0), 0);
  const h = Math.max(G.min, G.faixa + 2 * G.padV + alt + G.safe);
  return { G, linhas, alt, h, maxW, temBadge };
}

function rodape(ctx, F, R, pal, idx, total) {
  const { G } = R;
  const W = F.w, H = F.h, top = H - R.h;
  ctx.fillStyle = pal.rodape;
  ctx.fillRect(0, top, W, R.h);
  ctx.fillStyle = pal.preco;
  ctx.fillRect(0, top, W, G.faixa);

  const areaTop = top + G.faixa, areaBot = H - G.safe;
  let yy = areaTop + (areaBot - areaTop - R.alt) / 2;
  R.linhas.forEach((l, i) => {
    if (i) yy += l.junto ? l.s * 0.45 : G.g;
    yy += l.c * l.s;
    ctx.fillStyle = l.cor;
    linha(ctx, l.t, { peso: l.peso, x: W / 2, base: yy, maxW: R.maxW, size: l.s, alinhar: 'center' });
  });

  if (R.temBadge) {
    const cx = W - F.pad - G.badge, cy = (areaTop + areaBot) / 2;
    ctx.fillStyle = pal.preco;
    ctx.beginPath();
    ctx.arc(cx, cy, G.badge, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = pal.precoTexto;
    const s = G.badge * 0.62;
    linha(ctx, `${idx + 1}/${total}`, { peso: 900, x: cx, base: cy + (cap(ctx, MONT, 900) * s) / 2, maxW: G.badge * 1.6, size: s, alinhar: 'center' });
  }
}

// ---------- página completa ----------
// o: { formato, escala, pagina, indice, total, grade:[cols,rows], encarte, mercado, imagens: Map, logo, previa }
export function desenharPagina(ctx, o) {
  const F = { ...FORMATOS[o.formato], id: o.formato };
  const k = o.escala;
  ctx.setTransform(k, 0, 0, k, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.textBaseline = 'alphabetic';
  semSombra(ctx);
  const pal = paleta(o.encarte);

  fundo(ctx, F, pal);
  if (pal.enfeite === 'estrelas') estrelas(ctx, F);
  const gTop = cabecalho(ctx, k, F, o.encarte, o.mercado, pal, o.logo);
  const R = prepararRodape(ctx, F, o.mercado, pal, o.total);
  const gBot = F.h - R.h - F.gapRodape;

  const [cols, rows] = o.grade;
  const gw = F.w - 2 * F.pad, gh = gBot - gTop;
  const cw = (gw - (cols - 1) * F.gap) / cols;
  const rhN = (gh - (rows - 1) * F.gap) / rows;
  const cells = o.pagina.cells;

  if (!cells.length) {
    if (o.previa) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 4;
      ctx.setLineDash([16, 12]);
      rr(ctx, F.pad, gTop, gw, gh, 28);
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = pal.titulo;
      linha(ctx, 'Adicione produtos na aba Produtos', { peso: 800, x: F.w / 2, base: gTop + gh / 2, maxW: gw * 0.8, size: F.id === 'story' ? 44 : 40, alinhar: 'center' });
    }
  } else {
    const usadas = Math.max(...cells.map((c) => c.r)) + 1;
    let rh = rhN, oy = 0;
    if (usadas < rows) {
      rh = Math.min((gh - (usadas - 1) * F.gap) / usadas, rhN * 1.3);
      oy = (gh - (usadas * rh + (usadas - 1) * F.gap)) / 2;
    }
    const ult = cells.filter((c) => c.r === usadas - 1);
    const nUlt = ult.reduce((s, c) => s + c.span, 0);
    const fim = Math.max(...ult.map((c) => c.c + c.span));
    const ox = nUlt === fim && nUlt < cols ? ((cols - nUlt) * (cw + F.gap)) / 2 : 0;
    for (const c of cells) {
      const r = {
        x: F.pad + c.c * (cw + F.gap) + (c.r === usadas - 1 ? ox : 0),
        y: gTop + oy + c.r * (rh + F.gap),
        w: c.span * cw + (c.span - 1) * F.gap,
        h: rh,
      };
      desenharCartao(ctx, k, r, c.item, pal, o.imagens);
    }
  }
  rodape(ctx, F, R, pal, o.indice, o.total);
}
