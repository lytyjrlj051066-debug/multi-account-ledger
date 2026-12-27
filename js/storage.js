/* Only this app's two legacy locations are inspected. No cross-database discovery. */
const Store=(()=>{
  'use strict';
  const ns='multi-account-ledger-web-v1:', key='book', localKey=ns+key;
  const stale='账本或数据来源已变化，请保留当前输入并重新打开核对。';
  const blocked='其他窗口阻止打开账本。请关闭旧页面后重试。';
  let db, cache, active='', slots={}, choice=null, localSeen=null, warning='', queue=Promise.resolve(), channel, notify=()=>{};
  const getPref=(k,d='')=>{try{return localStorage.getItem(ns+k)??d;}catch{return d;}};
  const pref=(k,v)=>{try{localStorage.setItem(ns+k,v);}catch{}};
  const schedule=fn=>{const next=queue.then(fn,fn);queue=next.catch(()=>{});return next;};
  const label=kind=>kind==='db'?'主存储 IndexedDB':'本地副本 localStorage';
  const err=e=>e?.name==='QuotaExceededError'?Error('存储空间不足，原账本未替换。请先导出备份。'):e;
  const stampOf=r=>r?JSON.stringify([r.stamp,r.doc?.epoch,r.token||'']):'';
  async function identity(item){
    if(!item.doc)return '';
    const marker=stampOf(item.value);
    // Legacy stamps were independent counters. Detect a different old ledger
    // even when its stamp and the default epoch are identical.
    if(!globalThis.crypto?.subtle)return null;
    const bytes=new TextEncoder().encode(JSON.stringify(item.doc));
    const id=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
    return marker+':'+Array.from(id,n=>n.toString(16).padStart(2,'0')).join('');
  }
  async function identify(item,hasPeer){
    if(!item.doc){item.identity='';return;}
    if(!hasPeer)return;
    try{item.identity=await identity(item);}catch{item.identity=null;}
  }
  const version=()=>JSON.stringify([active,stampOf(cache),choice?.id||'']);
  const locked=()=>{if(warning||!cache||!db)throw Error(warning||'暂时不能保存，请先核对存储来源。');};
  function inspect(kind,value,reason=''){
    const item={kind,label:label(kind),value,reason};
    if(!reason&&value!=null){
      try{
        if(!Number.isSafeInteger(value.stamp)||value.stamp<0||value.stamp===Number.MAX_SAFE_INTEGER||value.doc?.epoch==='sample')throw Error();
        const doc=Book.validate(value.doc);
        const calc=Book.calc(doc);
        item.doc=doc;item.total=calc.total;item.count=doc.entries.length;item.last=calc.rows.at(-1)?.at||'无流水';
      }catch{item.reason='格式或关联异常，已保留原数据。';}
    }
    return item;
  }
  function open(){
    return new Promise((resolve,reject)=>{
      let request,done=false;
      const finish=(ok,val)=>{if(done)return;done=true;clearTimeout(timer);(ok?resolve:reject)(val);};
      const timer=setTimeout(()=>finish(false,Error('主存储打开超时。请关闭旧页面后重试。')),8000);
      try{request=indexedDB.open(ns,1);}catch(e){finish(false,e);return;}
      request.onblocked=()=>finish(false,Error(blocked));
      request.onupgradeneeded=()=>{
        if(done){request.transaction.abort();return;}
        if(!request.result.objectStoreNames.contains('books'))request.result.createObjectStore('books');
      };
      request.onerror=()=>finish(false,request.error);
      request.onsuccess=()=>{
        if(done){request.result.close();return;}
        const result=request.result;
        result.onversionchange=()=>{result.close();freeze('存储版本已变化，请关闭本页并重新打开。');};
        result.onclose=()=>freeze('与存储的连接已断开，请重新打开。');
        finish(true,result);
      };
    });
  }
  function freeze(message){
    warning=message;
    if(cache)notify();
  }
  function get(keys){
    return new Promise((resolve,reject)=>{
      const t=db.transaction('books','readonly'), table=t.objectStore('books');
      const reads=keys.map(k=>table.get(k));
      t.oncomplete=()=>resolve(reads.map(r=>r.result));
      t.onabort=()=>reject(err(t.error)||Error('主存储读取失败。'));
    });
  }
  function local(){
    try{
      const raw=localStorage.getItem(localKey);
      if(raw===null)return {raw,item:inspect('local',null)};
      try{
        const value=JSON.parse(raw);
        if(value===null)throw Error();
        return {raw,item:inspect('local',value)};
      }catch{return {raw,item:inspect('local',null,'本地副本损坏，已保留原文。')};}
    }catch{return {raw:null,item:inspect('local',null,'浏览器不允许读取 localStorage。')};}
  }
  function decide(main,other,pointer){
    const issue=main.reason||other.reason;
    if(issue)return {source:main.doc?'db':other.doc?'local':'',warning:issue+' 当前仅可查看和导出。'};
    if(pointer&&(!['db','local'].includes(pointer.source)||typeof pointer.peer!=='string'||typeof pointer.id!=='string'))
      return {source:main.doc?'db':other.doc?'local':'',warning:'上次的存储选择异常，当前只可查看和导出。'};
    if(!main.doc&&!other.doc)return pointer?{warning:'曾使用的账本暂不可读，请核对浏览器和文件地址。'}:{source:'db'};
    if(pointer&&['db','local'].includes(pointer.source)){
      const current=pointer.source==='local'?other:main,peer=pointer.source==='local'?main:other;
      if(current.doc&&peer.identity!=null&&pointer.peer===peer.identity)return {source:pointer.source};
      if(!current.doc)return {source:peer.doc?peer.kind:'',warning:'上次使用的账本未找到。请先备份可读副本。'};
    }
    if(!main.doc)return {source:'local'};
    if(!other.doc||Book.equal(main.doc,other.doc))return {source:'db'};
    return {conflict:true};
  }
  function activate(source){
    active=source;
    cache=slots[source].value||{doc:Book.blank(),stamp:0};
    return cache.doc;
  }
  async function scan(){
    let main,ptr;
    try{
      if(!db)db=await open();
      [main,ptr]=await get([key,'active']);
      main=inspect('db',main,main===null?'主存储内容异常。':'');
    }catch(e){
      main=inspect('db',null,e.message===blocked?blocked:'主存储暂不可读，请核对浏览器权限并关闭其他账本页。');
    }
    const other=local();
    await identify(main,other.item.doc);
    await identify(other.item,main.doc);
    return {items:{db:main,local:other.item},raw:other.raw,ptr:ptr||null,decision:decide(main,other.item,ptr)};
  }
  function remember(s){slots=s.items;choice=s.ptr;localSeen=s.raw;warning=s.decision.warning||'';}
  function peer(kind){return kind==='db'?'local':'db';}
  async function boot(fn){
    notify=fn;
    const initial=await scan();
    remember(initial);
    watch();
    if(!initial.decision.source)throw Error(warning||'发现两份不同的账本。请先分别导出，再明确选择。');
    activate(initial.decision.source);
  }
  function watch(){
    const refresh=()=>schedule(async()=>{
      if(!cache||warning)return;
      const s=await scan(),o=s.decision;
      if(o.warning||active!==o.source||!s.items[active].doc&&slots[active].doc){
        freeze(o.warning||stale);return;
      }
      const latest=s.items[active].value;
      if(latest&&latest.stamp<cache.stamp){freeze(stale);return;}
      if(stampOf(latest)===stampOf(slots[active].value)&&!Book.equal(latest,slots[active].value)){
        freeze('已检测到同一版本的账本内容变化，请重新打开核对。');return;
      }
      const changed=stampOf(latest)!==stampOf(slots[active].value)||choice?.id!==s.ptr?.id;
      remember(s);
      if(changed){activate(o.source);notify();}
    }).catch(()=>freeze(stale));
    try{
      channel=new BroadcastChannel(ns);
      channel.onmessage=e=>{
        if(e.data?.key===key)refresh();
        if(e.data?.probe)channel.postMessage({present:e.data.probe});
      };
    }catch{}
    addEventListener('storage',e=>{if(e.key===localKey||e.key===null)refresh();});
    addEventListener('pageshow',refresh);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
  }
  async function onlyPage(){
    if(!channel)throw Error('此环境不支持检查其他账本页面。请先导出，再用支持多标签页通信的浏览器恢复。');
    const id=Book.id();let others=false;
    const reply=e=>{if(e.data?.present===id)others=true;};
    channel.addEventListener('message',reply);
    try{channel.postMessage({probe:id});await new Promise(ok=>setTimeout(ok,200));}
    finally{channel.removeEventListener('message',reply);}
    if(others)throw Error('请先关闭其他账本页面，避免迁移或恢复时继续写账。');
  }
  function transaction(action){
    return new Promise((resolve,reject)=>{
      const t=db.transaction('books','readwrite'),table=t.objectStore('books');
      let failure;
      const abort=e=>{failure=e;try{t.abort();}catch{}};
      const guard=fn=>()=>{try{fn();}catch(e){abort(e);}};
      const current=table.get(key),ptr=table.get('active');
      function check(){
        if(warning||!Book.equal(current.result,slots.db.value)||
           !Book.equal(ptr.result??null,choice)||localStorage.getItem(localKey)!==localSeen)throw Error(stale);
      }
      ptr.onsuccess=guard(()=>{check();action(table,guard,check);});
      t.oncomplete=()=>resolve();
      t.onabort=()=>reject(err(failure||t.error)||Error('未能保存账本，原数据已保留。'));
    });
  }
  function announce(){
    try{channel?.postMessage({key,stamp:cache.stamp,source:active});}catch{}
  }
  function selection(source,id=Book.id()){
    // With no digest support a fresh choice is required on next open.
    return {id,source,peer:slots[peer(source)].identity??'unverified'};
  }
  function choose(source){
    return schedule(async()=>{
      if(!db||warning||!slots[source]?.doc||!slots[peer(source)]?.doc)throw Error(stale);
      const next=selection(source);
      await transaction(table=>table.put(next,'active'));
      choice=next;activate(source);announce();
    });
  }
  function save(doc,stamp,seen=version()){
    return schedule(async()=>{
      locked();
      if(stamp!==cache.stamp||seen!==version())throw Error(stale);
      Book.validate(doc);
      const next={stamp:stamp+1,doc,token:Book.id()};
      if(!Number.isSafeInteger(next.stamp)||next.stamp>=Number.MAX_SAFE_INTEGER)throw Error('版本号已达上限，请备份。');
      const localMode=active==='local';
      const raw=localMode?JSON.stringify(next):null;
      const mark=selection(active,choice?.id);
      const nextSlot=inspect(active,next);
      await identify(nextSlot,slots[peer(active)].doc);
      let wroteLocal=false;
      try{
        await transaction(table=>{
          // The DB lock serializes cooperating tabs. A localStorage write itself
          // cannot be rolled back if the enclosing DB transaction aborts.
          if(!Book.equal(mark,choice))table.put(mark,'active');
          if(localMode){localStorage.setItem(localKey,raw);wroteLocal=true;}
          else table.put(next,key);
        });
      }catch(e){
        if(!wroteLocal)throw e;
        const actual=local();
        if(!actual.item.reason&&actual.raw===localSeen)throw e;
        if(actual.raw!==raw){
          freeze('无法确认本地副本是否写入，请先导出并重开核对，避免重复记账。');
          throw Error(warning);
        }
        cache=next;localSeen=raw;slots.local=nextSlot;announce();
        freeze('内容已写入本地副本，但存储确认中断。请先导出，重新打开核对，切勿重复记账。');
        return;
      }
      if(localMode)localSeen=raw;
      choice=mark;
      cache=next;slots[active]=nextSlot;announce();
    });
  }
  async function reserve(bytes){
    if(!navigator.storage?.estimate)return;
    let info;
    try{info=await navigator.storage.estimate();}catch{return;}
    if(Number.isFinite(info?.quota)&&Number.isFinite(info.usage)&&info.quota-info.usage<bytes)
      throw Error('可用空间不足以暂存、核对并保留原账。请先导出完整备份并释放空间。');
  }
  function replace(doc,seen,mode='restore'){
    return schedule(async()=>{
      locked();
      if(seen!==version())throw Error(stale);
      if(active==='local'&&mode!=='migrate')throw Error('请先在本机存储中迁移到主存储。');
      if(mode==='migrate'&&(active!=='local'||!Book.equal(doc,cache.doc)))throw Error(stale);
      Book.validate(doc);
      Book.checkHistory(doc);
      if(doc.epoch==='sample')throw Error('示例账本不能写入真实数据。');
      await onlyPage();
      const next={doc:{...doc,epoch:Book.id()},token:Book.id(),stamp:(slots.db.value?.stamp||0)+1};
      if(!Number.isSafeInteger(next.stamp)||next.stamp>=Number.MAX_SAFE_INTEGER)throw Error(stale);
      const pointer=selection('db');
      const original=slots.db.value;
      await reserve(new Blob([JSON.stringify(next)]).size*2+(original?new Blob([JSON.stringify(original)]).size:0));
      const nextSlot=inspect('db',next);
      await identify(nextSlot,slots.local.doc);
      await transaction((table,guard,check)=>{
        table.put(next,'pending');
        const test=table.get('pending');
        test.onsuccess=guard(()=>{
          const read=test.result;
          Book.validate(read.doc);
          if(!Book.equal(read,next))throw Error('暂存账本未通过逐项比对，已取消。');
          check();
          if(mode==='clear')table.delete('before-replace');else if(original)table.put(original,'before-replace');
          table.put(read,key);table.put(pointer,'active');table.delete('pending');
        });
      });
      choice=pointer;active='db';cache=next;slots.db=nextSlot;announce();
    });
  }
  async function previous(){
    if(!db)throw Error('主存储暂不可读。');
    const [v]=await get(['before-replace']);
    if(!v?.doc)throw Error('目前没有可用的恢复前快照。');
    return Book.validate(v.doc);
  }
  return {boot,save,replace,choose,previous,pref,getPref,decide,
    get sources(){return Object.values(slots);},
    get version(){return version();},
    get fresh(){return !!cache&&!slots.db?.value&&!slots.local?.value&&!warning;},
    get state(){return {stamp:cache?.stamp||0,legacy:active==='local',source:active,warning,readOnly:!!warning};},
    get doc(){return cache?.doc;}};
})();

