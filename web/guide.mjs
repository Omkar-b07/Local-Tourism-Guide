import { local, places } from './places.mjs';

export const station = [18.5285, 73.8744];
export const validPoint = p => Array.isArray(p) && p.length === 2 &&
  p.every((n,i) => Number.isFinite(n) && Math.abs(n) <= (i ? 180 : 90));

export function distance(a,b) {
  const rad = Math.PI / 180;
  const h = Math.sin((a[0]-b[0])*rad/2)**2 +
    Math.cos(a[0]*rad)*Math.cos(b[0]*rad)*Math.sin((a[1]-b[1])*rad/2)**2;
  return 12742 * Math.asin(Math.sqrt(Math.min(h,1)));
}

export function maps(p, kind = 'route') {
  const url = new URL('https://www.google.com/maps/' + (kind === 'route' ? 'dir/' : 'search/'));
  url.searchParams.set('api','1');
  if (kind === 'route') url.searchParams.set('destination',p.point.join(','));
  else url.searchParams.set('query',kind + ' near ' + p.names[0] + ', Pune');
  return url.href;
}

export const categoryWords = [
  ['trek', /trek|hik(e|ing)|adventure|ट्रेक|गिरिभ्रमण/],
  ['fort', /fort|किल्ल|किल[ेा]|गड/],
  ['history', /historic|history|heritage|इतिहास|ऐतिहासिक|वारसा|विरासत/],
  ['nature', /natur|outdoor|scenic|निसर्ग|प्रकृति/],
  ['temple', /temple|spiritual|pilgrim|मंदिर|धार्मिक|देवस्थान/],
  ['garden',/garden|park|उद्यान|बाग/],
  ['food', /food|snack|market|eat\b|lunch|खाना|जेवण|खाद्य|खाऊ/],
  ['family', /family|families|kids|children|परिवार|कुटुंब|मुलां/],
  ['hidden', /hidden|lesser|अनोख|अनोखी|वेगळ|लपले/],
  ['museum', /museum|indoor|rain|संग्रहालय|पाऊस|बारिश/],
  ['sunset',/sunset|सूर्यास्त/], ['sunrise',/sunrise|सूर्योदय/],
  ['quiet', /quiet|peace|शांत/], ['couple',/couple|date spot|romantic/],
  ['shopping',/shop|खरेदी|खरीद/]
];
const nearby = /near me|closest|nearby|जवळ|आसपास|नज़दीक|पास में/;
const restaurants = /restaurant|cafe|रेस्टोरेंट|रेस्तर|उपाहार|खाण्या|भोजन/;
const hotels = /hotel|stay\b|lodging|होटल|हॉटेल|राहण/;
export function language(text,lang) {
  if (!/[\u0900-\u097f]/.test(text)) return lang || 'en';
  if (/मला|माझ|आहे|किल्ल|पुण्या|दिवस|बघा|दाखव|ठिकाण|जवळ|सुचव|पाहाय|फिराय|मराठी/.test(text)) return 'mr';
  return /मुझे|बताओ|दिन|घूमने|दिखाओ|है|हिंदी|जगह|किले/.test(text) ? 'hi' : lang === 'mr' ? 'mr' : 'hi';
}
export function planLength(q) {
  if (/(?:2|२|two|दो|दोन)\s*[- ]?\s*(day|दिन|दिवस)|weekend plan|weekend trip/.test(q)) return 2;
  return /itinerary|plan\b|trip\b|day in |day tour|one day|1[ -]day|यात्रा|दिन|दिवस|योजना|सहल/.test(q) ? 1 : 0;
}
export function schedule(ranked, days, custom = false) {
  // Keep central Pune together. Reserve a separate day for the long southwest excursion.
  const routes = [
    ['wada','ganpati','misal','kelkar','garden'],
    ['sinhagad','lake'],
    ['parvati','palace','garden']
  ];
  const index = new Map(ranked.map((p,i)=>[p.id,i]));
  const score = route => Math.min(...route.map(id => index.get(id) ?? 99));
  if (custom) routes.sort((a,b)=>score(a)-score(b));
  const result = [];
  const seen = new Set();
  for (const route of routes) {
    const ids = route.filter(id=>index.has(id) && !seen.has(id));
    if (!ids.length) continue;
    ids.forEach(id=>seen.add(id));
    result.push(ids);
    if (result.length === days) break;
  }
  return result;
}

