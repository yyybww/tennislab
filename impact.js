// Based on Rate My Tennis audio_onsets, MIT, Copyright (c) 2026 Rate My
// Tennis contributors. See licenses/Rate-My-Tennis-{MIT,NOTICE}.txt.
import {audioTrack} from './timeline.js';

// Energy of the first difference in 5 ms windows. Percussive sounds can
// also be a bounce or a footstep. Never generate or move a shot from audio.
export function onsets(channels,rate){
  const hop=Math.round(rate*.005),blocks=Math.floor(channels[0].length/hop);
  if(blocks<100)return [];
  const flux=[];
  let last=0;
  for(let j=0;j<blocks;j++){
    let sum=0;
    for(const ch of channels)for(let i=j*hop;i<(j+1)*hop;i++)sum+=(ch[i]-(ch[i-1]??0))**2;
    const energy=Math.sqrt(sum/(hop*channels.length));
    flux.push(j?Math.max(0,energy-last):0);
    last=energy;
  }
  const sorted=[...flux].sort((a,b)=>a-b);
  const threshold=Math.max(.002,sorted[Math.floor(blocks*.995)],sorted[Math.floor(blocks*.90)]*4);
  const peaks=[];
  for(let i=1;i<blocks-1;i++){
    if(flux[i]<threshold||flux[i]<flux[i-1]||flux[i]<=flux[i+1])continue;
    const t=i*hop/rate,prior=peaks.at(-1);
    if(prior&&t-prior.t<.08){
      if(flux[i]>prior.energy)peaks[peaks.length-1]={t,energy:flux[i]};
    }else peaks.push({t,energy:flux[i]});
  }
  return peaks.map(p=>p.t);
}

export async function impactTimes(file,track,signal){
  if(track.end>120||!globalThis.OfflineAudioContext)return null;
  try{
    const audio=await audioTrack(file,signal);
    if(!audio)return null;
    signal.throwIfAborted();
    const buffer=await new OfflineAudioContext(1,1,16000).decodeAudioData(audio);
    signal.throwIfAborted();
    if(Math.abs(track.end-buffer.duration)>.15)return null;
    return onsets(Array.from({length:Math.min(2,buffer.numberOfChannels)},(_,i)=>buffer.getChannelData(i)),buffer.sampleRate);
  }catch{
    signal.throwIfAborted();
    return null;
  }
}
