import {existsSync, mkdirSync, readFileSync, writeFileSync, renameSync} from 'node:fs';
import {join} from 'node:path';

export function localStore(dir){
  mkdirSync(dir,{recursive:true,mode:0o700});
  const filename=join(dir,'guide.json');
  const database=existsSync(filename)?JSON.parse(readFileSync(filename,'utf8')):{patches:{},logs:[]};
  const memory=new Map();
  function flush(){
    writeFileSync(filename+'.tmp',JSON.stringify(database),{mode:0o600});
    renameSync(filename+'.tmp',filename);
  }
  return {
    patches:async()=>database.patches,
    async edit(id,patch){
      if(patch.restore)delete database.patches[id];
      else{
        const {media,...fields}=patch;
        if(media)fields.image='data:'+media.mime+';base64,'+media.data;
        database.patches[id]={...database.patches[id],...fields};
      }
      flush();
    },
    logs:async()=>database.logs,
    async track(event){database.logs=[event,...database.logs].slice(0,100);flush()},
    async getContext(id){const data=memory.get(id);return data?.until>Date.now()?data.place:undefined},
    async setContext(id,place){
      for(const [k,v] of memory)if(v.until<Date.now())memory.delete(k);
      memory.set(id,{place,until:Date.now()+1800000});
    }
  };
}
