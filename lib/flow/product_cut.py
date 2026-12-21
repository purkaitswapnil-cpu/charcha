"""Product-only short edit. Four hard cuts, one verified source, no generative inserts."""
import sys, json, subprocess as sp, math, io, functools
from pathlib import Path
from PIL import Image, ImageFont, ImageDraw, ImageOps, ImageFilter
from fontTools.ttLib import TTFont

cfg=json.loads(Path(sys.argv[1]).read_text('utf8'))
out=Path(cfg['out'])
ff=cfg['bin']
W,H,FPS=720,1280,24
fonts=Path(__file__).resolve().parents[2]/'web/fonts'
photo=ImageOps.exif_transpose(Image.open(cfg['photo'])).convert('RGB')

@functools.cache
def font(size,serif=False):
    name='cormorant-garamond-latin-wght-italic' if serif else 'jost-latin-wght-normal'
    face=TTFont(fonts/(name+'.woff2'))
    face.flavor=None
    buf=io.BytesIO()
    face.save(buf)
    f=ImageFont.truetype(io.BytesIO(buf.getvalue()),size)
    f.set_variation_by_axes([620 if serif else 480])
    return f

for line in cfg['lines']:
    for key,f in [('top',font(40)),('bottom',font(62,True))]:
        if f.getlength(line[key])>620 or '\n' in line[key]:
            raise ValueError('Shorten this caption in product-copy.json: '+line[key])
if '--check' in sys.argv: sys.exit()

# Build the whole shot once. The close-ups only move sideways at a constant scale.
base=ImageOps.fit(photo,(W,H)).filter(ImageFilter.GaussianBlur(85))
full=ImageOps.contain(photo,(W,870),Image.Resampling.LANCZOS)
base.paste(full,((W-full.width)//2,(884-full.height)//2))
# Lower third sits below, not on top of, the product.
ramp=Image.new('L',(1,H))
ramp.putdata([round(255*min(1,max(0,(y-704)/218))) for y in range(H)])
ink='#291b14'
base.paste(ink,(0,0,W,H),ramp.resize((W,H)))
macro=ImageOps.fit(photo,(1780,1500),Image.Resampling.LANCZOS)
detail=ImageOps.fit(photo,(1290,1250),Image.Resampling.LANCZOS)

setting=ImageOps.fit(photo,(870,1010),Image.Resampling.LANCZOS)

def call(*args):
    sp.run([ff,'-v','error','-y',*map(str,args)],check=True)

def seconds(file):
    probe=Path(ff).with_name('ffprobe'+Path(ff).suffix)
    return float(sp.check_output([str(probe),'-v','error','-show_entries','format=duration','-of','csv=p=0',file]))

voice=cfg.get('voice')
lengths=[2.8,3.6,3,2.6]
if voice:
    # Find phrase boundaries in the single recording, never cut the audio.
    import re,itertools
    total=seconds(voice)
    report=sp.run([ff,'-hide_banner','-i',voice,'-af','silencedetect=noise=-36dB:d=0.16','-f','null','-'],capture_output=True,text=True,check=True)
    pauses=[float(e)-float(d)/2 for e,d in re.findall(r'silence_end: ([\d.]+) \| silence_duration: ([\d.]+)',report.stderr)]
    targets=[total*t for t in (.24,.54,.81)]
    candidates=[c for c in itertools.combinations(pauses,3) if all(b-a>1 for a,b in zip((0,*c),(*c,total)))]
    if not candidates: raise ValueError('No clear phrase boundaries. Recording saved; check cut.json before retrying.')
    cuts=min(candidates,key=lambda c:sum(abs(x-y) for x,y in zip(c,targets)))
    lengths=[b-a for a,b in zip((0,*cuts),(*cuts,total+.45))]
counts=[round(s*FPS) for s in lengths]+[42]
frames=sum(counts)
duration=frames/FPS
clip=cfg.get('clip')
if clip:
    if seconds(clip)<counts[2]/FPS-.01: raise ValueError('Clip shorter than third line; use a longer shot or omit --clip.')
    call('-i',clip,'-vf','fps=24,scale=720:1280','-frames:v',counts[2],'-q:v',2,out/'insert%03d.jpg')
    if not (out/f'insert{counts[2]:03d}.jpg').exists(): raise ValueError('Incomplete insert')
music=cfg.get('music')
inputs=[]
if music:
    if seconds(music)<duration: raise ValueError('Music too short. Choose a longer --music file.')
    inputs+=['-i',music]
if voice: inputs+=['-i',voice]
if inputs:
    filters=[]
    if music: filters.append(f'[1:a]atrim=duration={duration},loudnorm=I={-27 if voice else -18}:TP=-2:LRA=8,aresample=44100,afade=t=out:st={duration-1}:d=1[m]')
    if voice: filters.append(f'[{2 if music else 1}:a]loudnorm=I=-16:TP=-2:LRA=7,aresample=44100,apad=whole_dur={duration}[v]')
    if voice and music: filters.append('[v][m]amix=inputs=2:normalize=0,alimiter=limit=0.87:level=0[a]')
    inputs+=['-filter_complex',';'.join(filters),'-map','0:v','-map','[a]' if music and voice else '[m]' if music else '[v]','-c:a','aac','-b:a','192k']
cmd=[ff,'-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s','720x1280','-r','24','-i','-',*inputs,'-t',str(duration),'-c:v','libx264','-crf','17','-preset','veryfast','-pix_fmt','yuv420p','-movflags','+faststart',str(out/'reel.mp4')]
with sp.Popen(cmd,stdin=sp.PIPE) as proc:
    for shot,n in enumerate(counts):
        for i in range(n):
            p=(1-math.cos(math.pi*i/max(1,n-1)))/2
            frame=base.copy()
            if shot==1:
                # Detail of the setting, distinct from the closing full portrait.
                frame.paste(setting.crop((75,0,795,875)),(0,0))
                frame.paste(ink,(0,0,W,H),ramp.resize((W,H)))
            elif shot==2 and clip:
                frame=Image.open(out/f'insert{i+1:03d}.jpg').convert('RGB')
                frame.paste(ink,(0,0,W,H),ramp.resize((W,H)))
            elif shot in (0,2):
                src=macro if shot==0 else detail
                x=round((src.width-W)*(.30+.34*p if shot==0 else .64-.25*p))
                y=165 if shot==0 else 300
                frame.paste(src.crop((x,y,x+W,y+895)),(0,0))
                frame.paste(ink,(0,0,W,H),ramp.resize((W,H)))
            d=ImageDraw.Draw(frame)
            if shot<4:
                line=cfg['lines'][shot]
                d.text((350,908),line['top'],font=font(40),anchor='mm',fill='#fff9ea')
                d.text((350,990),line['bottom'],font=font(62,True),anchor='mm',fill='#f7dfae')
            else:
                d.text((350,973),'Winniee',font=font(74,True),anchor='mm',fill='#fff2d6')
            if shot<4: d.text((350,1092),'W I N N I E E',font=font(20),anchor='mm',fill='#ffefd6')
            if i==n//2: frame.save(out/f'shot-{shot+1}.jpg',quality=94)
            proc.stdin.write(frame.tobytes())
    proc.stdin.close()
    if proc.wait(): raise RuntimeError('Encoding failed')
if clip:
    for f in out.glob('insert*.jpg'): f.unlink()
