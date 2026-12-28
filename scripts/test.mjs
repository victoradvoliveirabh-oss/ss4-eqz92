// Testes dos módulos puros: node app/scripts/test.mjs
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as N from '../js/nucleo.js';
import * as S from '../js/storage.js';
import { validarQuestao, montarReferencia } from './validar-questao.mjs';
import { validarExplicacao } from './verificar-explicacoes.mjs';
import { explicacaoAlternativaHTML, explicacaoGeralHTML } from '../js/explicacoes.js';
import * as ui from '../js/ui.js';
import * as estudo from '../js/estudo.js';
import { CAMINHOS_DO_SITE } from './publicar.mjs';

let ok = 0, falhas = 0;
async function teste(nome, fn) {
  try { await fn(); ok++; console.log('  ok  ' + nome); }
  catch (e) { falhas++; console.log('FALHOU ' + nome + '\n      ' + (e.stack || e).toString().split('\n').slice(0, 3).join('\n      ')); }
}

const q = (id, o = {}) => ({
  id, banca: 'ENARE', ano: 2022, prova: 'Acesso Direto', caderno: 'Tipo 1', numero: 1, ciclo: '2022-2023',
  referencia: 'ENARE 2022 · Questão 1',
  enunciado: 'Texto', alternativas: [{ letra: 'A', texto: 'x' }, { letra: 'B', texto: 'y' }], gabarito: 'A', anulada: false,
  imagens: [], grande_area: 'Clínica Médica', especialidade: 'Cardiologia', tema: 'IC', ...o,
});

const Q = N.prepararQuestoes([
  q('ENARE-2022-001', { enunciado: 'Paciente com insuficiência cardíaca e dispneia' }),
  q('ENARE-2022-002', { numero: 2, especialidade: 'Pneumologia', tema: 'Asma', imagens: ['a.png'] }),
  q('ENARE-2021-001', { ano: 2021, grande_area: 'Pediatria', especialidade: 'Neonatologia', tema: 'Icterícia', anulada: true, gabarito: null }),
  q('PSU-MG-2022-001', { banca: 'PSU-MG', prova: 'Prova Geral', grande_area: 'Cirurgia', especialidade: 'Trauma', tema: 'ATLS', alternativas: [{ letra: 'A', texto: 'Gestação ectópica' }, { letra: 'B', texto: 'z' }] }),
  q('ENAMED-2023-001', { banca: 'ENAMED', ano: 2023, prova: 'ENAMED', tema: 'Arritmias' }),
]);
const porId = new Map(Q.map((x) => [x.id, x]));
const ids = (l) => l.map((x) => x.id).sort();

console.log('Filtragem');
await teste('filtro vazio retorna tudo', () => assert.equal(N.filtrar(Q, N.filtroVazio()).length, 5));
await teste('banca múltipla', () => assert.deepEqual(ids(N.filtrar(Q, { bancas: ['PSU-MG', 'ENAMED'] })), ['ENAMED-2023-001', 'PSU-MG-2022-001']));
await teste('anos lista e faixa', () => {
  assert.equal(N.filtrar(Q, { anos: [2021] }).length, 1);
  assert.equal(N.filtrar(Q, { anoMin: 2022, anoMax: 2022 }).length, 3);
});
await teste('prova específica', () => assert.deepEqual(ids(N.filtrar(Q, { provas: ['ENARE||2022||Acesso Direto'] })), ['ENARE-2022-001', 'ENARE-2022-002']));
await teste('assunto vale em qualquer nível (marcar o pai pega a subárvore)', () => {
  assert.deepEqual(ids(N.filtrar(Q, { assuntos: ['Cirurgia'] })), ['PSU-MG-2022-001']);
  assert.deepEqual(ids(N.filtrar(Q, { assuntos: ['Clínica Médica||Cardiologia'] })), ['ENAMED-2023-001', 'ENARE-2022-001']);
  assert.deepEqual(ids(N.filtrar(Q, { assuntos: ['Clínica Médica||Cardiologia||IC'] })), ['ENARE-2022-001']);
});
await teste('assuntos de ramos diferentes somam (OU)', () => {
  assert.deepEqual(ids(N.filtrar(Q, { assuntos: ['Cirurgia', 'Pediatria'] })), ['ENARE-2021-001', 'PSU-MG-2022-001']);
});
await teste('ancestral marcado engole o descendente', () => {
  const f = N.normalizarFiltro({ assuntos: ['Clínica Médica', 'Clínica Médica||Cardiologia', 'Cirurgia'] });
  assert.deepEqual(f.assuntos, ['Clínica Médica', 'Cirurgia']);
});
await teste('filtro salvo no formato antigo vira assuntos', () => {
  const f = N.normalizarFiltro({ areas: ['Cirurgia'], especialidades: [], temas: ['Clínica Médica||Cardiologia||IC'] });
  assert.deepEqual(f.assuntos, ['Cirurgia', 'Clínica Médica||Cardiologia||IC']);
  assert.equal(f.areas, undefined, 'não guarda mais os campos antigos');
});
await teste('imagem com/sem', () => { assert.equal(N.filtrar(Q, { imagem: 'com' }).length, 1); assert.equal(N.filtrar(Q, { imagem: 'sem' }).length, 4); });
await teste('anuladas excluir/somente', () => { assert.equal(N.filtrar(Q, { anuladas: 'excluir' }).length, 4); assert.equal(N.filtrar(Q, { anuladas: 'somente' }).length, 1); });
await teste('busca sem acento e case-insensitive, várias palavras (E)', () => {
  assert.deepEqual(ids(N.filtrar(Q, { busca: 'INSUFICIENCIA cardiaca' })), ['ENARE-2022-001']);
  assert.deepEqual(ids(N.filtrar(Q, { busca: 'gestacao' })), ['PSU-MG-2022-001']);
  assert.equal(N.filtrar(Q, { busca: 'cardiaca asma' }).length, 0);
});
const prog = {
  respostas: {
    'ENARE-2022-001': { t: [{ d: 1, m: 'B', c: false }, { d: 2, m: 'A', c: true }] },
    'ENARE-2022-002': { t: [{ d: 3, m: 'B', c: false }] },
    'ENARE-2021-001': { t: [{ d: 3, m: 'B', c: null }] },
  },
  favoritos: { 'PSU-MG-2022-001': 1 },
  anotacoes: { 'ENAMED-2023-001': { texto: 'rever', d: 1 }, 'ENARE-2022-002': { texto: '  ', d: 1 } },
};
await teste('status', () => {
  const st = N.indiceStatus(prog);
  assert.deepEqual(ids(N.filtrar(Q, { status: ['erradas'] }, st)), ['ENARE-2022-002']);
  assert.deepEqual(ids(N.filtrar(Q, { status: ['acertadas'] }, st)), ['ENARE-2022-001']);
  assert.deepEqual(ids(N.filtrar(Q, { status: ['nao_resolvidas'] }, st)), ['ENAMED-2023-001', 'PSU-MG-2022-001']);
  assert.deepEqual(ids(N.filtrar(Q, { status: ['favoritas', 'anotadas'] }, st)), ['ENAMED-2023-001', 'PSU-MG-2022-001']);
});
await teste('facetas ignoram o próprio critério', () => {
  const { resultado, contagens } = N.filtrarComFacetas(Q, { bancas: ['ENARE'], assuntos: ['Pediatria'] });
  assert.equal(resultado.length, 1);
  assert.deepEqual(contagens.bancas, { ENARE: 1 }, 'banca conta com o assunto aplicado');
  // assunto conta ignorando o próprio critério: as 3 questões do ENARE, em cada nível
  assert.equal(contagens.assuntos['Clínica Médica'], 2);
  assert.equal(contagens.assuntos['Clínica Médica||Cardiologia'], 1);
  assert.equal(contagens.assuntos['Pediatria'], 1);
  assert.equal(contagens.assuntos['Pediatria||Neonatologia||Icterícia'], 1);
  assert.equal(contagens.assuntos['Cirurgia'], undefined, 'outra banca não entra');
});
await teste('facetas: resultado igual a filtrar()', () => {
  const f = { anoMin: 2022, busca: 'a', status: [] };
  assert.deepEqual(ids(N.filtrarComFacetas(Q, f).resultado), ids(N.filtrar(Q, f)));
});
await teste('normalizarFiltro tolera lixo', () => {
  const f = N.normalizarFiltro({ bancas: 'x', imagem: '??', anoMin: '', extra: 1 });
  assert.deepEqual(f, N.filtroVazio());
  assert.equal(N.contarCriterios({ bancas: ['A'], busca: 'x', anoMin: 2020 }), 3);
});

