import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker,{Fila} from './worker.js';

const origin='https://radar-isolado.invalid';
const key='chave-exclusiva-ficticia';
const flags=Object.freeze({
  PUBLICAR:'false', DIVULGACAO_PUBLICAR:'false', MONITOR_INSCRITOS:'false',
  SHOPEE_ENABLED:'false', SHOPEE_CAPTACAO_ENABLED:'false',
  SHOPEE_LINKS_ENABLED:'false', SHOPEE_FLUXO_ENABLED:'false',
  RADAR_IA_OPENROUTER_TESTE:'false', RADAR_IA_CLOUDFLARE_TESTE:'false',
  RADAR_IA_GEMINI_TESTE:'false', RADAR_IA_GROQ_TESTE:'false',
  RADAR_IA_CAMPANHA_TESTE:'false'
});
function ambiente(){
  const db=new DatabaseSync(':memory:');
  const sql={exec(q,...p){const rows=db.prepare(q).all(...p);return {toArray:()=>rows}}};
  const storage={sql,transactionSync(fn){
    db.exec('BEGIN');try{const v=fn();db.exec('COMMIT');return v}
    catch(e){db.exec('ROLLBACK');throw e}
  }};
  const env={...flags,RADAR_ADMIN:key,RADAR_RATE_LIMIT:{limit:async()=>({success:true})},
    ASSETS:{fetch:async req=>new Response(readFileSync(new URL('./public/index.html',import.meta.url)),{headers:{'Content-Type':'text/html;charset=utf-8'}})}};
  const fila=new Fila({storage},env);
  env.FILA={idFromName:x=>x,get:()=>({fetch:(req,opts)=>fila.fetch(req instanceof Request?req:new Request(req,opts))})};
  const req=(path,{auth=true,body,method=body?'POST':'GET'}={})=>worker.fetch(new Request(origin+path,{
    method,headers:{...(auth?{Authorization:'Bearer '+key}:{}),...(body?{'Content-Type':'application/json',Origin:origin,'Sec-Fetch-Site':'same-origin'}:{})},
    body:body?JSON.stringify(body):undefined}),env);
  return {db,env,req};
}
test('v1.5.15 isolada: sem rede, sem segredos reais, estado independente',async t=>{
  const a=ambiente(),b=ambiente();const anterior=globalThis.fetch;let rede=0;
  globalThis.fetch=async()=>{rede++;throw Error('Rede externa proibida neste teste')};
  try{
    await t.test('status e páginas públicos, sem indexação',async()=>{
      const p=await (await a.req('/api/status',{auth:false})).json();
      assert.equal(p.versao,'1.5.15-preview');assert.equal(p.servidor,'online');
      const s=await(await a.req('/api/status')).json();
      assert.equal(s.modo,'teste');assert.equal(s.divulgacaoAutomatica,false);
      for(const path of ['/','/divulgacao','/ofertas']){
        const r=await a.req(path,{auth:false});assert.equal(r.status,200);
        assert.match(r.headers.get('X-Robots-Tag')||'',/noindex/);
      }
      const r=await a.req('/sitemap.xml',{auth:false});assert.equal(r.status,404);
      assert.match(await(await a.req('/robots.txt',{auth:false})).text(),/Disallow: \/\s*$/);
    });
    await t.test('dados privados protegidos e sem cache',async()=>{
      for(const path of ['/api/ofertas','/api/divulgacao','/api/financeiro']){
        assert.equal((await a.req(path,{auth:false})).status,401);
        const r=await a.req(path);assert.equal(r.status,200);assert.match(r.headers.get('Cache-Control'),/no-store/);
      }
    });
    await t.test('provedores, redes e marketplaces inativos',async()=>{
      for(const path of ['/api/ia/campanha/teste','/api/ia/openrouter/teste','/api/ia/cloudflare/teste']){
        assert.equal((await a.req(path)).status,403);
      }
      const telegram=await(await a.req('/api/teste-telegram',{body:{}})).json();
      assert.equal(telegram.chamada,false);
      const shopee=await(await a.req('/api/shopee/status')).json();assert.match(shopee.estado,/desativad/);
      const tiktok=await(await a.req('/api/tiktok/status')).json();
      assert.equal(tiktok.apiAtiva,false);assert.equal(tiktok.publicacaoAtiva,false);
    });
    await t.test('fila fictícia, modo real recusado, banco independente',async()=>{
      const body={titulo:'Oferta fictícia para isolamento',link:'https://meli.la/testeisolado',horario:new Date(Date.now()-1000).toISOString(),modo:'real'};
      assert.equal((await a.req('/api/ofertas',{body})).status,409);
      assert.equal((await a.req('/api/ofertas',{body:{...body,modo:'teste'}})).status,200);
      assert.equal(a.db.prepare('SELECT count(*) n FROM ofertas').get().n,1);
      assert.equal(b.db.prepare('SELECT count(*) n FROM ofertas').get().n,0);
    });
    await t.test('mesmo com disparo manual do cron, simulação não envia',async()=>{
      const promises=[];await worker.scheduled({},a.env,{waitUntil:p=>promises.push(p)});
      await Promise.all(promises);
      const registro=a.db.prepare('SELECT estado,real_envio FROM ofertas').get();
      assert.equal(registro.estado,'simulada');assert.equal(registro.real_envio,0);
      const financeiro=await(await a.req('/api/financeiro?mes=todos')).json();
      assert.equal(financeiro.escopo,'teste');assert.equal(financeiro.registros,0);
      assert.equal(rede,0);
    });
  }finally{globalThis.fetch=anterior;a.db.close();b.db.close()}
});

