// Offline export for the fixed report template only. Reuse WebKit's own layout,
// line breaks and local CJK fonts. No video, browser plug-in or upload is needed.
function paintLines(ctx,node,origin){
  const range=node.ownerDocument.createRange();
  const text=node.data;
  let start=0,first=null;
  function flush(end){
    if(first)ctx.fillText(text.slice(start,end),first.left-origin.left,first.top-origin.top+first.height/2);
  }
  for(let j=0;j<text.length;){
    const next=j+(text.codePointAt(j)>65535?2:1);
    range.setStart(node,j);range.setEnd(node,next);
    const box=range.getBoundingClientRect();
    if(text[j]==='\n'||(first&&Math.abs(first.top-box.top)>2)){
      flush(j);first=null;
    }
    if(!first&&box.width&&text[j]!=='\n'){start=j;first=box}
    j=next;
  }
  flush(text.length);
}
async function paintElement(ctx,el,origin){
  const box=el.getBoundingClientRect();
  const x=box.left-origin.left,y=box.top-origin.top,w=box.width,h=box.height;
  const style=el.ownerDocument.defaultView.getComputedStyle(el);
  ctx.fillStyle=style.backgroundColor;
  ctx.fillRect(x,y,w,h);
  for(const edge of ['Top','Bottom','Left','Right']){
    const n=parseFloat(style['border'+edge+'Width']);
    if(!n)continue;
    ctx.fillStyle=style['border'+edge+'Color'];
    const horizontal=edge==='Top'||edge==='Bottom';
    ctx.fillRect(edge==='Right'?x+w-n:x,edge==='Bottom'?y+h-n:y,horizontal?w:n,horizontal?n:h);
  }
  if(el.localName==='img'){
    const ratio=Math.min(w/el.naturalWidth,h/el.naturalHeight);
    const iw=el.naturalWidth*ratio,ih=el.naturalHeight*ratio;
    ctx.drawImage(el,x+(w-iw)/2,y+(h-ih)/2,iw,ih);
  }else if(el.localName==='svg'){
    const svg=el.cloneNode(true),image=new Image();
    svg.setAttribute('width',Math.round(w*2.5));svg.setAttribute('height',Math.round(h*2.5));
    svg.setAttribute('font-family','sans-serif');
    image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(svg));
    await image.decode();
    ctx.drawImage(image,x,y,w,h);
  }else{
    for(const child of el.childNodes){
      if(child.nodeType===1)await paintElement(ctx,child,origin);
      else if(child.nodeType===3&&child.data.trim()){
        ctx.font=style.fontWeight+' '+style.fontSize+' '+style.fontFamily;
        ctx.fillStyle=style.color;
        ctx.textBaseline='middle';
        paintLines(ctx,child,origin);
      }
    }
  }
}

// Each sheet is one high-resolution JPEG on A4. Keep binary stream lengths and
// xref positions in bytes, independent of the language of the report.
export async function reportPDF(doc,progress,signal){
  const sheets=[...doc.querySelectorAll('.sheet')];
  if(!sheets.length)throw Error('预览尚未加载');
  await doc.fonts.ready;
  await Promise.all([...doc.images].map(im=>im.decode()));
  const parts=[],offsets=[0];
  let bytes=0;
  const write=data=>{parts.push(data);bytes+=typeof data==='string'?data.length:data.size};
  function object(body,stream){
    offsets.push(bytes);
    write((offsets.length-1)+' 0 obj\n<< '+body+(stream?' /Length '+stream.size:'')+' >>\n');
    if(stream){write('stream\n');write(stream);write('\nendstream\n')}
    write('endobj\n');
  }
  write('%PDF-1.4\n');
  object('/Type /Catalog /Pages 2 0 R');
  object('/Type /Pages /Count '+sheets.length+' /Kids ['+sheets.map((_,i)=>(3+i*3)+' 0 R').join(' ')+']');
  const canvas=document.createElement('canvas');
  canvas.width=2000;canvas.height=2829;
  const ctx=canvas.getContext('2d',{alpha:false});
  for(const [i,sheet] of sheets.entries()){
    signal.throwIfAborted();
    progress(i+1,sheets.length);
    const rect=sheet.getBoundingClientRect();
    ctx.resetTransform();ctx.fillStyle='#f7faf7';ctx.fillRect(0,0,canvas.width,canvas.height);
    const scale=Math.min(canvas.width/rect.width,canvas.height/rect.height);
    ctx.setTransform(scale,0,0,scale,(canvas.width-scale*rect.width)/2,0);
    await paintElement(ctx,sheet,rect);
    const jpeg=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.94));
    if(!jpeg)throw Error('无法生成第 '+(i+1)+' 页，请用打印另存 PDF');
    const id=3+i*3;
    object('/Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /PageImage '+(id+1)+' 0 R >> >> /Contents '+(id+2)+' 0 R');
    object('/Type /XObject /Subtype /Image /Width 2000 /Height 2829 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode',jpeg);
    object('',new Blob(['q 595.28 0 0 841.89 0 0 cm /PageImage Do Q']));
  }
  canvas.width=canvas.height=1;
  // Preserve the attribution in a one-page brief without adding a legal page.
  const notice=doc.querySelector('meta[name="copyright"]')?.content;
  let info='';
  if(notice){
    info=' /Info '+offsets.length+' 0 R';
    const hex=notice.split('').map(c=>c.charCodeAt(0).toString(16).padStart(4,'0')).join('');
    object('/Subject <FEFF'+hex+'>');
  }
  const xref=bytes;
  write('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');
  for(const pos of offsets.slice(1))write(String(pos).padStart(10,'0')+' 00000 n \n');
  write('trailer\n<< /Size '+offsets.length+' /Root 1 0 R'+info+' >>\nstartxref\n'+xref+'\n%%EOF\n');
  return new Blob(parts,{type:'application/pdf'});
}
