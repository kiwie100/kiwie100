// Monta um PDF simples: cada página é uma imagem JPEG ocupando a folha A4 inteira.
// Não precisa de biblioteca: o JPEG entra direto no PDF (filtro DCTDecode).

export async function montarPdf(paginas, larguraPt = 595.28, alturaPt = 841.89) {
  const enc = new TextEncoder();
  const partes = [];
  const offs = [];
  let pos = 0;
  const add = (x) => {
    const b = typeof x === 'string' ? enc.encode(x) : x;
    partes.push(b);
    pos += b.length;
  };
  const abre = (id) => {
    offs[id] = pos;
    add(`${id} 0 obj\n`);
  };

  add('%PDF-1.4\n');
  add(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  const n = paginas.length;
  abre(1);
  add('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  abre(2);
  add(`<< /Type /Pages /Kids [${paginas.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] /Count ${n} >>\nendobj\n`);

  for (let i = 0; i < n; i++) {
    const { blob, w, h } = paginas[i];
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const pid = 3 + i * 3, iid = pid + 1, cid = pid + 2;
    abre(pid);
    add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${larguraPt} ${alturaPt}] /Resources << /XObject << /Im${i} ${iid} 0 R >> >> /Contents ${cid} 0 R >>\nendobj\n`);
    abre(iid);
    add(`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.length} >>\nstream\n`);
    add(bytes);
    add('\nendstream\nendobj\n');
    const c = `q ${larguraPt} 0 0 ${alturaPt} 0 0 cm /Im${i} Do Q`;
    abre(cid);
    add(`<< /Length ${c.length} >>\nstream\n${c}\nendstream\nendobj\n`);
  }

  const total = 3 + n * 3;
  const xref = pos;
  let t = `xref\n0 ${total}\n0000000000 65535 f \n`;
  for (let id = 1; id < total; id++) t += `${String(offs[id]).padStart(10, '0')} 00000 n \n`;
  add(t);
  add(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(partes, { type: 'application/pdf' });
}
