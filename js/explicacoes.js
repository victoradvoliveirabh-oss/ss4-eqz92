// explicacoes.js — monta o HTML das explicações. Módulo puro: não toca na página,
// então os testes rodam direto no Node. O conteúdo vem de data/explicacoes.json.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dataBR = (iso) => String(iso).split('-').reverse().join('/');

/** Explicação que fica logo abaixo de uma alternativa. */
export function explicacaoAlternativaHTML(exp, letra) {
  const texto = exp && exp.alternativas && exp.alternativas[letra];
  if (!texto) return '';
  const certa = letra === exp.gabarito;
  return `<div class="alt-explica">${certa ? '<b class="alt-explica-certa">Resposta certa</b> ' : ''}${esc(texto)}</div>`;
}

/** Bloco depois do gabarito: ideia para guardar, tema, avisos e fontes. */
export function explicacaoGeralHTML(exp) {
  if (!exp) return '';
  const c = exp.conferencia;
  return `<section class="explicacao" aria-label="Explicação">
    <div class="explica-guardar"><b>Para guardar</b><p>${esc(exp.guardar)}</p></div>
    ${exp.divergencia ? `<div class="explica-aviso"><b>Há divergência</b><p>${esc(exp.divergencia)}</p></div>` : ''}
    ${exp.mudanca ? `<div class="explica-aviso"><b>A recomendação mudou</b>
      <p><b>Na época da prova:</b> ${esc(exp.mudanca.na_prova)}</p><p><b>Hoje:</b> ${esc(exp.mudanca.hoje)}</p></div>` : ''}
    <details class="explica-tema"><summary>Entenda o tema</summary><p>${esc(exp.tema)}</p></details>
    <div class="explica-fontes"><b>Fontes</b>${(exp.fontes || []).map((f) => `
      <a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.titulo)}${f.tipo === 'resolucao' ? ' (resolução consultada)' : ''} ↗</a>`).join('')}</div>
    <div class="explica-selo${c ? ' conferida' : ''}">${c ? `Conferida por ${esc(c.nome)} em ${esc(dataBR(c.data))}` : 'Feita por IA, ainda não conferida'}</div>
  </section>`;
}