console.log('Revisão espaçada');
const D = N.DIA;
const t0 = new Date(2026, 0, 10, 14, 0).getTime();
const dia0 = N.inicioDoDia(t0);
await teste('erro agenda para 1 dia', () => {
  const r = N.estadoRevisao([{ d: t0, c: false }]);
  assert.equal(r.ativa, true); assert.equal(r.etapa, 0); assert.equal(r.proxima, dia0 + D);
});
await teste('acertos nas datas devidas avançam 1→3→7→15 e concluem', () => {
  let tent = [{ d: t0, c: false }];
  let r = N.estadoRevisao(tent);
  const esperado = [3, 7, 15];
  for (let i = 0; i < 3; i++) {
    tent.push({ d: r.proxima + 3600e3, c: true });
    const ant = r.proxima;
    r = N.estadoRevisao(tent);
    assert.equal(r.etapa, i + 1);
    assert.equal(r.proxima, N.inicioDoDia(ant + 3600e3) + esperado[i] * D);
  }
  tent.push({ d: r.proxima + 1000, c: true });
  r = N.estadoRevisao(tent);
  assert.equal(r.ativa, false); assert.equal(r.concluida, true);
});
await teste('acerto antes da data não avança; novo erro reinicia', () => {
  let r = N.estadoRevisao([{ d: t0, c: false }, { d: t0 + 1000, c: true }]);
  assert.equal(r.etapa, 0);
  r = N.estadoRevisao([{ d: t0, c: false }, { d: dia0 + D + 10, c: true }, { d: dia0 + 2 * D + 10, c: false }]);
  assert.equal(r.etapa, 0); assert.equal(r.proxima, dia0 + 3 * D);
});
await teste('listasRevisao', () => {
  const p = { respostas: { a: { t: [{ d: t0, c: false }] }, b: { t: [{ d: t0, c: false }, { d: t0 + 5, c: true }] }, c: { t: [{ d: t0, c: true }] } } };
  const l = N.listasRevisao(p, dia0 + D + 1);
  assert.deepEqual(l.devidas.map((x) => x.id).sort(), ['a', 'b']);
  assert.deepEqual(l.erradasUltima, ['a']);
  assert.deepEqual(l.jaErradas.sort(), ['a', 'b']);
  assert.equal(N.listasRevisao(p, t0).agendadas.length, 2);
});

console.log('Estatísticas');
await teste('geral e por área/banca, modos', () => {
  const e = N.estatisticas(porId, prog);
  assert.equal(e.totalRespostas, 3); assert.equal(e.acertos, 1); assert.equal(e.questoesResolvidas, 2);
  assert.equal(e.porArea.length, 1); assert.equal(e.porArea[0].total, 3);
  assert.equal(N.estatisticas(porId, prog, { modo: 'primeira' }).acertos, 0);
  assert.equal(N.estatisticas(porId, prog, { modo: 'ultima' }).acertos, 1);
  assert.equal(e.temasMaisErrados[0].erros, 1);
  assert.equal(e.evolucao.pontos.length, 1);
});
await teste('ignora questões inexistentes', () => {
  assert.equal(N.estatisticas(porId, { respostas: { X: { t: [{ d: 1, c: true }] } } }).totalRespostas, 0);
});

console.log('Simulado');
await teste('corrigir', () => {
  const r = N.corrigirSimulado(porId, ['ENARE-2022-001', 'ENARE-2022-002', 'ENARE-2021-001', 'PSU-MG-2022-001'], { 'ENARE-2022-001': 'A', 'ENARE-2022-002': 'B', 'ENARE-2021-001': 'A' });
  assert.equal(r.acertos, 1); assert.equal(r.erros, 1); assert.equal(r.brancos, 1); assert.equal(r.anuladas, 1); assert.equal(r.validas, 3);
  assert.ok(Math.abs(r.nota - 1 / 3) < 1e-9);
});
await teste('prova completa em ordem e embaralhar preserva elementos', () => {
  assert.deepEqual(N.questoesDaProva(Q, 'ENARE||2022||Acesso Direto').map((x) => x.numero), [1, 2]);
  assert.deepEqual(N.embaralhar(Q).map((x) => x.id).sort(), ids(Q));
});

