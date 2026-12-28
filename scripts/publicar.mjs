// Atualiza o site publicado no GitHub Pages: regenera os dados (se a pasta banco/ existir),
// roda os testes, commita só os arquivos do site e empurra para o repositório.
// Uso: npm run publicar  [-- "mensagem do commit"]   (sempre no ramo main)
// Arquivo novo no site só vai com a opção explícita: npm run publicar -- --incluir-novos "mensagem"
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://victoradvoliveirabh-oss.github.io/ss4-eqz92/';

/** Só isto vai para o site. Pastas de trabalho (ex.: pesquisa/) ficam de fora. */
export const CAMINHOS_DO_SITE = ['.gitignore', '.nojekyll', 'artifact.html', 'css', 'data', 'img', 'index.html', 'js', 'package.json', 'provas', 'robots.txt', 'scripts'];

const rodar = (cmd, args) => execFileSync(cmd, args, { cwd: APP, stdio: 'inherit' });
const ler = (cmd, args) => execFileSync(cmd, args, { cwd: APP, encoding: 'utf8' }).trim();
const listar = (...args) => ler('git', args).split('\0').filter(Boolean);

function parar(motivo, itens, orientacao) {
  console.error(`\nPublicação parada: ${motivo}\n${itens.map((i) => `  ${i}`).join('\n')}\n${orientacao}`);
  process.exit(1);
}

/** O push leva todos os commits pendentes: nenhum pode ter mexido em arquivo de fora do site. */
function conferirPendentes() {
  const doSite = (f) => CAMINHOS_DO_SITE.some((c) => f === c || f.startsWith(`${c}/`));
  const deFora = ler('git', ['rev-list', 'origin/main..HEAD']).split('\n').filter(Boolean).flatMap((commit) =>
    listar('diff-tree', '--root', '-r', '-c', '--no-commit-id', '--name-only', '--no-renames', '-z', commit)
      .filter((f) => !doSite(f)).map((f) => `${commit.slice(0, 7)}  ${f}`));
  if (deFora.length) parar('há commit pendente com arquivo de fora do site:', deFora, 'Nada foi enviado. Tire esses arquivos do histórico pendente antes de publicar.');
}

function principal() {
  const ramo = ler('git', ['branch', '--show-current']);
  if (ramo !== 'main') {
    console.error(`Publicação parada: o ramo atual é "${ramo}", e o site só é publicado a partir do "main".`);
    process.exit(1);
  }
  const args = process.argv.slice(2);
  const mensagem = args.filter((a) => a !== '--incluir-novos').join(' ') || `Atualiza o banco de questões (${new Date().toLocaleString('pt-BR')})`;

  // Antes de gerar qualquer coisa: o que os passos abaixo criam não conta como arquivo novo.
  const novos = listar('ls-files', '--others', '--exclude-standard', '-z', '--', ...CAMINHOS_DO_SITE);
  if (novos.length && !args.includes('--incluir-novos')) {
    parar('há arquivo novo nas pastas do site:', novos, 'Nada foi registrado nem enviado. Se todos devem ir para o site: npm run publicar -- --incluir-novos "mensagem"');
  }
  conferirPendentes();

  console.log('1/5 Gerando os dados a partir de banco/questoes/…');
  if (fs.existsSync(path.join(APP, '..', 'banco', 'questoes'))) rodar(process.execPath, ['scripts/build-data.mjs']);
  else console.log('Pasta banco/ não encontrada: publicando com os dados que já estão no repositório.');

  console.log('\n2/5 Conferindo…');
  rodar(process.execPath, ['scripts/test.mjs']);
  rodar(process.execPath, ['scripts/verificar-explicacoes.mjs']);

  console.log('\n3/5 Carimbando a versão do build nos arquivos do site…');
  rodar(process.execPath, ['scripts/carimbar-versao.mjs', Date.now().toString(36)]);
  rodar(process.execPath, ['scripts/build-artifact.mjs']);

  console.log('\n4/5 Registrando as mudanças…');
  // Item apagado do disco continua na lista enquanto o git o conhecer, para sair também do site.
  const noIndice = (c) => ler('git', ['ls-files', '--', c]) !== '';
  rodar('git', ['add', '-A', '--', ...CAMINHOS_DO_SITE.filter((c) => fs.existsSync(path.join(APP, c)) || noIndice(c))]);
  const caminhos = CAMINHOS_DO_SITE.filter((c) => noIndice(c) || ler('git', ['ls-tree', 'HEAD', '--', c]) !== '');
  if (ler('git', ['status', '--porcelain', '--', ...caminhos])) rodar('git', ['commit', '-m', mensagem, '--', ...caminhos]);
  else console.log('Nenhum arquivo novo para registrar.');

  console.log('\n5/5 Publicando…');
  conferirPendentes();
  rodar('git', ['push']);
  console.log(`\nPronto. Em 1–2 minutos o site atualiza:\n  ${SITE}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { principal(); } catch (e) { console.error(`\nPublicação interrompida: ${e.message}`); process.exit(1); }
}
