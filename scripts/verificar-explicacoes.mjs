// Confere data/explicacoes.json antes de publicar.
// Uso: npm run verificar   |   npm run verificar -- --links   (também abre cada fonte)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const AREAS_PAGAS = ['app.medway.com.br', 'med.estrategia.com', 'sso.medcof.com.br'];
const ehTexto = (v) => typeof v === 'string' && v.trim() !== '';
const ehData = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Erros de uma explicação em relação à sua questão. Lista vazia = pode publicar. */
export function validarExplicacao(item, questao) {
  if (!questao) return ['questão não existe no banco'];
  if (!item || typeof item !== 'object') return ['explicação não é um objeto'];
  const erros = [];
  if (questao.anulada || !questao.gabarito) erros.push('questão anulada ou sem gabarito');
  else if (item.gabarito !== questao.gabarito) erros.push(`gabarito diferente do oficial (${questao.gabarito})`);

  const textos = item.alternativas || {};
  const letras = questao.alternativas.map((a) => a.letra);
  for (const l of letras) if (!ehTexto(textos[l])) erros.push(`alternativa ${l} sem texto`);
  for (const l of Object.keys(textos)) if (!letras.includes(l)) erros.push(`alternativa ${l} não existe na questão`);
  if (!ehTexto(item.guardar)) erros.push('guardar vazio');
  if (!ehTexto(item.tema)) erros.push('tema vazio');

  const fontes = Array.isArray(item.fontes) ? item.fontes : [];
  if (!fontes.some((f) => f.tipo === 'medica')) erros.push('sem fonte médica');
  for (const f of fontes) {
    if (!['medica', 'resolucao'].includes(f.tipo)) erros.push(`tipo de fonte inválido: ${f.tipo}`);
    if (!ehTexto(f.titulo)) erros.push('fonte sem título');
    if (!ehData(f.lida_em)) erros.push('fonte sem data em lida_em');
    let url = null;
    try { url = new URL(f.url); } catch { /* tratado abaixo */ }
    if (!url || !['http:', 'https:'].includes(url.protocol)) erros.push(`link inválido: ${f.url}`);
    else if (AREAS_PAGAS.includes(url.hostname)) erros.push(`fonte de área paga: ${url.hostname}`);
  }
  if (item.divergencia && !ehTexto(item.divergencia)) erros.push('divergência sem texto');
  if (item.mudanca && !(ehTexto(item.mudanca.na_prova) && ehTexto(item.mudanca.hoje))) erros.push('mudança incompleta');
  if (item.conferencia && !(ehTexto(item.conferencia.nome) && ehData(item.conferencia.data))) erros.push('conferência sem nome ou data');
  return erros;
}

async function conferirLinks(itens) {
  const urls = [...new Set(Object.values(itens).flatMap((i) => i.fontes.map((f) => f.url)))];
  const res = await Promise.all(urls.map(async (url) => {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(30000), headers: { 'User-Agent': 'Mozilla/5.0' } });
      await r.body?.cancel();
      return [url, r.status];
    } catch (e) { return [url, e.cause?.code || e.name]; }
  }));
  const ruins = res.filter(([, s]) => s !== 200);
  console.log(`${urls.length} links, ${ruins.length} para abrir à mão`);
  for (const [url, s] of ruins) console.log(`  ${s}  ${url}`);
}

async function principal() {
  const ler = (nome) => JSON.parse(fs.readFileSync(new URL(`../data/${nome}`, import.meta.url), 'utf8'));
  const porId = new Map(ler('questoes.json').map((q) => [q.id, q]));
  const { itens } = ler('explicacoes.json');
  let total = 0;
  for (const [id, item] of Object.entries(itens)) {
    for (const erro of validarExplicacao(item, porId.get(id))) { total++; console.error(`ERRO  ${id}: ${erro}`); }
  }
  console.log(`${Object.keys(itens).length} explicações, ${total} erros`);
  if (total) process.exitCode = 1;
  else if (process.argv.includes('--links')) await conferirLinks(itens);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await principal();
