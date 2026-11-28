import { readFile, writeFile } from 'node:fs/promises';
import ts from 'typescript';

// Only the built Android bundle is changed; web deployment keeps runtime-config.js.
const output = new URL('../dist/frontend-tareas-proyectos/browser/runtime-config.js', import.meta.url);
const config = await readFile(output, 'utf8');
const override = process.env.NIVI_API_URL?.trim();
const apiUrl = override || readRuntimeApiUrl(config).trim();
if (!apiUrl) {
  await writeFile(output, 'window.NIVI_CONFIG = {};\n');
  console.log('El bundle Android usará el backend de Azure configurado en el frontend.');
  process.exit(0);
}
const url = URL.parse(apiUrl);
if (!url || !/^https?:\/\//i.test(apiUrl) || url.username || url.password || url.search || url.hash) {
  const source = override ? 'NIVI_API_URL' : 'runtime-config.js (apiUrl)';
  throw new Error(`${source} debe ser una URL absoluta HTTP(S), sin credenciales, query ni fragmento.`);
}
if (url.protocol === 'http:' && process.env.NIVI_ALLOW_HTTP !== 'true') {
  throw new Error('HTTP requiere NIVI_ALLOW_HTTP=true y un APK debug. Usá HTTPS fuera de desarrollo local.');
}
await writeFile(output, `window.NIVI_CONFIG = ${JSON.stringify({ apiUrl: url.href.replace(/\/+$/, '') })};\n`);
console.log(`Configuración Android preparada (${url.protocol.slice(0, -1).toUpperCase()}).`);

function readRuntimeApiUrl(config) {
  const invalidConfig = () => new Error('runtime-config.js debe asignar a window.NIVI_CONFIG un objeto con apiUrl opcional como texto.');
  const source = ts.createSourceFile('runtime-config.js', config, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
  if (source.parseDiagnostics.length) throw invalidConfig();
  const [statement] = source.statements;
  if (!statement) return '';

  const assignment = ts.isExpressionStatement(statement) && statement.expression;
  if (source.statements.length !== 1 || !assignment || !ts.isBinaryExpression(assignment)
      || assignment.operatorToken.kind !== ts.SyntaxKind.EqualsToken
      || !ts.isPropertyAccessExpression(assignment.left) || assignment.left.questionDotToken
      || !ts.isIdentifier(assignment.left.expression) || assignment.left.expression.text !== 'window'
      || assignment.left.name.text !== 'NIVI_CONFIG' || !ts.isObjectLiteralExpression(assignment.right)) {
    throw invalidConfig();
  }

  const [property] = assignment.right.properties;
  if (!property) return '';
  if (assignment.right.properties.length !== 1 || !ts.isPropertyAssignment(property)
      || !(ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)) || property.name.text !== 'apiUrl') {
    throw invalidConfig();
  }
  const value = property.initializer;
  if (value.kind === ts.SyntaxKind.NullKeyword || (ts.isIdentifier(value) && value.text === 'undefined')) return '';
  if (!ts.isStringLiteralLike(value)) throw invalidConfig();
  return value.text;
}