console.log('Storage');
function mockStorage(falhar = false) {
  const m = new Map();
  globalThis.localStorage = {
    getItem: (k) => { if (falhar) throw new Error('bloqueado'); return m.has(k) ? m.get(k) : null; },
    setItem: (k, v) => { if (falhar) throw new Error('bloqueado'); m.set(k, String(v)); },
  };
  S._reiniciarCache();
  return m;
}
await teste('salvar e recarregar', async () => {
  const m = mockStorage();
  await S.salvarResposta('Q1', { marcada: 'A', correta: true });
  await S.definirFavorito('Q1', true);
  await S.salvarAnotacao('Q1', 'nota');
  await S.salvarCaderno({ nome: 'Cardio', filtro: { areas: ['Clínica Médica'] } });
  await S.salvarPreferencias({ tema: 'escuro' });
  assert.equal(m.size, 1);
  S._reiniciarCache();
  const p = await S.carregarProgresso();
  assert.equal(p.respostas.Q1.t.length, 1);
  assert.ok(p.favoritos.Q1); assert.equal(p.anotacoes.Q1.texto, 'nota');
  assert.equal(p.cadernos[0].nome, 'Cardio'); assert.equal(p.preferencias.tema, 'escuro');
});
await teste('caderno guarda ids, ordem e posição; atualizarCaderno mexe em campo solto', async () => {
  mockStorage();
  const c = await S.salvarCaderno({ nome: 'Cardio', filtro: { areas: ['Clínica Médica'] }, ids: ['a', 'b'], ordem: 'aleatoria' });
  assert.deepEqual(c.ids, ['a', 'b']);
  assert.equal(c.ordem, 'aleatoria');
  assert.equal(c.indice, 0);
  await S.atualizarCaderno(c.id, { indice: 1 });
  const p = await S.carregarProgresso();
  assert.equal(p.cadernos[0].indice, 1);
  assert.equal(p.cadernos.length, 1, 'atualizar não duplica');
  assert.equal(await S.atualizarCaderno('inexistente', { indice: 3 }), null);
});
await teste('exportar → importar (substituir e mesclar sem duplicar)', async () => {
  mockStorage();
  await S.salvarResposta('Q1', { marcada: 'A', correta: true, data: 100 });
  const backup = await S.exportar();
  mockStorage();
  await S.salvarResposta('Q2', { marcada: 'B', correta: false, data: 200 });
  await S.importar(backup, { modo: 'mesclar' });
  await S.importar(backup, { modo: 'mesclar' });
  let p = await S.carregarProgresso();
  assert.equal(p.respostas.Q1.t.length, 1); assert.equal(p.respostas.Q2.t.length, 1);
  await S.importar(backup, { modo: 'substituir' });
  p = await S.carregarProgresso();
  assert.equal(p.respostas.Q2, undefined);
  await assert.rejects(() => S.importar('{nao json'), /JSON válido/);
  await assert.rejects(() => S.importar('{"a":1}'), /não parece/);
});
await teste('funciona em memória se localStorage falhar', async () => {
  mockStorage(true);
  await S.salvarResposta('Q1', { marcada: 'A', correta: true });
  assert.equal((await S.carregarProgresso()).respostas.Q1.t.length, 1);
  assert.equal(S.statusArmazenamento().persistente, false);
});
/** Grava um progresso como o do navegador, com a sessão dada, e recarrega. */
async function recarregarCom(sessao, simulados = [{ id: 's1', titulo: 'Prova', ids: ['Q1'], respostas: { Q1: 'A' }, iniciadoEm: 1000, finalizadoEm: 2000 }]) {
  const antes = {
    ...S.progressoVazio(), atualizadoEm: 3000, simulados,
    respostas: { Q1: { t: [{ d: 2000, m: 'A', c: true, modo: 'simulado' }] } },
    favoritos: { Q1: 5 }, anotacoes: { Q1: { texto: 'nota', d: 5 } }, riscadas: { Q1: ['B'] },
    cadernos: [{ id: 'c1', nome: 'Cardio', ids: ['Q1'], indice: 0 }],
    preferencias: { tema: 'escuro', sessao },
  };
  mockStorage().set('samanta-banco-questoes:progresso:v1', JSON.stringify(antes));
  return { antes: JSON.parse(JSON.stringify(antes)), depois: await S.carregarProgresso() };
}
const sessaoDe = (o) => ({ ids: ['Q1'], indice: 0, titulo: 'Prova', modo: 'prova', respostas: { Q1: 'A' }, criadaEm: 1000, tempoMs: 9, ...o });
await teste('sessão de prova já finalizada some ao carregar, e só ela', async () => {
  const { antes, depois } = await recarregarCom(sessaoDe());
  assert.equal(depois.preferencias.sessao, null);
  antes.preferencias.sessao = null;
  assert.deepEqual(depois, antes, 'o resto do progresso fica igual');
});
await teste('prova em andamento e sessão de estudo permanecem ao carregar', async () => {
  for (const sessao of [sessaoDe({ criadaEm: 1500 }), sessaoDe({ modo: 'estudo' }), null]) {
    const { antes, depois } = await recarregarCom(sessao);
    assert.deepEqual(depois, antes);
  }
});
await teste('sessão sem data ou histórico estragado não derruba o carregamento nem apaga nada', async () => {
  for (const [sessao, simulados] of [[sessaoDe({ criadaEm: undefined }), [{ id: 'velho' }]], [sessaoDe(), [null, 'x']], ['x', []]]) {
    const { antes, depois } = await recarregarCom(sessao, simulados);
    assert.deepEqual(depois, antes);
  }
});

console.log('Árvore de assuntos');
const META = {
  areas: [
    { nome: 'Clínica Médica', especialidades: [
      { nome: 'Cardiologia', temas: [{ nome: 'IC' }, { nome: 'Arritmias' }] },
      { nome: 'Pneumologia', temas: [{ nome: 'Asma' }] },
    ] },
    { nome: 'Pediatria', especialidades: [{ nome: 'Neonatologia', temas: [{ nome: 'Icterícia' }] }] },
  ],
};
const ARV = N.arvoreAssuntos(META);
const PLANOS = N.achatarAssuntos(ARV);
const PORCHAVE = new Map(PLANOS.map((n) => [n.chave, n]));

