import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as europa from '../lib/europa-legal-form.mjs';
import * as medicine from '../lib/vilhena-medicine-form.mjs';
const require = createRequire(import.meta.url);
const ts = require('typescript');

function routeWith(fetch) {
  const source = readFileSync(new URL('../app/api/meta-leads/sync/route.ts', import.meta.url), 'utf8');
  const code = ts.transpileModule(source, {compilerOptions: {module: ts.ModuleKind.CommonJS}}).outputText;
  const exports = {};
  const query = {select() {return this;}, async in() {return {data: [], error: null};}};
  const dependencies = {
    'next/server': {NextResponse: {json: (data, options) => Response.json(data, options)}},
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
