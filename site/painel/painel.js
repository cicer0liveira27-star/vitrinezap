// Painel da dona da loja. Usado por /painel/ (todas as lojas) e por páginas com o visual de um cliente, como /eje-painel/.
// A página do cliente define antes window.PAINEL = { loja, site, porta(miolo), dobra, aoAbrir() }. Sem isso, vale o padrão da Vitrinezap.
(function(){
var C=window.PAINEL||{};
var API=/vercel\.app$|^(www\.)?vitrinezaphub\.com\.br$/.test(location.hostname)?'/api':'https://vitrinezap-lojas-api.onrender.com/api';
var $=function(s,r){return (r||document).querySelector(s)};
var esc=function(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
var sessao=null;try{sessao=JSON.parse(localStorage.getItem('vz-sessao')||'null')}catch(e){}
if(C.loja&&sessao&&sessao.a!==C.loja)sessao=null; // no painel de um cliente só vale a sessão dele
var D=null,abertas=[];

function chama(cam,metodo,dados){
  return fetch(API+cam,{method:metodo,headers:Object.assign({'Content-Type':'application/json'},sessao?{Authorization:'Bearer '+sessao.token}:{}),body:dados?JSON.stringify(dados):undefined})
    .then(function(r){return r.json().catch(function(){return {}}).then(function(j){if(r.status===401&&sessao&&cam!=='/senha/'){sair();throw new Error('Sua sessão expirou. Entre de novo.')}if(!r.ok)throw new Error(j.erro||'Algo deu errado. Tente de novo.');return j})});
}
function guarda(j){sessao={token:j.token,a:j.a};try{localStorage.setItem('vz-sessao',JSON.stringify(sessao))}catch(e){}abreEditor()}
function sair(){sessao=null;try{localStorage.removeItem('vz-sessao')}catch(e){}$('#acoes').hidden=true;telaEntrar(false)}
$('#sair').onclick=sair;

function telaEntrar(primeiro,aberta){
  var q=new URLSearchParams(location.search),lj=q.get('loja')||'';
  var miolo=(primeiro?'<h1>Primeiro acesso</h1><p style="color:var(--suave);margin:0 0 6px">Use o código de convite que a Vitrinezap mandou no seu WhatsApp e crie sua senha.</p>':'<h1>Entrar</h1><p style="color:var(--suave);margin:0 0 6px">Acesse para mudar fotos, preços, tamanhos e dados da sua loja.</p>')+
    '<form id="f">'+(C.loja?'<input type="hidden" name="a" value="'+esc(C.loja)+'">':'<label>Endereço da loja<input name="a" required autocapitalize="none" placeholder="ex.: ejemodafitness" value="'+esc(lj)+'"></label>')+
    (primeiro?'<label>Código de convite<input name="convite" required autocapitalize="characters" placeholder="EJE-XXXX-XXXX-XXXX"></label>':'')+
    '<label>E-mail<input name="email" type="email" required autocomplete="email"></label>'+
    '<label>'+(primeiro?'Crie uma senha <small>(mínimo 8 caracteres)</small>':'Senha')+'<input name="senha" type="password" required minlength="'+(primeiro?8:1)+'" autocomplete="'+(primeiro?'new-password':'current-password')+'"></label>'+
    '<div class="erro" id="er" role="alert"></div><button class="bt bt-p" style="width:100%;margin-top:6px">'+(primeiro?'Criar meu acesso':'Entrar')+'</button></form>'+
    '<button class="troca" type="button" id="tr">'+(primeiro?'Já tenho acesso: entrar':'Primeiro acesso? Use seu código de convite')+'</button>'+
    (primeiro?'':'<p style="font-size:14px;color:var(--suave);margin:16px 0 0">Esqueceu a senha? Fale com a Vitrinezap no WhatsApp (81) 98867-1017 que mandamos um convite novo.</p>');
  $('#app').innerHTML=C.porta?C.porta(miolo):'<entrada-3d fixa'+(aberta?' aberta':'')+' logo="/assets/marca.svg" nome="vitrine" destaque="zap" frase="Sua loja, seus produtos e seus preços na sua mão." criar="Primeiro acesso"><div>'+miolo+'</div></entrada-3d>';
  var en=$('#app').firstElementChild;en.addEventListener('entrada-criar',function(){telaEntrar(true,true)});
  $('#tr').onclick=function(){telaEntrar(!primeiro,true)};
  $('#f').onsubmit=function(e){e.preventDefault();var f=e.target,b=$('button',f);b.disabled=true;$('#er').textContent='';en.setAttribute('fase','entrando');
    var dados={a:f.a.value.trim().toLowerCase(),email:f.email.value.trim(),senha:f.senha.value};if(primeiro)dados.convite=f.convite.value;
    chama(primeiro?'/primeiro-acesso/':'/entrar/','POST',dados).then(function(j){en.setAttribute('ola','Tudo certo!');en.setAttribute('frase','Abrindo a sua loja.');en.setAttribute('fase','feito');setTimeout(function(){guarda(j)},C.porta?0:1300)},function(e){en.setAttribute('fase','solta');$('#er').textContent=e.message;b.disabled=false})};
}

function mensalidade(){
  if(API!=='/api')return;
  var dm=function(iso){var p=String(iso||'').split('-');return p[2]+'/'+p[1]};
  var brl=function(v){return Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})};
  chama('/minha-conta/','GET').then(function(m){
    if(!m||!m.st||m.st==='cortesia'||m.st==='sem-plano')return;
    var txt,forte=m.st!=='em-dia';
    if(m.st==='atrasado')txt='Sua mensalidade de '+brl(m.mensal)+' venceu em '+dm(m.vence)+'. Pague pelo link, no Pix ou no cartão.';
    else if(m.st==='vence-logo')txt='Sua mensalidade de '+brl(m.mensal)+(m.dias===0?' vence hoje.':' vence em '+m.dias+(m.dias===1?' dia':' dias')+' ('+dm(m.vence)+').');
    else txt='Mensalidade em dia. Próximo vencimento: '+dm(m.vence)+'.';
    var el=document.createElement('div');el.className='mensal'+(forte?' forte':'')+(m.st==='atrasado'?' atraso':'');
    el.setAttribute('role','status');
    el.innerHTML='<span>'+esc(txt)+'</span>'+(forte?'<button class="bt bt-p" type="button" id="pagar">Pagar agora</button>':'');
    var alvo=$('#app .cx')||$('#app');alvo.insertBefore(el,alvo.firstChild);
    var b=$('#pagar');if(b)b.onclick=function(){b.disabled=true;b.textContent='Abrindo…';
      chama('/minha-conta/','POST',{}).then(function(r){if(r.link)location.href=r.link;else throw new Error('Link indisponível.')}).catch(function(e){b.disabled=false;b.textContent='Pagar agora';alert(e.message)})};
  },function(){});
}

function abreEditor(){
  $('#app').innerHTML='<div class="cx"><p>Carregando sua loja…</p></div>';
  fetch(API+'/loja/?painel=1&a='+encodeURIComponent(sessao.a)).then(function(r){return r.json()}).then(function(d){D=d;if(!D.produtos)D.produtos=[];editor();mensalidade()},function(){$('#app').innerHTML='<div class="cx"><p>Não deu para abrir sua loja. Recarregue a página.</p></div>'});
}

var linhas=function(a){return (a||[]).join('\n')};
var deLinhas=function(t){return String(t||'').split('\n').map(function(x){return x.trim()}).filter(Boolean)};

function linhaFrete(f,i){return '<div class="lin" data-f="'+i+'"><input data-fk="bairro" placeholder="Bairro" value="'+esc(f.bairro)+'"><input data-fk="valor" inputmode="decimal" placeholder="R$" value="'+esc(f.valor===''||f.valor==null?'':String(f.valor).replace('.',','))+'"><button class="mini x" type="button" data-rf aria-label="Remover bairro">×</button></div>'}
function linhaUnid(u,i){return '<div class="lin u" data-u="'+i+'"><input data-uk="nome" placeholder="Nome (ex.: Loja Centro)" value="'+esc(u.nome)+'"><input data-uk="endereco" placeholder="Endereço" value="'+esc(u.endereco)+'"><button class="mini x" type="button" data-ru aria-label="Remover unidade">×</button></div>'}
function lerListas(){
  D.fretes=[].map.call(document.querySelectorAll('[data-f]'),function(el){return {bairro:$('[data-fk=bairro]',el).value.trim(),valor:$('[data-fk=valor]',el).value.trim()}});
  D.unidades=[].map.call(document.querySelectorAll('[data-u]'),function(el){return {nome:$('[data-uk=nome]',el).value.trim(),endereco:$('[data-uk=endereco]',el).value.trim()}})}
function desenhaListas(){$('#fretes').innerHTML=(D.fretes||[]).map(linhaFrete).join('');$('#unidades').innerHTML=(D.unidades||[]).map(linhaUnid).join('')}
function editor(){
  var novoModo=D.fretes!=null||D.unidades!=null||D.retirada!=null;
  var entregaAtiva=D.entregaAtiva!=null?D.entregaAtiva:true,retirada=D.retirada!=null?D.retirada:/retir/i.test((D.entrega||[]).join(' '));
  if(!D.fretes)D.fretes=[];
  if(!D.unidades||!D.unidades.length)D.unidades=[{nome:D.nome||'',endereco:D.endereco||''}];
  $('#acoes').hidden=false;$('#versite').href=C.site||'/clientes/'+sessao.a+'/';
  var px=D.pix||{};
  $('#app').innerHTML='<div class="cx">'+
  '<div class="resumo" id="resumo"></div>'+
  '<section class="cartao" data-s="loja"><h2>Sua loja</h2><p class="l">O que aparece no topo do site.</p>'+
   '<label>Nome da loja<input id="nome" maxlength="60" value="'+esc(D.nome)+'"></label>'+
   '<label>Frase principal<input id="titulo" maxlength="90" value="'+esc(D.titulo)+'"></label>'+
   '<label>Sobre a loja<textarea id="sobre" maxlength="400">'+esc(D.sobre)+'</textarea></label>'+
   '<label>Aviso no topo <small>(ex.: frete grátis acima de R$ 200)</small><input id="faixa" maxlength="90" value="'+esc(D.faixa)+'"></label>'+
   '<label data-c="destaques">Destaques <small>(até 3, um por linha)</small><textarea id="destaques" style="min-height:70px">'+esc(linhas(D.destaques))+'</textarea></label>'+
   '<label data-c="cor">Cor principal</label><div class="cor" data-c="cor"><input type="color" id="cor" value="'+esc(D.cor||'#D81B60')+'"><span style="color:var(--suave);font-size:14px">Botões, faixa e selos</span></div>'+
  '</section>'+
  '<section class="cartao" data-s="loja"><h2>Contato e endereço</h2><p class="l">Para onde chegam os pedidos.</p>'+
   '<div class="dupla"><label>WhatsApp dos pedidos<input id="whatsapp" inputmode="tel" value="'+esc(String(D.whatsapp||'').replace(/^55/,''))+'" placeholder="81 99999-9999"></label>'+
   '<label>Instagram<input id="instagram" value="'+esc(D.instagram)+'" placeholder="@sualoja"></label></div>'+
   '<label>Endereço<input id="endereco" maxlength="120" value="'+esc(D.endereco)+'"></label>'+
   '<div class="dupla"><label>Cidade<input id="cidade" value="'+esc(D.cidade)+'"></label>'+
   '<label>Horário<input id="horarios" value="'+esc(D.horarios)+'" placeholder="Seg a Sáb, 9h às 18h"></label></div>'+
  '</section>'+
  '<section class="cartao" data-s="pecas"><h2>Produtos</h2><p class="l">Toque na foto para trocar. Os preços e tamanhos mudam no site em até 1 minuto.</p><div id="prods"></div>'+
   '<button class="bt bt-s" type="button" id="addp" style="margin-top:16px">+ Adicionar produto</button></section>'+
  '<section class="cartao" data-s="entrega"><h2>Entrega e retirada</h2><p class="l">A cliente escolhe como quer receber. Na retirada, o site não pede bairro.</p>'+
   '<label class="chk"><input type="checkbox" id="entregaAtiva"'+(entregaAtiva?' checked':'')+'> Faço entrega</label>'+
   '<label class="chk"><input type="checkbox" id="retirada"'+(retirada?' checked':'')+'> A cliente pode retirar na loja</label>'+
   '<h3 style="font-size:17px;margin-top:22px">Frete por bairro</h3><p class="l" style="margin:4px 0 0">Coloque 0 para entrega grátis naquele bairro.</p><div id="fretes"></div>'+
   '<button class="mini" type="button" id="addf" style="margin-top:10px">+ Adicionar bairro</button>'+
   '<div class="dupla"><label>Outros bairros (R$) <small>(vazio = combinar no WhatsApp)</small><input id="freteOutros" inputmode="decimal" value="'+esc(D.freteOutros==null?'':String(D.freteOutros).replace('.',','))+'"></label>'+
   '<label>Frete grátis acima de (R$) <small>(opcional)</small><input id="freteGratisAcima" inputmode="decimal" value="'+esc(D.freteGratisAcima?String(D.freteGratisAcima).replace('.',','):'')+'"></label></div>'+
   '<h3 style="font-size:17px;margin-top:22px">Onde retirar</h3><p class="l" style="margin:4px 0 0">Tem mais de uma unidade? Cadastre todas e a cliente escolhe.</p><div id="unidades"></div>'+
   '<button class="mini" type="button" id="addu" style="margin-top:10px">+ Adicionar unidade</button>'+
  '</section>'+
  '<section class="cartao" data-s="pagamento"><h2>Pagamento</h2>'+
   '<label>Formas de pagamento <small>(uma por linha)</small><textarea id="pagamento">'+esc(linhas(D.pagamento))+'</textarea></label>'+
   '<div class="dupla"><label>Sua chave Pix<input id="pixchave" value="'+esc(px.chave)+'"></label>'+
   '<label>Tipo da chave<select id="pixtipo">'+['celular','CPF','CNPJ','e-mail','aleatória'].map(function(t){return '<option'+(px.tipo===t?' selected':'')+'>'+t+'</option>'}).join('')+'</select></label></div>'+
   '<label>Nome que aparece no Pix<input id="pixnome" value="'+esc(px.nome)+'"></label>'+
  '</section>'+
  '<section class="cartao" data-s="pagamento" id="infinite"><h2>Receber com a InfinitePay</h2><p class="l">Sua cliente paga no site com Pix (sem taxa) ou cartão em até 12x, e o dinheiro cai na sua conta InfinitePay. O checkout é gratuito.</p>'+
   '<ol class="passos"><li>Baixe o app <b>InfinitePay</b> e crie sua conta grátis (CPF ou CNPJ).</li>'+
   '<li>No app ou na Conta Web, abra <b>Configurações do Checkout</b> e ligue <b>Habilitar checkout integrado</b>.</li>'+
   '<li>Copie sua <b>InfiniteTag</b>, o nome que começa com $ no seu perfil.</li>'+
   '<li>Cole aqui embaixo sem o $ e toque em <b>Salvar alterações</b>.</li></ol>'+
   '<label>Sua InfiniteTag<input id="infinitetag" autocapitalize="none" placeholder="ex.: ejemodafitness" value="'+esc(D.infinitetag)+'"></label>'+
   '<div class="dica">Com a InfiniteTag salva, aparece no site o botão <b>Pagar agora</b>. Antes de enviar a mercadoria, confira no app da InfinitePay se o pagamento entrou com o valor do pedido.</div>'+
  '</section>'+
  '<section class="cartao" data-s="loja"><h2>Trocar senha</h2><form id="fs"><div class="dupla"><label>Senha atual<input type="password" name="atual" required autocomplete="current-password"></label>'+
   '<label>Senha nova<input type="password" name="nova" required minlength="8" autocomplete="new-password"></label></div>'+
   '<div class="erro" id="ers" role="status"></div><button class="bt bt-s">Trocar senha</button></form></section>'+
  '</div><div class="barra"><span class="msg" id="msg" role="status"></span><button class="bt bt-sol" type="button" id="salvar">Salvar alterações</button></div>';
  desenhaProdutos();desenhaListas();
  $('#addf').onclick=function(){lerListas();D.fretes.push({bairro:'',valor:''});desenhaListas();var l=document.querySelectorAll('[data-f]');$('input',l[l.length-1]).focus()};
  $('#addu').onclick=function(){lerListas();D.unidades.push({nome:'',endereco:''});desenhaListas();var l=document.querySelectorAll('[data-u]');$('input',l[l.length-1]).focus()};
  $('#addp').onclick=function(){lerProdutos();D.produtos.push({nome:'',categoria:(D.produtos[0]||{}).categoria||'',preco:'',tamanhos:['P','M','G']});abertas.push(D.produtos[D.produtos.length-1]);desenhaProdutos();var l=document.querySelectorAll('.prod');l[l.length-1].scrollIntoView({block:'center'});$('input[data-k=nome]',l[l.length-1]).focus()};
  $('#salvar').onclick=salva;
  $('#fs').onsubmit=function(e){e.preventDefault();var f=e.target;$('#ers').className='erro';$('#ers').textContent='';
    chama('/senha/','POST',{atual:f.atual.value,nova:f.nova.value}).then(function(){f.reset();$('#ers').className='erro ok';$('#ers').textContent='Senha trocada.'},function(e){$('#ers').textContent=e.message})};
  if(C.aoAbrir)C.aoAbrir();
}
document.addEventListener('input',function(){if(!$('#msg'))return;$('#msg').className='msg';$('#msg').textContent='Alterações ainda não salvas.'});

document.addEventListener('click',function(e){var b=e.target.closest('[data-rf],[data-ru]');if(!b)return;lerListas();
    if(b.hasAttribute('data-rf'))D.fretes.splice(+b.closest('[data-f]').dataset.f,1);else D.unidades.splice(+b.closest('[data-u]').dataset.u,1);desenhaListas()});

function resumo(){var r=$('#resumo');if(!r)return;var P=D.produtos||[],sf=P.filter(function(p){return !p.foto}).length;
  r.innerHTML='<div style="--i:0"><b>'+P.length+'</b><small>'+(P.length===1?'produto':'produtos')+'</small></div><div style="--i:1"><b>'+sf+'</b><small>sem foto</small></div><div style="--i:2"><b>'+(D.infinitetag?'Ligado':'Desligado')+'</b><small>pagamento online</small></div>'}
// Lista que dobra (C.dobra): a peça aparece em uma linha e abre no toque.
function cabeca(p,ab){return '<button class="cab" type="button" data-ab aria-expanded="'+ab+'"><i'+(p.foto?' style="background-image:url(\''+esc(p.foto)+'\')"':'')+'></i>'+cabTexto(p)+'</button>'}
function cabTexto(p){return '<span><b>'+esc(p.nome||'Peça nova')+'</b><small>'+(p.preco>0?Number(p.preco).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}):'Sem preço')+(p.selo?' · '+esc(p.selo):'')+'</small></span>'}
document.addEventListener('click',function(e){var b=e.target.closest('[data-ab]');if(!b)return;lerProdutos();
  var el=b.closest('.prod'),p=D.produtos[+el.dataset.i],k=abertas.indexOf(p);if(k<0)abertas.push(p);else abertas.splice(k,1);
  el.classList.toggle('fechada',k>=0);b.setAttribute('aria-expanded',k<0);$('span',b).outerHTML=cabTexto(p)});
