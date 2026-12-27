/* 多账户记账本 · 本地版 */
(()=>{
'use strict';
const LOGO_URL='logo.svg';

// 虚构体验账本
function example(){
  const d=Book.blank(),date=Book.today();
  let m=date.slice(0,7);
  if(+date.slice(8)<15||Book.mdays(m)!==30){
    do{m=Book.monthShift(m,-1);}while(Book.mdays(m)!==30);
  }
  const at=(day,t)=>m+'-'+String(day).padStart(2,'0')+' '+t+':00';
  d.epoch='sample';
  d.budgets=[{id:m,amount:300000}];
  d.accounts.forEach((a,i)=>{a.opening=[48000,24000,568000,400000][i];a.start=at(1,'00:00');});
  d.accounts[2].name='示例储蓄卡';
  const add=(day,hr,account,type,n,category,props={})=>{
    const e={id:Book.id(),at:at(day,hr),account,type,amount:n*100,category,order:d.entries.length,...props};
    d.entries.push(e);return e.id;
  };
  add(1,'08:10','card','income',3600,'工资',{note:'示例工资'});
  for(const [to,n] of [['ali',300],['wx',260],['stock',1000]])add(1,'09:10','card','transfer',n,'',{to,fee:0});
  const shopping=add(1,'11:30','ali','expense',90,'购物',{note:'日用品补货'});
  add(8,'17:10','ali','refund',40,'购物',{ref:shopping,note:'部分退货'});
  const sums=[0,66,113,80,124,65,150,79,88,75,127,100,70,65];
  const pool=[['餐饮',512,'早餐和零食'],['交通',210,'通勤'],['购物',250,'生活用品'],['日用',110,'超市'],['其他',120,'其他开销']];
  for(let j=1;j<sums.length;j++){
    let rem=sums[j],seq=0;
    while(rem){
      const item=pool.find(a=>a[1]>0);
      const amount=Math.min(rem,item[1],j===1&&!seq?30:1000);
      add(j+1,String(11+seq).padStart(2,'0')+':25',j===1&&!seq?'ali':j===3||j===11?'wx':'card','expense',amount,item[0],{note:item[2]});
      rem-=amount;item[1]-=amount;seq++;
    }
  }
  add(15,'12:16','card','expense',28,'餐饮',{note:'工作日午餐',channel:'微信支付'});
  add(15,'16:30','ali','expense',40,'日用',{note:'超市采购',channel:'支付宝'});
  add(15,'17:00','stock','value',5180,'',{note:'月中估值'});
  return {doc:Book.validate(d),asOf:m+'-15'};
}

// 图标与分类
/* Small stroke icons with a common 24px grid. */
const paths={
 home:'M3 10 12 3l9 7v9a2 2 0 0 1-2 2h-5v-7h-4v7H5a2 2 0 0 1-2-2Z',
 list:'M5 3h14v18l-3.5-2-3.5 2-3.5-2L5 21ZM9 8h6M9 12h6',
 wallet:'M20 8H5a2 2 0 0 1-.4-4L18 2v6M3 6v12q0 3 3 3h14V8M21 12h-5a2 2 0 0 0 0 4h5Z',
 report:'M3 21h18M5 17V9h3v8zM11 17V3h3v14zM17 17v-6h3v6z',
 settings:'M10 3v2M14 3v2M10 19v2M14 19v2M3 10h2M3 14h2M19 10h2M19 14h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
 user:'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2',
 plus:'M12 5v14M5 12h14',minus:'M5 12h14',close:'M5 5l14 14M5 19 19 5',prev:'M15 5l-7 7 7 7',next:'M9 5l7 7-7 7',down:'M6 9l6 6 6-6',
 calendar:'M7 3v4M17 3v4M3 10h18M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2M7 14h2M13 14h3M7 17h2',
 upload:'M12 15V3m-5 5 5-5 5 5M4 14v5q0 2 2 2h12q2 0 2-2v-5',
 export:'M12 3v12m-5-5 5 5 5-5M4 14v5q0 2 2 2h12q2 0 2-2v-5',
 eye:'M2 12Q12-3 22 12 12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
 hide:'M3 3l18 18M6 7Q4 9 2 12q7 10 15 5M9 5q7-2 13 7l-2.5 3',
 edit:'M14 5l5 5M4 20l4.5-.6L21 7 17 3 4.5 15.5ZM13 21h8',
 trash:'M3 6h18M6 6l1 15h10l1-15M10 10v7M14 10v7M9 6V3h6v3',
 check:'M4 12l5 5L20 6',transfer:'M3 7h17l-4-4M21 17H4l4 4',
 refund:'M9 4 3 10l6 6M4 10h11a6 6 0 0 1 0 12h-3',
 chart:'M3 4v16h18M7 15l4-5 3 2 6-7',bank:'M3 10h18M5 5h14a2 2 0 0 1 2 2v10q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M7 15h3',
 cash:'M3 5h18v14H3ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0M6 9v1M18 14v1',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 15l6 6',
 target:'M21 12a9 9 0 1 1-9-9M16 12a4 4 0 1 1-4-4M12 12l6-6M17 3v4h4',
 file:'M5 3h9l5 5v13H5ZM14 3v6h5M9 13h6M9 17h5',
 box:'M3 7l9-4 9 4v10l-9 4-9-4ZM3 7l9 4 9-4M12 11v10',
 food:'M4 3v6q0 2 3 2t3-2V3M7 3v18M18 3q-5 4-4 11h4M18 3v18',
 bag:'M5 8h14l1 13H4ZM9 10V6a3 3 0 0 1 6 0v4',
 bus:'M5 17h14V6q0-3-7-3T5 6ZM6 10h12M8 14h1M15 14h1M7 17v3M17 17v3',
 med:'M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z',
 book:'M12 6Q8 3 3 5v14q5-2 9 1 4-3 9-1V5q-5-2-9 1v14',
 gift:'M3 8h18v5H3ZM5 13v8h14v-8M12 8v13M12 8q0-7-5-5-4 4 5 5 0-7 5-5 4 4-5 5',
 game:'M4 9q1-4 5-2h6q4-2 5 2l2 8q-1 4-5-1H7q-4 5-5 1ZM6 11h4M8 9v4M15 12h.5M18 10h.5',
 clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 6v6l4 2',
 more:'M5 12v.1M12 12v.1M19 12v.1',
 shield:'M12 2 3 6v5q0 7 9 11 9-4 9-11V6ZM8 12l3 3 5-6',
 monitor:'M3 4h18v13H3ZM12 17v4M8 21h8',
 refresh:'M4 11a8 8 0 0 1 15-3l1-4M20 8h-4M20 13a8 8 0 0 1-15 3l-1 4M4 16h4',
 info:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 11v6M12 7v.3',
 flag:'M5 21V4q5-3 9 0 3 2 6 0v10q-3 2-6 0-4-3-9 0'
};
const ico=(key,n=19)=>'<svg aria-hidden="true" width="'+n+'" height="'+n+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="'+(key==='more'?4:1.8)+'" stroke-linecap="round" stroke-linejoin="round"><path d="'+(paths[key]||paths.box)+'"/></svg>';

const panorama=`<svg class="panorama" aria-hidden="true" viewBox="0 0 800 220" preserveAspectRatio="xMaxYMid slice" xmlns="http://www.w3.org/2000/svg">
 <defs>
  <linearGradient id="disc" x2="0" y2="1"><stop stop-color="#ffefae"/><stop offset="1" stop-color="#ffbf4b"/></linearGradient>
  <linearGradient id="mount1" x2=".85" y2=".55"><stop stop-color="#f64828"/><stop offset="1" stop-color="#ffac4a"/></linearGradient>
  <linearGradient id="mount2" x2=".8" y2=".35"><stop stop-color="#c71a21"/><stop offset="1" stop-color="#ff532c"/></linearGradient>
  <linearGradient id="mount3" x2="1" y2=".4"><stop stop-color="#9d0e23"/><stop offset="1" stop-color="#da2424"/></linearGradient>
  <linearGradient id="gold" x2="1"><stop stop-color="#ffba3c" stop-opacity="0"/><stop offset=".72" stop-color="#ffed9e"/><stop offset="1" stop-color="#ffd46f" stop-opacity=".3"/></linearGradient>
 </defs>
 <g fill="none" stroke="#ffb760" opacity=".27">
 <circle cx="653" cy="94" r="83"/><circle cx="653" cy="94" r="70"/><circle cx="653" cy="94" r="59"/></g>
 <circle cx="653" cy="94" r="48" fill="url(#disc)"/>
 <g stroke-linecap="round" fill="none" stroke="#ffe496">
 <path d="M552 61h62m-28-7h42m59 17h68m-32-6h21M464 104h100" opacity=".52" stroke-width="2"/>
 <path d="M524 60q8-1 11 5 1-8 10-10M554 43q5 0 8 5 2-7 9-8M489 76q4 0 8 4 2-6 8-7" stroke-width="1.8"/>
 </g>
 <path d="M303 198Q435 92 528 124C618 152 673 84 708 98Q773 106 811 48V241H300Z" fill="url(#mount1)"/>
 <path d="M268 200Q400 158 481 119C594 67 610 175 728 109Q771 83 800 95V235H260Z" fill="#fc7836"/>
 <path d="M310 168C428 157 491 93 566 109C662 129 659 178 805 110V252H309Z" fill="url(#mount2)"/>
 <path d="M211 176C395 80 491 228 646 136Q726 89 818 127V253H200Z" fill="url(#mount3)"/>
 <g fill="none" stroke="url(#gold)" stroke-width="1.4">
 <path d="M256 158C427 81 488 221 647 135Q724 91 818 125"/>
 <path d="M380 167C480 139 513 97 560 106C639 119 656 168 825 92"/>
 <path d="M471 158Q611 160 665 108T815 74"/>
 </g>
 <g fill="#fff3ac"><circle cx="736" cy="30" r="2"/><circle cx="498" cy="49" r="1.7"/><circle cx="751" cy="47" r="1"/><circle cx="574" cy="83" r="2"/></g>
</svg>`;
const kinds={alipay:'支付宝',wechat:'微信',bank:'银行卡',stock:'证券',cash:'现金',other:'其他'};
const types={expense:'支出',income:'收入',transfer:'转账',refund:'退款',value:'估值'};
const signName={expense:'支出',income:'收入',transfer:'转账',refund:'退款到账',value:'估值变动'};
const groups={expense:['餐饮','交通','购物','日用','住房','娱乐','学习','医疗','人情','通讯','旅行','其他'],income:['工资','生活费','红包','兼职','奖金','利息','其他收入']};
const categoryIcon={'餐饮':'food','交通':'bus','购物':'bag','日用':'box','住房':'home','娱乐':'game','学习':'book','医疗':'med','人情':'gift','红包':'gift','工资':'wallet','旅行':'bus','通讯':'monitor'};
const accountIcon=a=>`<span class="account-icon ${a.kind}">${a.kind==='alipay'?ico('wallet',22):a.kind==='wechat'?ico('cash',22):ico(a.kind==='stock'?'chart':a.kind==='other'?'wallet':a.kind,22)}</span>`;
const entryIcon=r=>`<span class="entry-icon ${r.type}">${ico(({transfer:'transfer',value:'chart',refund:'refund',income:'wallet'})[r.type]||categoryIcon[r.category]||'list',20)}</span>`;

// 导航与首页
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const root=$('#app'),modal=$('#panel'),ask=$('#ask');
const h=v=>String(v??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
const fmt=(n,d=2)=>(Math.abs(n)/100).toLocaleString('zh-CN',{minimumFractionDigits:d,maximumFractionDigits:2});
const currency=(n,signed=false)=>hidden?'••••':(n<0?'−':signed&&n>0?'+':'')+'¥'+fmt(n);
const money=(n,signed=false)=>hidden?'••••':(n<0?'−':signed&&n>0?'+':'')+fmt(n);
const big=n=>hidden?'••••':`<small>${n<0?'−':''}¥</small>${fmt(n).split('.')[0]}<span class="fraction">.${fmt(n).split('.')[1]}</span>`;
const pad=n=>String(n).padStart(2,'0');
const monthName=m=>m.slice(0,4)+'年'+Number(m.slice(5))+'月';
const short=d=>Number(d.slice(5,7))+'月'+Number(d.slice(8,10))+'日';
const weekdays='日一二三四五六';
const dow=d=>weekdays[new Date(d+'T00:00:00Z').getUTCDay()];
const dayName=d=>(d===now()?'今天':d===Book.dayShift(now(),-1)?'昨天':short(d))+' · 周'+dow(d);
const btn=(a,t='',i='',cls='',key='',disabled=false)=>`<button type="button" class="btn ${cls}" data-cmd="${a}" data-key="${h(key)}" ${disabled?'disabled':''}>${i?ico(i):''}${h(t)}</button>`;
const iconBtn=(a,i,lab,key='',cls='',disabled=false)=>`<button type="button" class="icon-btn ${cls}" title="${h(lab)}" aria-label="${h(lab)}" data-cmd="${a}" data-key="${h(key)}" ${disabled?'disabled':''}>${ico(i,20)}</button>`;
const pill=(s,cls='')=>`<span class="pill ${cls}">${h(s)}</span>`;
const options=(arr,active)=>arr.map(item=>{let [x,s]=Array.isArray(item)?item:[item,item];return `<option value="${h(x)}" ${String(active)===String(x)?'selected':''}>${h(s)}</option>`;}).join('');
const select=(key,arr,val,attrs='')=>`<select name="${key}" ${attrs}>${options(arr,val)}</select>`;
const field=(title,input,cls='')=>`<label class="field ${cls}"><span>${h(title)}</span>${input}</label>`;
const input=(name,val='',attrs='')=>`<input name="${name}" value="${h(val)}" ${attrs}>`;
const hint=s=>`<p class="hint">${s}</p>`;
const tip=(s,cls='')=>`<div class="tip ${cls}">${ico('info',17)}<div>${s}</div></div>`;
const empty=(title,s='',buttons='',icon='list')=>`<div class="empty"><span class="outline-icon">${ico(icon,29)}</span><strong>${h(title)}</strong>${s?'<p>'+h(s)+'</p>':''}${buttons}</div>`;
const head=(title,action='',sub='')=>`<div class="section-head"><div><h2>${h(title)}</h2>${sub?'<p>'+h(sub)+'</p>':''}</div>${action}</div>`;
const rules={home:'收支总览',list:'账单流水',accounts:'我的账户',reports:'收支月报',settings:'我的账本'};
const nav=[['home','首页','home'],['list','流水','list'],['accounts','账户','wallet'],['reports','月报','report']];
let tab='home',demo=null,hidden=Store.getPref('hide')==='yes',graphMode='bar',reportMode='month',month=Book.today().slice(0,7);
const defaultFilters=()=>({search:'',day:'',type:'',account:'',source:'',category:'',all:false});
let filters=defaultFilters(),limit=60,onlyIds=[],data,total,rows,monthly,plan,acmap,report;
let activeModal='',modalSnapshot,openVersion=0,toastTimer,saveBusy=false;
const now=()=>demo?.asOf||Book.today();
const dateTime=()=>demo?demo.asOf+' 18:30:00':Book.time();
const book=()=>demo?.doc||Store.doc;
const account=id=>acmap.get(id)||{name:'未选择',kind:'other'};
const accChoices=(keep='',kind='')=>data.accounts.filter(a=>(!a.archived||a.id===keep)&&(!kind||a.kind===kind)).map(a=>[a.id,a.name+(a.archived?'（已停用）':'')]);
function toast(message){
 const el=$('#toast');clearTimeout(toastTimer);el.textContent=message;el.classList.add('visible');
 if(ask.open)ask.append(el);else if(modal.open)modal.append(el);else document.body.append(el);
 toastTimer=setTimeout(()=>el.classList.remove('visible'),3100);
}
function releaseToast(target){const el=target.querySelector('#toast');if(el)document.body.append(el);}
function context(){
 data=book();acmap=new Map(data.accounts.map(a=>[a.id,a]));
 total=Book.calc(data);rows=total.rows;monthly=rows.filter(e=>e.at.startsWith(month));
 plan=Book.budget(data,rows,month,now());report=Book.estimate(data,rows,month,now());
}
function storageLabel(){return demo?'体验账本':Store.state.readOnly?'只读模式':Store.state.legacy?'本地副本':'本机存储';}
function navigation(){
 const link=([k,t,ic])=>`<button type="button" data-cmd="nav" data-key="${k}" ${tab===k?'aria-current="page"':''}>${ico(ic,20)}<span>${t}</span></button>`;
 return `<header class="mast"><div class="shell mast-row"><button class="brand" data-cmd="nav" data-key="home"><img width="38" height="38" src="${LOGO_URL}" alt="">多账户记账本</button>
 <nav aria-label="主导航" class="wide-nav">${nav.map(link).join('')}</nav><div class="tools">
 <button class="local-badge" data-cmd="storage">${ico(demo?'flag':'shield',18)}<span>${storageLabel()}</span></button>
 ${iconBtn('hide',hidden?'hide':'eye',hidden?'显示金额':'隐藏金额','','in-head')}
 ${iconBtn('nav','settings','账本设置','settings','in-head')}</div></div></header>
 <nav aria-label="移动导航" class="mobile-nav">${nav.slice(0,2).map(link).join('')}<button class="mobile-add" data-cmd="entry"><b>${ico('plus',28)}</b><span>记一笔</span></button>${nav.slice(2).map(link).join('')}</nav>`;
}
function monthCtrl(){
 const annual=tab==='reports'&&reportMode==='year';
 return `<div class="period">${iconBtn('shift','prev',annual?'上一年':'上个月','-1')}
 <button class="month-btn" data-cmd="month">${annual?month.slice(0,4)+'年':monthName(month)}${ico('down',15)}</button>
 ${iconBtn('shift','next',annual?'下一年':'下个月','1','',annual?month.slice(0,4)>=now().slice(0,4):month>=now().slice(0,7))}</div>`;
}
function titleBar(){
 const isMonth=['home','list','reports'].includes(tab);
 return `<div class="titlebar"><div class="title-left"><h1>${rules[tab]}</h1>${isMonth?monthCtrl():''}</div>
 <div class="actions">${tab==='accounts'?btn('account','新增账户','plus','primary'):tab==='settings'?btn('backup','导出备份','export','ghost'):btn('import','导入账单','upload','ghost import-act')+btn('entry','记一笔','plus','primary main-add')}</div></div>`;
}
function banner(){
 if(demo)return `<aside class="notice"><span>${ico('flag',16)} 虚构示例 · ${demo.asOf}　改动不会保存</span>${btn('demo-out','退出体验','','subtle')}</aside>`;
 if(Store.fresh)return `<aside class="notice"><span>此位置尚无账本。可直接记第一笔新建账本，已有账本请先恢复备份。</span>${btn('restore','从备份恢复','refresh','subtle')}</aside>`;
 if(Store.state.warning||Store.state.legacy)return `<aside class="notice"><span>${h(Store.state.warning||'正在使用本地副本，建议先导出备份再迁移至主存储。')}</span>${btn('storage','核对来源','','subtle')}</aside>`;
 return '';
}
function paint(top=false){
 if(!book())return;
 context();
 root.removeAttribute('aria-busy');
 root.innerHTML=navigation()+`<main class="shell" id="main">${banner()}${titleBar()}${({home:homePage,list:()=>listPage(),accounts:()=>accountsPage(),reports:()=>reportsPage(),settings:()=>settingsPage()})[tab]()}</main>`;
 if(top)window.scrollTo(0,0);
}
function storageError(reason){
 if(ask.open)answer(false);
 closePanel();
 clearTimeout(toastTimer);$('#toast').classList.remove('visible');$('#toast').textContent='';
 root.removeAttribute('aria-busy');
 root.innerHTML=`<main class="source-choice shell" id="main"><section class="card"><h1>核对账本来源</h1><p>${h(reason)}</p>
 ${sourceInfo()}<div class="actions source-actions">${btn('reload','重新检查','refresh','ghost')}${snapshotButton()}</div></section></main>`;
}

function hero(){
 const s=plan.month,cur=plan.cur;

 const meta=[[cur?'今日净支出':'日均净支出',cur?plan.now:Math.round(s.net/Book.mdays(month))],['本月收入',s.income],['收支结余',s.surplus]];
 return `<section class="hero card">${panorama}<div class="hero-main">
 <div class="metric-label">${cur?'本月净支出':monthName(month)+'净支出'}${iconBtn('hide',hidden?'hide':'eye',hidden?'显示金额':'隐藏金额','','hero-eye')}</div>
 <button data-cmd="to-list" class="hero-amount tabnums" aria-label="查看本月流水">${big(s.net)}</button></div>
 <div class="meta-row">${meta.map(([k,v],i)=>`<button data-cmd="${i===0&&cur?'day':i===1?'view-income':'to-list'}" data-key="${i===0&&cur?now():''}"><span>${k}</span><b class="tabnums">${currency(v)}</b></button>`).join('')}</div></section>`;
}
function budgetCard(){
 const {amount,month:s,left,cur,after,remaining,per}=plan;
 const ratio=amount?Math.min(100,Math.max(0,s.net/amount*100)):0;
 const amountText=left>=0?'剩余预算':'已超预算';
 return `<section class="card budget-card">
 ${head((cur?'本月':Number(month.slice(5))+'月')+'预算',btn('budget',amount?'调整':'设置预算','edit','link'))}
 <button data-cmd="budget" class="budget-body">
 <span class="budget-main"><span>${amount?amountText:'设置每月可用金额'}</span><b class="tabnums">${amount?currency(Math.abs(left)):'未设置'}</b></span>
 <span class="track"><i class="${left<0?'over':''}" style="width:${hidden?0:ratio}%"></i></span>
 <span class="budget-trail"><span>已用 ${currency(s.net)}</span><span>${amount?'共 '+currency(amount):'每月自动沿用'}</span></span></button>
 <div class="quota-row"><div><span>${cur?(remaining<0&&amount?'今日超出':'今天还能花'):'本月日均支出'}</span><b>${cur?(amount?currency(Math.abs(remaining)):'—'):currency(Math.round(s.net/Book.mdays(month)))}</b></div>
 <div><span>${cur?(after?'明起日均':'本月最后一天'):'预算使用率'}</span><b>${cur?(amount&&after?currency(per):'—'):amount&&!hidden?Math.round(s.net/amount*100)+'%':'—'}</b></div>
 ${iconBtn('budget-info','info','查看预算算法')}</div></section>`;
}
function trend(){
 const n=Book.mdays(month),cut=plan.cur?+now().slice(-2):n;
 const days=Array.from({length:n},(_,i)=>({i:i+1,day:month+'-'+pad(i+1),net:0,inc:0,count:0}));
 for(const r of monthly){
   const p=days[+r.at.slice(8,10)-1],s=Book.summary([r]);
   p.net+=s.net;p.inc+=s.income;p.count++;
 }
 const review=new Set(data.reviews.map(x=>x.id));
 const high=Math.max(0,...days.map(x=>x.net)),low=Math.max(0,...days.map(x=>-x.net));
 const has=high+low>0,signed=low>0&&!hidden;
 // Reserve space for small negative values while keeping a shared scale.
 const baseline=signed?Math.min(94,Math.max(6,100*low/(high+low))):0;
 const scale=.93*Math.min(high?(100-baseline)/high:Infinity,signed?baseline/low:Infinity);
 const caption=hidden?'金额已隐藏':!has?'点击日期查看当天流水':
   (high?'最高单日净支出 '+currency(high):'')+(signed?(high?' · ':'')+'绿柱表示净退款':'');
 const value=d=>d.i>cut?'':d.count||review.has(d.day)?currency(d.net):'未核对';
 const tag=d=>short(d.day)+' · '+value(d);
 const toggle=`<div class="seg">${[['bar','趋势'],['calendar','日历']].map(([k,t])=>btn('graph',t,'',graphMode===k?'on':'',k)).join('')}</div>`;
 const first=new Date(month+'-01T00:00:00Z').getUTCDay();
 const calendar=()=>`<div class="calendar">${[...'一二三四五六日'].map(k=>'<span>'+k+'</span>').join('')}${'<i></i>'.repeat((first+6)%7)}
 ${days.map(d=>`<button data-cmd="day" data-key="${d.day}" title="${tag(d)}" class="${d.day===now()?'today':''}" ${d.i>cut?'disabled':''}><b>${d.i}</b><small class="${d.net<0?'pos':''}">${d.i>cut?'':d.count||review.has(d.day)?money(d.net):'·'}</small></button>`).join('')}</div>${hint('圆点代表尚未核对。选中一天可补记，或确认当天没有支出。')}`;
 const graph=()=>`<div class="plot-wrap">
 <div class="plot-caption">${caption}</div>
 <div class="plot${signed?' signed':''}" style="--days:${n};--zero:${baseline}%">
 ${days.map(d=>`<button aria-label="${tag(d)}" data-tip="${tag(d)}" data-cmd="day" data-key="${d.day}" ${d.i>cut?'disabled':''} class="bar-slot ${d.day===now()?'today':''} ${signed&&d.net<0?'negative':''} ${d.net===0||hidden?'nil':''}">
 <i style="height:${d.net&&!hidden?Math.max(3,Math.abs(d.net)*scale):3}%"></i><span>${d.day===now()||((d.i===1||d.i%5===0)&&(!plan.cur||Math.abs(d.i-cut)>2))?d.i:''}</span></button>`).join('')}
 </div>
 ${!has&&!hidden?`<div class="no-bars">${ico('chart',24)}<span>${monthly.length?'本月还没有净支出':'记一笔，看看每天的钱花在哪'}</span></div>`:''}
 <div class="graph-tip" hidden></div></div>`;
 return `<section class="card trend">${head('每日净支出',toggle)}${graphMode==='bar'?graph():calendar()}</section>`;
}
function assetCard(){
 const list=data.accounts.filter(a=>!a.archived||total.balances[a.id]!==0);
 return `<section class="card assets">${head('我的账户',btn('nav','管理账户','','link','accounts'))}
 <div class="total-row"><span>总资产</span><b class="tabnums">${currency(total.total)}</b></div>
 <div class="asset-list">${list.slice(0,5).map(a=>`<button data-cmd="acc-detail" data-key="${a.id}">${accountIcon(a)}<span>${h(a.name)}</span><b>${currency(total.balances[a.id])}</b>${ico('next',15)}</button>`).join('')}</div>
 ${list.length>5?btn('nav','全部 '+list.length+' 个账户','','link','accounts'):''}</section>`;
}
function homePage(){
 const emptyStart=!rows.length&&!data.accounts.some(a=>a.opening||a.start);
 return `<div class="dashboard"><div class="primary-grid">${hero()}${budgetCard()}</div>
 ${emptyStart?`<div class="welcome"><div>${ico('wallet',22)}<span>设置起始余额，记账后就能看到各账户还剩多少。</span></div><div>${btn('demo-in','体验示例','','link')}${btn('opening','设置期初余额','','secondary')}</div></div>`:''}
 <div class="secondary-grid">${trend()}${assetCard()}</div>
 <section class="card recent">${head('最近流水',btn('to-list','查看全部','','link'))}
 ${monthly.length?monthly.slice(-6).reverse().map(r=>entryRow(r,true)).join(''):empty('本月暂无流水','手动记账，或导入微信和支付宝账单。',btn('entry','记一笔','plus','secondary'))}</section></div>`;
}

// 流水、月报、账户与设置
function kpis(list){
 return `<div class="kpis">${list.map(([k,v,key])=>`<div><span>${h(k)}</span><b class="${key||''}">${v}</b></div>`).join('')}</div>`;
}
function categories(s){
 if(!s.cats.length)return empty('暂无分类支出','记录消费后可以查看分类占比。','','report');
 const big=Math.max(...s.cats.map(x=>Math.abs(x[1])));
 return `<div class="cats">${s.cats.map(([name,v],i)=>`<button data-cmd="by-cat" data-key="${h(name)}">
 <span>${h(name)}</span><span class="track"><i class="${i===0?'over':''}" style="width:${hidden?0:Math.abs(v)/big*100}%"></i></span>
 <b>${currency(v)}</b><small>${s.net>0&&!hidden?(v/s.net*100).toFixed(1)+'%':'—'}</small>
 </button>`).join('')}</div>`;
}
function reportMonth(){
 const s=plan.month;
 const tipText=report.gaps.length?'含跨期估值变动 '+currency(report.across,true)+'，因缺少月初或上月末估值，未计入本月盈亏。':'';
 const stale=report.stale.length?'待更新估值 · '+h(report.stale.join('、'))+(report.last.length?'，最近估值 '+report.last.slice().sort().at(-1):'')+'。':'';
 const byDay=new Map();
 for(const r of monthly){const d=r.at.slice(0,10);if(!byDay.has(d))byDay.set(d,[]);byDay.get(d).push(r);}
 for(const item of data.reviews)if(item.id.startsWith(month)&&!byDay.has(item.id))byDay.set(item.id,[]);
 return `<section class="card report-summary">${kpis([['本月净支出',currency(s.net),'red'],['消费与手续费',currency(s.expense)],['退款到账',currency(s.refund)],['本月收入',currency(s.income),'pos'],['收支结余',currency(s.surplus)],['投资盈亏',report.gaps.length&&!report.profit?'待核对':currency(report.profit,true)]])}
 ${tipText||stale?tip(tipText+stale):''}</section>
 <div class="two-col gap-top">${trend()}<section class="card">${head('支出分类',btn('to-list','账单明细','','link'))}${categories(s)}</section></div>
 <section class="card gap-top">${head('每日收支',btn('export-report','导出月报','export','link'))}
 ${byDay.size?`<div class="table-row ledger-thead"><span>日期</span><span>收入</span><span>净支出</span><span>结余</span></div>
 ${[...byDay.keys()].sort().reverse().map(d=>{const t=Book.summary(byDay.get(d));return `<button data-cmd="day" data-key="${d}" class="table-row"><span>${short(d)}</span><span>${money(t.income)}</span><span>${money(t.net)}</span><b>${money(t.surplus)}</b></button>`;}).join('')}`:empty('本月暂无收支','可以导入当月账单或补记一笔。')}
 ${hint('净支出为消费与手续费减去到账退款。转账本金、证券估值不计入日常收支。仅显示已有记录或已核对的日期。')}</section>`;
}
function annualData(){
 return Array.from({length:12},(_,j)=>{
   const m=month.slice(0,4)+'-'+pad(j+1),list=rows.filter(r=>r.at.startsWith(m));
   return {m,summary:Book.summary(list),complete:list.length||data.reviews.some(r=>r.id.startsWith(m)),future:m>now().slice(0,7)};
 });
}
function reportsPage(){
 const y=month.slice(0,4),s=Book.summary(rows.filter(r=>r.at.startsWith(y)));
 const controls=`<div class="report-tabs"><div class="seg">${btn('report-mode','按日看','',''+(reportMode==='month'?'on':''),'month')}${btn('report-mode','按月汇总','',''+(reportMode==='year'?'on':''),'year')}</div>${btn('export-report','导出报表','export','link')}</div>`;
 if(reportMode==='month')return controls+reportMonth();
 const annual=annualData(),m=Math.max(1,...annual.map(a=>Math.abs(a.summary.net)));
 return controls+`<section class="card">${kpis([['全年净支出',currency(s.net),'red'],['全年收入',currency(s.income),'pos'],['全年结余',currency(s.surplus)],['退款到账',currency(s.refund)]])}</section>
 <section class="card gap-top">${head(y+' 年每月收支','','选择月份查看每日明细，未记录月份不作零支出处理。')}
 <div class="table-row ledger-thead"><span>月份</span><span>收入</span><span>净支出</span><span>结余</span></div>
 ${annual.map(a=>`<button class="table-row" data-cmd="annual-month" data-key="${a.m}" ${a.future?'disabled':''}><span>${Number(a.m.slice(-2))} 月</span>
 ${a.complete?`<span>${money(a.summary.income)}</span><span class="red">${money(a.summary.net)}</span><b>${money(a.summary.surplus)}</b>
 <i class="month-line" style="width:${hidden?0:Math.abs(a.summary.net)/m*100}%"></i>`:`<span class="no-record">${a.future?'尚未开始':'暂无记录'}</span>`}</button>`).join('')}</section>`;
}
const menu=(cmd,title,sub,ic,key='')=>`<button data-cmd="${cmd}" data-key="${h(key)}"><span class="menu-icon">${ico(ic,21)}</span><span><b>${h(title)}</b><small>${h(sub)}</small></span>${ico('next',17)}</button>`;
function settingsPage(){
 const last=data.checks.slice().sort(Book.order).at(-1);
 return `<div class="settings-grid">
 <section class="card menu">${head('记账偏好')}
 ${menu('opening','账户与期初余额','金额按人民币记账，日期使用北京时间','wallet')}
 ${menu('budget','月预算',plan.amount?monthName(month)+' · '+currency(plan.amount):'设置目标后查看每日额度','target')}
 ${menu('reminder','日终提醒',Store.getPref('reminder')?'打开账本时，'+Store.getPref('reminder')+' 后提醒':'关闭 · 仅在打开账本时提醒','clock')}
 ${menu('demo-in',demo?'退出体验':'体验示例','不写入真实账本，退出后丢弃示例改动','flag')}
 </section>
 <section class="card menu">${head('账单与核对')}
 ${menu('import','导入账单','微信支付 XLSX / CSV、支付宝 CSV','upload')}
 ${menu('history','导入历史',data.batches.length+' 个批次 · 查看与撤销','clock')}
 ${menu('rules','支付方式对应账户',data.rules.length+' 条已记住的对应关系','bank')}
 ${menu('resume','继续核对',last?'最近核对 '+last.at.slice(0,10)+' · 各账户分别核对':'选择补账日期或从今天继续','check')}
 </section>
 <section class="card menu">${head('本地数据')}
 ${menu('storage','本机存储',storageLabel()+' · '+data.entries.length+' 笔流水','wallet')}
 ${menu('backup','完整备份','保存含账户、预算、关联关系的 JSON 文件','shield')}
 ${menu('restore','从备份恢复','先核对笔数和余额，再决定是否替换','refresh')}
 ${menu('export-all','导出全部流水','CSV 明细适合在表格中查看','export')}
 </section>
 <section class="card menu">${head('数据管理')}
 ${menu('guide','使用说明','起算、导入、退款、备份与隐私','book')}
 ${menu('hide',hidden?'显示金额':'隐藏金额','只遮住页面中的金额，编辑时仍会显示','eye')}
 ${menu('clear','清空账本','清空所有账户、收支与导入记录','trash')}
 </section></div>`;
}

const rowAmount=r=>r.type==='value'?r.delta:r.type==='transfer'?r.amount:r.change;
const rowName=r=>r.type==='transfer'?'账户转账':r.type==='value'?'更新证券总资产':r.type==='refund'?'退款 · '+r.category:r.merchant||r.note||r.category;
const pathName=r=>r.type==='transfer'?account(r.account).name+' 转至 '+account(r.to).name:account(r.account).name;
const showSource=r=>r.source?r.source+'导入':'手动记录';
function entryRow(r,showDate=false){
 const desc=[pathName(r),r.channel&&r.channel!==account(r.account).name?r.channel:'',r.type==='transfer'&&r.fee?'手续费 '+currency(r.fee):''].filter(Boolean).join(' · ');
 return `<button class="ledger-row" data-cmd="detail" data-key="${r.id}">
 ${entryIcon(r)}<span class="entry-text"><b>${h(rowName(r))}</b><small>${h(desc)}</small></span>
 <span class="row-tag">${h(r.type==='value'||r.type==='transfer'?types[r.type]:r.category)}</span>
 <span class="row-date">${showDate?short(r.at)+' ':''}${r.at.slice(11,16)}</span>
 <span class="entry-amt ${r.type==='transfer'?'neutral':rowAmount(r)>0?'pos':''}">${r.type==='transfer'?'转 ':''}${currency(rowAmount(r),r.type!=='transfer')}<small>${h(signName[r.type])}</small></span>${ico('next',15)}</button>`;
}
function filtered(){
 const f=filters,q=f.search.trim().toLowerCase();
 return rows.filter(r=> (f.all||r.at.startsWith(month))&&(!f.type||r.type===f.type)&&(!f.day||r.at.startsWith(f.day))
  &&(!f.source||f.source===(r.source||'手动'))&&(!f.category||r.category===f.category||(f.category==='手续费'&&r.fee))
  &&(!f.account||r.account===f.account||r.to===f.account)&&(!q||[r.note,r.merchant,r.category,Book.displayNumber(r),r.refundNo,r.orderNo,r.legacyNumber,r.channel,r.status,pathName(r),r.at,Book.decimal(r.amount)].join(' ').toLowerCase().includes(q))).reverse();
}
function ledgerGroups(){
 const records=filtered(),s=Book.summary(records),out=new Map();
 for(const r of records.slice(0,limit)){
   const date=r.at.slice(0,10);
   if(!out.has(date))out.set(date,[]);
   out.get(date).push(r);
 }
 const header=`<div class="filtered-summary"><span>${filters.all?'全部日期':filters.day?short(filters.day):monthName(month)} · ${records.length} 笔</span><span>收入 <b class="pos">${currency(s.income)}</b></span><span>净支出 <b>${currency(s.net)}</b></span></div>`;
 const picked=filters.day,reviewed=Book.get(data.reviews,picked);
 const dayTools=picked?`<div class="day-tools"><strong>${dayName(picked)}</strong><div>${btn('entry','补记','plus','link',picked)}${btn('review-day',reviewed?'已核对':'确认当天记录',reviewed?'check':'calendar','link',picked)}${iconBtn('clear-filter','close','退出单日')}</div></div>`:'';
 if(!records.length)return header+dayTools+empty(picked&&reviewed?'已核对，当天无匹配记录':'没有找到符合条件的流水',picked&&!reviewed?'当天尚未核对，未记录的收支可以在这里补记。':'更换筛选条件或记一笔。',btn('clear-filter','清除筛选','refresh','ghost'));
 return header+dayTools+[...out].map(([day,list])=>{
  const values=Book.summary(records.filter(r=>r.at.startsWith(day)));
  return `<div class="ledger-group"><div class="day-label"><span>${dayName(day)} ${filters.all?day.slice(0,4)+'年':''}</span><span>收入 ${currency(values.income)}　净支出 ${currency(values.net)}</span></div>${list.map(r=>entryRow(r)).join('')}</div>`;
 }).join('')+(records.length>limit?`<div class="center">${btn('more','再看 '+Math.min(60,records.length-limit)+' 笔','down','ghost')}</div>`:'');
}
function listPage(){
 const f=filters,allCats=[...new Set([...rows.map(r=>r.category).filter(Boolean),'手续费'])];
 return `<section class="card list-card"><div class="searchbar">
 <div class="searchbox">${ico('search',18)}${input('query',f.search,'type="search" placeholder="搜索商户、备注、单号或金额" aria-label="搜索流水"')}</div>
 ${btn('export-list','导出明细','export','ghost')}</div>
 <div class="filters">
 ${select('scope',[['','当月'],['all','全部日期']],f.all?'all':'','aria-label="日期范围"')}
 ${select('account',[['','所有账户'],...data.accounts.map(a=>[a.id,a.name])],f.account,'aria-label="筛选账户"')}
 ${select('type',[['','所有类型'],...Object.entries(types)],f.type,'aria-label="筛选类型"')}
 ${select('category',[['','所有分类'],...allCats],f.category,'aria-label="筛选分类"')}
 ${select('source',[['','所有来源'],'手动','微信支付','支付宝'],f.source,'aria-label="筛选来源"')}
 ${btn('clear-filter','重置','refresh','link')}</div><div id="results">${ledgerGroups()}</div></section>`;
}
function accountCard(a){
 const id=a.id,stock=a.kind==='stock',sum=total.balances[id],v=total.lastValue[id];
 const last=data.checks.filter(c=>c.account===id).sort(Book.order).at(-1);
 let status=stock?(v?'最近估值 '+v.at.slice(0,10):'尚未更新估值'):last?'核对至 '+last.at.slice(0,10):'尚未对账';
 return `<article class="card acc-card ${a.archived?'archived':''}"><div class="account-title">${accountIcon(a)}
 <div><h2>${h(a.name)}</h2><small>${a.archived?'已停用':h(status)}</small></div>${iconBtn('account','edit','编辑'+a.name,id)}</div>
 <button class="big-number" data-cmd="acc-detail" data-key="${id}">${currency(sum)}</button>
 ${stock&&v?hint('最近一次估值变动 '+currency(v.delta,true)+'，已单列盈亏。'):hint('期初 '+currency(a.opening)+' · '+rows.filter(r=>r.account===id||r.to===id).length+' 笔变动')}
 <div class="split-actions">${btn('acc-list','流水','list','link',id)}
 ${a.archived?btn('toggle-account','重新启用','refresh','link',id):btn('transfer','转账','transfer','link',id)+btn(stock?'value':'reconcile',stock?'更新估值':'对账',stock?'chart':'check','link',id)}</div></article>`;
}
function accountsPage(){
 const accounts=data.accounts.filter(a=>!a.archived),arch=data.accounts.filter(a=>a.archived);
 const investment=data.accounts.filter(a=>a.kind==='stock').reduce((s,a)=>s+total.balances[a.id],0);
 return `<section class="card asset-summary">
 <div><h2>账户总资产</h2><b class="big-number">${currency(total.total)}</b></div>
 <div><span>非证券账户</span><b>${currency(total.total-investment)}</b></div><div><span>证券账户</span><b>${currency(investment)}</b></div>
 <div class="actions">${btn('opening','期初余额','edit','ghost')}${btn('transfer','转一笔','transfer','secondary')}</div></section>
 <div class="accounts-grid">${accounts.map(accountCard).join('')}</div>
 ${arch.length?`<h2 class="area-title">已停用账户</h2><div class="accounts-grid">${arch.map(accountCard).join('')}</div>`:''}
 <section class="card gap-top">${head('最近对账',btn('pair','配成转账','transfer','link'))}
 ${data.checks.length?data.checks.slice().sort(Book.order).reverse().slice(0,12).map(c=>`<div class="kv"><span>${h(account(c.account).name)}<small>　${c.at.slice(0,16)}</small></span><strong>${currency(c.amount)}　已核对</strong></div>`).join(''):hint('在账户中填入同一时点的真实余额，差额归零后确认。改动旧账会重新打开受影响的核对区间。')}</section>`;
}

// 表单与编辑
let formHandler=null,draft=null,decision=null,modalBook=null;
function closePanel(){
 releaseToast(modal);
 modal.close();modal.innerHTML='';activeModal='';formHandler=null;modalBook=null;openVersion++;
}
function showPanel(title,body,handler=null,submit='保存',opts={}){
 releaseToast(modal);activeModal=opts.kind||'common';formHandler=handler;openVersion++;
 modalBook=book();modalSnapshot=modalBook;
 modal.className=opts.wide?'dialog-wide':'';
 modal.innerHTML=`<div class="sheet-head"><h2 id="sheetTitle">${h(title)}</h2>${iconBtn('close','close','关闭')}</div>
 <form id="sheet"><div class="sheet-body">${body}<p class="error" role="alert" hidden></p></div>
 ${handler?`<footer class="sheet-actions">${opts.extra||btn('close','取消','','ghost')}<button class="btn primary" type="submit">${h(submit)}</button></footer>`:''}</form>`;
 if(!modal.open)modal.showModal();
 modal.querySelector('.sheet-body').scrollTop=0;
 if(opts.focus){const f=modal.querySelector(opts.focus);if(f){f.focus({preventScroll:true});f.select?.();}}
}
function confirmIt(title,message,action='确认',danger=false){
 return new Promise(ok=>{
   releaseToast(ask);
   ask.innerHTML=`<div class="sheet-head"><h2 id="askTitle">${h(title)}</h2></div><div class="ask-body">${h(message)}</div><footer class="sheet-actions">${btn('deny','取消','','ghost')}${btn('agree',action,'',danger?'danger':'primary')}</footer>`;
   decision=ok;ask.showModal();
 });
}
function answer(value){releaseToast(ask);ask.close();if(decision)decision(value);decision=null;}
function err(e){
 const box=modal.querySelector('.error');
 if(!modal.open||!box){toast(e.message||String(e));return;}
 box.textContent=e.message||String(e);box.hidden=false;box.scrollIntoView({block:'nearest'});
}
function assertUser(ok,message){if(!ok)throw Error(message);}
async function update(mutator,msg='已保存',options={}){
 if(!options.current&&modal.open&&modalBook&&modalBook!==book()&&!Book.equal(modalBook,book()))throw Error('账本已有新内容，请关闭后重新核对再保存。');
 const d=Book.clone(book()),stamp=Store.state.stamp;
 mutator(d);
 Book.validate(d);
 if(demo)demo.doc=d;else await Store.save(d,stamp);
 if(!options.keep)closePanel();
 paint();if(msg)toast(!demo&&Store.state.warning||msg);
}
function detail(id){
 const r=Book.get(rows,id);
 assertUser(r,'该记录已更新，请刷新。');
 const orig=Book.get(rows,r.ref),remaining=r.amount-(total.paidBack[id]||0);
 const list=[['实际账户',pathName(r)],['发生时间',r.at],['类别',r.category||types[r.type]],['支付渠道',r.channel],['交易对方',r.merchant],['备注',r.note],['来源',showSource(r)+(r.profile?' · '+r.profile:'')],['交易单号',Book.displayNumber(r)],['原订单号',r.orderNo],['退款流水号',r.refundNo],['旧版单号',r.legacyNumber],['平台状态',r.status],['对方流水号',r.peer?.number],['手续费',r.fee?currency(r.fee):''],['证券总资产',r.type==='value'?currency(r.amount):''],['关联消费',orig?rowName(orig)+' · '+currency(orig.amount):''],['累计已退',total.paidBack[id]?currency(total.paidBack[id]):'']];
 showPanel(types[r.type]+'详情',`<div class="detail-sum">${entryIcon(r)}<strong>${currency(rowAmount(r),r.type!=='transfer')}</strong><span>${h(rowName(r))}</span></div>
 <div class="details">${list.filter(([,v])=>v).map(([k,v])=>kv(k,v)).join('')}</div>
 <div class="actions end">${btn('delete-entry','删除','trash','danger',id)}
 ${r.type==='expense'&&remaining>0?btn('refund','记退款','refund','ghost',id):''}
 ${orig?btn('detail','原消费','','ghost',orig.id):''}${btn('entry-edit','修改','edit','primary',id)}</div>`);
}
const kv=(k,v)=>`<div class="kv"><span>${h(k)}</span><strong>${h(v)}</strong></div>`;
const amtInput=(name,value='',ph='0.00')=>input(name,value,'inputmode="decimal" autocomplete="off" maxlength="17" placeholder="'+ph+'"');
function dateFields(at){
 return `<div class="fields date-fields">${field('日期',input('date',at.slice(0,10),'type="date" required max="'+now()+'" min="1900-01-01"'))}${field('时间',input('time',at.slice(11,16),'type="time" required'))}</div>`;
}
function readTime(f,old){
 const at=f.date+' '+f.time;return at===old?.slice(0,16)?old:at+':00';
}
function activeAccounts(){
 return data.accounts.filter(a=>!a.archived);
}
function refundable(d,editing=''){
 const taken={};for(const r of d.entries)if(r.type==='refund'&&r.id!==editing)taken[r.ref]=(taken[r.ref]||0)+r.amount;
 return d.entries.filter(r=>r.type==='expense'&&r.amount>(taken[r.id]||0)).sort(Book.order).reverse().map(e=>({...e,remain:e.amount-(taken[e.id]||0)}));
}
const refundOptions=(d,edit='',event=null)=>[['','选择原支出'],...refundable(d,edit)
 .filter(e=>!event||Book.canRefund(e,event))
 .map(e=>[e.id,e.at.slice(0,10)+' '+rowName(e).slice(0,22)+' · 可退 '+currency(e.remain)+(event&&e.source?' · '+e.source+' '+(e.profile||'本人')+' '+(e.number||''):'')])];

function entry(type='expense',params={}){
 const old=Book.get(data.entries,params.edit);
 const list=activeAccounts(),def=Store.getPref('last')||'ali';
 let accountId=params.account||list.find(a=>a.id===def)?.id||list[0].id;
 if(type==='value')accountId=params.account||list.find(a=>a.kind==='stock')?.id;
 if(type==='value'&&!accountId)return editAccount('', 'stock');
 if(type==='transfer'&&list.length<2&&!old)throw Error('请先新增第二个账户。');
 const original=Book.get(data.entries,params.ref);
 const at=params.date?params.date+dateTime().slice(10):dateTime();
 draft={type,account:original?.account||accountId,to:list.find(a=>a.id!==accountId)?.id,ref:params.ref||'',at,amount:'',category:Store.getPref('cat'+type,groups[type]?.[0]||''),note:'',channel:original?.channel||'',...old,
   value:old?Book.decimal(old.amount):'',cost:old?.fee?Book.decimal(old.fee):'',edit:old?.id||''};
 if(original)draft.value=Book.decimal(original.amount-(total.paidBack[original.id]||0));
 renderEntry();
}
function readDraft(){
 const f=Object.fromEntries(new FormData($('#sheet')));
 const {amountText,feeText,date,time,catCustom,category,account,to,ref,note,channel}=f;
 draft={...draft,value:amountText,cost:feeText,at:readTime(f,draft.at),account:account||'',to:to||'',ref:ref||'',note:note||'',channel:channel||'',category:category==='_custom'?catCustom?.trim():category||''};
}
function renderEntry(){
 const d=draft,t=d.type,isValue=t==='value',transfer=t==='transfer',refund=t==='refund',normal=t==='expense'||t==='income',editing=!!d.edit;
 const cats=normal?[...new Set([...groups[t],...rows.filter(e=>e.type===t).map(e=>e.category),d.category].filter(Boolean))]:[];
 const accountChoices=accChoices(d.account,isValue?'stock':'');
 if(!accountChoices.some(e=>e[0]===d.account))d.account=accountChoices[0]?.[0]||'';
 const targets=accChoices(d.to).filter(a=>a[0]!==d.account);
 if(transfer&&!targets.some(a=>a[0]===d.to))d.to=targets[0]?.[0]||'';
 const payKinds=[['','未指定'],'微信支付','支付宝','银行卡','现金','其他'];
 if(d.channel&&!payKinds.includes(d.channel))payKinds.push(d.channel);
 const body=`${!editing&&!isValue?`<div class="seg type-tabs">${['expense','income','transfer','refund'].map(k=>btn('entry-type',types[k],'',k===t?'on':'',k)).join('')}</div>`:''}
 ${refund?field('原消费',select('ref',refundOptions(data,d.edit,d.refundEvent?{...d,at:'9999'}:null),d.ref,'required')):''}
 <label class="money-entry"><span>${isValue?'证券总资产（持仓市值和账户现金合计）':types[t]+'金额'}</span><div><b>¥</b>${amtInput('amountText',d.value)}</div></label>
 ${normal?`<div class="chip-section"><div class="label">分类</div><div class="choice-row">${cats.map(k=>`<label><input type="radio" name="category" value="${h(k)}" ${d.category===k?'checked':''}><span>${h(k)}</span></label>`).join('')}<label><input type="radio" name="category" value="_custom"><span>＋ 自定义</span></label></div>
 <div id="custom-box" hidden>${input('catCustom','','maxlength="24" placeholder="输入新分类"')}</div></div>`:''}
 <div class="fields">${field(transfer?'转出账户':isValue?'证券账户':t==='expense'?'实际扣款账户':'实际入账账户',select('account',accountChoices,d.account,'required'))}
 ${transfer?field('转入账户',select('to',targets,d.to,'required')):isValue?field('当前账面余额',`<output id="before-value">${currency(total.balances[d.account])}</output>`):field('支付渠道',select('channel',payKinds,d.channel))}</div>
 ${transfer?field('转出方手续费（选填）',amtInput('feeText',d.cost||'')):''}
 ${dateFields(d.at)}
 ${field('备注（选填）',input('note',d.note,'maxlength="240" placeholder="商户、用途或其他说明"'))}
 <div id="entry-hint"></div>
 ${editing&&d.source?hint('保留平台单号和来源，重新导入时核对金额和状态。'):''}`;
 showPanel(editing?'修改'+types[t]:isValue?'更新证券估值':'记一笔',body,()=>saveEntry(false),editing?'保存修改':isValue?'保存估值':'保存'+types[t],{kind:'entry',focus:'[name="amountText"]',extra:!editing&&normal?btn('save-next','保存并再记','','ghost'):''});
 entryHint();
}
function entryHint(){
 if(activeModal!=='entry')return;
 const f=Object.fromEntries(new FormData($('#sheet'))),a=account(f.account);
 let msg='';
 if(draft.type==='value'){
   let n=null;try{n=Book.cents(f.amountText);}catch{}
   const at=readTime(f,draft.at),until=Book.calc({...data,entries:data.entries.filter(e=>e.id!==draft.edit)},at).balances[f.account]||0;
   $('#before-value').textContent=currency(until);
   msg=n===null?'填写证券账户总资产，资金转入和转出请另记为账户转账。':'本次估值变动 '+currency(n-until,true)+'，不计日常收支。';
 }else if(draft.type==='transfer')msg='本金不计收支，仅手续费计入支出。';
 else if(draft.type==='refund'){
   const r=refundable(data,draft.edit).find(x=>x.id===f.ref);
   msg=r?'可退 '+currency(r.remain)+'，按到账日期冲减原分类。':'请先选择原消费，如未记过该笔支出，请先补记。';
 }else if(f.channel&&['微信支付','支付宝'].includes(f.channel))msg='只变动'+h(a.name)+'的余额，'+h(f.channel)+'记录为支付渠道。';
 else msg='所选账户当前余额 '+currency(total.balances[f.account]||0);
 $('#entry-hint').innerHTML=hint(msg);
}
async function saveEntry(next=false){
 readDraft();const d=draft,old=Book.get(data.entries,d.edit),t=d.type;
 const e={...old,id:d.edit||Book.id(),type:t,amount:Book.cents(d.value),at:d.at,order:old?.order||Date.now(),account:d.account,channel:d.channel||'',note:d.note.trim(),category:d.category||''};
 if(t==='value'&&data.entries.some(r=>r.id!==e.id&&r.type==='value'&&r.account===e.account&&r.at===d.at))throw Error('同一时点已有估值，请修改原记录或选择新时间。');
 if(t==='transfer'){e.to=d.to;e.fee=Book.cents(d.cost||'0');}
 if(t==='refund'){e.ref=d.ref;assertUser(e.ref,'请选择原消费。');}
 if(t==='expense'||t==='income')assertUser(e.category&&e.category!=='_custom','请选择或填写分类。');
 if(!old){
    const maybe=rows.find(a=>a.source&&Book.near(a,e));
    if(maybe&&!await confirmIt('可能已经导入过',maybe.at.slice(0,16)+' '+rowName(maybe)+' '+currency(maybe.amount)+'。仍要新记一笔吗？','保留两笔'))return;
 }
 if(old){
    const after={...data,entries:data.entries.map(a=>a.id===old.id?e:a)};
    Book.validate(after);const calc=Book.calc(after);
    const changes=data.accounts.filter(a=>calc.balances[a.id]!==total.balances[a.id]).map(a=>a.name+' '+currency(total.balances[a.id])+' 改为 '+currency(calc.balances[a.id]));
    if(changes.length&&!await confirmIt('确认修改这笔账？',changes.join('\n')+'\n相关统计和对账状态将重新计算。','保存修改'))return;
 }
 await update(b=>{
   Book.put(b.entries,e);Book.uncheck(b,[old,e].filter(Boolean));
 },old?'修改已保存':'已记'+types[t]+' '+currency(e.amount));
 if(!demo&&['expense','income'].includes(t)){Store.pref('last',d.account);Store.pref('cat'+t,d.category);}
 if(next)entry(t,{account:d.account,date:d.at.slice(0,10)});
}
async function removeEntry(id){
 const target=Book.get(data.entries,id);assertUser(target,'找不到记录。');
 assertUser(!data.entries.some(a=>a.ref===id),'还有关联退款，请先核对或移除退款记录。');
 const test=Book.calc({...data,entries:data.entries.filter(a=>a.id!==id)});
 const diff=data.accounts.filter(a=>test.balances[a.id]!==total.balances[a.id]).map(a=>a.name+' 将变为 '+currency(test.balances[a.id]));
 if(!await confirmIt('删除这笔'+types[target.type]+'？',rowName(target)+' '+currency(target.amount)+'\n'+diff.join('\n')+'\n关联统计将重新计算。','删除',true))return;
 await update(b=>{Book.put(b.entries,null,id);Book.remember(b,target);Book.uncheck(b,[target]);},'记录已删除');
}

function budgetForm(){
 const existing=Book.get(data.budgets,month);
 showPanel(monthName(month)+'预算',`<label class="money-entry"><span>月度总预算</span><div><b>¥</b>${amtInput('amount',plan.amount?Book.decimal(plan.amount):'')}</div></label>
 ${tip('从所选月份开始生效，后续月份沿用，直到你设置其他金额。余额不结转，收入不会增加额度。填 0 可停用。')}
 ${plan.from&&plan.from!==month?hint('正在沿用 '+monthName(plan.from)+' 的设置。'):''}
 ${existing?btn('reset-budget','移除此月设置，沿用上一期','','link'):''}`,async f=>{
   const amount=Book.cents(f.amount);assertUser(amount>=0,'预算不能为负数。');
   await update(b=>Book.put(b.budgets,{id:month,amount}),'预算已更新');
 },'保存预算',{focus:'[name=amount]'});
}
function budgetInfo(){
 const p=plan,n=p.after+1;
 showPanel('每日额度怎么算',`<div class="details">
 ${kv('月度预算',p.amount?currency(p.amount):'未设置')}${kv('本月净支出',currency(p.month.net))}
 ${p.amount?kv('本月剩余',currency(p.left)):''}
 ${p.amount&&p.cur?kv('今日起始额度',currency(p.quota))+kv('今日净支出',currency(p.now))+kv(p.remaining<0?'今日超出':'今天还能花',currency(Math.abs(p.remaining)))+(p.after?kv('明起日均',currency(p.per)):''):''}</div>
 ${tip('今天的起始额度等于月预算减去截至昨天的净支出，再除以含今天的剩余天数。再扣掉今日净支出。若前几天已经超支，今天的退款会先补足超支部分。')}
 ${hint('明起日均按今天不再消费计算。两项额度共用同一笔钱，不能相加。月底最后一天不显示明起日均。')}
 ${p.cur&&p.amount&&p.after?hint('今天起共有 '+n+' 天，若今天不再消费，余下 '+p.after+' 天平均每天可花 '+currency(p.per)+'。'):''}
 ${btn('budget','设置预算','edit','primary wide')}`);
}
function chooseMonth(){
 const y=+month.slice(0,4),max=+now().slice(0,4);
 const yy=Array.from({length:max-1899},(_,i)=>String(max-i));
 showPanel('选择月份',`<div class="fields">${field('年份',select('year',yy,y))}${field('月份',select('mth',Array.from({length:12},(_,i)=>[pad(i+1),(i+1)+' 月']),month.slice(5)))}</div>
 ${btn('current-month','回到本月','calendar','link')}`,f=>{
 const m=f.year+'-'+f.mth;assertUser(m<=now().slice(0,7),'请选择本月或以前的月份。');closePanel();gotoMonth(m);
 },'查看');
}
function opening(){
 const arr=activeAccounts();
 const chosen=arr.find(a=>a.start)?.start;
 const defaultDate=(chosen||month+'-01').slice(0,10);
 showPanel('设置期初余额',`${tip('填写开始记账之前的余额。若打算导入本月账单，请填写月初余额。没有余额的账户填 0，证券填写含现金总资产。')}
 <div class="fields">${field('统一起算日',input('start',defaultDate,'type="date" required max="'+now()+'"'))}${field('起算时间',input('time',(chosen||'').slice(11,16)||'00:00','type="time" required'))}</div>
 ${arr.map(a=>`<label class="open-row">${accountIcon(a)}<span>${h(a.name)}</span>${amtInput('amount-'+a.id,Book.decimal(a.opening))}</label>`).join('')}
 ${hint('这里统一修改所有启用账户。单个账户可以在账户页分别调整。早于起算时间的交易不能入账。')}`,async f=>{
   const t=f.start+' '+f.time+':00';
   if(data.entries.length&&!await confirmIt('修改所有启用账户的起点？','已有流水会保留，更改起点后将重算余额，并移除受影响的对账确认。'))return;
   await update(b=>{
     const changed=[];
     for(const a of b.accounts.filter(a=>!a.archived)){
       const v=Book.cents(f['amount-'+a.id]||'0');
       if(a.opening!==v||a.start!==t)changed.push(a.id);
       a.opening=v;a.start=t;
     }
     Book.uncheck(b,[],changed);
   },'期初余额已保存，不计入收入');
 },'保存期初余额');
}

function editAccount(id='',kind='bank'){
 const a=Book.get(data.accounts,id);
 const used=id&&data.entries.some(r=>r.account===id||r.to===id);
 const stockUsed=used&&data.entries.some(r=>r.account===id&&r.type==='value');
 const start=a?.start||'';
 showPanel(a?'编辑账户':'新增账户',`${field('账户名称',input('name',a?.name,'required maxlength="28" placeholder="如 招商银行 1234"'))}
 ${field('账户类型',select('kind',stockUsed?[['stock','证券']]:Object.entries(kinds),a?.kind||kind))}
 ${field('期初余额（元）',amtInput('opening',a?Book.decimal(a.opening):''))}
 <div class="fields">${field('起算日期（可留空）',input('start',start.slice(0,10),'type="date" max="'+now()+'"'))}${field('起算时间',input('time',start.slice(11,16)||'00:00','type="time" required'))}</div>
 ${hint('日期留空时允许补录任意历史账单。银行卡只需填写简称和尾号，请不要输入完整卡号。')}
 ${a?`<div class="actions">${btn('toggle-account',a.archived?'重新启用':'停用账户','','link',id)}${!used?btn('remove-account','移除账户','','danger sm',id):''}</div>`:''}`,async f=>{
   const name=f.name.trim(),amount=Book.cents(f.opening||'0');
   assertUser(name,'请填写账户名称。');assertUser(!/\d{12,}/.test(name.replace(/[\s-]/g,'')),'请只填写卡号后四位。');
   const acc={...a,id:id||Book.id(),name,kind:f.kind,opening:amount,start:f.start?f.start+' '+f.time+':00':''};
   if(a&&used&&(a.opening!==amount||acc.start!==a.start)&&!await confirmIt('重算账户余额？','保留原有流水并清除受影响的对账确认。'))return;
   await update(b=>{Book.put(b.accounts,acc);if(a&&(a.opening!==amount||acc.start!==a.start))Book.uncheck(b,[],[id]);},'账户已保存');
 },'保存账户',{focus:'[name=name]'});
}
async function accountAction(id,remove=false){
 const a=account(id);
 if(remove){
   assertUser(!data.entries.some(r=>r.account===id||r.to===id),'已有交易的账户请停用，以保留原流水。');
   if(!await confirmIt('移除'+a.name+'？','该账户和期初余额将从账本中移除。','移除',true))return;
   await update(b=>{Book.put(b.accounts,null,id);b.rules=b.rules.filter(r=>r.account!==id);Book.uncheck(b,[],[id]);},'账户已移除');
 }else{
   if(!a.archived&&!await confirmIt('停用'+a.name+'？','将保留历史流水。'+(total.balances[id]?'余额仍有 '+currency(total.balances[id])+'，仍会计入总资产。':'可在账户页重新启用。'),'确认停用'))return;
   await update(b=>{Book.get(b.accounts,id).archived=!a.archived;},a.archived?'已启用':'已停用');
 }
}
function accDetail(id){
 const a=account(id),isStock=a.kind==='stock';
 const tx=rows.filter(e=>e.account===id||e.to===id);
 const recent=data.checks.filter(r=>r.account===id).sort(Book.order).at(-1);
 showPanel(a.name,`<div class="detail-sum">${accountIcon(a)}<strong>${currency(total.balances[id])}</strong><span>${isStock?'最近估值加后续资金变动':'账面余额'}</span></div>
 <div class="details">${kv('期初余额',currency(a.opening))}${kv('起算时间',a.start||'不限')}
 ${isStock?kv('最近估值',total.lastValue[id]?.at||'未估值')+kv('累计估值变动',currency(Book.summary(tx).profit,true)):kv('最近核对',recent?.at||'未核对')}</div>
 <div class="actions">${btn('account','编辑','edit','ghost',id)}
 ${!a.archived?btn('transfer','转账','transfer','ghost',id)+btn(isStock?'value':'reconcile',isStock?'更新估值':'对账',isStock?'chart':'check','primary',id):''}</div>
 ${head('最近记录',btn('acc-list','全部流水','','link',id))}${tx.length?tx.slice(-5).reverse().map(r=>entryRow(r,true)).join(''):hint('还没有记录。')}`);
}
function reconcile(id){
 const a=account(id),at=dateTime();
 showPanel('核对'+a.name,`${dateFields(at)}
 ${field('同一时点的实际余额（元）',amtInput('actual'))}
 <div id="recon-preview"></div>${hint('差额等于实际余额减去账面余额。请先检查转账、重复项和漏记，差额为零后再确认。')}
 <div class="actions">${btn('acc-list','检查流水','list','ghost',id)}${btn('import','导入账单','upload','ghost')}${btn('pair','配成转账','transfer','link')}</div>`,async f=>{
    const t=readTime(f,at),v=Book.cents(f.actual);
    assertUser(!a.start||t>=a.start,'核对时间早于账户起算时间。');
    assertUser(v===Book.calc(data,t).balances[id],'余额不一致，请先核对流水。');
    assertUser(!data.checks.some(c=>c.account===id&&c.at===t),'这一时点已经核对。');
    await update(b=>{b.checks.push({id:Book.id(),account:id,at:t,amount:v,order:Date.now()});},'已核对至 '+t.slice(0,16));
 },'确认余额',{kind:'reconcile',focus:'[name=actual]'});
 $('#sheet').dataset.account=id;$('#sheet').dataset.at=at;previewReconcile();
}
function previewReconcile(){
 const form=$('#sheet'),id=form.dataset.account,f=Object.fromEntries(new FormData(form)),at=readTime(f,form.dataset.at);
 if(!Book.validTime(at))return;
 const balance=Book.calc(data,at).balances[id];
 let amount=null;try{amount=Book.cents(f.actual);}catch{}
 const gap=amount===null?null:amount-balance;
 const related=gap?rows.filter(e=>e.at<=at&&((e.account===id&&Math.abs(e.change)===Math.abs(gap))||(e.to===id&&e.amount===Math.abs(gap)))).slice(-3):[];
 $('#recon-preview').innerHTML=kv('账面余额',currency(balance))+kv('差额',gap===null?'待填写':currency(gap,true))+
 (gap===0?tip('余额一致，可以确认。'):related.length?hint('金额与差额相同的记录，仅供核对')+related.reverse().map(e=>entryRow(e,true)).join(''):'');
}
function pairTransfers(pre=''){
 const a=rows.filter(r=>r.type==='expense'&&!total.paidBack[r.id]).reverse();
 const b=rows.filter(r=>r.type==='income').reverse();
 const describe=r=>[r.id,r.at.slice(0,10)+' · '+account(r.account).name+' · '+currency(r.amount)+' '+rowName(r).slice(0,18)];
 showPanel('把两条记录配成转账',`${tip('仅用于本人账户之间的资金划转。两条原流水将合为一笔转账，保留转出、转入账户，不计入日常收支。')}
 ${field('转出记录',select('expense',[['','选择一笔支出'],...a.map(describe)],pre,'required'))}
 ${field('转入记录',select('income',[['','先选支出，再选等额收入']],'','required'))}
 ${hint('只列不同账户的等额记录。合并后按转出时间入账，跨日转账请核对到账日。')}`,async f=>{
    const out=Book.get(data.entries,f.expense),inc=Book.get(data.entries,f.income);
    assertUser(out&&inc&&out.amount===inc.amount&&out.account!==inc.account,'两端需为本人不同账户、相同金额。');
    if(!await confirmIt('按内部转账记录？',account(out.account).name+' 转至 '+account(inc.account).name+' '+currency(out.amount)+'，从收入和支出中各扣除这笔金额。','确认配对'))return;
    await update(d=>{
      const item={...out,type:'transfer',category:'',to:inc.account,fee:0,note:([out.note,inc.note].filter(Boolean).join(' / ')||'账户之间转账').slice(0,240),peer:{number:inc.number||'',source:inc.source||'',at:inc.at}};
      Book.put(d.entries,null,inc.id);Book.put(d.entries,item);Book.remember(d,inc);Book.uncheck(d,[out,inc,item]);
    },'已配成一笔转账');
 },'配成转账',{kind:'pair'});
 const pick=$('[name=expense]');pick.onchange=()=>{
   const out=Book.get(a,pick.value);
   const list=out?b.filter(e=>e.account!==out.account&&e.amount===out.amount):[];
   $('[name=income]').innerHTML=options([['',list.length?'请选择对应的入账':'没有可配对的等额收入'],...list.map(describe)],'');
 };pick.onchange();
}

// 导入与备份
/* Statement review, imports and local backups */
let stage=null;
function filePicker(title,accept,name='file'){
 return `<label class="file-pick">${ico('upload',26)}<b>${h(title)}</b><span class="hint">${h(accept.toUpperCase().replaceAll('.','').replaceAll(',',' / '))}</span><input required type="file" name="${name}" accept="${accept}"></label>`;
}
function importStart(){
 stage=null;
 showPanel('导入账单',`${filePicker('选择已解压的个人对账文件','.csv,.xlsx,.tsv,.txt')}
 <div class="fields">${field('账单来源',select('source',[['','自动识别'],'微信支付','支付宝'],''))}
 ${field('平台账号别名',input('profile','本人','required maxlength="32" placeholder="例如 本人"'))}</div>
 ${hint('同一微信或支付宝账号请一直使用同一别名。只填简称，无需手机号或密码。')}
 ${tip('在微信支付或支付宝 App 的账单页申请个人对账文件，解压后选择原始文件。支持微信 XLSX / CSV、支付宝 CSV，单文件最大 12 MB。')}
 ${hint('在本机解析，确认前不会入账。文件不会上传。')}
 <div class="actions">${btn('history','导入历史','clock','link')}${btn('rules','支付方式对应账户','bank','link')}</div>`,async f=>{
   const v=openVersion,src=book();
   assertUser(f.profile.trim(),'请填写平台账号别名。');
   const result=await Bills.read(f.file,f.source,f.profile.trim(),src);
   if(v!==openVersion)return;
   stage={...result,base:src,rules:new Map(),filter:'all',page:0};
   if(result.items.some(it=>it.action==='check'))stage.filter='check';
   showReview();
 },'本机预览',{kind:'import-start'});
}
const reportStats=s=>{
 const actions=['add','join','replace','check','skip'],stats=Object.fromEntries(actions.map(a=>[a,s.items.filter(it=>it.action===a).length]));
 stats.skip+=s.skipped;return stats;
};
const actionLabel={check:'待核对',add:'新增',join:'合并',replace:'更新',skip:'跳过'};
const findStage=k=>stage.items.find(i=>i.e.id===k);
const methodKey=e=>JSON.stringify([e.source,e.profile,e.method]);
function showReview(){
 const s=stage,n=reportStats(s);
 const filter=it=>s.filter==='all'||s.filter===it.action;
 if(!s.items.some(filter)){s.filter='all';s.page=0;}
 const visible=s.items.filter(filter),pgsize=24;
 s.page=Math.min(Math.max(0,Math.ceil(visible.length/pgsize)-1),s.page);
 const methods=new Map();
 for(const it of s.items){
   if(!it.e.method||it.e.method==='/'||it.action==='skip'||it.e.type==='transfer')continue;
   if(!it.e.account||s.rules.has(methodKey(it.e)))methods.set(it.e.method,methodKey(it.e));
 }
 const unsolved=s.items.filter(i=>i.action==='check');
 const draw=it=>`<button class="review-item" type="button" data-cmd="inspect" data-key="${it.e.id}">
 <span class="pill ${it.action}">${actionLabel[it.action]}</span>
 <span><b>${h(it.e.merchant||it.e.note||it.field||types[it.e.type])}</b>
 <small>${h(it.e.at.slice(0,16))}　${h(it.e.method||'支付方式未知')}</small>${it.reason?'<small class="reason">'+h(it.reason)+'</small>':''}</span>
 <span>${h(it.e.account?account(it.e.account).name:'未选账户')}</span>
 <span><b>${currency(it.e.amount)}</b><small>${h(types[it.e.type])} · ${h(it.e.type==='expense'||it.e.type==='income'?it.e.category:it.field||'待核对')}</small></span>
 ${ico('next',16)}</button>`;
 const sum=Book.summary(s.items.filter(i=>i.action==='add').map(i=>i.e));
 let body=`<div class="import-stats"><b>${h(s.source)} · ${h(s.profile)}</b>${pill('新增 '+n.add+' 笔','yes')}${pill('合并 / 更新 '+(n.join+n.replace)+' 笔')}${pill('待核对 '+n.check+' 笔','check')}${pill('跳过 '+n.skip+' 笔','skip')}</div>
 ${n.add?hint('新增收入 '+currency(sum.income)+' · 新增净支出 '+currency(sum.net)+'。合并或更新后的实际变动会在提交前列出。'):''}
 ${s.skipped?hint('已自动跳过 '+s.skipped+' 笔已核对的重复记录。'):''}
 ${s.errors.length?`<details class="problems"><summary>未纳入 ${s.errors.length} 行，查看原因</summary><div>${s.errors.slice(0,250).map(([i,m])=>'<p>第 '+i+' 行 · '+h(m)+'</p>').join('')}${s.errors.length>250?hint('仅列出前 250 条。'):''}</div></details>`:''}
 ${methods.size?`<div class="mapping"><b>按付款方式批量指定账户</b>${hint('将用于本批未单独修改的记录，并在确认后记住对应关系。')}
 ${[...methods].slice(0,20).map(([m,k])=>`<div class="map-row"><span>${h(m)}</span>${select('mapping',[['','选择对应账户'],...accChoices()],s.rules.get(k)||'','data-method="'+h(k)+'" aria-label="对应账户"')}</div>`).join('')}</div>`:''}
 ${s.items.length?`<div class="section-head"><div class="seg">${btn('stage-filter','全部','',''+(s.filter==='all'?'on':''),'all')}${btn('stage-filter','待核对 '+n.check,'',s.filter==='check'?'on':'','check',!n.check)}</div>${n.check?btn('skip-pending','跳过未核对项','','link'):''}</div>
 <div class="review-list">${visible.slice(s.page*pgsize,(s.page+1)*pgsize).map(draw).join('')}</div>
 ${visible.length>pgsize?`<div class="pager">${btn('stage-page','上一页','','ghost sm','-1',!s.page)}<span>${s.page+1} / ${Math.ceil(visible.length/pgsize)}</span>${btn('stage-page','下一页','','ghost sm','1',(s.page+1)*pgsize>=visible.length)}</div>`:''}`:empty('本批没有需要新增的账单','可以关闭预览，原账本没有变化。')}`;
 const canCommit=n.add+n.join+n.replace+n.check>0;
 showPanel('核对导入记录',body,canCommit?()=>n.check?inspect(unsolved[0].e.id):commitImport():null,n.check?'核对下一笔':'确认入账',{wide:true,kind:'import',extra:btn('discard','取消导入','','ghost')});
 for(const sel of $$('#sheet [name=mapping]'))sel.onchange=()=>{
   if(!sel.value)return;
   const k=sel.dataset.method;
   s.rules.set(k,sel.value);
   for(const it of s.items){
     if(methodKey(it.e)!==k||it.touched||it.action==='skip'||it.e.type==='transfer')continue;
     it.e.account=sel.value;
     const a=account(sel.value);
     if(a.start&&it.e.at<a.start){it.action='skip';it.reason='早于期初时间，默认跳过';continue;}
     if(it.reason==='请选择实际扣款或收款账户'||!it.reason){it.action='add';it.reason='';}
   }
   showReview();
 };
}

function importCandidates(exclude=''){
 const temp={...stage.base,entries:stage.base.entries.slice()};
 for(const it of stage.items){
   if(it.e.id===exclude||!['expense','refund'].includes(it.e.type))continue;
   if(it.action==='add')temp.entries.push(it.e);
   if(it.action==='replace'&&it.candidate)Book.put(temp.entries,{...it.e,id:it.candidate});
 }
 return temp;
}
function getMatch(id){
 const existing=Book.get(stage.base.entries,id);
 if(existing)return existing;
 const other=findStage(id);
 if(!other||other.action==='skip')return null;
 if(['join','replace'].includes(other.action)){
   const original=Book.get(stage.base.entries,other.candidate)||findStage(other.candidate)?.e;
   if(original)return other.action==='join'?original:{...other.e,id:original.id};
 }
 return other.e;
}
function compareBlock(r,label){
 if(!r)return '';
 const numbers=[['交易单号',r.orderNo===Book.displayNumber(r)?'':Book.displayNumber(r)],['原订单号',r.orderNo],['退款流水号',r.refundNo]];
 return `<div class="compare-item"><b>${h(label)}</b>${kv('时间',r.at)}${kv('金额',types[r.type]+' '+currency(r.amount))}
 ${kv('来源',r.source?r.source+' · '+(r.profile||'本人'):'手动记录')}
 ${kv('商户',r.merchant||r.note||'未填写')}${kv('账户',r.account?account(r.account).name:r.method||'未选择')}
 ${r.type==='refund'?'':kv('分类',r.category||types[r.type])}${r.status?kv('状态',r.status):''}
 ${numbers.filter(([,v])=>v).map(([k,v])=>kv(k,v)).join('')}
 ${r.type==='refund'&&!r.refundNo?hint('独立退款号未确认'):''}</div>`;
}
function inspect(k){
 const it=findStage(k),e=it.e;
 const match=getMatch(it.candidate);
 const optionsForMatch=it.exact?[it.candidate]:it.candidates;
 const rowsForMatch=optionsForMatch.map(id=>[id,getMatch(id)]).filter(([,r])=>r);
 const label=id=>findStage(id)?'本批第 '+findStage(id).n+' 行':'已有流水';
 const choices=it.unsettled||(it.exact&&match?.refundEvent&&e.type!=='refund')?[['skip','保留原账，跳过本项']]:
   it.exact?[['skip','跳过此项'],...(match?[['replace','更新原记录']]:[])]:[
     ['add',match?'两笔都保留':'新增入账'],
     ...(match?[['join',e.type==='refund'?'关联为同一笔退款':'合并为一笔']]:[]),['skip','跳过此项']];
 const mode=choices.some(x=>x[0]===it.action)?it.action:(match?'':'add');
 const body=`${it.reason?tip(h(it.reason)):''}
 ${rowsForMatch.length>1?field('选择疑似重复的原记录',select('match',rowsForMatch.map(([id,v])=>[id,label(id)+' · '+v.at+' '+rowName(v)+' / '+(v.account?account(v.account).name:'未选账户')]),it.candidate)):''}
 <div class="compare ${match?'double':''}">${compareBlock(match,label(it.candidate))}${compareBlock(e,'本批第 '+it.n+' 行')}</div>
 ${field('处理方式',select('decision',[['','请选择处理方式'],...choices],mode,'required'))}
 <div id="entry-fields" class="stack"></div>
 ${hint(e.type==='refund'?'原订单号相同也可能是不同退款。关联只登记来源，不会再次增加余额。':'合并保留手记的分类和备注，补入平台单号。更新已有记录将采用文件中的金额与时间。')}`;
 showPanel('核对第 '+it.n+' 行',body,async f=>{
   const mode=f.decision;
   if(mode==='skip'){it.action='skip';it.touched=true;it.reason='已选择跳过';showReview();return;}
   const t=f.rowType||e.type,v=Bills.asType(it,t);
   assertUser(!it.unsettled&&choices.some(([id])=>id===mode),'请选择可用的处理方式。');
   if((mode==='join'||mode==='replace')&&findStage(it.candidate)){
     assertUser(['add','join','replace'].includes(findStage(it.candidate).action),'请先核对前一行记录。');
   }
   if(mode==='join'){
     assertUser(match&&match.amount===e.amount&&match.type===e.type,'请选同金额、同类型的账单。');
     assertUser(!match.source||Book.sameProfile(match,e),'不同平台或平台账号的记录不能合并。');
     assertUser(match.type==='refund'||!Book.external(match)||Book.external(match)===Book.external(e),'这条记录已有其他平台单号，不能覆盖。请核对来源。');
     assertUser(match.type!=='refund'||match.ref,'请选择关联原支出。');
     v.account=match.account;v.category=match.category||v.category;
   }else{
     assertUser(f.rowAccount,'请选择实际账户。');
     v.account=f.rowAccount;v.type=t;v.category=(f.cat||'').trim();
     delete v.to;delete v.fee;delete v.ref;
     if(t==='transfer'){
       assertUser(f.rowTo&&f.rowTo!==f.rowAccount,'请选择不同的转入账户。');
       v.to=f.rowTo;v.fee=Book.cents(f.fee||'0');assertUser(v.fee>=0,'手续费不能为负。');
     }else if(t==='refund'){
       assertUser(f.rowRef,'请选择对应的原消费，若尚未记录请先补记原消费。');
       const available=refundable(importCandidates(e.id),mode==='replace'?match?.id:'').find(r=>r.id===f.rowRef);
       assertUser(available&&Book.canRefund(available,v),'退款来源、原单号或时间不匹配。');
       assertUser(v.amount<=available.remain,'累计退款不能超过原消费。');
       v.ref=f.rowRef;
     }
     else assertUser(v.category,'请填写分类。');
   }
   for(const aid of [v.account,v.to].filter(Boolean)){const a=account(aid);assertUser(!a.start||a.start<=v.at,'交易早于'+a.name+'的起算时间，请核对或跳过。');}
   it.e=v;it.touched=true;it.action=mode;it.reason='已核对';
   showReview();
 },'确认此项',{kind:'inspect',wide:!!match,extra:btn('return-review','返回预览','','ghost')});
 function details(type=e.type,primary=e.account){
   const mode=$('[name=decision]').value;
   const box=$('#entry-fields');
   if(!mode||mode==='skip'){box.innerHTML='';return;}
   if(mode==='join'){box.innerHTML=tip('保留原流水的账户和金额，本次不重复入账。');return;}
   let content=`<div class="fields">${field('类型',select('rowType',Object.entries(types).filter(([k])=>k!=='value'),type))}${field(type==='transfer'?'转出账户':'实际账户',select('rowAccount',[['','请选择账户'],...accChoices()],primary))}</div>`;
   if(type==='transfer')content+=`<div class="fields">${field('转入账户',select('rowTo',[['','请选择账户'],...accChoices()],e.to||''))}${field('手续费',amtInput('fee',e.fee?Book.decimal(e.fee):''))}</div>`;
   else if(type==='refund'){
      const temp=importCandidates(e.id),event=Bills.asType(it,'refund');
      const ref=e.ref||Book.suggestOrigin(temp,event);
      const opts=refundOptions(temp,mode==='replace'?match?.id:'',event);
      content+=field('关联原支出',select('rowRef',opts,ref,'required'));
      if(opts.length===1)content+=hint('没有可退的匹配消费。请先核实平台账号、原订单和剩余可退金额。');
   }else{
      const name=type===e.type?e.category:groups[type][0];
      content+=field('分类',input('cat',name,'maxlength="24" list="categories"')+'<datalist id="categories">'+options(groups[type])+'</datalist>');
   }
   box.innerHTML=content;
   $('[name=rowType]').onchange=ev=>details(ev.target.value,$('[name=rowAccount]').value);
 }
 $('[name=decision]').onchange=()=>details();
 const sel=$('[name=match]');if(sel)sel.onchange=()=>{it.candidate=sel.value;inspect(k);};
 details();
}
async function commitImport(){
 const s=stage,n=reportStats(s);assertUser(!n.check,'还有待核对的记录。');
 assertUser(Book.equal(s.base,book()),'预览后账本有更新，请重新选择文件再核对，避免重复入账。');
 const {d,batch,changed}=Bills.prepare(s,dateTime());
 const after=Book.calc(d),net=Book.summary(after.rows).net-Book.summary(rows).net;
 const message='新增 '+n.add+' 笔，合并或更新 '+(n.join+n.replace)+' 笔，跳过 '+n.skip+' 笔。'+(s.errors.length?'另有 '+s.errors.length+' 行未纳入。':'')+'\n净支出变化 '+currency(net,true)+'，入账后总资产 '+currency(after.total)+'。';
 if(!await confirmIt('确认本次导入？',message,'确认入账'))return;
 await update(out=>Object.assign(out,d),'已处理 '+batch.count+' 笔记录，可在导入历史撤销');
 stage=null;month=changed.map(e=>e.at.slice(0,7)).sort().at(-1);navigate('list');
}
function historyPanel(){
 showPanel('导入历史',data.batches.length?`${hint('撤销会还原合并前的手记和付款对应关系。撤销不恢复旧的对账确认。')}
 ${data.batches.slice().reverse().map(b=>`<div class="history"><b>${h(b.label)}</b>${hint(h(b.at)+' · 新增 '+(b.added||0)+'，合并或更新 '+(b.updated||0)+'，跳过 '+(b.skipped||0))}
 ${b.decisions?.length?`<details><summary>核对选择（${b.decisions.length} 行）</summary>${b.decisions.slice(0,100).map(it=>kv('第 '+it.row+' 行',actionLabel[it.action])).join('')}${b.decisions.length>100?hint('这里展示前 100 行，完整选择保存在 JSON 备份。'):''}</details>`:''}
 <div class="actions">${btn('undo-import','撤销这次导入','refund','ghost sm',b.id)}${btn('forget-batch','仅清理记录','','link',b.id)}</div></div>`).join('')}`:empty('还没有导入过账单','可从已解压的个人对账文件导入。',btn('import','导入账单','upload','primary'),'file'));
}
async function undoBatch(k){
 const b=Book.get(data.batches,k),test=Book.clone(data),dirty=Book.rollback(test,b);
 if(dirty)throw Error('有 '+dirty+' 条记录在导入后被修改，为保护后续改动，已暂停整批撤销。请先核对这些记录或撤销后来的批次。');
 Book.validate(test);
 if(await confirmIt('撤销整批导入？',b.label+'，影响 '+b.count+' 笔交易。还原手记和账户映射，保留其他流水。','撤销导入',true))await update(d=>Object.assign(d,test),'已撤销导入');
}
function rulePanel(){
 showPanel('支付方式对应账户',data.rules.length?data.rules.map(r=>`<div class="history"><b>${h(JSON.parse(r.key).join(' · '))}</b>${kv('对应账户',account(r.account).name)}${btn('remove-rule','取消关联','close','link',r.id)}</div>`).join(''):empty('尚未设置对应关系','导入预览时批量指定同一付款方式，下次会自动匹配。','','bank'));
}

function download(name,content,mime){
 const url=URL.createObjectURL(new Blob([content],{type:mime}));
 const anchor=document.createElement('a');anchor.href=url;
 anchor.download=(demo?'示例-':'')+name+'-'+Book.today().replaceAll('-','')+(mime.includes('json')?'.json':'.csv');
 document.body.append(anchor);anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(url),25000);
}
function tableFile(name,rows){
 const csv=rows.map(r=>r.map(v=>{
   const s=String(v??'');return '"'+(/^[\s\u0000-\u001f]*[=+\-@＝＋－＠]/.test(s)&&!/^[-+]?\d+(\.\d+)?$/.test(s)||/^\d{14,}$/.test(s)?"'":'')+s.replaceAll('"','""')+'"';
 }).join(',')).join('\r\n');
 download(name,'\ufeff'+csv,'text/csv;charset=utf-8');
}
function exportCSV(records){
 assertUser(records.length>0,'没有可导出的流水。');
 tableFile('账本流水',[['时间','类型','类别','金额（元）','账户','对方账户','转账手续费','净支出','收入','估值变动','支付渠道','交易对方','备注','来源','交易单号','记录编号','原记录编号','平台账号','原订单号','退款流水号'],
  ...records.map(r=>{const s=Book.summary([r]);return [r.at,types[r.type],r.category,Book.decimal(r.amount),account(r.account).name,r.to?account(r.to).name:'',Book.decimal(r.fee||0),Book.decimal(s.net),Book.decimal(s.income),Book.decimal(s.profit),r.channel,r.merchant,r.note,showSource(r),Book.displayNumber(r),r.id,r.ref||'',r.profile||'',r.orderNo||'',r.refundNo||''];})]);
}
function exportReport(){
 const annual=reportMode==='year';
 const days=annual?annualData().filter(i=>!i.future).map(a=>({k:a.m,t:a.summary,known:!!a.complete})):
 Array.from({length:plan.cur?+now().slice(-2):Book.mdays(month)},(_,i)=>{
   const k=month+'-'+pad(i+1),list=monthly.filter(e=>e.at.startsWith(k));
   return {k,t:Book.summary(list),known:!!(list.length||Book.get(data.reviews,k))};
 });
 const s=annual?Book.summary(rows.filter(e=>e.at.startsWith(month.slice(0,4)))):plan.month;
 const amounts=t=>[t.income,t.expense,t.refund,t.net,t.surplus,t.transfer].map(Book.decimal);
 tableFile(annual?'收支年报'+month.slice(0,4):'收支月报'+month,[['期间','收入','消费与手续费','退款','净支出','收支结余','转账本金','记录状态'],
   ...days.map(({k,t,known})=>[k,...(known?amounts(t):['','','','','','']),known?'有记录或已核对':'尚未核对']),
   ['合计',...amounts(s),''],[],['类别','净支出'],...s.cats.map(([k,v])=>[k,Book.decimal(v)]),[],
   ...(!annual?[['期间投资盈亏','跨期估值差额','估值状态'],[Book.decimal(report.profit),Book.decimal(report.across),report.stale.length?'部分估值待更新':report.gaps.length?'含跨期差额':'按已有估值']]:[])]);
}
function exportBook(doc,name='账本备份'){
 const saved=Backups.make(doc);
 download(saved.rescue?name+'-超限救援副本':name,saved.text,'application/json;charset=utf-8');
 if(saved.rescue)showPanel('已导出救援副本',tip(h(saved.reason)+' 不能直接恢复。请保留原账和副本，不要清空浏览器。'));
 else toast('备份文件含账单明细，请妥善保管。');
}
function backup(){
 if(demo)throw Error('请退出体验模式后再备份真实账本。');
 exportBook(book());
}
function restorePanel(){
 assertUser(!demo,'先退出体验模式。');
 assertUser(!Store.state.readOnly,'尚有存储异常，请先导出并处理。');
 if(Store.state.legacy){storagePanel();toast('请先迁移至主存储，再从备份恢复。');return;}
 showPanel('从备份恢复',`${filePicker('选择账本备份文件','.json')}
 ${hint('单份 JSON 上限 128 MiB。预览不会修改账本。恢复前请关闭其他账本页面，先导出当前数据。')}
 ${btn('backup','先备份当前账本','export','ghost')}`,async f=>{
   const seen=Store.version,form=openVersion;
   const parsed=await Backups.read(f.file);
   if(!modal.open||form!==openVersion)return;
   assertUser(seen===Store.version,'其他窗口刚更新账本，请重新预览。');
   const d=parsed.book,calc=Book.calc(d);
   showPanel('核对备份内容',`<div class="details">${kv('备份时间',parsed.created)}${kv('文件大小',(f.file.size/1048576).toFixed(2)+' MiB')}
   ${kv('流水笔数（当前 / 备份）',data.entries.length+' / '+d.entries.length)}
   ${kv('账户数量（当前 / 备份）',data.accounts.length+' / '+d.accounts.length)}
   ${kv('当前总资产',currency(total.total))}${kv('备份总资产',currency(calc.total))}
   ${kv('导入批次 / 预算 / 对账',d.batches.length+' / '+d.budgets.length+' / '+d.checks.length)}</div>
   <details class="restore-accounts"><summary>逐账户核对备份余额</summary>${d.accounts.map(a=>kv(a.name,currency(calc.balances[a.id]))).join('')}</details>
   ${tip('恢复会替换当前账本。浏览器只保留最近一次替换前的快照，请另存重要备份。')}
   ${field('输入“恢复”确认',input('confirmText','','required autocomplete="off"'))}`,async g=>{
     assertUser(g.confirmText==='恢复','请准确输入“恢复”。');
     assertUser(seen===Store.version,'账本已变化，请重新预览。');
     if(!await confirmIt('替换当前账本？','请先关闭其他账本页面，并确认已单独保存当前账本。','确认恢复',true))return;
     await replaceBook(d,'账本已恢复',seen);
   },'恢复账本');
 },'预览备份');
}
async function replaceBook(d,msg,seen,mode='restore'){
 assertUser(!demo&&seen===Store.version,'原账本已更新，请关闭后重新核对。');
 await Store.replace(d,seen,mode);
 month=now().slice(0,7);stage=null;navigate('home');toast(msg);
}
function clearBook(){
 assertUser(!demo,'退出体验即可清除示例改动。');
 const seen=Store.version;
 showPanel('清空账本',`${tip('清空当前来源的 '+data.entries.length+' 笔流水、账户、预算、对账、导入历史和恢复前快照。其他独立来源不受影响。')}
 ${btn('backup','先备份','export','ghost')}
 ${field('输入“清空账本”确认',input('confirmText','','autocomplete="off" required'))}`,async f=>{
   assertUser(f.confirmText==='清空账本','请输入“清空账本”。');
   if(await confirmIt('确定清空账本？','此操作无法撤销，请先导出备份。','清空',true)){
     if(Store.state.legacy){
       assertUser(seen===Store.version,'账本已更新，请重试。');
       const empty=Book.blank();empty.epoch=Book.id();await Store.save(empty,Store.state.stamp);navigate('home');toast('当前副本已清空');
     }else await replaceBook(Book.blank(),'账本已清空',seen,'clear');
   }
 },'确认清空');
}
function guidePanel(){
 const help=[
 ['第一次使用','先到“账户”填写期初余额。若从月初开始导入，请填月初的实际余额。若只知道当下余额，就把现在设为起点。'],
 ['快速记账','点“记一笔”或按 N。用微信扫码但银行卡扣款时，选银行卡作为实际账户、微信支付作为渠道。'],
 ['账单与退款','每个平台账号使用固定别名。无独立退款号的等额退款可以分别保留，也可关联为一笔。旧版漏掉的退款请用原始对账文件重新核对。'],
 ['证券与预算','证券账户只记净转入、转出和总资产，估值差额单列。建议在月末补录总资产。明起日均假设今天不再支出。'],
 ['备份与隐私','账本仅保存在当前浏览器。更换浏览器或清理数据前请先备份。'],
 ['来源与恢复','在本机存储中核对两处来源，导出后再选择。恢复或迁移前请关闭其他账本页面，包括旧版本。只保留最近一次替换前的快照。'],
 ['文件说明','JSON 完整备份可恢复账本（单份最多 128 MiB）。CSV 用于查看，不能替代备份。文件均为明文，导出不受隐藏金额开关影响。']
 ];
 showPanel('使用说明 · v1.1.0',help.map(([k,v])=>`<div class="help"><b>${k}</b><p>${v}</p></div>`).join(''));
}
function remindPanel(){
 showPanel('日终提醒',`${field('提醒时间（北京时间）',input('reminder',Store.getPref('reminder'),'type="time"'))}${hint('仅在本机打开账本时展示一次汇总。清空时间即可关闭，无需通知权限。')}`,f=>{Store.pref('reminder',f.reminder);closePanel();paint();toast('提醒设置已保存');},'保存设置');
}
function resumePanel(){
 const list=activeAccounts().map(a=>{
   const last=data.checks.filter(c=>c.account===a.id).sort(Book.order).at(-1);
   return kv(a.name,last?'已核对至 '+last.at.slice(0,10):'尚未核对');
 }).join('');
 showPanel('从上次核对日继续',`<div class="details">${list}</div>${hint('可按缺口补导账单，或从今天继续，之前的未核对日期会保留。')}
 <div class="actions">${btn('import','补导账单','upload','primary')}${btn('day','从今天继续','calendar','ghost',now())}</div>`);
}

function sourceInfo(){
 const both=Store.sources.filter(s=>s.doc).length===2;
 return Store.sources.map(s=>`<article class="source-info">
  <strong>${h(s.label)}${s.kind===Store.state.source?' · 当前':''}</strong>
  ${s.reason?hint(h(s.reason)):!s.doc?hint('没有账本记录'):`<div class="details">
    ${kv('流水笔数',s.count+' 笔')}${kv('最近流水',s.last)}${kv('总资产',currency(s.total))}</div>
    <div class="actions">${btn('source-backup','导出这份账','export','ghost sm',s.kind)}
    ${both&&!Store.state.readOnly&&s.kind!==Store.state.source?btn('source-choose','使用这份账','check','primary sm',s.kind):''}</div>`}
 </article>`).join('');
}
function snapshotButton(){return btn('snapshot','导出主存储上次替换前的快照','export','ghost wide');}
function storagePanel(){
 if(demo){showPanel('体验账本',tip('体验期间只修改示例。退出后会恢复真实账本。')+btn('demo-out','退出体验','','primary wide'));return;}
 const state=Store.state;
 showPanel('本机存储',`${hint('只检查本应用的两处存储。切换不会合并数据。更换浏览器、设备或移动网页前，请导出 JSON。')}
    ${state.warning?tip(h(state.warning)):''}${sourceInfo()}
    ${!state.readOnly&&state.legacy?btn('migrate-local','迁移当前副本到主存储','refresh','primary wide'):''}
    ${!state.readOnly&&!state.legacy?btn('restore','从备份恢复','refresh','ghost wide'):''}
    ${snapshotButton()}
    ${state.readOnly?btn('reload','重新检查','refresh','ghost wide'):''}`);
}
async function chooseSource(kind){
 const item=Store.sources.find(s=>s.kind===kind);
 assertUser(!demo&&item?.doc,'数据不可用。');
 if(!await confirmIt('使用'+item.label+'？','此账本有 '+item.count+' 笔流水。请先分别导出两份账本，确认后只写所选来源，另一份原样保留。','选择此来源'))return;
 await Store.choose(kind);stage=null;month=now().slice(0,7);navigate('home');startReminders();toast('当前使用'+item.label);
}
const fileActions={
 'stage-filter':k=>{stage.filter=k;stage.page=0;showReview();},
 'stage-page':k=>{stage.page+=Number(k);showReview();},
 'inspect':k=>inspect(k),
 'return-review':()=>showReview(),
 'discard':()=>{stage=null;closePanel();},
 'skip-pending':async()=>{
    if(await confirmIt('跳过所有待核对项？','这些项目本次不会入账。下次重新导入时仍会核对。','确认跳过')){
      stage.items.filter(i=>i.action==='check').forEach(i=>{i.action='skip';i.reason='已选择跳过';});showReview();
    }
 },
 'undo-import':k=>undoBatch(k),
 'forget-batch':async k=>{
   if(await confirmIt('只清理导入历史？','不会修改已入账的记录，但此批次以后将无法整批撤销。','清理',true))await update(d=>Book.put(d.batches,null,k),'导入记录已清理');
 },
 'remove-rule':k=>update(d=>Book.put(d.rules,null,k),'已取消对应关系')
};

// 交互与启动
function navigate(k,extra={}){
 closePanel(); if(k==='list'){filters={...defaultFilters(),...extra};limit=60;}
 tab=k;paint(true);
}
function gotoMonth(m){
 if(m>now().slice(0,7)||m<'1900-01')return;
 month=m;filters.day='';filters.all=false;limit=60;paint();
}
const actions={
 'nav':k=>navigate(k),
 'storage':()=>storagePanel(),
 'source-backup':k=>{const s=Store.sources.find(i=>i.kind===k);assertUser(!demo&&s?.doc,'无法读取这份账本。');exportBook(s.doc,k==='db'?'账本备份-主存储':'账本备份-本地副本');},
 'source-choose':k=>submitLock(()=>chooseSource(k)),
 'snapshot':async()=>{assertUser(!demo,'请先退出体验。');exportBook(await Store.previous(),'账本备份-替换前');},
 'migrate-local':()=>submitLock(async()=>{
   assertUser(!demo&&Store.state.legacy,'请重新打开账本。');
   const seen=Store.version,source=book();
   if(await confirmIt('迁移到主存储？','请先将所有可读账本导出，并关闭其他账本页面。主存储已有的账本会成为最近一次恢复前快照，本地副本仍保留。','确认迁移',true))await replaceBook(source,'迁移已核对，原副本仍保留',seen,'migrate');
 }),
 'reload':()=>location.reload(),
 'hide':()=>{hidden=!hidden;Store.pref('hide',hidden?'yes':'no');paint();},
 'demo-in':()=>{if(demo)return actions['demo-out']();demo=example();month=demo.asOf.slice(0,7);reportMode='month';navigate('home');},
 'demo-out':()=>{demo=null;month=now().slice(0,7);navigate('home');},
 'to-list':()=>navigate('list'),
 'acc-list':k=>navigate('list',{account:k,all:true}),
 'by-cat':k=>navigate('list',{category:k}),
 'view-income':()=>navigate('list',{type:'income'}),
 'day':k=>{month=k.slice(0,7);navigate('list',{day:k});},
 'review-day':async k=>{
    const reviewed=Book.get(data.reviews,k);
    if(!reviewed&&!await confirmIt('确认'+short(k)+'已核对？','确认前请检查所有账户。当日没有流水时，将明确标记为零支出。','确认这一天'))return;
    await update(b=>Book.put(b.reviews,reviewed?null:{id:k},k),reviewed?'已取消核对':'已确认当天记录');
 },
 'clear-filter':()=>navigate('list'),
 'more':()=>{limit+=60;$('#results').innerHTML=ledgerGroups();},
 'shift':k=>gotoMonth((tab==='reports'&&reportMode==='year')?((+month.slice(0,4)+Number(k))+'-'+(Number(month.slice(0,4))+Number(k)===+now().slice(0,4)?now().slice(5,7):month.slice(-2))):Book.monthShift(month,+k)),
 'month':()=>chooseMonth(),
 'current-month':()=>{closePanel();gotoMonth(now().slice(0,7));},
 'graph':k=>{graphMode=k;paint();},
 'report-mode':k=>{reportMode=k;paint();},
 'annual-month':k=>{reportMode='month';month=k;paint(true);},
 'budget':()=>budgetForm(),
 'budget-info':()=>budgetInfo(),
 'reset-budget':()=>update(b=>Book.put(b.budgets,null,month),'已移除此月设置'),
 'opening':()=>opening(),
 'account':k=>editAccount(k),
 'acc-detail':k=>accDetail(k),
 'remove-account':k=>accountAction(k,true),
 'toggle-account':k=>accountAction(k),
 'pair':()=>pairTransfers(),
 'reconcile':k=>reconcile(k),
 'value':k=>entry('value',{account:k}),
 'transfer':k=>entry('transfer',{account:k}),
 'detail':k=>detail(k),
 'refund':k=>entry('refund',{ref:k}),
 'entry':k=>entry('expense',{date:k|| (tab==='list'?filters.day:'') || (tab!=='accounts'&&month<now().slice(0,7)?month+'-01':'')}),
 'entry-edit':k=>entry(Book.get(data.entries,k).type,{edit:k}),
 'entry-type':k=>{
   readDraft();
   if(draft.type!==k){draft.type=k;draft.category=Store.getPref('cat'+k,groups[k]?.[0]||'');draft.ref='';}
   renderEntry();
 },
 'save-next':()=>submitLock(()=>saveEntry(true)),
 'delete-entry':k=>removeEntry(k),
 'close':()=>closePanel(),
 'agree':()=>answer(true),'deny':()=>answer(false),
 'import':()=>importStart(),
 'history':()=>historyPanel(),
 'rules':()=>rulePanel(),
 'backup':()=>backup(),
 'restore':()=>restorePanel(),
 'export-list':()=>exportCSV(filtered()),
 'export-all':()=>exportCSV([...rows].reverse()),
 'export-report':()=>exportReport(),
 'clear':()=>clearBook(),
 'guide':()=>guidePanel(),
 'reminder':()=>remindPanel(),
 'resume':()=>resumePanel()
};
async function submitLock(task){
 if(saveBusy)return;
 saveBusy=true;
 const submit=modal.querySelector('[type=submit]');if(submit)submit.disabled=true;
 try{await task();}
 catch(e){err(e);}
 finally{saveBusy=false;if(submit)submit.disabled=false;}
}
document.addEventListener('click',async event=>{
 const button=event.target.closest('[data-cmd]');
 if(!button||button.disabled)return;
 const {cmd,key=''}=button.dataset;
 try{
   const act=actions[cmd]||fileActions[cmd];
   if(!act)throw Error('请重新打开页面。');
   await act(key,button);
 }catch(e){err(e);}
});
document.addEventListener('submit',e=>{
 e.preventDefault();
 if(e.target.id==='sheet'&&formHandler)submitLock(async()=>{
  e.target.querySelector('.error').hidden=true;
  const fd=new FormData(e.target);await formHandler(Object.fromEntries(fd),fd);
 });
});
document.addEventListener('input',e=>{
 const t=e.target;
 if(t.name==='query'){filters.search=t.value;limit=60;$('#results').innerHTML=ledgerGroups();}
 if(activeModal==='entry'&&t.closest('#sheet'))entryHint();
 if(activeModal==='reconcile'&&t.closest('#sheet'))previewReconcile();
});
document.addEventListener('change',e=>{
 const t=e.target;
 if(t.closest('.filters')){
   if(t.name==='scope'){filters.all=t.value==='all';filters.day='';}
   else filters[t.name]=t.value;
   limit=60;$('#results').innerHTML=ledgerGroups();
 }
 if(activeModal==='entry'){
   if(t.name==='category'){$('#custom-box').hidden=t.value!=='_custom';if(t.value==='_custom')$('[name=catCustom]').focus();}
   if(t.name==='account'&&draft.type==='transfer'){
     const sel=$('#sheet [name=to]');sel.innerHTML=options(accChoices(sel.value).filter(x=>x[0]!==t.value),sel.value);
   }
   if(t.name==='ref'){
     const orig=refundable(data,draft.edit).find(x=>x.id===t.value);
     if(orig){$('#sheet [name=amountText]').value=Book.decimal(orig.remain);if(!account(orig.account).archived)$('#sheet [name=account]').value=orig.account;}
   }
   entryHint();
 }
});
ask.addEventListener('cancel',e=>{e.preventDefault();answer(false);});
modal.addEventListener('cancel',e=>{e.preventDefault();closePanel();});
document.addEventListener('keydown',e=>{
 if(modal.open||ask.open||e.metaKey||e.ctrlKey||e.altKey||['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName)||!Store.doc)return;
 if(e.key==='n'||e.key==='N'){e.preventDefault();actions.entry('');}
});
function barTip(ev){
 const b=ev.target.closest('.bar-slot:not(:disabled)');
 if(!b)return;
 const wrap=b.closest('.plot-wrap'),tip=wrap.querySelector('.graph-tip');
 if(ev.type==='pointerout'||ev.type==='focusout'){tip.hidden=true;return;}
 tip.textContent=b.dataset.tip;tip.hidden=false;
 const position=b.getBoundingClientRect().left-wrap.getBoundingClientRect().left+b.offsetWidth/2;
 tip.style.left=Math.max(tip.offsetWidth/2,Math.min(wrap.offsetWidth-tip.offsetWidth/2,position))+'px';
}
for(const ev of ['pointerover','pointerout','focusin','focusout'])document.addEventListener(ev,barTip);
async function launch(){
 try{
   await Store.boot(()=>{if(!demo)paint();});
   paint(true);startReminders();
 }catch(e){storageError(e.message);}
}
let remindersStarted=false;
function startReminders(){
   if(remindersStarted)return;
   remindersStarted=true;
   const reminder=()=>{const v=Store.getPref('reminder');if(!demo&&v&&dateTime().slice(11,16)>=v&&Store.getPref('reminded')!==now()&&!modal.open&&document.visibilityState==='visible'){Store.pref('reminded',now());toast('今天净支出 '+currency(Book.summary(rows.filter(r=>r.at.startsWith(now()))).net)+'，可以核对今天的流水了。');}};
   reminder();let lastDay=Book.today();setInterval(()=>{if(!demo&&lastDay!==Book.today()){if(month===lastDay.slice(0,7))month=Book.today().slice(0,7);lastDay=Book.today();paint();}reminder();},60000);
}
launch();

})();
