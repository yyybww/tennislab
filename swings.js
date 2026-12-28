import {nearest} from './comparison.js';
import {distance} from './geometry.js';

const median=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)];
const stamp=p=>p?{i:p.i,source:'estimated'}:null;

// Locate sustained motion relative to the hips. The pose measurements used
// for diagnostics remain untouched. Never interpolate across an occlusion.
function trajectory(rows){
  const raw=rows.map(r=>r.people===1&&r.wrist&&r.hip&&!r.wristJump&&r.torso>=8?
    r.wrist.map((x,k)=>(x-r.hip[k])/r.torso):null);
  return raw.map((p,i)=>{
    if(!p||!raw[i-1]||!raw[i+1]||rows[i+1].t-rows[i-1].t>.11)return null;
    const xy=p.map((v,k)=>median([raw[i-1][k],v,raw[i+1][k]]));
    if(distance(xy,p)>.28)return null;
    return {i,t:rows[i].t,xy,x:xy[0],y:xy[1]};
  });
}

function phases(path,start,hit,end){
  const before=path.filter(p=>p&&p.t>=start&&p.t<hit.t);
  const after=path.filter(p=>p&&p.t<=end&&p.t>hit.t);
  // Pick representative positions within the same swing, not preset offsets.
  const low=before.filter(p=>hit.t-p.t<=.32&&hit.t-p.t>=.045)
    .sort((a,b)=>b.y-a.y||b.t-a.t)[0];
  const back=low&&before.filter(p=>p.t<low.t-.08&&low.t-p.t<=.95&&low.y-p.y>.32&&
    before.some(q=>q.t<p.t-.05&&p.t-q.t<.45&&q.y>p.y+.15))
    .sort((a,b)=>a.y-b.y)[0];
  // Last settled position near the body before the wrist lifts away.
  const ready=back&&before.filter(p=>{
    if(p.t>=back.t-.12||back.t-p.t>=.95||p.y<=back.y+.25||Math.abs(p.x)>=.65||Math.abs(p.y)>=.65)return false;
    const window=before.filter(q=>Math.abs(q.t-p.t)<=.09);
    return window.at(-1).t-window[0].t>=.11&&window.every(q=>distance(p.xy,q.xy)<.135);
  }).at(-1);
  const finish=after.filter(p=>p.t-hit.t>=.09&&p.t-hit.t<=.45&&distance(p.xy,hit.xy??low?.xy)>.45)
    .sort((a,b)=>a.y-b.y)[0];
  return [ready,back,low,hit.gap?null:hit,finish].map(stamp);
}

// A short tracking jump between two supported, distinct poses can be
// offered for review. Never fill in the missing contact from the jump.
function reviewGaps(rows,path,direction){
  const gaps=[];
  for(const [i,r] of rows.entries()){
    if(!r.wristJump||r.people!==1)continue;
    const a=path[i-3],b=path[i-2],c=path[i+2],d=path[i+3];
    if(!a||!b||!c||!d||d.t-a.t>.31)continue;
    if(distance(a.xy,b.xy)>.45||distance(c.xy,d.xy)>.45)continue;
    const dx=c.x-b.x;
    if(Math.abs(dx)<.8||dx*direction<0||b.y-c.y<.55||b.y<-.4)continue;
    gaps.push({i,t:r.t,gap:true});
  }
  return gaps;
}

// The hand can disappear at contact, especially from behind. A sustained
// drop from an extended position just before a gap is a review cue only.
export function obscured(rows,existing){
  const path=trajectory(rows),extra=[];
  for(let i=1;i<rows.length;i++){
    const r=rows[i],p=path[i-1];
    if(!p||path[i]||r.wristJump||!r.wrist||!r.hip||r.people!==1||r.torso<8)continue;
    const last=r.wrist.map((v,k)=>(v-r.hip[k])/r.torso);
    if(last[1]<-.55||distance(last,p.xy)>.6)continue;
    if([...existing,...extra].some(c=>Math.abs(rows[c.center].t-r.t)<1.35))continue;
    const before=path.filter(q=>q&&q.t>=p.t-.35&&q.t<=p.t);
    if(before.length<4||before[0].t>p.t-.12)continue;
    const extended=before.find(q=>q.t<p.t-.1&&Math.abs(q.x)>.75&&last[1]-q.y>.45);
    if(!extended||distance(last,extended.xy)<.55)continue;
    const missing=rows.slice(i,i+12).filter(q=>q.t-r.t<=.15);
    if(missing.filter(q=>!q.wrist||q.people!==1).length<2)continue;
    const nearby=missing.find(q=>q.people===1&&!q.wrist);
    if(!nearby)continue;
    const center=rows.indexOf(nearby);
    const marks=phases(path,nearby.t-1.4,{t:nearby.t,gap:true},nearby.t+.45);
    extra.push({center,marks,origin:'candidate',cue:'gap',kind:'gap'});
  }
  return extra;
}