function desenhaProdutos(){
  resumo();
  var cats=[];D.produtos.forEach(function(p){if(p.categoria&&cats.indexOf(p.categoria)<0)cats.push(p.categoria)});
  $('#prods').innerHTML='<datalist id="cats">'+cats.map(function(c){return '<option value="'+esc(c)+'">'}).join('')+'</datalist>'+D.produtos.map(function(p,i){
    var ab=!C.dobra||abertas.indexOf(p)>=0;
    return '<div class="prod'+(ab?'':' fechada')+'" data-i="'+i+'">'+(C.dobra?cabeca(p,ab):'')+'<div class="ft" style="'+(p.foto?'background-image:url(\''+esc(p.foto)+'\')':'')+'">'+(p.foto?'':'Sem foto')+'<span>Trocar foto</span><input type="file" accept="image/*" aria-label="Trocar a foto de '+esc(p.nome)+'" data-foto="'+i+'"></div><div>'+
      '<label>Nome<input data-k="nome" maxlength="70" value="'+esc(p.nome)+'"></label>'+
      '<div class="dupla"><label>Categoria<input data-k="categoria" list="cats" value="'+esc(p.categoria)+'"></label>'+
      '<label>Selo<select data-k="selo">'+['','Mais vendido','Novo','Oferta','Esgotado'].map(function(s){return '<option value="'+s+'"'+((p.selo||'')===s?' selected':'')+'>'+(s||'Nenhum')+'</option>'}).join('')+'</select></label></div>'+
      '<div class="dupla"><label>Preço (R$)<input data-k="preco" inputmode="decimal" value="'+esc(p.preco===''?'':String(p.preco).replace('.',','))+'"></label>'+
      '<label>Preço antigo <small>(opcional)</small><input data-k="precoAntigo" inputmode="decimal" value="'+esc(p.precoAntigo?String(p.precoAntigo).replace('.',','):'')+'"></label></div>'+
      '<label>Tamanhos <small>(separe por vírgula)</small><input data-k="tamanhos" value="'+esc((p.tamanhos||[]).join(', '))+'"></label>'+
      '<label>Descrição <small>(opcional)</small><input data-k="descricao" maxlength="160" value="'+esc(p.descricao)+'"></label>'+
      '<div class="linha-bts"><button class="mini" type="button" data-mv="-1">Subir</button><button class="mini" type="button" data-mv="1">Descer</button><button class="mini x" type="button" data-rm>Remover</button></div></div></div>'}).join('');
}
function lerProdutos(){
  document.querySelectorAll('.prod').forEach(function(el){var p=D.produtos[+el.dataset.i];
    el.querySelectorAll('[data-k]').forEach(function(c){var k=c.dataset.k,v=c.value.trim();
      if(k==='tamanhos')p[k]=v.split(',').map(function(x){return x.trim()}).filter(Boolean);
      else if(k==='preco'||k==='precoAntigo')p[k]=v?Number(v.replace(/\./g,'').replace(',','.')):'';
      else p[k]=v})});
}
document.addEventListener('click',function(e){
  var b=e.target.closest('[data-mv],[data-rm]');if(!b||!$('#prods')||!$('#prods').contains(b))return;
  lerProdutos();var i=+b.closest('.prod').dataset.i;
  if(b.hasAttribute('data-rm')){if(!confirm('Remover "'+(D.produtos[i].nome||'este produto')+'"?'))return;D.produtos.splice(i,1)}
  else{var j=i+(+b.dataset.mv);if(j<0||j>=D.produtos.length)return;var t=D.produtos[i];D.produtos[i]=D.produtos[j];D.produtos[j]=t}
  desenhaProdutos();$('#msg').className='msg';$('#msg').textContent='Alterações ainda não salvas.'});
