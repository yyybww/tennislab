// Adapted from Rate My Tennis build_report.py (render_evidence, jpeg_b64,
// delta_chip and print template). Copyright (c) 2026 Rate My Tennis contributors.
// See licenses/Rate-My-Tennis-MIT.txt and Rate-My-Tennis-NOTICE.txt.
import {coachPlan,briefStills,briefStyle,briefPages} from './brief.js';
import {withDecoder} from './analysis.js';
import {joints,point} from './geometry.js';
import {findings,diagnoses} from './insights.js';
import {names} from './phases.js';
import {metrics,keys,views,unit,definition,limits,delta,confirmed} from './comparison.js';

const roles=['训练','参考'];
export const colors=['#d1fa4a','#65d7ff'];
export const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;");
const pct=v=>(100*v).toFixed(1)+'%';
const number=(v,d=1,signed=false)=>{
  if(!Number.isFinite(v))return '—';
  const n=Number(v.toFixed(d));
  return (signed && n>0?'+':'')+n.toFixed(d);
};
export function table(head,rows){
  const tr=(list,tag)=>'<tr>'+list.map(s=>'<'+tag+'>'+esc(s)+'</'+tag+'>').join('')+'</tr>';
  return '<table>'+tr(head,'th')+rows.map(row=>tr(row,'td')).join('')+'</table>';
}
export function snapshot({allowed},[a,b]){
  if(!allowed.length)return '';
  const format=(k,v,signed)=>number(v,k.startsWith('w')?2:1,signed);
  return table(['当前帧',...allowed.map(k=>metrics[k]+' '+unit(k))],[
    ...[a,b].map((r,i)=>[roles[i],...allowed.map(k=>format(k,r[k]))]),
    ['训练 − 参考',...allowed.map(k=>format(k,delta(a[k],b[k],k),true))]
  ]);
}
export function intervals({pair:[a,b]}){
  const slow=a.options.slow || b.options.slow;
  const head=[a,b].map((s,i)=>roles[i]+(s.options.slow?'（变速）':'')+' s');
  return (slow?'<p>含变速素材，仅列播放时间，不能据此比较真实动作耗时。</p>':'')+
    table(['相邻标记间隔',...head,...(slow?[]:['差值 s'])],a.durations.map((d,i)=>[
    names[i]+' → '+names[i+1],number(d,3),number(b.durations[i],3),...(slow?[]:[number(d-b.durations[i],3,true)])]));
}
function qualityTable(model){
  const {pair}=model;
  const quality=[['帧数',s=>s.q.frames],['单人率',s=>pct(s.q.single)],['关键点有效率',s=>pct(s.q.valid)],
    ['非单人帧',s=>s.series.filter(r=>r.people!==1).length],
    ['关键点不全帧',s=>s.series.filter(r=>r.valid<joints.length).length],
    ['腕点跳变帧',s=>s.series.filter(r=>r.wristJump).length],
    ['投影躯干长 L',s=>s.scale?number(s.scale)+' px':'—'],
    ...keys.map(k=>[metrics[k]+'有效率',s=>pct(s.rates[k])])];
  return table(['项目',...roles],quality.map(([name,f])=>[name,...pair.map(f)]));
}
export function details(model,includeTimes=true){
  return (includeTimes?'<h3>阶段耗时</h3>'+intervals(model):'')+
    '<p>差值均为训练减参考，先作差再四舍五入。倾斜差取最短有向角。间隔按各片实际显示时间计算，末段为疑似击球至所选随挥姿态，不能据此判断触球时长。</p>'+
    '<h3>数据质量 · 准备至随挥（含两端）</h3>'+qualityTable(model)+
    '<p>MediaPipe Full 逐帧估计。关键点有效率为双侧肩、肘、腕、髋、膝、踝有效点数除以 12 × 帧数。单人、点位及各指标的比较门槛为 70%，仅用于筛查，不能代表准确率。模型可见度或存在度低于 0.6、越界、多人或缺失不补值。腕点跳变剔除肘角和轨迹。横线表示未知。</p>'+
    '<h3>坐标与限制</h3><p>'+definition+'</p><p>'+limits+'</p>';
}
export function chart(model,key,cursor=null,print=false){
  if(!model.allowed.includes(key))return '';
  const values=model.pair.flatMap(s=>s.series.map(r=>r[key]).filter(Number.isFinite));
  const bottom=Math.min(...values),top=Math.max(...values);
  const pad=Math.max((top-bottom)*.1,key.startsWith('w')?.05:2);
  const wrist=key.startsWith('w');
  const lo=wrist?bottom-pad:Math.max(key==='lean'?-180:0,bottom-pad);
  const hi=wrist?top+pad:Math.min(180,top+pad);
  const x=p=>68+184*p, y=v=>173-133*(v-lo)/(hi-lo);
  const palette=print?['#146549','#ad4d22']:colors;
  const text=print?'#385046':'#b9c4be',grid=print?'#d8dbd9':'#404844';
  const label=(x,y,str,anchor='middle',fill=text)=>'<text x="'+x+'" y="'+y+'" fill="'+fill+'" text-anchor="'+anchor+'">'+str+'</text>';
  const line=(x1,y1,x2,y2,c=grid)=>'<path stroke="'+c+'" d="M'+x1+' '+y1+'L'+x2+' '+y2+'"/>';
  let svg='<svg viewBox="0 0 860 213" role="img" aria-label="'+metrics[key]+'阶段曲线" font-size="14">';
  svg+=label(8,18,metrics[key]+' / '+unit(key),'start');
  names.forEach((name,i)=>{svg+=line(x(i),33,x(i),178)+label(x(i),201,name)});
  for(const v of [lo,(hi+lo)/2,hi])svg+=line(x(0),y(v),x(4),y(v))+label(60,y(v)+5,number(v,key.startsWith('w')?2:1),'end');
  model.pair.forEach(({series,anchors},i)=>{
    const color=palette[i];
    svg+=label(707+i*78,18,'━ '+roles[i],'start',color);
    let path='',last=null;
    for(const r of series){
      if(!Number.isFinite(r[key])){last=null;continue}
      const join=last && (key!=='lean'||Math.abs(last[key]-r[key])<=180);
      path+=(join?'L':'M')+x(r.p).toFixed(2)+' '+y(r[key]).toFixed(2);
      last=r;
    }
    svg+='<path d="'+path+'" fill="none" stroke="'+color+'" stroke-width="2.5" stroke-linejoin="round"/>';
    for(const r of anchors)if(Number.isFinite(r[key]))svg+='<circle cx="'+x(r.p)+'" cy="'+y(r[key])+'" r="3.5" fill="'+color+'"/>';
  });
  if(cursor!=null)svg+=line(x(cursor),30,x(cursor),181,'white');
  return svg+'</svg>';
}
// Keep both axes in units of one torso length. Never bridge a missing wrist.
export function trajectory(model,cursor=null,print=false){
  if(!['wx','wy'].every(k=>model.allowed.includes(k)))return '';
  const valid=r=>Number.isFinite(r.wx)&&Number.isFinite(r.wy);
  const rows=model.pair.flatMap(s=>s.series).filter(valid);
  const range=Math.max(1,Math.ceil(Math.max(...rows.flatMap(r=>[Math.abs(r.wx),Math.abs(r.wy)]))*2)/2);
  const scale=125/range,ink=print?'#385046':'#b9c4be',grid=print?'#c6cec8':'#44514c';
  let svg='<svg viewBox="0 0 860 328" role="img" aria-label="髋中点为原点的腕轨迹" font-size="14" text-anchor="middle">';
  for(const [i,{series,anchors}] of model.pair.entries()){
    const color=print?['#146549','#ad4d22'][i]:colors[i],cx=215+430*i,cy=174;
    const x=r=>(cx+r.wx*scale).toFixed(2),y=r=>(cy+r.wy*scale).toFixed(2);
    svg+='<g fill="'+ink+'"><text x="'+cx+'" y="19">'+roles[i]+' · 相对腕轨迹 / L</text>'+
      '<path d="M'+(cx-135)+' '+cy+'h270 M'+cx+' '+(cy-135)+'v270" stroke="'+grid+'"/>'+
      '<text x="'+(cx+167)+'" y="179">+'+range+' X</text><text x="'+(cx-163)+'" y="179">−'+range+'</text>'+
      '<text x="'+cx+'" y="324">+'+range+' Y</text><text x="'+cx+'" y="38">−'+range+'</text></g>';
    let path='',connected=false;
    for(const r of series){
      if(!valid(r)){connected=false;continue}
      path+=(connected?'L':'M')+x(r)+' '+y(r);
      connected=true;
    }
    svg+='<path d="'+path+'" fill="none" stroke="'+color+'" stroke-width="2"/>';
    for(const r of anchors)if(valid(r))svg+='<circle cx="'+x(r)+'" cy="'+y(r)+'" r="4" fill="'+color+'"/>';
    const current=cursor==null?anchors[3]:series.reduce((a,b)=>Math.abs(a.p-cursor)<Math.abs(b.p-cursor)?a:b);
    if(valid(current))svg+='<circle cx="'+x(current)+'" cy="'+y(current)+'" r="8" fill="none" stroke="'+(print?ink:'white')+'" stroke-width="2"/>';
  }
  return svg+'</svg>';
}
export function skeleton(canvas,r,options,side,stage=null){
  const lm=Array(33).fill(null);
  for(const j of joints){
    const p=point(r.points?.[j],options.width,options.height);
    if(p)lm[j]=[p[0]/options.width,p[1]/options.height];
  }
  if(r.wristJump)lm[options.hand==='left'?15:16]=null;
  const ctx=canvas.getContext('2d');
  ctx.save();ctx.lineCap='round';ctx.shadowColor='#090f0d99';ctx.shadowBlur=3;
  drawSkeleton(ctx,lm,canvas.width,canvas.height,colors[side],Math.max(2,canvas.height/210));
  if(stage!==null&&r.people===1){
    const left=options.hand==='left',wrist=left?15:16,elbow=left?13:14;
    const toPixels=j=>lm[j]&&[lm[j][0]*canvas.width,lm[j][1]*canvas.height];
    const pen=Math.max(1.6,canvas.height/230);
    ctx.lineWidth=pen;
    ctx.strokeStyle='#ffcb52';
    // These markers identify observed joints only. No ideal/synthetic positions.
    const ids=[[wrist],[wrist],[25,26],[elbow,wrist],[wrist]][stage];
    for(const j of ids){
      const p=toPixels(j);
      if(!p)continue;
      ctx.beginPath();ctx.arc(...p,pen*3.6,0,2*Math.PI);ctx.stroke();
    }
    if(stage===3&&lm[wrist]&&lm[23]&&lm[24]&&Number.isFinite(r.wx)){
      const [x,y]=toPixels(wrist);
      const mid=(toPixels(23)[0]+toPixels(24)[0])/2;
      ctx.setLineDash([pen*2,pen*2]);
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(mid,y);
      ctx.lineTo(mid,(toPixels(23)[1]+toPixels(24)[1])/2);ctx.stroke();
    }
  }
  ctx.restore();
}
function jpeg(canvas,maxWidth=720){
  if(canvas.width<=maxWidth)return canvas.toDataURL('image/jpeg',.85);
  const target=document.createElement('canvas');
  target.width=maxWidth;target.height=Math.round(canvas.height*maxWidth/canvas.width);
  target.getContext('2d').drawImage(canvas,0,0,target.width,target.height);
  return target.toDataURL('image/jpeg',.85);
}
// One display crop per clip, after drawing in original coordinates. Leave
// uncertain, already cropped and low-resolution views at their original size.
function closeUp(anchors,{width,height}){
  if(width<960||anchors.some(r=>r.people!==1||r.valid<9))return null;
  const pts=anchors.flatMap(r=>r.points.map(p=>point(p,width,height)).filter(Boolean));
  if(!pts.length)return null;
  const bounds=axis=>{
    const values=pts.map(p=>p[axis]/(axis?height:width));
    return [Math.min(...values),Math.max(...values)];
  };
  const [left,right]=bounds(0),[top,bottom]=bounds(1);
  const size=Math.max(.42,(right-left)*1.65,(bottom-top)*1.45);
  if(size>.76)return null;
  const clamp=x=>Math.min(1-size,Math.max(0,x-size/2));
  return {x:clamp((left+right)/2),y:clamp((top+bottom)/2),size};
}
function cropStill(canvas,box){
  const {x,y,size}=box,{width:w,height:h}=canvas;
  const target=document.createElement('canvas');
  target.width=720;target.height=Math.round(720*h/w);
  target.getContext('2d').drawImage(canvas,x*w,y*h,size*w,size*h,0,0,target.width,target.height);
  return target;
}
export async function evidence(clip,side,signal,anchors,brief){
  const box=closeUp(anchors,clip.options);
  return withDecoder({...clip,signal},async (read,video)=>{
    const frames=[];
    for(const [k,mark] of clip.marks.entries()){
      const r=clip.rows[mark.i],canvas=await read(r.index);
      brief?.capture(k,video??canvas);
      skeleton(canvas,{...r,wx:anchors[k].wx},clip.options,side,k);
      const zoom=box&&canvas.width===960;
      const dt=r.t-clip.rows[clip.marks[3].i].t;
      frames.push('<figure><img alt="'+roles[side]+'关键帧" src="'+jpeg(zoom?cropStill(canvas,box):canvas)+'"><figcaption>'+
        roles[side]+' · 第 '+(r.index+1)+' 帧 · '+number(r.t,3)+' s · 相对击球 '+number(dt,3,true)+' s'+
        (r.people!==1?' · 无单人数据':r.wristJump?' · 腕点跳变':r.valid<joints.length?' · 关键点不全':'')+
        (zoom?' · 放大':'')+'</figcaption></figure>');
    }
    return frames;
  });
}
// Fixed-width pages are shared by the viewer, standalone HTML and local PDF.
const css=`
*{box-sizing:border-box}
body{margin:0;background:#293330;color:#152b25;font:15px/1.5 -apple-system,"PingFang SC","Microsoft YaHei",sans-serif;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.sheet{width:800px;min-height:1130px;margin:16px auto;background:#f7faf7;padding:32px 38px;break-after:page}
.sheet:last-child{break-after:auto}
header,.pair,.duo{display:flex;justify-content:space-between;gap:14px}
header{font-size:13px;font-weight:700;color:#116549;border-bottom:2px solid #166b51;padding-bottom:10px}
h1,h2,h3,p,figure,pre{margin:0}
h1{font-size:30px;line-height:1.3}h2{font-size:22px;margin:18px 0 10px}h3{font-size:16px;margin-bottom:6px}
.hero{background:#103d34;color:white;padding:18px 22px;margin:18px 0 12px}
.hero p{color:#ddfa7d;margin-top:6px;font-size:14px}
figure,.source{flex:1;min-width:0}
.source,article,.finding,.caution{background:white;padding:14px 16px;border:1px solid #d6e1da;margin-bottom:12px}
.source{font-size:14px}.source h3,figure:first-child figcaption{color:#096648}
.source:last-child h3,figure:last-child figcaption{color:#165e87}
.source strong{display:block;font-size:17px;margin-bottom:4px}
.caution{background:#e6f3ed;color:#134f3e;border-left:4px solid #1e7656;font-size:14px}
.limited{background:#fff1d9;color:#75440d;border-left-color:#da8b28}
.finding{margin:8px 0;padding:11px 15px}.finding h3{font-size:15px;color:#145d49;margin-bottom:4px}
.finding p{font-size:14px}
img{display:block;width:100%;height:224px;object-fit:contain;background:#111a17}
figcaption{font-size:11.5px;margin-top:6px}
p{margin:6px 0}svg{display:block;width:100%}
table{width:100%;border-collapse:collapse;font-size:13px;margin:8px 0}
th,td{padding:5px 7px;text-align:right;border-bottom:1px solid #dae3df}
th:first-child,td:first-child{text-align:left}th{background:#daeae2;color:#134e3e;font-weight:600}
td{background:white}article tr:last-child td{font-weight:600;background:#eff6f1}
.quality td,.quality th{padding:4px 10px}
.note{font-size:13px;color:#486359;margin:9px 0 14px}
.diagnosis{border-left:4px solid #1b7658;padding:13px 16px;font-size:14px;margin-bottom:14px}
.diagnosis h3{display:flex;justify-content:space-between;color:#11533e;font-size:17px}
.diagnosis span{font-size:13px;color:#526b61}
.diagnosis strong{font-size:15px;display:block;margin-bottom:6px}
.diagnosis .line{display:flex;gap:10px;margin:6px 0}
.line b{width:60px;flex-shrink:0;color:#156347}
.line div{flex:1}
.diagnosis .proof{background:#edf4f1;padding:6px 8px;color:#27493c;font-size:13px}
.diagnosis .work{background:#f4f8db;padding:7px 8px}
.diagnosis.focus{border-left-color:#d99119}
.diagnosis.missing{border-left-color:#7d8c86}
.plot{padding:10px 12px;margin-top:13px}
pre{white-space:pre-wrap;font:10.5px/1.28 Menlo,monospace;color:#40524d}
.license{padding:12px 16px;background:#eaf1ec}
@page{size:A4;margin:0}
@media print{body{background:white;print-color-adjust:exact;-webkit-print-color-adjust:exact}.sheet{margin:0;zoom:.98;break-inside:avoid}}
`;
function source({series,options:o,times,file,q},i){
  const gaps=series.slice(1).map((r,j)=>(r.t-series[j].t)*1000);
  const min=Math.min(...gaps),max=Math.max(...gaps);
  return `<div class="source"><h3>${roles[i]} · ${views[o.view]??'未指定'} · ${o.hand==='right'?'右手':o.hand==='left'?'左手':'未指定'}${o.slow?' · 变速':''}</h3>
<strong>${esc(file)}</strong><div>${o.width} × ${o.height}　选区 ${o.start}–${o.end} s</div>
<div>准备至随挥 ${number(times[4]-times[0],3)} s · ${q.frames} 帧</div>
<div>关键点有效率 ${pct(q.valid)} · 帧间隔 ${number(min)}${max-min>.1?'–'+number(max):''} ms</div></div>`;
}

