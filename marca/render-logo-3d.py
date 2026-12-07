import numpy as np, subprocess, sys
from PIL import Image
from scipy.ndimage import distance_transform_edt as edt, map_coordinates as mc, gaussian_filter as gf

S=12; PAD=14; N=(64+2*PAD)*S   # pixels per unit; texture covers -PAD..64+PAD
def mask(path):
    svg=f'<svg xmlns="http://www.w3.org/2000/svg" width="{N}" height="{N}" viewBox="{-PAD} {-PAD} {64+2*PAD} {64+2*PAD}"><rect x="-99" y="-99" width="999" height="999" fill="#fff"/><path d="{path}" fill="#000"/></svg>'
    png=subprocess.run(['rsvg-convert'],input=svg.encode(),capture_output=True).stdout
    open('/tmp/m.png','wb').write(png)
    a=np.asarray(Image.open('/tmp/m.png').convert('L'))<128
    return gf((edt(~a)-edt(a))/S,1.6)   # >0 outside, in logo units
BOLHA="M10 24H54V46a6 6 0 0 1-6 6H28l-11 8v-8h-1a6 6 0 0 1-6-6Z"
TOLDO="M6 10H58L56 22a4 4 0 0 1-8 0a4 4 0 0 1-8 0a4 4 0 0 1-8 0a4 4 0 0 1-8 0a4 4 0 0 1-8 0a4 4 0 0 1-8 0Z"
dB,dT=mask(BOLHA),mask(TOLDO)

def samp(tex,x,y):
    # x,y logo units (y down). outside -> far
    i=(y+PAD)*S-0.5; j=(x+PAD)*S-0.5
    return mc(tex,[i,j],order=1,mode='nearest')

def ext(d2,z,h,r):
    qx=d2+r; qy=np.abs(z)-h+r
    return np.minimum(np.maximum(qx,qy),0)+np.hypot(np.maximum(qx,0),np.maximum(qy,0))-r

DOTS=[(22,38),(32,38),(42,38)]
def scene(p):
    x,y,z=p
    b=ext(samp(dB,x,y),z,3.0,1.4)
    t=ext(samp(dT,x,y),z-1.6,3.4,1.3)
    dd=np.full_like(x,1e9)
    for cx,cy in DOTS:
        # pill-ish discs standing out of the bubble's front face
        d2=np.hypot(x-cx,y-cy)-3.1
        dd=np.minimum(dd,ext(d2,z-3.0,1.2,0.9))
    d=np.minimum(np.minimum(b,t),dd)
    mat=np.where(d==t,1,np.where(d==dd,2,0))
    return d,mat

