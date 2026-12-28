// Evidence / consequence / cue / drill follows Rate My Tennis, MIT.
// Copyright (c) 2026 Rate My Tennis contributors. See licenses/Rate-My-Tennis-*.
import {names} from './phases.js';
import {metrics,delta} from './comparison.js';
import {point} from './geometry.js';

const fmt=(v,d=1)=>Number(v.toFixed(d)).toFixed(d);
const frame=(s,k)=>'#'+(s.anchors[k].index+1);
const degree=v=>fmt(v)+'°';
const length=v=>fmt(v,2)+' L';
const frontal=s=>['front','rear'].includes(s.options.view);
const noData=(title,why)=>({title,status:'无法判断',issue:why});
function card(title,status,issue,evidence,impact,fix,drill){
  return {title,status,issue,evidence,impact,fix,drill};
}

// Check only the joints needed here. An unreliable reference never vetoes
// observations inside the training clip. Never compare across blocked views.
function band(s,k,key){
  const i=s.series.findIndex(r=>r.index===s.anchors[k].index);
  const rows=s.series.slice(Math.max(0,i-1),i+2);
  if(i<0||rows.length<(k===0||k===4?2:3))return null;
  if(rows.some(r=>r.people!==1||!Number.isFinite(r[key])||
    (['wx','wy','elbow'].includes(key)&&r.wristJump)))return null;
  return rows.map(r=>r[key]);
}
function gap(a,b,key,floor=1){
  if(!a||!b)return 0;
  const ds=a.flatMap(x=>b.map(y=>delta(x,y,key)));
  return ds.every(d=>d>=floor)?1:ds.every(d=>d<=-floor)?-1:0;
}
function repeated({pair:[a,b],allowed},key){
  if(!allowed.includes(key))return null;
  const signs=[1,2,3].map(k=>gap(band(a,k,key),band(b,k,key),key));
  for(const dir of [1,-1]){
    const stages=[1,2,3].filter(k=>signs[k-1]===dir);
    if(stages.length>=2)return {dir,stages};
  }
  return null;
}
function angles([a,b],key,stages){
  return stages.map(k=>names[k]+' '+degree(a.anchors[k][key])+' / '+degree(b.anchors[k][key])+
    '（'+frame(a,k)+' / '+frame(b,k)+'）').join('，');
}
function takeback({pair:[a,b],allowed}){
  const title='引拍',y=band(a,1,'wy'),ready=band(a,0,'wy');
  if(!y||!ready)return noData(title,'准备 '+frame(a,0)+' 或引拍 '+frame(a,1)+' 附近缺少可靠腕点或髋部尺度，无法核实起拍路径。');
  const rise=gap(ready,y,'wy',.05);
  const ref=allowed.includes('wy')?gap(y,band(b,1,'wy'),'wy',.05):0;
  const refText=ref?'，参考 '+frame(b,1)+' 为 '+length(b.anchors[1].wy)+'。':'。';
  return card(title,ref?'阶段对照':'片内观察',
    (rise?'从准备到引拍，持拍腕'+(rise>0?'抬高':'降低')+'。':'准备和引拍的腕高差不稳定。')+
    (ref?'标记处比参考'+(ref<0?'高':'低')+'。':'')+'未标记落地时刻，不能判定引拍晚。',
    '腕相对髋的 Y 值从 '+frame(a,0)+' 的 '+length(a.anchors[0].wy)+' 到 '+frame(a,1)+' 的 '+length(a.anchors[1].wy)+refText,
    '若球落地后仍在匆忙向后拉拍，留给迎球的时间会变少。手腕高度本身不能证明这一点。',
    '让同伴慢速喂球，读出来球方向就双手带拍转肩。先保留自然的引拍高度。',
    '做 2 组各 6 球，球落地时喊“弹”。侧拍回看每组有几球在喊声前已完成转肩。');
}

