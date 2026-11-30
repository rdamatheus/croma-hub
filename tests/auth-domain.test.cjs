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


function accountHarness({search='',hash='',recoveryEvent=false,validUser=false}={}){
  const html=read('conta/index.html');
  const moduleScript=html.match(/<script type="module">([\s\S]*?)<\/script>/);
  assert.ok(moduleScript,'script da conta encontrado');
  const code=moduleScript[1].replace(/^\s*import\{supabase,buildAuthRedirectUrl}from'.*?';/m,'');
  const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;
  const nodes=new Map();
  function node(selector){
    if(!nodes.has(selector)){
      const target={
        hidden:selector==='#recoveryArea',
        value:'',
        textContent:'',
        style:{},
        handlers:{},
        attributes:{},
        addEventListener(type,handler){this.handlers[type]=handler},
        setAttribute(name,value){this.attributes[name]=value},
        querySelector(){return node('#savePassword')},
        focus(){}
      };
      nodes.set(selector,target);
    }
    return nodes.get(selector);
  }
  const document={querySelector:node};
  const location={search,hash,origin:'https://croma.app.br',href:'https://croma.app.br/conta/'};
  let authListener=()=>{};
  let resetCount=0,updateCount=0;
  const auth={
    onAuthStateChange(callback){authListener=callback;return{data:{subscription:{unsubscribe(){}}}}},
    async getSession(){
      if(recoveryEvent)authListener('PASSWORD_RECOVERY',{user:{id:'teste'}});
      return{data:{session:recoveryEvent?{user:{id:'teste'}}:null},error:null};
    },
    async getUser(){return validUser?{data:{user:{id:'teste'}},error:null}:{data:{user:null},error:{message:'invalid session'}}},
    async signInWithPassword(){return{error:null}},
    async resetPasswordForEmail(){resetCount++;return{error:null}},
    async updateUser(){updateCount++;return{error:null}}
  };
  const run=new AsyncFunction('supabase','buildAuthRedirectUrl','document','location','URL','URLSearchParams','setTimeout',code);
  const setTimeoutMock=(cb,delay)=>{if(delay===0)Promise.resolve().then(cb);return 1};
  return{
    run:()=>run({auth},()=> 'https://croma.app.br/conta/?redefinir=1',document,location,URL,URLSearchParams,setTimeoutMock),
    node,location,
    get resetCount(){return resetCount},
    get updateCount(){return updateCount}
  };
}

test('marcador de URL sozinho nao autoriza redefinicao de senha',async()=>{
  const h=accountHarness({search:'?redefinir=1'});
  await h.run();
  assert.equal(h.node('#loginArea').hidden,false);
  assert.equal(h.node('#recoveryArea').hidden,true);
  assert.match(h.node('#msg').textContent,/link de recuperação é inválido/);
  await h.node('#recoveryForm').handlers.submit({preventDefault(){}});
  assert.equal(h.updateCount,0);
});

test('sessao originada de PASSWORD_RECOVERY e validada permite trocar senha',async()=>{
  const h=accountHarness({search:'?redefinir=1',recoveryEvent:true,validUser:true});
  await h.run();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(h.node('#recoveryArea').hidden,false);
  h.node('#newPassword').value='SenhaForte123!';
  h.node('#confirmPassword').value='SenhaForte123!';
  await h.node('#recoveryForm').handlers.submit({preventDefault(){}});
  assert.equal(h.updateCount,1);
  assert.match(h.node('#msg').textContent,/Senha alterada com sucesso/);
});

test('pedido repetido de e-mail nao dispara novas solicitacoes',async()=>{
  const h=accountHarness();
  await h.run();
  h.node('#email').value='pessoa@example.com';
  const handler=h.node('#forgot').handlers.click;
  await Promise.all([handler({preventDefault(){}}),handler({preventDefault(){}})]);
  assert.equal(h.resetCount,1);
  await handler({preventDefault(){}});
  assert.equal(h.resetCount,1);
});

test('eventos de recuperacao com identidade invalida nao liberam formulário',async()=>{
  const h=accountHarness({search:'?redefinir=1',recoveryEvent:true,validUser:false});
  await h.run();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(h.node('#recoveryArea').hidden,true);
  assert.match(h.node('#msg').textContent,/link de recuperação é inválido/);
});
