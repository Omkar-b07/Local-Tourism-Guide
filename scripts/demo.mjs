import {createApp} from '../server/api.mjs';
import {localStore} from '../server/local-store.mjs';
import {randomBytes} from 'node:crypto';
const webhookSecret=randomBytes(24).toString('hex');
const app=createApp(localStore('.data/simulation'),{webhookSecret});
for(const text of ['Suggest places to visit in Pune this weekend','Tell me about Sinhagad Fort','Show me nearby hotels and restaurants','मला पुण्यात दोन दिवस फिरायचे आहे']){
  const result=await app({path:'/api/whatsapp',method:'POST',headers:{authorization:'Bearer '+webhookSecret,'content-type':'application/json'},
    body:JSON.stringify({from:'demo-user',text})});
  if(result.status!==200)throw Error(result.body);
  console.log('\nYou > '+text+'\n\nGuide > '+JSON.parse(result.body).text+'\n');
}
