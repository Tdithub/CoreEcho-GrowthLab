import sys
def guard(event,args):
    if event.startswith(('socket.','subprocess.','os.system','os.exec','os.spawn','os.posix_spawn','os.fork')):
        raise RuntimeError(event)
sys.addaudithook(guard)
import json,os,struct,zlib
from pathlib import Path
os.environ.pop('LC_CTYPE',None)
assert set(os.environ)==set('HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split()) and set(os.environ.values())=={os.getcwd()} and not os.listdir('.')
data=json.loads(Path(__file__).with_name('results.json').read_bytes())
def rgb(v):return v.to_bytes(3,'big')
def blend(a,b,n,d):return bytes((x*(d-n)+y*n+d//2)//d for x,y in zip(a,b))
w,h=846,428
image=[bytearray(rgb(0xf6f3ed)*w) for _ in range(h)]
def box(x,y,width,height,color):
    for j in range(y,y+height):image[j][x*3:(x+width)*3]=color*width
def row(top,colors):
    for i,c in enumerate(colors):box(31+i*88,top,80,72,c)
a,b=[rgb(x[3]) for x in data[0][2][:2]]
assert (a,b)==(rgb(0x8e4895),rgb(0x5b4ab4))
linear=[blend(a,b,x,8) for x in range(9)]
row(28,linear)
row(126,[blend(a,b,x*x,64) for x in range(9)])
row(224,[a]*9);row(304,[b]*9)
for j in range(9):
    c=rgb(0x292533 if j in (0,8) else 0xb1a8a6)
    box(65+88*j,391,12,12,c)
def block(tag,body):return struct.pack('>I',len(body))+tag+body+struct.pack('>I',zlib.crc32(tag+body))
sys.stdout.buffer.write(b'\x89PNG\r\n\x1a\n'+block(b'IHDR',struct.pack('>IIBBBBB',w,h,8,2,0,0,0))+
    block(b'IDAT',zlib.compress(b''.join(b'\0'+x for x in image),9))+block(b'IEND',b''))
