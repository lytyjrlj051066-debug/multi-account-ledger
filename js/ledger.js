/* Integer-cent accounting. All wall times are China Standard Time. */
const Book = (() => {
  'use strict';
  const types = ['expense','income','transfer','refund','value'];
  const kinds = ['alipay','wechat','bank','stock','cash','other'];
  const lists = ['accounts','entries','budgets','checks','batches','ignored','rules','reviews'];
  const max = 9999999999999;
  const id = () => {
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    return 'r' + Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
  };
  const clone = a=>JSON.parse(JSON.stringify(a));
  const time = (t=Date.now())=> new Date(t+8*3600000).toISOString().slice(0,19).replace('T',' ');
  const today = ()=>time().slice(0,10);
  const dayShift = (d,i)=> new Date(Date.parse(d+'T00:00:00Z')+i*86400000).toISOString().slice(0,10);
  const mdays = m => new Date(Date.UTC(+m.slice(0,4), +m.slice(5),0)).getUTCDate();
  const monthShift = (m,i)=>new Date(Date.UTC(+m.slice(0,4),+m.slice(5)-1+i,1)).toISOString().slice(0,7);
  const validDay = d=>typeof d==='string' && /^(19|20|21)\d\d-\d\d-\d\d$/.test(d) && isFinite(Date.parse(d+'T00:00:00Z')) && dayShift(d,0)===d;
  const validTime = t => typeof t==='string' && validDay(t.slice(0,10)) && /^.{10} ([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(t);
  function requireOk(ok,msg){if(!ok) throw Error(msg);}
  function cents(x){
    let s = String(x??'').trim().replace(/^[￥¥]/,'').replace(/。/g,'.');
    if (/^[-+]?\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(s)) s=s.replaceAll(',','');
    requireOk(/^[-+]?(?:\d{1,11}(?:\.\d{0,2})?|\.\d{1,2})$/.test(s),'请填写有效金额，最多保留两位小数。');
    const [a,b='']=s.replace(/^[+-]/,'').split('.');
    const value=(Number(a)*100+Number(b.padEnd(2,'0')))*(s.startsWith('-')?-1:1);
    requireOk(Number.isSafeInteger(value)&&Math.abs(value)<=max,'金额超出支持范围。');
    return value;
  }
  const decimal = n=>(n/100).toFixed(2);
  function blank(){
    return {format:1,epoch:'default',accounts:[['ali','支付宝余额','alipay'],['wx','微信零钱','wechat'],['card','银行卡','bank'],['stock','证券账户','stock']].map(([id,name,kind])=>({id,name,kind,opening:0,start:''})),
      entries:[],budgets:[],checks:[],batches:[],ignored:[],rules:[],reviews:[]};
  }
  const keyok = k=>typeof k==='string' && /^[a-z0-9][a-zA-Z0-9_-]{0,79}$/.test(k)&& !['constructor','prototype','toString','valueOf','hasOwnProperty'].includes(k);
  const txt=(s,n)=>typeof s==='string'&&s.length<=n;
  const cash=n=>Number.isSafeInteger(n)&&Math.abs(n)<=max;
  const check=(s,what)=>requireOk(s,'账本格式有误，请检查'+what+'。');
  const order = (a,b)=>(a.at<b.at?-1:a.at>b.at?1:0)||((a.order||0)-(b.order||0))||(a.id<b.id?-1:a.id>b.id?1:0);
  const get=(list,key)=>list.find(e=>e.id===key);
  const profileOf=e=>e.profile||'本人';
  const sameProfile=(a,b)=>a.source===b.source&&profileOf(a)===profileOf(b);
  const displayNumber=e=>e.tradeNo||e.number||e.orderNo||'';
  const originalNumber=e=>e.orderNo||e.tradeNo||e.number||'';
  // v1.0 used one ambiguous "number" for both order and refund identifiers.
  // Keep its namespace intact. New rows store the two meanings separately.
  function externalKeys(e){
    if(!e.source)return [];
    const key=(value,kind)=>JSON.stringify([e.source,profileOf(e),value,kind]);
    const keys=[];
    if(e.type==='refund'&&e.refundEvent===1){
      if(e.refundNo)keys.push(key(e.refundNo,'refund-id'));
    }else if(e.number)keys.push(key(e.number,e.type==='refund'?'refund':'main'));
    // A corrected row must still match even if the parser inferred a different type.
    for(const row of e.importRows||[])keys.push(key(row,'file-row'));
    return keys;
  }
  const external=e=>(e.number||e.refundEvent)?externalKeys(e)[0]||'':'';
  function sameBill(a,b){
    if(a.amount!==b.amount||(a.status||'')!==(b.status||'')||a.type!==b.type||
      (a.account&&b.account&&a.account!==b.account))return false;
    if(b.type!=='refund')return true;
    return sameProfile(a,b)&&a.at===b.at&&['merchant','method'].every(k=>(a[k]||'')===(b[k]||''))&&
      ['orderNo','tradeNo','refundNo'].every(k=>!b[k]||a[k]===b[k]);
  }
  function canRefund(expense,refund){
    if(!expense||expense.type!=='expense'||expense.at>refund.at)return false;
    if(!expense.source||!refund.source)return true;
    if(!sameProfile(expense,refund))return false;
    return !refund.orderNo||!expense.number||refund.orderNo===expense.number;
  }
  function suggestOrigin(d,refund){
    const order=refund.orderNo||refund.tradeNo;
    if(!order||!refund.source)return '';
    const matching=d.entries.filter(r=>r.number===order&&sameProfile(r,refund)&&canRefund(r,refund));
    return matching.length===1?matching[0].id:'';
  }
  function checkEvent(r){
    if(r.refundEvent!==undefined||r.importRows!==undefined){
      check(Array.isArray(r.importRows)&&r.importRows.length<=50000&&r.importRows.every(n=>typeof n==='string'&&/^[0-9a-f]{64}\.[1-9]\d{0,5}$/.test(n)),'账单文件与行号');
    }
    if(r.refundEvent===undefined)return;
    check(r.refundEvent===1&&r.type==='refund'&&txt(r.source,32)&&r.source&&txt(r.profile,32)&&r.profile,'退款来源');
    for(const k of ['orderNo','tradeNo','refundNo'])check(txt(r[k],120),'退款单号');
    check(!r.number&&(!r.refundNo||r.refundNo!==r.orderNo)&&(r.legacyNumber===undefined||txt(r.legacyNumber,120)),'独立退款号');
  }
  function validate(d) {
    check(d?.format===1&&keyok(d.epoch),'备份版本');
    for(const k of lists){
      check(Array.isArray(d[k])&&d[k].length<=50000,k);
      let ids=new Set();
      for(const a of d[k]){
        check(a&&keyok(a.id)&&!ids.has(a.id),k+' 的编号');
        ids.add(a.id);
      }
    }
    const names=new Set(), accounts=new Map(), rows=new Map(), returns=new Map(), numbers=new Set();
    for(const a of d.accounts){
      check(txt(a.name,28)&&a.name.trim()&&!names.has(a.name.trim())&&kinds.includes(a.kind)&&cash(a.opening),'账户名称、类型或期初金额，名称不能重复');
      check(!a.start||(validTime(a.start)&&a.start.slice(0,10)<=today()),'账户起算日期');
      if(a.archived!==undefined)check(typeof a.archived==='boolean','账户启用状态');
      if(a.kind==='stock') requireOk(a.opening>=0,'证券期初总资产不能为负。');
      names.add(a.name.trim());accounts.set(a.id,a);
    }
    requireOk(d.accounts.length>0&&d.accounts.some(a=>!a.archived),'请保留至少一个可用账户。');
    for(const r of d.entries){
      check(types.includes(r.type)&&validTime(r.at)&&r.at.slice(0,10)<=today(),'交易类型或日期，不能记入未来日期');
      check(cash(r.amount)&&r.amount>=(r.type==='value'?0:1),'交易金额');
      check(!r.order||(Number.isSafeInteger(r.order)&&r.order>=0),'记录顺序');
      for(const [field,n] of [['category',24],['note',240],['channel',28],['merchant',100],['profile',32],['status',80],['number',120],['source',32],['method',90]]){
        check(r[field]===undefined||txt(r[field],n),field+' 字段长度');
      }
      if(['expense','income'].includes(r.type))check(r.category?.trim(),'收支分类');
      const a=accounts.get(r.account);
      requireOk(a,'请为每笔交易指定有效账户。');
      requireOk(!a.start||r.at>=a.start,a.name+' 在 '+r.at.slice(0,16)+' 尚未起算，请核对期初时间。');
      if(r.type!=='transfer')check(!r.to,'收支的转入账户');
      if(r.type!=='refund')check(!r.ref,'退款的原记录');
      if(r.type==='transfer'){
        const b=accounts.get(r.to);
        requireOk(b&&a.id!==b.id,'转账需要两个不同的账户。');
        requireOk(!b.start||r.at>=b.start,'转入账户在交易时尚未起算。');
        check(cash(r.fee??0)&&(r.fee??0)>=0,'转账手续费');
      }else check(!r.fee,'非转账手续费');
      if(r.type==='value') requireOk(a.kind==='stock','只有证券账户可以更新估值。');
      if(r.type==='refund')returns.set(r.ref,(returns.get(r.ref)||0)+r.amount);
      checkEvent(r);
      for(const ex of externalKeys(r)){
        requireOk(!numbers.has(ex),'同一平台账号的交易单号或退款事件已存在，请先核对。');numbers.add(ex);
      }
      rows.set(r.id,r);
    }
    for(const r of rows.values())if(r.type==='refund'){
      const e=rows.get(r.ref);
      requireOk(e?.type==='expense','这笔消费有关联退款，请先核对退款记录。');
      requireOk(e.at<=r.at,'到账时间不能早于原消费。');
      if(r.refundEvent===1)requireOk(canRefund(e,r),'退款与原消费的平台、账号或原订单号不一致。');
      requireOk(returns.get(r.ref)<=e.amount,'累计退款不能超过原消费。');
    }
    for(const b of d.budgets)check(validDay(b.id+'-01')&&cash(b.amount)&&b.amount>=0,'月预算');
    for(const c of d.checks)check(accounts.has(c.account)&&cash(c.amount)&&validTime(c.at)&&c.at.slice(0,10)<=today(),'对账时间与金额');
    for(const x of d.reviews)check(validDay(x.id)&&x.id<=today(),'核对日期');
    for(const b of d.batches){
      check(txt(b.label,108)&&validTime(b.at)&&Number.isSafeInteger(b.count)&&Array.isArray(b.undo)&&b.undo.every(x=>x&&keyok(x.id)&&['entries','ignored','rules'].includes(x.list)&&x.after?.id===x.id&&(!x.before||x.before.id===x.id)),'导入历史');
      if(b.decisions!==undefined)check(Array.isArray(b.decisions)&&b.decisions.length<=55000&&b.decisions.every(it=>
        it&&Number.isSafeInteger(it.row)&&it.row>0&&['add','join','replace','skip'].includes(it.action)&&
        (it.action==='skip'||keyok(it.entry))),'导入选择');
      for(const key of ['added','updated','skipped'])check(Number.isSafeInteger(b[key])&&b[key]>=0,'导入笔数');
    }
    for(const i of d.ignored)check(txt(i.key,700),'删除或忽略的记录');
    for(const r of d.rules){
      let parts;try{parts=JSON.parse(r.key);}catch{}
      check(txt(r.key,360)&&Array.isArray(parts)&&parts.length===3&&parts.every(s=>txt(s,120))&&accounts.has(r.account),'支付方式对应关系');
    }
    const gross=d.accounts.reduce((n,a)=>n+Math.abs(a.opening),0)+d.entries.reduce((n,r)=>n+r.amount+(r.fee||0),0);
    requireOk(Number.isSafeInteger(gross)&&gross<Number.MAX_SAFE_INTEGER/4,'累计金额过大，无法精确计算。');
    return d;
  }

  // Historic rows can refer to accounts or expenses deleted later. Validate their
  // structure here and validate all live references again before applying undo.
  function checkHistory(d) {
    for(const batch of d.batches){
      check(batch.count>=0,'批次笔数');
      for(const op of batch.undo){
        for(const r of [op.after,op.before]){
          if(r==null)continue;
          check(r&&r.id===op.id,'撤销编号');
          if(op.list==='entries'){
            check(types.includes(r.type)&&validTime(r.at)&&keyok(r.account)&&cash(r.amount)&&
              r.amount>=(r.type==='value'?0:1),'撤销流水的类型、账户、时间和金额');
            if(r.type==='transfer')check(keyok(r.to)&&r.to!==r.account&&cash(r.fee??0)&&(r.fee??0)>=0,'撤销转账');
            if(r.type==='refund')check(keyok(r.ref),'撤销退款');
            checkEvent(r);
          }else if(op.list==='rules'){
            let key;try{key=JSON.parse(r.key);}catch{}
            check(keyok(r.account)&&Array.isArray(key)&&key.length===3&&key.every(v=>txt(v,120)),'撤销规则');
          }else check(txt(r.key,700),'撤销忽略记录');
        }
      }
    }
  }

  function calc(d,until='9999') {
    const balances=Object.fromEntries(d.accounts.map(a=>[a.id,!a.start||a.start<=until?a.opening:0]));
    const raw=d.entries.filter(r=>r.at<=until).sort(order);
    const by=new Map(raw.map(r=>[r.id,r])), lastValue={}, paidBack={}, rows=[];
    for(const r of raw){
      let delta=0, change=0, category=r.category||'';
      switch(r.type){
        case 'income':change=r.amount;break;
        case 'expense':change=-r.amount;break;
        case 'transfer':change=-r.amount-(r.fee||0);balances[r.to]+=r.amount;category='账户转账';break;
        case 'value':delta=change=r.amount-balances[r.account];category='证券估值';break;
        case 'refund':change=r.amount;category=by.get(r.ref)?.category||'其他';paidBack[r.ref]=(paidBack[r.ref]||0)+r.amount;break;
      }
      const since=r.type==='value'?(lastValue[r.account]?.at||get(d.accounts,r.account)?.start||''):'';
      const row={...r,delta,change,category,since};
      balances[r.account]+=change;
      rows.push(row);
      if(r.type==='value')lastValue[r.account]=row;
    }
    return {balances,total:Object.values(balances).reduce((a,b)=>a+b,0),rows,paidBack,lastValue};
  }
  function summary(rows) {
    let expense=0,refund=0,income=0,profit=0,transfer=0,fee=0;
    const cats=new Map();
    for(const r of rows){
      let k=r.category, v=0;
      if(r.type==='income')income+=r.amount;
      if(r.type==='value')profit+=r.delta;
      if(r.type==='transfer'){transfer+=r.amount;fee+=r.fee||0;v=r.fee||0;k='手续费';expense+=v;}
      if(r.type==='expense'){expense+=r.amount;v=r.amount;}
      if(r.type==='refund'){refund+=r.amount;v=-r.amount;}
      if(v)cats.set(k,(cats.get(k)||0)+v);
    }
    return {expense,income,refund,profit,net:expense-refund,surplus:income-expense+refund,fee,transfer,cats:[...cats].filter(a=>a[1]).sort((a,b)=>b[1]-a[1])};
  }
  function estimate(d,all,m,clock=today()) {
    let profit=0,across=0,gaps=[],stale=[],last=[];
    const end=m<clock.slice(0,7)?m+'-'+mdays(m):clock;
    for(const a of d.accounts.filter(a=>a.kind==='stock'&&(!a.start||a.start.slice(0,7)<=m))){
      let prev=a.start||'', balance=a.opening, used=false, lastDate='',firstEvent='';
      for(const r of all){
        if(r.at.slice(0,7)>m) break;
        if(r.account!==a.id&&r.to!==a.id)continue;
        used=true;firstEvent=firstEvent||r.at.slice(0,7);
        if(r.type==='value'){
          if(r.at.startsWith(m)){
            const priorClose=prev && prev.slice(0,10)===dayShift(m+'-01',-1);
            if((prev&&prev.startsWith(m))||priorClose||(!prev&&firstEvent===m&&balance===0&&r.at!==all.find(x=>x.account===a.id||x.to===a.id)?.at))profit+=r.delta;
            else {across+=r.delta;gaps.push(a.name);}
          }
          prev=r.at; lastDate=r.at.slice(0,10);
        }
      }
      if((used||balance)&&(!a.archived||balance)){
        if(lastDate!==end)stale.push(a.name);
        if(lastDate)last.push(lastDate);
      }
    }
    return {profit,across,gaps,stale,last};
  }
  function budget(d,rows,m,date=today()){
    const rule=d.budgets.filter(b=>b.id<=m).sort((x,y)=>y.id.localeCompare(x.id))[0];
    const amount=rule?.amount||0, cur=m===date.slice(0,7), days=mdays(m);
    const month=summary(rows.filter(r=>r.at.startsWith(m)));
    const now=cur?summary(rows.filter(r=>r.at.startsWith(date))).net:0;
    const left=amount-month.net;
    const after=cur?days-Number(date.slice(-2)):0;
    const quota=Math.max(0,Math.floor((left+now)/(after+1)));
    // A refund first covers any overspending carried into today.
    const remaining=Math.min(quota-now,Math.max(0,left));
    return {month,amount,left,cur,after,now,quota,remaining,per:after?Math.max(0,Math.floor(left/after)):null,from:rule?.id};
  }
  function near(a,b) {
    const same=a.amount===b.amount&&a.type===b.type;
    if(!same||a.type==='value'||a.type==='transfer')return false;
    if(a.source&&b.source&&!sameProfile(a,b))return false;
    if(a.type==='refund'&&a.source&&b.source){
      if(a.refundNo&&b.refundNo)return a.refundNo===b.refundNo;
      const left=originalNumber(a),right=originalNumber(b);
      if(left&&right&&left===right)return true;
      if(a.number===b.refundNo&&a.number||b.number===a.refundNo&&b.number)return true;
      if(a.orderNo&&b.orderNo&&a.orderNo!==b.orderNo)return false;
      const sameDay=a.at.slice(0,10)===b.at.slice(0,10);
      return a.at===b.at||!!(sameDay&&a.merchant&&a.merchant===b.merchant);
    }
    const exA=external(a),exB=external(b);
    if(exA&&exB&&a.source===b.source&&a.profile===b.profile)return exA===exB;
    const diff=Math.abs(Date.parse(a.at.replace(' ','T')+'Z')-Date.parse(b.at.replace(' ','T')+'Z'));
    return diff<=300000 || (a.at.slice(0,10)===b.at.slice(0,10)&&a.account===b.account&&(!exA||!exB));
  }
  function equal(a,b){
    if(a===b)return true;
    if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;
    if(Array.isArray(a)!==Array.isArray(b))return false;
    const keys=Object.keys(a);
    return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&equal(a[k],b[k]));
  }
  function put(list,val,key=val?.id) {
    const i=list.findIndex(x=>x.id===key);
    if(val==null){if(i!==-1)list.splice(i,1);}
    else if(i===-1)list.push(val);else list[i]=val;
  }
  function uncheck(d,changedRows=[],accounts=[]){
    const cutoffs=new Map();
    for(const acc of accounts)cutoffs.set(acc,'');
    for(const r of changedRows){
      for(const a of [r.account,r.to].filter(Boolean)) if(!cutoffs.has(a)||cutoffs.get(a)>r.at)cutoffs.set(a,r.at);
    }
    d.checks=d.checks.filter(c=>!cutoffs.has(c.account)||c.at<cutoffs.get(c.account));
    const days=new Set(changedRows.map(r=>r.at.slice(0,10)));
    d.reviews=d.reviews.filter(c=>!days.has(c.id));
  }
  function remember(d,r) {
    for(const key of externalKeys(r))if(!d.ignored.some(x=>x.key===key))d.ignored.push({id:id(),key});
  }
  function rollback(d,batch,force=false) {
    const undo=[...batch.undo].reverse(), dirty=[],changed=[];
    const pending={entries:d.entries.slice(),rules:d.rules.slice(),ignored:d.ignored.slice()};
    for(const op of undo){
      const row=get(pending[op.list],op.id);
      if(!equal(row,op.after)){dirty.push(op); if(!force)continue;}
      if(op.list==='entries')changed.push(...[row,op.before].filter(Boolean));
      put(pending[op.list],op.before||null,op.id);
    }
    if(dirty.length&&!force)return dirty.length;
    Object.assign(d,pending);
    uncheck(d,changed);put(d.batches,null,batch.id);
    return 0;
  }
  return {id,clone,time,today,dayShift,mdays,monthShift,validDay,validTime,cents,decimal,blank,validate,checkHistory,order,get,put,calc,summary,estimate,budget,external,externalKeys,displayNumber,canRefund,suggestOrigin,sameProfile,sameBill,near,equal,uncheck,remember,rollback,lists,types,kinds};
})();
