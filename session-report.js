import {names} from './phases.js';
import {briefPages,briefStills,briefStyle} from './brief.js';
import {keys,metrics,views,unit,definition} from './comparison.js';
import {chart,documentHTML,esc,table,evidence} from './report.js';
import {signals,assessment} from './training.js';

const value=(n,d=1)=>Number.isFinite(n)?n.toFixed(d):'—';
const pct=v=>value(100*v)+'%';
const style=`
.contactSheet{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.contactSheet img{height:132px}
.contactSheet figure figcaption{font-size:12px;color:#08634b}
.graphs{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.graphs section{padding:5px;background:white}
.graphs svg{font-size:21px}
.recap .finding{padding:7px 12px;margin:6px 0}
.recap .finding p{font-size:13px;line-height:1.38;margin:3px 0}
.recap .finding h3{margin-bottom:3px}
.recap .finding b{color:#18694e}
.recap .note{line-height:1.4}
.recap .small{font-size:13px;color:#345249}
`;

function measurementPage({a,frames,marks,origin,feel,usable,cue}){
  const plots=keys.filter(k=>a.rates[k]>0);
  const q=a.q;
  const labels=marks.map((m,i)=>[names[i],m.index+1,value(m.t,3),...keys.map(k=>value(a.anchors[i][k],k.startsWith('w')?2:1))]);
  return `<h2>五个阶段与实测数据</h2>
<p class="note">${origin==='manual'?'手动添加':'从候选复核'} · ${esc(cue)} · ${marks.filter(m=>m.source==='manual').length} 个阶段手动定位 · 挤身感受${feel==='unknown'?'未记录':feel==='yes'?'有':'无'}</p>
<div class="contactSheet">${frames.map((frame,k)=>frame.replace(/<figcaption>.*?<\/figcaption>/,'<figcaption>'+names[k]+' · 第 '+(marks[k].index+1)+' 帧</figcaption>')).join('')}
<div class="small">准备至随挥共 ${q.frames} 帧<br>单人率 ${pct(q.single)}<br>关键点有效率 ${pct(q.valid)}<br>腕点跳变 ${a.series.filter(r=>r.wristJump).length} 帧<br>躯干长 L　${value(a.scale)} px<br>${usable?'按项检查可用性':'整拍质量不足，不计频次'}</div></div>
${table(['阶段','帧','秒',...keys.map(k=>metrics[k]+' '+unit(k))],[...labels,['有效率','','',...keys.map(k=>pct(a.rates[k]))]])}
<h3>角度与相对腕位置曲线</h3>
<div class="graphs">${plots.map(key=>'<section>'+chart({pair:[a],allowed:plots},key,null,true).replace('font-size="14"','font-size="21"')+'</section>').join('')}</div>
<p class="note">每段等宽，按视频时间定位。圆点为阶段标记，断线为缺测，整项缺失时不绘图。腕部坐标以髋中点为原点，单位为 L。</p>`;
}

function observations({cards,usable}){
  return '<h2>逐项观察与验证方法</h2><p class="note">'+
    (usable?'各项独立判断。练习供复核，只需先做简报里的一项。':'这拍整体质量不足，以下局部读数只供核对，不据此改动作。')+'</p>'+
    cards.map(c=>`<div class="finding"><h3>${c.title}　·　${c.status}</h3><p>${esc(c.issue)}</p>
    ${c.evidence?'<p class="small">'+esc(c.evidence)+'</p><p><b>可能影响　</b>'+esc(c.impact)+'</p><p><b>怎么做　</b>'+esc(c.fix)+'</p><p><b>复测　</b>'+esc(c.drill)+'</p>':''}</div>`).join('');
}

