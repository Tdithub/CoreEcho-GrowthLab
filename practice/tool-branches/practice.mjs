import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createCore,restoreCore} from '../../framework/core.mjs';
export const hash=x=>createHash('sha256').update(typeof x==='string'?x:JSON.stringify(x)).digest('hex');
export function freeze(x){
  if(x&&typeof x==='object'&&!Object.isFrozen(x)){
    Object.freeze(x);for(const v of Object.values(x))freeze(v);
  }
  return x;
}
export const layouts=[[0,1,2,3],[1,3,5,7],[4,5,6,8]];
const picture=s=>10000+parseInt(s,3);
export const digits=x=>{
  assert.ok(x>=10000&&x<10000+3**9);return (x-10000).toString(3).padStart(9,'0');
};
function images(layout){
  const set=new Set();
  for(let i=0;i<3**layout.length;i++){
    const a=Array(9).fill('0');
    [...i.toString(3).padStart(layout.length,'0')].forEach((c,j)=>a[layout[j]]=c);
    if(a.includes('1')&&a.includes('2')&&a.filter(c=>c!=='0').length>=3)set.add(picture(a.join('')));
  }
  return [...set].sort((a,b)=>a-b);
}
const train=images(layouts[0]);
export const codes=['w','h','z','n'], targets=codes.slice(0,2).flatMap(a=>codes.slice(2).map(b=>[a,b]));
const branches=['k7','q3'];
const config={id:'m8',skills:codes,maxDepth:2};
const empty=createCore(config).snapshot();
export const tools={
  w:x=>picture(digits(x).replaceAll('2','0')),
  h:x=>picture(digits(x).replaceAll('1','0')),
  z:x=>digits(x).replaceAll('0','').length,
  n:x=>digits(x).search(/[12]/)===-1?9:digits(x).search(/[12]/)
};
// Teacher labels are external; generated independently of practice tools.
function demonstration(symbol,input){
  const cells=[...digits(input)], occupied=[];
  cells.forEach((d,i)=>{if(d!=='0')occupied.push(i);});
  if(symbol==='z')return occupied.length;
  if(symbol==='n')return occupied[0]??9;
  const color=symbol==='w'?'1':'2';
  return picture(cells.map(d=>d===color?d:'0').join(''));
}
function environment({rename=false,reverse=false,noCount=false}={}){
  const aliases=rename?[...codes].reverse():codes;
  const renameCode=s=>aliases[codes.indexOf(s)];
  const entries=codes.filter(s=>!noCount||s!=='z').map(s=>[renameCode(s),tools[s]]);
  const pool=branches.map((_,j)=>codes.slice(j*2,j*2+2).map(renameCode).filter(s=>entries.some(([t])=>t===s)));
  if(reverse)pool.forEach(p=>p.reverse());
  return {pool,kit:Object.fromEntries(entries),aliases};
}
function execute(core,request,kit,log){
  const row=core.act(request,kit);
  assert.equal(row.path.length+1,row.steps.length);
  row.path.forEach((s,i)=>log.push([s,row.steps[i],row.steps[i+1]]));
  return row;
}
function available(core,id){return core.assess(id).status==='available';}
const groupId=j=>branches[j]+'!';
const slot=(j,i)=>branches[j]+':'+i;
function raw(core,j,pool){
  const rows=[];
  for(let i=0;i<train.length;i++){
    const id=slot(j,i), demo=core.fragment(id+'?');
    if(!demo||typeof demo.content!=='number'||!available(core,demo.id))continue;
    const input=core.fragment(id).content;
    const outputs=pool.map(s=>{
      const r=core.result(id+s);assert.equal(r.input,input);assert.deepEqual(r.path,[s]);
      return r.output;
    });
    rows.push({id,input,outputs,label:demo.content});
  }
  assert.equal(new Set(rows.map(r=>r.input)).size,rows.length);
  return rows;
}
// Only opaque candidate IDs and equality bits reach the selector. No image, task or answer key.
function flatRows(samples){return samples.map(({outputs,label})=>({outputs,label}));}
function match(pool,rows){
  let comparisons=0;
  const bits=rows.map(({outputs,label})=>outputs.map(y=>{comparisons++;return y===label;}));
  const choices=pool.filter((_,k)=>bits.length&&bits.every(r=>r[k]));
  return {pick:choices.length===1?choices[0]:null,comparisons,bits};
}
function teach(core,j,target,env,mode='normal'){
  const log=[], pool=env.pool[j];
  let changed=0,labels=0;
  train.forEach((input,i)=>{
    const id=slot(j,i);
    core.trace({id,content:input,context:branches[j]});
    for(const s of pool)execute(core,{id:id+s,context:branches[j],input,path:[s]},env.kit,log);
    const original=demonstration(target,input);
    const label=mode==='blank'?'-':mode==='shift'?demonstration(target,train[(i+1)%train.length]):
      mode==='swap'?demonstration(codes[codes.indexOf(target)^1],input):original;
    if(label!=='-'){labels++;changed+=Number(label!==original);}
    core.trace({id:id+'?',content:label,refs:[id],needs:[[id]]});
  });
  const samples=raw(core,j,pool), {pick,bits,comparisons}=match(pool,flatRows(samples));
  const sufficient=[];
  train.forEach((_,i)=>{
    const id=slot(j,i), refs=[id,...pool.map(s=>id+s),id+'?'];
    const item=core.trace({id:id+'=',content:bits[i]?.map(Number).join('')??'-',refs,needs:[refs]});
    if(pick&&pool.length===2&&new Set(samples[i].outputs).size===2)sufficient.push(item.id);
  });
  // An unopposed candidate requires a complete joint witness, never a vote by elimination.
  const needs=pool.length===1&&pick?[samples.map(r=>r.id+'=')]:sufficient.map(s=>[s]);
  core.trace({id:groupId(j),content:pick??'-',refs:needs.flat(),...(needs.length?{needs}:{})});
  assert.equal(log.length,train.length*pool.length);
  return {mode,labels,changed,comparisons,calls:log.length,perTool:tally(log),pick,sufficient:sufficient.length,routes:needs.length};
}
function tally(log){
  const counts={};for(const [s] of log)counts[s]=(counts[s]??0)+1;return counts;
}
function cached(core,j){
  const id=groupId(j), group=core.fragment(id);
  if(!group?.needs||!available(core,id))return null;
  const [route]=core.assess(id).routes;
  assert.ok(route.length);return group.content;
}
function checkpoint(core){
  const snapshot=core.snapshot(), replay=restoreCore(snapshot);
  assert.equal(replay.snapshot(),snapshot);
  const compare=branches.map((_,j)=>cached(core,j));
  assert.deepEqual(branches.map((_,j)=>cached(replay,j)),compare);
  return {sha256:hash(snapshot),bytes:Buffer.byteLength(snapshot),records:JSON.parse(snapshot).memory.timeline.length,compare};
}
function join(core,env){
  const path=branches.map((_,j)=>cached(core,j));assert.ok(path.every(Boolean));
  const refs=branches.map((_,j)=>groupId(j));
  core.trace({id:'link',content:path.join(''),refs,needs:[refs]});
  const log=[];
  for(const [i,input] of train.entries()){
    const id='p'+i, answer=execute(core,{id,context:'k7:q3',input,path},env.kit,log);
    assert.equal(answer.desired,null);assert.equal(log.at(-1)[1],answer.steps[1]);
    const basis=['link',id,slot(0,i)];
    core.trace({id:id+'!',content:answer.output,refs:basis,needs:[basis]});
  }
  return {path,calls:log.length,perTool:tally(log)};
}
function trainLine(target,options={}){
  const {order=[0,1],modes=[],startFresh=false,resume=false,combine=false}=options;
  const env=environment(options), stages=[],cost=[];
  let core=startFresh?createCore(config):restoreCore(empty);
  for(const j of order){
    cost[j]=teach(core,j,target[j],env,modes[j]);stages.push(checkpoint(core));
    if(resume)core=restoreCore(core.snapshot());
  }
  const before=core.snapshot();
  if(combine){cost.push(join(core,env));stages.push(checkpoint(core));}
  return {before,after:core.snapshot(),stages,cost,env};
}
// Resume by archive order, not performance. No test layout or scoring code is needed.
export function continueMain(index,report){
  const target=targets[index];assert.deepEqual(target,report.target);
  const line=trainLine(target,{combine:true,resume:true});
  assert.deepEqual(line.stages,report.lines.main.stages);
  const core=restoreCore(line.after);
  assert.equal(core.snapshot(),line.after);
  return {core,kit:line.env.kit};
}
function select(cores,env,method){
  const tables=[],comparisons=[];
  const path=cores.map((core,j)=>{
    if(method==='cache'){comparisons.push(0);return cached(core,j);}
    const pool=env.pool[j], samples=raw(core,j,pool);
    if(method==='nearest'){
      tables.push(samples.map(({input,label})=>[input,label]));comparisons.push(0);return null;
    }
    const rows=flatRows(samples);
    if(method==='flat'){
      const standalone=JSON.parse(JSON.stringify(rows));tables.push(standalone);
      const outcome=match(pool,standalone);comparisons.push(outcome.comparisons);return outcome.pick;
    }
    const outcome=match(pool,rows);comparisons.push(outcome.comparisons);return outcome.pick;
  });
  return {path,comparisons,tables};
}
function archive(target){
  const lines={},plans={},withdrawals={};
  function add(name,snapshots,env,method='cache',fault='',preset){
    const copies=snapshots.map(restoreCore);
    const data=preset??select(copies,env,method);
    if(copies[0].fragment('link')&&method==='cache'){
      assert.equal(available(copies[0],'link'),data.path.every(Boolean));
      if(data.path.every(Boolean))assert.equal(copies[0].fragment('link').content,data.path.join(''));
    }
    plans[name]={snapshots,env,method,fault,...data};
    assert.deepEqual(copies.map(c=>c.snapshot()),snapshots);
  }
  function line(name,opts={}){
    const l=trainLine(target,opts);
    lines[name]={stages:l.stages,cost:l.cost,aliases:l.env.aliases,pool:l.env.pool};
    add(name,[l.after,l.after],l.env);return l;
  }
  const blank='blank';
  const full=line('full');
  for(const [name,modes] of Object.entries({none:[blank,blank],onlyA:['normal',blank],onlyB:[blank],swapA:['swap'],swapB:['normal','swap'],shiftA:['shift'],shiftB:['normal','shift'],shiftBoth:['shift','shift']}))line(name,{modes});
  for(const k of ['none','onlyA','onlyB']){
    assert.equal(lines[k].stages.at(-1).records,full.stages.at(-1).records);
    assert.deepEqual(lines[k].cost.map(c=>c.perTool),full.cost.map(c=>c.perTool));
  }
  line('empty',{order:[]});line('noCounter',{noCount:true});
  line('rename',{rename:true});line('reverse',{reverse:true});line('both',{reverse:true,rename:true});
  const main=line('main',{combine:true});
  const resumed=line('restart',{combine:true,resume:true});
  const rebuilt=line('rebuild',{combine:true,startFresh:true});
  for(const other of [resumed,rebuilt]){
    assert.equal(main.before,other.before);assert.equal(main.after,other.after);
    assert.deepEqual(main.cost,other.cost);assert.deepEqual(main.stages,other.stages);
  }
  const back=line('BA',{combine:true,order:[1,0]});
  for(const [name,l] of Object.entries({main,restart:resumed,rebuild:rebuilt,BA:back}))add(name+'Before',[l.before,l.before],l.env);
  const a=line('separateA',{order:[0]}),b=line('separateB',{order:[1]});
  add('readJoin',[a.after,b.after],a.env);
  const normal=[full.after,full.after];
  for(const method of ['flat','rematch','nearest'])add(method,normal,full.env,method);
  for(const fault of ['withdrawCounter','broken','mask','bypass','withdrawA','withdrawB'])add(fault,normal,full.env,'cache',fault);
  for(const path of targets)add('fixed'+path.join(''),[empty,empty],full.env,'fixed','',{path,comparisons:[0,0],tables:[]});
  for(const [j,key] of ['A','B'].entries()){
    const c=restoreCore(main.after), support=c.fragment(groupId(j)).needs.map(([id])=>id.slice(0,-1)+'?');
    const old=select([c,c],main.env,'flat');
    const ledger=withdrawals[key]={support,oldComparisons:old.comparisons,steps:[]};
    const original=JSON.parse(c.snapshot()).memory.timeline;
    function check(name){
      const snapshot=c.snapshot(), copy=restoreCore(snapshot);
      assert.equal(copy.snapshot(),snapshot);
      const status=[groupId(j),groupId(1-j),'link','p0!'].map(id=>copy.assess(id));
      assert.equal(status[1].status,'available');
      assert.deepEqual(status[1].routes,copy.fragment(groupId(1-j)).needs);
      assert.equal(status[0].status,status[2].status);assert.equal(status[2].status,status[3].status);
      assert.equal(status[0].status,status[0].routes.length?'available':'unresolved');
      ledger.steps.push([status[0].routes.length,status[1].routes.length,status[2].status,Buffer.byteLength(snapshot)]);
      if(name){
        add(key+name,[snapshot,snapshot],main.env);
        const comparisons=[];
        const path=old.tables.map((rows,k)=>{
          const result=match(main.env.pool[k],rows);comparisons.push(result.comparisons);return result.pick;
        });
        add(key+name+'Old',[snapshot,snapshot],main.env,'stale','',{tables:old.tables,path,comparisons});
      }
    }
    support.forEach((hold,i)=>{
      c.trace({id:'u'+i,content:'pause',refs:[hold],hold});
      check(i===0?'First':i===support.length-1?'All':null);
    });
    for(let i=support.length-1;i>=0;i--){
      const release='u'+i;c.trace({id:'r'+i,content:'resume',refs:[release],release});
      check(i===0?'Restored':i===support.length-1?'OneBack':null);
    }
    assert.deepEqual(JSON.parse(c.snapshot()).memory.timeline.slice(0,original.length),original);
    assert.deepEqual(ledger.steps.map(r=>r[0]),support.map((_,i)=>support.length-i-1).concat(support.map((_,i)=>i+1)));
  }
  return {target,plans,lines,withdrawals};
}
export function build(){return targets.map(archive);}
function nearest(table,input,count){
  let min=Infinity,y=null;
  for(const [x,label] of table){
    const ref=digits(x);let d=0;
    for(const [i,c] of [...digits(input)].entries()){d+=Number(c!==ref[i]);count.cells++;}
    count.rows++;
    if(d<min){min=d;y=label;}else if(d===min&&y!==label)y=null;
  }
  return y;
}
function test(plan,inputs,j){
  const {snapshots,path,method,fault,env,tables}=plan;
  const core=restoreCore(snapshots[j===1?1:0]), kit={...env.kit};
  if(fault==='withdrawCounter')delete kit.z;
  if(fault==='broken')kit.z=()=>0;
  if(fault==='withdrawA')delete kit[path[0]];
  if(fault==='withdrawB')delete kit[path[1]];
  const log=[], count={cells:0,rows:0};
  const steps=j===2?(fault==='bypass'?[path[1]]:path):[path[j]];
  const outputs=[], flow=[];
  let selected=0,executed=0;
  for(const [i,x] of inputs.entries()){
    if(method==='nearest'){outputs.push(nearest(tables[j]??[],x,count));continue;}
    if(!steps.every(Boolean)){outputs.push(null);continue;}
    selected++;
    if(!steps.every(s=>Object.hasOwn(kit,s))){outputs.push(null);continue;}
    executed++;
    const begin=log.length;
    const act=(id,input,path)=>execute(core,{id,context:'trial',input,path,temporary:true},kit,log);
    let y;
    if(j===2&&fault==='mask'){
      act('ma'+i,x,[steps[0]]);y=act('mb'+i,picture('000000000'),[steps[1]]).output;
    }else y=act('t'+i,x,steps).output;
    const calls=log.slice(begin);
    assert.deepEqual(calls.map(r=>r[0]),steps);assert.ok(calls.length<=2);
    assert.equal(calls[0][1],x);assert.equal(calls.at(-1)[2],y);
    if(j===2){
      if(calls.length===2)assert.equal(calls[1][1],fault==='mask'?10000:calls[0][2]);
      flow.push([calls.length===2?calls[0][2]:null,calls.at(-1)[1]]);
    }
    outputs.push(y);
  }
  assert.equal(core.snapshot(),snapshots[j===1?1:0]);
  return {outputs,flow,selected,executed,calls:log.length,perTool:tally(log),...count};
}
export function forecast(archives){
  const tests=layouts.slice(1).map(images);
  assert.equal(new Set([train,...tests].flat()).size,[train,...tests].flat().length);
  const runs=archives.map(({target,lines,withdrawals,plans})=>{
    const trials={};
    for(const [name,plan] of Object.entries(plans)){
      const {path,snapshots,method,comparisons,tables,fault}=plan;
      trials[name]={method,path,comparisons,fault,source:[...new Set(snapshots)].map(hash),tableBytes:tables.length?Buffer.byteLength(JSON.stringify(tables)):0,
        tests:tests.map(inputs=>[0,1,2].map(j=>test(plan,inputs,j)))};
    }
    return {target,lines,withdrawals,trials};
  });
  return {layouts,train,tests,runs,empty:checkpoint(restoreCore(empty))};
}
