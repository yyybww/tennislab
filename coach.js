import {PoseLandmarker,FilesetResolver} from './vision_bundle.js';
import {analysisEngine,analyze,withDecoder} from './analysis.js';
import {timeline,frameIndex,middle} from './timeline.js';
import {names,setMark} from './phases.js';
import {views} from './comparison.js';
import {framing} from './brief.js';
import {esc} from './report.js';
import {showReport} from './preview.js';
import {signals,observe,validateShot,progress} from './training.js';
import {sessionReport} from './session-report.js';
import {suggestAround} from './swings.js';
import {detect,reasons} from './strikes.js';

Object.assign(window,{PoseLandmarker,FilesetResolver});
const $=id=>document.getElementById(id);
const v=document.querySelector('video');
const localDate=d=>new Date(d-d.getTimezoneOffset()*60000).toISOString().slice(0,10);
const today=localDate(new Date());
let file,track,session,job,previewJob,selected,stage=3,queue=[],reports,records=[],loading=0;
let erased=null,stopAt=null;
const primary=c=>!!(c.likely||c.shot||c.origin==='manual');
const message=(text,error=false)=>{
  $('message').textContent=text;
  $('message').classList.toggle('error',error);
};
const accepted=()=>queue.map(c=>c.shot).filter(Boolean).sort((a,b)=>a.start-b.start);
const frame=()=>Math.max(0,frameIndex(track.pts,v.currentTime));
const date=$('date');
date.max=date.value=today;
for(const [key,name] of Object.entries(views))$('view').add(new Option(name,key));
$('view').value='unknown';
for(const [key,name] of Object.entries(signals))$('metric').add(new Option(name,key));
import {archive} from './archive.js';
// Digest all chunks, including the final partial one. Renaming an identical
// clip or editing the date must not create evidence for a second session.
async function videoId(f,signal){
  const hashes=[],chunk=8*1024*1024;
  for(let p=0;p<f.size;p+=chunk){
    signal.throwIfAborted();
    hashes.push(await crypto.subtle.digest('SHA-256',await f.slice(p,p+chunk).arrayBuffer()));
  }
  const bytes=await crypto.subtle.digest('SHA-256',await new Blob(hashes).arrayBuffer());
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
function lock(){
  const busy=!!job;
  $('pick').disabled=busy;
  for(const id of ['date','view','hand','from','to','noteInput'])$(id).disabled=busy||!!session;
  $('scan').disabled=!track||!!session;
  for(const id of ['add','accept','skip','feel','mark','report'])$(id).disabled=busy||!session;
  $('queue').inert=$('editor').inert=$('groups').inert=$('restore').inert=$('review').inert=busy;
  $('reset').disabled=busy;
}
function jump(i){
  stopAt=null;
  if(!track)return;
  v.pause();
  v.currentTime=middle(track,Math.max(0,Math.min(track.pts.length-1,i)));
}
function sync(){
  if(!track)return;
  const i=frame();
  if(stopAt!=null&&i>=stopAt){jump(stopAt);return}
  $('seek').value=i;
  $('clock').textContent='#'+(i+1)+' · '+track.pts[i].toFixed(3)+' s';
}
v.ontimeupdate=v.onseeked=sync;
$('play').onclick=()=>v.paused?v.play():v.pause();
v.onplay=()=>$('play').textContent='暂停';
v.onpause=()=>$('play').textContent='播放';
function watchEnd(){
  if(stopAt==null)return;
  if(frame()>=stopAt)jump(stopAt);
  else if(!v.paused)requestAnimationFrame(watchEnd);
}
$('replay').onclick=async()=>{
  const [a,,,,b]=selected.marks;
  if(!a||!b)return;
  jump(session.rows[a.i].index);
  stopAt=session.rows[b.i].index;
  try{await v.play();watchEnd()}catch{stopAt=null}
};
$('prev').onclick=()=>jump(frame()-1);
$('next').onclick=()=>jump(frame()+1);
$('speed').onchange=()=>v.playbackRate=Number($('speed').value);
$('seek').oninput=()=>jump($('seek').valueAsNumber);
$('pick').onclick=()=>{$('file').value='';$('file').click()};
$('file').onchange=()=>load($('file').files[0]);
window.ondragover=e=>e.preventDefault();
window.ondrop=e=>{e.preventDefault();if(!$('work').hidden)load(e.dataTransfer.files[0])};
function clear(){
  previewJob?.abort();session=selected=reports=erased=stopAt=null;queue=[];
  $('groups').hidden=$('restore').hidden=true;
  for(const id of ['review','editor','sessionLink','results'])$(id).hidden=true;
  $('queue').textContent='复核每个候选，只确认看得清的正手。';
  $('scan').hidden=false;$('reset').hidden=true;$('scan').textContent='查找挥拍';lock();
}
function load(f){
  if(!f||job)return;
  const seq=++loading;
  v.pause();track=null;clear();file=f;
  if(v.src)URL.revokeObjectURL(v.src);
  for(const id of ['play','seek','prev','next'])$(id).disabled=true;
  $('empty').hidden=true;$('filename').textContent=f.name;
  $('noteInput').value='';$('from').value=0;
  date.value=f.lastModified?localDate(new Date(f.lastModified)):today;
  if(date.value>today)date.value=today;
  message('正在读取本机视频…');
  v.onerror=()=>message('无法播放该视频，请尝试普通 MP4。',true);
  v.onloadedmetadata=async()=>{
    try{
      const data=await timeline(f,v.duration);
      if(seq!==loading)return;
      track=data;
      $('to').value=Math.ceil(v.duration*1000)/1000;
      $('seek').max=track.pts.length-1;
      for(const id of ['play','seek','prev','next'])$(id).disabled=false;
      v.playbackRate=Number($('speed').value);
      lock();sync();
      message('日期默认取文件修改日，请核对日期和拍摄方向。确认正手后，报告和关键帧保存在当前浏览器。');
    }catch{if(seq===loading)message('帧时间无法读取，请尝试普通 MP4。',true)}
  };
  v.src=URL.createObjectURL(f);
}
$('scan').onclick=async()=>{
  if(job){job.abort();return}
  if(!track)return;
  const options={hand:$('hand').value,view:$('view').value,width:v.videoWidth,height:v.videoHeight,
    start:$('from').valueAsNumber,end:$('to').valueAsNumber};
  if(!date.value||!date.validity.valid)return message('请核对训练日期，不能晚于今天。',true);
  if(!(options.start>=0&&options.end>options.start&&options.end<=v.duration+.001))
    return message('请选择视频内的有效时间段。',true);
  const signal=(job=new AbortController()).signal;
  v.pause();document.querySelector('.config details').open=false;
  $('scan').textContent='取消分析';lock();
  message('正在准备动作分析，首次需加载约 18 MB，请稍候…');
  try{
    const engine=await analysisEngine(),video=await videoId(file,signal);
    const {rows}=await analyze({url:v.src,engine,track,options,signal,progress:(n,total)=>{
      $('progress').hidden=false;$('progress').value=n/total;
      message('本机逐帧扫描　'+n+' / '+total+' 帧');
    }});
    signal.throwIfAborted();
    session={id:crypto.randomUUID(),video,rows,options,track,url:v.src,date:date.value,file:file.name,note:$('noteInput').value.trim()};
    queue=await detect(session,file,signal,(n,total)=>message('核对挥拍、来球和声音　'+n+' / '+total));
    $('filename').textContent=file.name+'　·　'+date.value+'　·　'+rows.length+' 帧　·　'+queue.length+' 个候选';
    $('scan').textContent='重新选区';$('scan').hidden=true;$('reset').hidden=false;
    if(queue.length)select(queue.find(primary)||queue[0]);
    else{jump(rows[0].index);drawQueue();message('没有找到可靠候选。请定位到击球附近，点“手动添加”后标出五帧。')}
  }catch(e){clear();message(signal.aborted?'已取消分析。':e.message,true)}
  finally{job=null;$('progress').hidden=true;lock()}
};
$('reset').onclick=()=>{
  if(job)return;
  clear();$('scan').hidden=false;$('reset').hidden=true;
  message('已保存的报告仍在训练档案中。可调整选区后重新扫描。');
};
function drawQueue(){
  $('queue').replaceChildren();
  const count=queue.filter(primary).length;
  $('groups').hidden=!queue.length;
  $('likely').textContent='优先复核 '+count;
  $('pending').textContent='待确认 '+(queue.length-count);
  $('likely').disabled=!count;
  $('pending').disabled=count===queue.length;
  $('likely').setAttribute('aria-pressed',primary(selected||{}));
  $('pending').setAttribute('aria-pressed',!primary(selected||{}));
  for(const [i,c] of queue.entries()){
    if(primary(c)!==primary(selected||{}))continue;
    const b=document.createElement('button');
    const t=session.rows[c.marks[3]?.i??c.center].t;
    b.className=(c===selected?'selected ':'')+(c.shot?'done':'');
    b.innerHTML=(c.origin==='manual'?'补拍 ':'候选 ')+(i+1)+'　'+t.toFixed(2)+' s<span>'+
      (c.shot?(c.dirty?'有修改':'✓ 已确认'):c.skip?'已跳过':!c.marks[3]?'待定位':c.likely?'疑似实球':c.kind==='shadow'?'疑似空挥':c.kind==='joined'?'双手靠近':c.kind==='recovery'?'疑似回位':c.kind==='move'?'疑似移动':'待确认')+'</span>';
    if(!primary(c))b.querySelector('span').className='await';
    b.onclick=()=>select(c);$('queue').append(b);
  }
}
$('likely').onclick=()=>select(queue.find(primary));
$('pending').onclick=()=>select(queue.find(c=>!primary(c)));
function choose(k,seek=true){
  stage=k;
  [...$('strip').children].forEach((b,i)=>b.classList.toggle('selected',k===i));
  $('mark').textContent='用当前帧标记「'+names[k]+'」';
  const m=selected.marks[k];
  if(seek&&m)jump(session.rows[m.i].index);
  else if(seek&&k===3)jump(session.rows[selected.center].index);
}
function select(c){
  selected=c;drawQueue();
  $('editor').hidden=$('review').hidden=false;
  $('feel').value=c.feel||'unknown';
  $('accept').textContent=c.shot?'更新这拍':'确认这拍正手';
  $('skip').textContent=c.shot?'移除这拍':'跳过';
  message(c.cue==='gap'&&!c.marks[3]?'手腕跟踪在这里中断。请核对是否为正手，选出疑似击球帧，再补齐空位。看不清可以跳过。':
    '请核对五个阶段，尤其是球和拍面最接近的时刻。看不清时可以跳过。');
  renderStrip();choose(3);
}
function contactCue(c){
  if(c.marks[3]?.source==='manual')return '手动定位';
  if(c.cue==='turn')return '疑似球路转向';
  if(c.cue==='gap')return '待手动定位';
  if(c.cue==='arrival')return '来球与声音';
  return c.origin==='manual'?'待手动定位':'仅按挥拍估计';
}
function contactFrames(c){
  const panel=$('contact'),m=c.marks[3];
  panel.replaceChildren();$('cue').textContent=contactCue(c);
  if(!m&&c.cue!=='gap')return [];
  const i=m?.i??c.center,row=session.rows[i];
  const focus=m?.source==='estimated'&&c.focus;
  const anchor=focus||(!row.wristJump&&row.wrist)||row.hip;
  if(!anchor||!row.torso)return [];
  const {width,height}=session.options;
  const size=Math.min(row.torso*(focus?1.95:3.5),width,height);
  const x=Math.max(0,Math.min(width-size,anchor[0]-size/2));
  const y=Math.max(0,Math.min(height-size,anchor[1]-size*(focus ? .5 : .4)));
  return session.rows.slice(Math.max(0,i-1),i+2).map(r=>{
    const b=document.createElement('button'),canvas=document.createElement('canvas');
    canvas.width=canvas.height=240;
    b.classList.toggle('selected',!!m&&row===r);
    b.append(canvas,'#'+(r.index+1));panel.append(b);
    b.onclick=()=>{choose(3,false);jump(r.index)};
    return {index:r.index,draw:video=>canvas.getContext('2d').drawImage(video,x,y,size,size,0,0,240,240)};
  });
}
async function renderStrip(){
  previewJob?.abort();
  const signal=(previewJob=new AbortController()).signal;
  const {marks}=selected,contact=contactFrames(selected);
  const [a,,,,b]=marks;
  const time=m=>m?session.rows[m.i].t.toFixed(2):'—';
  $('span').textContent=time(a)+' – '+time(b)+' 秒';
  $('replay').disabled=!a||!b;
  $('suggest').hidden=marks.every(Boolean);
  $('suggest').textContent=marks[3]?'补齐参考帧':'按当前击球位置补空位';
  $('evidence').textContent=marks[3]?.source==='manual'?'击球帧已手动定位，请核对整个区间。':
    (reasons[selected.kind]||'请核对动作')+(selected.kind==='turn'&&selected.sound?'，附近也有短促声':'')+'。'+
    (selected.likely?'请确认属于正手。':selected.audioMissing?'声音不可用，请看原片。':'未确认不计入报告。');
  const strip=$('strip');strip.replaceChildren();
  const canvases=names.map((name,k)=>{
    const b=document.createElement('button'),canvas=document.createElement('canvas');
    canvas.width=300;canvas.height=250;
    const label=document.createElement('span');
    label.textContent=name+' '+(marks[k]?'#'+(session.rows[marks[k].i].index+1):'待选');
    b.append(canvas,label);b.onclick=()=>choose(k);strip.append(b);
    return canvas;
  });
  try{
    await withDecoder({...session,signal},async(read,video)=>{
      for(const crop of contact){
        await read(crop.index);signal.throwIfAborted();crop.draw(video);
      }
      for(const [k,m] of marks.entries())if(m){
        const row=session.rows[m.i];
        await read(row.index);signal.throwIfAborted();
        const {x,y,w,h}=framing([row],session.options),scale=Math.min(300/w,250/h);
        canvases[k].getContext('2d').drawImage(video,x,y,w,h,(300-w*scale)/2,(250-h*scale)/2,w*scale,h*scale);
      }
    });
  }catch(e){if(!signal.aborted)message('缩略图读取失败，可逐帧查看。'+e.message,true)}
}
$('add').onclick=()=>{
  const center=frame()-session.rows[0].index;
  if(!session.rows[center])return message('请先将视频定位到分析选区内。',true);
  const c={center,origin:'manual',kind:'manual',marks:Array(5).fill(null)};
  queue.push(c);select(c);
  message('定位到击球画面，可点“按当前击球位置补空位”，再调整起点和终点。');
};
function mark(k){
  v.pause();
  const i=frame()-session.rows[0].index;
  if(v.seeking||!session.rows[i])return message('请等待定位完成，并选择分析范围内的帧。',true);
  if(!setMark(selected.marks,k,i))return message('五帧必须依次向后。可先调整相邻阶段。',true);
  selected.skip=false;selected.dirty=true;renderStrip();choose(k,false);drawQueue();
  if(session.rows[i].people!==1)message('这一帧未识别到单人。请检查选区是否跨过片头、转场或遮挡。',true);
  else message('已标记'+names[k]+'，确认后写入档案。');
}
$('mark').onclick=()=>mark(stage);
$('startHere').onclick=()=>mark(0);
$('endHere').onclick=()=>mark(4);
$('suggest').onclick=()=>{
  v.pause();
  const m=selected.marks;
  const i=m[3]?.i??(frame()-session.rows[0].index);
  if(v.seeking||!session.rows[i])return message('请等待定位完成，并选择分析范围内的帧。',true);
  if(!m[3]&&!setMark(m,3,i))return message('请先定位到前挥和随挥之间的击球画面。',true);
  const estimates=suggestAround(session.rows,i);
  for(const [k,p] of estimates.entries())if(p&&!m[k]&&setMark(m,k,p.i))m[k]=p;
  selected.dirty=true;selected.skip=false;renderStrip();choose(3);drawQueue();
  message('已保留原标记。其余参考帧请逐张核对，仍然空缺的阶段请手动标记。');
};
function erase(c){
  previewJob?.abort();v.pause();stopAt=null;
  erased=c;queue.splice(queue.indexOf(c),1);
  $('restore').hidden=false;
  const next=queue.find(q=>primary(q)===primary(c))||queue[0];
  if(next)select(next);
  else{
    selected=null;drawQueue();
    $('editor').hidden=$('review').hidden=true;
  }
  message('区间已删除，可恢复为待复核片段。');
}
$('removeClip').onclick=()=>{
  if(!selected.shot)return erase(selected);
  if(confirm('删除这拍并更新档案？最后一拍删除后本次档案也会移除。恢复片段后需重新确认。'))save(true,true);
};
$('restore').onclick=()=>{
  const c=erased;
  if(!c)return;
  erased=null;$('restore').hidden=true;c.skip=false;
  queue.push(c);queue.sort((a,b)=>a.center-b.center);select(c);
};
$('feel').onchange=()=>{selected.feel=$('feel').value;selected.dirty=true;drawQueue()};
function advance(){
  const next=queue.find(c=>c!==selected&&!c.shot&&!c.skip&&primary(c)===primary(selected));
  if(next)select(next);
  else{drawQueue();message(accepted().length?'已保存。只有确认过的正手计入报告，可继续查看其他片段。':'没有已确认的正手。可手动添加或重新选择候选。')}
}
$('skip').onclick=()=>{
  if(selected.shot){
    if(confirm('从本次训练移除这一拍？如果是最后一拍，将删除本次档案。'))save(true);
  }else{selected.skip=true;advance()}
};
$('accept').onclick=()=>save(false);
async function save(remove,discard=false){
  if(job)return;
  const signal=(job=new AbortController()).signal;
  const c=selected;v.pause();lock();
  try{
    const shots=accepted().filter(s=>s!==c.shot);
    let shot;
    if(!remove){
      const clip={...session,options:{...session.options,confirmed:true},marks:c.marks.map(m=>m&&({...m,reviewed:true}))};
      validateShot(clip,shots);
      shot={...observe(clip,c.feel),origin:c.origin,cue:contactCue(c),confirmedAt:new Date().toISOString()};
      shots.push(shot);shots.sort((a,b)=>a.start-b.start);
    }
    message('正在提取原片画面并保存本机档案…');
    if(shots.length){
      const {meta,coach,detail}=await sessionReport(session,shots,signal);
      await archive('/'+session.id,'PUT',{...meta,coach,detail});
      reports={coach,detail};
      summary(meta);
    }else{
      await archive('/'+session.id,'DELETE');reports=null;
      $('results').hidden=$('sessionLink').hidden=true;
    }
    c.shot=shot;c.skip=remove;c.dirty=false;
    $('accept').textContent=shot?'更新这拍':'确认这拍正手';$('skip').textContent=shot?'移除这拍':'跳过';
    if(discard)erase(c);else advance();
    if(!$('history').hidden)await history();
  }catch(e){message('未保存。'+e.message,true)}
  finally{job=null;lock()}
}
function summary(meta){
  $('results').hidden=$('sessionLink').hidden=false;
  $('saved').textContent='✓ 已自动归档　·　'+meta.total+' 拍正手';
  $('results').innerHTML='<b>本次重点　/　'+meta.total+' 拍已确认</b><h2>'+esc(meta.goal)+'</h2><p>'+esc(meta.cue)+'</p><div class="items">'+
    Object.entries(signals).filter(([k])=>k!=='feel'||meta.stats.feel.n).map(([k,name])=>{
      const s=meta.stats[k];
      return '<div class="item">'+name+'<strong>'+(s.n?s.hits+' / '+s.n+' 拍':'—')+'</strong><small>'+(s.n?s.label:'证据不足')+'</small></div>';
    }).join('')+'</div><p>只统计能看清该项的拍次。重复出现也不能单独证明动作有误。</p>';
}
$('report').onclick=()=>showReport(reports);
function compareDates(){
  const a=records[$('before').value],b=records[$('after').value];
  const output=$('change'),key=$('metric').value;
  const info=progress(a,b,key,$('matched').checked);
  if(info.reason){output.textContent=info.reason;return}
  output.innerHTML='<strong>'+esc(info.result)+'</strong>'+[a,b].map((r,i)=>{
    const {hits,n}=i?info.b:info.a;
    return '<div class="rate"><span>'+esc(r.date)+'</span><div><i style="width:'+100*hits/n+'%"></i></div><span>'+hits+' / '+n+' 拍</span></div>';
  }).join('')+'<p>'+esc(info.caveat)+'</p><p><b>下次目标　</b>'+esc(info.goal)+'</p>';
}
function changeDates(){
  $('matched').checked=false;
  const k=records[$('before').value]?.main;
  $('metric').value=signals[k]?k:'space';compareDates();
}
$('before').onchange=$('after').onchange=changeDates;
$('metric').onchange=$('matched').onchange=compareDates;
function recordRow(r){
  const row=document.createElement('article');row.className='panel record';
  const main=r.stats[r.main];
  row.innerHTML=`<div><strong>${esc(r.date)}　·　${r.total} 拍</strong>　${esc(r.file)}　·　${esc(views[r.view])}　·　${r.hand==='left'?'左手':'右手'}
    <p>${esc(r.goal)}</p><small>${main?esc(signals[r.main])+'　'+main.hits+' / '+main.n+' 拍':'需要补拍'}　·　${esc(r.cue)}</small>
    <details><summary>查看确认记录</summary><p>${esc(r.note)}</p>${r.confirmations.map((s,i)=>'<p>第 '+(i+1)+' 拍　'+(s.origin==='manual'?'手动添加':'候选复核')+'　'+s.marks.map(m=>'#'+(m.index+1)+(m.source==='manual'?' 手动':'')).join(' · ')+'　挤身感受'+({yes:'有',no:'无',unknown:'未记录'}[s.feel]||'未记录')+'　'+esc(new Date(s.confirmedAt).toLocaleString('zh-CN'))+'</p>').join('')}</details></div>
    <div class="actions"><button class="open primary">查看报告</button><button class="delete">删除</button></div>`;
  row.querySelector('.open').onclick=async()=>{
    try{showReport(await archive('/'+r.id))}
    catch(e){alert('无法读取报告。'+e.message)}
  };
  row.querySelector('.delete').onclick=async()=>{
    if(job||!confirm('确定删除 '+r.date+' 的这份训练记录和两份本机报告？无法撤销。'))return;
    try{
      await archive('/'+r.id,'DELETE');
      if(session?.id===r.id){clear();message('本次档案已删除。')}
      await history();
    }catch(e){alert(e.message)}
  };
  return row;
}
async function history(){
  try{
    records=await archive();
    $('records').replaceChildren(...records.map(recordRow));
    const past=records.findIndex(r=>r.date<records[0].date);
    $('dates').hidden=$('metric').hidden=past<0;
    if(past<0){
      $('change').textContent=records.length?'目前只有一个训练日期。下次用相同机位拍一组正手，就能对照两次记录。':'先在个人教练里确认一拍正手，训练会自动出现在这里。';
      return;
    }
    for(const id of ['before','after']){
      $(id).replaceChildren(...records.map((r,i)=>new Option(r.date+' · '+r.file+' · '+r.total+' 拍',i)));
    }
    $('before').value=past;changeDates();
  }catch(e){$('change').textContent='无法加载本机档案。'+e.message}
}
function route(){
  const past=location.hash==='#history';
  $('work').hidden=past;$('history').hidden=!past;
  document.querySelectorAll('nav a').forEach(a=>a.setAttribute('aria-current',a.hash===(past?'#history':'#work')?'page':'false'));
  if(past){v.pause();history()}
}
window.onhashchange=route;
route();
