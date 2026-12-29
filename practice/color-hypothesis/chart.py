import sys
def guard(e,a):
    if e.startswith(('socket.','subprocess.','os.system','os.exec','os.spawn','os.posix_spawn','os.fork')):
        raise RuntimeError(e)
sys.addaudithook(guard)
import json,os,struct,zlib
from pathlib import Path
os.environ.pop('LC_CTYPE',None)
assert set(os.environ)==set('HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split()) and set(os.environ.values())=={os.getcwd()} and not os.listdir('.')
data=json.loads(Path(__file__).with_name('results.json').read_bytes())
def rgb(v):return v.to_bytes(3,'big')
def mix(t):return bytes(int(a+(b-a)*t+.5) for a,b in zip(*ends))
def predict(expr,t):
    tokens=iter(expr)
    def read():
        token=next(tokens)
        if token=='t':return t
        assert token=='('
        a=read();op=next(tokens);b=read();assert next(tokens)==')' and op in '*~'
        return a*b if op=='*' else (a+b)/2
    value=read();assert next(tokens,None) is None
    return mix(value)
w,h=840,440
image=[bytearray(rgb(0xf8f5f0)*w) for _ in range(h)]
def box(x,y,width,height,c):
    for j in range(y,y+height):image[j][3*x:3*(x+width)]=c*width
for j,(name,obs,_,ideas) in enumerate(data[:6]):
    ends=[rgb(v) for _,v in obs[:2]]
    for i,k in enumerate(range(1,16,2)):
        t=k/16;x=24+i*100;y=18+j*69
        actual=mix(dict(linear=t,square=t*t,cube=t**3,bend=(t+t*t)/2,step=int(t>=.5),alias=t*t)[name])
        candidate=predict(ideas[0],t)
        box(x,y,46,54,candidate);box(x+46,y,46,54,actual)
        if candidate!=actual:box(x,y+55,92,4,rgb(0xd85c20))
def block(tag,body):return struct.pack('>I',len(body))+tag+body+struct.pack('>I',zlib.crc32(tag+body))
sys.stdout.buffer.write(b'\x89PNG\r\n\x1a\n'+block(b'IHDR',struct.pack('>IIBBBBB',w,h,8,2,0,0,0))+
    block(b'IDAT',zlib.compress(b''.join(b'\0'+x for x in image),9))+block(b'IEND',b''))
