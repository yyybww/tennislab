import {PoseLandmarker,FilesetResolver} from './vision_bundle.js';
import {analysisEngine,analyze,quality} from './analysis.js';
import {timeline,frameIndex,middle} from './timeline.js';
import {names,suggest,setMark} from './phases.js';
import {compare,confirmed,views,metrics,timeAt,nearest,phasePosition} from './comparison.js';
import {showReport} from './preview.js';
import {skeleton,snapshot,chart,trajectory,details,intervals,buildReport} from './report.js';

Object.assign(window,{PoseLandmarker,FilesetResolver});
const $=id=>document.getElementById(id);
const speed=()=>Number($('rate').value);
const say=s=>{$('feedback').textContent=s};
let model=null,position=0,playing=false,tick,exporting;
const lanes=['训练视频','参考动作'].map(makeLane);
function makeLane(title,side){
  const el=$('lane').content.firstElementChild.cloneNode(true);
  $('sides').append(el);
  const find=s=>el.querySelector(s);
  const v=find('video'),canvas=find('canvas'),input=find('input[type=file]');
  const ui=Object.fromEntries(['pick','fileName','play','prev','next','seek','view','hand','single','from','to',
    'slow','run','status','review','count','erase','anchors'].map(k=>[k,find('.'+k)]));
  find('h2').textContent=title;
  for(const [key,name] of Object.entries(views))ui.view.add(new Option(name,key));
  const lane={el,ui,v,side,current:0,marks:[],paint,jump,controls};
  let version=0,job;
  const status=msg=>{ui.status.textContent=msg};
  function clearAnalysis(){
    lane.rows=null;lane.options=null;lane.marks=[];
    ui.review.hidden=canvas.hidden=true;
    ui.run.textContent='分析选区';
    updateGate();
  }
  function controls(){
    const pts=lane.track?.pts;
    ui.play.disabled=ui.seek.disabled=!pts;
    ui.prev.disabled=!pts || lane.current<=Number(ui.seek.min);
    ui.next.disabled=!pts || lane.current>=Number(ui.seek.max);
    ui.run.disabled=!pts;
  }
  function open(file){
    if(!file)return;
    unlock();$('camera').checked=false;$('creditLine').value='';$('reportMemo').value='';
    version++;job?.abort();job=null;
    v.pause();clearAnalysis();
    lane.track=null;lane.current=0;controls();updateGate();
    ui.single.checked=ui.slow.checked=false;ui.view.value='unknown';ui.hand.value='';
    ui.from.value=0;ui.to.value='';ui.seek.value=0;
    find('output').textContent='—';
    if(lane.url)URL.revokeObjectURL(lane.url);
    lane.url=URL.createObjectURL(file);
    lane.file=ui.fileName.textContent=file.name;
    find('.screen span').hidden=true;
    status('正在读取帧时间…');
    const token=version;
    v.onloadedmetadata=async()=>{
      try{
        const track=await timeline(file,v.duration);
        if(token!==version)return;
        lane.track=track;
        const scale=Math.min(1,960/Math.max(v.videoWidth,v.videoHeight));
        canvas.width=Math.round(v.videoWidth*scale);canvas.height=Math.round(v.videoHeight*scale);
        ui.to.value=Math.ceil(v.duration*1000)/1000;
        ui.seek.max=track.pts.length-1;
        setupStatus();updateGate();
        paint();
      }catch{if(token===version)status('没有可靠的帧时间，请换用普通 MP4。')}
    };
    v.onerror=()=>{
      if(token!==version)return;
      job?.abort();unlock();lane.track=null;clearAnalysis();controls();
      status('视频解码失败，请尝试 H.264 MP4。');
    };
    v.src=lane.url;v.load();
  }
  ui.pick.onclick=()=>input.click();
  input.onchange=()=>{open(input.files[0]);input.value=''};
  el.ondragover=e=>e.preventDefault();
  el.ondrop=e=>{e.preventDefault();open(e.dataTransfer.files[0])};
  function paint(t=v.currentTime){
    if(!lane.track || v.seeking)return;
    const pts=lane.track.pts,i=Math.max(0,frameIndex(pts,t));
    ui.seek.value=lane.current=i;
    const r=lane.rows?.[i-lane.rows[0].index];
    find('output').textContent='#'+(i+1)+' · '+pts[i].toFixed(3)+' s';
    canvas.hidden=!($('bones').checked && r?.points);
    if(!canvas.hidden){
      canvas.getContext('2d').clearRect(0,0,canvas.width,canvas.height);
      skeleton(canvas,r,lane.options,side);
    }
    for(const [k,row] of [...ui.anchors.children].entries())
      row.classList.toggle('active',!!r && lane.marks[k]?.i===i-lane.rows[0].index);
    controls();
  }
  function jump(index){
    v.pause();
    const target=middle(lane.track,index);
    if(!v.seeking && Math.abs(v.currentTime-target)<1e-6 && v.readyState>=2){paint();return}
    v.currentTime=target;
  }
  function move(i){
    stop();
    if(model)locate(phasePosition(model.pair[side].times,lane.track.pts[i]));
    else jump(i);
  }
  ui.seek.oninput=()=>move(ui.seek.valueAsNumber);
  ui.prev.onclick=()=>move(lane.current-1);
  ui.next.onclick=()=>move(lane.current+1);
  ui.play.onclick=()=>{
    if(!v.paused){v.pause();return}
    v.playbackRate=speed();
    v.play().catch(()=>status('无法播放视频'));
  };
  v.onseeking=()=>{canvas.hidden=true};
  v.onseeked=()=>paint();
  v.onloadeddata=()=>paint();
  let callback;
  function refresh(_,meta){
    if(v.paused)return;
    paint(meta.mediaTime);
    callback=v.requestVideoFrameCallback(refresh);
  }
  v.onplay=()=>{
    ui.play.textContent='暂停';
    if(v.requestVideoFrameCallback)callback=v.requestVideoFrameCallback(refresh);
  };
  v.ontimeupdate=()=>{if(!v.requestVideoFrameCallback && !v.paused)paint()};
  v.onpause=()=>{
    ui.play.textContent='播放';
    if(callback!=null)v.cancelVideoFrameCallback(callback);
    paint();
  };
  function setupStatus(){
    if(!lane.track)return;
    const start=ui.from.valueAsNumber,end=ui.to.valueAsNumber;
    let hint='请点击「分析选区」。';
    if(!ui.hand.value)hint='请选择持拍手。';
    else if(!(start>=0 && end>start && end<=v.duration+.001))hint='请检查选区起止时间。';
    else if(!ui.single.checked)hint='截取一次正手，勾选「一次正手」。';
    status(lane.track.pts.length+' 帧 · '+v.duration.toFixed(3)+' s · '+hint);
  }
  ui.slow.oninput=()=>{if(lane.options)lane.options.slow=ui.slow.checked};
  for(const field of find('.setup').querySelectorAll('input:not(.slow),select'))field.oninput=()=>{
    if(field===ui.view)$('camera').checked=false;
    if(job){job.abort();return}
    if(lane.rows)clearAnalysis();
    setupStatus();
  };
  ui.run.onclick=async()=>{
    if(job){job.abort();return}
    const start=ui.from.valueAsNumber,end=ui.to.valueAsNumber;
    if(!ui.hand.value || !ui.single.checked){status('请选择持拍手，并确认选区内仅有一次正手。');return}
    if(!(start>=0 && end>start && end<=v.duration+.001)){status('请检查选区起止时间。');return}
    const options={start,end,confirmed:true,width:v.videoWidth,height:v.videoHeight,hand:ui.hand.value,view:ui.view.value};
    const controller=new AbortController(),signal=controller.signal;
    v.pause();clearAnalysis();job=controller;ui.run.textContent='取消分析';
    status('正在加载 MediaPipe Full…');
    try{
      const engine=await analysisEngine();
      signal.throwIfAborted();
      const {rows}=await analyze({...lane,engine,options,signal,progress:(n,total)=>status('本机分析中　'+n+' / '+total)});
      signal.throwIfAborted();
      if(rows.length<5 || !rows.some(r=>r.people===1 && r.valid)){
        status('单人画面不足或选区少于五帧，请重新选择。');return;
      }
      lane.rows=rows;lane.options={...options,slow:ui.slow.checked};lane.marks=suggest(rows);
      ui.review.hidden=false;
      const q=quality(rows);
      status(rows.length+' 帧 · 关键点有效率 '+(q.valid*100).toFixed(1)+'% · '+(lane.marks.length?'候选须逐项复核':'无完整候选，请手动定位'));
      review();jump(rows[lane.marks[0]?.i??0].index);
    }catch(e){if(job===controller)status(signal.aborted?'分析已取消。':e.message)}
    finally{
      if(job===controller){job=null;ui.run.textContent=lane.rows?'重新分析':'分析选区'}
    }
  };
  function review(){
    ui.anchors.replaceChildren();
    names.forEach((name,k)=>{
      const line=document.createElement('div'),go=document.createElement('button'),mark=document.createElement('button');
      line.className='mark';
      const m=lane.marks[k];
      go.disabled=!m;
      go.textContent=m?(m.reviewed?'已确认':'候选')+' #'+(lane.rows[m.i].index+1):'待定位';
      go.classList.toggle('done',!!m?.reviewed);
      go.onclick=()=>jump(lane.rows[m.i].index);
      mark.textContent=m?.reviewed?'改为当前帧':'确认当前帧';
      mark.onclick=()=>{
        if(v.seeking || !v.paused || v.readyState<2){status('请暂停并等待当前画面定位完成。');return}
        const i=lane.current-lane.rows[0].index;
        if(!lane.rows[i]){status('当前帧在分析选区外，请重新定位。');return}
        if(!setMark(lane.marks,k,i)){status('关键帧必须递增。若候选位置不合适，请先清空。');return}
        lane.marks[k].reviewed=true;
        status('已确认'+name+' · 第 '+(lane.current+1)+' 帧'+(!lane.rows[i].points?' · 该帧无单人姿态':''));
        review();
      };
      line.append(name,go,mark);ui.anchors.append(line);
    });
    ui.count.textContent=lane.marks.filter(m=>m?.reviewed).length+' / 5 已确认';
    updateGate();paint();
  }
  ui.erase.onclick=()=>{lane.marks=[];review();status('已清空，请重新标记。')};
  return lane;
}
function updateGate(){
  $('align').disabled=!lanes.every(confirmed);
  $('reportHint').textContent=$('align').disabled?'尚未完成关键帧确认。请分析两侧选区并各复核五帧，候选不会自动写入报告。':'关键帧已复核，请核对机位并点击「按阶段对齐」。';
  $('remaining').textContent=lanes.map((l,i)=>(i?'参考':'训练')+' · '+
    (!l.track?'请导入视频':!l.rows?'待分析选区':'已确认 '+l.marks.filter(m=>m?.reviewed).length+'/5')).join('　｜　');
}
function mode(linked){
  $('results').hidden=$('edit').hidden=!linked;
  $('gate').hidden=linked;
  $('report').disabled=!linked;
  $('reportHint').classList.toggle('ready',linked);
  if(linked)$('reportHint').textContent='默认生成教练简报，预览时可切换详细分析报告，再导出 HTML 或 PDF。'+(model.allowed.length===6?'':model.note);
  for(const lane of lanes){
    const {ui,el,track,side}=lane;
    for(const node of [el.querySelector('.setup'),ui.play,ui.status])node.hidden=linked;
    ui.review.hidden=linked || !lane.rows;
    ui.seek.min=linked?model.pair[side].anchors[0].index:0;
    ui.seek.max=linked?model.pair[side].anchors[4].index:(track?.pts.length??2)-1;
    lane.controls();
  }
}
function unlock(){
  stop();
  exporting?.abort();exporting=null;$('report').textContent='生成训练报告';
  say('');
  model=null;mode(false);updateGate();
}
$('edit').onclick=unlock;
$('rate').onchange=()=>lanes.forEach(({v})=>{v.playbackRate=speed()});
$('bones').onchange=()=>lanes.forEach(l=>l.paint());
$('align').onclick=()=>{
  if(!lanes.every(confirmed))return;
  model=compare(lanes,$('camera').checked);
  mode(true);
  $('warning').textContent=model.note+'　关键点有效率（训练 / 参考）'+
    model.pair.map(s=>(s.q.valid*100).toFixed(1)+'%').join(' / ');
  $('warning').classList.toggle('pass',model.allowed.length===6);
  $('details').innerHTML=details(model);
  $('metric').replaceChildren(...model.allowed.map(k=>new Option(metrics[k],k)));
  $('metric').closest('.chart').hidden=!model.allowed.length;
  $('wrist').hidden=!model.allowed.includes('wx');
  locate(3);
};
names.forEach((name,i)=>{
  const button=document.createElement('button');
  button.textContent=name;
  button.onclick=()=>{stop();locate(i)};
  $('phases').append(button);
});
function draw(){
  $('figure').innerHTML=chart(model,$('metric').value,position);
}
$('metric').onchange=draw;
$('figure').onclick=e=>{
  const box=$('figure').querySelector('svg').getBoundingClientRect();
  stop();locate(((e.clientX-box.left)/box.width*860-68)/184);
};
function locate(p){
  position=Math.min(4,Math.max(0,p));
  const rows=model.pair.map(({times,series},side)=>{
    const l=lanes[side],idx=nearest(l.track.pts,timeAt(times,position));
    l.jump(idx);return series[idx-series[0].index];
  });
  const k=Math.floor(position);
  $('position').textContent=names[k]+(k===4?'':' → '+names[k+1]+'　'+Math.round((position-k)*100)+'%');
  for(const [i,node] of [...$('phases').children].entries())node.classList.toggle('active',i===k);
  $('stats').innerHTML=model.allowed.length?snapshot(model,rows):intervals(model);
  $('path').innerHTML=trajectory(model,position);
  draw();
}

