// One-time publisher for a fresh export. Does not read tokens or upload .env/local state.
import {spawnSync} from 'node:child_process';
import {existsSync, lstatSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createInterface} from 'node:readline/promises';
import {stdin,stdout} from 'node:process';

process.chdir(fileURLToPath(new URL('../',import.meta.url)));
function run(command,args,read=false){
  const r=spawnSync(command,args,{encoding:'utf8',stdio:read?['inherit','pipe','inherit']:'inherit'});
  if(r.error?.code==='ENOENT')throw Error('Install '+(command==='gh'?'GitHub CLI from https://cli.github.com/':'Git from https://git-scm.com/')+' and open a new terminal.');
  if(r.status!==0)throw Error(command+' '+args[0]+' failed. Check the message above. No force-push will be attempted.');
  return r.stdout?.trim();
}
const git=(...args)=>run('git',args,true);
const gh=(...args)=>run('gh',args,true);
const manifest=[
  'README.md','.gitignore','.env.example','package.json','template.yaml','Start-Windows.cmd','Publish-GitHub.cmd',
  'docs/DEPLOY.md','docs/WHATSAPP.md','docs/DEMO.md','test/guide.test.mjs','docs/NO-COST.md','scripts/aws-demo.sh','scripts/setup-whatsapp.py','test/test_whatsapp_check.py','test/whatsapp.test.mjs','scripts/whatsapp.mjs','server/whatsapp.mjs',
  ...['api','ai','lambda','local','local-store'].map(n=>'server/'+n+'.mjs'),
  ...['demo','publish','stage'].map(n=>'scripts/'+n+'.mjs'),
  ...['app.mjs','icons.mjs','guide.mjs','places.mjs','index.html','style.css','mark.svg'].map(n=>'web/'+n),
  ...['pune','wada','sinhagad','palace','ganpati','garden','misal','lake','kelkar','parvati'].map(n=>'web/images/'+n+'.jpg')
];
async function publish(){
  for(const f of manifest)if(!existsSync(f)||!lstatSync(f).isFile())throw Error('Missing file: '+f+'. Extract the complete ZIP and retry.');
  if(process.argv.includes('--check')){console.log('Validated '+manifest.length+' project files.');return}
  if(existsSync('.git'))throw Error('This is already a Git checkout. Use a fresh extracted ZIP for one-time publishing, or use your existing Git workflow.');
  git('--version');gh('--version');
  if(spawnSync('gh',['auth','status','--hostname','github.com'],{stdio:'ignore'}).status!==0)
    run('gh',['auth','login','--hostname','github.com','--git-protocol','https','--web']);
  const username=gh('api','user','--jq','.login');
  const uid=gh('api','user','--jq','.id');
  if(!/^[a-z0-9-]+$/i.test(username)||!/^\d+$/.test(uid))throw Error('Cannot identify the active GitHub account.');
  const repo=username+'/Local-Tourism-Guide';
  const rl=createInterface({input:stdin,output:stdout});
  const response=await rl.question('Create PUBLIC repository '+repo+' with the '+manifest.length+' project files? [y/N] ');
  rl.close();
  if(!/^y(es)?$/i.test(response.trim())){console.log('Cancelled.');return}
  run('git',['init','-b','main']);
  git('add','--',...manifest);
  if(git('diff','--cached','--name-only').split('\n').length!==manifest.length)throw Error('Unexpected staged files. Check git status.');
  run('git',['-c','user.name='+username,'-c','user.email='+uid+'+'+username+'@users.noreply.github.com','commit','-m','Build Pune Trails local tourism guide with AWS and WhatsApp adapters']);
  run('gh',['repo','create',repo,'--public','--source=.','--remote=origin','--push','--description','Pune Trails | Local tourism guide with multilingual trip planning, WhatsApp integration and AWS SAM']);
  const url=gh('repo','view',repo,'--json','url','--jq','.url');
  if(gh('api','repos/'+repo+'/commits/main','--jq','.sha')!==git('rev-parse','HEAD'))throw Error('Could not confirm the remote commit.');
  console.log('\nVerified submission link: '+url+'\n');
}
publish().catch(e=>{console.error(e.message);process.exitCode=1});
