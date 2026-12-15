import {copyFileSync, mkdirSync, rmSync} from 'node:fs';
import {places} from '../web/places.mjs';
const files=['server/api.mjs','server/lambda.mjs','server/ai.mjs','server/whatsapp.mjs',
  ...['index.html','mark.svg','style.css','app.mjs','icons.mjs','guide.mjs','places.mjs','images/pune.jpg',...places.map(p=>p.image)].map(k=>'web/'+k)];
rmSync('runtime',{recursive:true,force:true});
for(const dir of ['server','web/images'])mkdirSync('runtime/'+dir,{recursive:true});
for(const file of files)copyFileSync(file,'runtime/'+file);
console.log(files.length+' application files staged in runtime/.');

