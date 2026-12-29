const key=JSON.stringify;
const integer=Number.isSafeInteger;
const text=v=>typeof v==='string'&&v.trim().length>0;
function check(valid){if(!valid)throw new TypeError('invalid or conflicting outcome');}

export function outcomeMemory({skills,maxDepth}){
  const records=new Map(),byInput=new Map();
  const branch=({context,input})=>key([context,input]);
  function validate({context,input,path}){
    check(text(context)&&integer(input)&&Array.isArray(path)&&path.length>0&&path.length<=maxDepth);
    for(const s of path)check(skills.includes(s));
  }
  function expect(q){
    validate(q);
    const group=byInput.get(branch(q))?.get(key(q.path));
    if(!group)return {status:'unknown',output:null};
    if(group.values.size!==1)return {status:'conflict',output:null};
    return {status:'known',output:group.values.values().next().value};
  }
  function suggest({context,input,desired}){
    check(text(context)&&integer(input)&&integer(desired));
    const found=[];
    for(const {values,path} of byInput.get(branch({context,input}))?.values()??[]){
      if(values.size===1&&values.has(desired))found.push([...path]);
    }
    return found;
  }
  function prepare({id,context,input,path,desired,temporary=false},tools){
    validate({context,input,path});
    check(text(id)&&typeof temporary==='boolean'&&(desired===undefined||integer(desired)));
    const row={kind:'outcome',id,context,input,path:[...path],desired:desired??null};
    const old=records.get(id);
    if(old){
      check(!temporary&&Object.keys(row).every(k=>key(row[k])===key(old[k])));
      return old;
    }
    const forecast=expect(row),steps=[input];
    for(const s of row.path){
      check(Object.hasOwn(tools,s)&&typeof tools[s]==='function');
      const v=tools[s](steps.at(-1));check(integer(v));steps.push(v);
    }
    const output=steps.at(-1),expected=forecast.output;
    return {...row,steps,output,ok:null,prior:forecast.status,expected,
      different:expected===null?null:expected!==output,met:desired===undefined?null:desired===output};
  }
  function add(row){
    validate(row);
    const allowed=['kind','id','context','input','path','desired','steps','output','ok','prior','expected','different','met'];
    check(Object.keys(row).every(k=>allowed.includes(k)));
    const {id,steps,path,input,output,desired}=row,prior=expect(row);
    check(text(id)&&!records.has(id)&&row.kind==='outcome'&&row.ok===null);
    check(Array.isArray(steps)&&steps.length===path.length+1&&steps.every(integer)&&steps[0]===input&&steps.at(-1)===output);
    check((desired===null||integer(desired))&&row.prior===prior.status&&row.expected===prior.output);
    check(row.different===(prior.output===null?null:prior.output!==output)&&row.met===(desired===null?null:desired===output));
    records.set(id,row);
    const scope=branch(row),token=key(path);
    if(!byInput.has(scope))byInput.set(scope,new Map());
    const group=byInput.get(scope);
    if(!group.has(token))group.set(token,{path,values:new Set()});
    group.get(token).values.add(output);
  }
  return {prepare,expect,suggest,add,get:id=>records.get(id),has:id=>records.has(id),active:()=>records.size>0};
}