await teste('árvore tem os três níveis com caminho completo', () => {
  assert.equal(ARV.length, 2);
  assert.equal(PLANOS.length, 2 + 3 + 4, 'áreas + especialidades + temas');
  const tema = PORCHAVE.get('Clínica Médica||Cardiologia||IC');
  assert.deepEqual(tema.caminho, ['Clínica Médica', 'Cardiologia', 'IC']);
  assert.equal(tema.nivel, 2);
  assert.equal(tema.filhos.length, 0);
});
await teste('busca varre todos os níveis, sem acento e com várias palavras', () => {
  assert.deepEqual(N.buscarAssuntos(PLANOS, 'ictericia').map((n) => n.caminho.join(' / ')), ['Pediatria / Neonatologia / Icterícia']);
  assert.deepEqual(N.buscarAssuntos(PLANOS, 'cardio').map((n) => n.nome), ['Cardiologia']);
  assert.equal(N.buscarAssuntos(PLANOS, 'xyz').length, 0);
  assert.equal(N.buscarAssuntos(PLANOS, '').length, 0);
});
await teste('selecionado x parcial', () => {
  const sel = ['Clínica Médica||Cardiologia'];
  assert.equal(N.assuntoSelecionado('Clínica Médica||Cardiologia||IC', sel), true, 'filho herda a marca do pai');
  assert.equal(N.assuntoSelecionado('Clínica Médica', sel), false);
  assert.equal(N.assuntoParcial('Clínica Médica', sel), true, 'área fica em estado parcial');
  assert.equal(N.assuntoParcial('Pediatria', sel), false);
});
await teste('desmarcar um filho de um pai marcado mantém os irmãos', () => {
  let sel = ['Clínica Médica'];
  sel = N.alternarAssunto(sel, PORCHAVE.get('Clínica Médica||Cardiologia||IC'), PORCHAVE);
  assert.deepEqual([...sel].sort(), ['Clínica Médica||Cardiologia||Arritmias', 'Clínica Médica||Pneumologia'].sort());
  assert.equal(N.assuntoSelecionado('Clínica Médica||Pneumologia||Asma', sel), true);
  assert.equal(N.assuntoSelecionado('Clínica Médica||Cardiologia||IC', sel), false);
});
await teste('marcar o pai engole o filho que já estava marcado', () => {
  let sel = ['Clínica Médica||Cardiologia||IC'];
  sel = N.alternarAssunto(sel, PORCHAVE.get('Clínica Médica'), PORCHAVE);
  assert.deepEqual(sel, ['Clínica Médica']);
});

console.log('Seleção para cadernos');
await teste('ordenarQuestoes por prova, recentes e antigas', () => {
  assert.deepEqual(N.ordenarQuestoes(Q, 'recentes').map((x) => x.ano), [2023, 2022, 2022, 2022, 2021]);
  assert.deepEqual(N.ordenarQuestoes(Q, 'antigas').map((x) => x.ano), [2021, 2022, 2022, 2022, 2023]);
  assert.deepEqual(N.ordenarQuestoes(Q, 'prova').map((x) => x.id)[0], 'ENAMED-2023-001');
  assert.equal(N.ordenarQuestoes(Q, 'aleatoria').length, Q.length);
});
await teste('selecionarQuestoes aplica filtro, ordem e limite', () => {
  const vazio = { ultima: new Map(), resolvidas: new Set(), favoritas: new Set(), anotadas: new Set() };
  const r = N.selecionarQuestoes(Q, { bancas: ['ENARE'] }, vazio, { ordem: 'antigas' });
  assert.deepEqual(r.ids, ['ENARE-2021-001', 'ENARE-2022-001', 'ENARE-2022-002']);
  assert.equal(r.total, 3);
  const c = N.selecionarQuestoes(Q, {}, vazio, { limite: 2 });
  assert.equal(c.ids.length, 2);
  assert.equal(c.total, 5, 'total ignora o limite');
});
await teste('resumoIds conta andamento e aproveitamento', () => {
  const st = {
    ultima: new Map([['a', true], ['b', false]]),
    resolvidas: new Set(['a', 'b']), favoritas: new Set(), anotadas: new Set(),
  };
  const r = N.resumoIds(['a', 'b', 'c', 'd'], st);
  assert.equal(r.resolvidas, 2); assert.equal(r.pendentes, 2);
  assert.equal(r.acertos, 1); assert.equal(r.erros, 1);
  assert.equal(r.pct, 0.5); assert.equal(r.andamento, 0.5);
});

console.log('Validação do build');
await teste('questão válida sem erros; referência exigida', () => {
  const v = validarQuestao(q('ENARE-2022-001', { fonte: { prova_pdf: 'x.pdf', pagina: 1 }, referencia: 'ENARE 2022 (ciclo 2022-2023) · Acesso Direto · Tipo 1 · Questão 1' }));
  assert.deepEqual(v.erros, []); assert.deepEqual(v.avisos, []);
  assert.ok(validarQuestao(q('X', { referencia: '' })).avisos.some((a) => /REFERENCIA/.test(a)));
  assert.ok(validarQuestao(q('X', { referencia: '' }), null, { estrito: true }).erros.length);
  assert.ok(validarQuestao(q('X', { gabarito: 'E' })).erros.length);
  assert.ok(validarQuestao(q('X', { grande_area: 'Outra' })).erros.length);
  assert.equal(montarReferencia(q('X')), 'ENARE 2022 (ciclo 2022-2023) · Acesso Direto · Tipo 1 · Questão 1');
});

