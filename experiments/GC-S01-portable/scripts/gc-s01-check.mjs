import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import tls from 'node:tls';
import dgram from 'node:dgram';
import http from 'node:http';
import https from 'node:https';
import http2 from 'node:http2';
import dns from 'node:dns';
import cp from 'node:child_process';
import {syncBuiltinESMExports} from 'node:module';
import {createHash} from 'node:crypto';

// Count at the boundary, even if a caller catches the exception.
let blocked = 0;
for (const [target,names] of [
  [net.Server.prototype,'listen'],[net.Socket.prototype,'connect'],[net,'connect createConnection'],
  [http,'request get'],[https,'request get'],[http2,'connect'],[tls,'connect'],
  [dgram,'createSocket'],[globalThis,'WebSocket fetch'],[cp,'exec execSync execFile execFileSync spawn spawnSync fork'],
  ...[dns,dns.promises].map(d=>[d,Object.keys(d).filter(k=>/^(lookup|resolve|reverse)/.test(k)).join(' ')])
]) for (const key of names.split(' ')) {
  if(typeof target[key]==='function') target[key]=function(){blocked++;throw new Error('blocked:'+key);};
}
syncBuiltinESMExports();
process.on('exit',()=>{if(blocked){process.stderr.write(`guard hits=${blocked}\n`);process.exitCode=1;}});

const [mode,base] = process.argv.slice(2);
if(!['seed','verify'].includes(mode) || !base || !path.isAbsolute(base))
  throw new Error('Use seed or verify with an absolute temporary directory. See README.');
const root=fs.realpathSync(base);
if(!fs.statSync(root).isDirectory()) throw new Error('not a directory');
if(mode==='seed' && fs.readdirSync(root).length) throw new Error('seed requires an empty directory');
function isolate(name) {
  const home=path.join(root,name);fs.mkdirSync(home);
  for(const key of ['HOME','USERPROFILE','DSH_HOME','TEMP','TMP','TMPDIR']) process.env[key]=home;
  process.chdir(home);return home;
}
const outer=isolate(mode+'-outer'),inner=isolate(mode+'-inner');
const {initial,record}=await import('../sandbox/state.mjs');
const {pack,unpack}=await import('../sandbox/snapshot.mjs');
const evt={id:'e-1',individual:'alpha',lights:'0100',prediction:'left',willing:true,
  opportunity:true,permitted:true,action:'right',feedback:true};
let a=initial('alpha');const b=initial('beta');
a=record(a,evt);
for(const key of ['willing','opportunity','permitted']){
  assert.throws(()=>record(a,{...evt,id:key,[key]:false}),/blocked-action/);
  a=record(a,{...evt,id:key,[key]:false,action:null,feedback:null});
}
a=record(a,{...evt,id:'unknown',feedback:null});
a=record(a,{...evt,id:'failure',feedback:false});
assert.equal(a.events.length,6);assert.equal(a.events.filter(x=>x.feedback===false).length,1);
assert.equal(b.events.length,0);assert.equal(record(a,evt),a);
assert.throws(()=>record(a,{...evt,feedback:false}),/event-conflict/);
assert.throws(()=>record(b,evt),/wrong-owner/);
assert.throws(()=>record(a,{...evt,answer:'right'}),/invalid-fields/);
assert.throws(()=>record(a,{...evt,action:null}),/unmatched-feedback/);
const original=pack(a);
const file=path.join(root,'alpha.json');
if(mode==='seed') fs.writeFileSync(file,original,{flag:'wx'});
const stat=fs.lstatSync(file);
assert.ok(stat.isFile() && !stat.isSymbolicLink() && stat.size<=262144);
const text=fs.readFileSync(file,'utf8');
const restored=unpack(text,'alpha');
assert.deepEqual(restored,a);
const next={...evt,id:'after-restore',lights:'0001',feedback:false};
const resumed=record(restored,next);
assert.deepEqual(resumed,record(a,next));
assert.equal(resumed.events.length,7);
assert.equal(pack(restored),text);
assert.deepEqual(unpack(pack(resumed),'alpha'),resumed);
assert.throws(()=>unpack(text,'beta'),/wrong-owner/);
assert.throws(()=>unpack(text.replace('0100','1111'),'alpha'),/bad-checksum/);
const payload=JSON.stringify({...a,version:2});
assert.throws(()=>unpack(JSON.stringify({payload,sha256:createHash('sha256').update(payload).digest('hex')}),'alpha'),/unsupported-version/);
assert.equal(pack(a),original);assert.equal(fs.readFileSync(file,'utf8'),original);
for(const dir of [outer,inner]) assert.deepEqual(fs.readdirSync(dir),[]);
assert.equal(blocked,0);
console.log(`PASS ${mode} events=6 guardHits=${blocked} homes=clean`);
