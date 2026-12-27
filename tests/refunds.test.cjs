'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const path=require('node:path');
const {loadCore}=require('./core.test.cjs');
const {Book,Bills}=loadCore(path.resolve(process.argv[2]||path.join(__dirname,'..')));
const at='2026-06-10 18:00:00';
const header='交易时间,交易类型,交易对方,收/支,金额(元),支付方式,当前状态,交易单号,原交易单号,退款单号';
const pay='2026-06-01 08:01:02,普通消费,虚构商户,支出,50.00,零钱,支付成功,ORDER01,,';
const refund=(day,id='',sum='10.00',status='退款成功',original='ORDER01')=>
  '2026-06-'+String(day).padStart(2,'0')+' 09:01:02,商户退款,虚构商户,收入,'+sum+',零钱,'+status+',ORDER01,'+original+','+id;
function bill(rows,separator=','){
  const bytes=Buffer.from([header,...rows].join('\n').replaceAll(',',separator));
  return {name:'虚构.csv',size:bytes.length,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length)};
}
async function parse(rows,base=Book.blank(),profile='本人',source='微信支付'){
  return {...await Bills.read(bill(rows),source,profile,base),base,rules:new Map()};
}
function confirm(s,actions={}){
  const records=[...s.base.entries,...s.items.filter(x=>x.e.type==='expense').map(x=>x.e)];
  for(const x of s.items){
    if(x.e.type!=='refund'){if(x.action==='check')x.action='add';continue;}
    x.e.ref=Book.suggestOrigin({entries:records},x.e);
    x.action=actions[x.n]||'add';
  }
  return Bills.prepare(s,at).d;
}
const shape=d=>{
  const c=Book.calc(d),sum=Book.summary(c.rows);
  return [c.rows.length,sum.expense,sum.refund,sum.net,c.total,c.balances.wx];
};
const rows=[pay,refund(2),refund(3)];

test('同单等额分次退款可保留，两天共退20元，原文件重导不新增，换序重新核对',async()=>{
  const s=await parse(rows);
  assert.equal(s.items.length,3);assert.equal(s.skipped,0);
  assert.deepEqual([...s.items.map(x=>x.action)],['add','check','check']);
  assert.equal(s.items[2].candidate,s.items[1].e.id);
  const d=confirm(s);
  assert.deepEqual(shape(d),[3,5000,2000,3000,-3000,-3000]);
  assert.notEqual(Book.external(d.entries[1]),Book.external(d.entries[2]));
  assert.ok(d.entries[1].importRows[0].endsWith('.3'));
  assert.equal(d.entries[1].orderNo,'ORDER01');assert.equal(d.entries[1].refundNo,'');
  const repeat=await parse(rows,d);
  assert.equal(repeat.skipped,3);assert.equal(repeat.items.length,0);
  const reordered=await parse([pay,refund(3),refund(2)],d);
  assert.equal(reordered.skipped,1);
  assert.ok(reordered.items.every(x=>x.action==='check'));
  const prior=d.entries.slice(1).map(e=>e.id);
  assert.deepEqual(new Set(reordered.items[0].candidates),new Set(prior));
  assert.deepEqual(new Set(reordered.items[1].candidates),new Set([...prior,reordered.items[0].e.id]));
  assert.equal(d.batches[0].decisions.length,2);
  assert.equal(Book.rollback(d,d.batches[0]),0);
  assert.deepEqual(shape(Book.validate(d)),[0,0,0,0,0,0]);
});

test('同批同秒且同额仍可新增，亦可明确关联同一笔，跳过只影响本批',async()=>{
  const list=[pay,refund(2),refund(2)];
  const separate=confirm(await parse(list));assert.equal(shape(separate)[2],2000);
  const linked=confirm(await parse(list),{4:'join'});
  assert.equal(linked.entries.length,2);assert.equal(shape(linked)[2],1000);
  assert.equal(linked.entries[1].importRows.length,2);
  assert.equal((await parse(list,linked)).skipped,3);
  assert.equal(Book.rollback(linked,linked.batches[0]),0);assert.equal(linked.entries.length,0);
  const skipped=confirm(await parse(list),{4:'skip'});
  assert.equal(shape(skipped)[2],1000);
  const again=await parse(list,skipped);
  assert.equal(again.items.length,1);assert.equal(again.items[0].action,'check');
  assert.throws(()=>confirmWithMissing());
  function confirmWithMissing(){
    const s=Bills.parse(Bills.csv([header,...list].join('\n')),false,'微信支付','本人',Book.blank());
    confirm({...s,base:Book.blank()},{3:'skip',4:'join'});
  }
});