def render(W,H,yaw,pitch,out,ss=2):
    w,h=W*ss,H*ss
    # camera
    c=np.array([32.,35.,0.]); dist=150; fov=np.radians(26)
    cy_,sy=np.cos(yaw),np.sin(yaw); cp,sp=np.cos(pitch),np.sin(pitch)
    # camera looks along -Zcam; world z toward viewer, y down in logo -> flip
    def rot(v):  # cam space -> world (x right, y DOWN, z toward viewer)
        x,y,z=v
        y2=y*cp - z*sp; z2=y*sp + z*cp
        x3=x*cy_ + z2*sy; z3=-x*sy + z2*cy_
        return np.array([x3,-y2,z3]) if False else (x3,y2,z3)
    u=(np.arange(w)+.5)/w*2-1; v=(np.arange(h)+.5)/h*2-1
    U,V=np.meshgrid(u*np.tan(fov/2)*w/h, v*np.tan(fov/2))
    dx,dy,dz=rot((U,V,-np.ones_like(U)))
    n=np.sqrt(dx**2+dy**2+dz**2); dx,dy,dz=dx/n,dy/n,dz/n
    ox,oy,oz=rot((0,0,dist)); ox+=c[0]; oy+=c[1]; oz+=c[2]
    ox=np.full_like(dx,ox); oy=np.full_like(dx,oy); oz=np.full_like(dx,oz)
    t=np.full(dx.shape,dist-50.); hit=np.zeros(dx.shape,bool); alive=np.ones(dx.shape,bool)
    for k in range(110):
        idx=np.nonzero(alive)
        if idx[0].size==0: break
        p=(ox[idx]+dx[idx]*t[idx],oy[idx]+dy[idx]*t[idx],oz[idx]+dz[idx]*t[idx])
        d,_=scene(p)
        t[idx]+=d*0.9
        h_=d<0.01; far=t[idx]>dist+60
        hit[idx[0][h_],idx[1][h_]]=True
        alive[idx[0][h_|far],idx[1][h_|far]]=False
        sys.stdout.write(f'\r{k} {idx[0].size}'); sys.stdout.flush()
    print()
    I=np.nonzero(hit)
    P=np.array([ox[I]+dx[I]*t[I],oy[I]+dy[I]*t[I],oz[I]+dz[I]*t[I]])
    D=np.array([dx[I],dy[I],dz[I]])
    e=0.02; base,mat=scene(tuple(P))
    Nm=[]
    for a in range(3):
        q=P.copy(); q[a]+=e; Nm.append(scene(tuple(q))[0]-base)
    Nm=np.array(Nm); Nm/=np.linalg.norm(Nm,axis=0)+1e-9
    # convert to "y up" for lighting convenience: light dirs specified in world (x right, y down, z viewer)
    def nrm(v): v=np.array(v,float); return v/np.linalg.norm(v)
    L1=nrm([-0.55,-0.75,0.55]); L2=nrm([0.9,0.1,0.25]); L3=nrm([0.2,-0.6,-0.8])
    # albedo
    x,y=P[0],P[1]
    stripe=((np.floor((x-8)/8))%2==0)
    yel=np.array([255,198,52])/255; cream=np.array([255,250,238])/255
    pearl=np.array([244,247,253])/255; cyan=np.array([90,209,255])/255
    alb=np.where(mat==1, np.where(stripe,yel[:,None],cream[:,None]), np.where(mat==2,cyan[:,None],pearl[:,None]))**2.2
    # awning side faces slightly darker amber
    side=np.abs(Nm[2])<0.5
    alb=np.where((mat==1)&side, (alb*np.array([0.93,0.80,0.55])[:,None]), alb)
    # AO
    ao=np.ones(base.shape)
    for k,s in enumerate([0.4,0.9,1.6,2.6,4.0]):
        q=P+Nm*s; dq,_=scene(tuple(q)); ao-= (s-np.clip(dq,0,None))/(2**k)*0.35
    ao=np.clip(ao,0.15,1)
    # soft shadow toward L1
    sh=np.ones(base.shape); tt=np.full(base.shape,0.3)
    for k in range(40):
        q=P+Nm*0.05+L1[:,None]*tt; dq,_=scene(tuple(q))
        sh=np.minimum(sh,8*dq/tt); tt+=np.clip(dq,0.15,2.5)
    sh=np.clip(sh,0,1)
    V=-D
    def blinn(L,pw):
        Hh=L[:,None]+V; Hh/=np.linalg.norm(Hh,axis=0); return np.clip((Nm*Hh).sum(0),0,1)**pw
    d1=np.clip((Nm*L1[:,None]).sum(0),0,1); d2=np.clip((Nm*L2[:,None]).sum(0),0,1); d3=np.clip((Nm*L3[:,None]).sum(0),0,1)
    fres=(1-np.clip((Nm*V).sum(0),0,1))**4
    # environment: reflect, sample gradient (top light, bottom navy, cyan horizon on right)
    R=D-2*(D*Nm).sum(0)*Nm
    up=np.clip(-R[1],-1,1)
    env=np.where(up>0, np.array([0.85,0.9,1.0])[:,None]*(0.35+0.65*up), np.array([0.05,0.09,0.2])[:,None]*(1+up*0.5))
    env+= np.array([0.2,0.6,0.9])[:,None]*np.clip(R[0],0,1)**3*0.6
    gloss=np.where(mat==0,0.55,np.where(mat==1,0.4,0.7))
    col = alb*(0.10*ao + 1.25*d1*sh*np.array([1.0,0.95,0.88])[:,None] + 0.55*d2*np.array([0.45,0.75,1.0])[:,None] + 0.30*d3*np.array([0.6,0.7,1.0])[:,None])
    col*= (1.12-0.28*np.clip((P[1]-8)/56,0,1))[None,:]
    col+= (blinn(L1,90)*sh*0.9 + blinn(L2,50)*0.35)*gloss
    col+= env*(0.04+0.5*fres)*gloss*ao
    col=col/(1+col*0.25)
    col=np.clip(col,0,1)**(1/2.2)
    img=np.zeros((h,w,4))
    img[I[0],I[1],:3]=col.T; img[I[0],I[1],3]=1
    im=Image.fromarray((img*255).astype(np.uint8),'RGBA').resize((W,H),Image.LANCZOS)
    im.save(out); print('saved',out)

if __name__=='__main__':
    W=int(sys.argv[1]) if len(sys.argv)>1 else 600
    render(W,W,np.radians(-20),np.radians(9),f'logo3d-{W}.png')
