'use strict';
const el=id=>document.getElementById(id);
const seed=JSON.parse(el('snapshot').textContent);
const zz={N8:'晶体生长炉',N9:'晶体加工设备',N20:'EUV 光刻机',N21:'干式 ArF 光刻机',N22:'浸没式 ArF 光刻机',N19:'光刻设备',N79:'存储器测试设备',N80:'片上系统测试设备',N120:'测试设备'};
const kinds={Company:'企业',Product:'产品',Process:'工序',Stage:'阶段'};
const relations={SUPPLIES:'企业供给',IS_TYPE_OF:'产品分类',USED_IN:'投入工序',IN_STAGE:'生产阶段',NEXT_PROCESS:'工序先后',CANDIDATE_INPUT:'候选投入依赖',SHARES_SUPPLIERS:'共享供应商'};
const geography={USA:['美国','#4485bc'],JPN:['日本','#d07887'],NLD:['荷兰','#de9e48'],DEU:['德国','#9267bf'],CHN:['中国大陆','#be6350'],TWN:['中国台湾','#48a89b'],KOR:['韩国','#747eb6'],SGP:['新加坡','#89ad59'],FRA:['法国','#c97dad'],GBR:['英国','#9a7756'],ISR:['以色列','#4399a6'],AUT:['奥地利','#998067'],CHE:['瑞士','#ad78a6'],ITA:['意大利','#9c9b49'],CAN:['加拿大','#bb8775'],SWE:['瑞典','#64a9ba'],MYS:['马来西亚','#aa76be'],HUN:['匈牙利','#a89263'],BLR:['白俄罗斯','#75a389'],CZE:['捷克','#96a875'],LUX:['卢森堡','#a69db1']};
const anchors={N7:[-1240,-310],N0:[-1240,170],N117:[-640,-355],N118:[-635,135],N25:[-110,-345],N35:[-100,160],N46:[410,-415],N16:[405,-100],N57:[415,230],N69:[1100,-305],N78:[1100,205],unplaced:[-615,650]};
const stageCoords={S1:[-1240,-660],S2:[-110,-690],S3:[1100,-665]};
const panes=new Map();
let model,byId,supplies,coords,active,selection=null;
function nameOf(id){return zz[id]||byId.get(id)?.name||id;}
function area(id){return seed.meta[id]?.paths||[];}
function options(id,list,first){
 const box=el(id),old=box.value;box.replaceChildren(new Option(first,''));
 list.forEach(([v,t])=>box.add(new Option(t,v)));if([...box.options].some(o=>o.value===old))box.value=old;
}
function text(parent,tag,value){const n=document.createElement(tag);n.textContent=value;parent.append(n);return n;}
function prepare(ns,es){
 const ids=new Set(ns.map(n=>n.id));
 if(!ids.size||ids.size!==ns.length||es.some(e=>!ids.has(e.a)||!ids.has(e.b)))throw Error('节点或关系不完整。');
 stopSpring();restoreLayout();restoreExitPositions();
 model={nodes:ns,edges:es.map((e,i)=>({...e,id:'edge'+i}))};
 byId=new Map(ns.map(n=>[n.id,n]));supplies=model.edges.filter(e=>e.t==='SUPPLIES');
 const groups=new Map(), votes=new Map();
 for(const e of supplies){
   const counts=votes.get(e.a)||new Map();
   for(const g of area(e.b))counts.set(g.group,(counts.get(g.group)||0)+1);
   votes.set(e.a,counts);
 }
 coords=new Map();
 for(const n of ns){
   const anchor=stageCoords[n.id]||anchors[n.id];
   if(anchor){coords.set(n.id,{x:anchor[0],y:anchor[1]});continue;}
   const key=n.kind==='Company'?[...(votes.get(n.id)||[])].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))[0]?.[0]:area(n.id)[0]?.group;
   const group=groups.get(key)||[];group.push(n);groups.set(key,group);
 }
 for(const [key,group] of groups){
   const [x,y]=anchors[key]||anchors.unplaced;
   group.sort((a,b)=>a.kind.localeCompare(b.kind)||String(a.hq).localeCompare(String(b.hq))||a.id.localeCompare(b.id));
   const tilt=.28*Math.sin(x/600+y/400),c=Math.cos(tilt),s=Math.sin(tilt);
   group.forEach((n,i)=>{
     const r=34+Math.sqrt(i)*22,theta=i*2.39996323+.18*Math.sin(r/110+tilt);
     const u=1.2*r*Math.cos(theta),v=.89*r*Math.sin(theta)+.13*r*Math.sin(2*theta+tilt);
     coords.set(n.id,{x:x+c*u-s*v,y:y+s*u+c*v});
   });
 }
 for(const [id,k,first] of [['firm','Company','全部企业'],['product','Product','全部产品'],['process','Process','全部工序']]){
   options(id,ns.filter(n=>n.kind===k).map(n=>[n.id,nameOf(n.id)]).sort((a,b)=>a[1].localeCompare(b[1])),first);
 }
 const codes=[...new Set(ns.filter(n=>n.hq).map(n=>n.hq))].sort();
 options('region',codes.map(c=>[c,geography[c]?.[0]||c]),'全部地域');
 options('year',[...new Set(supplies.map(e=>e.year).filter(Boolean))].sort().reverse().map(y=>[y,y]),'全部年份');
 if(el('year').querySelector('option[value="2025"]'))el('year').value='2025';
 clusterLayout(groups);
 el('legend').replaceChildren();for(const c of codes){const s=text(el('legend'),'span','');const i=text(s,'i','');i.className='swatch';i.style.background=geography[c]?.[1]||'#92a4aa';s.append(geography[c]?.[0]||c);}
 el('inventory').textContent=ns.length+' 个节点 · '+es.length+' 条关系';
 el('steps').replaceChildren();for(const s of ns.filter(n=>n.kind==='Stage').sort((a,b)=>a.id.localeCompare(b.id))){
   const links=model.edges.filter(e=>e.t==='IN_STAGE'&&e.b===s.id);const div=text(el('steps'),'div','');div.className='stage';text(div,'strong',s.name);
   links.forEach(e=>{const b=text(div,'button',nameOf(e.a));b.onclick=()=>locate(e.a);});
 }
 reset();preview();
}
function inspectEdge(e){if(!e)return;const d=el('detail');d.replaceChildren();text(d,'strong',relations[e.t]);text(d,'p',nameOf(e.a)+(e.t==='SHARES_SUPPLIERS'?' ↔ ':' → ')+nameOf(e.b));
 if(e.t==='SUPPLIES')text(d,'p',(e.year||'年份未记录')+' · '+(e.pct==null?'基准份额未记录':'基准销售份额 '+e.pct+'%')+(e.available==null?'':' · 情景可用 '+e.available.toFixed(2)+'%'));
 if(e.t==='SUPPLIES'&&active?.changed.has(e.id))text(d,'p','目标供给强度 · 基准 100% → 情景 '+Number((100-active.rule.rate).toFixed(1))+'%');
 if(e.t==='SHARES_SUPPLIERS')text(d,'p','共同企业 '+(e.companies||[]).map(nameOf).join('、'));
 if(e.evidence)text(d,'p',e.evidence);
 if(e.t==='CANDIDATE_INPUT'){
   const p=panes.get(focus?.side||'base');
   for(const [firm,product] of [[e.a,e.up],[e.b,e.down]]){
     const record=p.out.get(firm)?.find(x=>x.t==='SUPPLIES'&&x.b===product);
     if(record)text(d,'p',nameOf(firm)+' → '+nameOf(product)+' · '+(record.year||'年份未列'));
   }
   text(d,'p','依据两端企业的产品和设备用途推断投入方向，采购双方和订单尚未核实。');
 }
 const file=e.t==='SUPPLIES'||e.t==='CANDIDATE_INPUT'?'provision.csv':e.t==='IN_STAGE'?'inputs.csv':'sequence.csv';
 const a=text(d,'a',e.t==='SHARES_SUPPLIERS'?'查看 ETO 数据依据':'查看原表 '+file);a.href=e.t==='SHARES_SUPPLIERS'?'https://eto.tech/dataset-docs/chipexplorer/':'https://github.com/georgetown-cset/eto-supply-chain/blob/98dcb7821ff96d723a2ca4ff0feed77e591b204e/data/'+file;a.target='_blank';a.rel='noopener';
}
function readRule(){
 const exit=el('mode').value==='exit';
 return {exit,region:el('region').value,firm:el('firm').value,process:exit?'':el('process').value,product:exit?'':el('product').value,year:exit?'':el('year').value,rate:exit?100:Number(el('rate').value)};
}
function targets(rule){
 const firms=new Set(model.nodes.filter(n=>n.kind==='Company'&&(!rule.region||rule.region===n.hq)&&(!rule.firm||rule.firm===n.id)).map(n=>n.id));
 const hits=supplies.filter(e=>firms.has(e.a)&&(!rule.year||String(e.year)===rule.year)&&(!rule.product||e.b===rule.product)&&(!rule.process||area(e.b).some(p=>p.group===rule.process)));
 return {firms,hits};
}
function preview(event){
 const numeric=el('rate-number'),slider=el('rate');
 if(event?.target===numeric){
   if(numeric.validity.valid)slider.value=numeric.value;
 }else if(!event||event.target===slider)numeric.value=slider.value;
 const r=readRule();for(const id of ['process','product','year','rate','rate-number'])el(id).disabled=r.exit;
 el('rate-controls').hidden=r.exit;el('exit-note').hidden=!r.exit;
 drawChips();const {firms,hits}=targets(r);
 el('preview').textContent=(r.exit?'将移出 '+firms.size+' 家企业，涉及 ':'命中 ')+hits.length+' 条供给记录。';
}
function countOrigins(records,markets){
 const origins=new Map();
 for(const e of records){
   const key=e.b+'|'+e.year,hq=byId.get(e.a)?.hq;
   if(!hq||!markets.has(key))continue;
   if(!origins.has(key))origins.set(key,new Set());
   origins.get(key).add(hq);
 }
 return origins;
}
function simulate(r){
 const {firms,hits}=targets(r),changed=new Set(hits.map(e=>e.id)),cut=new Set(),markets=new Map(),survivingGroups=new Map();
 const removed=r.exit?firms:new Set();
 const remaining=supplies.flatMap(e=>{
   const match=changed.has(e.id),active=!(match&&r.rate===100);
   if(active){for(const p of area(e.b)){if(!survivingGroups.has(p.group))survivingGroups.set(p.group,new Set());survivingGroups.get(p.group).add(e.a);}}
   if(!active)cut.add(e.a+'|'+e.b);
   if(match){const key=e.b+'|'+e.year,m=markets.get(key)||{id:e.b,year:e.year||'',loss:0,unknown:0,edges:0};m.edges++;if(e.pct==null)m.unknown++;else m.loss+=Number(e.pct)*r.rate/100;markets.set(key,m);}
   return active?[match?{...e,available:e.pct==null?null:Number(e.pct)*(1-r.rate/100)}:e]:[];
 });
 for(const e of remaining)cut.delete(e.a+'|'+e.b);
 const other=model.edges.filter(e=>e.t!=='SUPPLIES'&&!removed.has(e.a)&&!removed.has(e.b)).flatMap(e=>{
   if(e.t==='CANDIDATE_INPUT'&&(cut.has(e.a+'|'+e.up)||cut.has(e.b+'|'+e.down)))return [];
   if(e.t==='SHARES_SUPPLIERS'&&cut.size){const ids=(e.companies||[]).filter(id=>survivingGroups.get(e.a)?.has(id)&&survivingGroups.get(e.b)?.has(id));return ids.length?[{...e,companies:ids,n:ids.length}]:[];}
   return [e];
 });
 const suppliersByMarket=records=>{
   const groups=new Map();
   for(const e of records){
     const key=e.b+'|'+e.year;
     if(!markets.has(key))continue;
     if(!groups.has(key))groups.set(key,new Set());
     groups.get(key).add(e.a);
   }
   return groups;
 };
 const beforeFirms=suppliersByMarket(supplies),afterFirms=suppliersByMarket(remaining);
 const lostProducts=new Set(),survivingEdges=new Set();
 for(const [key,m] of markets){
   m.beforeFirms=beforeFirms.get(key).size;
   m.afterFirms=afterFirms.get(key)?.size||0;
   if(!m.afterFirms)lostProducts.add(m.id);
 }
 if(r.exit)for(const e of remaining)if(markets.has(e.b+'|'+e.year))survivingEdges.add(e.id);
 const isolated=[...markets.values()].filter(m=>!m.afterFirms).length;
 const before=countOrigins(supplies,markets),after=countOrigins(remaining,markets);
 for(const [key,m] of markets){m.originsBefore=before.get(key)?.size||0;m.originsAfter=after.get(key)?.size||0;}
 return {rule:r,hits,changed,removed,lostProducts,survivingEdges,isolated,nodes:model.nodes.filter(n=>!removed.has(n.id)),edges:[...remaining,...other],markets:[...markets.values()].sort((a,b)=>a.afterFirms-b.afterFirms||b.loss-a.loss)};
}
function fitComparison(ids){
 const points=ids.map(id=>coords.get(id)).filter(Boolean);
 if(!points.length)return;
 const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
 const x1=Math.min(...xs),x2=Math.max(...xs),y1=Math.min(...ys),y2=Math.max(...ys);
 const hosts=[...panes.keys()].map(el);
 const width=Math.min(...hosts.map(h=>h.clientWidth)),height=Math.min(...hosts.map(h=>h.clientHeight));
 const zoom=Math.max(.02,Math.min(1.65,Math.max(45,width-112)/(x2-x1+100),Math.max(45,height-84)/(y2-y1+100)))*window.devicePixelRatio;
 panes.forEach(p=>p.graph.setZoomAndPan(zoom,(x1+x2)/2,(y1+y2)/2));
}
let exitPositions=null;
function restoreExitPositions(){
 if(!exitPositions)return;
 for(const [id,point] of exitPositions)coords.set(id,point);
 exitPositions=null;
}
function arrangeExit(result){
 const products=[...new Set(result.markets.map(m=>m.id))],firm=[...result.removed][0];
 const peers=new Set(result.edges.filter(e=>result.survivingEdges.has(e.id)).map(e=>e.a));
 const slots=new Map([[firm,{x:-138,y:0}]]);
 products.forEach((id,i)=>slots.set(id,{x:140,y:(i-(products.length-1)/2)*76}));
 [...peers].forEach((id,i)=>slots.set(id,{x:-240,y:(i-(peers.size-1)/2)*44+(i>=peers.size/2?24:-24)}));
 exitPositions=new Map([...slots.keys()].map(id=>[id,coords.get(id)]));
 for(const [id,point] of slots)coords.set(id,point);
}
function isShockLayer(p){
 return p.id==='sim'&&!!active&&(active.removed.size>0||active.rule.rate>0&&active.hits.length>0);
}
function updateImpactBars(result){
 const {hits,rule,removed}=result,count=hits.length,rate=count?rule.rate:0;
 for(const after of [false,true]){
   const bar=el(after?'after-impact':'before-impact');bar.hidden=false;bar.replaceChildren();
   const keep=after?100-rate:100;
   const title=rule.exit&&removed.size?(after?removed.size+' 家退出 · 移除 '+count+' 条供给':removed.size+' 家目标企业 · 原有 '+count+' 条供给'):
    !count?'未命中供给记录':!after?count+' 条目标供给 · 原始强度':rate===100?'切断 '+count+' 条供给':rate===0?'未削减 · 供给不变':count+' 条供给削减 '+rate+'%';
   text(bar,'span',title);
   if(count){text(bar,'strong','保留 '+Number(keep.toFixed(1))+'%');bar.style.setProperty('--keep',keep+'%');}
   bar.classList.toggle('is-cut',after&&rate>0);bar.classList.toggle('no-hits',!count);
   bar.title='保留率仅针对本次选中的供给记录，按设置的削减强度计算。';
 }
}
function apply(){
 preview();
 clearViewHistory();stopSpring();restoreLayout();restoreExitPositions();focus=null;selection=null;queryRevision++;showOverview();el('overview').disabled=false;panelToggle('filters','filter-panel',false);
 active=simulate(readRule());el('comparison').hidden=false;el('panes').classList.add('split');el('result').hidden=false;
 if(active.rule.exit&&active.removed.size===1)arrangeExit(active);
 renderPane('base',model.nodes,model.edges);
 el('basecount').textContent=model.nodes.length+' 个节点 · '+model.edges.length+' 条关系';
 renderPane('sim',active.nodes,active.edges,active.rule.exit?active.survivingEdges:active.rule.rate?active.changed:new Set());el('simcount').textContent=active.nodes.length+' 个节点 · '+active.edges.length+' 条关系';
 updateImpactBars(active);
 document.querySelector('.workspace').classList.toggle('exit-mode',active.rule.exit);
 const affected=new Set(active.hits.flatMap(e=>[e.a,e.b]));
 if(active.rule.exit)targets(active.rule).firms.forEach(id=>affected.add(id));
 const focusIds=affected.size&&affected.size<60?[...affected]:model.nodes.map(n=>n.id);
 if(active.rule.exit&&active.removed.size===1){
   const extra=active.edges.filter(e=>active.survivingEdges.has(e.id)).map(e=>e.a);
   focusIds.push(...new Set(extra));
 }
 fitComparison(focusIds);
 const box=el('summary');box.replaceChildren();const {markets,rule}=active;
 text(box,'p',[rule.exit?'节点退出':'供给收缩 '+rule.rate+'%',rule.region,rule.firm&&nameOf(rule.firm),rule.product&&nameOf(rule.product),rule.process&&nameOf(rule.process),rule.year].filter(Boolean).join(' · '));
 if(!rule.exit&&active.hits.length)text(box,'p',rule.rate===100?'断供记录从右图移除。':rule.rate>0?'右图橙色虚线表示限供，保留供给关系，节点数和关系数不变。':'本次强度为零，两侧网络一致。');
 text(box,'p',active.hits.length+' 条供给记录命中，'+markets.filter(m=>m.loss>30+1e-8).length+' 个产品－年份的已知暴露超过 30%。');
 text(box,'p',active.isolated+' 个产品－年份失去全部已列名供给关系。');
 const multiBefore=markets.filter(m=>m.originsBefore>=2).length,multiAfter=markets.filter(m=>m.originsAfter>=2).length;
 text(box,'p','命中的 '+markets.length+' 个产品－年份中，至少有两个总部地域供货的数量：'+multiBefore+' → '+multiAfter+'。');
 const inferred=model.edges.length-active.edges.length-(rule.rate===100?active.hits.length:0);
 if(inferred>0)text(box,'p','另有 '+inferred+' 条候选投入或共享供应商关系失去依据，已同步移除。');
 const output=text(box,'details','');output.open=markets.length<=12;text(output,'summary','产品影响明细 · '+markets.length);
 const table=text(output,'table',''),head=text(table,'tr','');
 for(const title of ['产品 / 年份','列名企业','已知暴露'])text(head,'th',title);
 for(const m of markets){const tr=text(table,'tr','');if(!m.afterFirms)tr.className='lost-market';text(tr,'td',nameOf(m.id)+' '+(m.year||'年份未列'));text(tr,'td',m.beforeFirms+' → '+m.afterFirms);text(tr,'td',Number(m.loss.toFixed(2))+'%');}
 text(box,'p','暴露按原全球销售份额计。'+(markets.some(m=>m.unknown)?'部分份额缺失，已知暴露为下界。':''));
 el('result').parentElement.scrollTop=0;
}
function reset(){
 document.querySelector('.workspace').classList.remove('exit-mode');
 clearViewHistory();stopSpring();restoreLayout();restoreExitPositions();focus=null;selection=null;queryRevision++;showOverview();el('overview').disabled=true;
 el('before-impact').hidden=el('after-impact').hidden=true;
 active=null;el('comparison').hidden=true;el('panes').classList.remove('split');el('result').hidden=true;destroyPane('sim');
 renderPane('base',model.nodes,model.edges);el('basecount').textContent=model.nodes.length+' 个节点 · '+model.edges.length+' 条关系';
}
el('policy').oninput=preview;el('policy').onsubmit=e=>{e.preventDefault();apply();};el('reset').onclick=reset;
el('fit').onclick=fitBranch;
for(const [id,factor] of [['plus',1.35],['minus',1/1.35]])el(id).onclick=()=>panes.forEach(p=>p.graph.setZoom(p.graph.getScale()*factor));
el('export').onclick=()=>{if(!active)return;const lines=[['产品ID','产品','年份','已知暴露(%)','命中关系数','缺失份额数','基准供应商总部地域数','情景供应商总部地域数','冲击条件'],...active.markets.map(m=>[m.id,nameOf(m.id),m.year,m.loss.toFixed(3),m.edges,m.unknown,m.originsBefore,m.originsAfter,JSON.stringify(active.rule)])];
 const csv=lines.map(l=>l.map(x=>'"'+String(x).replaceAll('"','""')+'"').join(',')).join('\r\n');
 const u=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=u;a.download='政策冲击明细.csv';a.click();setTimeout(()=>URL.revokeObjectURL(u),5000);};
