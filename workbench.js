'use strict';
const el=id=>document.getElementById(id);
const seed=JSON.parse(el('snapshot').textContent);
const zz={N20:'EUV 光刻机',N21:'干式 ArF 光刻机',N22:'浸没式 ArF 光刻机',N19:'光刻设备',N79:'存储器测试设备',N80:'片上系统测试设备',N120:'测试设备'};
const kinds={Company:'企业',Product:'产品',Process:'工序',Stage:'阶段'};
const relations={SUPPLIES:'企业供给',IS_TYPE_OF:'产品分类',USED_IN:'投入工序',IN_STAGE:'生产阶段',NEXT_PROCESS:'工序先后',CANDIDATE_INPUT:'候选投入依赖',SHARES_SUPPLIERS:'共享供应商'};
const geography={USA:['美国','#4485bc'],JPN:['日本','#d07887'],NLD:['荷兰','#de9e48'],DEU:['德国','#9267bf'],CHN:['中国大陆','#be6350'],TWN:['中国台湾','#48a89b'],KOR:['韩国','#747eb6'],SGP:['新加坡','#89ad59'],FRA:['法国','#c97dad'],GBR:['英国','#9a7756'],ISR:['以色列','#4399a6'],AUT:['奥地利','#998067'],CHE:['瑞士','#ad78a6'],ITA:['意大利','#9c9b49'],CAN:['加拿大','#bb8775'],SWE:['瑞典','#64a9ba'],MYS:['马来西亚','#aa76be'],HUN:['匈牙利','#a89263'],BLR:['白俄罗斯','#75a389'],CZE:['捷克','#96a875'],LUX:['卢森堡','#a69db1']};
const anchors={N7:[-1130,-375],N0:[-1130,70],N117:[-550,-490],N118:[-560,-40],N25:[-40,-410],N35:[-40,55],N46:[385,-485],N16:[385,-225],N57:[410,110],N69:[1030,-310],N78:[1000,235],unplaced:[-650,485]};
const stageCoords={S1:[-1320,-630],S2:[-260,-670],S3:[1120,-640]};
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
   group.forEach((n,i)=>{const theta=i*2.39996323,r=24+Math.sqrt(i)*18;coords.set(n.id,{x:x+1.14*r*Math.cos(theta),y:y+r*Math.sin(theta)});});
 }
 for(const [id,k,first] of [['firm','Company','全部企业'],['product','Product','全部产品'],['process','Process','全部工序']]){
   options(id,ns.filter(n=>n.kind===k).map(n=>[n.id,nameOf(n.id)]).sort((a,b)=>a[1].localeCompare(b[1])),first);
 }
 const codes=[...new Set(ns.filter(n=>n.hq).map(n=>n.hq))].sort();
 options('region',codes.map(c=>[c,geography[c]?.[0]||c]),'全部地域');
 options('year',[...new Set(supplies.map(e=>e.year).filter(Boolean))].sort().reverse().map(y=>[y,y]),'全部年份');
 if(el('year').querySelector('option[value="2025"]'))el('year').value='2025';
 el('matches').replaceChildren(...ns.map(n=>new Option(nameOf(n.id),n.id+' · '+nameOf(n.id))));
 el('legend').replaceChildren();for(const c of codes){const s=text(el('legend'),'span','');const i=text(s,'i','');i.className='swatch';i.style.background=geography[c]?.[1]||'#92a4aa';s.append(geography[c]?.[0]||c);}
 el('inventory').textContent=ns.length+' 个节点 · '+es.length+' 条关系';
 el('steps').replaceChildren();for(const s of ns.filter(n=>n.kind==='Stage').sort((a,b)=>a.id.localeCompare(b.id))){
   const links=model.edges.filter(e=>e.t==='IN_STAGE'&&e.b===s.id);const div=text(el('steps'),'div','');div.className='stage';text(div,'strong',s.name);
   links.forEach(e=>{const b=text(div,'button',nameOf(e.a));b.onclick=()=>locate(e.a);});
 }
 reset();inspectNode(byId.get('N25')||ns[0]);preview();
}
function destroyPane(id){const pane=panes.get(id);if(pane){cancelAnimationFrame(pane.frame);pane.handlers.forEach(h=>h.destroy());pane.graph.destroy();panes.delete(id);}el(id).replaceChildren();}
function attachLabels(id,pane,ns,es,changed){
 const layer=document.createElement('div');layer.className='graph-labels';el(id).append(layer);
 const hits=active?.hits||[];
 const special=new Set(hits.length<=8?hits.flatMap(e=>[e.a,e.b]):[]);
 const local=hits.length<=8?es.filter(e=>changed.has(e.id)):[];
 const marks=[];
 const loose=text(layer,'span','工序待归属');loose.className='graph-label';
 marks.push({tag:loose,point:{x:anchors.unplaced[0],y:anchors.unplaced[1]},offset:8});
 for(const n of ns){
   if(!['Process','Stage'].includes(n.kind)&&!special.has(n.id)&&n.id!==selection)continue;
   const tag=text(layer,'span',nameOf(n.id));tag.className='graph-label '+(n.kind==='Stage'?'major ':'')+(special.has(n.id)?'subject':'');
   marks.push({tag,a:n.id,offset:n.kind==='Stage'?15:10});
 }
 for(const e of local){const value=e.available??e.pct;
   const tag=text(layer,'span',value==null?'份额未记录':Number(value.toFixed(2))+'%');tag.className='graph-label weight';marks.push({tag,a:e.a,b:e.b,offset:-13});}
 let previous='';
 function update(){
   const graph=pane.graph,zoom=graph.getScale()/window.devicePixelRatio,pan=graph.getPan(),w=el(id).clientWidth,h=el(id).clientHeight;
   const key=[zoom,pan.x,pan.y,w,h,coordinateVersion].join('|');
   if(key!==previous){
     previous=key;
     for(const m of marks){let p=m.point||coords.get(m.a);if(m.b){const q=coords.get(m.b);p={x:(p.x+q.x)/2,y:(p.y+q.y)/2};}
       const x=(p.x-pan.x)*zoom+w/2,y=(p.y-pan.y)*zoom+h/2+m.offset;
       m.tag.style.left=x+'px';m.tag.style.top=y+'px';m.tag.hidden=x<-50||y<0||x>w+50||y>h-10;
     }
   }
   pane.frame=requestAnimationFrame(update);
 }
 update();
}
let coordinateVersion=0;
function renderPane(id,ns,es,changed=new Set()){
 destroyPane(id);
 const nn=ns.map(n=>({id:n.id,size:({Company:10,Product:12,Process:24,Stage:31})[n.kind]||10,
   color:n.kind==='Company'?(geography[n.hq]?.[1]||'#94a5a8'):({Stage:'#1e4555',Process:'#667e85',Product:'#b1c3c5'})[n.kind],
   caption:'',captionAlign:'bottom',captionSize:16}));
 const rr=es.map(e=>({id:e.id,from:e.a,to:e.b,color:changed.has(e.id)?'#293e48':e.t==='NEXT_PROCESS'?'#778d93':e.t==='SUPPLIES'?'#c6d2d6':'#dde5e6',
   width:e.t==='SUPPLIES'?(e.available??e.pct)==null?1:1+.07*(e.available??e.pct):e.t==='NEXT_PROCESS'?2.2:.85,type:e.t}));
 const graph=new NeoGraph.NVL(el(id),nn,rr,{layout:'free',renderer:'canvas',disableTelemetry:true,disableWebWorkers:true,minZoom:.02,maxZoom:5,initialZoom:.35});
 graph.setNodePositions(ns.map(n=>({id:n.id,...coords.get(n.id)})));
 const drag=new NeoGraph.DragNodeInteraction(graph),click=new NeoGraph.ClickInteraction(graph,{selectOnClick:true});
 const handlers=[drag,click,new NeoGraph.PanInteraction(graph),new NeoGraph.ZoomInteraction(graph)];
 const localEdges=new Map(es.map(e=>[e.id,e]));
 const syncDrag=moved=>{for(const n of moved){const p=graph.getPositionById(n.id);coords.set(n.id,{x:p.x,y:p.y});for(const pane of panes.values())if(pane.graph!==graph&&pane.ids.has(n.id))pane.graph.setNodePositions([{id:n.id,x:p.x,y:p.y}]);}coordinateVersion++;};
 drag.updateCallback('onDrag',syncDrag);drag.updateCallback('onDragEnd',syncDrag);
 click.updateCallback('onNodeClick',n=>inspectNode(byId.get(n.id),es,id==='sim'?'政策情景':'基准网络'));
 click.updateCallback('onRelationshipClick',r=>inspectEdge(localEdges.get(r.id)));
 const pane={graph,handlers,ids:new Set(ns.map(n=>n.id))};panes.set(id,pane);attachLabels(id,pane,ns,es,changed);
 if(!active)requestAnimationFrame(()=>{if(panes.get(id)?.graph===graph)graph.fit(nn.map(n=>n.id),{animated:false});});
}
function inspectNode(n,edges=model.edges,side='基准网络'){
 if(!n)return;selection=n.id;const d=el('detail');d.replaceChildren();text(d,'strong',nameOf(n.id)+' · '+n.id);text(d,'p',side+' · '+kinds[n.kind]+(n.hq?' · 总部地域 '+(geography[n.hq]?.[0]||n.hq):''));
 const m=seed.meta[n.id]||{};
 if(m.aliases?.length)text(d,'p','别名 · '+m.aliases.join('、'));
 if(n.kind==='Product'){
   text(d,'p',[m.name,m.kind, m.year].filter(Boolean).join(' · '));
   for(const p of area(n.id))text(d,'p',p.stage+' / '+p.process+' · '+p.path.map(nameOf).join(' → '));
   if(m.description){const more=text(d,'details','');text(more,'summary','产品说明');text(more,'p',m.description);}
 }
 if(n.kind==='Company'){const paths=new Set(edges.filter(e=>e.t==='SUPPLIES'&&e.a===n.id).flatMap(e=>area(e.b).map(p=>p.stage+' / '+p.process)));text(d,'p',[...paths].join('、'));}
 if(n.kind==='Process'){for(const [t,edges] of [['前序',model.edges.filter(e=>e.t==='NEXT_PROCESS'&&e.b===n.id).map(e=>e.a)],['后序',model.edges.filter(e=>e.t==='NEXT_PROCESS'&&e.a===n.id).map(e=>e.b)]])text(d,'p',t+' · '+(edges.map(nameOf).join('、')||'原表未列出'));}
 const neighbors=edges.filter(e=>e.a===n.id||e.b===n.id);const more=text(d,'details','');text(more,'summary','关联记录（'+neighbors.length+'）');for(const e of neighbors){const b=text(more,'button',relations[e.t]+' · '+nameOf(e.a===n.id?e.b:e.a));b.onclick=()=>inspectEdge(e);}
}
function inspectEdge(e){if(!e)return;const d=el('detail');d.replaceChildren();text(d,'strong',relations[e.t]);text(d,'p',nameOf(e.a)+' → '+nameOf(e.b));
 if(e.t==='SUPPLIES')text(d,'p',(e.year||'年份未记录')+' · '+(e.pct==null?'基准份额未记录':'基准销售份额 '+e.pct+'%')+(e.available==null?'':' · 情景可用 '+e.available.toFixed(2)+'%'));
 if(e.t==='SHARES_SUPPLIERS')text(d,'p','共同企业 '+(e.companies||[]).map(nameOf).join('、'));
 if(e.evidence)text(d,'p',e.evidence);
 if(e.t==='CANDIDATE_INPUT')text(d,'p','由产品投入关系推导的候选企业连接。');
 const file=e.t==='SUPPLIES'?'provision.csv':e.t==='IN_STAGE'?'inputs.csv':'sequence.csv';
 const a=text(d,'a',e.t==='SHARES_SUPPLIERS'?'查看 ETO 数据依据':'查看原表 '+file);a.href=e.t==='SHARES_SUPPLIERS'?'https://eto.tech/dataset-docs/chipexplorer/':'https://github.com/georgetown-cset/eto-supply-chain/blob/98dcb7821ff96d723a2ca4ff0feed77e591b204e/data/'+file;a.target='_blank';a.rel='noopener';
}
function locate(id){
 if(!byId.has(id))return;
 inspectNode(byId.get(id));
 for(const pane of panes.values())if(pane.ids.has(id)){
   pane.graph.updateElementsInGraph([{id,caption:nameOf(id),selected:true}],[]);
   pane.graph.fit([id],{maxZoom:1.4,animated:false});
 }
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
function preview(){
 const r=readRule();for(const id of ['process','product','year','rate'])el(id).disabled=r.exit;
 el('strength').value=r.rate+'%';const {firms,hits}=targets(r);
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
 const remainingMarkets=new Set(remaining.map(e=>e.b+'|'+e.year));
 const isolated=[...markets.keys()].filter(key=>!remainingMarkets.has(key)).length;
 const before=countOrigins(supplies,markets),after=countOrigins(remaining,markets);
 for(const [key,m] of markets){m.originsBefore=before.get(key)?.size||0;m.originsAfter=after.get(key)?.size||0;}
 return {rule:r,hits,changed,isolated,nodes:model.nodes.filter(n=>!removed.has(n.id)),edges:[...remaining,...other],markets:[...markets.values()].sort((a,b)=>b.loss-a.loss)};
}
function fitComparison(ids){
 const points=ids.map(id=>coords.get(id)).filter(Boolean);
 if(!points.length)return;
 const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
 const x1=Math.min(...xs),x2=Math.max(...xs),y1=Math.min(...ys),y2=Math.max(...ys);
 const width=Math.min(el('base').clientWidth,el('sim').clientWidth),height=Math.min(el('base').clientHeight,el('sim').clientHeight);
 const zoom=Math.min(1.65,width/(x2-x1+155),height/(y2-y1+155))*window.devicePixelRatio;
 panes.forEach(p=>p.graph.setZoomAndPan(zoom,(x1+x2)/2,(y1+y2)/2));
}
function apply(){
 preview();
 active=simulate(readRule());el('comparison').hidden=false;el('panes').classList.add('split');el('result').hidden=false;
 renderPane('base',model.nodes,model.edges,active.changed);
 renderPane('sim',active.nodes,active.edges,active.changed);el('simcount').textContent=active.nodes.length+' 个节点 · '+active.edges.length+' 条关系';
 const focus=active.hits.length>0&&active.hits.length<=8?[...new Set(active.hits.flatMap(e=>[e.a,e.b]))]:model.nodes.map(n=>n.id);
 requestAnimationFrame(()=>{if(active)fitComparison(focus);});
 const box=el('summary');box.replaceChildren();const {markets,rule}=active;
 text(box,'p',[rule.exit?'节点退出':'供给收缩 '+rule.rate+'%',rule.region,rule.firm&&nameOf(rule.firm),rule.product&&nameOf(rule.product),rule.process&&nameOf(rule.process),rule.year].filter(Boolean).join(' · '));
 text(box,'p',active.hits.length+' 条供给记录命中，'+markets.filter(m=>m.loss>30+1e-8).length+' 个产品－年份的已知暴露超过 30%。');
 text(box,'p',active.isolated+' 个产品－年份失去全部已列名供给关系。');
 const multiBefore=markets.filter(m=>m.originsBefore>=2).length,multiAfter=markets.filter(m=>m.originsAfter>=2).length;
 text(box,'p','命中的 '+markets.length+' 个产品－年份中，至少有两个总部地域供货的数量：'+multiBefore+' → '+multiAfter+'。');
 const table=text(box,'table','');for(const m of markets.slice(0,5)){const tr=text(table,'tr','');text(tr,'td',nameOf(m.id)+' '+m.year);text(tr,'td',m.loss.toFixed(2)+'%');}
 text(box,'p','暴露按原全球销售份额计。'+(markets.some(m=>m.unknown)?'部分份额缺失，已知暴露为下界。':''));
}
function reset(){
 active=null;el('comparison').hidden=true;el('panes').classList.remove('split');el('result').hidden=true;destroyPane('sim');
 renderPane('base',model.nodes,model.edges);el('basecount').textContent=model.nodes.length+' 个节点 · '+model.edges.length+' 条关系';
}
el('policy').oninput=preview;el('policy').onsubmit=e=>{e.preventDefault();apply();};el('reset').onclick=reset;
document.querySelectorAll('[data-demo]').forEach(button=>button.onclick=()=>{
 const type=button.dataset.demo;
 el('mode').value=type==='exit'?'exit':'edge';el('region').value=type==='region'?'JPN':'';
 el('firm').value=type==='region'?'':'P175';el('product').value=type==='one'?'N80':'';
 el('process').value='';el('year').value='2025';el('rate').value=50;preview();
});
el('fit').onclick=()=>active?fitComparison(model.nodes.map(n=>n.id)):panes.forEach(p=>p.graph.fit([...p.ids],{animated:false}));
for(const [id,factor] of [['plus',1.35],['minus',1/1.35]])el(id).onclick=()=>panes.forEach(p=>p.graph.setZoom(p.graph.getScale()*factor));
function search(){const v=el('search').value.trim().toLowerCase();if(!v)return;
 const found=byId.get(el('search').value.split(' · ')[0])||model.nodes.find(n=>[n.id,n.name,nameOf(n.id),...(seed.meta[n.id]?.aliases||[])].some(x=>x.toLowerCase().includes(v)));
 if(found)locate(found.id);else el('detail').textContent='没有匹配节点。';}
el('locate').onclick=search;el('search').onkeydown=e=>{if(e.key==='Enter')search();};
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
   const response=await fetch('https://'+host+'/db/'+encodeURIComponent(c.NEO4J_DATABASE||'neo4j')+'/query/v2',{method:'POST',cache:'no-store',redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',headers:{'Content-Type':'application/json',Authorization:'Basic '+token},body:JSON.stringify({statement:seed.query,accessMode:'Read'}),signal:AbortSignal.timeout(45000)});
   if(!response.ok)throw Error('HTTP '+response.status);const payload=await response.json();if(payload.errors?.length)throw Error('数据库查询失败');
   prepare(...payload.data.values[0]);el('source').textContent='全图实时读取 · '+new Date().toLocaleTimeString('zh-CN');
 }catch(err){el('source').textContent=prev+' · '+err.message;}finally{e.target.value='';el('connect').disabled=false;}
};
el('source').textContent='公开全图快照 · '+new Date(seed.timestamp).toLocaleDateString('zh-CN',{timeZone:'Asia/Shanghai'});
prepare(seed.nodes,seed.edges);
