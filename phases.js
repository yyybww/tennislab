// Adapted from Rate My Tennis detect_swings / swing_metrics (MIT).
// Copyright (c) 2026 Rate My Tennis contributors. See licenses/Rate-My-Tennis-MIT.txt.
import {distance} from './geometry.js';
export const names=['准备','引拍','向前挥拍','疑似击球','随挥'];
const stamp=i=>({i,source:'estimated'});
// One manually selected forehand. Keep gaps unknown, including around peak speed.
export function suggest(rows){
  const speeds=rows.map((r,i)=>{
    const a=rows[i-1];
    if(!a?.wrist || !r.wrist || a.torso<8 || r.torso<8) return null;
    const dt=r.t-a.t;
    if(dt<=0 || dt>.15) return null;
    const speed=distance(a.wrist,r.wrist)*2/(a.torso+r.torso)/dt;
    return speed<=40?speed:null;
  });
  const s=speeds.map((x,i)=>{
    const window=speeds.slice(i-1,i+2);
    return window.length===3 && window.every(Number.isFinite)?(window[0]+x+window[2])/3:null;
  });
  const peaks=s.map((v,i)=>i).filter(i=>s[i]>=3.5 && s[i]>=s[i-1] && s[i]>s[i+1])
    .sort((a,b)=>s[b]-s[a]);
  const c=peaks[0];
  if(c===undefined || peaks.some(i=>Math.abs(rows[i].t-rows[c].t)>.9 && s[i]>.55*s[c])) return [];
  const t=rows[c].t;
  const range=(lo,hi)=>rows.map((r,i)=>i).filter(i=>s[i]!=null && rows[i].t>=t+lo && rows[i].t<=t+hi);
  const quiet=range(-.7,-.12).filter(i=>s[i]<Math.max(1.5,.3*s[c]));
  const forward=quiet.at(-1);
  if(forward===undefined || !s[c+1]) return [];
  const back=range(-1.5,rows[forward].t-t-.08).filter(i=>s[i]>=.8).at(0);
  if(!back || back>=forward || s.slice(back,c+2).some(v=>v==null)) return [];
  const ready=rows.findIndex((r,i)=>i<back && r.wrist && r.t>=rows[back].t-.35);
  if(ready<0) return [];
  return [ready,back,forward,c,c+1].map(stamp);
}
export function phaseAt(i,marks){
  let phase=null;
  for(let k=0;k<names.length;k++){
    const m=marks[k];
    if(!m || m.i>i) continue;
    phase=k===3 && i!==m.i ? null : names[k];
  }
  return phase;
}
export function setMark(marks,k,i){
  if(marks.some((m,j)=>m && (j<k && m.i>=i || j>k && m.i<=i))) return false;
  marks[k]={i,source:'manual'};
  return true;
}
