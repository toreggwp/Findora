import {createRecordStore,recordTime} from './records.js';
import {LEVELS,generate,narrow,pickRoundCategory} from './generator.js?v=11';
import {MODES,createSession,difficultyFor,beginRound,elapsed,findObject,wrongObject,useHint,formatTime} from './modes.js';
const $=id=>document.getElementById(id), canvas=$('board'), ctx=canvas.getContext('2d');
let catalog=[], sprites=new Map(), map=null, hintRect=null, hints=0, errors=0, start=0, finished=false, zoom=1, fit=1, ox=0, oy=0, vw=1,vh=1, dpr=1, loading=false, bg=null;
const WIN_DELAY=1600;
const pointers=new Map();
let gesture=null, pinch=null, lensOn=false, lens=null;
const LENS_MAG=3;
const lensRadius=()=>Math.min(105,vw*.27,vh*.27);
const canZoom=()=>Boolean(map&&LEVELS[map.difficulty].zoom&&!loading&&!finished&&nextRoundTimer===null);
function clearPointers(){pointers.clear();gesture=null;pinch=null;canvas.classList.remove('dragging');}
function setLens(active){lensOn=active;lens=active?{x:vw/2,y:vh/2}:null;draw();controls();}
function moveLens(x,y){lens={x:Math.max(0,Math.min(vw,x)),y:Math.max(0,Math.min(vh,y))};draw();}
function inLens(x,y){return lens&&Math.hypot(x-lens.x,y-lens.y)<=lensRadius();}
function lensHit(x,y){if(!lens)return;hit(lens.x+(x-lens.x)/LENS_MAG,lens.y+(y-lens.y)/LENS_MAG);}

let session=null, won=false, newRecord=false, previousCategory=null;
let storage;try{storage=window.localStorage;}catch{}const records=createRecordStore(storage);
function saveRecord(){newRecord=records.save(session,'Случайные темы');return newRecord;}
function renderRecords(){const mode=$('recordMode').value,level=$('recordLevel').value,goal=$('recordGoal').value;$('recordGoalLabel').hidden=mode!=='speedrun';const body=$('recordRows');body.replaceChildren();const rows=records.list().filter(r=>r.mode===mode&&(level==='all'||r.difficulty===level)&&(mode!=='speedrun'||goal==='all'||r.goal===Number(goal))).sort((a,b)=>['easy','medium','hard','ultra'].indexOf(a.difficulty)-['easy','medium','hard','ultra'].indexOf(b.difficulty)||a.categoryName.localeCompare(b.categoryName)||a.goal-b.goal);for(const r of rows){const tr=document.createElement('tr');for(const value of [r.categoryName,r.difficulty.toUpperCase(),r.mode==='speedrun'?`${r.goal} раундов`:String(r.found),recordTime(r.time),String(r.errors),new Date(r.date).toLocaleDateString('ru-RU')]){const td=document.createElement('td');td.textContent=value;tr.append(td);}body.append(tr);}$('recordsEmpty').hidden=rows.length>0;$('recordTable').hidden=rows.length===0;$('recordsNotice').textContent=records.persistent?'Рекорды хранятся в этом браузере. Таймер активной игры не останавливается.':'Хранилище недоступно: результаты сохраняются только до закрытия страницы.';}
$('openRecords').onclick=()=>{$('recordMode').value=session?.mode||$('mode').value;$('recordLevel').value=session?.difficulty||$('difficulty').value;$('recordGoal').value=session?.mode==='speedrun'?String(session.goal):'all';renderRecords();$('recordsDialog').showModal();};
$('closeRecords').onclick=()=>$('recordsDialog').close();for(const id of ['recordMode','recordLevel','recordGoal'])$(id).onchange=renderRecords;
const modeHelp={classic:"Classic: ищи предметы без ограничения по раундам.",survival:"Survival: три жизни на всю игру. Каждые 5 находок сложность растёт.",speedrun:"Speedrun: найди 5, 10 или 20 предметов на время. Подсказка: +10 секунд."};
function showSettings(){const mode=$('mode').value;$('goalLabel').hidden=mode!=='speedrun';$('modeHelp').textContent=modeHelp[mode]+(session&&!session.ended?' · Изменения настроек вступят в силу после нажатия «Начать заново».':'');}
function sessionHUD(){if(!session)return;const s=session;$('progress').textContent=s.mode==='speedrun'?`${s.found} / ${s.goal}`:s.found;$('livesBox').hidden=s.mode!=='survival';$('lives').textContent='♥ '.repeat(s.lives)+'♡ '.repeat(3-s.lives);$('penaltyBox').hidden=s.mode!=='speedrun';$('penalty').textContent=`+${s.penalty/1000} сек`;$('timeLabel').textContent=s.mode==='classic'?'ВРЕМЯ РАУНДА':'ОБЩЕЕ ВРЕМЯ';$('errors').textContent=s.mode==='classic'?errors:s.errors;}
function showResult(){const s=session;if(s.mode==='survival')saveRecord();$('message').hidden=true;$('resultTitle').textContent=s.mode==='survival'?'Игра окончена':'Speedrun завершён!';$('resultText').textContent=`Найдено: ${s.found}${s.mode==='speedrun'?' / '+s.goal:''}\nВремя: ${recordTime(s.elapsed+s.penalty)}\nОшибки: ${s.errors}${s.mode==='speedrun'?'\nШтраф за подсказки: +'+s.penalty/1000+' сек':''}`;$('resultText').textContent+=newRecord?'\nНовый личный рекорд!':'';$('result').hidden=false;status('Результат игры');controls();}
async function startGame(){if(loading||nextRoundTimer!==null||!catalog.length)return;session=createSession($('mode').value,$('difficulty').value,'random',Number($('goal').value));$('result').hidden=true;$('new').textContent='Начать заново';showSettings();await newRound();}

