import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {guide,distance,validPoint,maps,describe,record} from '../web/guide.mjs';
import {places} from '../web/places.mjs';
import {localStore} from '../server/local-store.mjs';
import {createApp} from '../server/api.mjs';
import {respond} from '../server/ai.mjs';

const query=(text,extra={})=>guide({text,...extra});
const secret=()=>randomBytes(16).toString('hex');
const config={adminToken:secret(),webhookSecret:secret()};
function fixture(t,services={}){
  const dir=mkdtempSync(join(tmpdir(),'pune-'));
  t.after(()=>rmSync(dir,{force:true,recursive:true}));
  const app=createApp(localStore(dir),config,services);
  async function call(path,data,token){
    const r=await app({path:'/api/'+path,method:data?'POST':'GET',headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify(data)});
    return {code:r.status,data:JSON.parse(r.body)};
  }
  return {app,call,dir};
}
test('each place has three descriptions, coordinates and a local illustration',()=>{
  assert.equal(new Set(places.map(p=>p.id)).size,9);
  for(const p of places){
    assert.equal(p.detail.length,3);assert.equal(p.names.length,3);assert.ok(validPoint(p.point));
    assert.ok(readFileSync(new URL('../web/'+p.image,import.meta.url)).length>1000);
    assert.equal(new URL(maps(p)).searchParams.get('destination'),p.point.join(','));
  }
});
test('weekend example and specific interests',()=>{
  assert.ok(query('Suggest places to visit in Pune this weekend').ids.includes('sinhagad'));
  assert.equal(query('trekking').ids[0],'sinhagad');
  assert.equal(query('local food').ids[0],'misal');
  assert.deepEqual(query('hidden gems').ids,['garden','lake','kelkar']);
  assert.equal(query('1 day trip to Goa').ids.length,0);
});
test('plans respect chosen days and avoid duplicate stops',()=>{
  for(const text of ['two days','2-day plan','दो दिन','दोन दिवस']){
    const r=query(text);
    assert.equal(r.plan.length,2);
    assert.equal(r.ids.length,new Set(r.ids).size);
    assert.ok(r.plan.every(day=>day.length>0));
    assert.ok(describe(r,places).includes('google.com/maps'));
  }
  assert.equal(query('1 day itinerary nature').plan[0][0],'sinhagad');
  assert.equal(query('day in Pune').plan.length,1);
});
test('Marathi and Hindi messages select matching copy',()=>{
  const mr=query('मला पुण्यात किल्ले दाखवा');
  assert.equal(mr.lang,'mr');assert.ok(mr.ids.includes('sinhagad'));
  const hi=query('मुझे मंदिर दिखाओ');
  assert.equal(hi.lang,'hi');assert.ok(hi.ids.includes('ganpati'));
});
test('straight-line ranking and coordinate validation',()=>{
  assert.equal(distance([0,0],[0,0]),0);
  assert.ok(distance([0,0],[0,1])>111&&distance([0,0],[0,1])<112);
  assert.equal(query('near me',{location:[18.4416,73.7681]}).ids[0],'lake');
  assert.ok(!validPoint(['18',72])&&!validPoint([90,181]));
});
test('unknown nearby search asks for a landmark',()=>{
  const r=query('hotels nearby');assert.equal(r.ids.length,0);assert.deepEqual(r.kinds,[]);
});
test('analytics omit raw text, sender, location and attachments',()=>{
  const r=record({from:'abc',text:'private',location:[1,2],media:{mime:'image/jpeg',data:'sample'}},query('fort'),'web');
  assert.equal(r.intent,'image');
  for(const field of ['from','text','location','media'])assert.ok(!(field in r));
});
test('admin and WhatsApp use independent required secrets',async t=>{
  const {call}=fixture(t);
  assert.equal((await call('admin')).code,401);
  assert.equal((await call('admin',null,config.webhookSecret)).code,401);
  assert.equal((await call('whatsapp',{from:'1',text:'hello'},config.adminToken)).code,401);
  const closed=createApp({});
  assert.equal((await closed({method:'GET',path:'/api/admin',headers:{authorization:'Bearer undefined'}})).status,401);
});
test('chat and static routes serve real data but keep server files private',async t=>{
  const {app,call}=fixture(t);
  assert.equal((await call('places')).data.places.length,9);
  assert.equal((await call('chat',{text:'Aga Khan Palace'})).data.ids[0],'palace');
  for(const path of ['/','/app.mjs','/images/wada.jpg'])assert.equal((await app({path,method:'GET'})).status,200);
  for(const path of ['/../.env','/.data/guide.json','/server/ai.mjs','/images/../.env'])
    assert.equal((await app({path,method:'GET'})).status,404);
});
test('invalid requests fail before providers are invoked',async t=>{
  const {call,app}=fixture(t);
  for(const data of [{},{location:[-92,0]},{text:'x'.repeat(601)},{days:5},{text:4},{lang:'xx',text:'test'},
    {media:{mime:'image/jpeg',data:'SGk='}},{media:{mime:'image/svg+xml',data:'SGk='}}])
    assert.equal((await call('chat',data)).code,400);
  assert.equal((await app({method:'POST',path:'/api/chat',headers:{},body:'{}'})).status,415);
  assert.equal((await app({method:'POST',path:'/api/chat',body:'x'.repeat(2100001)})).status,413);
  assert.equal((await app({method:'POST',path:'/api/chat',headers:{'content-type':'application/json'},body:'{'})).status,400);
});
test('changes persist, can be restored, and are included in WhatsApp answers',async t=>{
  const {call,dir}=fixture(t);
  const update={window:'Morning',fee:'Confirm at counter',tip:'Bring a notebook.'};
  assert.equal((await call('admin/wada',update,config.adminToken)).code,200);
  assert.equal((await localStore(dir).patches()).wada.tip,update.tip);
  const r=await call('whatsapp',{from:'a',text:'Shaniwar Wada'},config.webhookSecret);
  assert.match(r.data.text,/Bring a notebook/);
  await call('admin/wada',{restore:true},config.adminToken);
  assert.equal((await call('places')).data.places[0].fee,'Ticketed');
});
test('WhatsApp keeps separate short-lived context for each sender',async t=>{
  const {call,dir}=fixture(t);
  const message=(from,text)=>call('whatsapp',{from,text},config.webhookSecret);
  const r=await message('sender-1','Sinhagad Fort');
  assert.equal(r.data.imagePath,'/images/sinhagad.jpg');
  const a=await message('sender-1','Show me nearby hotels and restaurants');
  assert.match(a.data.text,/restaurants\+near\+Sinhagad/);assert.match(a.data.text,/hotels\+near\+Sinhagad/);
  assert.equal((await message('sender-2','nearby hotels')).data.imagePath,null);
  assert.equal((await call('admin',null,config.adminToken)).data.logs.length,3);
  assert.ok(!readFileSync(join(dir,'guide.json'),'utf8').includes('sender-1'));
});
test('Polly adapter can return a base64 reply, with text fallback in Marathi',async t=>{
  const {call}=fixture(t,{speak:async(text,lang)=>'mock-'+lang});
  const send=text=>call('whatsapp',{from:'x',text,voice:true},config.webhookSecret);
  assert.equal((await send('Pune')).data.audioBase64,'mock-en');
  assert.equal((await send('मला किल्ले दाखवा')).data.audioBase64,undefined);
});
test('label hints are tentative and do not claim unique identification',async t=>{
  const {call}=fixture(t,{labels:async()=>['Fortress','Building']});
  const media={mime:'image/jpeg',data:readFileSync(new URL('../web/images/sinhagad.jpg',import.meta.url)).toString('base64')};
  const r=await call('chat',{media});
  assert.equal(r.data.engine,'rekognition');assert.match(r.data.answer,/possible/);assert.ok(r.data.ids.includes('sinhagad'));
});
test('Gemini validation accepts catalogue IDs and rejects invented ones',async()=>{
  const settings={geminiKey:secret()};
  const run=ids=>respond({text:'a quiet walk'},places,settings,{transport:async(url,options)=>{
    assert.ok(!url.includes(settings.geminiKey));assert.equal(options.headers['x-goog-api-key'],settings.geminiKey);
    return Response.json({candidates:[{content:{parts:[{text:JSON.stringify({answer:'Consider the garden.',ids,days:0})}]}}]});
  }});
  assert.equal((await run(['garden'])).engine,'gemini');
  assert.equal((await run(['invented'])).engine,'local');
});
test('provider failure retains a useful answer or requests typed input',async()=>{
  const fail={transport:async()=>{throw Error('Unavailable')}};
  const settings={geminiKey:secret()};
  assert.equal((await respond({text:'misal'},places,settings,fail)).ids[0],'misal');
  assert.deepEqual((await respond({media:{mime:'audio/ogg',data:'fake'}},places,settings,fail)).ids,[]);
});
