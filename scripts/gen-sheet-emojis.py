"""Cuts the two emoji sprite sheets in emoji-sheets/ into single transparent PNGs (needs numpy, scipy, pillow).
Packs: pp (Pop, light sheet) and nt (Night, dark sheet). Output: public/emojis/c + mobile_app/assets/emojis/c,
plus scripts/sheet-packs.json which gen-classic-emojis.py merges into the manifest and index files."""
import numpy as np, sys, os, json
from PIL import Image
from scipy import ndimage as ndi
IMG=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','emoji-sheets')+'/'

def bgmask(a,mode):
    mx=a[...,:3].max(2).astype(int); mn=a[...,:3].min(2).astype(int)
    if mode=='light': return ((mx-mn)<26)&(mn>180)
    return mx<48

def components(name,mode,dil,minsz):
    a=np.array(Image.open(IMG+name).convert('RGB'))
    fg=~bgmask(a,mode)
    fg=ndi.binary_opening(fg,iterations=2)
    d=ndi.binary_dilation(fg,iterations=dil)
    lab,n=ndi.label(d)
    boxes=[]
    for i,s in enumerate(ndi.find_objects(lab)):
        h=s[0].stop-s[0].start; w=s[1].stop-s[1].start
        if h>=minsz and w>=minsz: boxes.append([s[0].start,s[1].start,s[0].stop,s[1].stop])
    return a,refine(a,boxes,mode,minsz)

def refine(a,boxes,mode,minsz):
    med=np.median([max(b[2]-b[0],b[3]-b[1]) for b in boxes])
    out=[]
    for b in boxes:
        h,w=b[2]-b[0],b[3]-b[1]
        if max(h,w)>1.35*med:
            sub=a[b[0]:b[2],b[1]:b[3]]
            fg=ndi.binary_opening(~bgmask(sub,mode),iterations=2)
            lab,n=ndi.label(fg)
            for s in ndi.find_objects(lab):
                hh=s[0].stop-s[0].start; ww=s[1].stop-s[1].start
                if max(hh,ww)>=0.5*med: out.append([b[0]+s[0].start,b[1]+s[1].start,b[0]+s[0].stop,b[1]+s[1].stop])
        elif max(h,w)>=0.5*med: out.append(b)
    return out

def order_grid(boxes,per):
    boxes=sorted(boxes,key=lambda b:(b[0]+b[2])/2)
    out=[]
    for i in range(0,len(boxes),per):
        out+=sorted(boxes[i:i+per],key=lambda b:(b[1]+b[3])/2)
    return out,[per]*(len(boxes)//per)

def order(boxes):
    boxes=sorted(boxes,key=lambda b:(b[0]+b[2])/2)
    rows=[];cur=[boxes[0]]
    for b in boxes[1:]:
        cy=(b[0]+b[2])/2; pcy=np.mean([(x[0]+x[2])/2 for x in cur])
        if abs(cy-pcy)<45: cur.append(b)
        else: rows.append(cur);cur=[b]
    rows.append(cur)
    return [b for r in rows for b in sorted(r,key=lambda b:(b[1]+b[3])/2)],[len(r) for r in rows]

def cutout(a,box,mode,pad=8):
    y0,x0,y1,x1=box
    y0=max(0,y0-pad);x0=max(0,x0-pad);y1=min(a.shape[0],y1+pad);x1=min(a.shape[1],x1+pad)
    sub=a[y0:y1,x0:x1]
    bg=bgmask(sub,mode)
    # background = bg-like pixels connected to the crop border
    lab,n=ndi.label(bg)
    border=set(np.unique(np.concatenate([lab[0],lab[-1],lab[:,0],lab[:,-1]])))-{0}
    bgc=np.isin(lab,list(border))
    own=np.zeros(bg.shape,bool)
    oy0,ox0=box[0]-y0,box[1]-x0
    fgsub=ndi.binary_opening(~bg,iterations=2)
    own[max(0,oy0-3):oy0+(box[2]-box[0])+3,max(0,ox0-3):ox0+(box[3]-box[1])+3]=True
    alpha=((~bgc)&own).astype(np.uint8)*255
    alpha=ndi.binary_opening(alpha>0,iterations=1).astype(np.uint8)*255
    # keep only the largest-ish blob group (drop neighbours' fragments)
    l2,n2=ndi.label(alpha>0)
    if n2>1:
        sizes=ndi.sum(alpha>0,l2,range(1,n2+1)); keep=[i+1 for i,s in enumerate(sizes) if s>=0.04*sizes.max()]
        alpha=np.isin(l2,keep).astype(np.uint8)*255
    alpha=Image.fromarray(alpha).filter(__import__('PIL.ImageFilter',fromlist=['x']).GaussianBlur(0.8))
    im=Image.fromarray(sub).convert('RGBA'); im.putalpha(alpha)
    bb=im.getbbox(); im=im.crop(bb)
    s=max(im.size); canvas=Image.new('RGBA',(s,s),(0,0,0,0)); canvas.paste(im,((s-im.width)//2,(s-im.height)//2))
    return canvas.resize((128,128),Image.LANCZOS)


def key(i):  # letters only, the chat token is :xx_key:
    s=''
    i+=1
    while i: i,r=divmod(i-1,26); s=chr(97+r)+s
    return 'e'+s

PACKS=[('pp','Pop','pop.jpg','light',2,12,{51,69,70,78,83}),('nt','Night','night.jpg','dark',3,12,{3,36,43,47,60,64})]
ROOT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..')
outs=[os.path.join(ROOT,'public','emojis','c'),os.path.join(ROOT,'mobile_app','assets','emojis','c')]
for d in outs: os.makedirs(d,exist_ok=True)
manifest=[]
for pid,name,fn,mode,dil,per,drop in PACKS:
    a,boxes=components(fn,mode,dil,28)
    boxes,_=order_grid(boxes,per)
    keys=[]
    for i,b in enumerate(boxes):
        if i in drop: continue
        k=key(len(keys)); im=cutout(a,b,mode)
        for d in outs: im.save(os.path.join(d,f'{pid}_{k}.png'),optimize=True)
        keys.append(k)
    manifest.append({'id':pid,'name':name,'keys':keys})
    print(pid,len(keys))
json.dump(manifest,open(os.path.join(ROOT,'scripts','sheet-packs.json'),'w'))
