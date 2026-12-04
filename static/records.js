export const RECORD_KEY='findora.records.v1';
const modes=['classic','survival','speedrun'], levels=['easy','medium','hard','ultra'];
const nonnegative=n=>Number.isFinite(n)&&n>=0;
function valid(r){return r&&modes.includes(r.mode)&&levels.includes(r.difficulty)&&typeof r.category==='string'&&typeof r.categoryName==='string'&&Number.isInteger(r.found)&&r.found>0&&nonnegative(r.time)&&Number.isInteger(r.errors)&&r.errors>=0&&nonnegative(r.penalty)&&Number.isFinite(r.date)&&(r.mode==='speedrun'?[5,10,20].includes(r.goal)&&r.found===r.goal:r.goal===0);}
const key=r=>JSON.stringify([r.mode,r.difficulty,r.category,r.goal]);
function better(a,b){if(a.mode==='speedrun')return a.time<b.time||(a.time===b.time&&a.errors<b.errors);return a.found>b.found||(a.found===b.found&&(a.errors<b.errors||(a.errors===b.errors&&a.time<b.time)));}
export function createRecordStore(storage){
  let rows=[],persistent=true;
  function refresh(){try{const raw=storage.getItem(RECORD_KEY);if(raw){const parsed=JSON.parse(raw);if(!Array.isArray(parsed))throw Error('Invalid records');for(const r of parsed.filter(valid)){const i=rows.findIndex(x=>key(x)===key(r));if(i<0)rows.push(r);else if(better(r,rows[i]))rows[i]=r;}}}catch{persistent=false;}}
  refresh();
  return {list(){refresh();return rows.map(r=>({...r}));}, get persistent(){return persistent;}, save(s,categoryName,date=Date.now()){
    if(s.mode==='speedrun'&&(!s.ended||s.found!==s.goal))return false;
    if(s.mode==='survival'&&(!s.ended||s.lives!==0))return false;
    const r={mode:s.mode,difficulty:s.difficulty,category:s.category,categoryName:String(categoryName||s.category),goal:s.mode==='speedrun'?s.goal:0,found:s.found,time:Math.round(s.elapsed+s.penalty),errors:s.errors,penalty:s.penalty,date};
    if(!valid(r))return false;refresh();const i=rows.findIndex(x=>key(x)===key(r));if(i>=0&&!better(r,rows[i]))return false;if(i<0)rows.push(r);else rows[i]=r;
    try{storage.setItem(RECORD_KEY,JSON.stringify(rows));}catch{persistent=false;}return true;
  }};
}
export function recordTime(ms){const cs=Math.floor(ms/10);return `${String(Math.floor(cs/6000)).padStart(2,'0')}:${String(Math.floor(cs/100)%60).padStart(2,'0')}.${String(cs%100).padStart(2,'0')}`;}