function reportPages(model,frames,credit,license,memo,cards){
  const {pair,allowed}=model;
  const pages=[];
  const add=(title,body)=>pages.push({title,body});
  const date=new Date().toLocaleDateString('zh-CN');
  const note=text=>'<p class="note">'+text+'</p>';
  const advice=findings(model,cards).map(([title,text])=>'<div class="finding"><h3>'+title+'</h3><p>'+text+'</p></div>').join('');
  add('训练概况',`<div class="hero"><h1>正手训练分析报告</h1><p>单次正手　/　五组关键帧　/　${allowed.length?allowed.length+' 项二维指标可比':'仅单片观察与时间'}</p>${memo?'<p>'+esc(memo)+'</p>':''}</div>
<div class="duo">${pair.map(source).join('')}</div>
<div class="caution ${allowed.length===keys.length?'':'limited'}">${model.note}</div>
<h2>挥拍节奏</h2>${intervals(model)}
${note('按各自视频的显示时间计。差值为训练减参考，末段结束于所选随挥姿态，不能用来判断触球时长。')}
<h2>动作观察与练习建议</h2>${advice}`);
  const line=(label,value,style='')=>'<div class="line '+style+'"><b>'+label+'</b><div>'+esc(value)+'</div></div>';
  const diagnosis=(c,i)=>`<article class="diagnosis ${c.priority?'focus':!c.evidence?'missing':''}">
<h3>0${i+1}　${c.title}<span>${c.status}</span></h3>
<strong>${esc(c.issue)}</strong>${c.evidence?line('画面证据',c.evidence,'proof')+line('可能影响',c.impact)+line('怎么做',c.fix)+line('练习',c.drill,'work'):''}</article>`;
  const panels=cards.map(diagnosis);
  add('分项诊断　01 – 03','<h2>引拍、下肢与持拍肘</h2>'+
    note('数字前的 # 为原视频帧号。双侧数据按训练 / 参考排列。L 为各自的投影躯干长，X 向右、Y 向下。')+panels.slice(0,3).join(''));
  add('分项诊断　04 – 06','<h2>躯干、挥拍与随挥</h2>'+
    note('第 4–6 页可核对五组画面。金圈标出实际检测点，疑似击球帧的虚线连接持拍腕与髋中点。')+panels.slice(3).join(''));
  const frame=k=>`<article><h3>0${k+1}　${names[k]}</h3><div class="pair">${frames.map(side=>side[k]).join('')}</div>
${snapshot(model,pair.map(s=>s.anchors[k]))}</article>`;
  const rule=note(allowed.length?'金圈标出准备和引拍的持拍腕。差值为训练减参考，横线代表无效数据。':model.note);
  add('阶段对照　01 – 02','<h2>准备与引拍</h2>'+rule+frame(0)+frame(1));
  add('阶段对照　03 – 04','<h2>向前挥拍与疑似击球</h2>'+note('金圈标出前挥的膝、疑似击球的肘和腕。虚线横段表示腕与髋中点的横向间距。疑似击球未用球拍或球验证。')+frame(2)+frame(3));
  add('阶段对照　05　/　数据质量','<h2>随挥与数据质量</h2>'+frame(4)+
    '<h3>准备至随挥 · 含两端</h3><div class="quality">'+qualityTable(model)+'</div>'+
    note('异常可能重叠。非单人帧含无人和多人。十二个关键点中缺一即计入不全帧。跳变帧不计持拍肘角和腕轨迹。'));
  const plots=list=>list.filter(k=>allowed.includes(k)).map(k=>'<article class="plot">'+chart(model,k,null,true)+'</article>').join('');
  const angles=plots(['elbow','leftKnee','rightKnee','lean']);
  if(angles)add('阶段时间曲线　/　角度','<h2>关节角度与躯干倾斜</h2>'+
    note('横轴按相邻标记之间的播放时间比例对齐，各段等宽。圆点为关键帧，曲线断开表示测量缺失。')+angles);
  const wrist=plots(['wx','wy']);
  if(wrist)add('阶段时间曲线　/　轨迹','<h2>手腕相对轨迹</h2>'+
    note('以髋中点为原点，向右、向下为正。横纵轴等比例，单位为投影躯干长 L。圆环标出有效的疑似击球帧。')+
    '<article>'+trajectory(model,null,true)+'</article>'+wrist+note('下方两图按阶段对齐。手腕轨迹不等于拍头轨迹，也不能据此推断球速。'));
  add('测量说明　/　素材来源',`<h2>数据定义与分析局限</h2>
<article><h3>坐标与单位</h3><p>${definition} 躯干倾斜差取最短有向角。帧号从 1 开始。</p>
<h3>有效性与建议依据</h3><p>关键点有效率为双侧肩、肘、腕、髋、膝、踝的有效点数除以 12 × 帧数。可见度或存在度低于 0.6、越界及非单人帧不计。单人率、关键点和各指标有效率须达到 70% 才可比较。有效率不代表测量准确率。</p>
<p>按标记机位逐项判断。跨片角度需至少两个中间阶段各前后 1 帧仍同向相差 ≥1°。腕距变化用 0.05 L 排除细小波动。首尾只用区间内邻帧。阈值用于筛查，无达标含义。跨片受限时仅描述训练片有效局部。</p>
<p>${limits}</p></article>
${credit?'<h3>素材署名</h3>'+note(esc(credit)):''}
<h3>AI Coach · MediaPipe Full · Rate My Tennis</h3>
${note('证据帧、关节标记及观察与练习的组织方式改编自 Rate My Tennis 的 build_report.py 和正手检查表。')}
<pre class="license">${esc(license.MIT.trim()+'\n\n'+license.NOTICE.trim())}</pre>`);
  return pages.map(({title,body},i)=>`<section class="sheet"><header><span>TENNISLAB AI　/　${title}</span><span>${date}　　0${i+1} / 0${pages.length}</span></header>${body}</section>`).join('');
}
export function documentHTML(title,body,style='',notice=''){
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=832">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
${notice?'<meta name="copyright" content="'+esc(notice)+'">':''}
<title>TennisLab AI · ${title}</title><style>${css}${style}</style><main>${body}</main></html>`;
}
export async function buildReport(model,clips,credit,signal,memo=''){
  if(!model||clips.length!==2||!clips.every(confirmed))throw Error('请先复核两侧各五个关键帧并完成对齐。');
  const license=await (await fetch('./report-license.json',{signal})).json();
  if(!license.MIT || !license.NOTICE)throw Error('无法读取报告许可');
  const cards=diagnoses(model),training=model.pair[0],plan=coachPlan(model,cards);
  const brief=briefStills(plan,training),frames=[];
  for(const [side,clip] of clips.entries()){
    frames.push(await evidence(clip,side,signal,model.pair[side].anchors,side===0?brief:null));
  }
  return {
    coach:documentHTML('正手教练简报',briefPages(plan,brief.stills,training,credit,memo,esc),briefStyle,license.MIT+'\n'+license.NOTICE),
    detail:documentHTML('正手详细分析报告',reportPages(model,frames,credit,license,memo,cards))
  };
}