export function suggestAround(rows,i){
  const t=rows[i].t;
  return phases(trajectory(rows),t-1.4,{t,gap:true},t+.45);
}

export function propose(rows,{hand,view}={},turns=new Map()){
  const path=trajectory(rows),times=rows.map(r=>r.t),peaks=[];
  const direction=(view==='front'?1:view==='rear'?-1:0)*(hand==='left'?-1:1);
  for(const p of path){
    if(!p)continue;
    const at=d=>path[nearest(times,p.t+d)];
    const a=at(-.075),b=at(.075),lo=at(-.15),hi=at(.15);
    if(!a||!b||!lo||!hi||hi.t-lo.t<.24||hi.t-lo.t>.38)continue;
    if(!path.slice(a.i,b.i+1).every(Boolean))continue;
    const span=distance(lo.xy,hi.xy),speed=distance(a.xy,b.xy)/(b.t-a.t);
    if(speed<3.5||speed>30||span<.9||hi.y-lo.y>.25)continue;
    if(direction&&(lo.x*direction>.2||(hi.x-lo.x)*direction<.15))continue;
    // Both halves must advance along the same overall swing. A spike that
    // immediately returns or a stationary player translating fails this.
    const advance=q=>((q.x-lo.x)*(hi.x-lo.x)+(q.y-lo.y)*(hi.y-lo.y))/span;
    if(advance(p)-advance(a)<.16||advance(b)-advance(p)<.16)continue;
    peaks.push({p,speed});
  }
  const chosen=[];
  for(const {p} of peaks.sort((a,b)=>b.speed-a.speed)){
    if(chosen.every(q=>Math.abs(q.t-p.t)>1.35))chosen.push(p);
  }
  for(const p of reviewGaps(rows,path,direction)){
    if(chosen.every(q=>Math.abs(q.t-p.t)>1.35))chosen.push(p);
  }
  return chosen.sort((a,b)=>a.i-b.i).map((p,j)=>{
    const start=j?(chosen[j-1].t+p.t)/2:times[0];
    const end=chosen[j+1]?(chosen[j+1].t+p.t)/2:times.at(-1);
    if(p.gap)return {marks:phases(path,start,p,end),center:p.i,origin:'candidate',cue:'gap'};
    // Refine only close to the supported motion. A visible change of ball
    // direction takes precedence over the wrist speed peak.
    const cue=turns.get(p.i),turn=path[cue?.i];
    const useTurn=turn&&Math.abs(turn.t-p.t)<=.13;
    let hit=useTurn?turn:p;
    if(!useTurn){
      // The wider movement test rejects recovery. Use a shorter interval
      // only inside that movement so a fast peak is not smeared in time.
      let best=0;
      for(const q of path){
        if(!q||Math.abs(q.t-p.t)>.085)continue;
        const a=path[nearest(times,q.t-.035)],b=path[nearest(times,q.t+.035)];
        if(!a||!b||a.i>=q.i||b.i<=q.i||!path.slice(a.i,b.i+1).every(Boolean))continue;
        const speed=distance(a.xy,b.xy)/(b.t-a.t);
        if(speed>best&&speed<=30){best=speed;hit=q}
      }
    }
    return {marks:phases(path,start,hit,end),center:p.i,origin:'candidate',
      cue:useTurn?'turn':'wrist',focus:useTurn?cue.focus:null};
  });
}
