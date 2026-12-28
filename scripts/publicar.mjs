// Atualiza o site publicado no GitHub Pages: regenera os dados (se a pasta banco/ existir),
// roda os testes, commita só os arquivos do site e empurra para o repositório.
// Uso: npm run publicar  [-- "mensagem do commit"]   (sempre no ramo main)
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

function principal() {
  const ramo = ler('git', ['branch', '--show-current']);
  if (ramo !== 'main') {
    console.error(`Publicação parada: o ramo atual é "${ramo}", e o site só é publicado a partir do "main".`);
    process.exit(1);
  }
  const mensagem = process.argv.slice(2).join(' ') || `Atualiza o banco de questões (${new Date().toLocaleString('pt-BR')})`;
  const caminhos = CAMINHOS_DO_SITE.filter((c) => fs.existsSync(path.join(APP, c)));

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
  rodar('git', ['add', '-A', '--', ...caminhos]);
  if (ler('git', ['status', '--porcelain', '--', ...caminhos])) rodar('git', ['commit', '-m', mensagem, '--', ...caminhos]);
  else console.log('Nenhum arquivo novo para registrar.');

  console.log('\n5/5 Publicando…');
  rodar('git', ['push']);
  console.log(`\nPronto. Em 1–2 minutos o site atualiza:\n  ${SITE}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { principal(); } catch (e) { console.error(`\nPublicação interrompida: ${e.message}`); process.exit(1); }
}
