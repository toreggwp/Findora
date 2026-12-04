export const LEVELS = {
  easy:   { count:30,   w:800,  h:600,  angle:0,    min:0.72, max:0.72, zoom:false },
  medium: { count:100,  w:1600, h:1200, angle:30,   min:0.65, max:0.85, zoom:true },
  hard:   { count:350,  w:3000, h:2000, angle:90,   min:0.52, max:0.88, zoom:true },
  ultra:  { count:1000, w:6000, h:4000, angle:180,  min:0.48, max:0.92, zoom:true }
};
export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
// Pick a complete category for the entire round, never mix its art with others.
export function pickRoundCategory(catalog, previousId, seed) {
  const ready = catalog.filter(c => c.objects?.length >= 2 && c.backgrounds?.length && c.objects.some(a => a.target !== false && c.objects.some(b => b.id !== a.id && b.distractor !== false)));
  // Never use prototype food graphics in a game round.
  const pool = ready.filter(c => c.id !== 'food');
  if (!pool.length) throw Error('Нет готовых категорий');
  const different = pool.filter(c => c.id !== previousId);
  const choices = different.length ? different : pool;
  return choices[Math.floor(rng(seed)() * choices.length)];
}
export function generate(category, difficulty, seed) {
  const p = LEVELS[difficulty];
  if (!p || !category || category.objects.length < 2 || !category.backgrounds.length) throw Error('Недостаточно изображений для категории');
  const r = rng(seed), pick = a => a[Math.floor(r()*a.length)];
  const candidates = category.objects.filter(a => a.target !== false && category.objects.some(b => b.id !== a.id && b.distractor !== false));
  if (!candidates.length) throw Error("Нет подходящих целевых и отвлекающих предметов");
  const target = pick(candidates), background = pick(category.backgrounds);
  const other = category.objects.filter(o => o.id !== target.id && o.distractor !== false);
  const cols = Math.ceil(Math.sqrt(p.count * p.w / p.h)), rows = Math.ceil(p.count / cols);
  // Keep the same sprite dimensions as v0.1; the old grid now only sets their scale.
  const cell = Math.min(p.w / cols, p.h / rows);
  const ti = Math.floor(r()*p.count);
  const objects = Array.from({length:p.count},(_,i)=>({
    id:i, assetId:(i===ti?target:pick(other)).id,
    size:cell*(p.min+(p.max-p.min)*r())/Math.SQRT2,
    angle:(r()*2-1)*p.angle*Math.PI/180
  }));
  // Place big sprites first, to avoid running out of space for them.
  const order = [...objects].sort((a,b)=>b.size-a.size||a.id-b.id);
  // This invisible spatial hash only accelerates collision checks. Centers are
  // sampled continuously over the entire map, never snapped to a grid.
  const bucket = cell*p.max+2, gap=2;
  const stride = Math.ceil(p.w/bucket)+2;
  for(let attempt=0;attempt<12;attempt++){
    const hash = new Map();
    let success=true;
    for(const o of order){
      const radius=o.size/Math.SQRT2;
      let placed=false;
      for(let trial=0;trial<1600;trial++){
        const x=radius+r()*(p.w-2*radius), y=radius+r()*(p.h-2*radius);
        const bx=Math.floor(x/bucket), by=Math.floor(y/bucket);
        let clear=true;
        for(let dy=-1;dy<=1&&clear;dy++) for(let dx=-1;dx<=1&&clear;dx++){
          if(bx+dx<0||by+dy<0||bx+dx>=stride)continue;
          const near=hash.get((by+dy)*stride+bx+dx)||[];
          for(const n of near){
            const min=radius+n.radius+gap;
            if((x-n.x)**2+(y-n.y)**2<min*min){clear=false;break;}
          }
        }
        if(!clear)continue;
        o.x=x;o.y=y;
        const key=by*stride+bx;
        if(!hash.has(key))hash.set(key,[]);
        hash.get(key).push({x,y,radius});
        placed=true;break;
      }
      if(!placed){success=false;break;}
    }
    if(success)return {seed,difficulty,width:p.w,height:p.h,background,target,objects,targetId:ti};
  }
  throw Error('Не удалось разместить предметы. Попробуй новую карту.');
}
export function narrow(rect, target) {
  if(rect.w >= rect.h){const w=rect.w/2;return {x:target.x<rect.x+w?rect.x:rect.x+w,y:rect.y,w,h:rect.h};}
  const h=rect.h/2;return {x:rect.x,y:target.y<rect.y+h?rect.y:rect.y+h,w:rect.w,h};
}
