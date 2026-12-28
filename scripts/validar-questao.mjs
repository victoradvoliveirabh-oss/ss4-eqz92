// Regras de validação de uma questão. Não depende da pasta ../banco: roda só com o repositório.
import fs from 'node:fs';

export const BANCAS = ['ENAMED', 'ENARE', 'PSU-MG'];

let areasLidas = null;
/** Grandes áreas e especialidades que existem nos dados publicados (lidas só quando preciso). */
function areasPadrao() {
  if (areasLidas) return areasLidas;
  const areas = {};
  for (const q of JSON.parse(fs.readFileSync(new URL('../data/questoes.json', import.meta.url), 'utf8'))) {
    const lista = (areas[q.grande_area] ||= []);
    if (!lista.includes(q.especialidade)) lista.push(q.especialidade);
  }
  return (areasLidas = areas);
}

const ehTexto = (v) => typeof v === 'string' && v.trim() !== '';

/** Valida uma questão. Retorna { erros: [], avisos: [] }. Erros tornam a questão inválida. */
export function validarQuestao(q, imagensDisponiveis = null, { estrito = false, areas = areasPadrao() } = {}) {
  const erros = [];
  const avisos = [];
  if (!q || typeof q !== 'object' || Array.isArray(q)) return { erros: ['não é um objeto'], avisos };
  if (!ehTexto(q.id)) erros.push('id ausente');
  if (!BANCAS.includes(q.banca)) erros.push(`banca inválida: ${JSON.stringify(q.banca)}`);
  if (!Number.isInteger(q.ano) || q.ano < 1990 || q.ano > 2100) erros.push(`ano inválido: ${JSON.stringify(q.ano)}`);
  if (!Number.isInteger(q.numero) || q.numero < 1) erros.push(`numero inválido: ${JSON.stringify(q.numero)}`);
  if (!ehTexto(q.enunciado)) erros.push('enunciado vazio');
  if (!Array.isArray(q.alternativas) || q.alternativas.length < 2) {
    erros.push('alternativas ausentes (mínimo 2)');
  } else {
    const letras = new Set();
    q.alternativas.forEach((a, i) => {
      if (!a || !/^[A-Z]$/.test(a.letra)) erros.push(`alternativa ${i + 1}: letra inválida`);
      else if (letras.has(a.letra)) erros.push(`alternativa ${a.letra} repetida`);
      else letras.add(a.letra);
      if (!a || typeof a.texto !== 'string') erros.push(`alternativa ${i + 1}: texto ausente`);
      else if (!a.texto.trim() && !(Array.isArray(q.imagens) && q.imagens.length)) avisos.push(`alternativa ${a.letra}: texto vazio`);
    });
    if (q.gabarito !== null && q.gabarito !== undefined) {
      if (!/^[A-Z]$/.test(q.gabarito)) erros.push(`gabarito inválido: ${JSON.stringify(q.gabarito)}`);
      else if (!letras.has(q.gabarito)) erros.push(`gabarito ${q.gabarito} não corresponde a nenhuma alternativa`);
    }
  }
  if (typeof q.anulada !== 'boolean') avisos.push('anulada ausente (assumido false)');
  if (q.anulada === true && q.gabarito) avisos.push('anulada=true mas gabarito preenchido (gabarito será ignorado)');
  if (q.anulada !== true && (q.gabarito === null || q.gabarito === undefined)) avisos.push('sem gabarito e não anulada');
  if (!(q.grande_area in areas)) erros.push(`grande_area inválida: ${JSON.stringify(q.grande_area)}`);
  if (!ehTexto(q.especialidade)) erros.push('especialidade ausente');
  else if (areas[q.grande_area] && !areas[q.grande_area].includes(q.especialidade)) avisos.push(`especialidade fora da lista: "${q.especialidade}"`);
  if (!ehTexto(q.tema)) avisos.push('tema ausente');
  // Referência completa
  for (const campo of ['ciclo', 'prova', 'caderno']) if (!ehTexto(q[campo])) avisos.push(`${campo} ausente`);
  // Há banca que não publica o caderno (a AREMG, no PSU-MG). Nesse caso a origem do texto tem
  // de estar declarada em fonte.origem_texto — o que não se aceita é questão sem procedência.
  if (!q.fonte || (!ehTexto(q.fonte.prova_pdf) && !ehTexto(q.fonte.origem_texto))) {
    avisos.push('sem procedência do enunciado (fonte.prova_pdf ou fonte.origem_texto)');
  } else if (ehTexto(q.fonte?.prova_pdf) && (q.fonte.pagina === undefined || q.fonte.pagina === null)) {
    avisos.push('fonte.pagina ausente');
  }
  if (!ehTexto(q.referencia)) {
    if (estrito) erros.push('referencia ausente (campo obrigatório)');
    else avisos.push('REFERENCIA AUSENTE (campo obrigatório) — gerada automaticamente pelos campos');
  } else {
    if (q.banca && !q.referencia.includes(q.banca)) avisos.push('referencia não contém a banca');
    if (q.ano && !q.referencia.includes(String(q.ano))) avisos.push('referencia não contém o ano');
    if (q.numero && !new RegExp(`\\b0*${q.numero}\\b`).test(q.referencia)) avisos.push('referencia não contém o número da questão');
  }
  if (ehTexto(q.id) && q.banca && q.ano && !q.id.startsWith(`${q.banca}-${q.ano}-`)) avisos.push('id não segue <BANCA>-<ano>-<nnn>');
  if (q.imagens !== undefined && !Array.isArray(q.imagens)) erros.push('imagens deve ser array');
  if (Array.isArray(q.imagens) && imagensDisponiveis) {
    for (const im of q.imagens) if (!imagensDisponiveis.has(im)) avisos.push(`imagem não encontrada: ${im}`);
  }
  if (q.revisao && q.revisao.extracao_ok === false) avisos.push(`revisao.extracao_ok=false${q.revisao.observacoes ? ': ' + q.revisao.observacoes : ''}`);
  return { erros, avisos };
}

export function montarReferencia(q) {
  const partes = [`${q.banca} ${q.ano}${q.ciclo ? ` (ciclo ${q.ciclo})` : ''}`];
  if (q.prova) partes.push(q.prova);
  if (q.caderno) partes.push(q.caderno);
  partes.push(`Questão ${q.numero}`);
  return partes.join(' · ');
}
