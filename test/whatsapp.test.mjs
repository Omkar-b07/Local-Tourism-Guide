import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {configFrom,createWebhook,webhookServer} from '../server/whatsapp.mjs';

const key=()=>randomBytes(24).toString('hex');
const cfg={WA_TEST_SENDER:'15550100000',WA_PHONE_NUMBER_ID:'123456789',WA_ACCESS_TOKEN:key(),
  WA_APP_SECRET:key(),WA_VERIFY_TOKEN:key(),WA_GRAPH_VERSION:'v25.0'};
const now=1800000000;
const message=(body='Sinhagad Fort')=>({id:key(),timestamp:String(now),from:cfg.WA_TEST_SENDER,type:'text',text:{body}});
function request(messages,overrides={}){
  const value={messaging_product:'whatsapp',metadata:{phone_number_id:cfg.WA_PHONE_NUMBER_ID},messages,...overrides};
  const body=Buffer.from(JSON.stringify({object:'whatsapp_business_account',entry:[{changes:[{field:'messages',value}]}]}));
  const headers={'x-hub-signature-256':'sha256='+createHmac('sha256',cfg.WA_APP_SECRET).update(body).digest('hex')};
  return {method:'POST',path:'/whatsapp',headers,body};
}
function fixture(){
  const sent=[];
  const handle=createWebhook(cfg,{now:()=>now,transport:async(url,options)=>{
    assert.equal(url,'https://graph.facebook.com/v25.0/123456789/messages');
    assert.equal(options.headers.Authorization,'Bearer '+cfg.WA_ACCESS_TOKEN);
    assert.equal(options.redirect,'error');
    sent.push(JSON.parse(options.body));
    return Response.json({messages:[{id:key()}]});
  }});
  return {handle,sent};
}
test('test mode rejects missing credentials or malformed destinations',()=>{
  assert.throws(()=>configFrom({}),/WA_PHONE_NUMBER_ID/);
  assert.throws(()=>configFrom({...cfg,WA_TEST_SENDER:'+1234'}));
  assert.throws(()=>configFrom({...cfg,WA_GRAPH_VERSION:'v25.0/../other'}));
  assert.throws(()=>configFrom({...cfg,WA_APP_SECRET:cfg.WA_VERIFY_TOKEN}));
});
test('local HTTP server verifies challenge and isolates the webhook from the dashboard',async t=>{
  const {handle,sent}=fixture();
  const server=webhookServer(handle);
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(()=>{server.close();server.closeAllConnections()});
  const base='http://127.0.0.1:'+server.address().port;
  const prefix=base+'/whatsapp?hub.mode=subscribe&hub.challenge=1234&hub.verify_token=';
  assert.equal(await (await fetch(prefix+cfg.WA_VERIFY_TOKEN)).text(),'1234');
  assert.equal((await fetch(prefix+'bad')).status,403);
  assert.equal((await fetch(base+'/api/admin')).status,404);
  const {headers,body}=request([message()]);
  assert.equal((await fetch(base+'/whatsapp',{method:'POST',headers,body})).status,200);
  assert.equal(sent.length,1);
});
test('signature covers exact bytes and over-size payloads are blocked',async()=>{
  const {handle,sent}=fixture();
  const req=request([message()]);
  assert.equal((await handle({...req,body:Buffer.concat([req.body,Buffer.from(' ')])})).status,403);
  assert.equal((await handle({...req,headers:{}})).status,403);
  assert.equal((await handle({...req,body:Buffer.alloc(262145)})).status,413);
  assert.equal(sent.length,0);
});
test('no replies for stray numbers, stale events, statuses or unsupported media',async()=>{
  const {handle,sent}=fixture();
  await handle(request([{...message(),from:'919999999999'},{...message(),timestamp:now-301},
    {...message(),timestamp:now+120},{...message(),type:'image'}]));
  await handle(request([message()],{metadata:{phone_number_id:'99999999'}}));
  await handle(request(undefined,{statuses:[{status:'delivered'}]}));
  assert.equal(sent.length,0);
});
test('follow-up targets the same landmark, never a template or a different recipient',async()=>{
  const {handle,sent}=fixture();
  await handle(request([message(),message('hotels nearby')]));
  assert.equal(sent.length,2);
  assert.equal(sent[1].to,cfg.WA_TEST_SENDER);
  assert.equal(sent[1].type,'text');
  assert.match(sent[1].text.body,/hotels\+near\+Sinhagad/);
  assert.equal(sent[1].template,undefined);
});
test('simultaneous duplicate notifications send only one successful reply',async()=>{
  const {handle,sent}=fixture();const req=request([message()]);
  const responses=await Promise.all([handle(req),handle(req),handle(req)]);
  assert.ok(responses.every(r=>r.status===200));assert.equal(sent.length,1);
});
test('valid shared locations give nearest stops without echoing the raw point',async()=>{
  const {handle,sent}=fixture();
  await handle(request([{...message(),type:'location',location:{latitude:18.44161,longitude:73.76812}}]));
  assert.match(sent[0].text.body,/Khadakwasla Lake/);assert.doesNotMatch(sent[0].text.body,/18\.44161/);
});
test('transient failures allow redelivery and never expose provider details',async()=>{
  let tries=0;
  const handle=createWebhook(cfg,{now:()=>now,transport:async()=>++tries===1?
    new Response('private provider error',{status:503}):Response.json({messages:[{id:'ok'}]})});
  const req=request([message()]);
  assert.deepEqual(await handle(req),{status:502,text:'Reply unavailable'});
  assert.equal((await handle(req)).status,200);
  assert.equal((await handle(req)).status,200);
  assert.equal(tries,2);
});