document.addEventListener('change',function(e){
  var inp=e.target;if(!inp.dataset||inp.dataset.foto==null||!inp.files[0])return;
  var i=+inp.dataset.foto,ft=inp.closest('.ft');$('span',ft).textContent='Enviando…';
  reduz(inp.files[0]).then(function(img){return chama('/foto/','POST',{imagem:img})}).then(function(j){
    lerProdutos();D.produtos[i].foto=j.url;desenhaProdutos();$('#msg').className='msg';$('#msg').textContent='Foto enviada. Toque em Salvar alterações.'},
    function(e){$('span',ft).textContent='Trocar foto';alert(e.message)})});
function reduz(arq){return new Promise(function(ok,falha){var u=URL.createObjectURL(arq),im=new Image();
  im.onload=function(){var m=1200,w=im.width,h=im.height,s=Math.min(1,m/Math.max(w,h));var c=document.createElement('canvas');c.width=Math.round(w*s);c.height=Math.round(h*s);
    c.getContext('2d').drawImage(im,0,0,c.width,c.height);URL.revokeObjectURL(u);ok(c.toDataURL('image/jpeg',.84))};
  im.onerror=function(){falha(new Error('Não deu para ler essa imagem. Tente outra foto.'))};im.src=u})}

function salva(){
  lerProdutos();var v=function(id){return $('#'+id).value.trim()};
  var falta=D.produtos.filter(function(p){return !p.nome||!(p.preco>0)});
  if(falta.length){$('#msg').className='msg';$('#msg').style.color='var(--erro)';$('#msg').textContent='Tem produto sem nome ou sem preço.';
    if(C.dobra){if(C.aba)C.aba('pecas');falta.forEach(function(p){if(abertas.indexOf(p)<0)abertas.push(p)});desenhaProdutos();document.querySelectorAll('.prod')[D.produtos.indexOf(falta[0])].scrollIntoView({block:'center'})}return}
  $('#msg').style.color='';
  var novo={nome:v('nome'),titulo:v('titulo'),sobre:v('sobre'),faixa:v('faixa'),destaques:deLinhas($('#destaques').value),cor:$('#cor').value,
    whatsapp:v('whatsapp'),instagram:v('instagram'),endereco:v('endereco'),cidade:v('cidade'),horarios:v('horarios'),logo:D.logo,capa:D.capa,
    entrega:D.entrega||[],entregaAtiva:$('#entregaAtiva').checked,retirada:$('#retirada').checked,
    fretes:(lerListas(),D.fretes).filter(function(f){return f.bairro}).map(function(f){return {bairro:f.bairro,valor:f.valor===''?0:Number(String(f.valor).replace(/\./g,'').replace(',','.'))}}),
    freteOutros:v('freteOutros')===''?null:Number(v('freteOutros').replace(/\./g,'').replace(',','.')),
    freteGratisAcima:v('freteGratisAcima')?Number(v('freteGratisAcima').replace(/\./g,'').replace(',','.')):0,
    unidades:D.unidades.filter(function(u){return u.nome||u.endereco}),pagamento:deLinhas($('#pagamento').value),pix:{chave:v('pixchave'),tipo:$('#pixtipo').value,nome:v('pixnome')},
    infinitetag:v('infinitetag'),produtos:D.produtos};
  var b=$('#salvar');b.disabled=true;$('#msg').textContent='Salvando…';
  chama('/loja/','PUT',novo).then(function(j){var ia=abertas.map(function(p){return D.produtos.indexOf(p)});D=j.dados;abertas=ia.map(function(i){return D.produtos[i]}).filter(Boolean);b.disabled=false;$('#msg').className='msg ok';$('#msg').textContent='Salvo! Seu site atualiza em até 1 minuto.'},
    function(e){b.disabled=false;$('#msg').className='msg';$('#msg').style.color='var(--erro)';$('#msg').textContent=e.message})}

if(sessao&&sessao.token)abreEditor();else telaEntrar(/primeiro/.test(location.search));
})();