test('独立退款号分别入账，同号时间、金额或状态变化均交给用户核对',async()=>{
  const list=[pay,refund(2,'A'),refund(3,'B')];
  const d=confirm(await parse(list));
  assert.deepEqual(shape(d),[3,5000,2000,3000,-3000,-3000]);
  assert.equal((await parse([refund(3,'B'),refund(2,'A')],d)).skipped,2);
  for(const row of [refund(2,'A','12.00'),refund(3,'A'),refund(2,'A','10','已退回'),refund(2,'A','10','退款中')]){
    const changed=await parse([row],d);
    assert.equal(changed.items[0].action,'check');assert.ok(changed.items[0].exact);
    assert.equal(changed.items[0].candidate,d.entries[1].id);
  }
  const pending=await parse([refund(2,'A','10','退款失败')],d);
  assert.throws(()=>confirm(pending,{2:'replace'}),/未完成/);
  const replacement=confirm(await parse([refund(2,'A','12')],d),{2:'replace'});
  assert.equal(replacement.entries[1].id,d.entries[1].id);
  assert.equal(shape(replacement)[3],2800);
  assert.equal(Book.rollback(replacement,replacement.batches.at(-1)),0);
  assert.ok(Book.equal(replacement,d));
  assert.equal((await parse([pay,refund(2,'A'),refund(2,'A')])).skipped,1);
  const duplicate=Book.clone(d);
  duplicate.entries[2].refundNo='A';assert.throws(()=>Book.validate(duplicate),/已存在/);
  const bad=Book.clone(d);
  bad.entries[2].importRows=[bad.entries[1].importRows[0]];assert.throws(()=>Book.validate(bad),/已存在/);
});

test('满额再退1分被拒绝，跨平台或账号同号不能关联，也不能覆盖原记录',async()=>{
  const d=confirm(await parse([pay,refund(2,'A','50')]));
  assert.equal(shape(d)[3],0);assert.throws(()=>Book.validate(confirmOver()),/累计退款/);
  function confirmOver(){const n=Book.clone(d);n.entries.push({...n.entries[1],id:'over',amount:1,refundNo:'B',importRows:[]});return n;}
  const expense=confirm(await parse([pay]));
  for(const [person,platform] of [['家用','微信支付'],['本人','支付宝']]){
    const other=await parse([refund(2,'A')],expense,person,platform);
    const x=other.items[0];assert.equal(Book.suggestOrigin(expense,x.e),'');
    x.e.ref=expense.entries[0].id;x.action='add';
    assert.throws(()=>Bills.prepare(other,at),/平台、账号/);
    const accountBook=confirm(await parse([pay,refund(2,'A')],expense,person,platform));
    assert.equal(accountBook.entries.at(-1).ref,accountBook.entries[1].id);
  }
  const wrong=await parse([refund(2,'B','10','退款成功','ANOTHER')],expense);
  assert.equal(Book.suggestOrigin(expense,wrong.items[0].e),'');
  assert.deepEqual(shape(expense),[1,5000,0,5000,-5000,-5000]);
});

test('旧版含混单号只作候选，旧忽略项不会吞掉后续退款，撤销可恢复旧记录',async()=>{
  const base=confirm(await parse([pay])),expense=base.entries[0];
  const legacy={...expense,id:'old',type:'refund',at:'2026-06-02 09:01:02',amount:1000,ref:expense.id,status:'退款成功'};
  delete legacy.importRows; // v1.0.0 had no file-row identifiers.
  const prior=Book.external(legacy);
  base.ignored.push({id:'ignore',key:prior});
  assert.equal((await parse([refund(2)],base)).items[0].action,'check');
  base.entries.push(legacy);Book.validate(base);
  const incoming=await parse([refund(2)],base);
  assert.equal(incoming.skipped,0);assert.equal(incoming.items[0].candidate,'old');
  const linked=confirm(incoming,{2:'join'});assert.equal(linked.entries.at(-1).id,'old');
  assert.equal(linked.entries.at(-1).legacyNumber,legacy.number);
  assert.equal(shape(linked)[2],1000);
  assert.equal((await parse([refund(2)],linked)).skipped,1);
  assert.equal(Book.rollback(linked,linked.batches.at(-1)),0);assert.ok(Book.equal(linked,base));
  const d=confirm(await parse(rows));
  const removed=d.entries.splice(1,1)[0];Book.remember(d,removed);
  const again=await parse(rows,d);
  assert.equal(again.items[0].action,'skip');
  const fresh=await parse([refund(5)],d);
  assert.equal(fresh.items[0].action,'check');
});

