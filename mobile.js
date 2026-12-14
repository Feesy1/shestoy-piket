'use strict';
(()=>{
const $=id=>document.getElementById(id);
const canvas=$('canvas'),stage=$('stage'),surface=$('surface'),pad=$('pad'),splash=$('splash'),retry=$('retry');
const touchDevice=matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>0;
const zones=['Блокпост «Рубеж»','Перегон «Чёрная»','Площадь Связи','Ремонтное депо','Машинный зал','Караул'];
const seen=new Set(),pending=new Set();
let engine,mode='',zone=-1,tool='',layout='',tray=false,focus=false,melee=false,drag=false,aim=false,shoot=false,dirty=false;
let ax=0,ay=0,px=.71,py=.55,events=[],active=new Map(),initial=true,lastTime=0;
function progress(label,amount){
 const p=Math.min(100,Math.max(0,Math.round(amount||0)));
 $('status').textContent=label;
 $('percent').textContent=p?p+'%':'';
 $('fill').style.width=Math.max(1,p)+'%';
 $('portraitProgress').textContent=(label+(p?'  ·  '+p+'%':''));
}
function problem(message,again){
 document.body.classList.add('failure');
 splash.hidden=false;
 progress(message,0);
 retry.hidden=false;
 retry.onclick=()=>{document.body.classList.remove('failure');retry.hidden=true;again();};
}
async function download(id){
 if(pending.has(id)||seen.has(id))return;
 pending.add(id);
 splash.hidden=false;retry.hidden=true;
 reset();
 const controller=new AbortController();
 let timer;
 const heartbeat=()=>{clearTimeout(timer);timer=setTimeout(()=>controller.abort(),35000)};
 try{
  progress(zones[id],1);
  heartbeat();
  const response=await fetch('zone'+id+'.pck',{signal:controller.signal});
  if(!response.ok)throw Error('HTTP '+response.status);
  const bytes=Number(response.headers.get('content-length'))||0;
  let pack;
  if(response.body&&bytes&&!response.headers.has('content-encoding')){
   const stream=response.body.getReader();
   pack=new Uint8Array(bytes);
   let pos=0;
   for(;;){
    const part=await stream.read();if(part.done)break;
    heartbeat();
    pack.set(part.value,pos);pos+=part.value.byteLength;
    progress(zones[id],94*pos/bytes);
   }
   if(pos!==bytes)throw Error('Incomplete file');
  }else pack=new Uint8Array(await response.arrayBuffer());
  if(pack.length<4||pack[0]!==71||pack[1]!==68||pack[2]!==80||pack[3]!==67)throw Error('Invalid pack');
  engine.copyToFS('/tmp/zone'+id+'.pck',pack);
  seen.add(id);
 }catch(e){
  console.warn('Zone',id,String(e));
  problem('Нет связи. Проверьте интернет.',()=>download(id));
 }finally{clearTimeout(timer);pending.delete(id)}
}
const web=window.PiketWeb={
 touch:touchDevice,width:0,height:0,
 settings(fps,buttons){
   this.fps=fps;
   document.body.dataset.buttons=String(buttons);
 },
 read(){
  if(!dirty&&!events.length)return '';
  dirty=false;
  const data=JSON.stringify([ax,ay,aim,px,py,shoot,focus,melee,events]);events=[];
  return data;
 },
 ask:download,
 ready(id){return seen.has(id)},
 preparing(id){progress(zones[id],98)},
 fail(id){seen.delete(id);problem('Локация не открылась',()=>download(id))},
 enter(){splash.hidden=true},
 started(){
  initial=false;
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    if(!pending.size)splash.hidden=true;
    $('portraitProgress').textContent='Игра готова';
  }));
 },
 state(next,id,kind,label,count,side,tape,med,filters,light,mask){
  this.face=side;
  const key=next+'|'+id+'|'+kind+'|'+this.touch;
  if(key!==layout){
    reset();mode=next;zone=id;tool=kind;layout=key;tray=false;
    document.body.dataset.mode=mode;document.body.dataset.zone=String(id);document.body.dataset.tool=tool;
    document.body.classList.toggle('touch',this.touch);
    render();
  }
  if($('replay'))$('replay').hidden=!tape;
  if($('tray')){
    if($('heal').dataset.qty!==String(med))$('heal').dataset.qty=med;
    if($('filter').dataset.qty!==String(filters))$('filter').dataset.qty=filters;
    $('light').classList.toggle('enabled',Boolean(light));
    $('mask').classList.toggle('enabled',Boolean(mask));
  }
  const action=$('use');
  if(action){
    if(action.textContent!==label)action.textContent=label;
    action.hidden=!label;
    $('switch').hidden=count<2;
  }
 }
};
function fit(){
 const w=stage.clientWidth,h=stage.clientHeight;
 const portrait=web.touch&&h>w;
 const width=portrait?h:w,height=portrait?w:h;
 if(!width||!height)return;
 const d=Math.min(window.devicePixelRatio||1,web.touch?1080/height:2160/height,(web.touch?2560:4096)/width);
 const x=Math.round(width*d/2)*2,y=Math.round(height*d/2)*2;
 if(x!==web.width||y!==web.height){
   web.width=x;web.height=y;
   if(canvas.width!==x)canvas.width=x;
   if(canvas.height!==y)canvas.height=y;
   reset();
 }
 if(portrait&&mode)blurGame();
}
function reset(){
 active.clear();drag=aim=shoot=melee=focus=false;
 ax=ay=0;events=[];dirty=true;
 if($('thumb'))$('thumb').style.transform='';
 document.querySelectorAll('#pad .on,#stick.active').forEach(el=>el.classList.remove('on','active'));
}
function blurGame(){
 reset();
 if(mode==='play'||mode==='evac'||(mode==='practice'&&!tool))events.push(['blur']);
}
async function fullscreen(){
 try{
  if(document.fullscreenElement){await document.exitFullscreen();return;}
  if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen({navigationUI:'hide'});
  else if(document.documentElement.webkitRequestFullscreen)document.documentElement.webkitRequestFullscreen();
  if(web.touch&&screen.orientation&&screen.orientation.lock)await screen.orientation.lock('landscape').catch(()=>{});
 }catch(e){if(innerHeight>innerWidth)$('portraitProgress').textContent='Поверните телефон и отключите блокировку ориентации';}
 finally{fit();canvas.focus({preventScroll:true});}
}
function launch(){
 document.body.classList.toggle('touch',web.touch);
 fit();
 let sizeTicket;
 const sized=()=>{clearTimeout(sizeTicket);sizeTicket=setTimeout(fit,110)};
 addEventListener('resize',sized);
 addEventListener('orientationchange',()=>setTimeout(fit,350));
 document.addEventListener('fullscreenchange',fit);
 if(window.visualViewport)visualViewport.addEventListener('resize',sized);
 if(window.ResizeObserver)new ResizeObserver(sized).observe(stage);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)blurGame()});
 addEventListener('pagehide',blurGame);
 addEventListener('blur',blurGame);
 addEventListener('contextmenu',e=>e.preventDefault());
 $('full').innerHTML=icon('full');
 $('full').onclick=$('rotate').onclick=fullscreen;
 if(!document.fullscreenEnabled&&!document.documentElement.webkitRequestFullscreen){
   $('full').hidden=true;$('rotate').hidden=true;
 }
 if(typeof Engine==='undefined'){problem('Нет связи с сервером',()=>location.reload());return}
 const unlock=()=>{
   if(web.audio && web.audio.state!=='running')web.audio.resume().catch(()=>{});
 };
 for(const name of ['pointerdown','pointerup','touchend','keydown'])addEventListener(name,unlock,{capture:true,passive:true});
 const missing=Engine.getMissingFeatures({threads:false});
 if(missing.length){problem('Нужен браузер с WebGL 2. Откройте ссылку в Chrome или Safari.',()=>location.reload());return}
 canvas.addEventListener('webglcontextlost',()=>problem('Память графики исчерпана. Перезапустите игру.',()=>location.reload()));
 engine=new Engine({executable:'index',canvas,canvasResizePolicy:0,gdextensionLibs:[],ensureCrossOriginIsolationHeaders:false,
   fileSizes:{'index.wasm':38034280,'index.pck':55261344},
   onProgress:(n,t)=>{
    if(!initial||pending.size)return;
    const percent=t?n/t*100:0;
    progress(percent>=99?'Запускаем игру':'Загружаем игру',Math.min(97,percent));
   },onExit:()=>problem('Смена завершена',()=>location.reload())});
 engine.startGame().then(()=>{if(initial&&!pending.size)progress('Открываем блокпост',99)}).catch(e=>{
  console.error(String(e));problem('Не удалось загрузить игру. Откройте ссылку в Chrome или Safari.',()=>location.reload());
 });
}
const shapes={
 full:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
 pause:'M8 5v14m8-14v14M6 5h4v14H6zM14 5h4v14h-4z',
 jump:'M12 19V4m-7 7 7-7 7 7M5 21h14',
 dodge:'M4 13a8 8 0 1 1 3 6M4 7v7h6m6-4-4-2-3 4 3 4 5-2',
 shoot:'M12 2v5m0 10v5M2 12h5m10 0h5M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 11v2m-1-1h2',
 reload:'M20 8A9 9 0 0 0 4 6l-1 4m0-5v5h5m-4 6a9 9 0 0 0 16 2l1-4m0 5v-5h-5M10 15V9l2-3 2 3v6z',
 melee:'M3 9V6a2 2 0 0 1 4 0v3-5a2 2 0 0 1 4 0v5-4a2 2 0 0 1 4 0v4-2a2 2 0 0 1 4 .5V13l-2 4v4H6v-4l-3-4zM19 11l-6-2a2 2 0 0 0-2 4l4 2M6 17h11',
 bag:'M5 21H3V10a7 7 0 0 1 7-7h4a7 7 0 0 1 7 7v11H5ZM9 3V1h6v2M7 8h10M6 21v-7a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v7M7 16h10m-3 0v2',
 switch:'M3 7h17l-4-4m4 14H3l4 4',
 heal:'M5 4h14l2 2v12l-2 2H5l-2-2V6zM10 7h4v3h3v4h-3v3h-4v-3H7v-4h3z',
 light:'m4 17 7-7 1-5 3-3 7 7-3 3-5 1-7 7zM11 10l3 3m-2-8 7 7M3 16l5 5',
 mask:'M12 2a9 9 0 0 0-9 9l2 6 4 2m3-17a9 9 0 0 1 9 9l-2 6-4 2M6 8h4v4H6zM14 8h4v4h-4zM16 17.5a4 4 0 1 1-8 0 4 4 0 0 1 8 0M11 17h2',
 filter:'M4 7h16v13H4zM8 7V3h8v4M4 11h16M8 14v3m4-3v3m4-3v3',
 journal:'M5 3h15v18H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2M7 3v18m4-13h6m-6 5h4',
 left:'M20 12H4m7-7-7 7 7 7',right:'M4 12h16m-7-7 7 7-7 7',
 up:'M12 21V3m-7 7 7-7 7 7',down:'M12 3v18m-7-7 7 7 7-7'
};
function icon(id){return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+shapes[id]+'"/></svg>';}
function control(id,label,cls='circle',key=id,parent=pad){
 const b=document.createElement('button');
 b.id=id;b.dataset.key=key;b.className=cls;b.title=label;b.setAttribute('aria-label',label);
 b.innerHTML=cls.includes('pill')?label:(icon(id)+(parent.id==='tray'?label:''));
 parent.append(b);
 return b;
}
function group(id,type='tools'){
 const box=document.createElement('div');box.id=id;box.className=type;pad.append(box);return box;
}
function render(){
 pad.replaceChildren();
 if(!web.touch)return;
 const small=(id,label)=>control(id,label,'circle small');
 const pill=(id,label,key,parent)=>control(id,label,'pill',key,parent);
 if(mode==='play'&&!tool||mode==='practice'&&!tool){
  const stick=group('stick','');
  stick.dataset.key='stick';stick.setAttribute('aria-label','Движение');
  stick.innerHTML='<svg viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M44 9l6-5 6 5M9 44l-5 6 5 6m82-12 5 6-5 6M44 91l6 5 6-5"/></svg><div id="thumb"></div>';
  small('pause','Пауза');
  control('jump','Прыжок');
  control('shoot','Огонь');
  control('melee','Удар');
  if(mode==='play'){
    control('dodge','Перекат');
    control('reload','Перезарядка');
    small('bag','Рюкзак');
    const bag=group('tray','tray');bag.hidden=true;
    for(const [id,title] of [['light','Фонарь'],['heal','Аптечка'],['mask','Маска'],['filter','Фильтр'],['journal','Журнал']])control(id,title,'',id,bag);
    pill('use','Действие','use').hidden=true;
    control('switch','Сменить предмет').hidden=true;
  }
 }else if(mode==='practice'){
   const bar=group('trainingEnd');
   if(tool==='paused')pill('resume','Продолжить','pause',bar);
   else pill('again','Сбросить','reload',bar);
   pill('leave','В меню','confirm',bar);
 }else if(mode==='talk'||mode==='evac'){
   pill('skip','Пропустить',mode==='talk'?'pause':'use');
   if(mode==='talk')pill('next','Дальше  ›','use');
 }else if(mode==='instrument'){
   pill('back','Отойти','pause');
   const bar=group('device');
   if(tool==='engine'){
     control('down','Вниз','circle','down',bar);
     pill('brake','Тормоз','jump',bar);
     control('up','Вверх','circle','up',bar);
   }else{
     control('left','Влево','circle','left',bar);
     pill('activate',tool==='signal'?'Вызвать':'Переключить','use',bar);
     control('right','Вправо','circle','right',bar);
   }
 }else if(mode==='play'&&tool){
   if(tool==='search'){pill('back','Прервать','jump');return}
   pill('back','Отойти','use');
   const bar=group(tool);
   if(tool==='winch'){
    control('left','Влево','circle','left',bar);
    control('right','Вправо','circle','right',bar);
   }else{
    pill('knock','Постучать','jump',bar);
    pill('replay','С записи','reload',bar);
   }
 }else if(['settings','manual','journal','restore','confirm'].includes(mode))pill('back','Назад','pause');
}
function point(e){
 const r=stage.getBoundingClientRect();
 return [(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height];
}
function move(e){
 const ev=active.get(e.pointerId);
 if(!ev)return;
 dirty=true;
 const {key,el}=ev;
 if(key==='stick'){
  const r=el.getBoundingClientRect(),radius=r.width*.335;
  let dx=(e.clientX-r.x-r.width/2)/radius,dy=(e.clientY-r.y-r.height/2)/radius;
  const mag=Math.hypot(dx,dy);
  dx/=Math.max(1,mag);dy/=Math.max(1,mag);
  if(mag<.16){dx=dy=0;}
  if(Math.abs(dx)>.15&&Math.abs(dy)<.44*Math.abs(dx))dy=0;
  if(Math.abs(dy)>.15&&Math.abs(dx)<.43*Math.abs(dy))dx=0;
  ax=dx;ay=dy;
  $('thumb').style.transform='translate('+Math.round(dx*radius)+'px,'+Math.round(dy*radius)+'px)';
 }else if(key==='scene'){
  [px,py]=point(e);aim=shoot=true;
 }else if(key==='shoot'){
  const dx=(e.clientX-ev.x),dy=(e.clientY-ev.y);
  const radius=Math.min(stage.clientHeight*.158,71);
  if(Math.hypot(dx,dy)>6){
   px=Math.max(.012,Math.min(.988,ev.u+dx/radius*.49));py=Math.max(.012,Math.min(.988,ev.v+dy/radius*.46));aim=true;
  }
 }
}
function down(e){
 if(!web.touch||!splash.hidden)return;
 if(e.cancelable)e.preventDefault();
 const el=e.target.closest('[data-key]')||surface;
 if(el===surface&&e.currentTarget!==surface)return;
 try{el.setPointerCapture(e.pointerId)}catch{}
 const [u,v]=point(e);
 let key=el.dataset.key||'tap';
 if(key==='tap'&&((mode==='play'&&!tool)||(mode==='practice'&&!tool)))key='scene';
 if([...active.values()].some(entry=>entry.key===key))return;
 const rec={key,el,x:e.clientX,y:e.clientY,u:px,v:py};
 active.set(e.pointerId,rec);
 dirty=true;
 if(el!==surface)el.classList.add(key==='stick'?'active':'on');
 if(key==='stick'){move(e);return}
 if(key==='bag'){
   tray=!tray;$('tray').hidden=!tray;return;
 }
 if(key==='tap'){
   if(mode==='play'||mode==='practice')return;
   events.push(['tap',u,v]);return;
 }
 if(key==='scene'||key==='shoot'){
   if(key==='scene'){px=u;py=v;focus=true;}
   else if(!aim){focus=false;px=(ax<-.15||(ax<.15&&web.face<0))?.24:.76;py=.60;rec.u=px;rec.v=py}
   aim=shoot=true;
   events.push(['tap',px,py]);
   return;
 }
 if(key==='melee')melee=true;
 if(tool==='winch'&&['left','right'].includes(key))ax=key==='left'?-1:1;
 if(el.parentElement?.id==='tray'){
   tray=false;$('tray').hidden=true;$('bag')?.classList.remove('on');
 }
 events.push([key,true]);
}
function up(e){
 const rec=active.get(e.pointerId);
 if(!rec)return;
 dirty=true;active.delete(e.pointerId);
 const {key,el}=rec;
 el.classList.remove('on','active');
 if(key==='stick'){
   ax=ay=0;
   if($('thumb'))$('thumb').style.transform='';
 }else if(key==='shoot'||key==='scene'){
   shoot=[...active.values()].some(f=>f.key==='shoot'||f.key==='scene');
   if(!shoot){
     const x=px,y=py;
     clearTimeout(lastTime);
     lastTime=setTimeout(()=>{if(!shoot&&px===x&&py===y){aim=false;focus=false;dirty=true}},430);
   }
 }else{
   if(key==='melee')melee=false;
   if(tool==='winch'&&['left','right'].includes(key))ax=0;
   if(!['bag','tap'].includes(key))events.push([key,false]);
 }
}
for(const el of [surface,pad]){
 el.addEventListener('pointerdown',down,{passive:false});
 el.addEventListener('pointermove',move,{passive:false});
 for(const type of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(type,up);
}
launch();
})();