// Used by the browser demo and by both transports on the Node server.
export function guide(input, catalog = places) {
  const q = (input.text || '').toLowerCase().trim();
  const lang = language(q,input.lang);
  const t = (...s)=>local(s,lang);
  const point = validPoint(input.location) ? input.location : null;
  const days = input.days || planLength(q);
  const terms = categoryWords.filter(([,pattern])=>pattern.test(q)).map(([tag])=>tag);
  const kinds = [hotels.test(q) && 'hotels', restaurants.test(q) && 'restaurants'].filter(Boolean);
  const explicit = catalog.filter(p=>p.aliases.some(a=>q.includes(a)) || p.id === input.focus);
  const previous = catalog.find(p=>p.id === input.previous);
  const follow = kinds.length || /there|that|\bit\b|timing|fee|cost|route|map|तिथे|वहाँ|शुल्क|वेळ|रास्ता/.test(q);
  if (follow && !explicit.length && previous && !point && !days) explicit.push(previous);
  const weight = p => (explicit.includes(p) ? 100 : 0) +
    terms.reduce((n,tag)=>n + (p.tags.includes(tag) || p.type.toLowerCase()===tag ? 5 : 0),0);
  const ranked = [...catalog].sort((a,b)=> weight(b)-weight(a) ||
    (point ? distance(point,a.point)-distance(point,b.point) : 0));
  const base = {lang,ids:[],plan:[],kinds,engine:'local',located:!!point};
  if (!ranked.length) return {...base,answer:t('No places are available.','कोई स्थान उपलब्ध नहीं है।','ठिकाणे उपलब्ध नाहीत.')};
  if (/mumbai|delhi|goa\b|bangalore|jaipur|nagpur|मुंबई|दिल्ली|गोवा/.test(q) && !explicit.length && !/pune|पुण/.test(q))
    return {...base,kinds:[],answer:t('I cover Pune and its outskirts. Try “forts near Pune”.','मैं पुणे की जानकारी दे सकता हूँ।','मी पुणे परिसराची माहिती देऊ शकतो.')};
  if (days) {
    // Let the chosen theme determine the anchor, even when several stops share its tag.
    const anchors={nature:'sinhagad',trek:'sinhagad',temple:'parvati',food:'misal',history:'wada',family:'wada',museum:'kelkar'};
    const anchor=anchors[terms[0]];
    if(anchor&&!explicit.length&&!point)ranked.sort((a,b)=>Number(b.id===anchor)-Number(a.id===anchor));
    const plan = schedule(ranked,days,!!(terms.length || explicit.length || point));
    return {...base,plan,ids:plan.flat(),answer:t('Here’s a Pune itinerary. Allow extra travel time between stops.',
      'यह पुणे की यात्रा योजना है। रास्ते के लिए अतिरिक्त समय रखें।','हा पुणे सहलीचा बेत आहे. प्रवासासाठी जास्त वेळ ठेवा.')};
  }
  if (kinds.length && !explicit.length && !point) return {...base,kinds:[],answer:t(
    'Which landmark should I search around? Try “hotels near Aga Khan Palace”.',
    'किस जगह के पास खोजें? जैसे “आगा खान के पास होटल”।','कोणत्या ठिकाणाजवळ शोधू? उदा. “आगाखान पॅलेसजवळ हॉटेल”.')};
  const matches = ranked.filter(p=>weight(p)>0);
  let ids = (explicit.length ? explicit : matches.length ? matches : ranked).slice(0,kinds.length ? 1 : 3).map(p=>p.id);
  let answer = t('Start with these Pune favourites. Select a place for routes and local tips.',
    'पुणे की इन जगहों से शुरुआत करें। रास्ता देखने के लिए कोई जगह चुनें।','पुण्यातील ही ठिकाणे पाहा. मार्गासाठी ठिकाण निवडा.');
  if (matches.length || point) answer = t('These stops fit your request.', 'ये जगहें आपके लिए हैं।','तुमच्यासाठी ही ठिकाणे निवडली आहेत.');
  if (ids.length === 1) answer = local(catalog.find(p=>p.id===ids[0]).detail,lang);
  if (point && !matches.length) answer = t('Closest guide stops by straight-line distance.','सीधी दूरी के हिसाब से नज़दीकी जगहें।','सरळ अंतरानुसार जवळची ठिकाणे.');
  if (nearby.test(q) && !point && !explicit.length && !kinds.length) {
    ids = ranked.sort((a,b)=>distance(station,a.point)-distance(station,b.point)).slice(0,3).map(p=>p.id);
    answer = t('Using Pune Junction. Share your location for closer suggestions.','पुणे जंक्शन के पास। अपनी लोकेशन भेजें।','पुणे स्टेशनजवळील ठिकाणे. तुमचे स्थान पाठवा.');
  }
  if (kinds.length) answer = t('Open Maps to check nearby options and current availability.','आसपास के विकल्प मैप्स पर देखें।','जवळचे पर्याय नकाशावर पाहा.');
  if (/weather|real.?time|live traffic|open now|मौसम|हवामान|अभी खुला/.test(q)) {
    answer=t('I don’t have live conditions. Check the venue or Maps before leaving.',
      'लाइव जानकारी उपलब्ध नहीं है। निकलने से पहले जाँच करें।','थेट माहिती उपलब्ध नाही. निघण्याआधी तपासा.');
  }
  return {...base,ids,answer};
}

