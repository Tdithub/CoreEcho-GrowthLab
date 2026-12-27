import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import http from 'node:http';
import https from 'node:https';
import http2 from 'node:http2';
import tls from 'node:tls';
import dgram from 'node:dgram';
import dns from 'node:dns';
import cp from 'node:child_process';
import {syncBuiltinESMExports} from 'node:module';
export function isolate(root,phase) {
  const homes=['outer','inner'].map(s=>path.join(root,phase+'-'+s));
  for(const home of homes){
    fs.mkdirSync(home);
    for(const key of ['HOME','USERPROFILE','DSH_HOME','TMP','TEMP','TMPDIR'])process.env[key]=home;
    process.chdir(home);
  }
  let hits=0;
  for(const [target,keys] of [[net.Server.prototype,'listen'],[net.Socket.prototype,'connect'],
    [net,'connect createConnection'],[http,'request get'],[https,'request get'],[tls,'connect'],
    [http2,'connect'],[dgram,'createSocket'],[globalThis,'fetch WebSocket'],
    [cp,'spawn spawnSync exec execSync fork execFile execFileSync'],
    ...[dns,dns.promises].map(d=>[d,Object.keys(d).filter(k=>/^(lookup|resolve|reverse)/.test(k)).join(' ')])])
    for(const k of keys.split(' '))if(typeof target[k]==='function')target[k]=()=>{hits++;throw Error('blocked:'+k)};
  syncBuiltinESMExports();
  process.on('exit',()=>{
    const files=homes.reduce((n,h)=>n+fs.readdirSync(h).length,0);
    console.error(`${phase}: guardHits=${hits} homeEntries=${files}`);
    if(hits||files)process.exitCode=1;
  });
}
