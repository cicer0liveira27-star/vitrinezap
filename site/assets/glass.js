/* Vitrinezap · liquid glass (JS puro, sem dependências)
   Ideias portadas do 21st.dev:
   - Liquid Glass Navbar (Nimbus UI / gughigug): física de molas da gota
   - Apple Tahoe Liquid Glass Button (jahed): mapa de borda em feImage + feDisplacementMap
   - Liquid Glass Card (designali-in): feTurbulence como ondulação
   - Animated Shader Background (minhxthanh) e Liquid Metal Hero (chowlol202): água e esfera em WebGL
   - Background Paths (kokonutd): correntes em SVG */
(function(){
  var doc=document, raiz=doc.documentElement, W=window;
  var reduz=W.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  var LG=W.LG={};

  /* ---------- marca (toldo de boia sobre balão) ---------- */
  LG.marca='<svg viewBox="0 0 48 48" aria-hidden="true"><defs><clipPath id="vzc"><path d="M11.5 19.5 A4.5 4.5 0 0 1 16 15 H32 A4.5 4.5 0 0 1 36.5 19.5 V27 a3.125 3.125 0 0 1 -6.25 0 a3.125 3.125 0 0 1 -6.25 0 a3.125 3.125 0 0 1 -6.25 0 a3.125 3.125 0 0 1 -6.25 0 Z"/></clipPath></defs><rect width="48" height="48" rx="11" fill="#0B2B26"/><path d="M13.7 28.56 L10.3 35.73 L17.13 29.06 Z" fill="#E8412F"/><g clip-path="url(#vzc)"><rect x="11.5" y="14.7" width="6.25" height="15.72" fill="#E8412F"/><rect x="17.75" y="14.7" width="6.25" height="15.72" fill="#F3F6F4"/><rect x="24" y="14.7" width="6.25" height="15.72" fill="#E8412F"/><rect x="30.25" y="14.7" width="6.25" height="15.72" fill="#F3F6F4"/></g></svg>';
  LG.zap='<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.1 5.1 0 0 0 1.1 2.7 11.6 11.6 0 0 0 4.5 3.9c1.6.7 2.3.8 3.1.6a2.7 2.7 0 0 0 1.8-1.2 2.2 2.2 0 0 0 .1-1.3c0-.1-.2-.2-.4-.3Z"/></svg>';
  doc.querySelectorAll('[data-marca]').forEach(function(e){e.insertAdjacentHTML('afterbegin',LG.marca)});
  doc.querySelectorAll('[data-icone-zap]').forEach(function(e){e.insertAdjacentHTML('afterbegin',LG.zap)});

  /* ---------- links do WhatsApp ---------- */
  LG.FONE='5581988671017';
  LG.liga=function(base){
    (base||doc).querySelectorAll('[data-zap]').forEach(function(a){
      a.href='https://wa.me/'+LG.FONE+'?text='+encodeURIComponent(a.getAttribute('data-zap'));
      a.target='_blank';a.rel='noopener';
    });
  };

  /* ---------- refração (Chromium: backdrop-filter aceita url()) ---------- */
  var ua=navigator.userAgent;
  var podeRefratar=/Chrome\/|Chromium\/|Edg\//.test(ua)&&!/Firefox\//.test(ua)&&W.CSS&&CSS.supports('backdrop-filter','url(#a)')&&
    !(W.matchMedia&&matchMedia('(prefers-reduced-transparency: reduce)').matches);
  var svgNS='http://www.w3.org/2000/svg', defs=null, nFiltro=0;
  function mapaBorda(w,h,r,bezel){
    var s=.5,cw=Math.max(2,Math.ceil(w*s)),ch=Math.max(2,Math.ceil(h*s));
    var c=doc.createElement('canvas');c.width=cw;c.height=ch;
    var x=c.getContext('2d'),img=x.createImageData(cw,ch),d=img.data,hw=w/2,hh=h/2;
    for(var j=0;j<ch;j++){for(var i=0;i<cw;i++){
      var px=(i+.5)/s-hw,py=(j+.5)/s-hh,ax=Math.abs(px),ay=Math.abs(py);
      var qx=ax-(hw-r),qy=ay-(hh-r);
      var sd=Math.hypot(Math.max(qx,0),Math.max(qy,0))+Math.min(Math.max(qx,qy),0)-r;
      var t=-sd,m=t>0&&t<bezel?Math.pow(1-t/bezel,2):0,nx=0,ny=0;
      if(m){
        if(qx>0&&qy>0){var l=Math.hypot(qx,qy)||1;nx=qx/l;ny=qy/l}else if(qx>qy){nx=1}else{ny=1}
        nx*=px<0?-1:1;ny*=py<0?-1:1;
      }
      var k=(j*cw+i)*4;
      // invertido: a borda puxa a imagem de dentro, como uma lente
      d[k]=128-nx*m*127;d[k+1]=128-ny*m*127;d[k+2]=128;d[k+3]=255;
    }}
    x.putImageData(img,0,0);return c.toDataURL();
  }
  function montaFiltro(el){
    var w=el.offsetWidth,h=el.offsetHeight;if(!w||!h)return;
    var chave=w+'x'+h;if(el._lgChave===chave)return;el._lgChave=chave;
    var cs=getComputedStyle(el),r=Math.min(parseFloat(cs.borderTopLeftRadius)||0,w/2,h/2);
    var bezel=Math.min(+el.getAttribute('data-refrata')||Math.min(28,h*.45),w/2,h/2);
    var escala=Math.round(Math.min(46,bezel*1.4));
    if(!defs){var svg=doc.createElementNS(svgNS,'svg');svg.setAttribute('width','0');svg.setAttribute('height','0');svg.setAttribute('aria-hidden','true');svg.style.position='absolute';defs=doc.createElementNS(svgNS,'defs');svg.appendChild(defs);doc.body.appendChild(svg)}
    var id=el._lgId||(el._lgId='lgf'+(++nFiltro)),f=doc.getElementById(id);
    if(f)f.remove();
    defs.insertAdjacentHTML('beforeend',
      '<filter xmlns="'+svgNS+'" id="'+id+'" filterUnits="userSpaceOnUse" x="0" y="0" width="'+w+'" height="'+h+'" color-interpolation-filters="sRGB">'+
      '<feTurbulence type="fractalNoise" baseFrequency=".011 .017" numOctaves="2" seed="4" result="ruido"/>'+
      '<feDisplacementMap in="SourceGraphic" in2="ruido" scale="6" xChannelSelector="R" yChannelSelector="G" result="ondas"/>'+
      '<feImage href="'+mapaBorda(w,h,r,bezel)+'" x="0" y="0" width="'+w+'" height="'+h+'" preserveAspectRatio="none" result="mapa"/>'+
      '<feDisplacementMap in="ondas" in2="mapa" scale="'+escala+'" xChannelSelector="R" yChannelSelector="G"/>'+
      '</filter>');
    el.style.setProperty('--lg-filtro','url(#'+id+')');
  }
  LG.refrata=function(base){
    if(!podeRefratar)return;
    raiz.classList.add('refrata');
    var els=(base||doc).querySelectorAll('[data-refrata]');
    els.forEach(montaFiltro);
    if(W.ResizeObserver){
      LG._ro=LG._ro||new ResizeObserver(function(es){es.forEach(function(e){clearTimeout(e.target._lgT);e.target._lgT=setTimeout(function(){montaFiltro(e.target)},120)})});
      els.forEach(function(e){LG._ro.observe(e)});
    }
  };

  /* ---------- menisco nos botões ---------- */
  doc.querySelectorAll('.lg-btn').forEach(function(b){if(!b.querySelector('.menisco'))b.insertAdjacentHTML('afterbegin','<i class="menisco" aria-hidden="true"></i>')});
  function poe(e){var b=e.target.closest&&e.target.closest('.lg-btn');if(!b)return;var r=b.getBoundingClientRect();
    b.style.setProperty('--mx',((e.clientX-r.left)/r.width*100).toFixed(1)+'%');
    b.style.setProperty('--my',Math.max(0,(e.clientY-r.top)/r.height*100-30).toFixed(1)+'%');}
  doc.addEventListener('pointermove',poe,{passive:true});
  doc.addEventListener('pointerdown',function(e){poe(e);var b=e.target.closest&&e.target.closest('.lg-btn');if(b){b.classList.add('toque');setTimeout(function(){b.classList.remove('toque')},220)}},{passive:true});
  LG.menisco=function(base){(base||doc).querySelectorAll('.lg-btn').forEach(function(b){if(!b.querySelector('.menisco'))b.insertAdjacentHTML('afterbegin','<i class="menisco" aria-hidden="true"></i>')})};

  /* ---------- gota d'água entre itens ---------- */
  LG.gota=function(trilho,itens,inicial){
    var g=doc.createElement('span');g.className='gota';g.setAttribute('aria-hidden','true');trilho.insertBefore(g,trilho.firstChild);
    var a={x:0,v:0},b={x:0,v:0},sy={s:1,v:0},alvo={x:0,w:60,h:44,y:0},w=60,lead=0,atraso=0,mov=false,pronto=false,raf=0,ult=0,sats=[],atual=-1;
    function mede(i){var el=itens[i];if(!el)return;alvo.w=el.offsetWidth;alvo.h=el.offsetHeight;alvo.y=el.offsetTop;
      var nx=el.offsetLeft+el.offsetWidth/2;
      if(!pronto){a.x=b.x=nx;w=alvo.w;pronto=true}
      else if(Math.abs(nx-alvo.x)>.5){
        lead=Math.abs(nx-a.x)<=Math.abs(nx-b.x)?0:1;atraso=performance.now()+70;mov=true;
        var dist=Math.abs(nx-alvo.x);
        if(!reduz&&dist>alvo.w*1.3){for(var k=0;k<2;k++){var t=.35+k*.3;sats.push({x:alvo.x+(nx-alvo.x)*t*.4,y:alvo.h/2+(Math.random()-.5)*8,vx:0,vy:(Math.random()-.5)*40,r:5+Math.random()*2,k:60+Math.random()*70,el:null})}}
      }
      alvo.x=nx;g.style.height=alvo.h+'px';g.style.top=alvo.y+'px';g.classList.add('viva');roda();}
    function desenha(){
      var sep=Math.abs(a.x-b.x),fino=Math.min(sep/(alvo.w||1),1);
      g.style.width=(sep+w)+'px';
      g.style.transform='translateX('+(Math.min(a.x,b.x)-w/2).toFixed(2)+'px) scaleY('+(sy.s*(1-.22*fino)).toFixed(3)+')';
      sats.forEach(function(d){if(!d.el){d.el=doc.createElement('span');d.el.className='gota-sat';trilho.appendChild(d.el)}
        d.el.style.width=d.el.style.height=(d.r*2).toFixed(1)+'px';
        d.el.style.transform='translate('+(d.x-d.r).toFixed(1)+'px,'+(alvo.y+d.y-d.r).toFixed(1)+'px)'});
    }
    function passo(dt,agora){
      var quieto=true;w+=(alvo.w-w)*Math.min(1,dt*12);
      if(reduz){a.x=b.x=alvo.x;w=alvo.w;sy.s=1;sats.forEach(function(d){d.el&&d.el.remove()});sats=[];mov=false;return}
      [a,b].forEach(function(B,i){var ld=i===lead,k=ld?210:72,c=ld?25:13,f=!ld&&agora<atraso?.08:1;
        B.v+=(k*(alvo.x-B.x)-c*B.v)*dt*f;B.x+=B.v*dt;
        if(Math.abs(alvo.x-B.x)>.3||Math.abs(B.v)>3)quieto=false;});
      var L=lead?b:a,syA=1-.2*Math.min(Math.abs(L.v)/1500,1);
      sy.v+=(280*(syA-sy.s)-9*sy.v)*dt;sy.s+=sy.v*dt;
      if(Math.abs(sy.s-1)>.002||Math.abs(sy.v)>.02)quieto=false;
      sats=sats.filter(function(d){d.vx+=(d.k*(alvo.x-d.x)-9*d.vx)*dt;d.vy+=(90*(alvo.h/2-d.y)-7*d.vy)*dt;d.x+=d.vx*dt;d.y+=d.vy*dt;
        if(Math.abs(alvo.x-d.x)<alvo.w*.4)d.r-=dt*24;
        if(d.r<=.6){d.el&&d.el.remove();return false}return true});
      if(sats.length)quieto=false;
      if(quieto)mov=false;
    }
    function roda(){if(raf)return;ult=performance.now();
      var tick=function(t){var dt=Math.min((t-ult)/1000,1/30);ult=t;passo(dt,t);desenha();
        if(mov||sats.length||Math.abs(w-alvo.w)>.5)raf=requestAnimationFrame(tick);else raf=0};
      raf=requestAnimationFrame(tick);}
    var api={ir:function(i){if(i<0){g.classList.remove('viva');pronto=false;atual=-1;return}if(i===atual&&pronto)return;atual=i;mede(i)},
      medir:function(){if(atual<0)return;pronto=false;mede(atual)},atual:function(){return atual}};
    if(W.ResizeObserver)new ResizeObserver(function(){api.medir()}).observe(trilho);
    api.ir(inicial||0);
    if(doc.fonts&&doc.fonts.ready)doc.fonts.ready.then(api.medir);
    return api;
  };

  /* ---------- água em WebGL (fallback: CSS em .agua) ---------- */
  var FRAG='precision mediump float;uniform vec2 R;uniform float T;uniform vec3 B;'+
    'float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}'+
    'float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+1.),f.x),f.y);}'+
    'float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*n(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return s;}'+
    'void main(){vec2 P=gl_FragCoord.xy;float S=min(R.x,R.y)*.9+120.;float t=T*.035;'+
    'vec2 d=(P-B.xy)/B.z;float g=atan(d.y,d.x);float r=length(d)*(1.+.03*sin(g*3.+T*.45)+.022*sin(g*5.-T*.37));'+
    'float m=smoothstep(1.,.97,r);float z=sqrt(max(0.,1.-r*r));vec3 N=normalize(vec3(d,z+.001));'+
    /* a esfera é uma lente: amplia e entorta a água que está atrás */
    'vec2 p=(P-m*(d*B.z*.45*(1.-z)))/S;'+
    'vec2 q=vec2(fb(p*1.6+t),fb(p*1.6+vec2(5.2,1.3)-t));float f=fb(p*2.1+q*1.9+vec2(t*.6,-t));'+
    'float li=pow(1.-abs(sin(f*13.+T*.12)),12.);'+
    'float a=smoothstep(.38,.9,f)*.11+li*(.05+m*.05);'+
    'float fr=pow(1.-z,3.);a+=m*(.015+.13*fr);'+
    'float sp=pow(max(dot(N,normalize(vec3(-.45,.6,.75))),0.),48.);'+
    'float gl=exp(-dot(d-vec2(.6,-.58),d-vec2(.6,-.58))*80.)*m;'+
    'vec3 c=mix(vec3(.953,.965,.957),vec3(.043,.169,.149),clamp(a,0.,1.));'+
    'c=mix(c,vec3(1.),m*(sp*.9+.25*smoothstep(.55,.0,length(d-vec2(-.35,.4)))*z));c=mix(c,vec3(.91,.255,.184),gl*.75);gl_FragColor=vec4(c,1.);}';
  LG.agua=function(box){
    var cv=doc.createElement('canvas');cv.setAttribute('aria-hidden','true');box.appendChild(cv);
    var gl=cv.getContext('webgl',{antialias:false,alpha:false,preserveDrawingBuffer:false,powerPreference:'low-power'});
    if(!gl)return;
    function sh(t,s){var o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);return gl.getShaderParameter(o,gl.COMPILE_STATUS)?o:null}
    var vs=sh(gl.VERTEX_SHADER,'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'),fs=sh(gl.FRAGMENT_SHADER,FRAG);
    if(!vs||!fs)return;
    var pr=gl.createProgram();gl.attachShader(pr,vs);gl.attachShader(pr,fs);gl.linkProgram(pr);
    if(!gl.getProgramParameter(pr,gl.LINK_STATUS))return;
    gl.useProgram(pr);gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
    var la=gl.getAttribLocation(pr,'a');gl.enableVertexAttribArray(la);gl.vertexAttribPointer(la,2,gl.FLOAT,false,0,0);
    var uR=gl.getUniformLocation(pr,'R'),uT=gl.getUniformLocation(pr,'T'),uB=gl.getUniformLocation(pr,'B');
    var esc=.5,ancora=box.getAttribute('data-esfera')?doc.querySelector(box.getAttribute('data-esfera')):null,
      ex=+(box.getAttribute('data-esfera-x')||.75),ey=+(box.getAttribute('data-esfera-y')||.35),er=+(box.getAttribute('data-esfera-r')||.42);
    var bx=0,by=0,br=0,vis=true,raf=0,t0=performance.now(),ult=0;
    function tam(){var w=box.clientWidth,h=box.clientHeight;cv.width=Math.max(1,Math.round(w*esc));cv.height=Math.max(1,Math.round(h*esc));
      gl.viewport(0,0,cv.width,cv.height);
      var R0=box.getBoundingClientRect(),A=ancora?ancora.getBoundingClientRect():R0;
      bx=(A.left-R0.left+A.width*ex)*esc;by=(R0.bottom-(A.top+A.height*ey))*esc;br=Math.min(A.width*er,260)*esc;
      if(reduz||!raf)quadro(performance.now());}
    function quadro(t){gl.uniform2f(uR,cv.width,cv.height);gl.uniform1f(uT,reduz?12:(t-t0)/1000);gl.uniform3f(uB,bx,by,br);gl.drawArrays(gl.TRIANGLES,0,3)}
    function loop(t){raf=0;if(!vis||reduz)return;if(t-ult>=32){ult=t;quadro(t)}raf=requestAnimationFrame(loop)}
    function liga(){if(!raf&&vis&&!reduz)raf=requestAnimationFrame(loop)}
    tam();box.classList.add('gl');
    if(W.ResizeObserver)new ResizeObserver(tam).observe(box);
    if(W.IntersectionObserver)new IntersectionObserver(function(e){vis=e[0].isIntersecting;liga()}).observe(box);
    doc.addEventListener('visibilitychange',function(){vis=doc.visibilityState==='visible';liga()});
    cv.addEventListener('webglcontextlost',function(e){e.preventDefault();cancelAnimationFrame(raf);box.classList.remove('gl')});
    if(doc.fonts&&doc.fonts.ready)doc.fonts.ready.then(tam);
    liga();
  };

  /* ---------- correntes (Background Paths) ---------- */
  LG.correntes=function(svg,n){
    n=n||14;var out='';
    for(var i=0;i<n;i++){var o=i*14-90,y=60+i*22;
      var d='M'+(-380+o)+' '+(-189+y)+'C'+(-380+o)+' '+(-189+y)+' '+(-312+o)+' '+(216+y*.6)+' '+(152+o)+' '+(343+y*.2)+'C'+(616+o)+' '+(470-y*.2)+' '+(684+o)+' '+(875-y*.4)+' '+(684+o)+' '+(875-y*.4);
      out+='<path d="'+d+'" style="--c:1400;--d:'+(22+i*1.7).toFixed(1)+'s" stroke-width="'+(0.5+i*.05).toFixed(2)+'" stroke-opacity="'+(0.08+i*.016).toFixed(3)+'"/>';}
    svg.setAttribute('viewBox','0 0 696 316');svg.setAttribute('preserveAspectRatio','xMidYMid slice');svg.setAttribute('aria-hidden','true');
    svg.innerHTML=out;
    if(W.IntersectionObserver)new IntersectionObserver(function(e){svg.style.animationPlayState='';svg.querySelectorAll('path').forEach(function(p){p.style.animationPlayState=e[0].isIntersecting?'running':'paused'})}).observe(svg);
  };

  /* ---------- iframes só quando aparecem ---------- */
  LG.iframes=function(base){
    var fs=[].slice.call((base||doc).querySelectorAll('iframe[data-src]'));
    function carrega(f){if(f.src)return;f.addEventListener('load',function(){f.classList.add('carregou')},{once:true});f.src=f.getAttribute('data-src')}
    if(!W.IntersectionObserver){fs.forEach(carrega);return}
    var io=LG._io||(LG._io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){carrega(e.target);io.unobserve(e.target)}})},{rootMargin:'200px 300px'}));
    fs.forEach(function(f){
      if(f.hasAttribute('data-capa')){ // capa: depois do load, para não disputar banda
        var vai=function(){W.requestIdleCallback?requestIdleCallback(function(){carrega(f)},{timeout:800}):setTimeout(function(){carrega(f)},300)};
        doc.readyState==='complete'?vai():W.addEventListener('load',vai,{once:true});
      }else io.observe(f);
    });
  };

  /* ---------- tira as classes de entrada depois que acabam (o vidro volta a refratar) ---------- */
  doc.addEventListener('animationend',function(e){var c=e.target.classList;if(c&&(c.contains('entra')||c.contains('entra-pop'))&&e.animationName!=='corre'){c.remove('entra','entra-pop');e.target.style.removeProperty('--a')}});
})();
