// AWS SDK v3 modules below are available in the managed Node.js Lambda runtime.
import {DynamoDBClient,GetItemCommand,PutItemCommand,DeleteItemCommand,QueryCommand} from '@aws-sdk/client-dynamodb';
import {S3Client,GetObjectCommand,PutObjectCommand,DeleteObjectCommand} from '@aws-sdk/client-s3';
import {SSMClient,GetParameterCommand} from '@aws-sdk/client-ssm';
import {RekognitionClient,DetectLabelsCommand} from '@aws-sdk/client-rekognition';
import {PollyClient,SynthesizeSpeechCommand} from '@aws-sdk/client-polly';
import {randomUUID} from 'node:crypto';
import {createApp} from './api.mjs';
import {createWebhook,fromGateway} from './whatsapp.mjs';

const options={maxAttempts:2};
const db=new DynamoDBClient(options), s3=new S3Client(options), ssm=new SSMClient(options);
const polly=new PollyClient(options), recognizer=new RekognitionClient(options);
const {TABLE:TableName,BUCKET:Bucket,CONFIG_NAME:Name}=process.env;
const now=()=>Math.floor(Date.now()/1000);
const key=(pk,sk)=>({pk:{S:pk},sk:{S:sk}});
async function put(pk,sk,data,ttl){
  const Item={...key(pk,sk),data:{S:JSON.stringify(data)}};
  if(ttl)Item.expiresAt={N:String(now()+ttl)};
  await db.send(new PutItemCommand({TableName,Item}));
}
async function query(pk){
  const data=await db.send(new QueryCommand({TableName,KeyConditionExpression:'pk = :pk',
    ExpressionAttributeValues:{':pk':{S:pk}},ConsistentRead:true,ScanIndexForward:false,Limit:100}));
  return (data.Items||[]).filter(i=>!i.expiresAt||Number(i.expiresAt.N)>now()).map(i=>JSON.parse(i.data.S));
}
const store={
  async reserve(id){
    try {
      await db.send(new PutItemCommand({TableName,
        Item:{...key('delivery',id),expiresAt:{N:String(now()+600)}},
        ConditionExpression:'attribute_not_exists(pk)'}));
      return true;
    } catch(error) {
      if (error.name==='ConditionalCheckFailedException') return false;
      throw error;
    }
  },
  release:id=>db.send(new DeleteItemCommand({TableName,Key:key('delivery',id)})),
  async patches(){return Object.fromEntries((await query('place')).map(p=>[p.id,p]))},
  async edit(id,patch){
    const Key='images/'+id+'.jpg';
    if(patch.restore){
      await s3.send(new DeleteObjectCommand({Bucket,Key}));
      await db.send(new DeleteItemCommand({TableName,Key:key('place',id)}));return;
    }
    const {media,...fields}=patch;
    if(media)await s3.send(new PutObjectCommand({Bucket,Key,Body:Buffer.from(media.data,'base64'),ContentType:media.mime}));
    await put('place',id,{...fields,id});
  },
  logs:()=>query('activity'),
  track:event=>put('activity',event.time+'#'+randomUUID(),event,30*86400),
  async getContext(id){
    const {Item}=await db.send(new GetItemCommand({TableName,Key:key('conversation',id),ConsistentRead:true}));
    return Item&&Number(Item.expiresAt.N)>now()?JSON.parse(Item.data.S):undefined;
  },
  setContext:(id,place)=>put('conversation',id,place,1800)
};
const services={
  async image(Key){
    try{
      const r=await s3.send(new GetObjectCommand({Bucket,Key}));
      return {body:Buffer.from(await r.Body.transformToByteArray()),mime:r.ContentType==='image/png'?'image/png':'image/jpeg'};
    }catch(e){
      if(!['NoSuchKey','NotFound'].includes(e.name))console.warn('Using packaged illustration',e.name);
      return null;
    }
  },
  async labels(media){
    const r=await recognizer.send(new DetectLabelsCommand({
      Image:{Bytes:Buffer.from(media.data,'base64')},MinConfidence:78,MaxLabels:10
    }),{abortSignal:AbortSignal.timeout(4000)});
    return (r.Labels||[]).map(l=>l.Name).filter(Boolean);
  },
  async speak(text,lang){
    const r=await polly.send(new SynthesizeSpeechCommand({Engine:'standard',VoiceId:'Aditi',OutputFormat:'mp3',
      LanguageCode:lang==='hi'?'hi-IN':'en-IN',Text:text}),{abortSignal:AbortSignal.timeout(4500)});
    return Buffer.from(await r.AudioStream.transformToByteArray()).toString('base64');
  }
};
let app,direct,expires=0;
export async function handler(event){
  if(!app||Date.now()>expires){
    let settings={};
    try{
      const result=await ssm.send(new GetParameterCommand({Name,WithDecryption:true}));
      settings=JSON.parse(result.Parameter.Value);
      if(!settings||typeof settings!=='object')throw Error('Invalid settings');
    }catch(e){
      console.warn('Config unavailable. Admin, bridge and Gemini disabled.',e.name);
      settings={};
    }
    // Paid public inference is opt-in. WhatsApp uses a separate authenticated route.
    const publicProviders=settings.publicAI===true;
    const publicApp=createApp(store,{adminToken:settings.adminToken},{image:services.image});
    const fullApp=createApp(store,settings,services);
    app=req=>publicProviders||req.path==='/api/whatsapp'?fullApp(req):publicApp(req);
    direct=undefined;
    if (settings.whatsappTest?.WA_TEST_MODE==='yes') {
      try { direct=createWebhook(settings.whatsappTest,{storage:store}); }
      catch { console.warn('Invalid WhatsApp test settings. Direct callback disabled.'); }
    }
    expires=Date.now()+60000;
  }
  if(event.rawPath==='/whatsapp')return fromGateway(event,direct);
  const response=await app({method:event.requestContext.http.method,path:event.rawPath,headers:event.headers,
    body:event.isBase64Encoded?Buffer.from(event.body||'','base64').toString():event.body||''});
  const binary=Buffer.isBuffer(response.body);
  return {statusCode:response.status,headers:response.headers,isBase64Encoded:binary,
    body:binary?response.body.toString('base64'):response.body};
}
