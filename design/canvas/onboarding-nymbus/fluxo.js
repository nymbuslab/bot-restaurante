const $ = id => document.getElementById(id);
const todos = seletor => Array.from(document.querySelectorAll(seletor));
const icone = nome => '<svg aria-hidden="true"><use href="#ico-'+nome+'"/></svg>';
const telas = [
  ['Conta','store','Seu negócio.','Do seu jeito.'],
  ['Dados','map-pin','Onde fica','sua loja?'],
  ['Horário','clock','De segunda','a domingo.'],
  ['Entrega','bike','Do balcão','até a porta.'],
  ['Plano e cartão','credit-card'],
  ['Primeiro acesso','circle-check','Tudo pronto','pra começar.'],
  ['Ativação pendente','cadeado','Só falta','um passo.'],
  ['Retomar cadastro','rotate-ccw','Casa cheia.','Pedidos em dia.'],
  ['Novo aceite','file-text','Antes de','continuar.']
];
const formularios=todos('form[data-tela]');
let etapa=1, retomar=2, falhar=false, ocupado=false, pulouHorario=false, pulouEntrega=false;
const plano=()=>document.querySelector('[name=plano]:checked').value;
const preco=()=> 'R$ '+plano()+',00/mês';
const loja=()=> $('nome').value.trim() || 'Brasa Burger';
const frete=()=> $('taxa').value && $('taxa').value!=='0,00' ? 'R$ '+$('taxa').value : 'Grátis';
const abertura=()=>todos('.dia:has(.switch)').filter(l=>!l.querySelector('.switch').checked);
const formas=()=>todos('.forma .switch:checked').length;
const modal=$('janela');
// Os três quadros de restaurante.webp mostram serviço à mesa, salão e cozinha.
const servico='left', salao='center', cozinha='right';
const fotos=[servico,salao,cozinha,servico,null,salao,cozinha,salao,servico];
let comCartao=false;
function preencherCartao(ativo){
  comCartao=ativo;
  $('cartaoNumero').textContent=ativo?'•••• •••• •••• 4242':'•••• •••• •••• ••••';
  $('validade').textContent=ativo?'12/30':'MM/AA';
  $('cvc').textContent=ativo?'••• ✓':'•••';
  $('simular').textContent=ativo?'Remover cartão de teste':'Usar cartão de teste';
  $('amostra').classList.toggle('preenchido',ativo);
  $('erro').textContent='';
}
$('simular').onclick=()=>preencherCartao(!comCartao);
function atualizar(){
  const abertas=abertura();
  const horas=abertas.length ? Array.from(abertas[0].querySelectorAll('input[type=time]')).map(i=>i.value).join(' às ') : 'Loja fechada';
  const cenas=[
    ['Cardápio digital','Pedido #042','1x Duplo da casa\n1x Suco de laranja','Total    R$ 42,90'],
    ['Local de atendimento','Endereço',($('rua').value||'Rua das Flores').slice(0,18)+'\n'+($('cidade').value||'São Paulo').slice(0,18),$('uf').value||'SP'],
    ['Funcionamento','Atendimento',abertas.length ? abertas[0].querySelector('b').textContent+'\n'+horas : 'Nenhum dia aberto',abertas.length+' dias abertos'],
    ['Entrega e retirada','Entrega fixa','Taxa de entrega\n'+frete(),formas()+' formas de pagar'],
    [],
    ['Teste de 7 dias','Assinatura','Plano '+(plano()==79?'Essencial':'Completo')+'\n'+preco(),'Hoje     R$ 0,00'],
    ['Cadastro concluído','Assinatura','7 dias grátis\nCom cartão','Hoje     R$ 0,00'],
    ['Acesso ao painel','Pedido #042','1x Duplo da casa\n1x Suco de laranja','Total    R$ 42,90'],
    ['Termos de Uso','Documentos','Termos de Uso\nPrivacidade','Nymbus Pedidos']
  ];
  const [resumo,cupom,itens,total]=cenas[etapa-1];
  $('loja').textContent=loja();
  for(const [id,texto] of Object.entries({resumo,cupom,itens,total})) $(id).textContent=texto||'';
  $('taxanota').textContent=frete()==='Grátis'?'Com a taxa em R$ 0,00, a entrega é grátis.':'A taxa de '+frete()+' vale para cada entrega.';
  $('preco').textContent=preco();
}
function ir(n,inicial=false){
  if(ocupado)return;
  modal.close();
  etapa=n;
  const [titulo,simbolo,frase,destaque]=telas[n-1];
  $('frase').textContent=frase||'';
  $('destaque').textContent=destaque||'';
  $('sinal').innerHTML=icone(simbolo);
  $('foto').style.objectPosition=fotos[n-1] || servico;
  $('progresso').hidden=n>4;
  $('etapa').textContent='Etapa '+n+' de 4 · '+titulo;
  $('exemplo').hidden=n>2;
  todos('.trilho i').forEach((el,k)=>el.className=k+1===n?'atual':k<n?'feito':'');
  document.querySelector('.marca-visual').hidden=n===5;
  $('planos').hidden=n!==5;
  $('erro').textContent='';
  $('recuperacao').textContent='';
  formularios.forEach(f=>f.hidden=Number(f.dataset.tela)!==n);
  if(n>1&&n<=4) retomar=n;
  document.title=titulo+' · Nymbus Pedidos · Protótipo';
  atualizar();
  if(!inicial){
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
      for(const el of todos('.papel,.aviso,.slogan,#foto')) el.animate([{opacity:0,transform:'translateY(10px)'},{opacity:1,transform:'none'}],{duration:360,easing:'ease-out'});
    }
    (n===5?document.querySelector('[name=plano]:checked'):formularios[n-1].querySelector('h1')).focus({preventScroll:true});
    window.scrollTo(0,0);
  }
}
function erro(id,msg=''){
  const el=$(id);
  el.setAttribute('aria-invalid',String(!!msg));
  const aviso=el.closest('.field').querySelector('small');
  aviso.id='erro-'+id;
  aviso.textContent=msg;
  el.setAttribute('aria-describedby',aviso.id);
}
function alerta(msg){$('erro').textContent=msg;$('erro').scrollIntoView({block:'nearest'})}
function validar(){
  if(etapa===5&&!comCartao){$('simular').focus();alerta('Use o cartão de teste para continuar a simulação.');return false}
  let primeiro;
  const testar=(id,ok,msg)=>{
    erro(id,ok?'':msg);
    if(!ok&&!primeiro)primeiro=$(id);
  };
  if(etapa===1||etapa===8){
    const prefixo=etapa===8?'login':'';
    if(etapa===1)testar('nome',$('nome').value.trim(),'Informe o nome do estabelecimento.');
    testar(prefixo+'email',/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test($(prefixo+'email').value),'Informe um e-mail válido.');
    testar(prefixo+'senha',$(prefixo+'senha').value.length>=6,'Use pelo menos 6 caracteres.');
    if(etapa===1)testar('repetir',$('repetir').value&&$('senha').value===$('repetir').value,'Repita a mesma senha.');
  }
  if(etapa===2){
    for(const [id,nome] of Object.entries({tel:'o telefone',rua:'a rua ou avenida',numero:'o número',cidade:'a cidade'}))testar(id,$(id).value.trim(),'Informe '+nome+'.');
  }
  if(primeiro){primeiro.focus();return false}
  if(etapa===1||etapa===9){
    const caixa=$(etapa===1?'aceito':'reaceite');
    if(!caixa.checked){alerta('Leia e aceite os termos e a política para continuar.');caixa.focus();return false}
  }
  return true;
}
function exemplo(n){
  const dados=n===1?{nome:'Brasa Burger',email:'mesa@example.com',senha:'Exemplo123',repetir:'Exemplo123'}:n===8?{loginemail:'mesa@example.com',loginsenha:'Exemplo123'}:{tel:'(11) 90000-0000',cep:'00000-000',rua:'Rua das Flores',numero:'42',bairro:'Centro',cidade:'São Paulo',uf:'SP'};
  for(const [id,valor] of Object.entries(dados)){$(id).value=valor;erro(id)}
  $('erro').textContent='';
  if(n===2)$('busca').textContent='Endereço fictício preenchido. Você pode editar os campos.';
  atualizar();
}
$('exemplo').onclick=()=>exemplo(etapa);
$('recuperar').onclick=()=>{
  if(!$('loginemail').value||!$('loginemail').validity.valid){erro('loginemail','Informe o e-mail de acesso.');$('loginemail').focus();return}
  $('recuperacao').textContent='Se houver uma conta com esse e-mail, você receberá um link. Esta demonstração não envia mensagens.';
};
function abrir(titulo,html,rodape=''){
  $('tituloModal').textContent=titulo;
  $('conteudo').innerHTML=html;
  $('fim').innerHTML=rodape;
  if(!modal.open)modal.showModal();
  $('conteudo').scrollTop=0;
  $('fechar').focus({preventScroll:true});
}
$('fechar').onclick=()=>modal.close();
function mapa(){
  const links=telas.map(([nome,iconeNome],k)=>'<button class="'+(k+1===etapa?'selecionado':'')+'" data-ver="'+(k+1)+'">'+icone(iconeNome)+nome+icone('chevron-right')+'</button>');
  abrir('Telas do protótipo','<h3>Cadastro e ativação</h3>'+links.slice(0,6).join('')+'<h3>Outros caminhos</h3>'+links.slice(6).join('')+'<button data-doc="termos">'+icone('file-text')+'Termos de Uso</button><button data-doc="privacidade">'+icone('file-text')+'Política de Privacidade</button>', '<label><input type="checkbox" id="falha" '+(falhar?'checked':'')+'>Simular erro no próximo envio</label>');
  $('falha').onchange=e=>falhar=e.target.checked;
}
$('mapa').onclick=mapa;
function resumo(){
  abrir('Resumo da demonstração','<div id="lista"></div><p>Esta é a última tela do protótipo. Nenhuma conta foi criada e nenhuma cobrança foi feita.</p>','<button data-reset class="principal">Recomeçar</button>');
  const dados=[['Estabelecimento',loja()],['Cidade',$('cidade').value||'Não informada'],['Horários',pulouHorario?'Configurar depois':abertura().length+' dias abertos'],['Entrega',pulouEntrega?'Configurar depois':frete()],['Pagamento',pulouEntrega?'Configurar depois':formas()+' formas'],['Plano',plano()==79?'Essencial':'Completo'],['Hoje','R$ 0,00'],['Após 7 dias',preco()]];
  for(const [nome,valor] of dados){
    const linha=document.createElement('div');
    linha.className='linha';
    linha.append(nome);
    const b=document.createElement('b');
    b.textContent=valor;
    linha.append(b);
    $('lista').append(linha);
  }
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button');
  if(!b||ocupado)return;
  const {eye,doc,ir:destino,ver,reset}=b.dataset;
  if(eye){
    const mostrar=$(eye).type==='password';
    $(eye).type=mostrar?'text':'password';
    b.classList.toggle('ativo',mostrar);
    b.setAttribute('aria-label',(mostrar?'Ocultar ':'Mostrar ')+$(eye).closest('.field').querySelector('label').textContent.toLowerCase());
  }
  if(doc){
    const titulo=doc==='termos'?'Termos de Uso':'Política de Privacidade';
    abrir(titulo,$(doc).innerHTML,'<button data-fechar>Fechar</button>'+([1,9].includes(etapa)?'<button class="principal" data-aceitar>Li e aceito</button>':''));
  }
  if(b.hasAttribute('data-aceitar')){$(etapa===1?'aceito':'reaceite').checked=true;$('erro').textContent='';modal.close()}
  if(b.hasAttribute('data-fechar'))modal.close();
  if(destino||ver){
    const n=Number(destino||ver);
    if(b.classList.contains('pular')){if(etapa===3)pulouHorario=true;else pulouEntrega=true}
    if(n===8)exemplo(8);
    if(n===1){$('senha').type=$('repetir').type='password';todos('[data-eye]').forEach(el=>el.classList.remove('ativo'))}
    ir(n);
  }
  if(reset!==undefined||b.id==='reiniciar')location.reload();
});
formularios.forEach(form=>form.onsubmit=e=>{
  e.preventDefault();
  if(ocupado)return;
  $('erro').textContent='';
  if(etapa===6)return resumo();
  if(etapa===7)return ir(5);
  if(!validar())return;
  ocupado=true;
  const el=form.querySelector('.principal span'),original=el.textContent;
  el.textContent=etapa===5?'Ativando…':etapa===1?'Criando conta…':etapa===8?'Entrando…':'Salvando…';
  todos('button').forEach(b=>b.disabled=true);
  setTimeout(()=>{
    todos('button').forEach(b=>b.disabled=false);
    ocupado=false;el.textContent=original;
    if(falhar){
      falhar=false;
      if(etapa===5)preencherCartao(false);
      alerta(etapa===5?'Cartão recusado na simulação. Selecione o cartão de teste e tente de novo.':etapa===8?'Não foi possível entrar. Confira o e-mail e a senha.':'Não foi possível salvar. Confira sua conexão e tente novamente.');
      return;
    }
    if(etapa===3)pulouHorario=false;
    if(etapa===4)pulouEntrega=false;
    if(etapa===1){$('senha').value='';$('repetir').value=''}
    if(etapa===8||etapa===9){$('loginsenha').value='';ir(retomar);return}
    ir(etapa+1);
  },480);
});
document.addEventListener('input',e=>{
  const input=e.target;
  if(input.closest('.field'))erro(input.id);
  $('erro').textContent='';
  const digitos=input.value.replace(/\D/g,'');
  if(input.id==='uf')input.value=input.value.toUpperCase().replace(/[^A-Z]/g,'');
  if(input.id==='tel')input.value=digitos.slice(0,11).replace(/^(\d{2})(\d)/,'($1) $2').replace(/(\d{4,5})(\d{4})$/,'$1-$2');
  if(input.id==='cep'){
    input.value=digitos.slice(0,8).replace(/(\d{5})(\d)/,'$1-$2');
    $('busca').textContent=digitos.length===8?'Consulta simulada. Preencha o endereço manualmente ou use o exemplo.':'';
  }
  if(input.id==='taxa')input.value=(Number(digitos)/100).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
  if(input.matches('.dia .switch'))input.closest('.dia').querySelectorAll('input[type=time]').forEach(el=>el.disabled=input.checked);
  atualizar();
});
ir(1,true);
