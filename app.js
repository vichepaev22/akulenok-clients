'use strict';
const $=id=>document.getElementById(id);
const esc=x=>String(x??'').replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
const demo=location.hash==='#demo';
const plans={'1':'Разовое посещение','5':'Абонемент · 5 занятий','10':'Абонемент · 10 занятий'};
const labels={idle:'Не отправлено',queued:'В очереди',sent:'Отправлено',ack:'Подтверждено',failed:'Ошибка',unknown:'Требует проверки'};
const iso=d=>d.toISOString().slice(0,10);
const date=d=>new Date(d+'T00:00:00Z');
const plus=(d,i)=>iso(new Date(+date(d)+86400000*i));
const dow=d=>(date(d).getUTCDay()+6)%7;
const fmt=(d,params={day:'numeric',month:'long'})=>date(d).toLocaleDateString('ru-RU',{...params,timeZone:'UTC'});
const clock=sec=>sec?new Date(sec*1000).toLocaleString('ru-RU',{timeZone:'Asia/Yekaterinburg',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}):'—';
const localTime=sec=>new Date(sec*1000+18000000).toISOString().slice(0,16);
const pad=n=>String(n).padStart(2,'0');
const times=Array.from({length:25},(_,i)=>pad(9+Math.floor(i/2))+':'+(i%2?'30':'00'));
const dialog=$('dialog');
let data={slots:[],clients:[]},token='',today='',focusDay='',mode='week',days=[],timer,selected='',busy=false,drag=null;
const client=id=>data.clients.find(x=>x.id===String(id));
const future=s=>s.slot>localTime(data.now);
const available=()=>data.slots.filter(s=>days.includes(s.slot.slice(0,10))&&future(s)&&['idle','failed'].includes(s.state));
const dot=s=>'<i class="dot"></i>'+esc(labels[s]);
function toast(msg){
 $('toast').textContent=msg;$('toast').hidden=false;
 clearTimeout(timer);timer=setTimeout(()=>$('toast').hidden=true,4200);
}
function show(html){
 dialog.innerHTML='<button class="close" aria-label="Закрыть">×</button>'+html;
 dialog.querySelector('.close').onclick=()=>dialog.close();
 if(!dialog.open)dialog.showModal();
}
function seed(){
 const now=Date.now()/1000,day=plus(localTime(now).slice(0,10),1);
 const clients=['Волкова Анна','Козлов Артём','Кузнецова Ирина','Орлова Вера','Петрова Ольга','Соколова Дарья','Смирнов Павел','Иванова Дарья','Исаева Анна','Семенов Олег','Фёдорова Юлия','Егорова Инна'].map((name,i)=>{
  const plan=['1','5','10'][i%3];
  return {id:String(i+1),name,entered:now-864000,last:now-900*i,visits:2,phone:'Тестовый контакт',catalog:now-6000,pending:i===10,selected:plan,plan,payments:[{day:plus(day,-4),plan,end:plan==='1'?'':plus(day,plan==='5'?25:55)}]};
 });
 const slots=clients.map((x,i)=>({actor:x.id,version:'v'+i,slot:plus(day,i%5)+'T'+['09:00','12:00','10:00','13:30','09:30','11:30','10:00','14:00','12:30','15:00','15:30','16:00'][i],state:['sent','ack','idle','ack','idle'][i%5],notice:'n'+i}));
 return {clients,slots,now};
}
function practice(op,d){
 const slots=data.slots,item=slots.find(s=>s.version===d.version);
 if(op==='history')return {events:[{time:clock(data.now-6000),text:'MAX принял сообщение с тарифами'},{time:clock(data.now-864000),text:'Первый вход в бот'}]};
 if(op==='remove')data.slots=slots.filter(x=>x!==item);
 if(op==='add'||op==='move'){
  if(!times.includes(d.slot.slice(11)))throw Error('Начало занятий с 09:00 до 21:00');
  if(slots.some(x=>x.slot===d.slot))throw Error('Время занято');
  if(op==='move'&&!item)throw Error('Расписание уже изменилось');
  if(item)slots.splice(slots.indexOf(item),1);
  slots.push({slot:d.slot,actor:item?item.actor:d.id,state:'idle',version:String(Date.now())});
 }
 if(op==='notify')for(const s of slots.filter(s=>d.versions.includes(s.version))){s.state='sent';s.notice='sim'+Date.now();}
 if(op==='ack')item.state='ack';
 return data;
}
async function request(op,d={}){
 if(demo)return practice(op,d);
 const headers={'Content-Type':'application/json'};
 if(token)headers.Authorization='Bearer '+token;
 const r=await fetch('https://31.76.80.185/akulenok/api',{method:'POST',headers,body:JSON.stringify({op,...d}),cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(15000)});
 if(r.status===401){token='';dialog.close();$('desk').hidden=true;$('gate').hidden=false;data={clients:[],slots:[]};$('grid').replaceChildren();$('people').replaceChildren();dialog.replaceChildren()}
 if(!r.headers.get('content-type')?.includes('application/json'))throw Error('Сервер недоступен. Обновите расписание.');
 const result=await r.json();
 if(!r.ok)throw Error(result.error||'Обновите расписание');
 return result;
}
async function update(op='list',fields={},message='',done=null){
 if(busy)return;
 busy=true;
 try{
  const result=await request(op,fields);
  if(!token&&!demo)return;
  if(drag&&op==='list')return;
  today=localTime(result.now).slice(0,10);
  if(!focusDay)focusDay=demo?plus(today,1):today;
  const reset=!data.now,changed=JSON.stringify(result.slots)!==JSON.stringify(data.slots)||JSON.stringify(result.clients)!==JSON.stringify(data.clients);
  data=result;
  $('desk').hidden=false;$('gate').hidden=true;
  $('status').textContent=demo?'Пример · без отправки в MAX':'Обновлено в '+clock(data.now).slice(-5);
  if(op!=='list')dialog.close();
  if(reset||changed||op!=='list'||demo){people();render(reset)}
  if(message)toast(message);
  if(done)done();
 }catch(e){
  $('status').textContent='Нет связи · обновите данные';
  if(dialog.open)dialog.close();
  toast(e.message);$('err').textContent=e.message;
 }finally{busy=false}
}
function people(){
 const q=$('search').value.toLowerCase().trim(),box=$('people'),y=box.scrollTop;
 const expanded=[...box.querySelectorAll('details[open]')].map(e=>e.dataset.plan);
 $('sum').textContent=data.clients.length;
 box.innerHTML=[...Object.keys(plans),''].map(k=>{
  const list=data.clients.filter(x=>(x.plan||'')===k&&[x.name,x.phone,x.id,x.username].join(' ').toLowerCase().includes(q)).sort((a,b)=>a.name.localeCompare(b.name,'ru'));
  if(!list.length&&(!k||q))return '';
  return '<details data-plan="'+k+'" '+(q||expanded.includes(k)||!box.children.length?'open':'')+'><summary><span>'+list.length+'</span>'+ (plans[k]||'Без покупки')+'</summary>'+list.map(x=>'<button data-client="'+esc(x.id)+'" draggable="'+!!x.phone+'"><i>'+esc(x.name.split(' ').map(n=>n[0]).slice(0,2).join(''))+'</i>'+esc(x.name)+(x.pending?' •':'')+'</button>').join('')+'</details>';
 }).join('')||'<p>Совпадений нет</p>';
 box.scrollTop=y;
}
function slotButton(s){
 return '<button class="slot '+s.state+'" title="'+esc(labels[s.state])+'" draggable="'+(future(s)&&s.state!=='queued')+'" data-key="'+esc(s.version)+'"><i class="dot"></i>'+s.slot.slice(11)+' '+esc(client(s.actor)?.name)+'</button>';
}
function render(reset=true){
 const m=focusDay.slice(0,7)+'-01',base=mode==='month'?m:focusDay;
 const first=mode==='day'?base:plus(base,-dow(base)),len=mode==='month'?42:mode==='week'?7:1;
 const visible=Array.from({length:len},(_,i)=>plus(first,i));
 days=visible.filter(d=>mode!=='month'||d.slice(0,7)===m.slice(0,7));
 $('range').textContent=mode==='month'?fmt(m,{month:'long',year:'numeric'}):mode==='day'?fmt(base,{day:'numeric',month:'long',year:'numeric'}):fmt(first)+' — '+fmt(visible.at(-1),{day:'numeric',month:'long',year:'numeric'});
 $('info').textContent=demo?'Демо · вымышленные клиенты':'Время бассейна · UTC+5';
 document.querySelectorAll('[data-mode]').forEach(x=>x.classList.toggle('selected',x.dataset.mode===mode));
 const slots=data.slots.filter(s=>days.includes(s.slot.slice(0,10)));
 $('legend').innerHTML=['idle','sent','ack','queued','failed','unknown'].map(k=>{
  const n=slots.filter(s=>s.state===k).length;
  return n||['idle','sent','ack'].includes(k)?'<span class="'+k+'">'+dot(k)+' · '+n+'</span>':'';
 }).join('');
 const a=available();
 $('send').disabled=!a.length;$('send').textContent='Уведомить всех · '+a.length;
 const g=$('grid'),y=g.scrollTop,x=g.scrollLeft;
 let html='<div class="grid '+mode+'" style="grid-template-columns:'+(mode==='month'?'':'54px ')+'repeat('+(mode==='day'?1:7)+',minmax(0,1fr))">';
 if(mode==='month'){
  html+=['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(n=>'<div class="head">'+n+'</div>').join('');
  for(const d of visible){
   const list=data.slots.filter(s=>s.slot.startsWith(d));
   html+='<div data-day="'+d+'" class="month '+(d===today?'today':days.includes(d)?'':'dim')+'"><b>'+Number(d.slice(8))+'</b>'+list.slice(0,3).map(slotButton).join('')+(list.length>3?'Ещё '+(list.length-3):'')+'</div>';
  }
 }else{
  html+='<div class="head">Часы</div>'+days.map(d=>'<button class="head '+(d===today?'today':'')+'" data-day="'+d+'">'+fmt(d,{weekday:'short',day:'numeric'})+'</button>').join('');
  const byTime=new Map(slots.map(s=>[s.slot,s]));
  for(const t of times){
   html+='<div class="time">'+t+'</div>';
   for(const d of days){
    const at=d+'T'+t,s=byTime.get(at);
    html+=s?'<div class="cell">'+slotButton(s)+'</div>':'<button class="cell empty" data-at="'+at+'" aria-label="'+at+'" '+(at<=localTime(data.now)?'disabled':'')+'>+</button>';
   }
  }
 }
 if(mode!=='month')html+='<div class="time closeTime">21:30</div><div class="finish" style="grid-column:2/-1">Конец рабочего дня</div>';
 g.innerHTML=html+'</div>';
 g.scrollTop=reset?0:y;
 g.scrollLeft=reset?0:x;
}
async function card(id){
 const c=client(id);if(!c)return;
 selected=id;$('desk').classList.remove('show');
 const purchases=c.payments.map(x=>esc(x.day)+' · '+esc(plans[x.plan])+' · '+esc(x.amount)+' ₽'+(x.end?' · по '+esc(x.end):'')).join('<br>');
 show('<h2>'+esc(c.name)+'</h2><p>'+esc(c.phone||'Телефон ожидается')+'</p>'+
 '<p>Первый вход · '+clock(c.entered)+'<br>Последнее действие клиента · '+clock(c.last)+'<br>Запусков · '+c.visits+'<br>Тарифы приняты MAX · '+clock(c.catalog)+'<br>Запрос ссылки · '+clock(c.link)+' '+esc(plans[c.selected]||'')+'</p>'+
 (c.pending?'<p class="danger">Нужна сверка с банком</p>':'')+'<h3>Подтверждённые покупки</h3><p>'+(purchases||'Пока нет отметок')+'</p>'+
 (c.phone?'<button class="main" id="book">Записать на занятие</button>':'')+
 '<h3>Занятия</h3>'+data.slots.filter(s=>s.actor===id).map(s=>'<button class="line" data-key="'+esc(s.version)+'">'+esc(s.slot.replace('T',' '))+' · '+dot(s.state)+'</button>').join('')+
 '<h3>История действий</h3><div id="events"></div><button id="more">Показать ещё</button>');
 if($('book'))$('book').onclick=()=>editor({id});
 let offset=0;
 const more=$('more');
 more.onclick=async()=>{
  more.disabled=true;
  try{
   const {events}=await request('history',{id,offset});
   if(!more.isConnected)return;
   $('events').insertAdjacentHTML('beforeend',events.map(e=>'<div class="history"><small>'+esc(e.time)+'</small>'+esc(e.text)+'</div>').join(''));
   offset+=events.length;more.hidden=events.length<100;
  }catch(e){more.textContent='Загрузить ещё раз';toast(e.message)}
  finally{more.disabled=false}
 };
 more.click();
}
function lesson(version){
 const s=data.slots.find(x=>x.version===version);
 if(!s)return toast('Обновите расписание');
 const can=future(s)&&s.state!=='queued';
 show('<h2>'+esc(client(s.actor)?.name)+'</h2><p>'+fmt(s.slot.slice(0,10),{day:'numeric',month:'long',year:'numeric'})+' · '+s.slot.slice(11)+' – '+new Date(+new Date(s.slot+'Z')+1800000).toISOString().slice(11,16)+'</p><p class="'+s.state+'">'+dot(s.state)+'<br>В очереди с '+clock(s.sent_at)+'<br>Подтверждено родителем · '+clock(s.ack_at)+'</p>'+
 (can&&s.state!=='ack'?'<button id="one" class="main">'+(s.notice?'Направить повторно':'Уведомить родителя')+'</button>':'')+
 (demo&&s.state==='sent'?'<button id="mock">Демо · подтвердить за родителя</button>':'')+
 '<div class="line"><button id="details">Карточка клиента</button>'+(can?'<button id="change">Перенести</button><button id="remove" class="danger">Снять запись</button>':'')+'</div>');
 $('details').onclick=()=>card(s.actor);
 if($('one'))$('one').onclick=()=>notify([s],s.notice);
 if($('mock'))$('mock').onclick=()=>update('ack',{version});
 if(can){
  $('change').onclick=()=>editor({version});
  $('remove').onclick=()=>{if(confirm('Снять запись на '+s.slot.replace('T',' ')+'? Родитель не получит сообщение об отмене.'))update('remove',{version},'Запись снята')};
 }
}
function editor({id,version,slot}){
 const item=data.slots.find(s=>s.version===version);
 if(version&&!item)return toast('Занятие уже перенесено');
 const who=item?item.actor:id||selected;
 const value=slot||item?.slot||plus(focusDay>today?focusDay:today,focusDay>today?0:1)+'T10:00';
 const clients=data.clients.filter(x=>x.phone).sort((a,b)=>a.name.localeCompare(b.name,'ru'));
 if(!clients.length)return toast('Для записи нужен клиент с подтверждённым номером');
 show('<h2>'+(item?'Перенести занятие':'Новое занятие')+'</h2><label>Клиент<select id="who" '+(item?'disabled':'')+'><option value="">Выберите клиента</option>'+clients.map(c=>'<option value="'+esc(c.id)+'" '+(c.id===who?'selected':'')+'>'+esc(c.name)+' · '+esc(c.phone.slice(-4))+'</option>').join('')+'</select></label><label>Дата<input type="date" min="'+today+'" id="when" value="'+value.slice(0,10)+'"></label><label>Начало · Новый Уренгой<select id="hour">'+times.map(t=>'<option '+(value.slice(11)===t?'selected':'')+'>'+t+'</option>').join('')+'</select></label><p>Занятие длится 30 минут. Уведомление отправляется отдельно.</p><button class="main" id="save">'+(item?'Подтвердить перенос':'Записать')+'</button>');
 $('save').onclick=()=>{
  const uid=$('who').value,stamp=$('when').value+'T'+$('hour').value;
  if(!times.includes($('hour').value)||!uid||!$('when').value||stamp<=localTime(data.now))return toast('Выберите клиента и будущее время');
  if(data.slots.some(s=>s.slot===stamp))return toast('Время уже занято');
  focusDay=stamp.slice(0,10);
  update(item?'move':'add',{version,id:uid,slot:stamp},'Запись сохранена');
 };
}
function notify(rows,repeat=''){
 if(!rows.length)return;
 const title=repeat?'Повторить сообщение?':'Отправить уведомления?';
 const versions=rows.map(s=>s.version);
 show('<h2>'+title+'</h2><p>'+(demo?'Тестовый режим. ': 'В MAX. ')+new Set(rows.map(s=>s.actor)).size+' чел. · '+rows.length+' занятий</p>'+rows.map(s=>'<div class="history">'+esc(s.slot.replace('T',' '))+' · '+esc(client(s.actor)?.name)+'</div>').join('')+'<button class="main" id="ok">'+(demo?'Имитировать отправку':'Отправить в MAX')+'</button>');
 $('ok').onclick=()=>update('notify',{versions,repeat},demo?'Демо · отправлено':'Добавлено в очередь · '+versions.length);
}
$('login').onsubmit=async e=>{
 e.preventDefault();$('err').textContent='';
 try{token=(await request('login',{code:$('code').value.trim()})).token;$('code').value='';await update()}
 catch(ex){$('err').textContent=ex.message}
};
$('search').oninput=people;
$('send').onclick=()=>notify(available());
$('open').onclick=()=>$('desk').classList.toggle('show');
$('out').onclick=async()=>{try{if(!demo)await request('logout')}finally{location.replace(location.pathname);location.reload()}};
$('today').onclick=()=>{focusDay=today;render()};
for(const d of [-1,1])$(d===1?'next':'prev').onclick=()=>{
 const v=date(focusDay);
 if(mode==='month'){v.setUTCDate(1);v.setUTCMonth(v.getUTCMonth()+d);focusDay=iso(v)}
 else focusDay=plus(focusDay,mode==='week'?d*7:d);
 render();
};
document.addEventListener('click',e=>{
 const el=e.target.closest('[data-key],[data-day],[data-mode],[data-client],[data-at]');
 if(!el)return;
 const d=el.dataset;
 if(d.key)return lesson(d.key);
 if(d.client)return card(d.client);
 if(d.at)return editor({slot:d.at});
 if(d.day)focusDay=d.day;
 mode=d.mode||'day';render();
});
let pointer=null,frame=0,highlight=null,ghost=null;
function targetAt(x,y){
 const el=document.elementFromPoint(x,y)?.closest('[data-at]:enabled,[data-day]');
 if(!el||!drag)return null;
 if(el.dataset.day&&!drag.version&&mode!=='month')return null;
 return el;
}
function paint(){
 if(!drag||!pointer)return;
 const {x,y}=pointer,grid=$('grid'),bounds=grid.getBoundingClientRect();
 const speed=(p,a,b)=>p<a+34?-8:p>b-34?8:0;
 if(x>=bounds.left&&x<=bounds.right&&y>=bounds.top&&y<=bounds.bottom){
  grid.scrollTop+=speed(y,bounds.top,bounds.bottom);
  grid.scrollLeft+=speed(x,bounds.left,bounds.right);
 }
 const el=targetAt(x,y);
 if(el!==highlight){
  highlight?.classList.remove('over');highlight=el;el?.classList.add('over');
 }
 ghost.style.left=Math.max(2,Math.min(x+12,innerWidth-ghost.offsetWidth-5))+'px';
 ghost.style.top=Math.max(2,y-ghost.offsetHeight-12)+'px';
 ghost.textContent=(el?.dataset.at?.slice(11)||'')+' '+pointer.name;
 frame=requestAnimationFrame(paint);
}
function clearDrag(){
 if(!pointer)return;
 cancelAnimationFrame(frame);
 ghost?.remove();ghost=null;highlight?.classList.remove('over');highlight=null;
 pointer.el.classList.remove('lifting');
 document.body.classList.remove('dragging');
 if(pointer.mobile)$('desk').classList.add('show');
 pointer=null;drag=null;
}
function dropAt(source,el){
 const current=source.version&&data.slots.find(s=>s.version===source.version);
 if(source.version&&!current)return toast('Обновите расписание');
 if(!el)return toast('Выберите свободное время');
 if(!el.dataset.at&&!current)return editor({id:source.id,slot:el.dataset.day+'T10:00'});
 const stamp=el.dataset.at||el.dataset.day+current.slot.slice(10);
 if(stamp===current?.slot)return;
 if(stamp<=localTime(data.now))return toast('Выберите будущее время');
 if(data.slots.some(s=>s.slot===stamp))return toast('Время занято');
 const id=current?current.actor:source.id;
 const msg=(current?'Перенесено':'Записано')+' · '+client(id).name+' · '+fmt(stamp.slice(0,10))+' в '+stamp.slice(11);
 update(current?'move':'add',{version:source.version,id,slot:stamp},msg,()=>{
  const saved=data.slots.find(x=>x.actor===id&&x.slot===stamp);
  if(!saved)return;
  const undo=document.createElement('button');
  undo.textContent='Отменить';
  undo.onclick=()=>{
   undo.disabled=true;
   update(current?'move':'remove',{version:saved.version,slot:current?.slot},'Изменение отменено');
  };
  $('toast').append(undo);
 });
}
document.addEventListener('dragstart',e=>e.preventDefault());
document.addEventListener('pointerdown',e=>{
 const el=e.target.closest('[draggable=true]');
 if(e.pointerType==='touch'&&el?.dataset.client&&!e.target.closest('i'))return;
 if(!el||!e.isPrimary||e.button!==0||dialog.open)return;
 pointer={el,pid:e.pointerId,x:e.clientX,y:e.clientY,name:el.innerText.trim(),mobile:false};
});
document.addEventListener('pointermove',e=>{
 if(!pointer||e.pointerId!==pointer.pid)return;
 const p=pointer;
 if(!drag){
  if(Math.hypot(e.clientX-p.x,e.clientY-p.y)<6)return;
  if(busy){clearDrag();return toast('Дождитесь обновления и повторите перенос')}
  const el=p.el;
  drag={id:el.dataset.client,version:el.dataset.key};
  p.mobile=$('desk').classList.contains('show');
  if(p.mobile)$('desk').classList.remove('show');
  document.body.setPointerCapture(e.pointerId);
  el.classList.add('lifting');document.body.classList.add('dragging');
  ghost=document.createElement('div');ghost.className='ghost';document.body.append(ghost);
  frame=requestAnimationFrame(paint);
 }
 p.x=e.clientX;p.y=e.clientY;
});
document.addEventListener('pointerup',e=>{
 if(!pointer||e.pointerId!==pointer.pid)return;
 const source=drag,el=targetAt(e.clientX,e.clientY),mobile=pointer.mobile;
 clearDrag();
 if(source){
  if(mobile&&el)$('desk').classList.remove('show');
  dropAt(source,el);
 }
});
document.addEventListener('pointercancel',clearDrag);
window.addEventListener('blur',clearDrag);
document.addEventListener('keydown',e=>{if(e.key==='Escape')clearDrag()});
document.addEventListener('keydown',e=>{if(e.key==='Escape')$('desk').classList.remove('show')});
$('status').onclick=()=>update();
window.onhashchange=()=>location.reload();
if(demo){data=seed();focusDay=plus(localTime(data.now).slice(0,10),1);update();$('info').textContent='Демо · вымышленные клиенты'}
setInterval(()=>{if(token&&!document.hidden&&!drag&&!busy)update()},12000);