test('撤销遇到中途人工修改时不删除其他记录，含付款映射和前后快照',async()=>{
  const s=await parse(rows);
  s.rules.set(JSON.stringify(['微信支付','本人','零钱']),'wx');
  const d=confirm(s);
  assert.equal(d.rules.length,1);
  d.entries[1].note='人工修改';
  const expected=Book.clone(d);
  assert.equal(Book.rollback(d,d.batches[0]),1);
  assert.ok(Book.equal(d,expected));
  d.entries[1].note='';
  // Undo payloads must not alias working rows even before a reload.
  assert.equal(d.batches[0].undo[1].after.note,'');
  assert.equal(Book.rollback(d,d.batches[0]),0);
  assert.equal(d.entries.length+d.batches.length+d.rules.length,0);
});

test('不可靠的退款号、订单号占位值和无摘要环境一律保留核对机会',async()=>{
  for(const value of ['/','-','1.5E+20','ORDER01']){
    const s=await parse([pay,refund(2,value),refund(3,value)]);
    assert.equal(s.items[1].e.refundNo,'');
    assert.equal(s.items.length,3);assert.equal(s.skipped,0);
  }
  const d=confirm(await parse(rows));
  const s=Bills.parse(Bills.csv([header,...rows].join('\n')),false,'微信支付','本人',d);
  assert.equal(s.skipped,1);assert.ok(s.items.every(x=>x.action==='check'));
});

test('手工把回款改为退款后，重新导入不能按收入新增，也不能覆盖成原类型',async()=>{
  const income='2026-06-02 08:01:02,回款,虚构商户,收入,10.00,零钱,交易成功,RETURN01,ORDER01,';
  const original=[pay,income],s=await parse(original);
  const row=s.items[1];assert.equal(row.e.type,'income');
  row.e=Bills.asType(row,'refund');
  const d=confirm(s);
  assert.deepEqual(shape(d),[2,5000,1000,4000,-4000,-4000]);
  const again=await parse(original,d);
  assert.equal(again.items.length,1);assert.equal(again.items[0].action,'check');
  assert.equal(again.items[0].candidate,d.entries[1].id);
  again.items[0].action='replace';
  assert.throws(()=>Bills.prepare(again,at),/原为退款/);
  Book.remember(d,d.entries.pop());
  assert.equal((await parse(original,d)).items[0].action,'skip');
});

test('关联独立退款号后旧文件不会清除它，变更金额更新后仍保留原编号和来源',async()=>{
  const weak=[pay,refund(2)],base=confirm(await parse(weak));
  const d=confirm(await parse([refund(2,'A')],base),{2:'join'});
  assert.equal(d.entries[1].refundNo,'A');
  assert.equal((await parse(weak,d)).skipped,2);
  d.entries[1].amount=1100;
  const again=await parse(weak,d);assert.equal(again.items[0].action,'check');
  const updated=confirm(again,{3:'replace'});
  assert.equal(updated.entries[1].refundNo,'A');assert.equal(updated.entries[1].id,d.entries[1].id);
  assert.equal((await parse([refund(2,'A')],updated)).skipped,1);
  assert.deepEqual(shape(updated),[2,5000,1000,4000,-4000,-4000]);
});

test('其他平台账号的无单号消费不当作手记，不给出合并候选，写入时再次检查',async()=>{
  const base=confirm(await parse([pay.replace('ORDER01','')],Book.blank(),'甲'));
  const second=await parse([pay],base,'乙');
  assert.equal(second.items[0].candidate,'');
  second.items[0].action='join';second.items[0].candidate=base.entries[0].id;
  assert.throws(()=>Bills.prepare(second,at),/不同平台或账号/);
  assert.equal(base.entries[0].profile,'甲');assert.equal(shape(base)[1],5000);
});
