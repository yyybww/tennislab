// Read only the ISO BMFF movie header. Decode/display remains with the browser.
const invalid=()=>{throw new Error('无法可靠读取原始帧时间，请转为普通 MP4 后再试')};
const type=(v,p)=>String.fromCharCode(...new Uint8Array(v.buffer,v.byteOffset+p,4));
function header(v,p,available){
  let length=v.getUint32(p), prefix=8;
  if(length===1){length=Number(v.getBigUint64(p+8));prefix=16}
  else if(!length) length=available;
  if(length<prefix||length>available) invalid();
  return {name:type(v,p+4),length,prefix};
}
function children(v,name){
  const found=[];
  for(let p=0;p+8<=v.byteLength;){
    const h=header(v,p,v.byteLength-p);
    if(h.name===name) found.push(new DataView(v.buffer,v.byteOffset+p+h.prefix,h.length-h.prefix));
    p+=h.length;
  }
  return found;
}
const child=(v,id)=>children(v,id)[0]??invalid();
const scale=v=>v.getUint32(v.getUint8(0)===1?20:12)||invalid();
function expand(box,count,fn){
  let i=0;
  for(let j=0;j<box.getUint32(4);j++){
    const n=box.getUint32(8+j*8);
    const value=box.getUint8(0)===1?box.getInt32(12+j*8):box.getUint32(12+j*8);
    if(!n||i+n>count) invalid();
    for(let k=0;k<n;k++) fn(i++,value);
  }
  if(i!==count) invalid();
}
export function readTrack(moov,duration){
  const movieScale=scale(child(moov,'mvhd'));
  const tracks=children(moov,'trak').filter(t=>type(child(child(t,'mdia'),'hdlr'),8)==='vide');
  if(tracks.length!==1||children(moov,'mvex').length) invalid();
  const track=tracks[0],mdia=child(track,'mdia'),units=scale(child(mdia,'mdhd'));
  const table=child(child(mdia,'minf'),'stbl'), count=child(table,'stsz').getUint32(8);
  if(!count||count>2000000) invalid();
  const times=new Float64Array(count);
  let dts=0;
  expand(child(table,'stts'),count,(i,d)=>{times[i]=dts;dts+=d});
  const offsets=children(table,'ctts')[0];
  if(offsets) expand(offsets,count,(i,d)=>{times[i]+=d});
  times.sort();
  let start=0,delay=0,end=duration;
  const edits=children(track,'edts')[0];
  if(edits){
    const box=child(edits,'elst'),long=box.getUint8(0)===1;
    const n=box.getUint32(4);
    if(n<1||n>2) invalid();
    for(let i=0;i<n;i++){
      const p=8+i*(long?20:12);
      const length=(long?Number(box.getBigUint64(p)):box.getUint32(p))/movieScale;
      const at=long?Number(box.getBigInt64(p+8)):box.getInt32(p+4);
      if(box.getInt32(p+(long?16:8))!==65536) invalid();
      if(i<n-1){if(at!==-1) invalid();delay=length}
      else {if(at<0) invalid();start=at;if(length) end=Math.min(end,delay+length)}
    }
  }
  const pts=[];
  for(let i=0;i<count;i++){
    const t=delay+(times[i]-start)/units;
    if(t>=end-1e-7) break;
    if(t<delay && i+1<count && times[i+1]<=start) continue;
    const stamp=Math.max(delay,t);
    if(pts.length && stamp<=pts.at(-1)) invalid();
    pts.push(stamp);
  }
  if(!pts.length) invalid();
  return {pts,end};
}
export async function timeline(file,duration){
  for(let p=0;p+8<=file.size;){
    const h=header(new DataView(await file.slice(p,p+16).arrayBuffer()),0,file.size-p);
    if(h.name==='moov'){
      if(h.length>96*1024*1024) invalid();
      return readTrack(new DataView(await file.slice(p+h.prefix,p+h.length).arrayBuffer()),duration);
    }
    p+=h.length;
  }
  invalid();
}
export function frameIndex(pts,t){
  let l=0,r=pts.length;
  while(l<r){
    const m=(l+r)>>1;
    if(pts[m]<=t+1e-6) l=m+1;
    else r=m;
  }
  return l-1;
}
export const middle=({pts,end},i)=>(pts[i]+(pts[i+1]??end))/2;

// Build an audio-only view in memory for Web Audio. iPhone MOV files may
// also contain a spatial audio track that the browser cannot decode.
// No file writes, no video payload, no assumption about a fixed frame rate.
export async function audioTrack(file,signal){
  const atom=(tag,parts)=>{
    const size=new DataView(new ArrayBuffer(4));
    size.setUint32(0,8+parts.reduce((s,p)=>s+(p.size??p.byteLength),0));
    return new Blob([size,tag,...parts]);
  };
  for(let p=0;p+8<=file.size;){
    signal.throwIfAborted();
    const h=header(new DataView(await file.slice(p,p+16).arrayBuffer()),0,file.size-p);
    if(h.name!=='moov'){p+=h.length;continue}
    if(h.length>16*1024*1024)return null;
    const v=new DataView(await file.slice(p+h.prefix,p+h.length).arrayBuffer());
    const movie=child(v,'mvhd');
    const tracks=children(v,'trak').filter(t=>type(child(child(t,'mdia'),'hdlr'),8)==='soun');
    for(const track of tracks){
      const table=child(child(child(track,'mdia'),'minf'),'stbl');
      if(type(child(table,'stsd'),12)!=='mp4a')continue;
      const sizes=child(table,'stsz'),runs=child(table,'stsc'),offsets=children(table,'stco')[0]||child(table,'co64');
      const count=offsets.getUint32(4),wide=offsets.byteLength===8+8*count;
      const fixed=sizes.getUint32(4),total=sizes.getUint32(8);
      if(!count||count>12000||total>30000||runs.getUint32(8)!==1)return null;
      const chunks=[];
      const ftyp=atom('ftyp',[new TextEncoder().encode('isom'),new Uint32Array(1),new TextEncoder().encode('isommp42')]);
      // Reserve moov/mvhd/trak headers plus the mdat header.
      let pos=ftyp.size+4*8+track.byteLength+movie.byteLength,run=0,sample=0;
      for(let i=1;i<=count;i++){
        if(run+1<runs.getUint32(4)&&runs.getUint32(20+12*run)===i)run++;
        const n=runs.getUint32(12+12*run);
        if(!n||sample+n>total||runs.getUint32(16+12*run)!==1)return null;
        let length=0;
        for(let k=0;k<n;k++,sample++)length+=fixed||sizes.getUint32(12+4*sample);
        const at=8+(i-1)*(wide?8:4);
        const src=wide?Number(offsets.getBigUint64(at)):offsets.getUint32(at);
        if(src+length>file.size||pos+length>24*1024*1024)return null;
        chunks.push(file.slice(src,src+length));
        if(wide)offsets.setBigUint64(at,BigInt(pos));else offsets.setUint32(at,pos);
        pos+=length;
      }
      if(sample!==total)return null;
      const moov=atom('moov',[atom('mvhd',[movie]),atom('trak',[track])]);
      return new Blob([ftyp,moov,atom('mdat',chunks)]).arrayBuffer();
    }
    return null;
  }
}
