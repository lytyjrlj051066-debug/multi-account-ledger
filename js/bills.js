/* File parsing stays in this browser. No uploads or external spreadsheet runtime. */
const Bills=(()=>{
  'use strict';
  const clean=v=>String(v??'').replace(/^\ufeff/,'').trim();
  const fail=msg=>{throw Error(msg);};
  const truncate=(s,n)=>s.length>n?s.slice(0,n-1)+'…':s;
  function csv(input,sep=','){
    const rows=[];let row=[],field='',q=false;
    for(let j=0;j<input.length;j++){
      let ch=input[j];
      if(q){
        if(ch==='"'&&input[j+1]==='"'){field+='"';j++;}
        else if(ch==='"')q=false;
        else field+=ch;
      }else if(ch==='"'&&!field.trim())q=true;
      else if(ch===sep){row.push(clean(field));field='';}
      else if(ch==='\r'||ch==='\n'){
        if(ch==='\r'&&input[j+1]==='\n')j++;
        row.push(clean(field));rows.push(row);row=[];field='';
      }else field+=ch;
      if(row.length>300||rows.length>55000||field.length>100000)fail('表格内容过大，请按月分批导出。');
    }
    if(q)fail('CSV 引号不完整，请使用平台导出的原文件。');
    if(field||row.length)rows.push([...row,clean(field)]);
    return rows;
  }
  function decode(buf){
    if(buf[0]===255&&buf[1]===254)return new TextDecoder('utf-16le').decode(buf);
    try{return new TextDecoder('utf-8',{fatal:true}).decode(buf);}
    catch{return new TextDecoder('gb18030').decode(buf);}
  }
  function sheetTime(s,mode1904){
    const n=Number(s);
    if(!Number.isFinite(n)||n<10000||n>109000)return s;
    return new Date(Math.round((n-(mode1904?24107:25569))*86400)*1000).toISOString().slice(0,19).replace('T',' ');
  }
  async function xlsx(bytes){
    const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    const u16=i=>v.getUint16(i,true),u32=i=>v.getUint32(i,true);
    let offset=bytes.length-22;
    while(offset>=Math.max(0,bytes.length-65558)&&u32(offset)!==0x06054b50)offset--;
    if(offset<0||offset<bytes.length-65558)fail('工作簿不完整，请确认文件已解压且未加密。');
    let pos=u32(offset+16),count=u16(offset+10),entries=new Map(),total=0;
    if(count>1500)fail('工作簿内文件过多。');
    for(let i=0;i<count;i++){
      if(u32(pos)!==0x02014b50||u16(pos+8)&1)fail('请先解压并解除工作簿密码。');
      const len=u16(pos+28),local=u32(pos+42);
      const name=new TextDecoder().decode(bytes.slice(pos+46,pos+46+len));
      entries.set(name,{local,method:u16(pos+10),size:u32(pos+20),plain:u32(pos+24)});
      pos+=46+len+u16(pos+30)+u16(pos+32);
    }
    async function xml(n){
      const {local,method,size,plain}=entries.get(n);
      if(plain>33554432||total+plain>50331648||u32(local)!==0x04034b50)fail('工作表过大或已损坏，请按月拆分。');
      const start=local+30+u16(local+26)+u16(local+28);
      let content=bytes.subarray(start,start+size);
      if(method===8){
        let reader;
        try{reader=new Blob([content]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();}
        catch{fail('此浏览器不能解压 XLSX，请换用较新的浏览器或导出 CSV。');}
        let n=0,buf=new Uint8Array(plain);
        while(true){
          const {done,value}=await reader.read(); if(done)break;
          n+=value.length;if(n>plain){await reader.cancel();fail('工作簿大小异常。');}buf.set(value,n-value.length);
        }
        content=buf.subarray(0,n);
      }else if(method!==0)fail('不支持此工作簿的压缩方式。');
      total+=content.length;
      if(content.length!==plain)fail('工作簿不完整。');
      const source=new TextDecoder().decode(content);
      if(/<!DOCTYPE|<!ENTITY/i.test(source))fail('工作簿含不受支持的外部内容。');
      const doc=new DOMParser().parseFromString(source,'application/xml');
      if(doc.querySelector('parsererror'))fail('工作簿结构异常。');
      return doc;
    }
    const all=(node,n)=>Array.from(node.getElementsByTagNameNS('*',n));
    const flat=node=>all(node,'t').map(t=>t.textContent).join('');
    const strs=entries.has('xl/sharedStrings.xml')?all(await xml('xl/sharedStrings.xml'),'si').map(flat):[];
    const mode1904=entries.has('xl/workbook.xml')&&/^(1|true)$/.test(all(await xml('xl/workbook.xml'),'workbookPr')[0]?.getAttribute('date1904'));
    const sheets=[...entries.keys()].filter(x=>/^xl\/worksheets\/sheet\d+\.xml$/.test(x)).sort();
    for(const n of sheets.slice(0,12)){
      const sheet=await xml(n),rows=[];
      for(const rr of all(sheet,'row')){
        let row=[];
        for(const cell of all(rr,'c')){
          const type=cell.getAttribute('t'),letter=(cell.getAttribute('r')||'').replace(/[0-9]/g,'');
          let pos=0;for(const ch of letter)pos=pos*26+ch.charCodeAt(0)-64;
          const k=letter?pos-1:row.length;if(k<0||k>150)continue;
          let value=all(cell,'v')[0]?.textContent||'';
          if(type==='s')value=strs[Number(value)]||'';
          else if(type==='inlineStr')value=flat(cell);
          else if(all(cell,'f').length)value='';
          else if((!type||type==='n')&&/^\d{16,}$/.test(value))value='[数值单号精度不足]';
          row[k]=clean(value);
        }
        rows.push(row);if(rows.length>55000)fail('请分批导入不超过五万行的账单。');
      }
      if(header(rows))return {rows,mode1904};
    }
    fail('工作簿中未找到交易时间、金额和收支列。请使用个人对账文件。');
  }
  const fields={
    time:['交易时间','交易创建时间','付款时间','发生时间','时间','交易日期','记账时间'],
    amount:['金额','交易金额','实付金额','收支金额','金额人民币'],
    direction:['收/支','收支','收支类型','收入/支出','资金方向'],
    kind:['交易分类','交易类型','类型','分类'],who:['交易对方','对方','商家名称','商户名称'],
    what:['商品','商品说明','商品名称','交易说明','交易描述'],
    method:['支付方式','收/付款方式','付款方式','收付款方式','支付渠道'],
    status:['当前状态','交易状态','状态'],number:['交易单号','交易订单号','交易号','支付宝交易号','交易流水号'],
    note:['备注','附言'],refundId:['退款单号','退款流水号','退款订单号','退款交易号'],original:['原交易单号','原交易号','原订单号','原交易订单号']
  };
  const norm=s=>clean(s).replace(/[\s"']/g,'').replace(/[（(](元|人民币|人民币元)[)）]/g,'').replace(/／/g,'/');
  function header(rows){
    for(const [i,row] of rows.slice(0,120).entries()){
      let hdr=row.map(norm),idx={};
      for(const [k,names] of Object.entries(fields))idx[k]=hdr.findIndex(h=>names.includes(h));
      if(idx.time>=0&&idx.amount>=0&&idx.direction>=0)return {i,idx,hdr};
    }
  }

  function normalizeTime(raw,base1904){
    const s=sheetTime(clean(raw),base1904).replace(/[年/\.]/g,'-').replace('月','-').replace('日',' ').replace('T',' ').trim();
    const m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:\s+(\d{1,2}):(\d\d)(?::(\d\d)(?:\.\d+)?)?)?$/);
    if(!m)return '';
    const p=i=>(m[i]||'0').padStart(2,'0');
    const at=m[1]+'-'+p(2)+'-'+p(3)+' '+p(4)+':'+p(5)+':'+p(6);
    return Book.validTime(at)?at:'';
  }
  function category(s,kind){
    if(kind==='income')return /工资|薪资|薪酬/.test(s)?'工资':/生活费/.test(s)?'生活费':/红包/.test(s)?'红包':'其他收入';
    for(const [k,r] of [
      ['餐饮',/食堂|饭|茶饮|外卖|小吃|餐饮|咖啡|早餐|午餐|晚餐|美食|面馆|奶茶/],
      ['交通',/出行|交通|地铁|公交|打车|滴滴|停车|骑行|车票|铁路/],
      ['日用',/超市|便利店|日用|蔬菜|水果|商超|百货/],['购物',/服饰|淘宝|京东|拼多多|购物|商品|衣物/],
      ['住房',/房租|房屋|物业|住宿|水电|燃气/],['学习',/教育|培训|书店|文具|学费/],
      ['医疗',/医院|药房|药店|医疗|诊所/],['娱乐',/游戏|电影|娱乐|音乐|会员/],['人情',/红包|人情/]
    ])if(r.test(s))return k;
    return '其他';
  }
  function suggest(method,source,profile,d){
    const typed=type=>d.accounts.filter(a=>a.kind===type&&!a.archived);
    const one=arr=>arr.length===1?arr[0].id:'';
    const key=JSON.stringify([source,profile,method]);
    const rule=d.rules.find(r=>r.key===key);
    if(rule&&d.accounts.some(a=>!a.archived&&a.id===rule.account))return rule.account;
    if(!method||method==='/'||/花呗|白条|信用卡|零钱通|余额宝|亲属卡|组合|分付|\+/.test(method))return '';
    if(/^((微信)?零钱|微信零钱支付)$/.test(method))return one(typed('wechat'));
    if(/^(账户余额|支付宝余额|余额|余额支付)$/.test(method))return one(typed('alipay'));
    const tail=method.match(/(\d{4})\D*$/)?.[1];
    if(tail)return one(typed('bank').filter(a=>a.name.includes(tail)));
    return '';
  }
  function parse(rows,base1904,platform,profile,d,fileHash=''){
    const found=header(rows);
    if(!found)fail('未识别个人账单表头，需要交易时间、金额及收/支。请解压原始个人对账文件后重试。');
    const {i,idx,hdr}=found;
    const info=rows.slice(0,i).map(r=>r.join(' ')).join(' ');
    const heading=hdr.join('|');
    const source=platform||(/微信支付|微信账单/.test(info)?'微信支付':/支付宝/.test(info)?'支付宝':
      /收\/?付款方式|交易订单号|支付宝交易号/.test(heading)?'支付宝':/当前状态|交易单号|微信支付/.test(heading)?'微信支付':'');
    if(!source)fail('请指定账单来源后重新识别。');
    const result={source,profile,items:[],errors:[],skipped:0};
    const byNo=new Map(),byAmount=new Map(),ignored=new Set(d.ignored.map(x=>x.key));
    for(const r of d.entries){
      for(const key of Book.externalKeys(r))byNo.set(key,r);
      if(!byAmount.has(r.amount))byAmount.set(r.amount,[]);
      byAmount.get(r.amount).push(r);
    }
    for(let n=i+1;n<rows.length;n++){
      const row=rows[n],get=k=>clean(row[idx[k]]).replace(/^['\x60]/,'').trim();
      if(row.every(x=>!clean(x))||row.map(norm).join('|')===hdr.join('|'))continue;
      if(/^(说明|提示|合计|总计|导出|收入共|支出共|[-＝=]{3,}|共\s*\d+\s*笔)/.test(clean(row[0])))continue;
      const at=normalizeTime(get('time'),base1904);
      let amount;
      try{amount=Math.abs(Book.cents(get('amount').replace(/[￥¥元\s]/g,'')));}catch{}
      if(!at||at.slice(0,10)>Book.today()||!amount){
        result.errors.push([n+1,!at?'时间格式异常':!amount?'金额无效或为零':'交易日期在未来']);continue;
      }
      const dir=get('direction'),kind=get('kind'),merchant=truncate(get('who'),100),item=get('what'),method=truncate(get('method'),90),status=truncate(get('status'),80);
      const unsettled=/已关闭|交易关闭|已撤销|支付失败|交易失败|已取消|等待付款|未支付|退款失败|处理中|待收款|退款中|未付款/.test(status);
      let type=dir.includes('支出')?'expense':dir.includes('收入')?'income':'';
      if((/退款|退回|退货/.test(kind+' '+item+' '+status)||get('refundId')&&!/^(?:\/+|-+|无|暂无|N\/A|null)$/i.test(get('refundId')))&&type!=='expense')type='refund';
      let reason='';
      if(!type||/提现|充值|向自己的|余额宝转|转入零钱|转出到/.test(kind+' '+item)){
        if(type!=='refund'){type='transfer';reason='可能是内部转账或不计收支，请选两端或跳过';}
      }else if(type==='expense'&&/退款|已退/.test(status))reason='原消费有退款状态，请核对原金额和退款记录';
      else if(/转账/.test(kind))reason='请确认是与他人往来还是自己的账户转账';
      function identifier(value){
        if(/^(?:\/+|-+|无|暂无|N\/A|null)$/i.test(value))return '';
        if(value.length>120||/精度不足|^\d+(\.\d*)?[eE]\+?\d+$/.test(value)){
          reason='单号可能失真，请手动核对';return '';
        }
        return value;
      }
      const tradeNo=identifier(get('number')),orderNo=identifier(get('original'));
      const explicit=identifier(get('refundId'));
      const refundNo=explicit&&explicit!==(orderNo||tradeNo)?explicit:'';
      const number=type==='refund'?'':tradeNo;
      if(!number&&type!=='refund'&&!reason)reason='缺少交易单号，请核对';
      const account=suggest(method,source,profile,d);
      const note=truncate([item,get('note')].filter(v=>v&&v!=='/'&&v!==merchant).join(' · '),240);
      const e={id:Book.id(),at,order:Date.now()+n,category:category([kind,item,merchant].join(' '),type),type,account,amount,note,merchant,method,channel:source,number,status,profile,source};
      e.importRows=fileHash?[fileHash+'.'+(n+1)]:[];
      if(type==='refund')Object.assign(e,{refundEvent:1,orderNo,tradeNo,refundNo});
      const keys=Book.externalKeys(e);
      const exact=keys.slice().reverse().map(k=>byNo.get(k)).find(Boolean);
      if(unsettled&&!(type==='refund'&&exact)){
        result.errors.push([n+1,'未入账 · '+status]);continue;
      }
      let candidate=null,action='add',candidates=[];
      if(exact){
        if(!unsettled&&!reason&&Book.sameBill(exact,e)){result.skipped++;continue;}
        reason=unsettled?'退款状态异常，不能作为到账入账。请核对原记录。':
          exact.type!==type?'这行以前被记为其他类型，请核对原账，跳过可保留原决定。':'相同事件的金额、账户、时间或状态有变化，请先核对';
        candidate=exact;action='check';
      }else if(keys.some(k=>ignored.has(k))){
        reason='曾删除或忽略这个事件，本次默认跳过';action='skip';
      }else{
        const matches=byAmount.get(amount)||[];
        // Include prior rows, and cap each visible chooser for very large exports.
        for(let i=matches.length-1;i>=0&&candidates.length<40;i--){
          if(Book.near(matches[i],e)){candidates.push(matches[i].id);candidate??=matches[i];}
        }
        if(candidates.length){
          reason=type==='refund'?'疑似重复退款，可分别保留或关联同一笔退款':
            candidates.length>1?'有多笔相似记录，请选择对应项':'与已有记录的金额和时间相近';
          action='check';
        }else if(type==='refund'){
          reason=reason||(refundNo?'退款需要关联原消费':'无独立退款号，请逐笔核对原消费');action='check';
        }else if(type==='transfer'||reason||!account)action='check';
      }
      if(!e.account&&!reason)reason='请选择实际扣款或收款账户';
      const a=Book.get(d.accounts,e.account);
      if(a?.start&&at<a.start){reason='早于期初时间，默认跳过';action='skip';}
      if(!exact&&action!=='skip'){
        for(const k of keys)byNo.set(k,e);
        if(type==='refund'){
          if(!byAmount.has(amount))byAmount.set(amount,[]);
          byAmount.get(amount).push(e);
        }
      }
      result.items.push({n:n+1,e,original:orderNo,identifiers:{orderNo,tradeNo,refundNo,importRows:fileHash?[fileHash+'.'+(n+1)]:[]},unsettled,reason,action,exact:!!exact,candidate:candidate?.id||'',candidates,initial:action,matched:!!account,field:kind});
    }
    if(!result.items.length&&!result.skipped&&!result.errors.length)fail('表头后未找到交易数据。');
    return result;
  }
  async function read(file,platform,profile,d){
    if(file.size>12*1024*1024)fail('单个文件不能超过 12 MB，请缩短账单日期范围。');
    if(!/\.(xlsx|csv|txt|tsv)$/i.test(file.name))fail('请先解压缩，再选择 XLSX 或 CSV 格式的个人对账文件。');
    let rows,mode1904=false;
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(/\.xlsx$/i.test(file.name)){
      try{({rows,mode1904}=await xlsx(bytes));}
      catch(e){fail(/[\u4e00-\u9fa5]/.test(e.message)?e.message:'XLSX 无法解压，请检查文件是否有密码或已损坏。');}
    }else{
      const text=decode(bytes).replace(/^\uFEFF/,'');
      const hdr=text.split(/\r?\n/).find(v=>v.includes('时间')&&v.includes('金额'))||'';
      const sep=hdr.includes(',')?',':hdr.includes('\t')?'\t':hdr.includes(';')?';':',';
      rows=csv(text,sep);
    }
    let hash='';
    // In contexts without Web Crypto, weak refunds require manual review again.
    if(globalThis.crypto?.subtle){
      try{
        const value=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
        hash=Array.from(value,n=>n.toString(16).padStart(2,'0')).join('');
      }catch{}
    }
    return parse(rows,mode1904,platform,profile||'本人',d,hash);
  }
  function refundLink(match,e,batchId){
    if(match.type!=='refund'||match.amount!==e.amount||!match.ref)fail('关联退款的金额或原消费不一致。');
    if(match.source&&!Book.sameProfile(match,e))fail('不能跨平台或平台账号关联退款。');
    if(match.refundNo&&e.refundNo&&match.refundNo!==e.refundNo)fail('不能合并两个独立退款号。');
    if(e.orderNo&&match.orderNo&&e.orderNo!==match.orderNo)fail('原订单号不一致。');
    return {...match,source:e.source,profile:e.profile,number:'',refundEvent:1,
      orderNo:match.orderNo||e.orderNo,tradeNo:match.tradeNo||e.tradeNo,
      refundNo:match.refundNo||e.refundNo,
      ...(match.number?{legacyNumber:match.number}:{}),
      method:match.method||e.method,merchant:match.merchant||e.merchant,
      status:match.status||e.status,channel:match.channel||e.channel,
      importRows:[...new Set([...(match.importRows||[]),...e.importRows])],batch:batchId};
  }
  // Use a draft until all relationship, uniqueness and amount checks succeed.
  // Same-batch candidates are resolved to their actual local ids in row order.
  function prepare(s,at){
    if(s.items.some(i=>!['add','join','replace','skip'].includes(i.action)))fail('还有待核对的记录。');
    const d=Book.clone(s.base);
    const batch={id:Book.id(),at,label:s.source+' · '+s.profile,count:0,added:0,updated:0,
      skipped:s.skipped||0,undo:[],decisions:[]};
    const changed=[],resolved=new Map(),updated=new Set();
    function change(list,e){
      const before=Book.get(d[list],e.id)||null;
      if(Book.equal(e,before))return;
      batch.undo.push({id:e.id,list,before:Book.clone(before),after:Book.clone(e)});
      Book.put(d[list],e);
      if(list==='entries')changed.push(...[before,e].filter(Boolean));
    }
    for(const it of s.items){
      const decision={row:it.n,action:it.action};
      if(it.e.type==='refund'||it.touched)batch.decisions.push(decision);
      if(it.action==='skip'){batch.skipped++;continue;}
      if(it.unsettled)fail('未完成的交易不能入账。');
      let e={...it.e,batch:batch.id};
      if(it.action==='join'||it.action==='replace'){
        const match=Book.get(d.entries,resolved.get(it.candidate)||it.candidate);
        if(!match)fail('所选候选已跳过或尚未核对，请重新检查。');
        if(match.source&&!Book.sameProfile(match,e))fail('不同平台或账号的记录不能合并或互相覆盖。');
        if(it.action==='join'&&e.type==='refund'){
          const origin=Book.get(d.entries,match.ref);
          if(!Book.canRefund(origin,e))fail('关联的退款与原消费不匹配，请重新核对。');
          e=refundLink(match,e,batch.id);
        }else{
          if(updated.has(match.id))fail('多条更新指向同一笔流水，请逐条确认。');
          updated.add(match.id);
          if(it.action==='replace'){
            if(!Book.externalKeys(match).some(k=>Book.externalKeys(e).includes(k)))fail('原记录标识已变化。');
            e={...e,id:match.id,note:match.note||e.note||''};
            if(match.refundEvent&&e.type!=='refund')fail('这行原为退款，请保留原记录，单独核对类型。');
            if(e.refundEvent&&match.refundEvent){
              for(const k of ['refundNo','orderNo']){
                if(e[k]&&match[k]&&e[k]!==match[k])fail('不同退款号或订单号不能互相覆盖。');
                e[k]=e[k]||match[k];
              }
              e.tradeNo=e.tradeNo||match.tradeNo;
              if(match.legacyNumber)e.legacyNumber=match.legacyNumber;
            }
          }else{
            if(match.amount!==e.amount||match.type!==e.type||
              (Book.external(match)&&Book.external(match)!==Book.external(e)))fail('不能覆盖不同的交易。');
            e={...e,...match,method:e.method,merchant:e.merchant||match.merchant||'',note:match.note||e.note||'',
              channel:e.channel,source:e.source,profile:e.profile,number:e.number,status:e.status,batch:batch.id};
          }
        }
        e.importRows=[...new Set([...(match.importRows||[]),...(it.e.importRows||[])])];
        batch.updated++;
      }else{
        if(it.exact)fail('已有相同交易标识，不能直接新增。');
        batch.added++;
      }
      if(e.ref&&resolved.has(e.ref))e.ref=resolved.get(e.ref);
      decision.entry=e.id;resolved.set(it.e.id,e.id);
      change('entries',e);
    }
    if(!changed.length)fail('没有需要入账的记录。');
    batch.count=batch.added+batch.updated;
    for(const [k,v] of s.rules||[]){
      if(!s.items.some(x=>x.action!=='skip'&&JSON.stringify([x.e.source,x.e.profile,x.e.method])===k))continue;
      const r=d.rules.find(x=>x.key===k);
      change('rules',{id:r?.id||Book.id(),key:k,account:v});
    }
    Book.uncheck(d,changed);d.batches.push(batch);
    Book.validate(d);Book.checkHistory(d);
    return {d,batch,changed};
  }
  function asType(row,type){
    const e={...row.e,type};
    if(type==='refund'){
      Object.assign(e,row.identifiers,{number:'',refundEvent:1});
    }else if(e.refundEvent){
      e.number=e.tradeNo;
      for(const key of ['tradeNo','orderNo','refundEvent','refundNo'])delete e[key];
    }
    return e;
  }
  return {read,parse,csv,xlsx,normalizeTime,suggest,category,prepare,asType};
})();
