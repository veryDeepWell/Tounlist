from PIL import Image, ImageDraw
from math import sin
from random import Random

for i, (sky, horizon, sun, base) in enumerate([
    ('10354b','f2a181','ffebbb','102337'),
    ('4c2850','f59e62','ffdf8a','281b35'),
    ('163449','93d7be','ffedca','0e2634')
]):
    rgb=lambda s: bytes.fromhex(s)
    mix=lambda a,b,k: tuple(round(x+(y-x)*k) for x,y in zip(rgb(a),rgb(b)))
    art=Image.new('RGB',(640,640))
    d=ImageDraw.Draw(art)
    rng=Random(i)
    for y in range(640):
        d.line((0,y,640,y),fill=mix(sky,horizon,min(1,y/400)))
    for _ in range(165):
        d.point((rng.randrange(640),rng.randrange(220)),fill='#'+sun)
    x=[401,230,320][i]
    d.ellipse((x-99,153,x+99,351),fill='#'+sun)
    for layer in range(6):
        offset=rng.random()*10
        for x in range(640):
            y=int(328+layer*52+59*sin(x/118+offset)+22*sin(x/43+offset)+8*sin(x/17)+rng.random()*4)
            d.line((x,y,x,640),fill=mix(horizon,base,0.28+layer*.142))
    for x in range(640):
        for y in range(640):
            grain=rng.randrange(-7,8)
            art.putpixel((x,y),tuple(c+grain for c in art.getpixel((x,y))))
    art.quantize(128).save(f'public/art{i}.png')
for size in [192,512]:
    icon=Image.new('RGB',(512,512),'#142a21')
    d=ImageDraw.Draw(icon)
    for j,h in enumerate([96,198,308,156,244,98]):
        x=106+j*60
        d.rounded_rectangle((x-18,256-h//2,x+18,256+h//2),18,fill='#bbf6cf')
    icon.resize((size,size)).save(f'public/icon-{size}.png')
