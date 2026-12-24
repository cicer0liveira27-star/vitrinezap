import base64,pathlib,math,random
from playwright.sync_api import sync_playwright
# Gera as ilustrações dos e-mails. Antes: npm i @fontsource/sora nesta pasta (fora do Git) e pip install playwright pillow.
W=pathlib.Path(__file__).resolve().parent; O=W.parent/'site/assets/email'; O.mkdir(exist_ok=True)
def f(w): return base64.b64encode((W/f'node_modules/@fontsource/sora/files/sora-latin-{w}-normal.woff2').read_bytes()).decode()
css=''.join(f"@font-face{{font-family:Sora;font-weight:{w};src:url(data:font/woff2;base64,{f(w)})}}" for w in(600,700))
R1,R2,B1,B2='#F2604F','#D63424','#FFFFFF','#DCE5E1'
defs=f'''<defs>
<linearGradient id="r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F4695A"/><stop offset=".55" stop-color="#E8412F"/><stop offset="1" stop-color="#C9301F"/></linearGradient>
<linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".6" stop-color="#F3F6F4"/><stop offset="1" stop-color="#CFDAD5"/></linearGradient>
<linearGradient id="tela" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F8FBF9"/><stop offset="1" stop-color="#E3ECE8"/></linearGradient>
<linearGradient id="corpo" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2F6156"/><stop offset=".5" stop-color="#0E332D"/><stop offset="1" stop-color="#051512"/></linearGradient>
<filter id="s" x="-40%" y="-40%" width="180%" height="190%"><feDropShadow dx="0" dy="14" stdDeviation="14" flood-color="#020c0a" flood-opacity=".5"/></filter>
<filter id="s2" x="-40%" y="-40%" width="180%" height="190%"><feDropShadow dx="0" dy="6" stdDeviation="5" flood-color="#0B2B26" flood-opacity=".28"/></filter></defs>'''
def toldo(x,y,w,n,h,raio=0):
    p=w/n; s=''
    for i in range(n):
        c='r' if i%2==0 else 'b'; a=x+i*p
        s+=f'<path d="M{a} {y}h{p+.4}v{h}a{p/2} {p/2} 0 0 1 {-p} 0Z" fill="url(#{c})"/>'
    s+=f'<rect x="{x}" y="{y}" width="{w}" height="{h*.16}" fill="#fff" opacity=".22"/>'
    return s
def txt(x,y,t,s,c='#0B2B26',w=700,a='start'): return f'<text x="{x}" y="{y}" font-family="Sora" font-weight="{w}" font-size="{s}" fill="{c}" text-anchor="{a}" letter-spacing="-.03em">{t}</text>'
camisa='M-30-26-12-34a14 9 0 0 0 24 0L30-26 44-4 28 6 24 0V34H-24V0L-28 6-44-4Z'
vestido='M-15-36-7-36a8 9 0 0 0 14 0h8L12-8 32 36H-32L-12-8Z'
bolsa='M-28-10H28L34 34H-34ZM-14-10a14 18 0 0 1 28 0h-6a8 12 0 0 0-16 0Z'
def item(x,y,cor,forma): return f'<g><rect x="{x}" y="{y}" width="126" height="118" rx="20" fill="#fff"/><path transform="translate({x+63} {y+58}) scale(1.02)" d="{forma}" fill="{cor}"/></g>'
def fone(x,y,w,h,dentro):
    return f'<g filter="url(#s)"><rect x="{x}" y="{y}" width="{w}" height="{h}" rx="46" fill="url(#corpo)"/></g><rect x="{x+11}" y="{y+11}" width="{w-22}" height="{h-22}" rx="36" fill="url(#tela)"/>'+dentro
