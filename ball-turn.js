import {distance} from './geometry.js';

// Local cue only. Look for one compact, bright yellow-green patch near the
// player. Reject ambiguous frames instead of linking unrelated objects.
export function spot({data,width,height},x,y,unit){
  if(unit<20)return null;
  const mask=new Uint8Array(width*height),pixels=[];
  const left=Math.max(1,Math.floor(x-2.8*unit)),right=Math.min(width-1,x+2.8*unit);
  const top=Math.max(1,Math.floor(y-1.2*unit)),bottom=Math.min(height-1,y+1.9*unit);
  for(let j=top;j<bottom;j++)for(let i=left;i<right;i++){
    const n=j*width+i,k=n*4,r=data[k],g=data[k+1],b=data[k+2];
    if(r>=145&&g>=155&&g>=r-15&&Math.min(r,g)-b>=36){
      mask[n]=1;pixels.push(n);
    }
  }
  let target=null;
  for(const root of pixels){
    if(!mask[root])continue;
    const group=[root];
    mask[root]=0;
    let sx=0,sy=0,minX=width,maxX=0,minY=height,maxY=0;
    for(const n of group){
      const a=n%width,b=Math.floor(n/width);
      sx+=a;sy+=b;
      minX=Math.min(minX,a);maxX=Math.max(maxX,a);
      minY=Math.min(minY,b);maxY=Math.max(maxY,b);
      for(const k of [n-1,n+1,n-width,n+width]){
        if(mask[k]){mask[k]=0;group.push(k)}
      }
    }
    const size=group.length;
    if(size<Math.max(4,.003*unit*unit)||size>.08*unit*unit||
       Math.max(maxX-minX,maxY-minY)>.65*unit||Math.min(maxX-minX,maxY-minY)<1)continue;
    // Motion blur can split one streak into bright fragments. Do not
    // combine separated objects or let a chain grow beyond ball scale.
    if(!target)target={sx,sy,size,minX,maxX,minY,maxY};
    else{
      if(Math.hypot(target.sx/target.size-sx/size,target.sy/target.size-sy/size)>.25*unit)return null;
      target.sx+=sx;target.sy+=sy;target.size+=size;
      target.minX=Math.min(target.minX,minX);target.maxX=Math.max(target.maxX,maxX);
      target.minY=Math.min(target.minY,minY);target.maxY=Math.max(target.maxY,maxY);
      if(target.size>.08*unit*unit||Math.max(target.maxX-target.minX,target.maxY-target.minY)>.65*unit)return null;
    }
  }
  return target?[target.sx/target.size,target.sy/target.size]:null;
}

// Require three consecutive steps each way. A passing ball, isolated glint,
// stationary logo or competing turns must not move the estimate.
export function turn(frames){
  const turns=[];
  for(let i=3;i<frames.length-3;i++){
    const f=frames[i],window=frames.slice(i-3,i+4);
    if(!window.every(r=>r.ball)||!f.wrist||distance(f.ball,f.wrist)>1.65*f.unit)continue;
    const steps=window.slice(1).map(({ball,t},k)=>{
      const prev=window[k],len=distance(ball,prev.ball),dt=t-prev.t;
      if(dt<=0||dt>.05||len<1||len<dt*f.unit*2||len>dt*f.unit*60)return null;
      return ball.map((x,j)=>(x-prev.ball[j])/len);
    });
    if(steps.some(s=>!s))continue;
    const cos=(a,b)=>a[0]*b[0]+a[1]*b[1];
    if(steps.every((s,k)=>!k||(k===3?cos(steps[k-1],s)<-.4:cos(steps[k-1],s)>.65)))turns.push(f.i);
  }
  return turns.length===1?turns[0]:null;
}

export async function flight(read,rows,center,{width,height}){
  const frames=[];
  for(let i=0;i<rows.length;i++){
    const r=rows[i];
    if(Math.abs(r.t-rows[center].t)>.21)continue;
    if(r.people!==1||!r.hip||!r.torso){frames.push({ball:null});continue}
    const canvas=await read(r.index),w=canvas.width,h=canvas.height;
    const xy=p=>[p[0]*w/width,p[1]*h/height];
    const unit=r.torso*w/width;
    const pixels=canvas.getContext('2d').getImageData(0,0,w,h);
    const ball=spot(pixels,...xy(r.hip),unit);
    const focus=ball&&[(ball[0]+.5)*width/w,(ball[1]+.5)*height/h];
    frames.push({i,t:r.t,ball,focus,unit,wrist:r.wrist&&!r.wristJump?xy(r.wrist):null});
  }
  const index=turn(frames);
  return {turn:frames.find(f=>f.i===index),arrival:arrival(frames,rows[center].t)};
}

// When the outgoing ball is blurred, keep only a coherent incoming track
// ending close to the moving hand. Require independent support in strikes.
export function arrival(frames,t){
  const ends=[];
  for(let i=3;i+2<frames.length;i++){
    const f=frames[i];
    if(!f.ball||Math.abs(f.t-t)>.11||frames[i+1].ball||frames[i+2].ball)continue;
    const trail=frames.slice(i-3,i+1);
    if(!trail.every(a=>a.ball))continue;
    const first=trail[0],span=distance(first.ball,f.ball);
    if(span<.4*f.unit||span>2.7*f.unit)continue;
    const hand=trail.filter(a=>a.wrist&&f.t-a.t<.1).at(-1);
    if(!hand||distance(hand.wrist,f.ball)>1.65*f.unit)continue;
    let ok=true;
    for(let j=1;j<trail.length;j++){
      const a=trail[j-1],b=trail[j],dt=b.t-a.t;
      const len=distance(a.ball,b.ball);
      const dot=b.ball.reduce((s,x,k)=>s+(x-a.ball[k])*(f.ball[k]-first.ball[k]),0);
      if(dt<=0||dt>.055||len<2*dt*f.unit||len>45*dt*f.unit||dot<.75*len*span)ok=false;
    }
    if(ok)ends.push(f);
  }
  return ends.length===1?ends[0]:null;
}
