// inicio.js — painel inicial: retomar o que estava aberto, atalhos rápidos e resumo.
import * as ui from './ui.js';
import * as storage from './storage.js';
import { estatisticas, listasRevisao, filtroVazio, resumoIds } from './nucleo.js';

const { esc, num, pct } = ui;
let el = null;

/** O que o tutor diz na abertura, e se há sessão para continuar. */
export function falaInicio({ sessao, porId, revisoes }) {
  const ids = ((sessao && sessao.ids) || []).filter((id) => porId.has(id));
  const fila = revisoes ? `Há ${ui.plural(revisoes, 'revisão', 'revisões')} para hoje.` : 'Nenhuma revisão para hoje.';
  if (!ids.length) return { texto: `Escolha um assunto para começar. ${fila}`, continuar: false };
  const atual = Math.min(Math.max(0, sessao.indice || 0), ids.length - 1) + 1;
  return { texto: `Você parou na questão ${atual} de ${num(ids.length)}, em “${sessao.titulo}”${sessao.modo === 'prova' ? ', no modo prova' : ''}. ${fila}`, continuar: true };
}

export function progressoPorArea(areas, questoes, resolvidas) {
  const feitas = new Map();
  for (const q of questoes) if (resolvidas.has(q.id)) feitas.set(q.grande_area, (feitas.get(q.grande_area) || 0) + 1);
  return areas.map((a) => ({ nome: a.nome, total: a.total, feitas: feitas.get(a.nome) || 0 }));
}

const revisoesDeHoje = () => listasRevisao(ui.estado.progresso, Date.now(), new Set(ui.estado.porId.keys())).devidas.map((d) => d.id);

export async function renderizar(raiz) {
  el = raiz;
  const { estado } = ui;
  const { status, porId } = estado;
  const est = estatisticas(porId, estado.progresso, { modo: 'ultima' });
  const revisoes = revisoesDeHoje().length;
  const abertura = falaInicio({ sessao: estado.prefs.sessao, porId, revisoes });
  const cadernos = [...(estado.progresso.cadernos || [])].sort((a, b) => b.atualizadoEm - a.atualizadoEm).slice(0, 3);
  const contar = (teste) => estado.questoes.filter((q) => teste(q.id)).length;
  const erradas = contar((id) => status.ultima.get(id) === false);

  el.innerHTML = `
    ${ui.avisoExemploHTML()}
    <div class="inicio">
      <div>
        <section class="cartao abertura">
          <div class="fala"><span class="fala-rosto">${ui.icone('tutor')}</span>
            <div class="fala-balao"><h1>Bom estudo, Samanta</h1><p>${esc(abertura.texto)}</p></div></div>
          <div class="abertura-acoes">
            <a class="btn btn-g btn-primario" href="${abertura.continuar ? '#/resolver' : '#/filtrar'}">${abertura.continuar ? 'Continuar de onde parei' : 'Escolher questões'}</a>
            ${revisoes ? `<button type="button" class="btn btn-g" data-i="revisoes">${revisoes === 1 ? 'Fazer a revisão de hoje' : `Fazer as ${num(revisoes)} revisões`}</button>` : ''}
          </div>
        </section>

        <section class="cartao treinar">
          <h2>Treinar</h2>
          ${treino('erradas', ui.icone('xis'), 'Minhas erradas', 'As que você errou na última vez', erradas)}
          ${treino('nao_resolvidas', ui.icone('folha'), 'Nunca resolvidas', 'Questões que você ainda não viu', contar((id) => !status.resolvidas.has(id)))}
          ${treino('favoritas', ui.icone('estrela'), 'Favoritas', 'As que você marcou com estrela', contar((id) => status.favoritas.has(id)))}
          ${treino('anotadas', ui.icone('lapis'), 'Com anotação', 'Onde você deixou um lembrete', contar((id) => status.anotadas.has(id)))}
          <details>
            <summary>${ui.icone('caderno')}<span class="treino-txt">Prova inteira<small>O gabarito só aparece no fim, no modo prova</small></span></summary>
            <div class="chips">${estado.meta.provas.map((p) => `<button type="button" class="chip" data-i="prova" data-valor="${esc(p.chave)}">${esc(p.banca)} ${esc(p.ciclo || p.ano)} · ${num(p.total)}</button>`).join('')}</div>
          </details>
        </section>
      </div>

      <section class="cartao">
        <h2>Progresso nas grandes áreas</h2>
        ${progressoPorArea(estado.meta.areas, estado.questoes, status.resolvidas).map((a) => {
          const p = pct(a.total ? a.feitas / a.total : 0);
          return `<button type="button" class="area" data-i="area" data-valor="${esc(a.nome)}">
            <b>${esc(a.nome)}</b><span>${p}</span><small>${num(a.feitas)} de ${num(a.total)} questões resolvidas</small>
            <span class="barra" aria-hidden="true"><span class="barra-preench" style="width:${p}"></span></span></button>`;
        }).join('')}
      </section>
    </div>

    ${cadernos.length ? `<section class="cartao">
      <div class="cartao-cabeca"><h2>Cadernos recentes</h2><a class="btn btn-p" href="#/cadernos">Ver todos</a></div>
      <div class="grade grade-2">
        ${cadernos.map((c) => {
          const ids = (c.ids || []).filter((id) => estado.porId.has(id));
          const r = resumoIds(ids, estado.status);
          return `<div class="cartao" style="box-shadow:none">
            <div class="caderno-nome">${esc(c.nome)}</div>
            <div class="caderno-meta" style="margin-bottom:8px">${num(ids.length)} questões · ${pct(r.andamento)} feito</div>
            ${ui.barraHTML(r.andamento, c.nome)}
            <div class="caderno-acoes" style="margin-top:10px">
              <button type="button" class="btn btn-p btn-primario" data-i="caderno" data-valor="${esc(c.id)}">Continuar</button>
            </div>
          </div>`;
        }).join('')}
      </div>
    </section>` : ''}

    ${est.temasMaisErrados.length ? `<section class="cartao">
      <div class="cartao-cabeca"><h2>Onde você mais erra</h2><a class="btn btn-p" href="#/desempenho">Desempenho completo</a></div>
      <div class="rolagem-x"><table class="tabela">
        <thead><tr><th>Tema</th><th>Especialidade</th><th class="num">Erros</th><th>Acerto</th><th></th></tr></thead>
        <tbody>${est.temasMaisErrados.slice(0, 6).map((t) => `<tr>
          <td>${esc(t.nome)}</td><td>${esc(t.especialidade)}</td><td class="num">${num(t.erros)}</td>
          <td style="min-width:120px">${ui.barraHTML(t.pct, t.nome)}</td>
          <td><button type="button" class="btn btn-p" data-i="tema" data-valor="${esc(t.chave)}">Treinar</button></td>
        </tr>`).join('')}</tbody>
      </table></div>
    </section>` : ''}`;

  el.addEventListener('click', onClique);
}