function knees(model){
  const {pair:[a]}=model,title='屈膝与支撑';
  const keys=['leftKnee','rightKnee'];
  const lines=[],issues=[];
  for(const key of keys){
    const pattern=repeated(model,key);
    if(pattern){
      lines.push(metrics[key]+' · '+angles(model.pair,key,pattern.stages));
      issues.push(metrics[key]+'在'+pattern.stages.map(k=>names[k]).join('、')+'时比参考'+(pattern.dir>0?'更直':'弯曲更多'));
    }
  }
  const own=keys.filter(key=>band(a,2,key)&&band(a,3,key));
  if(!own.length&&!lines.length)return noData(title,'向前挥拍 '+frame(a,2)+' 至疑似击球 '+frame(a,3)+' 的膝部读数不连续，需看清髋、膝和踝。');
  if(!lines.length){
    const data=own.map(key=>metrics[key]+' '+degree(a.anchors[2][key])+' → '+degree(a.anchors[3][key]));
    lines.push('训练 '+frame(a,2)+' → '+frame(a,3)+'，'+data.join('，'));
  }
  const straight=own.filter(key=>[2,3].every(k=>Math.min(...band(a,k,key))>=170));
  const observation=straight.length?straight.map(k=>metrics[k]).join('和')+'两帧都接近伸直，值得检查最后一步是否留有调整余地':
    '两帧膝角仅描述腿部姿态，无法确定哪条腿在承重';
  return {...card(title,issues.length?'阶段对照':'片内观察',
    (issues.length?issues.join('，')+'。':'')+observation+'。'+(own.length===1?'另一膝在该区间无法判断。':''),
    lines.join('。'),
    '站姿和来球高度会影响膝角。如果最后一步就把腿绷直，遇到低球时可能只剩弯腰找球的空间。',
    '低球先用小步调距离，髋膝一起降低，起身随挥拍自然发生。不强压膝盖，也不模仿参考的落脚方式。',
    '让同伴交替喂低球和腰高球各 5 个。每球收拍后朝中间回一步，记录几次需要多跨一步才能站稳。'),straight,own};
}

// Elbow position is a separate observable from the shoulder–elbow–wrist angle.
function elbowOffset(s,row){
  const {hand,width,height}=s.options;
  if(!['left','right'].includes(hand)||row.people!==1||!(s.scale>0))return null;
  const j=hand==='left'?11:12;
  const [sh,e]=[j,j+2].map(n=>point(row.points?.[n],width,height));
  return sh&&e?[(e[0]-sh[0])/s.scale,(e[1]-sh[1])/s.scale]:null;
}
function elbow(model){
  const {pair:[a,b],allowed}=model,title='持拍肘位置';
  const samples=a.series.filter(r=>Math.abs(r.index-a.anchors[3].index)<=1).map(r=>elbowOffset(a,r));
  const pos=samples.length===3&&samples.every(Boolean)?samples[1]:null;
  const pattern=repeated(model,'elbow');
  const angle=band(a,3,'elbow');
  if(!pos&&!angle&&!pattern)return noData(title,'疑似击球 '+frame(a,3)+' 附近缺乏可用的肩肘位置及肘角。腕点丢失时不估算肘角。');
  const lines=[];
  if(pos){
    lines.push('训练 '+frame(a,3)+'，肘相对同侧肩 X '+length(pos[0])+'、Y '+length(pos[1]));
    if(allowed.includes('elbow')&&band(b,3,'elbow')&&angle){
      const ref=elbowOffset(b,b.anchors[3]);
      if(ref)lines.push('参考 '+frame(b,3)+'，X '+length(ref[0])+'、Y '+length(ref[1]));
    }
  }
  if(pattern)lines.push('肘角 '+angles(model.pair,'elbow',pattern.stages));
  else if(angle)lines.push('训练 '+frame(a,3)+' 肘角 '+degree(a.anchors[3].elbow));
  const alignment=pos&&pos[1]>0&&samples.every(p=>Math.abs(p[0])<=.15);
  const issue=pos?(alignment?'疑似击球时肘在同侧肩近正下方。':'可辨认肘与肩的相对位置。'):'肘的相对位置无法判断，仅能读取肘角。';
  return {...card(title,pattern?'阶段对照':'片内观察',issue+(pattern?'多阶段肘角比参考'+(pattern.dir>0?'大':'小')+'。':!angle?'击球肘角无法判断，不能据此认定夹肘。':'没有足够证据认定夹肘或伸肘不足。'),
    lines.join('。')+'。','若击球时肘被迫向内收，可能挤压挥拍空间。肩肘投影重叠也可能来自转体。',
    '保持握拍放松。若感觉手臂贴住身体，先用脚步让开来球，不主动把肘顶向外或锁直。',
    '半速自抛球 2 组各 6 球。第一组自然打，第二组多做一次小步调整，比较打中拍面中心的次数。'),alignment};
}

