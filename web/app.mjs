import {places, categories, local, languages} from './places.mjs';
import {guide, maps, station, distance, describe, record} from './guide.mjs';
import {icon} from './icons.mjs';

const $ = selector=>document.querySelector(selector);
const demo = document.documentElement.dataset.mode === 'demo';
const read = (key,fallback)=>{try{return JSON.parse(localStorage.getItem('pt-'+key)) ?? fallback}catch{return fallback}};
const save = (key,value)=>localStorage.setItem('pt-'+key,JSON.stringify(value));
const esc = s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const saved = new Set(read('saved',[]));
let lang = read('lang','en'), filter='All', keyword='', current='explore', previous='', point=null;
let catalog=places, config={}, answer=null, plan=read('plan',null), adminKey='', timer, audio;
let waiting=false;
const t = (...s)=>local(s,lang);
const place = id=>catalog.find(p=>p.id===id);
const name = p=>local(p.names,lang);
const action = (a,label,ic='',cls='secondary')=>`<button type="button" data-do="${a}" class="${cls}">${ic?icon(ic):''}${esc(label)}</button>`;
const typeIcon = {All:'grid',Heritage:'heritage',Nature:'leaf',Spiritual:'temple',Food:'food',Museum:'heritage'};
const el = $('#content'), dialog = $('#modal'), reply = $('#reply');
const placeLabel = p => local(categories[p.type],lang);
const visits = ()=>t('Suggested times only. Confirm opening hours, access and fees before travelling.',
  'समय अनुमानित हैं। खुलने का समय और शुल्क जाँचें।','वेळा सुचवलेल्या आहेत. निघण्याआधी वेळ व शुल्क तपासा.');
