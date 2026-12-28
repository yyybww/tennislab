import {describe,confirmed,coverage} from './comparison.js';
import {diagnoses} from './insights.js';
import {coachPlan,reviewPlan} from './brief.js';
import {point} from './geometry.js';

export {propose} from './swings.js';
export const signals={
  space:'迎球时手腕向身体靠近',leftKnee:'左膝接近伸直',rightKnee:'右膝接近伸直',
  elbow:'手肘在肩膀正下方',finish:'击球后继续向上挥拍',feel:'自己感觉被球挤住'
};
export const targets={
  space:'再打两组定点球，比较调整最后两步前后，感觉挤的球数。',
  leftKnee:'用两组相同的低球，看看放低身体后能否轻松回位。',
  rightKnee:'用两组相同的低球，看看放低身体后能否轻松回位。',
  elbow:'在相同落点试试多调一小步，看看手臂能否自然挥过。',
  finish:'保持自然收拍，观察下一球前能否从容回位。',
  feel:'照常打和调整最后两步各打 10 球，逐球记录是否觉得挤。'
};
export function validateShot(clip,others=[]){
  if(!confirmed(clip)||clip.marks.length!==5)throw Error('请按顺序标出五个阶段，并确认这是一次正手。');
  const [start,,,,end]=clip.marks.map(m=>clip.rows[m.i].index);
  if(others.some(s=>start<=s.end&&end>=s.start))throw Error('这一拍与已确认的时间段重叠。请检查准备和随挥帧，避免重复计数。');
  if(clip.rows[clip.marks[3].i].people!==1)throw Error('疑似击球时没有看清单人，请换一帧或跳过。');
}
// A null is an unmeasurable trial. Never count it as a clean trial.
export function observe(clip,feel='unknown'){
  validateShot(clip);
  const a=describe(clip),model={pair:[a],allowed:[]},cards=diagnoses(model);
  const [,knees,arm,,swing,finish]=cards;
  const usable=Math.min(a.q.valid,a.q.single)>=coverage;
  const good=key=>usable&&a.rates[key]>=coverage;
  const knee=key=>good(key)&&knees.own?.includes(key)?knees.straight.includes(key):null;
  const armIds=a.options.hand==='left'?[11,13]:[12,14];
  const visibleArm=r=>r.people===1&&armIds.every(j=>point(r.points?.[j],1,1));
  const elbowOK=usable&&a.series.filter(visibleArm).length/a.series.length>=coverage&&visibleArm(a.anchors[2]);
  const flags={
    space:good('wx')&&swing.lateral?!!swing.closer:null,
    leftKnee:knee('leftKnee'),rightKnee:knee('rightKnee'),
    elbow:elbowOK&&arm.alignment!=null?arm.alignment:null,
    finish:good('wy')&&finish.evidence&&a.series.filter(r=>Math.abs(r.index-a.anchors[3].index)<=1&&Number.isFinite(r.wy)).length===3?finish.rise>0:null,
    feel:good('wx')&&swing.lateral&&['yes','no'].includes(feel)?feel==='yes':null
  };
  const plans={};
  for(const key of ['space','leftKnee','rightKnee','elbow','finish']){
    if(!flags[key])continue;
    const plan=coachPlan(model,cards,key);
    if(plan.kind===(key.endsWith('Knee')?'knee':key))plans[key]=plan;
    else flags[key]=null;
  }
  const marks=clip.marks.map((m,i)=>({index:a.anchors[i].index,t:a.times[i],source:m.source}));
  return {a,cards,plans,flags,usable,feel,marks,start:marks[0].index,end:marks[4].index};
}
export function counts(shots,key){
  const valid=shots.filter(s=>typeof s.flags[key]==='boolean');
  const n=valid.length,hits=valid.filter(s=>s.flags[key]).length;
  const label=!n?'看不清':!hits?'未观察到':n===1?'仅一拍可看':hits===1?'仅出现一次':hits*2>n?'多次出现':'间歇出现';
  return {hits,n,label};
}
export function assessment(shots){
  const stats=Object.fromEntries(Object.keys(signals).map(key=>[key,counts(shots,key)]));
  const ranked=['space','leftKnee','rightKnee','elbow'].filter(key=>stats[key].hits)
    .sort((a,b)=>stats[b].hits-stats[a].hits||stats[b].n-stats[a].n);
  const key=ranked[0]||'finish';
  const s=stats[key];
  const chosen=shots.find(x=>x.plans[key]&&x.flags.finish)||shots.find(x=>x.plans[key])||shots[0];
  const plan={...(chosen.plans[key]||reviewPlan())};
  if(plan.kind!=='review'){
    const hit=s.hits+' / '+s.n+' 拍';
    const name=key==='space'?'手腕向身体靠近':signals[key];
    plan.seen=hit+'可见'+name+'。'+
      ({space:'可能与站位或转身有关，还不能确定球离你太近。',elbow:'转身也会让手肘看起来贴身，还不能确定夹肘。',
        finish:'暂时看不出需要改动作，先观察回位。'}[key]||'来球高度也会影响膝盖弯曲，还需观察低球。');
    if(key==='space'&&stats.feel.n===s.n&&stats.feel.hits===0){
      plan.goal='保留现在的步法，再观察击球距离';
      plan.seen=hit+'可见手腕靠近身体，但这些球你都没觉得挤。先别刻意改动作。';
      plan.cue='继续自然挥拍，只有来球贴身时才用一两小步侧移让开。';
    }
    if(plan.keep.joint&&!chosen.flags.finish)plan.keep={text:'先保留自己的挥拍节奏，等能连续看清收拍时再复核。'};
    if(plan.keep.joint)plan.keep={...plan.keep,text:stats.finish.hits+' / '+stats.finish.n+' 拍能看到击球后继续向上挥拍。保持这个动作，不用刻意改变收拍高度。'};
  }
  return {stats,key:plan.kind==='review'?'review':key,plan,chosen,example:shots.indexOf(chosen)+1};
}

export function progress(before,after,key,matched){
  const block=reason=>({reason});
  if(!before||!after||before.date>=after.date)return block('请选择两个不同的训练日期，较早的一次放在前面。');
  if(before.video===after.video)return block('两次记录来自同一个视频，不能用来判断进步。');
  if(before.view==='unknown'||before.view!==after.view||before.hand!==after.hand)
    return block('持拍手或拍摄视角不同，或没有指定视角。');
  if(!matched)return block('请先核对两段视频的拍摄条件和来球。');
  const a=before.stats[key],b=after.stats[key];
  if(!a||!b||[before,after].some(x=>x.stats[key].n<2||x.stats[key].n/x.total<coverage))
    return block('每次至少需要 2 拍看得清该项，且占已确认拍数的 70% 以上。');
  const diff=b.hits/b.n-a.hits/a.n;
  let result=diff<0?'这次出现得更少':diff>0?'这次出现得更多':'两次出现比例相同';
  if(key==='feel'&&diff<0)result='这次自述挤身的比例下降，舒适度可能有改善';
  const caveat=key==='feel'?'体感由你自己记录，换一组相似来球再验证。':'画面变化不能单独证明技术进步，请结合击球感受复测。';
  return {a,b,result,caveat,goal:targets[key]};
}
