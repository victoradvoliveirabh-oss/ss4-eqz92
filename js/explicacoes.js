// explicacoes.js — monta o HTML das explicações. Módulo puro: não toca na página,
// então os testes rodam direto no Node. O conteúdo vem de data/explicacoes.json.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dataBR = (iso) => String(iso).split('-').reverse().join('/');

const fala = (titulo, corpo) => `<div class="fala"><span class="fala-rosto"><svg class="ic" aria-hidden="true"><use href="#ic-tutor"/></svg></span>
    <div class="fala-balao"><b>${esc(titulo)}</b>${corpo}</div></div>`;
const semRepetir = (texto) => String(texto).replace(/^Errada\.\s+/, '');

/** Convite do tutor antes da resposta. */
export function tutorEsperaHTML() {
  return `<h2>Tutor</h2>${fala('Leia o caso e escolha uma alternativa.', '<p>Depois que você responder, eu explico cada uma aqui.</p>')}`;
}

/** Explicação em conversa: a resposta dela, a certa, as demais, o que guardar, avisos, tema e fontes. */
export function tutorHTML(exp, marcada) {
  if (!exp) return '';
  const c = exp.conferencia, certa = exp.gabarito, textos = exp.alternativas || {};
  const errou = marcada && marcada !== certa && textos[marcada];
  const demais = Object.keys(textos).filter((l) => l !== certa && l !== marcada);
  return `<section class="explicacao" aria-label="Explicação">
    ${errou ? fala(`Por que não é a ${marcada}, sua resposta?`, `<p>${esc(semRepetir(textos[marcada]))}</p>`) : ''}
    ${fala(`Por que é a ${certa}?`, `<p>${esc(textos[certa])}</p>`)}
    ${demais.length ? fala('E as demais?', demais.map((l) => `<p><b>${esc(l)}.</b> ${esc(semRepetir(textos[l]))}</p>`).join('')) : ''}
    <div class="explica-guardar"><b>Para guardar</b><p>${esc(exp.guardar)}</p></div>
    ${exp.divergencia ? `<div class="explica-aviso"><b>Há divergência</b><p>${esc(exp.divergencia)}</p></div>` : ''}
    ${exp.mudanca ? `<details class="explica-mudanca"><summary>A recomendação mudou depois da prova</summary>
      <p><b>Na época da prova:</b> ${esc(exp.mudanca.na_prova)}</p><p><b>Hoje:</b> ${esc(exp.mudanca.hoje)}</p></details>` : ''}
    <details class="explica-tema"><summary>Entenda o tema</summary><p>${esc(exp.tema)}</p></details>
    <div class="explica-fontes"><b>Fontes</b>${(exp.fontes || []).map((f) => `
      <a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.titulo)}${f.tipo === 'resolucao' ? ' (resolução consultada)' : ''} ↗</a>`).join('')}</div>
    <div class="explica-selo${c ? ' conferida' : ''}">${c ? `Conferida por ${esc(c.nome)} em ${esc(dataBR(c.data))}` : 'Feita por IA, ainda não conferida'}</div>
  </section>`;
}
