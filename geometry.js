// Coordinates are display pixels unless explicitly marked as normalized.
export const minimumVisibility = 0.6;
export const degrees = radians => radians * 180 / Math.PI;
export const finitePoint = p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
export function point(lm, width, height) {
  if (!lm || ![lm.x,lm.y,lm.visibility].every(Number.isFinite) ||
      lm.visibility < minimumVisibility || lm.visibility > 1 ||
      (lm.presence !== undefined && (!Number.isFinite(lm.presence) || lm.presence < minimumVisibility || lm.presence > 1)) ||
      lm.x<0 || lm.x>1 || lm.y<0 || lm.y>1 ||
      ![width,height].every(v => Number.isFinite(v) && v>0)) return null;
  return [lm.x*width,lm.y*height];
}
export function vector(a,b,limit=1e-8) {
  if (!finitePoint(a) || !finitePoint(b)) return null;
  const x=b[0]-a[0], y=b[1]-a[1], n=Math.hypot(x,y);
  return Number.isFinite(n) && n>limit ? [x/n,y/n] : null;
}
export function joint(a,b,c,limit=1e-8) {
  const u=vector(b,a,limit), v=vector(b,c,limit);
  if (!u || !v) return null;
  return degrees(Math.atan2(Math.abs(u[0]*v[1]-u[1]*v[0]),u[0]*v[0]+u[1]*v[1]));
}

export const joints=[11,12,13,14,15,16,23,24,25,26,27,28];
export const labels={elbow:'持拍肘',leftKnee:'左膝',rightKnee:'右膝',lean:'躯干倾斜',alignment:'肩髋方向差'};
const mid=(a,b)=>a&&b?[(a[0]+b[0])/2,(a[1]+b[1])/2]:null;
export const distance=(a,b)=>a&&b?Math.hypot(a[0]-b[0],a[1]-b[1]):null;
export function measure(landmarks,{width,height,hand}){
  const xy=id=>point(landmarks?.[id],width,height);
  const [ls,rs,le,re,lw,rw,lh,rh,lk,rk,la,ra]=joints.map(xy);
  const shoulder=mid(ls,rs),hip=mid(lh,rh);
  const limit=Math.max(2,Math.hypot(width,height)*.005);
  const trunk=vector(hip,shoulder,limit);
  const s=vector(ls,rs,limit), h=vector(lh,rh,limit);
  let alignment=null;
  if(s&&h && Math.min(distance(ls,rs),distance(lh,rh))>Math.max(limit,(distance(shoulder,hip)??0)*.12)){
    const delta=degrees(Math.atan2(h[0]*s[1]-h[1]*s[0],h[0]*s[0]+h[1]*s[1]));
    alignment=((delta+270)%180)-90;
  }
  return {
    elbow:hand==='left'?joint(ls,le,lw,limit):joint(rs,re,rw,limit),
    leftKnee:joint(lh,lk,la,limit),rightKnee:joint(rh,rk,ra,limit),
    lean:trunk?degrees(Math.atan2(trunk[0],-trunk[1])):null,alignment,
    wrist:hand==='left'?lw:rw,hip,torso:trunk?distance(hip,shoulder):null,
    valid:joints.map(xy).filter(Boolean).length
  };
}
