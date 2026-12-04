const difficulties=['easy','medium','hard','ultra'];
export const MODES={classic:'Classic',survival:'Survival',speedrun:'Speedrun'};
export function createSession(mode, difficulty, category, goal=10){
  if(!Object.hasOwn(MODES,mode)||!difficulties.includes(difficulty)||![5,10,20].includes(goal)) throw Error('Неверные настройки игры');
  return {mode,difficulty,category,goal,found:0,lives:3,elapsed:0,penalty:0,errors:0,ended:false,roundStart:null};
}
export function difficultyFor(s){return difficulties[Math.min(3,difficulties.indexOf(s.difficulty)+(s.mode==='survival'?Math.floor(s.found/5):0))];}
export function beginRound(s,now){s.roundStart=now;}
export function elapsed(s,now){return s.elapsed+(s.roundStart===null?0:Math.max(0,now-s.roundStart));}
export function stopRound(s,now){s.elapsed=elapsed(s,now);s.roundStart=null;}
export function findObject(s,now){if(s.ended||s.roundStart===null)return;stopRound(s,now);s.found++;if(s.mode==='speedrun'&&s.found>=s.goal)s.ended=true;}
export function wrongObject(s,now){if(s.ended||s.roundStart===null)return;s.errors++;if(s.mode==='survival'&&--s.lives===0){stopRound(s,now);s.ended=true;}}
export function useHint(s){if(!s.ended&&s.roundStart!==null&&s.mode==='speedrun')s.penalty+=10000;}
export function formatTime(ms){const sec=Math.floor(ms/1000);return `${String(Math.floor(sec/60)).padStart(2,'0')}:${String(sec%60).padStart(2,'0')}`;}
