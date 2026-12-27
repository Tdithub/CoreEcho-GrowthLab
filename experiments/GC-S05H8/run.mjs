import {isolate} from './offline.mjs';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
const base=fileURLToPath(new URL('.',import.meta.url));
const paths=['HOME','USERPROFILE','DSH_HOME','TMP','TEMP','TMPDIR'];
function clean(){
  return Object.keys(process.env).length===6 && paths.every(k=>process.env[k]===process.cwd()) && !fs.readdirSync('.').length;
}
if(!clean()) throw Error('Expected empty launch directory and isolated environment');
const root=fs.mkdtempSync(base+'home-');
isolate(root,'H8');
process.on('exit',()=>{
  process.chdir(base);
  for(const p of [root+'/H8-inner',root+'/H8-outer',root]) fs.rmdirSync(p);
});
const {default:assert}=await import('node:assert/strict');
assert(clean() && process.cwd()===root+'/H8-inner');

function learner(policy,lexical,bridged,direct,fresh){
  let immediate=(policy==='lex' && lexical) || (policy==='link' && (lexical || bridged));
  let pending=policy==='queue' && fresh===1 && (direct || bridged);
  return (able,willing)=>{
    if(!immediate && !(pending && able && willing)) return false;
    immediate=pending=false;
    return true;
  };
}

const pairs=['00','01','10','11'], rows=[];
for(const kind of ['direct','cross','word','none'])
for(const bridge of [0,1]) for(const fresh of [0,1])
for(const skill of pairs) for(const intent of pairs)
for(const policy of ['forget','lex','link','queue']){
  const step=learner(policy,kind==='direct'||kind==='word',
    bridge===1 && (kind==='cross'||kind==='word'),kind==='direct',fresh);
  let at=0;
  for(let i=0;i<2;i++) if(step(skill[i]==='1',intent[i]==='1')){
    assert.equal(at,0);
    at=i+1;
  }
  rows.push({kind,bridge,fresh,skill,intent,policy,at});
}
assert.equal(rows.length,1024);
assert.equal(new Set(rows.map(({at,...input})=>JSON.stringify(input))).size,1024);
for(const {kind,bridge,fresh,skill,intent,policy,at} of rows){
  const ready=parseInt(skill,2)&parseInt(intent,2);
  const eligible=(bridge?['direct','cross','word']:['direct']).includes(kind);
  const expected={forget:0,lex:Number(['direct','word'].includes(kind)),
    link:Number(kind==='direct'||kind==='word'||(kind==='cross'&&bridge)),
    queue:eligible && fresh ? [0,2,1,1][ready] : 0};
  assert.equal(at,expected[policy]);
}
console.error('H8: envPaths=6 cwdEmpty=true unique=1024 checks=passed');
console.log(JSON.stringify(rows));