export function describe(result,catalog,origin) {
  const t = (...args)=>local(args,result.lang);
  const lines = [result.answer];
  const groups = result.plan.length ? result.plan : [result.ids];
  groups.forEach((ids,i)=>{
    if (result.plan.length) lines.push('\n'+t('Day','दिन','दिवस')+' '+(i+1));
    ids.forEach(id=>{
      const p=catalog.find(item=>item.id===id);
      if (!p) return;
      const km = distance(validPoint(origin)?origin:station,p.point).toFixed(1);
      lines.push('\n'+local(p.names,result.lang)+' · '+p.window+' · '+km+' km');
      if (!result.plan.length) {
        if (result.answer!==local(p.detail,result.lang)) lines.push(local(p.detail,result.lang));
        lines.push(p.fee);
        if (result.lang==='en') lines.push(p.tip);
      }
      lines.push(maps(p));
      result.kinds.forEach(k=>lines.push(k+' '+maps(p,k)));
    });
  });
  if (result.ids.length) lines.push('\n'+t('Suggested visits only. Check hours and fees. Straight-line km from ',
    'समय अनुमानित हैं। शुल्क और समय जाँचें। सीधी दूरी का आरंभ ', 'वेळा सुचवलेल्या आहेत. शुल्क व वेळा तपासा. सरळ अंतर येथून ') +
    (validPoint(origin)?t('your location','आपकी लोकेशन','तुमचे स्थान'):'Pune Junction')+'.');
  return lines.join('\n');
}

export function record(input, result, channel) {
  // Keep coarse analytics only. Never log the message, media, identity or coordinates.
  return {time:new Date().toISOString(),channel,lang:result.lang,engine:result.engine,ids:result.ids,
    intent: input.media ? input.media.mime.split('/')[0] : result.plan.length ? 'plan' :
      result.kinds.length ? 'nearby' : input.location ? 'location' : 'explore'};
}