function breakdown(meta){
  const rows=Object.entries(signals).map(([key,title])=>{
    const {hits,n,label}=meta.stats[key];
    return [title,n?hits+' / '+n:'—',meta.total-n,n?label:key==='feel'?'未记录或不可用':'条件不足'];
  });
  return table(['画面或体感','出现 / 可用拍数','未计入','本次观察'],rows);
}
function details(meta,shots,plan,license){
  const pages=[];
  const add=(title,body)=>pages.push({title,body});
  add('个人训练分析',`<div class="hero"><h1>正手训练　/　${meta.total} 拍综合分析</h1><p>${esc(meta.file)}　·　${meta.hand==='left'?'左手':'右手'}　·　${views[meta.view]}　·　${meta.width} × ${meta.height}</p></div>
<h2>${plan.goal}</h2><div class="caution">${plan.seen}</div><h3>${plan.question}</h3><p>${plan.why}</p><p>${plan.cue}</p>
<h2>哪些情况反复出现</h2>${breakdown(meta)}
<p class="note">只统计已复核的正手。分母按项排除不可用的拍次，左右膝分开计。多次出现说明这次训练中看到了相同现象，不能推断长期技术问题。</p>
<h2>下一次怎么练</h2><article><h3>${plan.drill}</h3><p>①　${plan.first}</p><p>②　${plan.second}</p><p>${plan.check}</p></article>
<div class="caution">${plan.keep.text}</div><p class="note">${esc(meta.note)}　选区 ${meta.start}–${meta.end} 秒。疑似击球帧未经球拍、网球追踪确认。</p>`);
  for(const [i,shot] of shots.entries()){
    const title='第 '+(i+1)+' 拍　/　疑似击球 '+value(shot.a.times[3],3)+' 秒';
    add(title,measurementPage(shot));
    add(title,observations(shot));
  }
  add('方法与边界',`<h2>怎样读这份报告</h2>
<article><h3>取样与选帧</h3><p>本机用 MediaPipe Pose Landmarker Full 测姿态。结合相对腕迹和球路转向，或来球与短促声，寻找正手。声音不能单独证明触球。未检测拍面接触。只统计手动确认且不重叠的拍次。</p>
<h3>测量和缺失值</h3><p>${definition}</p><p>非单人、可见度或存在度低于 0.6、越界的点不补值。腕点跳变时不使用肘角和腕轨迹。有效率以双侧肩、肘、腕、髋、膝、踝为分母。单人率、点位有效率与相应指标有效率按 70% 筛查，仍不代表测量准确率。</p>
<h3>筛查依据</h3><p>前挥与疑似击球各取相邻三帧。正面或背面片中，腕与髋中点横向距离各组合均缩小至少 0.05 L 时记作靠近。膝角在两个窗口都至少 170° 才记作接近伸直。疑似击球时肘在同侧肩下方且三帧横向偏移都不超过 0.15 L，才记作肩下。随挥腕上移比较击球和末段窗口，差值至少 0.05 L。</p>
<p>以上均为画面观察。机位、拍摄角度、选帧、转体、遮挡和来球差异都会影响结果。只按可用拍数统计，不能判断实际触球、重心、力量或失误原因。手动填写的体感与画面分开记录。</p></article>
<h3>本机处理　/　AI Coach · MediaPipe Full · Rate My Tennis</h3>
<pre class="license">${esc(license.MIT.trim()+'\n\n'+license.NOTICE.trim())}</pre>`);
  return documentHTML('个人正手详细分析报告',pages.map(({title,body},i)=>`<section class="sheet recap"><header><span>TENNISLAB　/　${title}</span><span>${esc(meta.date)}　　${i+1} / ${pages.length}</span></header>${body}</section>`).join(''),style);
}

export async function sessionReport(session,shots,signal){
  const {stats,key,plan,chosen,example}=assessment(shots);
  const {file,options,video,date,note}=session;
  const license=await (await fetch('./report-license.json',{signal})).json();
  const meta={date,file,video,note,...options,total:shots.length,stats,main:key,
    goal:plan.goal,cue:plan.cue,updated:new Date().toISOString(),
    confirmations:shots.map(({marks,flags,origin,feel,confirmedAt})=>({marks,flags,origin,feel,confirmedAt}))};
  const brief=briefStills(plan,chosen.a);
  for(const shot of shots){
    if(!shot.frames||shot===chosen){
      shot.frames=await evidence({...session,marks:shot.marks.map(m=>({i:m.index-session.rows[0].index}))},0,signal,
        shot.a.anchors,shot===chosen?brief:null);
    }
  }
  const summary='已确认 '+shots.length+' 拍，图为第 '+example+' 拍，击球时刻为估计值。';
  const body=briefPages(plan,brief.stills,{file,options,date,summary},'',note,esc);
  const coach=documentHTML('个人正手教练简报',body,briefStyle,license.MIT+'\n'+license.NOTICE);
  return {meta,coach,detail:details(meta,shots,plan,license)};
}
