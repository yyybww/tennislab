import {reportPDF} from './reportpdf.js';

function download(blob,name){
  const link=document.createElement('a');
  link.href=URL.createObjectURL(blob);
  link.download=name;
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(link.href),60000);
}

export function showReport(reports){
  const modal=document.createElement('dialog');
  modal.id='reportPreview';
  modal.setAttribute('aria-label','训练报告预览');
  modal.innerHTML=`<div class="reportBar">
    <div class="reportModes" role="group" aria-label="报告模式">
      <button data-mode="coach">教练简报</button><button data-mode="detail">详细分析报告</button>
    </div><span role="status"></span>
    <button id="fitReport">看整页</button><button id="saveHTML">导出 HTML</button>
    <button id="savePDF" class="primary">导出 PDF</button>
    <button id="printReport">打印</button><button id="closeReport">关闭</button></div>
    <div class="reportBody"><iframe title="训练报告" sandbox="allow-same-origin allow-modals"></iframe></div>`;
  const find=s=>modal.querySelector(s);
  const frame=find('iframe'),status=find('span'),pdf=find('#savePDF'),print=find('#printReport');
  const modes=[...modal.querySelectorAll('[data-mode]')],fit=find('#fitReport'),body=find('.reportBody');
  let mode,basename,whole=false;
  const job=new AbortController();
  function size(){
    // Scale the frame from outside. The PDF renderer always sees A4 coordinates.
    const scale=Math.min(1,body.clientWidth/836,whole?body.clientHeight/1168:1);
    if(!scale)return;
    frame.style.width=body.clientWidth/scale+'px';
    frame.style.height=body.clientHeight/scale+'px';
    frame.style.transform='scale('+scale+')';
  }
  const resize=new ResizeObserver(size);
  resize.observe(body);
  fit.onclick=()=>{
    whole=!whole;fit.textContent=whole?'放大阅读':'看整页';size();
    frame.contentWindow.scrollTo(0,0);
  };
  function select(button){
    mode=button.dataset.mode;
    basename='TennisLab-正手'+button.textContent+'-'+Date.now();
    modes.forEach(b=>{b.setAttribute('aria-pressed',b===button);b.disabled=true});
    pdf.disabled=print.disabled=true;
    status.textContent='正在载入…';
    frame.srcdoc=reports[mode];
  }
  modes.forEach(b=>b.onclick=()=>{if(mode!==b.dataset.mode)select(b)});
  find('#closeReport').onclick=()=>modal.close();
  modal.onclose=()=>{resize.disconnect();job.abort();modal.remove()};
  find('#saveHTML').onclick=()=>download(new Blob([reports[mode]],{type:'text/html;charset=utf-8'}),basename+'.html');
  print.onclick=()=>frame.contentWindow.print();
  pdf.onclick=async()=>{
    pdf.disabled=true;modes.forEach(b=>b.disabled=true);
    try{
      const data=await reportPDF(frame.contentDocument,(n,total)=>{status.textContent='正在生成 PDF · '+n+' / '+total},job.signal);
      job.signal.throwIfAborted();
      download(data,basename+'.pdf');
      status.textContent='PDF 已生成';
    }catch(e){if(!job.signal.aborted)status.textContent='PDF 导出失败，可用打印另存。'+e.message}
    finally{pdf.disabled=false;modes.forEach(b=>b.disabled=false)}
  };
  frame.onload=()=>{
    const n=frame.contentDocument?.querySelectorAll('.sheet').length;
    modes.forEach(b=>b.disabled=false);
    if(!n){status.textContent='预览加载失败，仍可导出 HTML';return}
    status.textContent='本机生成 · '+n+' 页';
    pdf.disabled=print.disabled=false;
  };
  select(modes[0]);
  document.body.append(modal);modal.showModal();size();
}