let nextRoundTimer=null, winFrame=null, winStarted=0;
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
// Share decoded images across rounds, including in-flight requests.
const imageCache=new Map(), CACHE_LIMIT=128, IMAGE_TIMEOUT=20000;
function image(url){
  if(imageCache.has(url)){const entry=imageCache.get(url);imageCache.delete(url);imageCache.set(url,entry);return entry;}
  const promise=new Promise((resolve,reject)=>{
    const img=new Image();let settled=false;
    const finish=error=>{if(settled)return;settled=true;clearTimeout(timer);img.onload=null;img.onerror=null;if(error)reject(error);else resolve(img);};
    const timer=setTimeout(()=>finish(Error('Истекло время загрузки: '+url)),IMAGE_TIMEOUT);
    img.onload=()=>finish();img.onerror=()=>finish(Error('Не удалось загрузить '+url));img.src=url;
  });
  imageCache.set(url,promise);
  promise.catch(()=>{if(imageCache.get(url)===promise)imageCache.delete(url);});
  while(imageCache.size>CACHE_LIMIT)imageCache.delete(imageCache.keys().next().value);
  return promise;
}
let plannedCategory=null;
function prepareNextCategory(){
  if(!catalog.length||plannedCategory)return;
  const seed=crypto.getRandomValues(new Uint32Array(1))[0];
  const cat=pickRoundCategory(catalog,previousCategory,seed);plannedCategory=cat;
  // For small sets warm the next style while the player searches. Large custom
  // sets are loaded on demand to avoid downloading hundreds of unused images.
  if(cat.objects.length<=40&&cat.backgrounds.length<=4){
    const urls=[...new Set([...cat.objects.map(a=>a.url),...cat.backgrounds])];
    // Yield to the browser before sending background requests.
    setTimeout(()=>{if(plannedCategory!==cat)return;for(const url of urls)image(url).catch(()=>{});},0);
  }
}
async function loadRoundImages(cat,next){
  const used=new Set(next.objects.map(o=>o.assetId));
  const assets=cat.objects.filter(a=>used.has(a.id));
  const urls=[...new Set([next.background,...assets.map(a=>a.url)])];
  let done=0, active=true;
  try{
    const loaded=new Map(await Promise.all(urls.map(async url=>{const im=await image(url);if(active)status(`Загрузка карты: ${++done}/${urls.length}`);return [url,im];})));
    return {sprites:new Map(assets.map(a=>[a.id,loaded.get(a.url)])),background:loaded.get(next.background)};
  }finally{active=false;}
}
function status(s){$('status').textContent=s;}
function controls(){const transitioning=nextRoundTimer!==null;const z=canZoom(); $('lens').disabled=!z;$('lens').setAttribute('aria-pressed',String(lensOn&&z));$('lens').textContent=lensOn&&z?'Лупа · вкл':'Лупа ×3';$('touchHelp').textContent=z?(lensOn?'Лупа: перемещай её пальцем или мышью. Нажми внутри, чтобы выбрать предмет. Два пальца — масштаб.':'Один палец — перемещение, два — масштаб. Нажми на предмет для выбора.'):''; $('plus').disabled=!z||zoom>=fit*12-.00001;$('minus').disabled=!z||zoom<=fit+.00001;$('fit').disabled=!z;$('hint').disabled=!map||loading||finished||hints>=3;$('hint').textContent=`Подсказка · ${3-hints}`;$('new').disabled=loading||transitioning||!catalog.length;$('mode').disabled=loading||transitioning;$('goal').disabled=loading||transitioning;$('difficulty').disabled=loading||transitioning;$('zoomText').textContent=map?`Масштаб: ${Math.round(zoom/fit*100)}%`:'';}
function clamp(){if(!map)return;const w=map.width*zoom,h=map.height*zoom;ox=w<=vw?(vw-w)/2:Math.min(0,Math.max(vw-w,ox));oy=h<=vh?(vh-h)/2:Math.min(0,Math.max(vh-h,oy));}
function resetView(){if(!map)return;clearPointers();if(lensOn)lens={x:vw/2,y:vh/2};fit=Math.min(vw/map.width,vh/map.height);zoom=fit;ox=(vw-map.width*zoom)/2;oy=(vh-map.height*zoom)/2;draw();controls();}
function resize(){const oldW=vw,oldH=vh,oldFit=fit,oldZoom=zoom;const centerX=(oldW/2-ox)/oldZoom,centerY=(oldH/2-oy)/oldZoom;const r=canvas.getBoundingClientRect();vw=Math.max(1,r.width);vh=Math.max(1,r.height);dpr=Math.min(devicePixelRatio||1,2);canvas.width=Math.max(1,Math.round(vw*dpr));canvas.height=Math.max(1,Math.round(vh*dpr));clearPointers();if(!map)return;fit=Math.min(vw/map.width,vh/map.height);zoom=fit*Math.max(1,Math.min(12,oldZoom/oldFit));ox=vw/2-centerX*zoom;oy=vh/2-centerY*zoom;clamp();if(lensOn)lens={x:vw/2,y:vh/2};draw();controls();}
function drawScene(viewX,viewY,viewZoom){ctx.save();ctx.translate(viewX,viewY);ctx.scale(viewZoom,viewZoom);ctx.save();ctx.beginPath();ctx.rect(0,0,map.width,map.height);ctx.clip();ctx.fillStyle='#eee1cc';ctx.fillRect(0,0,map.width,map.height);if(bg)ctx.drawImage(bg,0,0,map.width,map.height);
  const left=-viewX/viewZoom, top=-viewY/viewZoom,right=left+vw/viewZoom,bottom=top+vh/viewZoom;
  for(const o of map.objects){if(o.x+o.size<left||o.x-o.size>right||o.y+o.size<top||o.y-o.size>bottom)continue;const im=sprites.get(o.assetId);const scale=o.size/Math.max(im.naturalWidth,im.naturalHeight);const w=im.naturalWidth*scale,h=im.naturalHeight*scale;ctx.save();ctx.translate(o.x,o.y);ctx.rotate(o.angle);ctx.drawImage(im,-w/2,-h/2,w,h);ctx.restore();}
  if(hintRect){const {x,y,w,h}=hintRect;ctx.fillStyle='rgba(24,35,30,.56)';ctx.fillRect(0,0,map.width,y);ctx.fillRect(0,y,x,h);ctx.fillRect(x+w,y,map.width-x-w,h);ctx.fillRect(0,y+h,map.width,map.height-y-h);ctx.strokeStyle='#278c63';ctx.lineWidth=2/viewZoom;ctx.strokeRect(x,y,w,h);}
  if(won){const o=map.objects[map.targetId];const t=reducedMotion?0:Math.max(0,(performance.now()-winStarted)/1000);const pulse=0.5+0.5*Math.sin(t*9);ctx.strokeStyle='#20844c';ctx.lineWidth=4/viewZoom;ctx.beginPath();ctx.arc(o.x,o.y,o.size*.8+3/viewZoom,0,2*Math.PI);ctx.stroke();if(!reducedMotion){ctx.strokeStyle=`rgba(61,203,116,${0.8*(1-pulse)})`;ctx.lineWidth=3/viewZoom;ctx.beginPath();ctx.arc(o.x,o.y,o.size*.8+(5+19*pulse)/viewZoom,0,2*Math.PI);ctx.stroke();}}ctx.restore();ctx.restore();}
