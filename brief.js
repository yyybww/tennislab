import {point} from './geometry.js';
import {names} from './phases.js';

// Rank observations already made by the six checks. A comparison alone
// never makes a technical fault. Keep a single task for the next session.
export function coachPlan({pair:[a]},cards,focus=null){
  const [,knees,arm,,swing,finish]=cards;
  const left=a.options.hand==='left',wrist=left?15:16;
  const hand=['left','right'].includes(a.options.hand);
  const visible=(k,j)=>{
    const r=a.anchors[k];
    return r.people===1 && !([15,16].includes(j)&&r.wristJump) && point(r.points?.[j],1,1);
  };
  const both=j=>visible(2,j)&&visible(3,j);
  const knee=knees.straight?.find(key=>(!focus||focus===key)&&both(key==='leftKnee'?25:26));
  const keep=hand&&finish.rise>0&&visible(3,wrist)&&visible(4,wrist)
    ?{joint:wrist,text:'你在击球后继续向上挥拍。保持这个动作，不用刻意改变收拍高度。'}
    :{text:'先保留自己习惯的挥拍节奏，不用照着别人的收拍姿势练。'};
  if((!focus||focus==='space')&&hand&&swing.closer&&both(wrist)&&both(23)&&both(24)){
    return {kind:'space',joint:wrist,keep,
      question:'击球时，手臂有没有被球挤住？',
      seen:'快击球时，'+(left?'左':'右')+'手腕在画面里更靠近身体。只看这一拍，还不能确定球离你太近。',
      guide:'黄圈标出手腕，白虚线经过两侧髋部的中点',
      why:'球离身体太近时，手臂可能得临时往里收，容易打到拍框。',
      cue:'转肩后，若球冲着身体来，用一两小步侧移让开，让手臂自然挥过。',
      goal:'用最后两步，给挥拍留出空间',
      drill:'请同伴往同一位置喂慢球，打两组，每组 10 球。',
      first:'照常打，数一数有几球觉得挤。',second:'只调整最后两步，再数一次。',
      check:'第二组觉得挤的球更少吗？如果两组都不挤，就保留原来的步法。'};
  }
  if(knee){
    const side=knee==='leftKnee'?'左膝':'右膝';
    return {kind:'knee',joint:knee==='leftKnee'?25:26,keep,
      question:'遇到低球，还能轻松调整高度吗？',
      seen:'两张图里，'+side+'都接近伸直。单看这一拍，还不确定会不会影响接低球。',
      guide:'黄圈看'+side+'，对照前后两张图',
      why:'如果腿太早绷直，遇到低球时就容易只靠弯腰去够。',
      cue:'先迈小步靠近落点，遇到低球再让膝盖和臀部一起放低。',
      goal:'打低球时，给双腿留点余地',
      drill:'请同伴慢速喂球，每球收拍后往中间回一步。',
      first:'打 5 个腰高球，数一数几次要多跨一步才站稳。',second:'打 5 个低球，试着跟球一起降低身体，再数一次。',
      check:'低球也能轻松回位吗？如果能，就不必刻意蹲得更低。'};
  }
  const elbow=left?13:14;
  if((!focus||focus==='elbow')&&hand&&arm.alignment&&both(elbow)){
    return {kind:'elbow',joint:elbow,keep,
      question:'迎球时，持拍的手臂有地方挥吗？',
      seen:'快击球时，手肘看起来在肩膀正下方。也可能是转身造成的，还不能判断夹肘。',
      guide:'黄圈看持拍一侧的手肘',
      why:'如果手臂真的被挤住，拍面中心就不容易对准球。',
      cue:'感觉手臂贴身时，用小步让开来球，不用把手肘往外顶。',
      goal:'用小步找一个挥拍舒服的位置',
      drill:'在同一位置自抛球，半速打两组，每组 6 球。',
      first:'自然挥拍，数一数有几球打中拍面中心。',second:'迎球前多调一小步，再数打中拍面中心的次数。',
      check:'第二组挥起来更轻松、打得更准吗？没有改善就先按原来的方式打。'};
  }
  if(hand&&finish.rise&&visible(3,wrist)&&visible(4,wrist)){
    return {kind:'finish',joint:wrist,stages:[3,4],keep:{text:'先沿用现在的收拍高度，别为了摆出姿势提前停拍。'},
      question:'收拍后，能从容接下一球吗？',
      seen:'从快击球到收拍，手腕向'+(finish.rise>0?'上':'下')+'移动。这一拍看不出需要改动作，先观察回位。',
      guide:'黄圈看持拍手腕，收拍高度因来球而异',
      why:'如果收拍后迟迟回不到准备姿势，下一球就容易来不及。',
      cue:'顺着原来的动作挥完，再回到准备姿势。先不用改变挥拍。',
      goal:'观察每次收拍后能否及时回位',
      drill:'请同伴用相同的节奏慢喂两组，每组 5 球。',
      first:'自然打，数一数下个球来之前有几次已准备好。',second:'保持相同节奏，再数一次，请同伴从侧面拍下全身。',
      check:'两组都能从容准备下一球，就继续保持。偶尔慢一次可以再观察。'};
  }
  return reviewPlan(keep);
}
export function reviewPlan(keep={text:'按平时的节奏打，先不急着改动作。'}){
  return {kind:'review',keep,
    question:'这一拍，先不急着改动作',
    seen:'目前的画面和标记不足以找出明确问题，先补拍一次再看。',
    guide:'原片选帧，暂不标出需要纠正的部位',
    why:'只看一个瞬间，很难分清是拍摄角度的影响，还是每次都这样打。',
    cue:'固定手机，让全身、球拍和来球都留在画面内。',
    goal:'拍清一次完整正手，再做判断',
    drill:'请同伴向同一位置慢喂 3 球，保持平时的打法。',
    first:'从准备拍到回位，尽量避免其他人入镜。',second:'选最清楚的一拍，逐帧核对球接近球拍的时刻。',
    check:'能看清持拍手、双脚和来球后，再用这段视频复核动作。'};
}