console.log('Explicações');
const E = {
  gabarito: 'A', alternativas: { A: 'porque sim', B: 'porque não' }, guardar: 'Ideia central.', tema: 'Contexto do assunto.',
  fontes: [{ tipo: 'medica', titulo: 'Diretriz', url: 'https://www.gov.br/x', lida_em: '2026-12-28' }],
  divergencia: null, mudanca: null, conferencia: null,
};
await teste('explicação válida passa', () => assert.deepEqual(validarExplicacao(E, q('X')), []));
await teste('verificador barra conteúdo incompleto', () => {
  const erro = (o, re, questao = q('X')) => assert.match(validarExplicacao({ ...E, ...o }, questao).join('; '), re);
  erro({}, /questão não existe/, null);
  erro({}, /anulada/, q('X', { anulada: true, gabarito: null }));
  erro({ gabarito: 'B' }, /gabarito diferente/);
  erro({ alternativas: { A: 'só uma' } }, /alternativa B sem texto/);
  erro({ alternativas: { ...E.alternativas, Z: 'x' } }, /alternativa Z não existe/);
  erro({ guardar: ' ' }, /guardar vazio/);
  erro({ tema: '' }, /tema vazio/);
  erro({ fontes: [] }, /sem fonte médica/);
  erro({ fontes: [{ ...E.fontes[0], tipo: 'resolucao' }] }, /sem fonte médica/);
  erro({ fontes: [{ ...E.fontes[0], tipo: 'outro' }] }, /tipo de fonte inválido/);
  erro({ fontes: [{ ...E.fontes[0], url: 'javascript:alert(1)' }] }, /link inválido/);
  erro({ fontes: [{ ...E.fontes[0], lida_em: '' }] }, /lida_em/);
  erro({ fontes: [...E.fontes, { ...E.fontes[0], url: 'https://app.medway.com.br/x' }] }, /área paga/);
  erro({ mudanca: { na_prova: 'x' } }, /mudança incompleta/);
  erro({ conferencia: { nome: '', data: '' } }, /conferência sem nome ou data/);
});
await teste('HTML da explicação', () => {
  assert.equal(explicacaoAlternativaHTML(null, 'A'), '');
  assert.equal(explicacaoGeralHTML(null), '');
  const a = explicacaoAlternativaHTML({ ...E, alternativas: { A: 'PA < 90 & "choque"', B: 'y' } }, 'A');
  assert.match(a, /PA &lt; 90 &amp;/);
  assert.match(a, /Resposta certa/);
  assert.doesNotMatch(explicacaoAlternativaHTML(E, 'B'), /Resposta certa/);
  assert.match(explicacaoGeralHTML(E), /Feita por IA, ainda não conferida/);
  assert.match(explicacaoGeralHTML({ ...E, conferencia: { nome: 'Dra. Teste', data: '2027-01-10' } }), /Conferida por Dra\. Teste em 10\/01\/2027/);
  assert.match(explicacaoGeralHTML({ ...E, divergencia: 'motivo' }), /Há divergência/);
  assert.match(explicacaoGeralHTML({ ...E, mudanca: { na_prova: 'antes', hoje: 'agora' } }), /Na época da prova[\s\S]*Hoje/);
});

await teste('explicação só aparece com o gabarito revelado', () => {
  const x = q('X');
  assert.doesNotMatch(ui.alternativasHTML(x, { explicacao: E }), /alt-explica/);
  assert.match(ui.alternativasHTML(x, { explicacao: E, revelar: true }), /alt-explica/);
  assert.equal(ui.alternativasHTML(x, { revelar: true, explicacao: null }), ui.alternativasHTML(x, { revelar: true }));
});
await teste('"Sua resposta" aparece escrito só na alternativa marcada e só depois de responder', () => {
  const x = q('X');
  const da = (html, letra) => html.split('<li ').find((p) => p.includes(`data-letra="${letra}"`));
  for (const explicacao of [null, E]) {
    assert.doesNotMatch(ui.alternativasHTML(x, { selecionada: 'B', explicacao }), /Sua resposta/);
    const errou = ui.alternativasHTML(x, { selecionada: 'B', revelar: true, explicacao });
    assert.match(da(errou, 'B'), /✗ Sua resposta/);
    assert.doesNotMatch(da(errou, 'A'), /Sua resposta/);
    const acertou = ui.alternativasHTML(x, { selecionada: 'A', revelar: true, explicacao });
    assert.match(da(acertou, 'A'), /✓ Sua resposta/);
    assert.doesNotMatch(da(acertou, 'B'), /Sua resposta/);
    assert.doesNotMatch(ui.alternativasHTML(x, { revelar: true, explicacao }), /Sua resposta/, 'em branco');
  }
  const anulada = da(ui.alternativasHTML(q('X', { anulada: true, gabarito: null }), { selecionada: 'B', revelar: true }), 'B');
  assert.match(anulada, /Sua resposta/);
  assert.doesNotMatch(anulada, /[✓✗]/);
});
await teste('arquivo de explicações quebrado ou desatualizado não atrapalha', () => {
  const m = new Map([['X', q('X')]]);
  assert.deepEqual(ui.itensValidos({ itens: { X: E } }, m), { X: E });
  assert.deepEqual(ui.itensValidos({ itens: { X: { ...E, gabarito: 'B' }, Y: E, Z: null } }, m), {});
  for (const ruim of [null, undefined, [], 'x', {}, { itens: null }]) assert.deepEqual(ui.itensValidos(ruim, m), {});
  for (const fontes of ['texto', {}, 1, null, undefined]) assert.deepEqual(ui.itensValidos({ itens: { X: { ...E, fontes } } }, m), {});
});

