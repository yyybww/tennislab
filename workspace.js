import {timeline,frameIndex,middle} from './timeline.js';
import {labels,point,joints} from './geometry.js';
import {analysisEngine,analyze,quality} from './analysis.js';
import {names,suggest,setMark,phaseAt} from './phases.js';
import {download} from './export.js';

const $=id=>document.getElementById(id);
const v=document.querySelector('video'), canvas=document.querySelector('#screen canvas');
const fields=['hand','view','from','to','confirm'];
const notes={side:'侧面可能遮住远侧关节，肩髋方向差可能未知。',front:'正面会压缩前后位移。',rear:'背面会压缩前后位移。',oblique:'斜视角存在透视缩短。',unknown:'未指定视角，跨视频测量请保持机位一致。'};
const fmt=(x,unit='°')=>Number.isFinite(x)?x.toFixed(1)+unit:'未知';
const percent=x=>fmt(x*100,'%');
let track,result,marks=[],running=null,session=0,current=-1;

function message(s,error=false){
  $('message').textContent=s;
  $('message').classList.toggle('error',error);
}
function pairs(id,items){
  const list=$(id);
  list.replaceChildren();
  for(const [name,value] of items){
    for(const [tag,text] of [['dt',name],['dd',value]]){
      const node=document.createElement(tag); node.textContent=text;list.append(node);
    }
  }
}
function hideResult(){
  result=null; marks=[];
  for(const id of ['values','stages','summary','chartBox']) $(id).hidden=true;
  $('note').hidden=false;
  $('viewNote').textContent=notes[$('view').value];
}
export function resetWorkspace(){
  session++;
  running?.abort();running=null;
  track=null;current=-1;
  hideResult();
  $('confirm').checked=false;
  $('frameInfo').textContent='';
  $('run').textContent='分析选区';
  $('run').disabled=$('prev').disabled=$('next').disabled=true;
  fields.forEach(id=>$(id).disabled=false);
  message('选择本机视频，按原始画面时间逐帧分析。');
}
export async function indexClip(file){
  const token=session;
  $('from').value='0';
  $('to').value=String(Math.ceil(v.duration*1000)/1000);
  try{
    const data=file || await (await fetch('./demo.mp4')).blob();
    const info=await timeline(data,v.duration);
    if(token!==session) return;
    track=info;
    $('run').disabled=false;
    message('限定一段正手的起止时间，勾选确认后可估算阶段。每次最多 1800 帧。');
    sync(v.currentTime);
  }catch{
    if(token===session) message('只能预览，未能读取可靠的帧时间。请尝试普通 MP4。',true);
  }
}
function jump(index){
  if(!track || index<0 || index>=track.pts.length)return;
  v.pause();
  v.currentTime=middle(track,index);
}
$('prev').onclick=()=>jump(current-1);
$('next').onclick=()=>jump(current+1);
for(const id of fields) $(id).oninput=()=>{
  if(result){
    hideResult();
    message('选区或参数已修改，请重新分析。');
    v.dispatchEvent(new Event('seeked'));
  }
  $('viewNote').textContent=notes[$('view').value];
};
$('run').onclick=async()=>{
  if(running){running.abort();return}
  if(!track)return;
  const start=$('from').valueAsNumber,end=$('to').valueAsNumber;
  if(!(start>=0 && end>start && end<=v.duration+.001)){
    message('起止时间须在视频内，终点必须晚于起点。',true);return;
  }
  const options={start,end,hand:$('hand').value,view:$('view').value,
    confirmed:$('confirm').checked,width:v.videoWidth,height:v.videoHeight};
  const token=session;
  const abort=new AbortController();running=abort;
  $('run').textContent='取消分析';
  fields.forEach(id=>$(id).disabled=true);
  v.pause();message('正在加载本地模型…');
  try{
    const cpu=await analysisEngine();
    const data=await analyze({url:v.src,track,options,engine:cpu,signal:abort.signal,
      progress:(n,total)=>message('本机逐帧分析中　'+n+' / '+total)});
    if(token!==session || abort.signal.aborted)return;
    result=data;
    marks=options.confirmed?suggest(data.rows):[];
    const q=quality(data.rows);
    pairs('quality',[['分析帧数',q.frames],['人体检出率',percent(q.detected)],['关键点有效率',percent(q.valid)],['持拍肘有效率',percent(q.angles.elbow)]]);
    for(const id of ['values','summary','chartBox']) $(id).hidden=false;
    $('note').hidden=true;
    $('stages').hidden=!options.confirmed;
    buildMarks();
    message(!q.single?'没有可用的单人画面。':!options.confirmed?'已计算二维数据。未确认正手，未推断阶段。':
      marks.length?'阶段由腕部运动估算，请逐帧复核。':'阶段证据不足，请手动标记或缩短选区。');
    jump(data.rows[marks[3]?.i??0].index);
    sync(v.currentTime);
  }catch(e){
    if(token===session) message(abort.signal.aborted?'已取消分析。':'分析未完成。'+e.message,true);
  }finally{
    if(token===session){
      running=null;
      $('run').textContent=result?'重新分析':'分析选区';
      fields.forEach(id=>$(id).disabled=false);
    }
  }
};
function buildMarks(){
  $('marks').replaceChildren();
  names.forEach((name,k)=>{
    const line=document.createElement('div');line.className='mark';
    const label=document.createElement('span');label.textContent=name;
    const go=document.createElement('button'), edit=document.createElement('button');
    const m=marks[k];
    go.disabled=!m;
    go.textContent=m?(m.source==='manual'?'手动 ':'估算 ')+result.rows[m.i].t.toFixed(3)+'s':'待标记';
    go.onclick=()=>jump(result.rows[m.i].index);
    edit.textContent='标记';
    edit.onclick=()=>{
      const i=current-result.rows[0].index;
      if(v.seeking||!result.rows[i]){message('请定位到分析选区内。',true);return}
      v.pause();
      if(!setMark(marks,k,i)){message('标记须按时间递增，可先清空再标记。',true);return}
      message('已手动标记'+name+'。');
      buildMarks();sync(v.currentTime);
    };
    line.append(label,go,edit);$('marks').append(line);
  });
}
$('erase').onclick=()=>{marks=[];buildMarks();sync(v.currentTime);message('已清空阶段，可按顺序重新标记。')};
for(const type of ['csv','json']) $(type).onclick=()=>download(result,marks,type);
function overlay(r,i){
  const ctx=canvas.getContext('2d'), w=canvas.width,h=canvas.height;
  const {width,height}=result.options;
  ctx.clearRect(0,0,w,h);
  canvas.hidden=!$('toggle').checked||!r.points;
  const pts=joints.map(j=>point(r.points?.[j],width,height));
  const visible=pts.some(Boolean);
  $('status').textContent=!$('toggle').checked?'已关闭骨骼显示':r.people>1?'检测到多人':!r.people?'未检测到人体':visible?'已检测到单人骨骼':'可见关节不足';
  if(r.wristJump && $('toggle').checked) $('status').textContent='腕点跳变，肘角未知';
  $('status').toggleAttribute('data-ok',visible && !r.wristJump && $('toggle').checked);
  if(canvas.hidden||!visible)return;
  ctx.save();ctx.lineWidth=2;
  for(const [key,color] of [['wrist','#ffe356'],['hip','#54dcff']]){
    ctx.strokeStyle=color;ctx.beginPath();
    let connected=false;
    for(let j=i;j>=0&&r.t-result.rows[j].t<.65;j--){
      const p=result.rows[j][key];
      if(!p || (key==='wrist' && result.rows[j].wristJump))break;
      ctx[connected?'lineTo':'moveTo'](p[0]*w/width,p[1]*h/height);
      connected=true;
    }
    ctx.stroke();
  }
  const lm=Array(33).fill(null);
  pts.forEach((p,k)=>{if(p)lm[joints[k]]=[p[0]/width,p[1]/height]});
  if(r.wristJump)lm[result.options.hand==='left'?15:16]=null;
  drawSkeleton(ctx,lm,w,h,'#d4ff39',Math.max(2,h/230));ctx.restore();
}
export function sync(t){
  if(!track)return false;
  current=frameIndex(track.pts,t);
  $('prev').disabled=current<=0;
  $('next').disabled=current>=track.pts.length-1;
  const stamp=current<0?'':(current+1)+' / '+track.pts.length+' 帧　'+track.pts[current].toFixed(3)+' s';
  $('frameInfo').textContent=stamp;
  if(!result)return false;
  const i=current-result.rows[0].index, r=result.rows[i];
  const phase=r?.points || marks.some(m=>m?.i===i && m.source==='manual')?phaseAt(i,marks):null;
  $('frameInfo').textContent=(phase?phase+'　':r?'':'选区外　')+stamp;
  for(const [k,node] of [...$('marks').children].entries())node.classList.toggle('active',phase===names[k]);
  pairs('metrics',[...Object.entries(labels).map(([key,name])=>[name,fmt(r?.[key])]),['髋中点位移',fmt(r?.displacement,' px')]]);
  drawPlot(r);
  if(!r)return false;
  overlay(r,i);
  return true;
}
for(const [key,name] of Object.entries(labels)) $('series').add(new Option(name,key));
$('series').onchange=()=>sync(v.currentTime);
const plot=$('plot');
new ResizeObserver(()=>{if(result)drawPlot(result.rows[current-result.rows[0].index])}).observe(plot);
function drawPlot(r){
  const {rows}=result, key=$('series').value;
  const width=plot.clientWidth, height=plot.clientHeight;
  if(width<60)return;
  const ctx=plot.getContext('2d'), scale=devicePixelRatio;
  plot.width=width*scale;plot.height=height*scale;ctx.scale(scale,scale);
  const left=38,span=width-left-20, t0=rows[0].t,dt=rows.at(-1).t-t0||1;
  const x=t=>left+span*(t-t0)/dt;
  const lo=key==='alignment'?-90:key==='lean'?-180:0, hi=key==='alignment'?90:180;
  const y=v=>12+(hi-v)*(height-36)/(hi-lo);
  function line(a,b,c,d,color){
    ctx.strokeStyle=color;ctx.beginPath();ctx.moveTo(a,b);ctx.lineTo(c,d);ctx.stroke();
  }
  ctx.font='11px system-ui';ctx.fillStyle='#a5afa9';
  for(const a of [lo,(hi+lo)/2,hi]){
    ctx.fillText(a+'°',0,y(a)+4);line(left,y(a),width-20,y(a),'#39413e');
  }
  ctx.textAlign='center';
  for(let j=0;j<=4;j++){
    const t=t0+dt*j/4;
    if(j===0 || rows.length>1)ctx.fillText(t.toFixed(2)+'s',x(t),height-4);
  }
  for(const m of marks)if(m){
    const pos=x(rows[m.i].t);
    line(pos,8,pos,height-22,'#748695');
  }
  ctx.lineWidth=2;ctx.strokeStyle='#d1fa4a';ctx.beginPath();
  let pen=false;
  for(const row of rows){
    if(row[key]==null){pen=false;continue}
    ctx[pen?'lineTo':'moveTo'](x(row.t),y(row[key]));pen=true;
  }
  ctx.stroke();
  if(r){
    line(x(r.t),6,x(r.t),height-22,'#fff');
    if(r[key]!=null){ctx.fillStyle='white';ctx.beginPath();ctx.arc(x(r.t),y(r[key]),4,0,2*Math.PI);ctx.fill()}
  }
  $('readout').textContent=fmt(r?.[key]);
}
plot.onclick=e=>{
  const {rows}=result;
  const f=Math.max(0,Math.min(1,(e.offsetX-38)/(plot.clientWidth-58)));
  const t=rows[0].t+f*(rows.at(-1).t-rows[0].t);
  jump(rows.reduce((a,b)=>Math.abs(a.t-t)<Math.abs(b.t-t)?a:b).index);
};