// One shared source rectangle for the two stills. Saved offline clips can
// already be cropped. Their landmarks still refer to the original video.
export function framing(rows,options){
  const {width,height}=options;
  const full=options.displayCrop||{x:0,y:0,w:width,h:height};
  if(rows.some(r=>r.people!==1||r.valid<9))return full;
  const pts=rows.flatMap(r=>r.points?.map(p=>point(p,width,height)).filter(Boolean)??[]);
  if(!pts.length)return full;
  const bounds=i=>[Math.min(...pts.map(p=>p[i])),Math.max(...pts.map(p=>p[i]))];
  const [l,r]=bounds(0),[t,b]=bounds(1);
  const ratio=1.2;
  const h=Math.min(full.h,full.w/ratio,Math.max((b-t)*1.32,(r-l)*1.4/ratio)),w=h*ratio;
  if(w<r-l||h<b-t||h<1)return full;
  const clamp=(x,start,span,size)=>Math.min(start+span-size,Math.max(start,x-size/2));
  return {x:clamp((l+r)/2,full.x,full.w,w),y:clamp((t+b)/2,full.y,full.h,h),w,h};
}
function annotate(ctx,[x,y],mid){
  const {width:w,height:h}=ctx.canvas;
  const u=Math.min(w,h)/300,dir=x<68*u?1:x>w-68*u?-1:x<(mid??w/2)?-1:1,dy=y<h*.35?1:-1;
  ctx.save();ctx.lineCap='round';ctx.lineJoin='round';
  if(mid!=null){
    ctx.setLineDash([6*u,5*u]);
    ctx.beginPath();ctx.moveTo(mid,Math.max(0,y-60*u));ctx.lineTo(mid,Math.min(h,y+52*u));
    ctx.strokeStyle='#10251fcc';ctx.lineWidth=4*u;ctx.stroke();
    ctx.strokeStyle='white';ctx.lineWidth=2*u;ctx.stroke();ctx.setLineDash([]);
  }
  ctx.beginPath();ctx.arc(x,y,14*u,0,2*Math.PI);
  const line=(a,b)=>ctx.lineTo(x+dir*a*u,y+dy*b*u);
  ctx.moveTo(x+dir*62*u,y+dy*43*u);line(19,13);line(26,26);
  ctx.moveTo(x+dir*19*u,y+dy*13*u);line(34,14);
  ctx.strokeStyle='#12271fe6';ctx.lineWidth=6*u;ctx.stroke();
  ctx.strokeStyle='#ffea47';ctx.lineWidth=3.2*u;ctx.stroke();ctx.restore();
}
export function briefStills(plan,{anchors,options}){
  const {width,height}=options;
  const source=options.displayCrop||{x:0,y:0,w:width,h:height};
  const stages=plan.stages??[2,3];
  const box=framing(stages.map(k=>anchors[k]),options);
  const stills=[];
  function capture(k,image){
    const main=stages.includes(k);
    if(!main&&!(k===4&&plan.keep.joint))return;
    const row=anchors[k],crop=main?box:framing([row],options);
    const target=document.createElement('canvas');
    const scale=(main?900:400)/Math.max(crop.w,crop.h);
    target.width=Math.round(crop.w*scale);target.height=Math.round(crop.h*scale);
    const ctx=target.getContext('2d');
    const sx=(image.videoWidth||image.width)/source.w,sy=(image.videoHeight||image.height)/source.h;
    ctx.drawImage(image,(crop.x-source.x)*sx,(crop.y-source.y)*sy,crop.w*sx,crop.h*sy,0,0,target.width,target.height);
    const xy=j=>{
      const p=point(row.points?.[j],width,height);
      return p&&[(p[0]-crop.x)*scale,(p[1]-crop.y)*scale];
    };
    const p=xy(main?plan.joint:plan.keep.joint);
    if(p)annotate(ctx,p,main&&plan.kind==='space'?(xy(23)[0]+xy(24)[0])/2:null);
    const label=names[k]+' · 第 '+(row.index+1)+' 帧';
    stills.push('<figure><img alt="本人'+label+'" src="'+target.toDataURL('image/jpeg',.92)+'"><figcaption>'+label+'</figcaption></figure>');
  }
  return {capture,stills};
}