const Backups=(()=>{
  'use strict';
  const maxBytes=128*1024*1024;
  function make(doc){
    if(doc?.epoch==='sample')throw Error('示例账本不能作为真实备份。');
    Book.validate(doc);
    const envelope={name:'多账户记账本',schema:1,created:Book.time(),book:doc};
    let text=JSON.stringify(envelope),size=new Blob([text]).size;
    // Restore always assigns a fresh epoch. A longer generated epoch must not
    // turn an otherwise restorable backup into an oversized rescue copy.
    // Only the portable copy can use this short schema-1 marker. Live epoch,
    // concurrency tokens, list contents and the byte ceiling stay unchanged.
    if(size>maxBytes&&size-doc.epoch.length+1<=maxBytes){
      text=JSON.stringify({...envelope,book:{...doc,epoch:'b'}});
      size=new Blob([text]).size;
    }
    let reason=size>maxBytes?'当前备份超过 128 MiB。':'';
    try{Book.checkHistory(doc);}catch(e){reason=e.message;}
    return {text,size,rescue:!!reason,reason};
  }
  async function read(file){
    if(!file||!file.size)throw Error('请选择非空备份文件。');
    if(file.size>maxBytes)throw Error('单份备份最多恢复 128 MiB，请保留原文件并使用原账本分批核对。');
    let obj;
    try{obj=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer()));}
    catch{throw Error('文件损坏或不是有效的 UTF-8 JSON，未改动原账。');}
    if(obj?.schema!==1||obj.name!=='多账户记账本'||!Book.validTime(obj.created)||!obj.book||obj.book.epoch==='sample')
      throw Error('请选择本应用导出的完整备份，示例或未知版本不可恢复。');
    Book.validate(obj.book);
    Book.checkHistory(obj.book);
    return obj;
  }
  return {make,read,maxBytes};
})();
