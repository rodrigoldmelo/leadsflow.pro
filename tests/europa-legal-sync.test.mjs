import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as europa from '../lib/europa-legal-form.mjs';
import * as medicine from '../lib/vilhena-medicine-form.mjs';
const require = createRequire(import.meta.url);
const ts = require('typescript');
const rio = {};
const rioSource = readFileSync(new URL('../lib/rio-form.ts', import.meta.url), 'utf8');
new Function('exports', ts.transpileModule(rioSource, {compilerOptions: {module: ts.ModuleKind.CommonJS}}).outputText)(rio);


function routeWith(fetch) {
  const source = readFileSync(new URL('../app/api/meta-leads/sync/route.ts', import.meta.url), 'utf8');
  const code = ts.transpileModule(source, {compilerOptions: {module: ts.ModuleKind.CommonJS}}).outputText;
  const exports = {};
  const query = {select() {return this;}, async in() {return {data: [], error: null};}};
  const dependencies = {
    'next/server': {NextResponse: {json: (data, options) => Response.json(data, options)}},
    '@/lib/rio-form': rio,
    '@/lib/porto-alegre-form.mjs': { isPortoAlegrePrivateForm: () => false },
    '@/lib/rio-private': { saveRioPrivateFields: async () => {} },
    '@/lib/supabase': {supabaseAdmin: {from: () => query}},
    '@/lib/europa-legal-form.mjs': europa,
    '@/lib/vilhena-medicine-form.mjs': medicine,
  };
  new Function('require', 'exports', 'fetch', 'process', 'console', code)(
    (name) => {assert.ok(name in dependencies); return dependencies[name];}, exports, fetch,
    {env: {NODE_ENV: 'test', META_ACCESS_TOKEN: 'test-system-token'}}, {log() {}, error() {}}
  );
  return exports;
}
const request = () => ({headers: new Headers(), nextUrl: new URL('https://example.invalid'), json: async () => ({unidade: 'europa_legal', dryRun: true, since: new Date(Date.now() - 7 * 86400000).toISOString()})});

test('Sync usa a página vinculada ao formulário, mesmo quando o ID cadastrado está errado', async () => {
  const calls = [];
  const route = routeWith(async (url) => {
    const parsed = new URL(url); calls.push(parsed.pathname);
    let data;
    if (parsed.pathname.endsWith('/1703779678204926')) data = {id: europa.EUROPA_LEGAL_FORM_ID, page: {id: '123456789', name: 'Europa Legal'}};
    else if (parsed.pathname.endsWith('/123456789')) data = {id: '123456789', access_token: 'test-page-token'};
    else if (parsed.pathname.endsWith('/123456789/leadgen_forms')) data = {data: [{id: europa.EUROPA_LEGAL_FORM_ID}]};
    else if (parsed.pathname.endsWith('/1703779678204926/leads')) data = {data: [{id: 'test-lead', created_time: new Date(Date.now() - 60000).toISOString(), field_data: []}]};
    else throw new Error('Requisição inesperada');
    return Response.json(data);
  });
  const result = await (await route.POST(request())).json();
  assert.equal(result.ok, true);
  assert.equal(result.results[0].pageId, '123456789');
  assert.equal(result.totals.leadsFetched, 1);
  assert.equal(result.totals.leadsInserted, 0);
  assert.ok(!calls.some((p) => p.includes('3787655544826852')));
});

test('Erro de permissão do formulário é reportado como falha, sem falsa confirmação', async () => {
  const route = routeWith(async () => Response.json({error: {message: 'Sem acesso ao formulário'}}, {status: 403}));
  const result = await (await route.POST(request())).json();
  assert.equal(result.ok, false);
  assert.equal(result.totals.errors, 1);
  assert.equal(result.results[0].errors[0].detail, 'Sem acesso ao formulário');
});

test('Rio associa campos de contato a chaves internas sem copiar CPF, endereço ou nascimento', () => {
  const questions = [
    {key: 'q1', label: 'Qual o seu curso de interesse?'},
    {key: 'q2', type: 'WHATSAPP_NUMBER'},
    {key: 'q3', type: 'FULL_NAME'},
    {key: 'q4', type: 'EMAIL'},
  ];
  const fields = [
    {name: 'q1', values: ['Direito']}, {name: 'q2', values: ['+5500000000000']},
    {name: 'q3', values: ['Lead de teste']}, {name: 'q4', values: ['teste@example.invalid']},
    {name: 'cpf', values: ['ignorar']}, {name: 'endereco', values: ['ignorar']}, {name: 'dob', values: ['ignorar']},
  ];
  assert.deepEqual(rio.mapRioContact(fields, questions), {
    nome: 'Lead de teste', telefone: '+5500000000000', email: 'teste@example.invalid', curso: 'Direito',
  });
});

test('Rio mapeia os três dados privados a partir das chaves do formulário', () => {
  const questions = [{key: 'q5', type: 'ID_CPF'}, {key: 'q6', type: 'STREET_ADDRESS'}, {key: 'q7', type: 'DOB'}];
  const fields = [{name: 'q6', values: ['Endereço de teste']}, {name: 'q7', values: ['2000-01-01']}];
  assert.deepEqual(rio.mapRioPrivateFields(fields, questions), {
    cpf: null, endereco: 'Endereço de teste', nascimento: '2000-01-01',
  });
});
