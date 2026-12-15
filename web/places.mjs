// Editorial starter data. Coordinates and visit windows are approximate, not live opening times.
// Order of translations: English, Hindi, Marathi.
export const languages = ['en', 'hi', 'mr'];
export const local = (values, lang) => values[languages.indexOf(lang)] || values[0];
export const categories = {
  All: ['All places', 'सभी जगहें', 'सर्व ठिकाणे'],
  Heritage: ['Heritage', 'विरासत', 'वारसा'],
  Nature: ['Nature', 'प्रकृति', 'निसर्ग'],
  Spiritual: ['Spiritual', 'धार्मिक', 'धार्मिक'],
  Food: ['Food', 'खाना', 'खाद्यभ्रमंती'],
  Museum: ['Museums', 'संग्रहालय', 'संग्रहालये']
};

export const places = [
  {
    id: 'wada', names: ['Shaniwar Wada','शनिवार वाड़ा','शनिवार वाडा'],
    aliases: ['shaniwar','shanivar','shaniwarwada','wada','शनिवार'],
    area: 'Shaniwar Peth', type: 'Heritage', tags: ['fort','history','architecture','family','city','peshwa'],
    point: [18.5195,73.8553], window: '09:00 – 10:30', minutes: 90, fee: 'Ticketed',
    detail: ['Enter by the Delhi Darwaja and trace the outlines of the Peshwa palace around the old fountains.',
      'दिल्ली दरवाज़े से अंदर जाएँ और पुराने फव्वारों के पास पेशवा महल के अवशेष देखें।',
      'दिल्ली दरवाजातून आत जा. जुन्या कारंज्यांभोवती पेशव्यांच्या वाड्याचे अवशेष पाहा.'],
    tip: 'Walk to Kasba Peth for tea after the fort.'
  },
  {
    id: 'sinhagad', names: ['Sinhagad Fort','सिंहगढ़ किला','सिंहगड किल्ला'],
    aliases: ['sinhagad','sinhgad','sinhagarh','सिंहग','कोंढाणा'],
    area: 'Donje', type: 'Heritage', tags: ['trek','fort','mountain','adventure','nature','view','hike','history','sunrise'],
    point: [18.3663,73.7559], window: '07:00 – 10:00', minutes: 180, fee: 'Check access fees',
    detail: ['Follow the old stone gateways to views over the Sahyadris. Check current road and trail access before travelling.',
      'पुराने दरवाज़ों से सह्याद्रि का नज़ारा देखें। निकलने से पहले रास्ते की जानकारी लें।',
      'जुन्या दरवाजांजवळून सह्याद्रीचे दृश्य पाहा. निघण्याआधी रस्ता खुला आहे का ते तपासा.'],
    tip: 'Look for pithla bhakri, curd and kanda bhaji.'
  },
  {
    id: 'palace', names: ['Aga Khan Palace','आगा खान पैलेस','आगाखान पॅलेस'],
    aliases: ['aga khan','agakhan','palace','gandhi','आगा','गांधी'],
    area: 'Yerawada', type: 'Heritage', tags: ['history','family','museum','architecture','garden','quiet'],
    point: [18.5524,73.9015], window: '10:00 – 11:30', minutes: 90, fee: 'Ticketed',
    detail: ['Walk the arched corridors and gardens, then visit the exhibits on Gandhi and the freedom movement.',
      'मेहराबदार गलियारे और बगीचे देखें। गांधीजी और स्वतंत्रता आंदोलन से जुड़ी प्रदर्शनी भी देखें।',
      'कमानींच्या दालनांतून फिरा. गांधीजी आणि स्वातंत्र्यलढ्यावरील प्रदर्शन पाहा.'],
    tip: 'Allow extra time for the memorial and the photo galleries.'
  },
  {
    id: 'ganpati', names: ['Dagdusheth Ganpati','दगडूशेठ गणपति','दगडूशेठ गणपती'],
    aliases: ['dagdu','dagadu','ganpati','ganapati','दगडू','गणप'],
    area: 'Budhwar Peth', type: 'Spiritual', tags: ['temple','devotional','family','city','architecture','festival'],
    point: [18.5164,73.8561], window: '10:45 – 11:30', minutes: 45, fee: 'Free entry',
    detail: ['Visit the Ganesh temple in the old city. Allow extra time for darshan during festivals.',
      'पुराने शहर के गणेश मंदिर में दर्शन करें। त्योहारों में कतार के लिए समय रखें।',
      'जुन्या शहरातील गणपतीचे दर्शन घ्या. उत्सवात रांगेसाठी जास्त वेळ ठेवा.'],
    tip: 'Combine darshan with a walk past the stalls on Tulshibaug Road.'
  },
  {
    id: 'garden', names: ['Okayama Friendship Garden','ओकायामा मैत्री उद्यान','पु. ल. देशपांडे उद्यान'],
    aliases: ['okayama','deshpande','japanese','ओकायामा','देशपांडे'],
    area: 'Sinhagad Road', type: 'Nature', tags: ['park','garden','quiet','family','couple','walk','hidden','kids'],
    point: [18.4914,73.8355], window: '16:30 – 17:30', minutes: 60, fee: 'Ticketed',
    detail: ['Take the winding paths through a Japanese-style garden of streams, bridges and carefully framed views.',
      'जापानी शैली के बगीचे में छोटी नदियों और पुलों के पास टहलें।',
      'जपानी शैलीच्या बागेत झरे आणि छोट्या पुलांजवळून फेरफटका मारा.'],
    tip: 'Check the split morning and evening sessions before setting out.'
  },
  {
    id: 'misal', names: ['Tulshibaug & Misal Pav','तुलसीबाग और मिसल पाव','तुळशीबाग आणि मिसळ पाव'],
    aliases: ['tulshi','tulsi','misal','मिसळ','मिसल','तुळशी','तुलसी'],
    area: 'Tulshibaug', type: 'Food', tags: ['food','market','shopping','city','street','snack','lunch','breakfast'],
    point: [18.5131,73.8556], window: '11:45 – 12:45', minutes: 60, fee: 'Pay for food',
    detail: ['Browse Tulshibaug market and try a plate of misal with soft pav, lime and crunchy farsan.',
      'तुलसीबाग बाज़ार घूमें और पाव, नींबू और फरसान के साथ मिसल चखें।',
      'तुळशीबागेत खरेदी करा आणि लिंबू, फरसाण व पावासोबत मिसळ चाखा.'],
    tip: 'Ask for the spicy tarri on the side.'
  },
  {
    id: 'lake', names: ['Khadakwasla Lake','खड़कवासला झील','खडकवासला तलाव'],
    aliases: ['khadak','khadkwasla','lake','खडक','खड़क'],
    area: 'Khadakwasla', type: 'Nature', tags: ['water','view','sunset','family','couple','quiet','lake','hidden'],
    point: [18.4416,73.7681], window: '16:30 – 17:30', minutes: 60, fee: 'Check parking fees',
    detail: ['Pause at a permitted lakeside viewpoint on the Sinhagad route for a wide view of the water and hills.',
      'सिंहगढ़ के रास्ते में झील के पास बने अधिकृत व्यू पॉइंट से पहाड़ और पानी देखें।',
      'सिंहगडाच्या रस्त्यावरील तलावाजवळ परवानगी असलेल्या ठिकाणाहून डोंगर आणि पाण्याचे दृश्य पाहा.'],
    tip: 'Check local access restrictions on the day of your visit.'
  },
  {
    id: 'kelkar', names: ['Raja Dinkar Kelkar Museum','राजा दिनकर केलकर संग्रहालय','राजा दिनकर केळकर संग्रहालय'],
    aliases: ['kelkar','केलकर','केळकर'],
    area: 'Shukrawar Peth', type: 'Museum', tags: ['art','history','culture','hidden','museum','family','indoor','rain','city'],
    point: [18.5105,73.8545], window: '14:00 – 15:30', minutes: 90, fee: 'Ticketed',
    detail: ['Find carved doors, musical instruments and everyday objects collected from across India.',
      'नक्काशीदार दरवाज़े, वाद्य यंत्र और पूरे भारत से जुटाई गई रोज़मर्रा की वस्तुएँ देखें।',
      'कोरीव दरवाजे, वाद्ये आणि भारतभरातून जमा केलेल्या दैनंदिन वस्तू पाहा.'],
    tip: 'Look for the recreation of Mastani Mahal.'
  },
  {
    id: 'parvati', names: ['Parvati Hill','पार्वती पहाड़ी','पर्वती टेकडी'],
    aliases: ['parvati','parvathi','पर्वती','पार्वती'],
    area: 'Parvati', type: 'Spiritual', tags: ['temple','view','sunrise','hill','hidden','history','nature','walk','steps'],
    point: [18.4963,73.8467], window: '07:30 – 08:30', minutes: 60, fee: 'Check museum fee',
    detail: ['Climb the stone steps to the Peshwa-era temples for a view across Pune’s rooftops.',
      'पत्थर की सीढ़ियों से पेशवाकालीन मंदिरों तक चढ़ें और ऊपर से पुणे शहर देखें।',
      'दगडी पायऱ्या चढून पेशवेकालीन मंदिरांपर्यंत जा आणि वरून पुणे शहर पाहा.'],
    tip: 'This stop involves a long staircase.'
  }
].map(p => ({ ...p, image: 'images/' + p.id + '.jpg' }));

