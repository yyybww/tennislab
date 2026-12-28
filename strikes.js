import {withDecoder} from './analysis.js';
import {propose,obscured} from './swings.js';
import {distance,point} from './geometry.js';
import {flight} from './ball-turn.js';
import {impactTimes} from './impact.js';

export const reasons={
  turn:'球路转向与挥拍相符',arrival:'来球接近手腕，附近有短促声',
  joined:'双手靠近，需核对是否正手',shadow:'疑似空挥，未看到连续球路',
  recovery:'疑似回位，手腕已回到身前',move:'更像普通移动，挥拍过程不清楚',
  gap:'手腕跟踪中断',uncertain:'触球证据不足',manual:'手动添加'
};

// Never infer a miss just because the ball is invisible. A clearly supported
// action and a ball cue are both necessary even when there is an audio peak.
export function classify(rows,options,c,evidence={},sounds=null){
  const r=rows[c.center],at=r.t;
  const valid=rows.filter(p=>Math.abs(p.t-at)<.42&&p.people===1&&p.wrist&&p.hip&&p.torso>=8&&!p.wristJump);
  const pre=valid.filter(p=>p.t<at-.05&&p.t>=at-.25);
  const post=valid.filter(p=>p.t>at+.05&&p.t<=at+.29);
  const other=options.hand==='left'?16:15;
  const both=pre.flatMap(p=>{
    const off=point(p.points?.[other],options.width,options.height);
    return off?[distance(p.wrist,off)/p.torso]:[];
  });
  const relative=p=>p.wrist.map((x,k)=>(x-p.hip[k])/p.torso);
  const pivot=evidence.turn??evidence.arrival;
  const hitTime=pivot?.t??rows[c.marks[3]?.i??c.center].t;
  const sound=sounds?.some(t=>t-hitTime>=-.08&&t-hitTime<=.25)??false;
  const result=kind=>({...c,kind,sound,audioMissing:!sounds?.length});
  if(pre.length<2||post.length<2)return result('uncertain');
  if(both.length>=2&&both.filter(n=>n<.5).length/both.length>=.75)return result('joined');
  const from=pre.map(relative),to=post.map(relative);
  const typical=arr=>[0,1].map(k=>arr.map(p=>p[k]).sort((a,b)=>a-b)[Math.floor(arr.length/2)]);
  const a=typical(from),b=typical(to);
  const travel=distance(a,b);
  if(b[1]>-.72&&Math.abs(b[0])<.65&&a[1]<b[1]-.35)return result('recovery');
  if(travel<.85||b[1]>a[1]+.3)return result('move');
  if(pivot&&(evidence.turn||sound)&&Math.abs(pivot.t-at)<=.13&&
      rows[pivot.i]?.people===1&&c.marks.every((m,j)=>!m||j===3||(j<3?m.i<pivot.i:m.i>pivot.i))){
    const marks=c.marks.slice();
    marks[3]={i:pivot.i,source:'estimated'};
    const cue=evidence.turn?'turn':'arrival';
    return {...result(cue),cue,marks,focus:pivot.focus,likely:true};
  }
  if(c.cue==='gap')return result('gap');
  if(!pivot&&evidence.checked&&sounds?.length&&!sound&&travel>1.1&&b[1]<-.8)return result('shadow');
  return result('uncertain');
}

export async function detect(session,file,signal,status=()=>{}){
  const {rows,options,track}=session;
  const candidates=propose(rows,options);
  const pending=obscured(rows,candidates);
  if(!candidates.length)return pending;
  const sounds=file?await impactTimes(file,track,signal):null;
  signal.throwIfAborted();
  const cues=new Map();
  try{
    await withDecoder({...session,signal},async read=>{
      for(const [j,c] of candidates.entries()){
        status(j+1,candidates.length);
        cues.set(c.center,{...await flight(read,rows,c.center,options),checked:true});
      }
    });
  }catch(e){
    signal.throwIfAborted();
    console.warn('球路证据不可用，保留人工复核',e);
  }
  signal.throwIfAborted();
  return candidates.map(c=>classify(rows,options,c,cues.get(c.center),sounds)).concat(pending).sort((a,b)=>a.center-b.center);
}
