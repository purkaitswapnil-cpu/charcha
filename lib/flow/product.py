"""Render a 9:16 botanical study from catalogue stills, without network calls."""
import math, sys, random, wave, array, subprocess
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageOps, ImageFilter

folder, ffmpeg, style, title, seed = sys.argv[1:]
root = Path(folder)
fonts = Path(__file__).resolve().parents[2] / 'web/fonts'
W,H,F = 1080,1920,30
rng = random.Random(seed)
idx = ['sunroom','nocturne','tide'].index(style)
bg,ink,gold = [('193f31','fff3d5','f5d17b'),('421025','fff0e0','ffb1aa'),('092f47','e5faff','92e2ee')][idx]
bg,ink,gold = ['#'+c for c in (bg,ink,gold)]
photos = [Image.open(root/(p+'.png')).convert('RGB') for p in ('hero','styled','worn')]
cache = {}
def text(d,y,s,size=32,kind='sans',colour=ink,x=540):
    name = {'sans':'jost-latin-wght-normal','italic':'cormorant-garamond-latin-wght-italic','title':'cormorant-garamond-latin-wght-normal'}[kind]
    while True:
        key = (name,size)
        if key not in cache: cache[key] = ImageFont.truetype(str(fonts/(name+'.woff2')),size)
        font = cache[key]
        if d.textlength(s,font=font)<960 or size<23: break
        size -= 3
    d.text((x,y),s,font=font,anchor='mm',fill=colour)

def photo(im,w,h,z,cx=.5,cy=.5):
    ratio = min(im.width/w, im.height/h)/z
    a,b = w*ratio,h*ratio
    x,y = max(0,min(im.width-a,cx*im.width-a/2)),max(0,min(im.height-b,cy*im.height-b/2))
    return im.resize((w,h),Image.Resampling.BICUBIC,box=(x,y,x+a,y+b))

def score():
    sr=44100
    notes=[[62,69,74,78,81,78,74,69],[57,64,69,72,76,72,69,64],[60,67,74,76,79,76,74,67]][idx]
    samples=[0.]*(sr*8)
    for beat in range(16):
        base=notes[beat%8]
        for key,gain in [(base,.19),(notes[0]-24,.16 if beat%4==0 else 0)]:
            if not gain: continue
            f=math.tau*440*2**((key-69)/12)
            start=beat*sr//2
            for j in range(min(sr*2,len(samples)-start)):
                t=j/sr
                samples[start+j]+=gain*min(1,t*150)*math.exp(-3*t)*(math.sin(f*t)+.25*math.sin(f*2.004*t))
    with wave.open(str(root/'chime.wav'),'wb') as out:
        out.setparams((2,2,sr,0,'NONE',''))
        out.writeframes(array.array('h',(int(29000*min(1,(len(samples)-i)/18000)*v) for i,s in enumerate(samples) for v in (s,.88*s+.21*samples[max(0,i-9170)]))).tobytes())

score()
lights=[(rng.random()*320,rng.random()*530,rng.randint(15,80)) for _ in range(12)]
proc=subprocess.Popen([ffmpeg,'-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s','1080x1920','-r','30','-i','-','-i',str(root/'chime.wav'),'-c:v','libx264','-threads','3','-crf','18','-preset','veryfast','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart',str(root/'reel.mp4')],stdin=subprocess.PIPE)
for frame in range(240):
    t=frame/F
    layer=Image.new('RGB',(270,480),bg)
    d=ImageDraw.Draw(layer,'RGBA')
    for i,(x,y,r) in enumerate(lights):
        x+=40*math.sin(i+t*.7)
        y+=30*math.cos(i+t)
        d.ellipse((x-r,y-r,x+r,y+r),fill=gold+'20')
    canvas=layer.filter(ImageFilter.GaussianBlur(18)).resize((W,H))
    d=ImageDraw.Draw(canvas,'RGBA')
    for i in range(7):
        r=475+i*40+35*math.sin(t*1.6+i*.35)
        x=540+90*math.cos(t+i*.12)
        d.ellipse((x-r,960-r,x+r,960+r),outline=gold+'57',width=2)
    if t<1.5:
        p=1-(1-t/1.5)**3
        canvas.paste(photo(photos[0],W,H,2.9-p*1.74,[.35,.43,.31][idx],[.58,.67,.68][idx]))
        d.rectangle((0,0,W,380),fill=bg+'e8')
        text(d,135,'W I N N I E E    /    0'+str(idx+1),31,colour=gold)
        text(d,255,['A little daylight.','After dark.','Catch the light.'][idx],101,'italic')
    elif t<4:
        u=(t-1.5)/2.5
        text(d,175,'W I N N I E E',40)
        text(d,307,['Sunroom','Nocturne','Tide'][idx],126,'italic',gold)
        mask=Image.new('L',(912,1050)); m=ImageDraw.Draw(mask)
        if idx==0: m.rounded_rectangle((0,0,911,1049),radius=455,fill=255,corners=(True,True,False,False))
        if idx==1: m.ellipse((0,0,911,1049),fill=255)
        if idx==2:
            for j in range(3):
                y=60+int(50*math.sin(u*math.pi*2+j))
                m.rounded_rectangle((j*310,y,j*310+290,y+925),radius=145,fill=255)
        canvas.paste(photo(photos[1],912,1050,1+.24*u,.45+.10*u,.55),(84,455),mask)
        text(d,1625,'B O T A N I C A L     /     R E S I N',30)
    elif t<6:
        u=(t-4)/2
        canvas.paste(photo(photos[2],W,H,1.19-.18*u,.5,.47))
        d.rectangle((0,1450,W,1920),fill=bg+'dc')
        text(d,1550,'Winniee',112,'title');text(d,1660,'D E S I G N    S T U D Y',30,colour=gold)
    else:
        u=(t-6)/2
        text(d,250,'Winniee',154,'title');text(d,385,'T H E    B O T A N I C A L    E D I T',28,colour=gold)
        side=round(865+50*math.sin(u*2))
        canvas.paste(photo(photos[0],side,side,1.22-.20*u,.5,.54),((W-side)//2,965-side//2))
        text(d,1540,title,83,'italic');text(d,1650,'C O N C E P T    R E N D E R',26,colour=gold)
    if frame==218: canvas.save(root/'cover.jpg',quality=94)
    proc.stdin.write(canvas.tobytes())
proc.stdin.close()
if proc.wait(): raise RuntimeError('Video encoding failed')
