import {names} from './phases.js';
import {quality} from './analysis.js';
import {frameIndex} from './timeline.js';

export const metrics={elbow:'持拍肘',leftKnee:'左膝',rightKnee:'右膝',lean:'躯干倾斜',wx:'相对腕 X',wy:'相对腕 Y'};
export const views={side:'侧面',front:'正面',rear:'背面',oblique:'斜侧面',unknown:'未指定'};
export const keys=Object.keys(metrics);
export const unit=k=>k.startsWith('w')?'L':'°';
export const coverage=.70;
export const definition='显示坐标原点在左上，x 向右、y 向下，按显示宽高分别换算为像素。肘为肩–肘–腕、膝为髋–膝–踝的二维内角（0–180°），左右按运动员自身区分。髋中点指向肩中点相对竖直向上的偏角为躯干倾斜，向右为正。相对腕 X、Y 为持拍腕减同帧髋中点，除以各自准备至随挥期间有效肩髋中点距离的中位数 L。单位为投影躯干长，不能换算为米。';
export const limits='投影受透视、转体、机位移动、衣物、模糊和遮挡影响。归一化只能减小体型和画面尺寸影响。未跟踪球或球拍，疑似击球由人选定，时间精度受源帧、变速和人工判断限制。小于一帧的时差应谨慎解读。单次差异不足以判断优劣，参考动作不代表技术标准。练习用于验证观察，不据此判定动作对错。';

export function confirmed({rows,options,marks}){
  return options?.confirmed && names.every((_,k)=>{
    const m=marks?.[k],r=rows?.[m?.i];
    return m?.reviewed===true && Number.isInteger(m.i) && Number.isFinite(r?.t) &&
      (!k || r.t>rows[marks[k-1].i].t);
  });
}

// Four intervals share five anchors. Only time is interpolated, never pose data.
export function phasePosition(times,t){
  const k=Math.min(3,Math.max(0,frameIndex(times,t)));
  return k+(t-times[k])/(times[k+1]-times[k]);
}
export function timeAt(times,p){
  const k=Math.min(3,Math.floor(p));
  return times[k]+(p-k)*(times[k+1]-times[k]);
}
export function nearest(pts,t){
  const i=Math.max(0,frameIndex(pts,t));
  return i+1<pts.length && pts[i+1]-t<t-pts[i]?i+1:i;
}
export function describe(clip){
  const {rows,marks,options,file}=clip;
  const anchors=marks.map(m=>rows[m.i]), times=anchors.map(r=>r.t);
  const window=rows.slice(marks[0].i,marks[4].i+1);
  const lengths=window.map(r=>r.torso).filter(n=>Number.isFinite(n)&&n>=8).sort((a,b)=>a-b);
  const n=lengths.length;
  const scale=n>=3 && n>=coverage*window.length?(lengths[(n-1)>>1]+lengths[n>>1])/2:null;
  const series=window.map(r=>{
    const ok=scale && r.wrist && r.hip && !r.wristJump && r.torso>=8;
    return {...r,p:phasePosition(times,r.t),wx:ok?(r.wrist[0]-r.hip[0])/scale:null,
      wy:ok?(r.wrist[1]-r.hip[1])/scale:null};
  });
  const q=quality(window);
  const rates=Object.fromEntries(keys.map(key=>[key,series.filter(r=>Number.isFinite(r[key])).length/series.length]));
  return {file,options,times,series,scale,q,rates,anchors:marks.map(m=>series[m.i-marks[0].i]),
    durations:times.slice(1).map((t,i)=>t-times[i])};
}
export function compare(clips,matchingCamera){
  if(clips.length!==2 || !clips.every(confirmed)) throw Error('请逐一确认两侧五个关键帧');
  const pair=clips.map(describe);
  const [a,b]=pair.map(s=>s.options);
  const warnings=[];
  if(!views[a.view] || a.view==='unknown' || a.view!==b.view)warnings.push('视角不同或未指定');
  else if(!matchingCamera)warnings.push('尚未核对机位方向和镜像');
  if(!['left','right'].includes(a.hand) || a.hand!==b.hand) warnings.push('持拍手不同或未知');
  if(pair.some(s=>Math.min(s.q.single,s.q.valid)<coverage))warnings.push('单人率或关键点有效率低于 70%');
  const blocked=warnings.length>0;
  const allowed=keys.filter(key=>!blocked && pair.every(s=>s.rates[key]>=coverage));
  const excluded=keys.filter(k=>!allowed.includes(k)).map(k=>metrics[k]);
  const scope=blocked?warnings.join('，')+'。肘、双膝、躯干倾斜和腕轨迹不可直接比较，仅列人工时间间隔。':
    excluded.length?'有效率不足 70%，以下指标不参与差值和曲线对比：'+excluded.join('、')+'。':
    '按已确认的机位和持拍手对照。仅比较有效的二维投影，缺失处留空。';
  const jump=pair.some(s=>s.series.some(r=>r.wristJump && Math.abs(r.index-s.anchors[3].index)<=1));
  const note=scope+(!blocked && jump?' 疑似击球附近有腕点跳变，肘角和腕轨迹请结合原画面复核。':'');
  return {pair,allowed,note};
}
export function delta(a,b,k){
  if(!Number.isFinite(a)||!Number.isFinite(b))return null;
  return k==='lean'?((a-b+540)%360)-180:a-b;
}