function draw(){ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,vw,vh);if(!map)return;drawScene(ox,oy,zoom);if(!lensOn||!lens||finished||loading||!LEVELS[map.difficulty].zoom)return;const {x,y}=lens,r=lensRadius();ctx.save();ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.clip();ctx.fillStyle='#e5e0d6';ctx.fillRect(x-r,y-r,r*2,r*2);drawScene(x+(ox-x)*LENS_MAG,y+(oy-y)*LENS_MAG,zoom*LENS_MAG);ctx.restore();ctx.save();ctx.strokeStyle='#fff';ctx.lineWidth=5;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.stroke();ctx.strokeStyle='#235b4c';ctx.lineWidth=2;ctx.stroke();ctx.fillStyle='#235b4c';ctx.font='bold 13px system-ui';ctx.textAlign='center';ctx.fillText('×3',x,y+r-12);ctx.restore();}
function updateTime(){if(!map||!session||loading)return;const s=session;const ms=s.mode==='classic'?(finished?0:performance.now()-start):elapsed(s,performance.now())+s.penalty;if(s.mode==='classic'&&finished)return;$('time').textContent=formatTime(ms);}
setInterval(updateTime,200);
function stopWinAnimation(){if(winFrame!==null){cancelAnimationFrame(winFrame);winFrame=null;}}
function animateWin(){draw();if(nextRoundTimer!==null&&!reducedMotion)winFrame=requestAnimationFrame(animateWin);}
function winRound(){
  if(finished||loading||nextRoundTimer!==null)return;
  updateTime();findObject(session,performance.now());newRecord=(session.mode==='classic'||session.ended)?saveRecord():false;finished=true;won=true;winStarted=performance.now();sessionHUD();updateTime();
  $('message').textContent='✓ Найдено! '+$('time').textContent+(newRecord?' · Новый рекорд!':'')+(session.ended?' · Финиш!':' · Следующий раунд…');
  $('message').hidden=false;
  if(!reducedMotion&&typeof $('message').animate==='function')$('message').animate([
    {opacity:0,transform:'translateX(-50%) translateY(-12px) scale(.94)'},
    {opacity:1,transform:'translateX(-50%) translateY(0) scale(1.04)',offset:.65},
    {opacity:1,transform:'translateX(-50%) scale(1)'}
  ],{duration:360,easing:'ease-out'});
  status(session.ended?'Последний предмет найден!':'Предмет найден! Готовим следующий раунд…');
  nextRoundTimer=setTimeout(()=>{nextRoundTimer=null;stopWinAnimation();if(session.ended){showResult();}else newRound();},WIN_DELAY);
  controls();animateWin();
}
async function newRound(){if(loading||nextRoundTimer!==null||!session||session.ended)return;stopWinAnimation();clearPointers();lensOn=false;lens=null;loading=true;finished=true;won=false;controls();status('Загрузка карты…');$('message').hidden=true;try{const seeds=crypto.getRandomValues(new Uint32Array(2));const cat=plannedCategory||pickRoundCategory(catalog,previousCategory,seeds[1]);plannedCategory=null;const next=generate(cat,difficultyFor(session),seeds[0]);const loaded=await loadRoundImages(cat,next);sprites=loaded.sprites;bg=loaded.background;map=next;previousCategory=cat.id;hintRect=null;hints=0;errors=0;finished=false;$('targetImage').src=map.target.url;$('targetImage').alt=map.target.name;$('targetName').textContent=map.target.name;start=performance.now();beginRound(session,start);sessionHUD();$('time').textContent=formatTime(session.mode==='classic'?0:elapsed(session,start)+session.penalty);resetView();status(`${MODES[session.mode]} · ${map.difficulty.toUpperCase()} · ${cat.name||cat.id} · ${map.objects.length} предметов · ${LEVELS[map.difficulty].zoom?'масштаб и лупа доступны':'нажми на искомый предмет'}`);prepareNextCategory();}catch(e){finished=true;session.ended=true;status(e.message+' · Нажми «Начать заново».');}finally{loading=false;controls();}}
function zoomAt(mult,x=vw/2,y=vh/2){if(!canZoom())return;const next=Math.max(fit,Math.min(fit*12,zoom*mult));ox=x-(x-ox)*next/zoom;oy=y-(y-oy)*next/zoom;zoom=next;clamp();draw();controls();}
function hit(x,y){if(!map||finished||loading)return;const wx=(x-ox)/zoom,wy=(y-oy)/zoom;if(wx<0||wy<0||wx>map.width||wy>map.height)return;for(let i=map.objects.length-1;i>=0;i--){const o=map.objects[i];const dx=wx-o.x,dy=wy-o.y;const xx=dx*Math.cos(o.angle)+dy*Math.sin(o.angle),yy=-dx*Math.sin(o.angle)+dy*Math.cos(o.angle);const im=sprites.get(o.assetId),scale=o.size/Math.max(im.naturalWidth,im.naturalHeight);if(Math.abs(xx)<=im.naturalWidth*scale/2&&Math.abs(yy)<=im.naturalHeight*scale/2){if(o.id===map.targetId){winRound();}else{errors++;wrongObject(session,performance.now());sessionHUD();if(session.ended){finished=true;won=false;updateTime();showResult();}else status('Не тот предмет. Продолжай искать!');}return;}}}
const local=e=>{const r=canvas.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};};
function pinchState(){const [a,b]=[...pointers.values()];const x=(a.x+b.x)/2,y=(a.y+b.y)/2;return {distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),x,y,zoom,worldX:(x-ox)/zoom,worldY:(y-oy)/zoom};}
canvas.addEventListener('pointerdown',e=>{if(!map||loading||finished||e.button!==0)return;const p=local(e);pointers.set(e.pointerId,p);canvas.setPointerCapture(e.pointerId);if(pointers.size===1){gesture={id:e.pointerId,...p,ox,oy,moved:false,blocked:false,lensStart:lens?{...lens}:null,lensInside:inLens(p.x,p.y),mouse:e.pointerType==='mouse'};}else{if(gesture)gesture.blocked=true;if(pointers.size===2&&canZoom())pinch=pinchState();else pinch=null;}});
canvas.addEventListener('pointermove',e=>{const p=local(e);if(!pointers.has(e.pointerId)){if(e.pointerType==='mouse'&&lensOn&&canZoom()&&!pointers.size)moveLens(p.x,p.y);return;}pointers.set(e.pointerId,p);if(pointers.size>=2){if(pinch&&pointers.size===2&&canZoom()){const [a,b]=[...pointers.values()];const x=(a.x+b.x)/2,y=(a.y+b.y)/2;zoom=Math.max(fit,Math.min(fit*12,pinch.zoom*Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))/pinch.distance));ox=x-pinch.worldX*zoom;oy=y-pinch.worldY*zoom;clamp();if(lensOn)lens={x,y};draw();controls();}return;}if(!gesture||gesture.id!==e.pointerId||gesture.blocked)return;const dx=p.x-gesture.x,dy=p.y-gesture.y;if(Math.hypot(dx,dy)>5)gesture.moved=true;if(!gesture.moved||!canZoom())return;canvas.classList.add('dragging');if(lensOn){const l=gesture.lensInside&&gesture.lensStart?gesture.lensStart:{x:gesture.x,y:gesture.y};moveLens(l.x+dx,l.y+dy);}else{ox=gesture.ox+dx;oy=gesture.oy+dy;clamp();draw();}});
function endPointer(e,cancelled=false){if(!pointers.has(e.pointerId))return;const p=local(e),g=gesture;const tap=!cancelled&&pointers.size===1&&g&&g.id===e.pointerId&&!g.blocked&&!g.moved&&Math.hypot(p.x-g.x,p.y-g.y)<=7;pointers.delete(e.pointerId);if(pointers.size===2&&canZoom())pinch=pinchState();else pinch=null;if(pointers.size){if(gesture)gesture.blocked=true;return;}gesture=null;canvas.classList.remove('dragging');if(!tap)return;if(lensOn&&canZoom()){if(g.mouse){moveLens(p.x,p.y);hit(p.x,p.y);}else if(g.lensInside){lensHit(p.x,p.y);}else moveLens(p.x,p.y);}else hit(p.x,p.y);}
canvas.addEventListener('pointerup',e=>endPointer(e));
canvas.addEventListener('pointercancel',e=>endPointer(e,true));
canvas.addEventListener('lostpointercapture',e=>endPointer(e,true));
$('lens').onclick=()=>{if(canZoom())setLens(!lensOn);};
canvas.addEventListener('wheel',e=>{if(!map||!LEVELS[map.difficulty].zoom)return;e.preventDefault();const {x,y}=local(e);zoomAt(Math.exp(-e.deltaY*.002),x,y);},{passive:false});
$('plus').onclick=()=>zoomAt(1.5);$('minus').onclick=()=>zoomAt(1/1.5);$('fit').onclick=resetView;$('new').onclick=startGame;$('again').onclick=startGame;$('settings').onclick=()=>{$('result').hidden=true;$('mode').focus();};$('mode').onchange=showSettings;
$('hint').onclick=()=>{if(!map||finished||loading||hints>=3)return;hintRect=narrow(hintRect||{x:0,y:0,w:map.width,h:map.height},map.objects[map.targetId]);hints++;useHint(session);sessionHUD();updateTime();status(`Подсказка: область поиска ${100/2**hints}% карты`);draw();controls();};
new ResizeObserver(resize).observe(canvas);
async function init(){controls();try{const res=await fetch(document.documentElement.dataset.catalog || '/api/assets', {cache:'no-cache'});if(!res.ok)throw Error('Ошибка каталога изображений');catalog=(await res.json()).categories;if(!catalog.length)throw Error('Добавь минимум два изображения и одну локацию в категорию.');showSettings();status(`Готово: ${catalog.length} категорий, ${catalog.reduce((n,c)=>n+c.objects.length,0)} изображений. Выбери режим и сложность.`);controls();prepareNextCategory();}catch(e){status(e.message);$('new').disabled=true;}}
init();
