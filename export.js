import {quality} from './analysis.js';
import {names,phaseAt} from './phases.js';
import {point,minimumVisibility} from './geometry.js';

export function payload(result,marks){
  const {options,origin,rows}=result;
  const stages=names.map((phase,k)=>{
    const m=marks[k];
    return m?{phase,source:m.source,index:rows[m.i].index,t:rows[m.i].t}:null;
  });
  return {version:2,model:'MediaPipe Pose Landmarker Full float16/1',options,origin,
    units:{t:'seconds (presentation time)',index:'zero-based display frame',points:'model x/y normalized, visibility 0..1',
      angles:'degrees (2D projection)',coordinates:'display pixels, +x right, +y down',minimumVisibility},
    quality:quality(rows),stages,rows:rows.map((r,i)=>({...r,phase:r.points || marks.some(m=>m?.i===i && m.source==='manual')?phaseAt(i,marks):null,mark:stages.find(m=>m?.index===r.index)??null}))};
}
export function csv(data){
  const {options:o,rows}=data;
  const head=['frame','pts_s','width_px','height_px','hand','view','confirmed_forehand','range_start_s','range_end_s','people','valid_of_12','wrist_jump',
    'phase','mark','mark_source','elbow_deg','left_knee_deg','right_knee_deg','lean_deg','shoulder_hip_deg',
    'wrist_x_px','wrist_y_px','hip_x_px','hip_y_px','hip_dx_px','hip_dy_px','hip_distance_px','origin_frame'];
  for(let i=0;i<33;i++) for(const k of ['x_norm','y_norm','visibility','valid']) head.push('p'+i+'_'+k);
  return '\ufeff'+[head.join(','),...rows.map(r=>{
    const row=[r.index,r.t,o.width,o.height,o.hand,o.view,o.confirmed,o.start,o.end,r.people,r.valid,r.wristJump,
      r.phase,r.mark?.phase,r.mark?.source,r.elbow,r.leftKnee,r.rightKnee,r.lean,r.alignment,
      ...r.wrist??[null,null],...r.hip??[null,null],...r.shift??[null,null],r.displacement,data.origin?.index];
    for(let i=0;i<33;i++){
      const p=r.points?.[i];
      row.push(p?.x,p?.y,p?.visibility,Number(!!point(p,o.width,o.height)));
    }
    return row.join(',');
  })].join('\r\n');
}
export function download(result,marks,format){
  const data=payload(result,marks);
  const json=format==='json';
  const a=document.createElement('a');
  a.download='TennisLab-'+Date.now()+'.'+format;
  a.href=URL.createObjectURL(new Blob([json?JSON.stringify(data):csv(data)],{type:json?'application/json':'text/csv;charset=utf-8'}));
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
