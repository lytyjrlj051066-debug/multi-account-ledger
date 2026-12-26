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
    note:['备注','附言'],refundId:['退款单号','退款流水号'],original:['原交易单号','原交易号','原订单号']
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
  function parse(rows,base1904,platform,profile,d){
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
      const key=Book.external(r);if(key)byNo.set(key,r);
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
      if(/已关闭|交易关闭|已撤销|支付失败|交易失败|已取消|等待付款|未支付|退款失败|处理中|待收款|退款中|未付款/.test(status)){
        result.errors.push([n+1,'未入账 · '+status]);continue;
      }
      let type=dir.includes('支出')?'expense':dir.includes('收入')?'income':'';
      if(/退款|退回|退货/.test(kind+' '+item+' '+status)&&type!=='expense')type='refund';
      let reason='';
      if(!type||/提现|充值|向自己的|余额宝转|转入零钱|转出到/.test(kind+' '+item)){
        if(type!=='refund'){type='transfer';reason='可能是内部转账或不计收支，请选两端或跳过';}
      }else if(type==='expense'&&/退款|已退/.test(status))reason='原消费有退款状态，请核对原金额和退款记录';
      else if(/转账/.test(kind))reason='请确认是与他人往来还是自己的账户转账';
      let number=(type==='refund'&&get('refundId'))||get('number');
      if(number.length>120||/精度不足|^\d+(\.\d*)?[eE]\+?\d+$/.test(number)){number='';reason='单号可能失真，请手动核对';}
      if(!number&&!reason)reason='缺少交易单号，请核对';
      const account=suggest(method,source,profile,d);
      const note=truncate([item,get('note')].filter(v=>v&&v!=='/'&&v!==merchant).join(' · '),240);
      const e={id:Book.id(),at,order:Date.now()+n,category:category([kind,item,merchant].join(' '),type),type,account,amount,note,merchant,method,channel:source,number,status,profile,source};
      const key=Book.external(e);
      const exact=key&&byNo.get(key);
      let candidate=null,action='add';
      if(key&&ignored.has(key)){reason='曾删除或忽略，本次默认跳过';action='skip';}
      else if(exact){
        if(Book.sameBill(exact,e)){result.skipped++;continue;}
        reason='单号相同，金额、状态或账户有变化';candidate=exact;action='check';
      }else{
        const choices=(byAmount.get(amount)||[]).filter(b=>Book.near(b,e));
        if(choices.length){
          candidate=choices[0];reason=choices.length>1?'有多笔相似记录，请选择对应项':'与已有记录的金额和时间相近';
          action='check';
        }else if(type==='refund'){reason='退款需要关联原消费';action='check';}
        else if(type==='transfer'||reason||!account)action='check';
      }
      if(!e.account&&!reason)reason='请选择实际扣款或收款账户';
      const a=Book.get(d.accounts,e.account);
      if(a?.start&&at<a.start){reason='早于期初时间，默认跳过';action='skip';}
      const candidates=(byAmount.get(amount)||[]).filter(b=>Book.near(b,e)).map(b=>b.id);
      if(key&&!exact)byNo.set(key,e);
      result.items.push({n:n+1,e,original:get('original'),reason,action,exact:!!exact,candidate:candidate?.id||'',candidates,initial:action,matched:!!account,field:kind});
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
    return parse(rows,mode1904,platform,profile||'本人',d);
  }
  return {read,parse,csv,xlsx,normalizeTime,suggest,category};
})();
