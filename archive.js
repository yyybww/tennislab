// Separate stores keep the history list small, even with many full reports.
export async function archive(suffix='',method='GET',data){
  const db=await new Promise((resolve,reject)=>{
    const open=indexedDB.open('TennisLabBrowser',1);
    open.onupgradeneeded=()=>{
      for(const name of ['records','reports'])open.result.createObjectStore(name);
    };
    open.onsuccess=()=>resolve(open.result);
    open.onerror=()=>reject(Error('无法打开档案，请允许浏览器存储网站数据。'));
  });
  const id=suffix.slice(1);
  try{
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction(['records','reports'],method==='GET'?'readonly':'readwrite');
      const records=tx.objectStore('records'),reports=tx.objectStore('reports');
      let request;
      tx.onabort=()=>reject(Error('浏览器无法保存档案，请检查可用空间和存储权限。'));
      tx.oncomplete=()=>{
        if(!request)return resolve(true);
        if(!id)return resolve(request.result.sort((a,b)=>b.date.localeCompare(a.date)||b.updated.localeCompare(a.updated)));
        if(!request.result)return reject(Error('这份报告已删除。'));
        resolve(request.result);
      };
      if(method==='PUT'){
        const {coach,detail,...meta}=data;
        records.put({...meta,id},id);
        reports.put({coach,detail},id);
      }else if(method==='DELETE'){
        records.delete(id);reports.delete(id);
      }else request=id?reports.get(id):records.getAll();
    });
  }finally{db.close()}
}