test('entrada e configuração de homologação: não herdam segredos, cron ou vínculos de produção',async()=>{
  const {ambienteIsolado,default:isolado}=await import('./worker-isolado.js');
  const fake={PUBLICAR:'true',DIVULGACAO_PUBLICAR:'true',MONITOR_INSCRITOS:'true',
    RADAR_IA_CAMPANHA_TESTE:'true',RADAR_ADMIN:'nao-usar',RADAR_MFA_SECRET:'nao-usar',
    TELEGRAM_BOT_TOKEN:'ficticio',RADAR_AI:{run(){throw Error('Proibido')}},
    SHOPEE_APP_SECRET:'ficticio',RADAR_GROQ_API_KEY:'ficticio',RADAR_ISOLADO_ADMIN:'teste-exclusivo'};
  const e=ambienteIsolado(fake);
  assert.equal(e.PUBLICAR,'false');assert.equal(e.DIVULGACAO_PUBLICAR,'false');
  assert.equal(e.MONITOR_INSCRITOS,'false');assert.equal(e.RADAR_IA_CAMPANHA_TESTE,'false');
  assert.equal(e.RADAR_ADMIN,'teste-exclusivo');assert.equal(e.RADAR_MFA_REQUIRED,'true');
  for(const k of ['TELEGRAM_BOT_TOKEN','RADAR_AI','SHOPEE_APP_SECRET','RADAR_GROQ_API_KEY','RADAR_MFA_SECRET'])assert.equal(e[k],undefined);
  const conf=JSON.parse(readFileSync(new URL('./wrangler.isolado.jsonc',import.meta.url),'utf8'));
  assert.equal(conf.name,'radar-afiliados-teste-v1515');assert.equal(conf.main,'worker-isolado.js');
  assert.equal(conf.keep_vars,false);assert.equal(conf.workers_dev,false);assert.equal(conf.preview_urls,false);
  assert.deepEqual(conf.triggers.crons,[]);assert.equal(conf.durable_objects.bindings[0].script_name,undefined);
  assert.equal(conf.ai,undefined);assert.equal(conf.previews.ai,undefined);
  assert.equal(conf.services,undefined);assert.equal(conf.routes,undefined);
  // A entrada isolada mantém a MFA obrigatória mesmo se a configuração real for acidentalmente fornecida.
  const ctx=ambiente();try{
    const r=await isolado.fetch(new Request(origin+'/api/financeiro',{
      headers:{Authorization:'Bearer teste-exclusivo'}
    }),{...fake,FILA:ctx.env.FILA,RADAR_RATE_LIMIT:ctx.env.RADAR_RATE_LIMIT});
    assert.equal(r.status,503);
  }finally{ctx.db.close()}
  await isolado.scheduled({},fake,{waitUntil(){throw Error('Cron não pode agendar')}});
});
