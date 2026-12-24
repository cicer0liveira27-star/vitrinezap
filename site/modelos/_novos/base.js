// Modelos novos: pedido no WhatsApp e rodapé. Troque o FONE pelo número do cliente ao usar um deles.
(function(){
  var N=window.N={FONE:'5581988671017'};
  N.brl=function(v){return 'R$ '+v.toFixed(2).replace('.',',')};
  N.zap=function(t){return 'https://wa.me/'+N.FONE+'?text='+encodeURIComponent(t)};
  // dias a partir de hoje, sem domingo
  N.dias=function(n){var s=['dom','seg','ter','qua','qui','sex','sáb'],r=[],d=new Date();while(r.length<n){d=new Date(d.getTime()+864e5);if(d.getDay())r.push({s:s[d.getDay()],n:d.getDate()})}return r};
  N.um=function(caixa,sel,f){caixa.addEventListener('click',function(e){var b=e.target.closest(sel);if(!b)return;caixa.querySelectorAll(sel).forEach(function(x){x.setAttribute('aria-pressed',x===b)});f(b)})};
  document.querySelectorAll('.cred').forEach(function(e){e.innerHTML='Site de exemplo. Nome, preços e horários são fictícios.<br>Criado por <a href="https://vitrinezaphub.com.br/?ref=modelo">Vitrinezap</a>'});
})();