test('API Gateway preserves verification tokens and raw signed payloads',async()=>{
  const {fromGateway}=await import('../server/whatsapp.mjs');
  const {handle,sent}=fixture();
  const event={requestContext:{http:{method:'GET'}},rawPath:'/whatsapp',
    rawQueryString:'hub.mode=subscribe&hub.verify_token='+cfg.WA_VERIFY_TOKEN+'&hub.challenge=335'};
  assert.equal((await fromGateway(event)).statusCode,404);
  assert.equal((await fromGateway(event,handle)).body,'335');
  const r=request([message('मला किल्ले दाखवा')]);
  const result=await fromGateway({rawPath:'/whatsapp',requestContext:{http:{method:'POST'}},
    body:r.body.toString('base64'),isBase64Encoded:true,headers:r.headers},handle);
  assert.equal(result.statusCode,200);
  assert.match(sent[0].text.body,/सिंहगड/);
});
test('two simulated Lambda instances share only digests, context and coarse query history',async()=>{
  const seen=new Set(),contexts=new Map(),logs=[],sent=[];
  const storage={
    reserve:async id=>{if(seen.has(id))return false;seen.add(id);return true},
    release:async id=>seen.delete(id),getContext:async id=>contexts.get(id),
    setContext:async (id,value)=>contexts.set(id,value),track:async row=>logs.push(row),
    patches:async()=>({sinhagad:{tip:'Bring water.'}})
  };
  const options={storage,now:()=>now,transport:async (_url,opts)=>{
    sent.push(JSON.parse(opts.body).text.body);
    return Response.json({messages:[{id:key()}]});
  }};
  const a=createWebhook(cfg,options),b=createWebhook(cfg,options);
  const first=message(),req=request([first]);
  await a(req);await b(req);
  await b(request([message('restaurants nearby')]));
  assert.equal(sent.length,2);assert.equal(logs.length,2);
  assert.match(sent[0],/Bring water/);assert.match(sent[1],/restaurants\+near\+Sinhagad/);
  assert.ok(!seen.has(first.id));assert.ok(!contexts.has(cfg.WA_TEST_SENDER));
  assert.equal(logs[0].channel,'whatsapp');
  assert.ok(!JSON.stringify(logs).includes(cfg.WA_TEST_SENDER));
});