console.log('Sessão de estudo');
{
  // Página de mentira: só o que a tela de estudo usa. Os cliques passam pelo código de verdade.
  const pagina = () => {
    const ouvintes = {};
    const no = {
      innerHTML: '', textContent: '', dataset: {}, style: {}, contains: () => true, focus() {}, remove() {}, append() {}, setAttribute() {}, scrollIntoView() {},
      addEventListener: (t, f) => { ouvintes[t] = f; }, removeEventListener: (t) => { delete ouvintes[t]; },
      querySelector: () => pagina(), querySelectorAll: () => [],
      clicar: (dataset) => ouvintes.click({ target: { closest: () => ({ dataset }) } }),
    };
    return no;
  };
  let aberto = null;
  const aoNavegar = {};
  const antes = { document: globalThis.document, location: globalThis.location, window: globalThis.window };
  Object.assign(globalThis, {
    document: { ...pagina(), querySelector: () => null, createElement: () => pagina(), body: { append: (n) => { aberto = n; } } },
    location: { hash: '#/resolver' }, window: { dispatchEvent() {}, addEventListener: (t, f) => { aoNavegar[t] = f; }, removeEventListener: (t) => { delete aoNavegar[t]; } },
  });
  globalThis.Element = globalThis.Element || class { };
  globalThis.HashChangeEvent = globalThis.HashChangeEvent || class { };
  const lista = [q('S1'), q('S2')];
  ui.estado.questoes = lista;
  ui.estado.porId = new Map(lista.map((x) => [x.id, x]));
  ui.estado.explicacoes = { S1: E };
  const comExplicacao = /alt-explica|Para guardar/;
  const abrir = async (idsSessao, op) => {
    await ui.iniciarSessao(idsSessao, op);
    const tela = pagina();
    await estudo.renderizar(tela);
    return tela;
  };
  const marcar = (letra) => tecla({ key: letra, target: null, preventDefault() {} });
  let tecla = null;
  globalThis.document.addEventListener = (t, f) => { if (t === 'keydown' && f.name === 'teclado') tecla = f; };

  await teste('sessão nova não herda o gabarito aberto da anterior', async () => {
    const t1 = await abrir(['S1'], { titulo: 'Um' });
    marcar('b');
    await t1.clicar({ e: 'responder' });
    assert.match(t1.innerHTML, /gabarito-caixa/);
    estudo.sair();
    const t2 = await abrir(['S2'], { titulo: 'Dois' });
    assert.doesNotMatch(t2.innerHTML, /gabarito-caixa/);
    estudo.sair();
  });

  await teste('revisar os erros da prova abre em modo estudo', async () => {
    const t = await abrir(['S1', 'S2'], { titulo: 'Prova', modo: 'prova' });
    marcar('b');
    const fim = t.clicar({ e: 'encerrar' });
    await aberto.clicar({ i: 1 });
    await fim;
    assert.match(t.innerHTML, /Resultado da prova/);
    await t.clicar({ e: 'erradas-prova' });
    estudo.sair();
    await ui.sincronizarProgresso();
    assert.equal(ui.estado.prefs.sessao.modo, 'estudo');
    assert.deepEqual(ui.estado.prefs.sessao.ids, ['S1']);
    const revisao = pagina();
    await estudo.renderizar(revisao);
    assert.match(revisao.innerHTML, /Erros da prova/);
    assert.match(revisao.innerHTML, /gabarito-caixa/);
    estudo.sair();
  });

  await teste('prova finalizada e sessão encerrada não voltam como "você parou em"', async () => {
    const t = await abrir(['S1'], { titulo: 'Prova', modo: 'prova' });
    const fim = t.clicar({ e: 'encerrar' });
    await aberto.clicar({ i: 1 });
    await fim;
    estudo.sair();
    await ui.sincronizarProgresso();
    assert.equal(ui.estado.prefs.sessao, null);
    const t2 = await abrir(['S1'], { titulo: 'Estudo' });
    const fim2 = t2.clicar({ e: 'encerrar' });
    await aberto.clicar({ i: 1 });
    await fim2;
    estudo.sair();
    await ui.sincronizarProgresso();
    assert.equal(ui.estado.prefs.sessao, null);
  });

  await teste('na prova nada aparece antes de finalizar; no estudo, só depois de responder', async () => {
    const prova = await abrir(['S1', 'S2'], { titulo: 'Prova', modo: 'prova' });
    assert.doesNotMatch(prova.innerHTML, /alt-explica|Para guardar|gabarito-caixa|Sua resposta/);
    marcar('b');
    assert.doesNotMatch(prova.innerHTML, /alt-explica|Para guardar|gabarito-caixa|Sua resposta/);
    estudo.sair();
    const volta = pagina();
    await ui.sincronizarProgresso();
    await estudo.renderizar(volta);
    assert.equal(ui.estado.prefs.sessao.respostas.S1, 'B', 'a marcação sobrevive a sair e voltar');
    assert.doesNotMatch(volta.innerHTML, /alt-explica|Para guardar|gabarito-caixa|Sua resposta/);
    estudo.sair();
    const treino = await abrir(['S1'], { titulo: 'Treino', treino: true });
    assert.doesNotMatch(treino.innerHTML, comExplicacao);
    marcar('b');
    await treino.clicar({ e: 'responder' });
    assert.match(treino.innerHTML, /alt-explica/);
    assert.match(treino.innerHTML, /Para guardar/);
    estudo.sair();
  });

  await teste('resultado vem antes das alternativas, à vista, e a explicação geral depois', async () => {
    await new Promise((f) => setTimeout(f, 5)); // a resposta anterior fica antes desta sessão
    const t = await abrir(['S1'], { titulo: 'Ordem', treino: true });
    const rolagens = [];
    t.querySelector = (s) => ({ ...pagina(), scrollIntoView: (o) => rolagens.push([s, o.block]) });
    marcar('b');
    assert.doesNotMatch(t.innerHTML, /gabarito-caixa|Sua resposta/);
    assert.deepEqual(rolagens, []);
    await t.clicar({ e: 'responder' });
    const ordem = ['class="enunciado"', 'gabarito-caixa', 'id="alts"', 'Para guardar'].map((s) => t.innerHTML.indexOf(s));
    assert.ok(ordem[0] >= 0, 'tem enunciado');
    assert.deepEqual(ordem, [...ordem].sort((x, y) => x - y));
    assert.equal(t.innerHTML.split('gabarito-caixa').length, 2, 'uma caixa só');
    assert.deepEqual(rolagens, [['.gabarito-caixa', 'nearest']]);
    estudo.sair();
  });

  await teste('sessão de revisão deixa tentar de novo antes de mostrar a resposta', async () => {
    await S.salvarResposta('S1', { marcada: 'B', correta: false, data: Date.now() - 86400000 });
    await new Promise((f) => setTimeout(f, 5)); // as respostas dos testes acima ficam antes desta sessão
    const t = await abrir(['S1', 'S2'], { titulo: 'Revisão de hoje', treino: true });
    assert.doesNotMatch(t.innerHTML, /gabarito-caixa|alt-explica/);
    marcar('a');
    await t.clicar({ e: 'responder' });
    assert.match(t.innerHTML, /Você acertou/);
    await t.clicar({ e: 'seguinte' });
    await t.clicar({ e: 'anterior' });
    assert.match(t.innerHTML, /gabarito-caixa/, 'respondida nesta sessão continua aberta');
    estudo.sair();
  });

  await teste('"Entenda o tema" continua aberto ao favoritar, riscar ou anotar, e fecha ao trocar de questão ou sessão', async () => {
    const explicacoesAntes = ui.estado.explicacoes;
    ui.estado.explicacoes = { S1: E, S2: E };
    await S.salvarResposta('S1', { marcada: 'B', correta: false });
    await S.salvarResposta('S2', { marcada: 'B', correta: false });
    // Como no navegador: cada innerHTML novo cria outro <details>, fechado se o HTML não disser "open".
    const t = pagina();
    const alts = pagina();
    let html = '', tema = null, desenhos = 0;
    Object.defineProperty(t, 'innerHTML', { get: () => html, set: (v) => {
      html = v; desenhos++;
      const d = v.match(/<details class="explica-tema"([^>]*)>/);
      tema = d && { open: /\bopen\b/.test(d[1]) };
    } });
    t.querySelector = (s) => (s === '.explica-tema' ? tema : s === '#alts' ? alts : pagina());
    const sessaoNova = async () => { await ui.iniciarSessao(['S1', 'S2'], { titulo: 'Tema' }); await estudo.renderizar(t); };
    const redesenha = async (acao) => {
      const n = desenhos;
      await acao();
      await new Promise((f) => setTimeout(f, 5));
      assert.equal(desenhos, n + 1);
    };
    const acoes = {
      favoritar: () => t.clicar({ e: 'favorito' }),
      riscar: () => alts.clicar({ acao: 'riscar', letra: 'C' }),
      anotar: async () => { const fim = t.clicar({ e: 'anotar' }); await aberto.clicar({ i: 1 }); await fim; },
    };
    try {
      await sessaoNova();
      assert.equal(tema.open, false, 'começa fechado');
      for (const [nome, acao] of Object.entries(acoes)) {
        tema.open = true;
        await redesenha(acao);
        assert.equal(tema.open, true, `${nome}: aberto continua aberto`);
        tema.open = false;
        await redesenha(acao);
        assert.equal(tema.open, false, `${nome}: fechado continua fechado`);
      }
      tema.open = true;
      await t.clicar({ e: 'seguinte' });
      assert.equal(tema.open, false, 'outra questão abre fechado');
      await t.clicar({ e: 'anterior' });
      assert.equal(tema.open, false, 'voltar à questão abre fechado');
      tema.open = true;
      estudo.sair();
      await sessaoNova();
      assert.equal(tema.open, false, 'outra sessão abre fechado');
    } finally { estudo.sair(); ui.estado.explicacoes = explicacoesAntes; }
  });

  await teste('voltar com o aviso de finalizar aberto fecha o aviso e guarda a prova', async () => {
    const t = await abrir(['S2'], { titulo: 'Prova', modo: 'prova' });
    marcar('b');
    const fim = t.clicar({ e: 'encerrar' });
    estudo.sair();
    aoNavegar.hashchange();
    await fim;
    await ui.sincronizarProgresso();
    assert.equal(ui.estado.prefs.sessao.respostas.S2, 'B');
  });

  await teste('atalhos do navegador e Enter num link não respondem a questão', async () => {
    const t = await abrir(['S2'], { titulo: 'Prova', modo: 'prova' });
    let impedido = false;
    const apertar = (o) => tecla({ target: null, preventDefault() { impedido = true; }, ...o });
    apertar({ key: 'c', ctrlKey: true });
    apertar({ key: 'c', metaKey: true });
    const link = new globalThis.Element();
    link.matches = () => false;
    link.closest = (s) => (s.includes('summary') ? link : null);
    apertar({ key: 'Enter', target: link });
    assert.equal(impedido, false);
    assert.deepEqual(ui.estado.prefs.sessao.respostas, {});
    estudo.sair();
    void t;
  });

  await teste('arquivo de explicações que falha ou não responde não segura o site', async () => {
    const fetchAntes = globalThis.fetch;
    const avisoAntes = console.warn;
    console.warn = () => {};
    const servir = (explicacoes) => { globalThis.fetch = async (url) => (url.includes('explicacoes') ? explicacoes() : { ok: true, json: async () => (url.includes('meta') ? {} : [q('S1')]) }); };
    try {
      for (const ruim of [() => new Promise(() => {}), () => { throw new Error('rede'); }, () => ({ ok: false, status: 404 }), () => ({ ok: true, json: () => new Promise(() => {}) })]) {
        servir(ruim);
        const r = await Promise.race([ui.carregarDados({ limiteMs: 20 }).then(() => 'abriu'), new Promise((f) => setTimeout(f, 1000, 'preso'))]);
        assert.equal(r, 'abriu');
        assert.deepEqual(ui.estado.explicacoes, {});
        assert.equal(ui.estado.questoes.length, 1);
      }
      servir(() => ({ ok: true, json: async () => ({ itens: { S1: E } }) }));
      await ui.carregarDados({ limiteMs: 20 });
      assert.deepEqual(ui.explicacaoDe('S1'), E);
    } finally { globalThis.fetch = fetchAntes; console.warn = avisoAntes; }
  });
  Object.assign(globalThis, antes);
}

