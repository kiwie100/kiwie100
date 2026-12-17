// Guarda tudo no próprio aparelho (IndexedDB): os dados em "kv" e as fotos em "img".
// Se o navegador não deixar (ex.: aba anônima antiga), funciona só na memória.

const NOME = 'encarte-ofertas';
let dbp = null;
const mem = { kv: new Map(), img: new Map() };
export let persistente = true;

function abrir() {
  if (!dbp)
    dbp = new Promise((res, rej) => {
      if (!('indexedDB' in window)) return rej(new Error('sem IndexedDB'));
      const r = indexedDB.open(NOME, 1);
      r.onupgradeneeded = () => {
        r.result.createObjectStore('kv');
        r.result.createObjectStore('img');
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
      r.onblocked = () => rej(new Error('banco bloqueado'));
    }).catch((e) => {
      console.warn('Sem IndexedDB, usando memória', e);
      persistente = false;
      return null;
    });
  return dbp;
}

async function op(loja, modo, fn, fallback) {
  const db = await abrir();
  if (!db) return fallback(mem[loja]);
  return new Promise((res, rej) => {
    const t = db.transaction(loja, modo);
    const req = fn(t.objectStore(loja));
    t.oncomplete = () => res(req ? req.result : undefined);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
}

export const kvGet = (k) => op('kv', 'readonly', (s) => s.get(k), (m) => m.get(k));
export const kvSet = (k, v) => op('kv', 'readwrite', (s) => s.put(v, k), (m) => void m.set(k, structuredClone(v)));
export const imgGet = (k) => op('img', 'readonly', (s) => s.get(k), (m) => m.get(k));
export const imgSet = (k, b) => op('img', 'readwrite', (s) => s.put(b, k), (m) => void m.set(k, b));
export const imgDel = (k) => op('img', 'readwrite', (s) => s.delete(k), (m) => void m.delete(k));
export const imgChaves = () => op('img', 'readonly', (s) => s.getAllKeys(), (m) => [...m.keys()]);
