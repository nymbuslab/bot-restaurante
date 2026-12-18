const buscar = id => document.getElementById(id);
const dinheiro = valor => valor.toLocaleString('pt-BR', {style:'currency', currency:'BRL'});
const segmentos = [
  ['Hamburgueria','Brasa Burger','Duplo da casa','Dois hambúrgueres, cheddar, cebola roxa e molho da casa.',34.9,'1568901346375-23c9450c58cd'],
  ['Pizzaria','Forno Alto','Pizza da casa','Massa de longa fermentação, molho de tomate, queijo e manjericão.',54.9,'1565299624946-b28f40a0ae38'],
  ['Bar','Bar da Vila','Trio de drinques','Três coquetéis de frutas da estação com gelo e hortelã.',45,'1551024709-8f23befc6f87'],
  ['Restaurante','Mesa 12','Costela ao molho','Costela assada, batata rústica e molho barbecue.',59.9,'1544025162-d76694265947'],
  ['Lanchonete','Ponto do Lanche','Sanduíche natural','Pão integral com folhas frescas, tomate e queijo.',19.9,'1553909489-cd47e0907980']
];
let atual = 0, quantidade = 1, passo = 0;
const movimento = matchMedia('(prefers-reduced-motion: reduce)');
function animar(elemento) {
  if (!movimento.matches) elemento.animate([{opacity:.35, transform:'translateY(10px)'},{opacity:1,transform:'none'}], {duration:340,easing:'ease-out'});
}
function atualizar(adicionado = false) {
  const [tipo, loja, prato, descricao, preco, foto] = segmentos[atual];
  const valor = dinheiro(quantidade * preco);
  buscar('loja').textContent = loja;
  buscar('nome').textContent = prato;
  buscar('descricao').textContent = descricao;
  buscar('prato').src = foto + '.jpg';
  buscar('prato').alt = prato;
  buscar('valor').textContent = buscar('total').textContent = valor;
  buscar('item').textContent = quantidade + 'x ' + prato;
  buscar('qtd').textContent = quantidade;
  buscar('menos').disabled = quantidade === 1;
  buscar('mais').disabled = quantidade === 9;
  buscar('numero').textContent = 'Pedido #04' + (2 + atual);
  buscar('aviso').textContent = adicionado ? 'Na sacola · ' + valor : 'Novo pedido #04' + (2 + atual);
  buscar('origem').textContent = adicionado ? 'Ver demonstração ↓' : 'WhatsApp · agora';
  mostrarPasso(0);
}
segmentos.forEach(([tipo,,,,,foto], indice) => {
  const botao = document.createElement('button');
  botao.innerHTML = '<img alt="" src="' + foto + '.jpg">' + tipo;
  botao.setAttribute('aria-pressed', indice === 0);
  botao.onclick = () => {
    buscar('opcoes').children[atual].setAttribute('aria-pressed',false);
    atual = indice;
    quantidade = 1;
    botao.setAttribute('aria-pressed',true);
    atualizar();
    [buscar('prato'), document.querySelector('.papel'),document.querySelector('.aviso')].forEach(animar);
    if (matchMedia('(max-width:780px)').matches) buscar('palco').scrollIntoView({block:'center'});
  };
  buscar('opcoes').append(botao);
});
buscar('menos').onclick = () => { quantidade--; atualizar(); };
buscar('mais').onclick = () => { quantidade++; atualizar(); };
buscar('adicionar').onclick = () => {
  atualizar(true);
  animar(document.querySelector('.aviso'));
  buscar('como').scrollIntoView();
};
const passos = [...buscar('passos').children];
function mostrarPasso(indice) {
  passo = indice;
  passos.forEach((botao, i) => botao.setAttribute('aria-pressed',i === indice));
  const item = buscar('item').textContent;
  const pedido = buscar('numero').textContent;
  const total = buscar('total').textContent;
  buscar('cena').innerHTML = [
    '<b>WhatsApp · '+ segmentos[atual][1] +'</b><p>Oi! Quero fazer um pedido.</p><p>'+item+'<br>'+total+' · Pedido confirmado!</p>',
    '<b>Painel de pedidos</b><div class="linha"><img alt="" src="'+segmentos[atual][5]+'.jpg"><div>'+pedido+'<br>'+item+'</div><strong>'+total+'</strong></div><small>Recebido · Retirada no balcão</small>',
    '<b>Impressora da cozinha</b><p class="cupom">'+pedido+'<br>'+item+'<br>Retirada no balcão</p><small>Comanda impressa · Em preparo</small>'
  ][indice];
  buscar('avancar').firstElementChild.textContent = ['Ver pedido no painel','Imprimir comanda','Rever demonstração'][indice];
}
passos.forEach((botao,i) => botao.onclick = () => mostrarPasso(i));
buscar('avancar').onclick = () => mostrarPasso((passo + 1) % 3);
function calcular() {
  const vendas = Number(buscar('vendas').value);
  const taxa = Number(buscar('percentual').value);
  const diferenca = vendas * taxa / 100 - 99;
  buscar('volume').textContent = dinheiro(vendas);
  buscar('taxa').textContent = taxa + '%';
  buscar('resultado').textContent = diferenca === 0 ? 'Mesmo custo mensal' : dinheiro(Math.abs(diferenca)) + (diferenca > 0 ? ' a menos por mês' : ' a mais por mês');
}
buscar('percentual').oninput = buscar('vendas').oninput = calcular;
function menu(aberto) {
  buscar('menu').setAttribute('aria-expanded', aberto);
  buscar('links').classList.toggle('aberto', aberto);
}
buscar('menu').onclick = () => menu(!buscar('links').classList.contains('aberto'));
buscar('links').onclick = () => menu(false);
document.addEventListener('keydown', evento => {
  if (evento.key === 'Escape' && buscar('links').classList.contains('aberto')) {
    menu(false);
    buscar('menu').focus();
  }
});
buscar('links').append(document.querySelector('.acessos a').cloneNode(true));
atualizar();
calcular();
