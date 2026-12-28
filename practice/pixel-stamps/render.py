import sys
def guard(event,args):
    if event.startswith(('socket.','subprocess.','os.system','os.exec','os.spawn','os.posix_spawn','os.fork')):
        raise RuntimeError(event)
sys.addaudithook(guard)
import os,json,struct,zlib
from pathlib import Path
os.environ.pop('LC_CTYPE',None)
assert set(os.environ)==set('HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split()) and set(os.environ.values())=={os.getcwd()} and not os.listdir('.')
data=json.loads(Path(__file__).with_name('results.json').read_bytes())
def coords(rows):return {(x,y) for y,row in enumerate(rows) for x in range(7) if row>>x&1}
for group in data.values():
    for row in group:
        shape=coords(row['rows']);out=shape
        for name in row['path']:
            assert name in ('turn','flip')
            out={(6-y,x) if name=='turn' else (6-x,y) for x,y in out}
        target={(y,x) if row['context']=='A' else (6-y,6-x) for x,y in shape}
        assert out==coords(row['actual']) and target==coords(row['expected']) and (out==target)==row['ok']
def color(h):return bytes.fromhex(h)
cream='F6F1E6'; ink='172832'; mint='007969'; orange='C34C2A';blue='2454AB'
def canvas(w,h,bg):
    global image,width,height
    width,height=w,h;image=[bytearray(color(bg)*w) for _ in range(h)]
def box(x,y,w,h,c):
    for j in range(y,y+h):image[j][3*x:3*(x+w)]=color(c)*w
def stamp(rows,x,y,p,c):
    for u,v in coords(rows):box(x+p*u,y+p*v,p,p,c)
def png():
    def chunk(name,data):return struct.pack('>I',len(data))+name+data+struct.pack('>I',zlib.crc32(name+data))
    return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',width,height,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(b''.join(b'\0'+r for r in image),9))+chunk(b'IEND',b'')
glyph={'A':'25755','B':'65656','0':'75557','1':'26227','2':'71747','3':'71717','4':'55711','5':'74717','+':'02720','-':'00700','>':'42124','X':'55255','V':'05552'}
def text(s,x,y,c,p=6):
    for ch in s:
        for j,n in enumerate(glyph[ch]):
            for i in range(3):
                if int(n)&(4>>i):box(x+p*i,y+p*j,p,p,c)
        x+=4*p
if '--strip' in sys.argv:
    canvas(5*144,144,cream)
    for i,r in enumerate(data['work']):stamp(r['actual'],16+i*144,16,16,ink)
else:
    canvas(780,1032,cream)
    for i,r in enumerate(data['work']):
        y=24+142*i;c=mint if r['context']=='A' else blue
        box(24,y,732,130,'FFFDFA');box(24,y,8,130,c)
        text('0'+str(i+1),56,y+50,ink);text(r['context'],129,y+50,c)
        stamp(r['rows'],208,y+16,14,ink);text('->',362,y+50,c)
        stamp(r['actual'],464,y+16,14,c);box(613,y+14,2,102,cream)
        stamp(data['cold'][i]['actual'],645,y+23,12,orange)
    box(24,752,732,256,ink)
    for i,r in enumerate(data['contrast']):
        x=91+i*242;c='84EBC7' if r['ok'] else 'FF956D'
        stamp(r['actual'],x,804,16,c);text('V' if r['ok'] else 'X',x+47,943,c)
    for x in [267,509]:box(x,778,2,203,'354B56')
sys.stdout.buffer.write(png())