console.log('Publicação');
await teste('publicação leva só os arquivos do site', () => {
  assert.deepEqual(CAMINHOS_DO_SITE, ['.gitignore', '.nojekyll', 'artifact.html', 'css', 'data', 'img', 'index.html', 'js', 'package.json', 'provas', 'robots.txt', 'scripts']);
  assert.ok(!CAMINHOS_DO_SITE.includes('pesquisa'));
});
/** Monta um repositório temporário com remoto falso, já publicado uma vez, e o entrega ao teste. */
function comRepositorio(fn) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'publicar-'));
  const app = path.join(base, 'app');
  const git = (...a) => execFileSync('git', a, { cwd: app, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const publicar = (...a) => spawnSync(process.execPath, ['scripts/publicar.mjs', ...a], { cwd: app, encoding: 'utf8' });
  const gravar = (nome, texto) => {
    fs.mkdirSync(path.dirname(path.join(app, nome)), { recursive: true });
    fs.writeFileSync(path.join(app, nome), texto);
  };
  const apagar = (nome) => fs.rmSync(path.join(app, nome));
  try {
    for (const s of ['test', 'verificar-explicacoes', 'carimbar-versao', 'build-artifact']) gravar(`scripts/${s}.mjs`, '');
    fs.copyFileSync(new URL('./publicar.mjs', import.meta.url), path.join(app, 'scripts', 'publicar.mjs'));
    gravar('index.html', 'um');
    gravar('robots.txt', 'robos');
    execFileSync('git', ['init', '-q', '--bare', path.join(base, 'remoto.git')]);
    git('init', '-q', '-b', 'main');
    git('config', 'user.name', 'Teste'); git('config', 'user.email', 'teste@example.com'); git('config', 'core.autocrlf', 'false');
    git('add', '-A'); git('commit', '-q', '-m', 'inicio');
    git('remote', 'add', 'origin', path.join(base, 'remoto.git'));
    git('push', '-q', '-u', 'origin', 'main');
    fn({ git, publicar, gravar, apagar, noRemoto: () => git('ls-tree', '-r', '--name-only', 'origin/main').split('\n') });
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
}
await teste('publicar só sai do main e não leva arquivo de fora da lista', () => comRepositorio(({ git, publicar, gravar, noRemoto }) => {
  gravar('index.html', 'dois');
  gravar('pesquisa/nota.md', 'particular');
  git('add', 'pesquisa');
  git('switch', '-q', '-c', 'outro');
  assert.equal(publicar('teste').status, 1);
  assert.equal(git('rev-list', '--count', 'HEAD'), '1');
  git('switch', '-q', 'main');
  const r = publicar('teste');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(git('show', 'origin/main:index.html'), 'dois');
  assert.doesNotMatch(noRemoto().join(), /pesquisa/);
}));
await teste('publicar para diante de arquivo novo e só o leva com --incluir-novos', () => comRepositorio(({ git, publicar, gravar, noRemoto }) => {
  gravar('index.html', 'dois');
  gravar('data/rascunho.json', '{}');
  gravar('data/revisão.json', '{}');
  const r = publicar('teste');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /data\/rascunho\.json/);
  assert.match(r.stderr, /data\/revisão\.json/);
  assert.equal(git('rev-list', '--count', 'HEAD'), '1');
  assert.equal(git('diff', '--cached', '--name-only'), '');
  const r2 = publicar('--incluir-novos', 'minha', 'mensagem');
  assert.equal(r2.status, 0, r2.stderr);
  assert.equal(git('log', '-1', '--format=%s', 'origin/main'), 'minha mensagem');
  assert.ok(noRemoto().includes('data/rascunho.json'));
}));
await teste('arquivos gerados pelo próprio publicar não contam como novos', () => comRepositorio(({ git, publicar, gravar, noRemoto }) => {
  for (const s of ['carimbar-versao', 'build-artifact']) gravar(`scripts/${s}.mjs`, fs.readFileSync(new URL(`./${s}.mjs`, import.meta.url), 'utf8'));
  gravar('index.html', '<title>T</title><link href="css/estilo.css"><body>oi<script type="module" src="js/app.js"></script></body>');
  gravar('css/estilo.css', ''); gravar('js/app.js', ''); gravar('data/meta.json', '{}');
  git('add', '-A'); git('commit', '-q', '-m', 'site');
  for (const vez of ['primeira', 'segunda']) {
    const r = publicar(vez);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(git('log', '-1', '--format=%s', 'origin/main'), vez);
    assert.equal(git('status', '--porcelain'), '');
  }
  assert.ok(noRemoto().includes('artifact.html'));
}));
await teste('publicar para se um commit pendente tem arquivo de fora do site, mesmo já apagado', () => comRepositorio(({ git, publicar, gravar, apagar }) => {
  const antes = git('rev-parse', 'origin/main');
  gravar('pesquisa/nota.md', 'particular');
  git('add', '-A'); git('commit', '-q', '-m', 'sem querer');
  git('mv', 'pesquisa/nota.md', 'index2.html'); git('commit', '-q', '-m', 'move');
  apagar('index2.html');
  git('add', '-A'); git('commit', '-q', '-m', 'apaga');
  gravar('index.html', 'dois');
  const r = publicar('teste');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /pesquisa\/nota\.md/);
  assert.match(r.stderr, /index2\.html/);
  assert.equal(git('ls-remote', 'origin', 'refs/heads/main').split(/\s/)[0], antes);
}));
await teste('publicar envia commit pendente que só mexe no site', () => comRepositorio(({ git, publicar, gravar }) => {
  gravar('index.html', 'dois');
  git('commit', '-q', '-am', 'pendente');
  const r = publicar('teste');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(git('show', 'origin/main:index.html'), 'dois');
}));
for (const [como, remover] of [['no disco', ({ apagar }) => apagar('robots.txt')], ['com git rm', ({ git }) => git('rm', '-q', 'robots.txt')]]) {
  await teste(`item de primeiro nível apagado (${como}) sai do site`, () => comRepositorio((repo) => {
    remover(repo);
    const r = repo.publicar('teste');
    assert.equal(r.status, 0, r.stderr);
    assert.ok(!repo.noRemoto().includes('robots.txt'));
    assert.ok(repo.noRemoto().includes('index.html'));
  }));
}
await teste('npm run dados recria data/questoes.json quando ele sumiu', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'dados-'));
  try {
    for (const d of ['app/scripts', 'banco/tools', 'banco/questoes']) fs.mkdirSync(path.join(base, d), { recursive: true });
    for (const s of ['build-data', 'validar-questao']) fs.copyFileSync(new URL(`./${s}.mjs`, import.meta.url), path.join(base, 'app', 'scripts', `${s}.mjs`));
    fs.writeFileSync(path.join(base, 'banco', 'tools', 'dicionario.mjs'), "export const EIXOS = [], ESPECIALIDADES = { 'Clínica Médica': ['Cardiologia'] }, eixoDoSubtema = () => '';");
    fs.writeFileSync(path.join(base, 'banco', 'questoes', 'a.json'), JSON.stringify([q('ENARE-2022-001')]));
    const r = spawnSync(process.execPath, [path.join(base, 'app', 'scripts', 'build-data.mjs')], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(fs.readFileSync(path.join(base, 'app', 'data', 'questoes.json'), 'utf8')).length, 1);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

console.log(`\n${ok} ok, ${falhas} falha(s)`);
process.exit(falhas ? 1 : 0);