const source = ()=>point?t('your location','आपकी लोकेशन','तुमचे स्थान'):'Pune Junction';
const km = p => distance(point||station,p.point).toFixed(1)+' km';
const nearText=()=>t('Near me','मेरे पास','माझ्याजवळ');
const dayText=i=>t('Day','दिन','दिवस')+' '+i;
const waitText=()=>t('Finding places…','जगहें खोज रहे हैं…','शोध सुरू आहे…');
function toast(message){
  const box=$('#toast'); box.textContent=message;box.hidden=false;clearTimeout(timer);
  timer=setTimeout(()=>box.hidden=true,4500);
}
function show(html){
  dialog.innerHTML=`<button type="button" class="close" aria-label="Close" data-do="close">${icon('x')}</button>${html}`;
  if(!dialog.open)dialog.showModal();
  dialog.scrollTop=0;
}
async function request(path,body,admin=false) {
  const headers={};
  if(admin)headers.authorization='Bearer '+adminKey;
  if(body)headers['Content-Type']='application/json';
  const res=await fetch('api/'+path,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(30000)});
  if(!res.headers.get('content-type')?.includes('application/json'))throw Error('Guide server unavailable. Run npm start and use the printed URL.');
  const data=await res.json();
  if(!res.ok)throw Error(data.error||'Please try again.');
  return data;
}
async function init(){
  if(demo)catalog=places.map(p=>({...p,...read('overrides',{})[p.id]}));
  else {const data=await request('places');catalog=data.places;config=data.features}
}
function translate(){
  document.documentElement.lang=lang;$('#lang').value=lang;
  ['explore','plan','saved'].forEach((tab,i)=>{$(`[data-tab="${tab}"] span`).textContent=[
    t('Explore','खोजें','फिरूया'),t('Trip planner','यात्रा योजना','सहल योजना'),t('Saved','पसंदीदा','जतन केलेले')][i]});
  $('#title').innerHTML=t('Discover <em>Pune.</em>','घूमिए <em>पुणे।</em>','चला <em>पुणे फिरूया.</em>');
  $('#subtitle').textContent=t('Your local guide to places, food and day trips.','घूमने, खाने और दिन भर की यात्रा के लिए आपका गाइड।','भटकंती, खाद्यपदार्थ आणि सहलींसाठी तुमचा मार्गदर्शक.');
  $('#question').placeholder=t('Ask me anything about Pune…','पुणे के बारे में पूछें…','पुण्याबद्दल विचारा…');
  $('#quick').innerHTML=[
    ['day',t('Plan a day','एक दिन','एक दिवस'),'plan'],
    ['food',t('Local food','स्थानीय खाना','स्थानिक खाद्य'),'food'],
    ['hidden',t('Hidden gems','अनदेखी जगहें','वेगळी ठिकाणे'),'spark'],
    ['near',nearText(),'near']
  ].map(row=>action(...row,'')).join('');
  $('#count').textContent=saved.size||'';
}
function heart(p,cls='heart'){
  const on=saved.has(p.id);
  const label=on?t('Unsave','हटाएँ','काढा'):t('Save','सहेजें','जतन करा');
  return `<button class="${cls} ${on?'liked':''}" data-do="save:${p.id}" aria-label="${label} ${esc(name(p))}" aria-pressed="${on}" title="${label}">${icon('heart')}${cls==='heart'?'':label}</button>`;
}
function drawCards(){
  const list=catalog.filter(p=>(current!=='saved'||saved.has(p.id))&&(filter==='All'||p.type===filter)&&
    [p.area,...p.names,...p.aliases,...p.tags].join(' ').toLowerCase().includes(keyword.toLowerCase().trim()));
  $('.cards').innerHTML=list.map(p=>`<article class="card">
    <button class="view" data-do="open:${p.id}"><span class="pic"><img src="${esc(p.image)}" alt="" loading="lazy"><span class="badge">${placeLabel(p)}</span></span>
    <span class="info"><span class="name">${esc(name(p))}</span>
    <span class="meta">${icon('pin')}${esc(p.area)}<span class="dot">·</span>${icon('clock')}${p.minutes} min</span></span></button>
    ${heart(p)}</article>`).join('');
  $('#noPlaces').hidden=!!list.length;
}
function explore(){
  const isSaved=current==='saved';
  const title=isSaved?t('Saved places','पसंदीदा जगहें','जतन केलेली ठिकाणे'):t('Places to explore','घूमने की जगहें','फिरण्याची ठिकाणे');
  el.innerHTML=`<div class="line ${isSaved?'section':''}"><h2>${title}</h2>
  <label class="search">${icon('search')}<input type="search" id="find" aria-label="Search places" value="${esc(keyword)}" placeholder="${t('Search places','जगह खोजें','ठिकाण शोधा')}"></label></div>
  <div class="filters">${Object.keys(categories).map(k=>action('filter:'+k,local(categories[k],lang),typeIcon[k],k===filter?'active':'')).join('')}</div>
  <div class="cards"></div><div id="noPlaces" class="panel empty" hidden><p>${isSaved&&!saved.size?t('Tap a heart to save a place here.','पसंदीदा जगह पर दिल दबाएँ।','आवडलेल्या ठिकाणावर हृदय दाबा.'):t('No matching places.','कोई जगह नहीं मिली।','ठिकाण सापडले नाही.')}</p>${action('reset',t('Explore all places','सभी जगहें','सर्व ठिकाणे'),'compass')}</div>`;
  $('#find').oninput=e=>{keyword=e.target.value;drawCards()};
  drawCards();
}
function mapLink(p,k){
  const [label,ic]=({route:[t('Directions','रास्ता','मार्ग'),'route'],hotels:[t('Hotels','होटल','हॉटेल'),'bed'],
    restaurants:[t('Restaurants','रेस्तराँ','उपाहारगृहे'),'food']})[k];
  return `<a target="_blank" rel="noopener noreferrer" class="${k==='route'?'primary':'secondary'}" href="${esc(maps(p,k))}">${icon(ic)}${label}</a>`;
}
function details(p){
  previous=p.id;
  show(`<img src="${esc(p.image)}" class="cover" alt="${esc(name(p))}"><div class="body">
    <div class="eyebrow">${placeLabel(p)} · ${esc(p.area)}</div>
    <h2>${esc(name(p))}</h2><p>${esc(local(p.detail,lang))}</p>
    <div class="facts">${icon('clock')} &nbsp;${esc(p.window)} · ${esc(p.fee)}<br>
    ${icon('pin')} &nbsp;${km(p)} · ${t('straight line from','सीधी दूरी','सरळ अंतर')} ${source()}</div>
    ${lang==='en'?`<p>${esc(p.tip)}</p>`:''}<small>${visits()}</small>
    <div class="actions">${mapLink(p,'route')}${heart(p,'secondary')}${mapLink(p,'restaurants')}${mapLink(p,'hotels')}</div>
    <div class="actions">${action('read:'+p.id,t('Listen','सुनें','ऐका'),'audio','link')}</div></div>`);
}
function step(p){
  if(!p)return '';
  return `<button class="step" data-do="open:${p.id}"><img alt="" src="${esc(p.image)}">
  <span><b>${esc(name(p))}</b><small>${esc(p.window)} · ${km(p)} · ${esc(p.fee)}</small></span>${icon('pin')}</button>`;
}
function summary(r){
  const groups=r.plan.length?r.plan:[r.ids];
  return `<p>${esc(r.answer)}</p><div class="days">${groups.map((ids,i)=>`<div>${r.plan.length?`<h3>${dayText(i+1)}</h3>`:''}
    ${ids.map(id=>step(place(id))).join('')}</div>`).join('')}</div>
    ${r.ids.length?`<small class="muted">${visits()} ${t('Straight-line distance from','सीधी दूरी','सरळ अंतर')} ${source()}.</small>`:''}
    <div class="actions">${(r.ids.length?r.kinds:[]).map(k=>mapLink(place(r.ids[0]),k)).join('')}
      ${action('speak',t('Listen','सुनें','ऐका'),'audio')}
      ${action('copy',t('Copy','कॉपी','प्रत करा'),'copy')}
      ${r.plan.length&&current==='explore'?`<a class="primary" href="#plan">${icon('plan')}${t('View plan','योजना देखें','योजना पाहा')}</a>`:''}
    </div>`;
}
function showReply(){
  reply.hidden=!answer||current!=='explore';
  if(!reply.hidden)reply.innerHTML=`<div class="line"><h3>${icon('compass')} ${answer.engine==='gemini'?'Gemini':answer.engine==='rekognition'?'Amazon Rekognition':t('Local guide','स्थानीय गाइड','स्थानिक मार्गदर्शक')}</h3>
  <button class="iconbtn" data-do="dismiss" aria-label="Close answer">${icon('x')}</button></div>${summary(answer)}`;
}
function planner(){
  el.innerHTML=`<h2 class="section">${t('Plan your trip','यात्रा की योजना','सहलीची योजना')}</h2>
    <form id="planner" class="panel"><div class="boxrow"><label class="field">${t('Duration','अवधि','कालावधी')}
    <select name="days"><option value="1">${t('One day','एक दिन','एक दिवस')}</option><option value="2" ${plan?.plan.length===2?'selected':''}>${t('Two days','दो दिन','दोन दिवस')}</option></select></label>
    <label class="field">${t('Main interest','पसंद','आवड')}<select name="interest">${['highlights','heritage','nature','temple','food','trek','family'].map((k,i)=>`<option value="${k}" ${plan?.interest===k?'selected':''}>${[t('Highlights','खास जगहें','प्रमुख ठिकाणे'),...['Heritage','Nature','Spiritual','Food'].map(c=>local(categories[c],lang)),t('Trekking','ट्रेकिंग','गिरिभ्रमण'),t('Family','परिवार','कुटुंब')][i]}</option>`).join('')}</select></label>
    <button class="primary">${icon('plan')}${t('Create itinerary','योजना बनाएं','योजना बनवा')}</button></div></form>
    ${plan?`<div class="panel">${summary(plan)}<div class="actions">${action('clear',t('Clear plan','योजना हटाएँ','योजना काढा'),'x','link')}</div></div>`:''}`;
  $('#planner').onsubmit=e=>{e.preventDefault();const {days,interest}=Object.fromEntries(new FormData(e.target));ask({days:Number(days),text:days+' day itinerary '+interest},interest)};
}
function render(){
  current=['saved','admin','plan'].includes(location.hash.slice(1))?location.hash.slice(1):'explore';
  translate();
  document.querySelectorAll('[data-tab]').forEach(a=>a.classList.toggle('active',a.dataset.tab===current));
  $('#hero').hidden=current!=='explore';showReply();
  if(current==='plan')planner();else if(current==='admin')admin();else explore();
}
async function ask(extra,interest){
  if(waiting)return;
  waiting=true;
  const origin=current;
  const input={previous,lang,...extra};
  if(point)input.location=point;
  const send=origin==='plan'?$('#planner .primary'):$('.send');
  const old=send.innerHTML;send.disabled=true;send.innerHTML='…';
  const question=$('#question');
  if(origin==='explore'){reply.hidden=false;reply.textContent=waitText()}
  try{
    let data;
    if(demo){
      data=guide(input,catalog);
      save('logs',[record(input,data,'browser'),...read('logs',[])].slice(0,100));
    }else data=await request('chat',input);
    if(data.plan.length){plan={...data,interest};save('plan',plan)}
    if(data.ids.length)previous=data.ids[0];
    answer=data;
    if(origin!==current)return;
    question.value='';
    if(origin==='plan'){planner();if(!data.plan.length)toast(data.answer)}
    else {showReply();reply.scrollIntoView({block:'nearest'})}
  }catch(err){showReply();toast(err.message)}
  finally{waiting=false;send.disabled=false;send.innerHTML=old}
}

