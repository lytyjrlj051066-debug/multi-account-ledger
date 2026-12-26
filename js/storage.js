/* Browser storage. Never enumerate other databases or read other apps' keys. */
const Store=(()=>{
  'use strict';
  const ns='multi-account-ledger-web-v1:';
  let db,cache,legacy=false,queue=Promise.resolve(),channel,notify=()=>{};
  const fresh=()=>({doc:Book.blank(),stamp:0});
  const localKey=()=>'book';
  const getPref=(k,defaultVal='')=>{try{return localStorage.getItem(ns+k)??defaultVal;}catch{return defaultVal;}};
  const pref=(k,v)=>{try{localStorage.setItem(ns+k,v);}catch{}};
  function schedule(task){
    const next=queue.then(task,task);queue=next.catch(()=>{});return next;
  }
  async function open(){
    try{
      db=await new Promise((ok,no)=>{
        const r=indexedDB.open(ns,1);
        r.onupgradeneeded=()=>r.result.createObjectStore('books');
        r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);r.onblocked=()=>no(Error('请关闭其他账本页面再试。'));
      });
    }catch{
      legacy=true;
      try{localStorage.setItem(ns+'probe','1');localStorage.removeItem(ns+'probe');}
      catch{throw Error('浏览器阻止了本机存储。请用普通浏览模式打开，并允许网站保存数据。');}
    }
  }
  async function read(){
    if(legacy)return JSON.parse(localStorage.getItem(ns+localKey())||'null')||fresh();
    return new Promise((ok,no)=>{
      const r=db.transaction('books').objectStore('books').get(localKey());
      r.onsuccess=()=>ok(r.result||fresh());r.onerror=()=>no(r.error);
    });
  }
  async function replace(next){
    const stamp=cache.stamp,key=localKey();next.stamp=stamp+1;
    const staleMsg='另一个窗口刚更新账本，请重新打开该记录。';
    try{
      if(legacy){
        if((await read()).stamp!==stamp)throw Error(staleMsg);
        localStorage.setItem(ns+key,JSON.stringify(next));
      }else await new Promise((ok,no)=>{
        const t=db.transaction('books','readwrite'),table=t.objectStore('books');
        let stale=false;
        const r=table.get(key);
        r.onsuccess=()=>{
          if((r.result?.stamp||0)!==stamp){stale=true;t.abort();return;}
          table.put(next,key);
        };
        t.oncomplete=ok;t.onabort=()=>no(stale?Error(staleMsg):t.error||Error('未能写入本机账本。'));
      });
    }catch(e){
      if(e.message===staleMsg){cache=await read();notify();}
      if(e.name==='QuotaExceededError')throw Error('本机可用空间不足，操作未保存。请先备份。');
      throw e;
    }
    cache=next;channel?.postMessage({key,stamp:cache.stamp});
  }
  async function boot(fn){
    notify=fn;
    await open();
    cache=await read();
    Book.validate(cache.doc);
    const refresh=()=>schedule(async()=>{
      const next=await read();
      if(next.stamp<=cache.stamp)return;
      Book.validate(next.doc);
      cache=next;
      notify();
    }).catch(()=>{ /* Preserve the last working view if the storage is unavailable. */ });
    try{
      channel=new BroadcastChannel(ns);
      channel.onmessage=e=>{
        if(e.data?.key===localKey()&&e.data.stamp>cache.stamp)refresh();
      };
    }catch{}
    if(legacy)addEventListener('storage',e=>{if(e.key===ns+localKey())refresh()});
    addEventListener('pageshow',refresh);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
  }
  function save(doc,stamp){
    return schedule(async()=>{
      if(!cache||cache.stamp!==stamp)throw Error('账本已更新，请重新打开记录再修改。');
      Book.validate(doc);
      await replace({doc});
    });
  }
  return {boot,save,pref,getPref,
    get state(){return {stamp:cache?.stamp||0,legacy};},
    get doc(){return cache?.doc;}};
})();