export const briefStyle=`
.brief{display:flex;flex-direction:column;background:white;padding:24px 38px;color:#112f2a}
.brief header{border:0;align-items:center;padding:0;color:#20584a;font-size:14px}
.brief header b{font-size:17px;color:#104939}
.brief .goal{background:#103f35;padding:13px 22px 15px;margin:12px 0 14px;color:#fff}
.goal b{font-size:15px;color:#d1fa6c}
.goal h1{font-size:34px;line-height:1.3;margin-top:4px}
.brief h2{font-size:24px;margin:0 0 4px;line-height:1.35}
.brief .seen{font-size:17px;margin:0 0 13px}
.brief .pair{gap:12px}
.brief .pair img{height:297px;background:#162b26}
.brief figure figcaption{margin:0;padding:6px 10px;font-size:14px;font-weight:600;background:#edf3ef;color:#194d41}
.guide{text-align:center;color:#506960;font-size:14px;padding:7px 0}
.tip{display:flex;font-size:18px;gap:14px;margin:4px 0}
.tip b{color:#0c664c;flex:none;width:63px}
.practice{padding:12px 19px;background:#eef5e7;border-top:3px solid #448259;margin-top:11px}
.practice h3{font-size:18px;margin-bottom:9px}
.practice .pair div{flex:1;font-size:16px}
.practice .pair b{color:#146347;display:block;margin-bottom:2px}
.practice .pair div+div{border-left:1px solid #a8c6ab;padding-left:17px}
.practice p{border-top:1px solid #c2d7c3;margin:10px 0 0;padding-top:9px;color:#194836;font-weight:600;font-size:16px}
.keep{display:flex;align-items:center;gap:18px;margin:12px 0}
.keep figure{flex:none;width:118px}
.keep img{height:98px}
.keep figure figcaption{font-size:12px;padding:3px 6px;text-align:center}
.keep h3{font-size:18px;color:#146347;margin:0 0 4px}
.keep div{font-size:17px}
.brief footer{border-top:1px solid #d3dfd9;padding-top:8px;color:#4c645e;font-size:11.5px;margin-top:auto}
.brief footer div{margin-top:3px}
.brief .extra{font-size:16px;white-space:pre-wrap;margin:12px 0 25px}
`;
export function briefPages(plan,stills,training,credit,memo,esc){
  const {file,options,date,summary}=training;
  const long=credit.length>120||memo.length>42||file.length>55;
  const source=esc(file)+'　/　'+options.start+'–'+options.end+' 秒';
  const header=page=>`<header><b>TENNISLAB　/　正手教练简报</b><span>${esc(date||new Date().toLocaleDateString('zh-CN'))}　 ·　0${page} / ${long?'02':'01'}</span></header>`;
  const more=long?'<section class="sheet brief">'+header(2)+'<div class="goal"><h1>训练记录与素材来源</h1></div><div class="extra">'+source+'</div>'+
    (memo?'<h3>训练备注</h3><div class="extra">'+esc(memo)+'</div>':'')+
    (credit?'<h3>素材署名</h3><div class="extra">'+esc(credit)+'</div>':'')+'</section>':'';
  return `<section class="sheet brief">
${header(1)}
<div class="goal"><b>下次训练，只练这一件事</b><h1>${plan.goal}</h1></div>
<h2>${plan.question}</h2><div class="seen">${plan.seen}</div>
<div class="pair">${stills.slice(0,2).join('')}</div><div class="guide">${plan.guide}</div>
<div class="tip"><b>为什么</b><div>${plan.why}</div></div>
<div class="tip"><b>怎么做</b><div>${plan.cue}</div></div>
<div class="practice"><h3>${plan.drill}</h3><div class="pair"><div><b>${plan.kind==='review'?'拍摄':'第一组'}</b>${plan.first}</div><div><b>${plan.kind==='review'?'回看':'第二组'}</b>${plan.second}</div></div><p>${plan.check}</p></div>
<div class="keep">${stills[2]??''}<div><h3>继续保持</h3>${plan.keep.text}</div></div>
<footer>${long?'训练记录与素材来源见第 2 页':source}　·　${esc(summary||'只看这一拍，击球时刻为估计值。')}
${!long&&memo?'<div>'+esc(memo)+'</div>':''}${!long&&credit?'<div>'+esc(credit)+'</div>':''}</footer></section>${more}`;
}