function photo(){
  show(`<div class="body"><h2>${t('Identify a place','जगह पहचानें','ठिकाण ओळखा')}</h2>
  <p>${config.vision?'Send a PNG or JPEG to the configured cloud services for a possible match.':'Try a guide illustration. This version matches exact files locally. Other photos need cloud image analysis.'}</p>
  <p><a class="link" href="images/wada.jpg" download="wada.jpg">Download a sample image</a></p>
  <label class="field">JPEG / PNG · 1.5 MB max<input id="upload" type="file" accept="image/jpeg,image/png"></label>
  <p id="fileInfo" role="status"></p></div>`);
  $('#upload').onchange=async e=>{
    const file=e.target.files[0];if(!file)return;
    try{
      const media=await encode(file);
      const bytes=new Uint8Array(await file.arrayBuffer());
      for(const p of catalog){
        const res=await fetch(p.image);
        const sample=new Uint8Array(await res.arrayBuffer());
        if(sample.length===bytes.length&&sample.every((v,i)=>v===bytes[i])){
          dialog.close();return ask({focus:p.id,text:p.names[0]});
        }
      }
      if(!config.vision)throw Error('No exact match. Use the sample above or enable cloud analysis.');
      dialog.close();await ask({media,text:$('#question').value.trim()});
    }catch(err){if($('#fileInfo'))$('#fileInfo').textContent=err.message}
  };
}
function encode(file){
  if(file.size>1500000||!['image/jpeg','image/png'].includes(file.type))throw Error('Choose a JPEG or PNG under 1.5 MB.');
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();reader.onload=()=>resolve({mime:file.type,data:reader.result.split(',')[1]});
    reader.onerror=()=>reject(Error('Unable to read file.'));reader.readAsDataURL(file);
  });
}
function mic(){
  const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!Speech)return toast('This browser does not support dictation. Use your keyboard microphone.');
  const speech=new Speech();speech.lang=lang+'-IN';speech.maxAlternatives=1;
  speech.onresult=e=>{$('#question').value=e.results[0][0].transcript;$('#question').focus()};
  speech.onerror=()=>toast('Voice input unavailable. Check browser permissions or type a question.');
  speech.onend=()=>{$('#mic').style.color='';$('#mic').disabled=false};
  speech.start();$('#mic').disabled=true;$('#mic').style.color='#c24421';toast('Listening…');
}
function silence(){audio?.pause();audio=null;window.speechSynthesis?.cancel()}
async function listen(text,language){
  if(audio&&!audio.paused||window.speechSynthesis?.speaking){silence();return}
  if(config.polly&&language!=='mr'){
    try{
      const data=await request('speech',{text:text.slice(0,900),lang:language});
      audio=new Audio('data:audio/mpeg;base64,'+data.audio);
      await audio.play();return;
    }catch{/* Fall back to browser voices. */}
  }
  if(!window.speechSynthesis)return toast('No speech engine is available.');
  const u=new SpeechSynthesisUtterance(text);u.lang=language+'-IN';
  u.onerror=e=>{if(!['interrupted','canceled'].includes(e.error))toast('No voice available for this language.')};
  window.speechSynthesis.speak(u);
}
function locate(){
  if(!navigator.geolocation)return toast('Location is unavailable here.');
  navigator.geolocation.getCurrentPosition(({coords})=>{
    point=[coords.latitude,coords.longitude];previous='';ask({text:'near me'});
  },()=>{toast('Location unavailable. Showing places near Pune Junction.');point=null;ask({text:'near me'})},{timeout:8500,maximumAge:90000});
}
async function admin(){
  el.innerHTML='<h2 class="section">Guide dashboard</h2>';
  if(!demo&&!adminKey){
    el.insertAdjacentHTML('beforeend',`<form class="panel" id="login"><h3>Admin access</h3><p>Use the admin key from your server configuration.</p>
    <div class="boxrow"><label class="field">Admin key<input name="secret" type="password" autocomplete="current-password" required></label><button class="primary">Open dashboard</button></div></form>`);
    $('#login').onsubmit=e=>{e.preventDefault();adminKey=new FormData(e.target).get('secret');admin()};return;
  }
  let logs;
  try{logs=demo?read('logs',[]):(await request('admin',null,true)).logs}
  catch(err){adminKey='';toast(err.message);if(current==='admin')admin();return}
  if(current!=='admin')return;
  el.innerHTML=`<div class="line section"><h2>Guide dashboard</h2>${!demo?action('logout','Sign out'):''}</div>
  <p class="muted">${demo?'Private demo · changes are saved in this browser only.':'Recent activity · up to 100 requests. No raw messages or phone numbers are shown.'}</p>
  <div class="summary">${[['Requests',logs.length],['Itineraries',logs.filter(l=>l.intent==='plan').length],['Places',catalog.length],['WhatsApp',logs.filter(l=>l.channel==='whatsapp').length]].map(([label,n])=>`<div><strong>${n}</strong>${label}</div>`).join('')}</div>
  <form class="panel" id="editor"><h3>Edit a place</h3>
  <div class="boxrow"><label class="field">Place<select name="id">${catalog.map(p=>`<option value="${p.id}">${esc(p.names[0])}</option>`).join('')}</select></label>
  <label class="field">Suggested visit<input name="window" maxlength="40" required></label>
  <label class="field">Entry fee<input name="fee" maxlength="60" required></label></div>
  <label class="field">Local tip in English<input name="tip" maxlength="240" required></label>
  <div class="boxrow"><label class="field">Replace illustration (JPEG or PNG, up to 1.5 MB)<input name="art" type="file" accept="image/png,image/jpeg"></label>
  <button class="primary">Save changes</button>${action('restore','Restore original')}</div></form>
  <section class="panel"><h3>Recent requests</h3>${logs.slice(0,20).map(l=>`<div class="log"><span>${esc(new Date(l.time).toLocaleString())}</span> <span>${esc([l.channel,l.intent,l.lang,l.engine].join(' · '))}</span></div>`).join('')||'<p>Ask the guide a question to see activity here.</p>'}</section>`;
  const form=$('#editor');
  function load(){
    const p=place(form.elements.id.value);
    for(const k of ['window','fee','tip'])form.elements[k].value=p[k];
    form.elements.art.value='';
  }
  form.elements.id.onchange=load;load();
  async function update(restore){
    const {id,window:slot,fee,tip,art}=Object.fromEntries(new FormData(form));
    const patch=restore?{restore:true}:{window:slot.trim(),fee:fee.trim(),tip:tip.trim()};
    if(!restore&&art.size)patch.media=await encode(art);
    if(demo){
      const all=read('overrides',{});
      if(restore)delete all[id];
      else{
        if(patch.media){patch.image='data:'+patch.media.mime+';base64,'+patch.media.data;delete patch.media}
        all[id]={...all[id],...patch};
      }
      save('overrides',all);
    }else await request('admin/'+id,patch,true);
    await init();load();toast(restore?'Restored original place.':'Saved changes.');
  }
  form.onsubmit=e=>{e.preventDefault();update(false).catch(e=>toast(e.message))};
  $('[data-do="restore"]').onclick=()=>update(true).catch(e=>toast(e.message));
}
function about(){
  show(`<div class="body"><h2>About Pune Trails</h2>
  <p>${demo?'This private demo uses a local catalogue and rule-based planning. Saved places, edits and anonymous activity stay in this browser.':config.gemini?'Gemini is configured. The local guide takes over when the model is unavailable.':'This guide uses its local catalogue. Gemini is currently off.'}</p>
  <p>These travel illustrations are AI-generated. Visit windows are suggestions. Check opening hours, transport and fees directly. Distances are straight lines, not road distances.</p>
  <p>${demo?'No location is saved.':'The guide sends your request and any shared location to the server. Configured providers can process messages, photos and speech. Anonymous query metadata is retained for analytics.'} Browser voice features may use your device provider.</p>
  <div class="actions">${action('forget','Clear shared location','near')}<a class="secondary" href="https://maharashtratourism.gov.in/districts/pune/" target="_blank" rel="noopener noreferrer">Maharashtra Tourism</a></div></div>`);
}
document.querySelectorAll('i[data-i]').forEach(i=>i.innerHTML=icon(i.dataset.i));
document.addEventListener('click',async e=>{
  const btn=e.target.closest('[data-do]');if(!btn)return;
  const [cmd,id]=btn.dataset.do.split(':');
  const active=current==='plan'?plan:answer;
  try{
    switch(cmd){
      case 'day':return ask({text:'1 day itinerary',days:1});
      case 'food':return ask({text:'local food'});
      case 'hidden':return ask({text:'hidden gems'});
      case 'near':return locate();
      case 'forget':point=null;previous='';answer=null;dialog.close();showReply();return toast('Shared location cleared.');
      case 'open':return details(place(id));
      case 'close':return dialog.close();
      case 'dismiss':answer=null;silence();return showReply();
      case 'filter':filter=id;document.querySelectorAll('.filters button').forEach(b=>b.classList.toggle('active',b===btn));return drawCards();
      case 'save':
        if(saved.has(id))saved.delete(id);else saved.add(id);
        save('saved',[...saved]);$('#count').textContent=saved.size||'';
        if(dialog.open)btn.outerHTML=heart(place(id),'secondary');
        if($('.cards'))drawCards();
        return;
      case 'reset':filter='All';keyword='';location.hash='explore';return render();
      case 'logout':adminKey='';return admin();
      case 'clear':plan=null;answer=null;save('plan',null);return planner();
      case 'read':return listen(name(place(id))+'. '+local(place(id).detail,lang),lang);
      case 'speak':return listen(active.answer+' '+active.ids.map(pid=>local(place(pid).names,active.lang)).join('. '),active.lang);
      case 'copy':await navigator.clipboard.writeText(describe(active,catalog,point));return toast(t('Copied itinerary and map links.','कॉपी हो गया।','प्रत तयार केली.'));
    }
  }catch(err){toast(err.message)}
});
$('#lang').onchange=e=>{lang=e.target.value;save('lang',lang);answer=null;silence();render()};
$('#ask').onsubmit=e=>{e.preventDefault();const text=$('#question').value.trim();if(text)ask({text});else $('#question').focus()};
$('#photo').onclick=photo;$('#mic').onclick=mic;$('#about').onclick=about;
dialog.onclick=e=>{if(e.target===dialog)dialog.close()};dialog.onclose=silence;
window.onhashchange=()=>{filter='All';keyword='';silence();render();scrollTo(0,0)};
try{await init()}catch(e){toast(e.message)}
if(!languages.includes(lang))lang='en';
render();