export function sair() { el = null; }

function treino(status, icone, titulo, texto, n) {
  return `<button type="button" class="treino" data-i="status" data-valor="${status}" ${n ? '' : 'disabled'}>
    ${icone}<span class="treino-txt">${esc(titulo)}<small>${esc(texto)}</small></span><span class="treino-n">${num(n)}</span></button>`;
}

/** As revisões abrem no lugar da sessão atual: só pergunta se isso descartaria uma prova já começada. */
async function fazerRevisoes() {
  const s = ui.estado.prefs.sessao;
  if (s && s.modo === 'prova' && Object.keys(s.respostas || {}).length) {
    const ok = await ui.confirmar('Você tem uma prova em andamento. Se abrir as revisões agora, o que já marcou nela será perdido.', { titulo: 'Trocar a prova pelas revisões?', ok: 'Abrir as revisões', cancelar: 'Voltar' });
    if (!ok) return;
  }
  await ui.iniciarSessao(revisoesDeHoje(), { titulo: 'Revisão de hoje', treino: true });
}

async function onClique(e) {
  const b = e.target.closest('[data-i]');
  if (!b) return;
  const tipo = b.dataset.i, valor = b.dataset.valor;
  if (tipo === 'revisoes') return fazerRevisoes();
  const filtro = filtroVazio();

  if (tipo === 'caderno') {
    const c = (ui.estado.progresso.cadernos || []).find((x) => x.id === valor);
    if (!c) return;
    const ids = (c.ids || []).filter((id) => ui.estado.porId.has(id));
    return ui.iniciarSessao(ids, { titulo: c.nome, indice: Math.min(c.indice || 0, ids.length - 1), cadernoId: c.id });
  }
  if (tipo === 'status') filtro.status = [valor];
  else if (tipo === 'area' || tipo === 'tema') filtro.assuntos = [valor];
  else if (tipo === 'prova') filtro.provas = [valor];

  await storage.salvarPreferencias({ ultimoFiltro: filtro });
  ui.navegar('#/filtrar');
}