# 1. pagamento aprovado
d='<clipPath id="k"><rect x="201" y="41" width="298" height="600" rx="36"/></clipPath><g clip-path="url(#k)">'+toldo(201,41,298,6,92)+'</g>'
d+=txt(350,214,'aberta',30,'#0B2B26',700,'middle')+'<circle cx="286" cy="204" r="7" fill="#2FA36B"/>'
d+=item(219,240,'#E8412F',vestido)+item(355,240,'#123B34',camisa)+item(355,368,'#F0A396',camisa)
pago=defs+'<ellipse cx="350" cy="486" rx="250" ry="20" fill="#020c0a" opacity=".0"/>'+fone(190,30,320,620,d)
pago+='<g filter="url(#s)" transform="rotate(-4 170 420)"><rect x="24" y="376" width="290" height="104" rx="30" fill="#fff"/></g><g transform="rotate(-4 170 420)"><circle cx="78" cy="428" r="30" fill="#0B2B26"/><path d="M64 429l10 11 19-22" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>'+txt(122,421,'Pagamento',25)+txt(122,453,'aprovado',25,'#C9301F')+'</g>'
pago+='<g filter="url(#s)" transform="rotate(5 560 190)"><path d="M454 146h196a28 28 0 0 1 28 28v36a28 28 0 0 1-28 28H500l-32 30 4-30h-18a28 28 0 0 1-28-28v-36a28 28 0 0 1 28-28Z" fill="url(#r)"/></g><g transform="rotate(5 560 190)">'+txt(552,202,'Oba! 🎉',30,'#fff',700,'middle')+'</g>'
# 2. cobranca: recibo saindo do toldo
random.seed(3)
zig=''.join(f'l14 {18 if i%2==0 else -18}' for i in range(20))
cob=defs+f'<g filter="url(#s)"><path d="M210 90h280V440{"".join("l-14 "+("16" if i%2==0 else "-16") for i in range(20))}Z" fill="url(#tela)"/></g>'
cob+='<g filter="url(#s)">'+toldo(150,30,400,8,92)+'</g>'
cob+=txt(350,208,'fatura',24,'#0B2B26',600,'middle')
cob+='<path d="M240 232H460" stroke="#B9C9C3" stroke-width="3" stroke-dasharray="3 9" stroke-linecap="round"/>'
for i,(a,b) in enumerate([(120,54),(92,42),(138,60)]): cob+=f'<rect x="242" y="{256+i*32}" width="{a}" height="13" rx="6.5" fill="#C6D4CE"/><rect x="{458-b}" y="{256+i*32}" width="{b}" height="13" rx="6.5" fill="#8FABA1"/>'
cob+='<path d="M240 356H460" stroke="#B9C9C3" stroke-width="3" stroke-dasharray="3 9" stroke-linecap="round"/><rect x="242" y="376" width="216" height="46" rx="23" fill="url(#r)"/>'+txt(350,407,'pagar',24,'#fff',700,'middle')
cob+='<g filter="url(#s)" transform="rotate(8 560 270)"><rect x="484" y="196" width="150" height="152" rx="30" fill="#fff"/></g><g transform="rotate(8 560 270)"><path d="M484 226a30 30 0 0 1 30-30h90a30 30 0 0 1 30 30v14H484Z" fill="url(#r)"/><circle cx="522" cy="196" r="7" fill="#0B2B26"/><circle cx="596" cy="196" r="7" fill="#0B2B26"/><path d="M530 292l22 22 40-46" fill="none" stroke="#0B2B26" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/></g>'
cob+='<g filter="url(#s)" transform="rotate(-9 140 300)"><rect x="56" y="240" width="186" height="118" rx="24" fill="url(#corpo)"/></g><g transform="rotate(-9 140 300)"><rect x="56" y="268" width="186" height="22" fill="#F3F6F4" opacity=".9"/><rect x="78" y="316" width="70" height="12" rx="6" fill="#7FA79B"/><circle cx="196" cy="322" r="15" fill="#E8412F"/><circle cx="214" cy="322" r="15" fill="#fff" opacity=".85"/></g>'
# 3. promocao: etiqueta pendurada
pro=defs+'<g filter="url(#s)">'+toldo(120,30,460,8,96)+'</g>'
pro+='<path d="M350 146C350 176 340 186 344 214" stroke="#F3F6F4" stroke-width="6" fill="none" stroke-linecap="round"/>'
pro+='<g transform="rotate(-7 350 330)"><g filter="url(#s)"><path d="M322 196h56a30 30 0 0 1 22 10l66 70a30 30 0 0 1 8 20v128a34 34 0 0 1-34 34H260a34 34 0 0 1-34-34V296a30 30 0 0 1 8-20l66-70a30 30 0 0 1 22-10Z" fill="url(#r)"/></g><circle cx="350" cy="232" r="15" fill="#0B2B26"/><circle cx="350" cy="232" r="22" fill="none" stroke="#fff" stroke-width="5"/>'+txt(350,388,'%',138,'#fff',700,'middle')+'</g>'
for x,y,c,r in[(110,230,'#E8412F',10),(150,330,'#fff',7),(96,410,'#7FA79B',11),(590,230,'#fff',8),(620,330,'#E8412F',12),(560,420,'#7FA79B',8),(186,250,'#7FA79B',6),(530,300,'#F0A396',7)]: pro+=f'<circle cx="{x}" cy="{y}" r="{r}" fill="{c}"/>'
for x,y,c,a in[(80,310,'#F0A396',30),(170,430,'#E8412F',-25),(640,410,'#fff',40),(560,190,'#E8412F',-35)]: pro+=f'<rect x="{x}" y="{y}" width="30" height="12" rx="6" fill="{c}" transform="rotate({a} {x} {y})"/>'
# 4. entrega: loja no celular com o aviso de site no ar
ent=defs+fone(190,30,320,620,d)
ent+='<g filter="url(#s)" transform="rotate(-4 170 420)"><rect x="24" y="376" width="270" height="104" rx="30" fill="#fff"/></g><g transform="rotate(-4 170 420)"><circle cx="78" cy="428" r="30" fill="#2FA36B"/><path d="M64 429l10 11 19-22" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>'+txt(122,421,'Seu site',25)+txt(122,453,'no ar',25,'#C9301F')+'</g>'
ent+='<g filter="url(#s)" transform="rotate(5 560 190)"><path d="M454 146h196a28 28 0 0 1 28 28v36a28 28 0 0 1-28 28H500l-32 30 4-30h-18a28 28 0 0 1-28-28v-36a28 28 0 0 1 28-28Z" fill="url(#r)"/></g><g transform="rotate(5 560 190)">'+txt(552,202,'É seu!',30,'#fff',700,'middle')+'</g>'
# toldo de topo e logo
top=defs+toldo(0,0,1200,16,58)
mark=((W.parent/'site/assets/marca.svg').read_text())
logo=f'<svg x="0" y="0" width="96" height="96" viewBox="0 0 48 48">{mark[mark.index(">")+1:mark.rindex("</svg>")]}</svg>'+txt(114,65,'vitrinezap',52)
A=[('pago',700,500,pago),('cobranca',700,480,cob),('promo',700,480,pro),('entrega',700,500,ent),('logo',372,96,logo)]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    for n,w,h,s in A:
        g=b.new_page(viewport={'width':w,'height':h}); g.set_content(f'<style>{css}*{{margin:0}}svg{{display:block}}</style><svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">{s}</svg>'); g.evaluate('document.fonts.ready'); g.wait_for_timeout(300)
        g.screenshot(path=str(W/f'{n}.png'),omit_background=True)
from PIL import Image
for n,*_ in A:
    im=Image.open(W/f'{n}.png').convert('RGBA'); im.save(O/f'{n}.png')
    print(n,im.size,(O/f'{n}.png').stat().st_size)