function trunk(model){
  const {pair:[a]}=model,title='躯干姿态',pattern=repeated(model,'lean');
  const own=[1,2,3].filter(k=>band(a,k,'lean'));
  if(own.length<2)return noData(title,'引拍至疑似击球 '+frame(a,1)+'–'+frame(a,3)+' 缺少两组完整的肩髋中点，无法判断倾斜变化。');
  const evidence=pattern?angles(model.pair,'lean',pattern.stages):own.map(k=>frame(a,k)+' '+degree(a.anchors[k].lean)).join(' → ');
  const first=own[0],last=own.at(-1);
  const shift=gap(band(a,last,'lean').map(Math.abs),band(a,first,'lean').map(Math.abs),'magnitude');
  const sign=pattern&&Math.sign(a.anchors[pattern.stages[0]].lean);
  const sameSide=pattern&&pattern.stages.every(k=>model.pair.every(s=>Math.sign(s.anchors[k].lean)===sign));
  const upright=sameSide&&pattern.stages.every(k=>Math.abs(a.anchors[k].lean)<Math.abs(model.pair[1].anchors[k].lean));
  return card(title,pattern?'阶段对照':'片内观察',
    (upright?'两段都向画面'+(a.anchors[pattern.stages[0]].lean<0?'左':'右')+'侧倾，你在这些帧更接近竖直。':
      pattern?'在下列阶段，你的躯干相对参考更偏画面'+(pattern.dir>0?'右':'左')+'侧。':
      shift?'从'+names[first]+'到'+names[last]+'，躯干偏离竖直的幅度'+(shift>0?'增大':'减小')+'。':'未见稳定的倾斜变化。')+'看不出是否失去平衡。',
    evidence+'。','若靠上身扑向来球找距离，击球高度可能不稳。来球和站姿不同也会改变倾角。',
    '先移动到来球侧，再转体迎球。保持视线跟球，让躯干自然转动，不追求某个侧倾角度。',
    '固定机位打 8 个相近落点的球。每球收拍后停一拍再回位，记录需要额外跨步找平衡的次数。');
}

function swing({pair:[a,b],allowed}){
  const title='挥拍轨迹与击球空间';
  const width=(s,k)=>band(s,k,'wx')?.map(Math.abs);
  const before=width(a,2),hit=width(a,3);
  const y0=band(a,2,'wy'),y1=band(a,3,'wy');
  if(!hit||!before){
    if(!y0||!y1)return noData(title,'训练 '+frame(a,2)+' 或 '+frame(a,3)+' 附近有腕点跳变、缺失或尺度无效。请核对原画面，不连接缺口。');
  }
  const lateral=frontal(a)&&before&&hit;
  const ref=lateral&&allowed.includes('wx')&&frontal(b)?width(b,3):null;
  const closer=lateral&&gap(before,hit,'wx',.05)>0;
  const diff=gap(hit,ref,'wx',.05);
  const distance=(s,k)=>length(Math.abs(s.anchors[k].wx));
  const evidence=lateral?'腕与髋中点横向间距从 '+frame(a,2)+' 的 '+distance(a,2)+' 到 '+frame(a,3)+' 的 '+distance(a,3)+
    (ref?'，参考疑似击球 '+frame(b,3)+' 为 '+distance(b,3):''):'';
  const vertical=y0&&y1?'腕 Y 从 '+frame(a,2)+' 的 '+length(a.anchors[2].wy)+' 到 '+frame(a,3)+' 的 '+length(a.anchors[3].wy):'';
  if(!lateral&&!vertical)return noData(title,'当前机位无法判断横向间距，且前挥至疑似击球的纵向腕点不全。');
  const space=closer&&diff<0;
  const issue=space?'你在前挥到疑似击球之间把手收向身体中线，击球处横向空间比参考小。先排查来球是否挤身。':
    closer?'手腕在接近击球时向身体中线靠拢。仅凭这条轨迹不能认定挤身。':
    lateral?'没有稳定证据表明手腕在这段明显内收。':'当前只看腕部上下变化，横向击球空间无法判断。';
  return {...card(title,space?'优先验证':'片内观察',issue,[evidence,vertical].filter(Boolean).join('。')+'。',
    '如果球确实离身体太近，可能要临时收手让拍，增加偏离甜区的机会。手腕轨迹不能代替拍头或球的位置。',
    space||closer?'转肩后用最后一两步让身体与来球错开，让持拍手在身体外侧自然挥过。不要靠伸直手臂够球。':
      '先保持自然挥拍，固定喂球高度，用正面和侧面分别核对横向间距和击球前后位置。',
    '同一落点半速喂两组各 10 球。先照常打，再只调整最后两步。记录每组觉得挤身、打框和打进目标区的球数。'),priority:space,closer,lateral:!!lateral};
}

