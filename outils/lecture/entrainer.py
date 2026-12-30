import glob,random,numpy as np,json,base64,io
from PIL import Image,ImageDraw,ImageFont,ImageFilter
from sklearn.neural_network import MLPClassifier
from multiprocessing import Pool
H,W=16,24
F=glob.glob('fonts/*.ttf')
NEG=['A','B','M','S','X','W','V','E','K','TX','EN','ON','OK','IT','UN','▲','?','!','%','€','£','$','x','ab','ro','LI','to','im','es','ll','RD','ST','ND','OD','EV',':','·','—','+','&','#','@','G','C']
def prep(sig,box):
    # même calcul que dans lecture.js : boîte -> hauteur 16, largeur proportionnelle centrée dans 24
    x0,y0,x1,y1=box; h=y1-y0; w=x1-x0; s=H/h; tw=min(W,w*s); out=np.zeros((H,W),np.float32)
    off=(W-tw)/2; ys=(np.arange(H)+.5)/H*h+y0-.5; xs=(np.arange(W)+.5-off)/tw*w+x0-.5
    ok=(np.arange(W)+.5>=off)&(np.arange(W)+.5<=W-off)
    P=np.pad(sig,2); yy=np.clip(ys+2,0,P.shape[0]-1.001); xx=np.clip(xs+2,0,P.shape[1]-1.001)
    a=yy.astype(int);b=xx.astype(int);fy=(yy-a)[:,None];fx=(xx-b)[None]
    g=(P[a][:,b]*(1-fy)+P[a+1][:,b]*fy)*(1-fx)+(P[a][:,b+1]*(1-fy)+P[a+1][:,b+1]*fy)*fx
    out[:,ok]=g[:,ok]; m=out.max(); return out/m if m>0 else out
def video(im,h,r):
    # petit texte coloré dans une vidéo compressée (YouTube) : la couleur y est deux fois moins fine que la lumière
    fd=[r.randint(0,60)]*3; tx=(r.randint(95,235),r.randint(10,60),r.randint(10,55)) if r.random()<.65 else (235,232,220)
    if r.random()<.25: fd,tx=[r.randint(150,215),r.randint(135,205),r.randint(40,95)],(250,246,225)
    k=1 if h<15 else r.uniform(8,14)/h
    a=np.asarray(im.resize((max(4,round(im.width*k)),max(4,round(im.height*k))),Image.LANCZOS),np.float32)[...,None]/255; h*=k
    c=Image.fromarray(np.clip(np.array(fd)*(1-a)+np.array(tx)*a,0,255).astype(np.uint8))
    for _ in range(r.choice([1,1,2])):
        b=io.BytesIO(); c.save(b,'JPEG',quality=r.randint(30,85),subsampling=2); c=Image.open(b).convert('RGB')
    if r.random()<.6:
        k=r.uniform(.85,1.7); h*=k; c=c.resize((max(4,round(c.width*k)),max(4,round(c.height*k))),r.choice([Image.BICUBIC,Image.BILINEAR]))
    d=np.abs(np.asarray(c,np.float32)-np.array(fd)).max(2)
    return Image.fromarray(np.clip(d/max(1,d.max())*255,0,255).astype(np.uint8)),h
def one(seed):
    r=random.Random(seed); 
    while 1:
        neg=r.random()<.2; y=37 if neg else r.randrange(37)
        t=str(y) if not neg else (r.choice(NEG) if r.random()<.75 else str(r.randrange(37,1000)))
        f=ImageFont.truetype(r.choice(F),int(64)); im=Image.new('L',(220,120)); d=ImageDraw.Draw(im); d.text((30,15),t,255,font=f)
        bb=im.getbbox()
        if not bb: continue
        im=im.crop((bb[0]-20,bb[1]-20,bb[2]+20,bb[3]+20))
        h=r.choice([6,7,8,9,10,12,14,18,22,28]) if r.random()<.8 else r.uniform(6,30); s=h/(bb[3]-bb[1])
        dx,dy=r.random(),r.random(); nw,nh=int(im.width*s)+2,int(im.height*s)+2
        im=im.transform((nw,nh),Image.AFFINE,(1/s,0,-dx/s,0,1/s,-dy/s),Image.BICUBIC) if s>.9 else im.resize((max(3,round(im.width*s*r.uniform(.93,1.07))),max(3,round(im.height*s))),Image.LANCZOS,box=(dx/s*.5,dy/s*.5,im.width,im.height))
        if r.random()<.45:
            im,h=video(im,h,r)
        if r.random()<.35: im=im.filter(ImageFilter.GaussianBlur(r.uniform(.2,.06*h+.2)))
        if r.random()<.5:
            b=io.BytesIO(); im.save(b,'JPEG',quality=r.randint(25,95)); im=Image.open(b)
        if h<13 and r.random()<.5:
            k=r.uniform(1.2,2.6); h*=k; im=im.resize((max(3,round(im.width*k)),max(3,round(im.height*k))),r.choice([Image.BICUBIC,Image.BILINEAR,Image.LANCZOS]))
        a=np.asarray(im,np.float32)/255; a=a+np.random.RandomState(seed%2**31).normal(0,r.uniform(0,.06),a.shape)
        a=np.clip((a-.1)/.9,0,1); th=r.uniform(.3,.5)*a.max(); m=a>th
        if not m.any(): continue
        ys=np.where(m.any(1))[0]; xs=np.where(m.any(0))[0]; j=lambda:r.choice([0,0,0,-1,1])*max(1,round(h/16)) if h>=9 else 0
        bx=(xs[0]+j(),ys[0]+j(),xs[-1]+1+j(),ys[-1]+1+j())
        if bx[3]-bx[1]<4 or bx[2]-bx[0]<1: continue
        return prep(a,bx).ravel(),y
if __name__=='__main__':
    N=170000
    with Pool() as p: R=p.map(one,range(N),chunksize=500)
    X=np.array([a for a,_ in R],np.float32);Y=np.array([b for _,b in R]); k=N-8000
    m=MLPClassifier((192,64),batch_size=256,learning_rate_init=1.5e-3,alpha=2e-5,max_iter=20,early_stopping=False,verbose=False,tol=0,random_state=1)
    m.fit(X[:k],Y[:k]); P=m.predict(X[k:]); num=Y[k:]<37; print('nombres',(P==Y[k:])[num].mean(),'autres',(P==Y[k:])[~num].mean())
    L=[]
    for w,b in zip(m.coefs_,m.intercepts_):
        s=np.abs(w).max()/127; L.append([w.shape[0],w.shape[1],float(s),base64.b64encode(np.round(w/s).astype(np.int8).tobytes()).decode(),[round(float(v),4) for v in b]])
    json.dump(L,open('model.json','w'),separators=(',',':'))