el('connect').onclick=()=>el('credentials').click();
el('credentials').onchange=async e=>{
 const f=e.target.files[0];if(!f)return;el('connect').disabled=true;const prev=el('source').textContent;el('source').textContent='正在查询全图…';
 try{if(f.size>65536)throw Error('请选择 Aura 连接文件');
   const c=Object.fromEntries((await f.text()).split(/\r?\n/).map(s=>s.trim().match(/^(NEO4J_[A-Z]+)=(.*)$/)).filter(Boolean).map(m=>[m[1],m[2].trim().replace(/^["']|["']$/g,'')]));
   const host='f9a9e717.databases.neo4j.io';if(!c.NEO4J_URI||new URL(c.NEO4J_URI).hostname!==host||!c.NEO4J_USERNAME||!c.NEO4J_PASSWORD)throw Error('实例不匹配');
   const token=btoa(String.fromCharCode(...new TextEncoder().encode(c.NEO4J_USERNAME+':'+c.NEO4J_PASSWORD)));
   const query=async(statement,parameters={})=>{
   const response=await fetch('https://'+host+'/db/'+encodeURIComponent(c.NEO4J_DATABASE||'neo4j')+'/query/v2',{method:'POST',cache:'no-store',redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',headers:{'Content-Type':'application/json',Authorization:'Basic '+token},body:JSON.stringify({statement,parameters,accessMode:'Read'}),signal:AbortSignal.timeout(45000)});
   if(!response.ok)throw Error('HTTP '+response.status);const payload=await response.json();if(payload.errors?.length)throw Error('数据库查询失败');
     return payload.data.values;
   };
   const rows=await query(seed.query);
   prepare(...rows[0]);readAura=query;el('source').textContent='全图实时读取 · '+new Date().toLocaleTimeString('zh-CN');
 }catch(err){el('source').textContent=prev+' · '+err.message;}finally{e.target.value='';el('connect').disabled=false;}
};
el('source').textContent='公开全图快照 · '+new Date(seed.timestamp).toLocaleDateString('zh-CN',{timeZone:'Asia/Shanghai'});
wireCommands();prepare(seed.nodes,seed.edges);
const entry=new URLSearchParams(location.search),companyName=entry.get('company');
const branchId=entry.get('branch');
if(branchId&&byId.has(branchId)){
 const neighbors=['direct','neighbors'].includes(entry.get('view'));
 selectNode(branchId,'base',!neighbors,{neighbors,full:!neighbors});
}else if(companyName){
 const company=model.nodes.find(n=>n.kind==='Company'&&n.name===companyName);
 if(company){
   selectNode(company.id,'base',true);
   const processIds=(entry.get('processes')||'').split(',').filter(id=>byId.get(id)?.kind==='Process');
   const p=panes.get('base'),related=chainPaths(company.id,p).filter(path=>path.some(id=>processIds.includes(id)));
   if(related.length){
     const box=document.createElement('section');box.className='pair-routes';
     text(box,'h3',processIds.map(nameOf).join(' × '));
     for(const process of processIds){
       const matching=related.filter(path=>path.includes(process));
       for(const path of matching){
         const edges=path.slice(1).flatMap((to,i)=>(p.out.get(path[i])||[]).filter(e=>e.b===to&&(e.t==='SUPPLIES'||pathTypes.has(e.t))));
         action(box,path.slice(1,path.indexOf(process)+1).map(nameOf).join(' → '),()=>inspectPath(path,edges,'base',true)).className='record';
       }
     }
     el('detail').querySelector('.tools').after(box);
   }
 }else{el('search').value=companyName;runQuery(null,companyName);}
}
