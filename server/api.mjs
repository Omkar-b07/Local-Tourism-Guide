import {createHmac,timingSafeEqual} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {extname} from 'node:path';
import {languages,places,local} from '../web/places.mjs';
import {describe,validPoint,record} from '../web/guide.mjs';
import {respond} from './ai.mjs';

const ids=new Set(places.map(p=>p.id));
const maxBytes=2100000;
const types={'.html':'text/html; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css','.svg':'image/svg+xml','.jpg':'image/jpeg'};
const assets=new Set(['index.html','mark.svg','app.mjs','icons.mjs','places.mjs','guide.mjs','style.css','images/pune.jpg',...places.map(p=>p.image)]);
const common={'x-content-type-options':'nosniff','referrer-policy':'no-referrer',
  'content-security-policy':"default-src 'self'; img-src 'self' data:; media-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"};
const reply=(data,status=200)=>({status,headers:{...common,'content-type':'application/json; charset=utf-8','cache-control':'no-store'},body:JSON.stringify(data)});
class ClientError extends Error {}
const requireValue=(ok,message='Invalid request.')=>{if(!ok)throw new ClientError(message)};
function authorized(expected,actual){
  if(!expected||typeof actual!=='string')return false;
  const a=Buffer.from('Bearer '+expected),b=Buffer.from(actual);
  return a.length===b.length&&timingSafeEqual(a,b);
}
function mediaFile(media,imageOnly=false){
  requireValue(media&&typeof media.data==='string'&&media.data.length<=2000000&&media.data.length%4===0&&
    /^[A-Za-z0-9+/]+={0,2}$/.test(media.data),'Invalid base64 or file exceeds 1.5 MB.');
  const b=Buffer.from(media.data,'base64');
  const signature=b.subarray(0,8).toString('hex');
  const valid={
    'image/jpeg':signature.startsWith('ffd8ff'),
    'image/png':signature==='89504e470d0a1a0a',
    'audio/ogg':signature.startsWith('4f676753'),
    'audio/wav':signature.startsWith('52494646'),
    'audio/mpeg':/^(494433|ff[e-f])/.test(signature),
    'audio/mp4':signature.endsWith('66747970')
  };
  requireValue(typeof media.mime==='string'&&valid[media.mime]===true&&(!imageOnly||media.mime.startsWith('image/')),'Unsupported file type.');
  return {mime:media.mime,data:media.data};
}
function inputOf(body){
  const {text='',lang='en',days,location,previous,focus,media}=body;
  requireValue(typeof text==='string'&&text.length<=600&&languages.includes(lang),'Use a message up to 600 characters and en, hi or mr.');
  requireValue(location===undefined||validPoint(location),'Use [latitude, longitude].');
  requireValue(days===undefined||[1,2].includes(days),'Choose one or two days.');
  requireValue(text.trim()||location||media||days||ids.has(focus),'Please enter a question.');
  return {text:text.trim(),lang,days,location,previous:ids.has(previous)?previous:undefined,focus:ids.has(focus)?focus:undefined,
    media:media===undefined?undefined:mediaFile(media)};
}
function patchOf(body){
  if(body.restore===true)return {restore:true};
  const patch={};
  for(const [k,max] of Object.entries({window:40,fee:60,tip:240})){
    requireValue(typeof body[k]==='string'&&body[k].trim()&&body[k].length<=max&&!/[\r\n]/.test(body[k]),'Check the entry fee, visit window and tip.');
    patch[k]=body[k].trim();
  }
  if(body.media)patch.media=mediaFile(body.media,true);
  return patch;
}
async function asset(path,services){
  const key=path.slice(1)||'index.html';
  if(!assets.has(key))return reply({error:'Not found.'},404);
  const data=key.startsWith('images/')&&services.image?await services.image(key):null;
  const bytes=data?.body||await readFile(new URL('../web/'+key,import.meta.url));
  return {status:200,headers:{...common,'content-type':data?.mime||types[extname(key)],'cache-control':'no-cache'},body:bytes};
}
export function createApp(store,settings={},services={}){
  return async function handle({method,path,headers={},body=''}) {
    try{
      if(method==='GET'&&!path.startsWith('/api/'))return await asset(path,services);
      const hook=path==='/api/whatsapp';
      const admin=path==='/api/admin'||path.startsWith('/api/admin/');
      if((admin||hook)&&!authorized(admin?settings.adminToken:settings.webhookSecret,headers.authorization))
        return reply({error:'Missing or incorrect access key.'},401);
      if(method==='GET'&&path==='/api/admin')return reply({logs:await store.logs()});
      if(method==='GET'&&path==='/api/health')return reply({ok:true});
      if(method==='GET'&&path==='/api/places'){
        const edits=await store.patches();
        return reply({places:places.map(p=>({...p,...edits[p.id]})),features:{
          gemini:!!settings.geminiKey,vision:!!(settings.geminiKey||services.labels),polly:!!services.speak}});
      }
      if(method!=='POST')return reply({error:'Unknown endpoint.'},404);
      if(Buffer.byteLength(body)>maxBytes)return reply({error:'Payload too large.'},413);
      if(!/^application\/json\b/i.test(headers['content-type']||''))return reply({error:'Send JSON.'},415);
      let data;
      try{data=JSON.parse(body)}catch{return reply({error:'Invalid JSON.'},400)}
      requireValue(data&&typeof data==='object'&&!Array.isArray(data));
      const id=path.split('/').at(-1);
      if(admin&&ids.has(id)&&path==='/api/admin/'+id){
        await store.edit(id,patchOf(data));return reply({ok:true});
      }
      if(path==='/api/speech'){
        requireValue(typeof data.text==='string'&&data.text.trim()&&data.text.length<=900&&['hi','en'].includes(data.lang));
        if(!services.speak)return reply({error:'Speech unavailable.'},503);
        return reply({audio:await services.speak(data.text,data.lang)});
      }
      if(!hook&&path!=='/api/chat')return reply({error:'Unknown endpoint.'},404);
      const input=inputOf(data);
      let contact;
      if(hook){
        requireValue(typeof data.from==='string'&&data.from.length>0&&data.from.length<=128,'Missing sender ID.');
        contact=createHmac('sha256',settings.webhookSecret).update(data.from).digest('hex');
        input.previous=await store.getContext(contact);
      }
      const edits=await store.patches();
      const catalog=places.map(p=>({...p,...edits[p.id]}));
      const result=await respond(input,catalog,settings,services);
      if(!result.ids.length)result.kinds=[];
      await store.track(record(input,result,hook?'whatsapp':'web'));
      if(!hook)return reply(result);
      if(result.ids.length)await store.setContext(contact,result.ids[0]);
      const output={text:describe(result,catalog,input.location),lang:result.lang,engine:result.engine,
        imagePath:result.ids.length?'/images/'+result.ids[0]+'.jpg':null};
      if(data.voice===true&&services.speak&&result.lang!=='mr'){
        const message=[result.answer,...result.ids.map(id=>local(catalog.find(p=>p.id===id).names,result.lang))].join('. ');
        try{output.audioBase64=await services.speak(message.slice(0,900),result.lang)}
        catch{console.warn('Polly unavailable. Sending text only.')}
      }
      return reply(output);
    }catch(err){
      if(err instanceof ClientError)return reply({error:err.message},400);
      console.error('Guide request failed',err.name);
      return reply({error:'The guide could not complete this request. Try again.'},500);
    }
  };
}
