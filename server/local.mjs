import {randomBytes} from 'node:crypto';
import {createServer} from 'node:http';
import {createApp} from './api.mjs';
import {localStore} from './local-store.mjs';
import {fileURLToPath} from 'node:url';

const port=Number(process.env.PORT||3000);
const random=()=>randomBytes(24).toString('hex');
const settings={adminToken:process.env.ADMIN_TOKEN||random(),webhookSecret:process.env.WEBHOOK_SECRET||random(),
  geminiKey:process.env.GEMINI_API_KEY,model:process.env.GEMINI_MODEL};
const app=createApp(localStore(fileURLToPath(new URL('../.data/',import.meta.url))),settings);
createServer(async(req,res)=>{
  try{
    let size=0;
    const chunks=[];
    for await(const chunk of req){
      size+=chunk.length;
      if(size>2100000){res.writeHead(413,{'content-type':'application/json'});res.end('{"error":"Payload too large."}');return}
      chunks.push(chunk);
    }
    const {status,headers,body}=await app({method:req.method,path:req.url.split('?')[0],headers:req.headers,body:Buffer.concat(chunks).toString()});
    res.writeHead(status,headers);res.end(body);
  }catch{res.writeHead(400);res.end()}
}).listen(port,'127.0.0.1',()=>{
  console.log('Pune Trails is running at http://127.0.0.1:'+port);
  if(!process.env.ADMIN_TOKEN)console.log('Temporary local admin key (keep private):',settings.adminToken);
  console.log('Run npm run demo to simulate WhatsApp messages separately.');
});
