import {createHmac,randomBytes} from 'node:crypto';
import {createWebhook,webhookServer} from '../server/whatsapp.mjs';

const random=()=>randomBytes(24).toString('hex');

async function offline(){
  const settings={WA_PHONE_NUMBER_ID:'123456789',WA_TEST_SENDER:'15550100000',
    WA_APP_SECRET:random(),WA_VERIFY_TOKEN:random(),WA_ACCESS_TOKEN:random(),WA_GRAPH_VERSION:'v25.0'};
  let replies=0;
  // An injected transport means even a configured .env cannot send anything from this demo.
  const handle=createWebhook(settings,{transport:async (_url,options)=>{
    console.log('\nGuide > '+JSON.parse(options.body).text.body);
    return Response.json({messages:[{id:'demo-'+(++replies)}]});
  }});
  const check=await handle({method:'GET',path:'/whatsapp?hub.mode=subscribe&hub.challenge=789&hub.verify_token='+settings.WA_VERIFY_TOKEN});
  if(check.status!==200||check.text!=='789')throw Error('Verification failed');
  console.log('Offline WhatsApp exercise. Signature verification and reply formatting only.');
  const custom=process.argv.slice(3).join(' ');
  const questions=custom?[custom]:['Tell me about Sinhagad Fort','Show me nearby hotels and restaurants','मला पुण्यात दोन दिवस फिरायचे आहे'];
  for(const text of questions){
    console.log('\nVisitor > '+text);
    const message={id:random(),from:settings.WA_TEST_SENDER,timestamp:String(Math.floor(Date.now()/1000)),type:'text',text:{body:text}};
    const value={messaging_product:'whatsapp',metadata:{phone_number_id:settings.WA_PHONE_NUMBER_ID},messages:[message]};
    const body=JSON.stringify({object:'whatsapp_business_account',entry:[{changes:[{field:'messages',value}]}]});
    const signature='sha256='+createHmac('sha256',settings.WA_APP_SECRET).update(body).digest('hex');
    const response=await handle({method:'POST',path:'/whatsapp',headers:{'x-hub-signature-256':signature},body});
    if(response.status!==200)throw Error('Callback failed');
  }
  if(replies!==questions.length)throw Error('Unexpected reply count');
  console.log('\n'+replies+' replies simulated. Zero network requests.');
}

if(process.argv[2]==='--demo'){
  await offline();
}else{
  try{
    if(process.env.WA_TEST_MODE!=='yes')throw Error('Confirm your Meta test number first. Follow docs/NO-COST.md.');
    const server=webhookServer(createWebhook(process.env));
    server.on('error',()=>{console.error('Cannot open local port 8787. Close any earlier demo first.');process.exitCode=1});
    server.listen(8787,'127.0.0.1',()=>{
      console.log('Test callback ready at http://127.0.0.1:8787/whatsapp');
      console.log('Only one configured test sender can receive text replies. Press Ctrl+C to stop.');
    });
  }catch(error){console.error(error.message);process.exitCode=1}
}
