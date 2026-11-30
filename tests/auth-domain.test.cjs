const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');

function getUrlBuilder() {
  const source = read('js/croma-supabase.js');
  const start = source.indexOf('export const CROMA_SITE_ORIGIN');
  const end = source.indexOf('export const STORAGE_BUCKET', start);
  assert.ok(start > 0 && end > start, 'helper presente no módulo Supabase compartilhado');
  const snippet = source.slice(start, end).replace(/^export /gm, '');
  const scope = { URL, TypeError };
  vm.runInNewContext(snippet + '\nthis.buildAuthRedirectUrl = buildAuthRedirectUrl;', scope);
  return scope.buildAuthRedirectUrl;
}

test('recuperacao sempre retorna ao dominio principal com next preservado', () => {
  const build = getUrlBuilder();
  const url = new URL(build('recovery', '/interno/?aba=gestao&origem=link'));
  assert.equal(url.origin, 'https://croma.app.br');
  assert.equal(url.pathname, '/conta/');
  assert.equal(url.searchParams.get('redefinir'), '1');
  assert.equal(url.searchParams.get('next'), '/interno/?aba=gestao&origem=link');
  assert.equal(url.searchParams.get('confirmado'), null);
});

test('confirmacao de cadastro tambem utiliza croma.app.br', () => {
  const build = getUrlBuilder();
  const url = new URL(build('confirmation', '/carrinho/'));
  assert.equal(url.origin, 'https://croma.app.br');
  assert.equal(url.pathname, '/conta/');
  assert.equal(url.searchParams.get('confirmado'), '1');
  assert.equal(url.searchParams.get('next'), '/carrinho/');
  assert.equal(url.searchParams.get('redefinir'), null);
  assert.throws(() => build('unknown'), /invalido/);
});

test('telas utilizam gerador compartilhado sem apontar para dominio antigo', () => {
  const account = read('conta/index.html');
  const signup = read('cadastro/index.html');
  assert.match(account, /buildAuthRedirectUrl\('recovery',next\)/);
  assert.match(signup, /buildAuthRedirectUrl\('confirmation',next\)/);
  for (const page of [account, signup]) {
    assert.match(page, /buildAuthRedirectUrl}from'\/js\/croma-supabase\.js\?v=20261129-auth-url-1'/);
    assert.doesNotMatch(page, /cromapel\.com\.br/);
    assert.doesNotMatch(page, /location\.origin}\/conta\//);
  }
});
