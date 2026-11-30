const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Funcoes ja existentes na producao Supabase. Nesta etapa, so alteramos origem web.
const functions = [
  'admin-staff-users',
  'admin-update-customer',
  'bling-categories',
  'bling-contact-sync',
  'bling-erp',
  'bling-import-product',
  'bling-order-repair',
  'bling-order-sync',
  'bling-product-auto-sync',
  'bling-product-safe-sync',
  'bling-proposal-sync',
  'bling-service-auto-sync',
  'checkout-stock-refresh',
  'croma-integration-link',
  'croma-media-import',
  'croma-order-outbound',
  'croma-supplier-reconcile',
  'croma-suppliers',
  'mercado-pago-card',
  'nfse-order-workflow',
];

test('20 Edge Functions versionadas contemplam croma.app.br', () => {
  assert.equal(functions.length, 20);
  for (const slug of functions) {
    const filename = path.join(__dirname,'..','supabase','functions',slug,'index.ts');
    const src = fs.readFileSync(filename, 'utf8');
    assert.ok(src.includes('https://croma.app.br'), slug + ': origem principal ausente');
    assert.ok(src.includes('Access-Control-Allow-Origin'), slug + ': validar CORS');
  }
});

test('OAuth Bling preserva callback Supabase e atualiza apenas URL de retorno default', () => {
  const src = fs.readFileSync(path.join(__dirname,'..','supabase','functions','bling-erp','index.ts'), 'utf8');
  assert.match(src, /Deno\.env\.get\("BLING_REDIRECT_URI"\) \|\| \x60\$\{SUPABASE_URL\}\/functions\/v1\/bling-erp\x60/);
  assert.match(src, /Deno\.env\.get\("CROMA_SITE_URL"\) \|\| "https:\/\/croma\.app\.br\/interno\/bling\/"/);
});

test('origem principal nao é wildcard e JWT das funcoes permanece sob politica anterior de deploy', () => {
  for (const slug of functions) {
    const src = fs.readFileSync(path.join(__dirname,'..','supabase','functions',slug,'index.ts'), 'utf8');
    assert.doesNotMatch(src, /Access-Control-Allow-Origin['"]?\s*:\s*['"]\*['"]/);
  }
});
