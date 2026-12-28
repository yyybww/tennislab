import {measure,joints,labels,distance} from './geometry.js';
import {middle} from './timeline.js';

// Use a separate paused decoder so the visible player's playback speed and
// requestVideoFrameCallback cadence cannot affect the analysis sample set.
function waitFor(video,event,signal){
  return new Promise((resolve,reject)=>{
    const timeout=setTimeout(failed,12000);
    function cleanup(){
      clearTimeout(timeout);
      signal.removeEventListener('abort',failed);
      video.removeEventListener('error',failed);
      video.removeEventListener(event,done);
    }
    function failed(){cleanup();reject(new Error('无法定位视频帧，请尝试转码为 H.264'))}
    function done(){cleanup();resolve()}
    video.addEventListener(event,done);
    video.addEventListener('error',failed);
    signal.addEventListener('abort',failed);
  });
}
export function guardWrist(previous,measurement,t){
  if(!previous?.wrist || !measurement.wrist || !previous.torso || !measurement.torso) return false;
  const step=distance(previous.wrist,measurement.wrist)*2/(previous.torso+measurement.torso);
  return step>1 && step>24*(t-previous.t);
}
let cpu;
export async function analysisEngine(){
  cpu ??= window.PoseLandmarker.createFromOptions(await _getFileset(),{
    baseOptions:{modelAssetPath:_MODEL_URL,delegate:'CPU'},runningMode:'IMAGE',
    numPoses:2,minPoseDetectionConfidence:.5,minPosePresenceConfidence:.5
  }).catch(err=>{cpu=null;throw err});
  return cpu;
}

// Share the identical decoder and seek convention with report stills.
export async function withDecoder({url,track,options:{width,height},signal},consume){
  const v=document.createElement('video');
  v.muted=true;v.playsInline=true;v.preload='auto';
  const canvas=document.createElement('canvas');
  const scale=Math.min(1,960/Math.max(width,height));
  canvas.width=Math.round(width*scale);canvas.height=Math.round(height*scale);
  const ctx=canvas.getContext('2d',{alpha:false});
  try {
    signal.throwIfAborted();
    v.src=url;
    await waitFor(v,'loadeddata',signal);
    return await consume(async index=>{
      signal.throwIfAborted();
      const target=middle(track,index);
      const ready=waitFor(v,'seeked',signal);
      v.currentTime=target;
      await ready;
      if(v.readyState<2 || Math.abs(v.currentTime-target)>.003) throw new Error('视频解码时间偏差过大');
      ctx.drawImage(v,0,0,canvas.width,canvas.height);
      return canvas;
    },v); // Reports can crop the same paused frame at source resolution.
  } finally {
    v.removeAttribute('src');v.load();
  }
}
export function quality(rows){
  const ratio=n=>rows.length?n/rows.length:null;
  return {
    frames:rows.length, detected:ratio(rows.filter(r=>r.people>0).length),
    single:ratio(rows.filter(r=>r.people===1).length),
    valid:ratio(rows.reduce((s,r)=>s+r.valid,0)/joints.length),
    angles:Object.fromEntries(Object.keys(labels).map(k=>[k,ratio(rows.filter(r=>Number.isFinite(r[k])).length)]))
  };
}
export async function analyze({url,track,options,engine,signal,progress}){
  const {start,end}=options;
  const indices=track.pts.map((t,i)=>i).filter(i=>track.pts[i]>=start-1e-7 && track.pts[i]<end-1e-7);
  if(!indices.length || indices.length>1800) throw new Error('请选择 1 到 1800 帧的动作区间');
  const rows=[];
  let origin=null;
  return withDecoder({url,track,options,signal},async read=>{
    for(const index of indices){
      const canvas=await read(index);
      const found=engine.detect(canvas).landmarks;
      const points=found.length===1?found[0].map(({x,y,visibility,presence})=>({x,y,visibility,presence})):null;
      const m=measure(points,options);
      const wristJump=guardWrist(rows.at(-1),m,track.pts[index]);
      if(wristJump) m.elbow=null;
      if(!origin && m.hip) origin={index,xy:m.hip};
      const shift=m.hip?m.hip.map((v,i)=>v-origin.xy[i]):null;
      rows.push({index,t:track.pts[index],people:found.length,points,wristJump,...m,shift,displacement:distance(m.hip,origin?.xy)});
      progress(rows.length,indices.length);
    }
    return {options,origin,rows};
  });
}
