const $=id=>document.getElementById(id), all=s=>[...document.querySelectorAll(s)];
const ico=id=>`<svg aria-hidden="true"><use href="#ico-${id}"/></svg>`;
const nav=[['Operação',['dashboard','Dashboard'],['pedidos','Pedidos'],['pdv','PDV'],['mesas','Mesas e comandas'],['caixa','Caixa']],['Gestão',['cardapio','Produtos'],['estoque','Estoque'],['clientes','Clientes'],['equipe','Equipe'],['receber','Contas a receber'],['relatorios','Relatórios']],['Sistema',['config','Configurações'],['simulador','Prévia'],['assinatura','Assinatura']]];
$('nav').innerHTML=nav.map(([title,...items])=>`<h3>${title}</h3>`+items.map(([id,name])=>`<button data-act="${id==='dashboard'?'home':'link'}" class="${id==='dashboard'?'active':''}">${ico(id)}${name}${id==='pedidos'?'<i>4</i>':''}</button>`).join('')).join('');
const money=n=>n==null?'—':(n/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}), pct=n=>n==null?'—':n.toLocaleString('pt-BR',{maximumFractionDigits:1,minimumFractionDigits:1})+'%',fmt=(n,k)=>k===3?pct(n):k===4?n:money(n);
const palette=['#a589ea','#ffb566','#52d993','#73d2e6'],labels=['Vendas','Custos','Lucro bruto','Margem bruta','Unidades'],dot=k=>`<i class="dot" style="--ink:${palette[k]}"></i>`;
const today=Date.UTC(2026,11,16),day=86400000, date=i=>new Date(today+i*day),iso=i=>date(i).toISOString().slice(0,10),br=(i,month=false)=>date(i).toLocaleDateString('pt-BR',month?{month:'short',year:'2-digit',timeZone:'UTC'}:{day:'2-digit',month:'2-digit',timeZone:'UTC'}).replace('. de ','/'),week=['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
const products=[['X-Bacon',3290,1210],['Frango crocante',2890,950],['Batata rústica',1850,480],['Suco de limão',1090,245],['X-Salada',2490,895],['Combo da casa',4490,1940]];
let seed=79;
function rnd(){seed=(seed*16807)%2147483647;return seed/2147483647}
const records=[];
for(let i=-745;i<=0;i++){
 const demand=Math.round((.70+rnd()*.57)*[62,28,34,41,46,70,82][date(i).getUTCDay()]*(i<-29?.88:1));
 for(let j=0;j<demand;j++){
  const r=rnd(),slot=r<.06?0:r<.24?1:r<.31?2:r<.39?3:r<.65?4:r<.93?5:6;
  const prod=Math.floor(rnd()*6),qty=rnd()<.29?2:1,ch=rnd(),pay=rnd();
  records.push({i,slot,prod,qty,ch:ch<.46?0:ch<.78?1:2,pay:pay<.49?0:pay<.73?1:pay<.89?2:3,cancel:rnd()<.024})
 }
}
let start=-29,end=0,range='Últimos 30 dias',mode='lines',compare=false,state='full',share='channels',hidden=new Set(),data,prior,points,previous,chosen=-1,timeout,compact=false;
function calc(a,b){
 const rows=products.map(()=>[0,0,0,0,0]),ch=[0,0,0],pay=[0,0,0,0],heat=Array.from({length:7},()=>Array(7).fill(0));
 let sales=0,cost=0,unknown=0,orders=0,canceled=0;
 const by=new Map(),monthly=b-a>=61,hourly=a===b;
 const dates=new Map();
 const key=(i,slot)=>hourly?`${10+slot*2}h`:(dates.get(i)||dates.set(i,br(i,monthly)).get(i));
 for(let i=a;i<=b;i++)for(let slot=0;slot<(hourly?7:1);slot++)by.set(key(i,slot),[0,0,0,0]);
 for(const x of records){
  if(x.i<a||x.i>b)continue;
  if(x.cancel){canceled++;continue}
  const row=rows[x.prod],v=products[x.prod][1]*x.qty,c=products[x.prod][2]*x.qty,missing=state==='partial'&&x.prod===1;
  sales+=v;orders++;ch[x.ch]+=v;pay[x.pay]+=v;heat[(date(x.i).getUTCDay()+6)%7][x.slot]++;
  row[0]+=v;row[4]+=x.qty;
  const piece=by.get(key(x.i,x.slot));piece[0]+=v;
  if(missing){unknown+=v;row[1]=null;piece[1]=null}
  else{cost+=c;row[1]+=c;if(piece[1]!==null)piece[1]+=c}
 }
 function complete(row){row[2]=row[1]===null?null:row[0]-row[1];row[3]=row[0]&&row[2]!=null?row[2]/row[0]*100:null;return row}
 return {tot:complete([sales,unknown?null:cost]),unknown,orders,canceled,rows:rows.map(complete),heat,ch,pay,series:[...by].map(([name,v])=>({name,v:complete(v)}))};
}
function render(){
 clearTimeout(timeout);
 const none=['empty','error','loading'].includes(state);
 $('dash').hidden=none;$('message').hidden=!none;
 $('range').textContent=range;
 const n=end-start+1;
 $('subtitle').textContent=`${br(start)} a ${br(end)}/${date(end).getUTCFullYear()} · Dados fictícios`;
 $('modal').close();
 all('[data-act=compare]').forEach(el=>el.setAttribute('aria-pressed',compare));
 if(none){
  const [icon,title,detail,button]={empty:['receipt','Sem vendas neste período','Consulte outro intervalo para ver a evolução das vendas.','Escolher período'],loading:['rotate-ccw','Carregando vendas…','Organizando os dados do período.',''],error:['circle-alert','Não foi possível atualizar','Confira sua conexão e tente novamente.','Tentar novamente']}[state];
  $('message').innerHTML=`${ico(icon)}<h2>${title}</h2><p>${detail}</p>${button?`<button class="primary" data-act="${state==='empty'?'date':'home'}">${button}</button>`:''}`;
  if(state==='loading')timeout=setTimeout(()=>{state='full';render()},1800);
  return;
 }
 const prevStart=range==='Últimos 12 meses'?start-365:start-n;
 data=calc(start,end);prior=calc(prevStart,range==='Últimos 12 meses'?end-365:start-1);points=data.series;previous=prior.series;
 if(previous.length>points.length)previous=previous.slice(-points.length);
 $('notice').hidden=!data.unknown;
 $('notice').textContent=`Custo pendente para Frango crocante. ${money(data.unknown)} em vendas sem custo informado. O lucro total e a margem ficam indisponíveis.`;
 $('metrics').innerHTML=data.tot.map((v,i)=>{
  const before=prior.tot[i],diff=i===3?v-before:before?(v-before)/before*100:0;
  const delta=before==null||v==null?'':`<span class="delta ${diff<0&&i!==1?'down':''}" style="${i===1?'color:var(--mut)':''}">${diff>=0?'↗':'↘'} ${pct(Math.abs(diff)).replace('%',i===3?' p.p.':'%')}</span>`;
  return `<div class="metric" style="--ink:${palette[i]}"><div class="label">${ico(['wallet','receipt','line','percent'][i])}${labels[i]}</div><div class="num">${fmt(v,i)}</div><small>${delta}${v===null?'Custo incompleto':compare?'antes '+fmt(before,i):i===2?'estimado':i===3?'estimada':'vs. período anterior'}</small></div>`;
 }).join('');
 $('note').innerHTML=ico('circle-alert')+`<span>${data.unknown?'Custos disponíveis em '+pct(100-data.unknown/data.tot[0]*100)+' das vendas. Lacunas indicam dados incompletos.':'Lucro bruto estimado com os custos atuais. Vendas sem frete e sem pedidos cancelados.'}${compare?` Comparação de ${br(prevStart)} a ${br(range==='Últimos 12 meses'?end-365:start-1)}. Linhas tracejadas indicam o período anterior.`:''}</span>`;
 $('operations').innerHTML=[['shopping-bag','Pedidos',data.orders.toLocaleString('pt-BR')],['receipt','Ticket médio',money(data.tot[0]/data.orders)],['circle-alert','Cancelamentos',pct(100*data.canceled/(data.orders+data.canceled))]].map(([icon,l,v])=>`<div><span class="tile">${ico(icon)}</span><div><small>${l}</small><b>${v}</b></div></div>`).join('');
 chosen=-1;chart();rank();ring();heat();
}
function chart(){
 const plot=$('plot'),w=plot.clientWidth,h=plot.clientHeight;
 if(!w||!points)return;
 compact=w<540;
 const series=[0,1,2].filter(i=>!hidden.has(i));
 all('.seg button').forEach(b=>b.setAttribute('aria-pressed',[mode,share].includes(b.dataset.act)));
 $('keys').innerHTML=labels.slice(0,3).map((l,i)=>`<button data-act="key" data-k="${i}" aria-pressed="${!hidden.has(i)}">${dot(i)}${l}</button>`).join('');
 $('unit').textContent=(start===end?'A cada 2 horas':end-start>=61?'Por mês':'Por dia')+' · R$';
 plot.style.overflow=mode==='grid'?'auto':'visible';
 plot.onpointermove=plot.onpointerdown=plot.onkeydown=plot.onblur=plot.onpointerleave=null;
 if(mode==='grid'){
 plot.innerHTML=`<table><thead><tr><th>Período</th>${series.map(i=>`<th>${labels[i]}</th>`).join('')}<th>Margem</th></tr></thead><tbody>${points.map((p,i)=>[p,...(compare&&previous[i]?[previous[i]]:[])].map((z,j)=>`<tr><td>${z.name}${j?' (ant.)':''}</td>${[...series,3].map(k=>`<td>${fmt(z.v[k],k)}</td>`).join('')}</tr>`).join('')).join('')}</tbody></table>`;return;
 }
 const max=Math.max(100,...[...points,...(compare?previous:[])].flatMap(p=>series.map(i=>p.v[i]||0))),pow=10**Math.floor(Math.log10(max/4)),step=Math.ceil(max/4/pow)*pow;
 const left=compact?37:56,top=12,base=h-28,span=w-left-17,count=points.length,space=span/count;
 const x=i=>left+space*(i+.5),y=v=>base-v/(step*4)*(base-top);
 let svg='';
 for(let i=0;i<=4;i++){
 const value=i*step/100,yy=y(i*step);
 svg+=`<path stroke="var(--border)" stroke-width="1" stroke-dasharray="4 5" d="M${left} ${yy}H${w-4}"/><text x="${left-9}" y="${yy+4}" text-anchor="end">${value>=1000?String(value/1000).replace('.',',')+'k':value}</text>`;
 }
 const jumps=Math.ceil(count/(compact?5:12));
 points.forEach((p,i)=>{if(!(i%jumps)&&i<=count-1)svg+=`<text text-anchor="middle" x="${x(i)}" y="${h-4}">${p.name}</text>`});
 for(const old of compare?[true,false]:[false])series.forEach((k,j)=>{
 const color=palette[k],arr=old?previous:points;
 let path='',last;
 arr.slice(0,count).forEach((p,i)=>{
 const v=p.v[k];if(v===null){last=null;return}
 const px=x(i),py=y(v);
 if(mode==='bars'&&!old){const bw=space*.8/series.length;svg+=`<rect class="bar" x="${px-space*.4+bw*j}" y="${py}" width="${Math.max(1,bw*.88)}" height="${base-py}" fill="${color}" stroke="none" rx="${Math.min(4,bw/4)}"/>`;return}
 if(!last)path+=`M${px},${py}`;
 else path+=`C${last[0]+space*.38},${last[1]} ${px-space*.38},${py} ${px},${py}`;
 last=[px,py];
 if(!old&&(count<15||i===count-1||arr[i+1]?.v[k]===null||arr[i-1]?.v[k]===null))svg+=`<circle cx="${px}" cy="${py}" r="3.5" fill="${color}" stroke="var(--surface)" stroke-width="1.5"/>`;
 });
 if(path)svg+=`<path d="${path}" stroke="${color}" ${old?'opacity=".57" stroke-dasharray="4 6"':'class="trace" pathLength="1"'}/>`;
 });
 plot.innerHTML=`<svg viewBox="0 0 ${w} ${h}" aria-hidden="true">${svg}<g id="guide"></g></svg><div id="tooltip" hidden></div>`;
 function show(i){
 chosen=Math.max(0,Math.min(count-1,i));const p=points[chosen],px=x(chosen),tip=$('tooltip');
 $('guide').innerHTML=`<path d="M${px} ${top}V${base}" stroke="var(--mut)" stroke-width="1" stroke-dasharray="3 4"/>`+series.map(k=>p.v[k]===null?'':`<circle cx="${px}" cy="${y(p.v[k])}" r="5" stroke="var(--surface)" fill="${palette[k]}" stroke-width="2"/>`).join('');
 tip.hidden=false;
 tip.innerHTML=`<b>${p.name}</b>`+[...series,3].map(k=>`<div class="row"><span>${dot(k)}${labels[k]}</span><b>${fmt(p.v[k],k)}</b></div>`).join('')+(compare&&previous[chosen]?`<small>Anterior · ${previous[chosen].name}</small>`+series.map(k=>`<div>${labels[k]} ${money(previous[chosen].v[k])}</div>`).join(''):'');
 tip.style.left=Math.max(0,Math.min(w-tip.offsetWidth,px+tip.offsetWidth+15<w?px+14:px-tip.offsetWidth-14))+'px';tip.style.top='0';
 }
 function hide(){if($('tooltip')){$('tooltip').hidden=true;$('guide').innerHTML=''}}
 plot.onpointermove=plot.onpointerdown=e=>show(Math.floor((e.clientX-plot.getBoundingClientRect().left-left)/space));
 plot.onpointerleave=e=>{if(e.pointerType==='mouse')hide()};
 plot.onblur=hide;
 plot.onkeydown=e=>{if(e.key==='Escape')hide();if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();show(chosen+(e.key==='ArrowLeft'?-1:1))}};
}
function rank(){
 const k=+$('sort').value,items=data.rows.map((v,i)=>({i,v})).sort((a,b)=>(b.v[k]??-1)-(a.v[k]??-1));
 const max=items[0].v[k]||1;
 $('rank').innerHTML='<div class="rank-list">'+items.map(({i,v})=>`<details><summary><img width="32" height="32" src="${photos[i]}" alt=""><span>${products[i][0]}</span><strong>${fmt(v[k],k)}</strong>${ico('down')}</summary>${[0,1,2,3,4].map(j=>'<div class="row"><span>'+labels[j]+'</span><b>'+fmt(v[j],j)+'</b></div>').join('')}</details>`).join('')+'</div><table><thead><tr><th>Produto</th>'+['Qtd.','Vendas','Custo','Lucro est.','Margem'].map(s=>`<th>${s}</th>`).join('')+'</tr></thead><tbody>'+items.map(({i,v})=>`<tr><td><img src="${photos[i]}" alt="">${products[i][0]}</td>`+[4,0,1,2,3].map(j=>`<td>${j===k?`<em style="--w:${100*v[j]/max}%">${fmt(v[j],j)}</em>`:fmt(v[j],j)}</td>`).join('')+'</tr>').join('')+'</tbody></table>';
}
function ring(){
 const channels=share==='channels',names=channels?['Balcão','Mesas','WhatsApp / digital']:['Pix','Crédito','Débito','Dinheiro'],vals=channels?data.ch:data.pay;
 document.querySelector('.share h2').textContent=channels?'Origem das vendas':'Vendas por pagamento';
 let offset=0;
 $('donut').innerHTML='<div class="ring"><svg viewBox="0 0 110 110">'+vals.map((n,k)=>{
 const v=n/data.tot[0]*100,part=`<circle data-ring="${k}" cx="55" cy="55" r="46" pathLength="100" stroke="${palette[k]}" stroke-dasharray="${Math.max(0,v-.8)} 100" stroke-dashoffset="${-offset}"/>`;offset+=v;return part
 }).join('')+'</svg><div id="center"></div></div>'+vals.map((n,k)=>`<button class="entry" data-ring="${k}">${dot(k)}${names[k]}<span>${money(n)}</span><b>${pct(n/data.tot[0]*100)}</b></button>`).join('');
 const select=k=>$('center').innerHTML=`<b>${pct(vals[k]/data.tot[0]*100)}</b><small>${names[k]}</small>`;
 all('[data-ring]').forEach(el=>el.onmouseenter=el.onclick=el.onfocus=()=>select(+el.dataset.ring));select(0)
}
function heat(){
 const max=Math.max(...data.heat.flat()),days=[...week.slice(1),week[0]];
 $('heat').innerHTML='<span></span>'+Array.from({length:7},(_,i)=>`<span>${10+i*2}h</span>`).join('')+data.heat.map((row,j)=>`<span>${days[j]}</span>`+row.map((n,i)=>`<button aria-label="${days[j]}, ${10+i*2}h, ${n} pedidos" style="--a:${.05+.92*n/max}" data-n="${n}" data-desc="${days[j]}, das ${10+i*2}h às ${12+i*2}h">${n}</button>`).join('')).join('');
 const cells=all('#heat button');
 function choose(el){cells.forEach(b=>b.setAttribute('aria-pressed',b===el));$('peak').textContent=(+el.dataset.n===max?'Pico de pedidos · ':'')+el.dataset.desc+' · '+el.dataset.n+' pedidos'}
 cells.forEach(el=>el.onfocus=el.onclick=()=>choose(el));choose(cells.find(el=>+el.dataset.n===max))
}
const alerts=['4 pedidos aguardam confirmação','2 produtos abaixo do estoque mínimo','3 contas vencidas'];
$('alerts').innerHTML=alerts.map((s,i)=>`<button data-act="alert" data-i="${i}">${ico(['receipt','shopping-bag','wallet'][i])}${s}${ico('chevron-right')}</button>`).join('');
const modal=$('modal');
function dialog(title,body){$('title').textContent=title;$('contents').innerHTML=body;if(!modal.open)modal.showModal()}
function menu(){const on=document.body.classList.toggle('menu');$('shade').hidden=!on;if(on)$('side').querySelector('button').focus()}
const presets={'Hoje':[0,0],'Ontem':[-1,-1],'Últimos 7 dias':[-6,0],'Últimos 30 dias':[-29,0],'Este mês':[-15,0],'Últimos 12 meses':[-349,0]};
const states={full:'Dados completos',partial:'Custos incompletos',empty:'Sem vendas',loading:'Carregando',error:'Erro de conexão'};
$('sort').onchange=rank;
function apply(a,b,name){
 start=a;end=b;range=name;
 if(['empty','loading','error'].includes(state))state='full';
 render();
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-act]');if(!b)return;
 const act=b.dataset.act;
 if(act==='menu')return menu();
 if(document.body.classList.contains('menu'))menu();
 if(act==='close')return modal.close();
 if(act==='states')return dialog('Cenários do protótipo','<p>Simulação do plano Completo. Nenhum dado real é enviado.</p>'+Object.entries(states).map(([k,s])=>`<button data-act="state" data-val="${k}">${ico(k===state?'circle-check':'chevron-right')}${s}</button>`).join(''));
 if(act==='state'||act==='home'){state=b.dataset.val||'full';render();window.scrollTo(0,0);return}
 if(act==='date')return dialog('Período de análise',Object.keys(presets).map(name=>`<button data-act="period">${name}</button>`).join('')+`<form id="dates"><label>Início<input type="date" required min="${iso(-364)}" max="${iso(0)}" value="${iso(start)}"></label><label>Fim<input type="date" required min="${iso(-364)}" max="${iso(0)}" value="${iso(end)}"></label><p role="alert" id="invalid"></p><button class="primary">Aplicar datas</button></form>`);
 if(act==='period')return apply(...presets[b.textContent],b.textContent);
 if(act==='compare'){compare=!compare;render();return}
 if(['lines','bars','grid'].includes(act)){mode=act;chart();return}
 if(act==='key'){const i=+b.dataset.k;if(hidden.has(i))hidden.delete(i);else if(hidden.size<2)hidden.add(i);else return;chart();$('keys').children[i].focus({preventScroll:true});return}
 if(['channels','payments'].includes(act)){share=act;ring();all('.share button[data-act]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.act===act));return}
 if(act==='info')return dialog('Como ler os números','<p>Vendas incluem produtos de pedidos não cancelados, sem taxa de entrega.</p><p>O custo estimado usa o custo atual de cada item multiplicado pela quantidade vendida. Mudanças no cadastro podem alterar estimativas passadas.</p><p>Lucro bruto estimado = vendas menos custos dos produtos. A margem divide esse resultado pelas vendas. Despesas operacionais e impostos não estão deduzidos.</p><p>As variações usam o período anterior de mesma duração. Na visão de 12 meses, o comparativo usa as mesmas datas do ano anterior. Os dados são fictícios.</p>');
 if(act==='alerts')return dialog('Atenção ao negócio',$('alerts').innerHTML);
 if(act==='alert')return dialog(alerts[b.dataset.i],'<p>'+['Pedidos #121, #122, #123 e #124. Confira os pedidos antes de enviar à cozinha.','Pão brioche · 8 unidades de 20 mínimas.<br>Frango · 3 kg de 5 kg mínimos.','R$ 318,00 vencidos em três lançamentos. Confira os recebimentos antes de entrar em contato.'][b.dataset.i]+'</p><button class="primary" data-act="close">Voltar ao painel</button>');
 if(act==='link')dialog(b.textContent.replace(/\d+$/,''),'<p>Esta área fica fora da prévia do dashboard. A navegação mostra onde ela continuará disponível.</p><button class="primary" data-act="close">Voltar ao dashboard</button>');
});
document.addEventListener('submit',e=>{
 e.preventDefault();const [a,b]=[...e.target.querySelectorAll('input')].map(el=>(el.valueAsNumber-today)/day);
 if(a>b){$('invalid').textContent='A data final precisa ser igual ou posterior ao início.';return}
 apply(a,b,br(a)+' a '+br(b));
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&document.body.classList.contains('menu'))menu()});
window.addEventListener('resize',()=>{if(!$('dash').hidden)chart()});
render();