function stop(){
  playing=false;clearTimeout(tick);$('syncPlay').textContent='同步回放';
}
$('syncPlay').onclick=()=>{
  if(playing){stop();return}
  if(position>=4)locate(0);
  playing=true;$('syncPlay').textContent='暂停回放';
  const {times,series}=model.pair[0];
  let i=series.findIndex(r=>r.p>position+1e-8);
  function next(){
    if(i<0 || i>=series.length){stop();return}
    const wait=(series[i].t-timeAt(times,position))*1000/speed();
    tick=setTimeout(function advance(){
      if(lanes.some(l=>l.v.seeking)){tick=setTimeout(advance,8);return}
      locate(series[i++].p);next();
    },wait);
  }
  next();
};
$('report').onclick=async()=>{
  if(!model || !lanes.every(confirmed) || exporting)return;
  stop();
  const job=exporting=new AbortController();
  $('report').disabled=true;$('report').textContent='正在生成…';say('正在本机提取十张关键帧…');
  try{
    const html=await buildReport(model,lanes,$('creditLine').value,job.signal,$('reportMemo').value.trim());
    job.signal.throwIfAborted();
    showReport(html);
    say('');
  }catch(e){if(!job.signal.aborted)$('reportHint').textContent='报告生成失败。'+e.message}
  finally{if(exporting===job){exporting=null;$('report').disabled=false;$('report').textContent='生成训练报告'}}
};