function finish({pair:[a,b],allowed}){
  const title='随挥动作';
  const end=band(a,4,'wy'),hit=band(a,3,'wy');
  if(!end)return noData(title,'随挥 '+frame(a,4)+' 附近腕点或髋部尺度无效，无法判断收拍位置。');
  const ref=allowed.includes('wy')?band(b,4,'wy'):null;
  const dir=gap(end,ref,'wy',.05);
  const rise=gap(hit,end,'wy',.05);
  const text=rise?'从疑似击球到随挥，持拍腕'+(rise>0?'上移':'下移')+'。':'只看所选随挥位置。';
  return {...card(title,dir?'阶段对照':'片内观察',text+(dir?'你的收拍手位比参考'+(dir<0?'高':'低')+'。':'')+'不能据此判定向前送拍不足。',
    (hit?'训练 '+frame(a,3)+' 腕 Y '+length(a.anchors[3].wy)+' → ':'训练 ')+frame(a,4)+' 腕 Y '+length(a.anchors[4].wy)+
    (ref?'，参考 '+frame(b,4)+' 腕 Y '+length(b.anchors[4].wy):'')+'。',
    '收拍高度随线路、旋转和所选结束时刻而变。如果为了摆出收拍姿势提前刹车，可能影响落点深度。',
    '让挥拍顺着出球方向继续，再自然绕回。若能稳定打深并回位，就保留自己的收拍高度。',
    '在对面发球线与底线之间选一块目标区。打 10 球，每球回到准备姿势，记录既落入区内又能及时回位的次数。'),rise};
}

export function diagnoses(model){
  return [takeback,knees,elbow,trunk,swing,finish].map(check=>check(model));
}

export function findings(model,cards=diagnoses(model)){
  const {pair,allowed}=model;
  const [a,b]=pair,items=[];
  const slow=pair.some(s=>s.options.slow);
  if(slow)items.push(['节奏受变速影响','只能核对动作先后。请用两段原速视频复测挥拍节奏，不能根据播放时长推断发力快慢。']);
  else{
    const gaps=a.durations.map((d,k)=>{
      // Conservative uncertainty from both endpoints in both clips.
      const margin=pair.reduce((total,s)=>{
        const rows=s.series;
        return total+[k,k+1].reduce((sum,j)=>{
          const i=rows.findIndex(r=>r.index===s.anchors[j].index),t=rows[i].t;
          return sum+Math.max(t-(rows[i-1]?.t??t),(rows[i+1]?.t??t)-t);
        },0);
      },0);
      return {k,diff:d-b.durations[k],margin};
    }).sort((x,y)=>Math.abs(y.diff)-Math.abs(x.diff));
    const {k,diff,margin}=gaps[0];
    const label=names[k]+'至'+names[k+1];
    const detail='训练 '+a.durations[k].toFixed(3)+' s，参考 '+b.durations[k].toFixed(3)+' s。';
    items.push(['节奏 · '+label,detail+(Math.abs(diff)>margin?
      '训练片该段'+(diff>0?'长':'短')+Math.abs(diff).toFixed(3)+' s。用相同喂球重复三次，复核这一段能否稳定重现，无需刻意追赶参考节奏。':
      '最大间隔差仍在两片各端点前后约一帧的波动范围内，先复核标记，不据此改变挥拍速度。')]);
  }

  const top=cards.find(c=>c.priority);
  if(top)items.push(['先练一件事 · 用脚步找击球空间',top.issue+' '+top.fix+' 见第 3 页第 05 项。']);
  else items.push(['本次复核',allowed.length?'先看第 2–3 页的分项证据。只在相同来球反复出现问题时调整，每轮只改一件事。':'暂停空间指标的跨片比较。第 2–3 页保留训练片内可确认的变化，参考片不作动作目标。']);
  const missing=cards.filter(c=>!c.evidence).map(c=>c.title);
  items.push(['如何使用这份报告', (missing.length?'无法判断的项目有'+missing.join('、')+'。':'')+'以下观察限于一次挥拍。可能影响是练习时要验证的假设，并非已测得的失误或成因。']);
  return items;
}
