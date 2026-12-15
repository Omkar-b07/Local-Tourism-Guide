// Optional local Meta test-number adapter. No cloud inference, templates or proactive sends.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { guide, describe, validPoint, record } from '../web/guide.mjs';
import { places } from '../web/places.mjs';

const MAX_BODY = 256 * 1024;
const FRESH = 300;
const list = value => Array.isArray(value) ? value : [];

function same(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const left = Buffer.from(a), right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function configFrom(env) {
  const fields = {
    WA_PHONE_NUMBER_ID: /^\d{5,30}$/,
    WA_TEST_SENDER: /^[1-9]\d{6,14}$/,
    WA_APP_SECRET: /^\S{16,}$/,
    WA_VERIFY_TOKEN: /^[a-zA-Z0-9_-]{20,128}$/,
    WA_ACCESS_TOKEN: /^\S{20,}$/,
    WA_GRAPH_VERSION: /^v\d{1,2}\.\d$/
  };
  const config = {};
  for (const [key, pattern] of Object.entries(fields)) {
    if (!pattern.test(env[key] || '')) throw Error('Set '+key+' in your private .env file. See docs/NO-COST.md.');
    config[key] = env[key];
  }
  if (new Set([config.WA_APP_SECRET,config.WA_ACCESS_TOKEN,config.WA_VERIFY_TOKEN]).size !== 3)
    throw Error('Use separate Meta credentials and a unique webhook verification token.');
  return config;
}

function* messages(event, config) {
  if (event?.object !== 'whatsapp_business_account') return;
  for (const entry of list(event.entry)) {
    for (const change of list(entry?.changes)) {
      const data = change?.value;
      if (change?.field !== 'messages' || data?.messaging_product !== 'whatsapp' ||
          data.metadata?.phone_number_id !== config.WA_PHONE_NUMBER_ID) continue;
      for (const m of list(data.messages)) {
        if (m?.from !== config.WA_TEST_SENDER || typeof m.id !== 'string' || !m.id || m.id.length > 512) continue;
        const time = Number(m.timestamp);
        if (!Number.isSafeInteger(time)) continue;
        if (m.type === 'text' && typeof m.text?.body === 'string' && m.text.body.trim()) {
          yield { id:m.id, time, input:{ text:m.text.body.trim().slice(0,600) } };
        } else if (m.type === 'location') {
          const location = [m.location?.latitude,m.location?.longitude];
          if (validPoint(location)) yield { id:m.id, time, input:{ text:'near me', location } };
        }
      }
    }
  }
}

export function createWebhook(env, { storage, transport=fetch, now=()=>Math.floor(Date.now()/1000) } = {}) {
  const cfg = configFrom(env);
  const url = 'https://graph.facebook.com/'+cfg.WA_GRAPH_VERSION+'/'+cfg.WA_PHONE_NUMBER_ID+'/messages';
  const digest = key => createHmac('sha256',cfg.WA_APP_SECRET).update(key).digest('hex');
  const contact = digest('sender/'+cfg.WA_TEST_SENDER);
  const seen = new Map();
  let previous, lastSeen=0, tail=Promise.resolve();

  async function processMessages(event) {
    for (const [id,until] of seen) if (until < now()) seen.delete(id);
    for (const {id,time,input} of messages(event,cfg)) {
      // A very short freshness window keeps replies inside the service conversation.
      const age = now()-time;
      if (age < -30 || age > FRESH || seen.has(id)) continue;
      const lastPlace = storage ? await storage.getContext(contact) : now()-lastSeen<1800 ? previous : undefined;
      const edits = storage ? await storage.patches() : {};
      const catalog = places.map(p=>({...p,...edits[p.id]}));
      const result = guide({...input,previous:lastPlace},catalog);
      const body = describe(result,catalog,input.location);
      const delivery = digest('message/'+id);
      if (storage && !await storage.reserve(delivery)) continue;
      try {
        const response = await transport(url,{
          method:'POST',redirect:'error',signal:AbortSignal.timeout(6500),
          headers:{'Content-Type':'application/json',Authorization:'Bearer '+cfg.WA_ACCESS_TOKEN},
          body:JSON.stringify({messaging_product:'whatsapp',to:cfg.WA_TEST_SENDER,
            type:'text',text:{preview_url:false,body}})
        });
        if (!response.ok) throw Error('Meta rejected the reply.');
        const receipt = await response.json();
        if (!receipt?.messages?.[0]?.id) throw Error('No message receipt.');
      } catch(error) {
        if (storage) await storage.release(delivery);
        throw error;
      }
      seen.set(id,time+FRESH);
      if (result.ids.length) {
        previous = result.ids[0];
        lastSeen = now();
        if (storage) await storage.setContext(contact,previous);
      }
      if (storage) await storage.track(record(input,result,'whatsapp'));
    }
  }

  return async function handle({ method, path, body=Buffer.alloc(0), headers={} }) {
    const reject = status => ({status,text:'Rejected'});
    const u = new URL(path,'http://localhost');
    if (u.pathname !== '/whatsapp') return reject(404);
    if (method === 'GET') {
      const get = name => u.searchParams.get('hub.'+name);
      if (get('mode') !== 'subscribe' || !same(get('verify_token'),cfg.WA_VERIFY_TOKEN) ||
          !/^\d{1,30}$/.test(get('challenge') || '')) return reject(403);
      return { status:200,text:get('challenge') };
    }
    if (method !== 'POST') return reject(405);
    if (Buffer.byteLength(body) > MAX_BODY) return reject(413);
    const expected='sha256='+createHmac('sha256',cfg.WA_APP_SECRET).update(body).digest('hex');
    if (!same(headers['x-hub-signature-256'],expected)) return reject(403);
    let event;
    try { event=JSON.parse(body.toString('utf8')); } catch { return reject(400); }
    // Serialise callbacks for this one test sender so retries and follow-ups are ordered.
    const work = tail.then(()=>processMessages(event));
    tail = work.catch(()=>{});
    try { await work; } catch { return {status:502,text:'Reply unavailable'}; }
    return {status:200,text:'OK'};
  };
}

export function webhookServer(handle) {
  return createServer(async (req,res)=>{
    res.setHeader('Content-Type','text/plain; charset=utf-8');
    res.setHeader('Cache-Control','no-store');
    try {
      const chunks=[];
      let size=0;
      for await (const chunk of req) {
        size+=chunk.length;
        if (size>MAX_BODY) {res.writeHead(413);res.end();return}
        chunks.push(chunk);
      }
      const out=await handle({method:req.method,path:req.url,headers:req.headers,body:Buffer.concat(chunks)});
      if(out.status===502) console.warn('Reply failed. Check the test token, test number and app permissions.');
      res.writeHead(out.status);res.end(out.text);
    } catch {res.writeHead(400);res.end()}
  });
}

// Keep the exact bytes from HTTP API payload v2 for signature verification.
export async function fromGateway(event,handle) {
  const headers={'content-type':'text/plain; charset=utf-8','cache-control':'no-store'};
  if (!handle) return {statusCode:404,headers,body:'Disabled'};
  const out=await handle({
    method:event.requestContext.http.method,
    path:event.rawPath+(event.rawQueryString?'?'+event.rawQueryString:''),
    body:Buffer.from(event.body||'',event.isBase64Encoded?'base64':'utf8'),
    headers:event.headers||{}
  });
  return {statusCode:out.status,headers,body:out.text};
}
