'use strict';
const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
const pictograms={
 Company:'<path d="M3 20V8l6 3V7l6 3V4h4l2 16z"/><path d="M7 15h1m4 0h1m4 0h1"/>',
 Product:'<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 3v3m6-3v3m-6 12v3m6-3v3M3 9h3m-3 6h3m12-6h3m-3 6h3"/><rect x="10" y="10" width="4" height="4"/>',
 Process:'<path d="M3 6h18M3 12h18M3 18h18"/><circle cx="8" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="10" cy="18" r="2"/>',
 Stage:'<path d="M3 8l9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5"/>'
};
const glyphs=Object.fromEntries(Object.entries(pictograms).map(([k,v])=>[k,'data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="2.1" stroke-linejoin="round" stroke-linecap="round">'+v+'</svg>')]));
const typeSize={Company:15,Product:18,Process:28,Stage:34};
const pathTypes=new Set(['IS_TYPE_OF','USED_IN','IN_STAGE']);
const relationVerb={SUPPLIES:'供应',IS_TYPE_OF:'归类于',USED_IN:'投入',IN_STAGE:'属于阶段',NEXT_PROCESS:'后续工序',SHARES_SUPPLIERS:'共享供应商',CANDIDATE_INPUT:'候选投入'};
const edgeKeys={
 SUPPLIES:{label:'企业供给',color:'#266961',dash:[],head:'arrow'},
 USED_IN:{label:'工序投入',color:'#486ba4',dash:[],head:'chevron'},
 IS_TYPE_OF:{label:'产品分类',color:'#986b36',dash:[5,3],head:'chevron'},
 IN_STAGE:{label:'阶段归属',color:'#766088',dash:[1,3],head:'diamond'},
 NEXT_PROCESS:{label:'工序先后',color:'#4b6074',dash:[9,3],head:'arrow'},
 CANDIDATE_INPUT:{label:'候选投入',color:'#946857',dash:[6,3,1,3],head:'chevron'},
 SHARES_SUPPLIERS:{label:'共享供应商',color:'#68756c',dash:[2,4],head:'pair'}
};
let focus=null,spring=null,coordinateVersion=0,clusterInfo=new Map(),layoutGroup=new Map(),processStage=new Map();
let branchLayout=null;
// Use a spanning tree only to assign positions. Every edge of the union is
// rendered separately, including supplies to products in another sector.
function layoutSectors(rows,edges){
 const root=focus.id,links=new Map([...rows.keys()].map(id=>[id,new Set()]));
 for(const e of edges.values()){links.get(e.a).add(e.b);links.get(e.b).add(e.a);}
 const parent=new Map([[root,null]]),children=new Map(),queue=[root];
 for(let i=0;i<queue.length;i++){
   const id=queue[i],next=[...links.get(id)].filter(n=>!parent.has(n));
   next.sort((a,b)=>nameOf(a).localeCompare(nameOf(b),'zh-CN'));
   children.set(id,next);
   for(const n of next){parent.set(n,id);queue.push(n);}
 }
 if(queue.length!==rows.size)return false;
 const weight=new Map();
 for(const id of queue.slice().reverse()){
   const sum=children.get(id).reduce((s,n)=>s+weight.get(n),0);
   weight.set(id,Math.max(rows.get(id).kind==='Process'?14:1, sum+.45));
 }
 const host=el('base'),aspect=Math.max(.72,Math.min(1.9,host.clientWidth/host.clientHeight));
 const rx=680*Math.sqrt(aspect),ry=680/Math.sqrt(aspect);
 const targets=[{id:root,x:0,y:0}],sector=new Map();
 let leaf=0;
 function place(id,start,end,depth,group){
   const list=children.get(id),sum=list.reduce((s,n)=>s+weight.get(n),0);
   let angle=start;
   for(const child of list){
     const step=(end-start)*weight.get(child)/sum,mid=angle+step/2;
     const n=rows.get(child),g=group||child;
     let r=Math.min(.81,.40+depth*.112);
     if(n.kind==='Company')r=.89+(leaf++%3)*.086;
     else if(n.kind==='Process'&&depth===1)r=.39;
     else if(n.kind==='Stage')r=.36;
     targets.push({id:child,x:rx*r*Math.cos(mid),y:ry*r*Math.sin(mid)});
     sector.set(child,g);
     const pad=Math.min(step*.09,depth===1?.022:.009);
     place(child,angle+pad,angle+step-pad,depth+1,g);
     angle+=step;
   }
 }
 place(root,-Math.PI/2,Math.PI*1.5,1,null);
 // Separate small families with nearly coincident leaves without changing
 // their sector or merging any of their company identities.
 for(let pass=0;pass<10;pass++){
   for(let i=1;i<targets.length;i++)for(let j=1;j<i;j++){
     const a=targets[i],b=targets[j],dx=a.x-b.x,dy=a.y-b.y,d=Math.hypot(dx,dy);
     const gap=(rows.get(a.id).kind==='Company'?11:18)+(rows.get(b.id).kind==='Company'?11:18);
     if(d>=gap)continue;
     const shift=(gap-d)*.5/(d||1);
     a.x+=(dx||.01)*shift;a.y+=dy*shift;b.x-=(dx||.01)*shift;b.y-=dy*shift;
   }
 }
 branchLayout={original:new Map(targets.map(t=>[t.id,{...coords.get(t.id)}])),spine:new Set(),sector,parent,aspect};
 writePositions(targets);fitBranch();return true;
}
function restoreLayout(){
 if(!branchLayout)return;
 writePositions([...branchLayout.original].map(([id,q])=>({id,...q})));branchLayout=null;
}
function layOutBranch(){
 const rows=new Map(),edges=new Map();
 for(const p of panes.values()){
   p.scope?.ids.forEach(id=>rows.set(id,byId.get(id)));
   p.scope?.edges.forEach(id=>{const e=p.edgeMap.get(id);if(e)edges.set(id,e);});
 }
 if(!rows.size)return;
 if(rows.size>=30&&focus.kind==='node'&&layoutSectors(rows,edges))return;
 const products=[...rows.values()].filter(n=>n.kind==='Product'),depth=new Map(products.map(n=>[n.id,0]));
 for(let i=0;i<products.length;i++){
   let updated=false;
   for(const e of edges.values())if(pathTypes.has(e.t)&&depth.has(e.a)&&depth.has(e.b)){
     const level=Math.min(6,depth.get(e.a)+1);if(depth.get(e.b)<level){depth.set(e.b,level);updated=true;}
   }if(!updated)break;
 }
 const maxDepth=Math.max(0,...depth.values()),columns=new Map();
 for(const n of rows.values()){
   const level=n.kind==='Company'?0:n.kind==='Product'?1+depth.get(n.id):n.kind==='Process'?maxDepth+2:maxDepth+3;
   if(!columns.has(level))columns.set(level,[]);columns.get(level).push(n.id);
 }
 // Put a documented route on the centre line, then place siblings near the
 // next product or process they actually join.
 const pane=panes.get(focus.side)||panes.get('base');
 const paths=focus.kind==='rows'?[]:chainPaths(focus.id,pane);
 const spine=focus.route||paths.sort((a,b)=>Number(b.includes('N20'))-Number(a.includes('N20'))||b.length-a.length)[0]||(focus.kind==='node'?[focus.id]:[]);
 const centre=new Set(spine),order=new Map(),neighbors=connectIndex([...edges.values()]);
 for(const [,ids] of [...columns].sort((a,b)=>b[0]-a[0])){
   const score=id=>{
     const linked=(neighbors.out.get(id)||[]).map(e=>order.get(e.b)).filter(Number.isFinite);
     return linked.length?linked.reduce((a,b)=>a+b,0)/linked.length:0;
   };
   ids.sort((a,b)=>score(a)-score(b)||nameOf(a).localeCompare(nameOf(b)));
   const anchor=ids.findIndex(id=>centre.has(id));
   if(anchor>=0)ids.splice(Math.floor(ids.length/2),0,ids.splice(anchor,1)[0]);
   ids.forEach((id,i)=>{
     let position=i-(anchor>=0?Math.floor(ids.length/2):(ids.length-1)/2);
     if(anchor<0&&spine.length>1)position+=position<0?-.7:.7;
     order.set(id,position);
   });
 }
 const vertical=Math.min(...[...panes.keys()].map(id=>el(id).clientWidth))<480;
 let x=0;const targets=[];
 for(const [,ids] of [...columns].sort((a,b)=>a[0]-b[0])){
   const rowsPerCol=Math.max(12,Math.ceil(Math.sqrt(ids.length)*2));
   ids.forEach((id,i)=>{const column=Math.floor(i/rowsPerCol),row=i%rowsPerCol,count=Math.min(rowsPerCol,ids.length-column*rowsPerCol);
     const along=x+column*120,across=ids.length<=rowsPerCol?order.get(id):row-(count-1)/2;
     targets.push(vertical?{id,x:across*172,y:along}:{id,x:along,y:across*85});});
   x+=(vertical?157:235)+(Math.ceil(ids.length/rowsPerCol)-1)*120;
 }
 const original=new Map(targets.map(t=>[t.id,{...coords.get(t.id)}]));
 branchLayout={original,spine:new Set(spine.slice(1).map((id,i)=>spine[i]+'|'+id)),vertical};
 writePositions(targets);fitBranch();
}
function connectIndex(edges){
 const out=new Map(),into=new Map();
 for(const e of edges){if(!out.has(e.a))out.set(e.a,[]);out.get(e.a).push(e);if(!into.has(e.b))into.set(e.b,[]);into.get(e.b).push(e);}
 return {out,into};
}
function scopeFor(pane,selector){
 const ids=new Set(),edges=new Set();
 const add=e=>{ids.add(e.a);ids.add(e.b);edges.add(e.id);};
 if(!selector)return null;
 if(selector.kind==='edge'){const e=pane.edgeMap.get(selector.id);if(e)add(e);else for(const id of selector.ends)if(pane.ids.has(id))ids.add(id);return {ids,edges};}
 if(selector.kind==='rows'){selector.ids.forEach(id=>{if(pane.ids.has(id))ids.add(id);});selector.edges.forEach(id=>{const e=pane.edgeMap.get(id);if(e)add(e);});return {ids,edges};}
 const id=selector.id,kind=byId.get(id)?.kind;
 if(!pane.ids.has(id))return {ids,edges};
 ids.add(id);
 const climb=(start,index,reverse)=>{
   const queue=[...start],visited=new Set(queue);
   for(let i=0;i<queue.length;i++)for(const e of index.get(queue[i])||[]){
     if(!pathTypes.has(e.t))continue;add(e);
     const other=reverse?e.a:e.b;if(!visited.has(other)){visited.add(other);queue.push(other);}
   }
 };
 if(kind==='Company'){
   const products=new Set();for(const e of pane.out.get(id)||[])if(e.t==='SUPPLIES'){add(e);products.add(e.b);}
   climb(products,pane.out,false);
 }else{
   const inputs=kind==='Process'||kind==='Stage'||kind==='Product';
   if(inputs)climb([id],pane.into,true);
   for(const product of [...ids])for(const e of pane.into.get(product)||[])if(e.t==='SUPPLIES')add(e);
   climb([id],pane.out,false);
   if(kind==='Process')for(const e of [...pane.out.get(id)||[],...pane.into.get(id)||[]])if(e.t==='NEXT_PROCESS')add(e);
 }
 return {ids,edges};
}
// A branch opens one real relationship type at a time. Paginate the union so
// baseline and scenario keep the same slots even when a supplier exits.
const branchGroups={
 Stage:[['IN_STAGE','所属工序']],Process:[['USED_IN','投入产品']],
 Product:[['IS_TYPE_OF','产品细类'],['SUPPLIES','直接供应商']],Company:[['SUPPLIES','供应产品']]
};
const branchPageSize=8;
function branchCoverage(p,id){
 const products=new Set(),firms=new Set(),queue=[id],seen=new Set(queue);
 for(let i=0;i<queue.length;i++){
   for(const e of p.into.get(queue[i])||[]){
     if(e.t==='SUPPLIES'){firms.add(e.a);continue;}
     if(!pathTypes.has(e.t)||seen.has(e.a))continue;
     seen.add(e.a);queue.push(e.a);
     if(byId.get(e.a)?.kind==='Product')products.add(e.a);
   }
 }
 return {products:products.size,firms:firms.size};
}
function prepareTiers(){
 for(const p of panes.values())p.tier=null;
 if(!focus?.isolated||focus.kind!=='node')return;
 const root=focus.id,kind=byId.get(root).kind;
 if(focus.full||kind==='Company'&&scopeFor(panes.get(focus.side),focus).ids.size<=26)return;
 const groups=branchGroups[kind].map(([type,title])=>{
   const records=new Map(),ids=new Set();
   for(const p of panes.values()){
     const index=kind==='Company'?p.out:p.into;
     const edges=(index.get(root)||[]).filter(e=>e.t===type);records.set(p.id,edges);
     for(const e of edges)ids.add(kind==='Company'?e.b:e.a);
   }
   return {type,title,records,ids:[...ids].sort((a,b)=>nameOf(a).localeCompare(nameOf(b),'zh-CN'))};
 }).filter(g=>g.ids.length);
 if(!groups.length)return;
 const group=groups.find(g=>g.type===focus.group)||groups[0];
 const pages=Math.ceil(group.ids.length/branchPageSize),page=Math.min(focus.page||0,pages-1);
 const slots=group.ids.slice(page*branchPageSize,(page+1)*branchPageSize);
 for(const p of panes.values()){
   const edges=group.records.get(p.id).filter(e=>slots.includes(kind==='Company'?e.b:e.a));
   const ids=new Set(edges.flatMap(e=>[e.a,e.b]));if(p.ids.has(root))ids.add(root);
   const captions=new Map();
   for(const id of ids){
     if(id===root){captions.set(id,kinds[kind]);continue;}
     if(byId.get(id).kind==='Company'){
       const records=edges.filter(e=>e.a===id);const e=records[0],share=e.available??e.pct;
       captions.set(id,records.length===1?[e.year,share==null?'':share+'%'].filter(Boolean).join(' · ')||'供给记录':records.length+' 条供给记录');
     }else{
       const c=branchCoverage(p,id);
       captions.set(id,(c.products?c.products+' 类产品 · ':'')+c.firms+' 家企业');
     }
   }
   p.tier={root,slots,ids,edges:new Set(edges.map(e=>e.id)),groups,group,page,pages,captions};
 }
}
function tierLayout(){
 const [p]=panes.values(),{root,slots}=p.tier;
 const narrow=Math.min(...[...panes.keys()].map(id=>el(id).clientWidth))<570;
 const targets=[{id:root,x:narrow?-98:0,y:0}];
 slots.forEach((id,i)=>{
   const angle=2*Math.PI*i/slots.length-Math.PI/2;
   const x=narrow?42:slots.length===1?235:282*Math.cos(angle);
   const y=narrow?(i-(slots.length-1)/2)*65:slots.length===1?0:165*Math.sin(angle);
   targets.push({id,x,y});
 });
 const original=new Map(targets.map(t=>[t.id,{...coords.get(t.id)}]));
 branchLayout={original,spine:new Set(),tier:true,narrow};writePositions(targets);fitBranch();
}
function fitTier(){
 const [p]=panes.values(),{root,slots}=p.tier;
 const points=[root,...slots].map(id=>coords.get(id)),xs=points.map(q=>q.x),ys=points.map(q=>q.y);
 const lowX=Math.min(...xs),hiX=Math.max(...xs),lowY=Math.min(...ys),hiY=Math.max(...ys);
 const w=Math.min(...[...panes.keys()].map(id=>el(id).clientWidth)),h=Math.min(...[...panes.keys()].map(id=>el(id).clientHeight));
 const narrow=branchLayout.narrow;
 const left=narrow?54:99,right=narrow?140:99,top=43,bottom=narrow?43:71;
 const z=Math.max(.12,Math.min(1.45,(w-left-right)/Math.max(1,hiX-lowX),(h-top-bottom)/Math.max(1,hiY-lowY)));
 const cx=(hiX+lowX)/2+(right-left)/(2*z),cy=(hiY+lowY)/2+(bottom-top)/(2*z);
 panes.forEach(p=>p.graph.setZoomAndPan(z*devicePixelRatio,cx,cy));
}
function nodeStyle(n,muted=false){
 return {id:n.id,color:muted?'#e4eae1':n.kind==='Company'?(geography[n.hq]?.[1]||'#89988a'):({Stage:'#244b40',Process:'#5a786a',Product:'#b4c5ab'})[n.kind],
   icon:muted?'':glyphs[n.kind],size:muted?typeSize[n.kind]*.78:typeSize[n.kind],caption:'',selected:!muted&&focus?.id===n.id};
}
function edgeStyle(e){return {id:e.id,from:e.a,to:e.b,type:e.t,width:1.5,color:'#00000000'};}
function paintFocus(p){
 const scope=scopeFor(p,focus);p.scope=scope;
 const hide=focus?.isolated&&scope;
 const visible=p.tier||scope;
 const nn=p.ns.filter(n=>!hide||visible.ids.has(n.id)),rr=p.es.filter(e=>!hide||visible.edges.has(e.id));
 const next=new Set(nn.map(n=>n.id)),edgeIds=new Set(rr.map(e=>e.id));
 const lost=[...p.shown].filter(id=>!next.has(id)),lostEdges=[...p.shownEdges].filter(id=>!edgeIds.has(id));
 if(lostEdges.length)p.graph.removeRelationshipsWithIds(lostEdges);
 if(lost.length)p.graph.removeNodesWithIds(lost);
 const styles=nn.map(n=>nodeStyle(n,scope&&!scope.ids.has(n.id)));
 p.graph.addAndUpdateElementsInGraph(styles,rr.map(e=>edgeStyle(e,p,scope)));
 const restored=nn.filter(n=>!p.shown.has(n.id));if(restored.length)p.graph.setNodePositions(restored.map(n=>({id:n.id,...coords.get(n.id)})));
 p.shown=next;p.shownEdges=edgeIds;p.refreshLabels();
 const count=el(p.id==='base'?'basecount':'simcount');
 const scopeName=focus?.kind==='node'?'供给分支':'当前选择';
 count.textContent=(scope?scopeName+(hide?' · ':' · 突出显示 '):'')+(scope?scope.ids.size:p.ns.length)+' 个节点 · '+(scope?scope.edges.size:p.es.length)+' 条关系';
 if(p.tier)count.textContent='分支共 '+scope.ids.size+' 个节点 · '+scope.edges.size+' 条关系　/　本层 '+next.size+' 个节点 · '+edgeIds.size+' 条关系';
}
function choose(selector,remember=true){
 stopSpring();
 if(remember)rememberView(selector);
 restoreLayout();focus=selector;prepareTiers();panes.forEach(paintFocus);el('overview').disabled=!focus;
 if(focus?.isolated){if([...panes.values()][0]?.tier)tierLayout();else layOutBranch();}
}
function fitBranch(){
 if(branchLayout?.tier){fitTier();return;}
 const ids=new Set();for(const p of panes.values())for(const id of p.scope?.ids||p.shown)ids.add(id);
 if(ids.size)frameIds([...ids]);
}
function frameIds(ids){
 fitComparison(ids);
}
function clearFocus(reframe=true){
 clearViewHistory();choose(null,false);selection=null;showOverview();if(reframe)fitBranch();
}
function showOverview(){
 const d=el('detail');delete d.dataset.selected;d.replaceChildren();
 text(d,'h2','沿生产阶段探索');
 const stageList=text(d,'div','');stageList.className='stage-nav';
 for(const n of model.nodes.filter(n=>n.kind==='Stage').sort((a,b)=>a.id.localeCompare(b.id))){
   const count=model.edges.filter(e=>e.t==='IN_STAGE'&&e.b===n.id).length;
   const button=action(stageList,'',()=>tapNode(n.id,'base'));
   text(button,'strong',nameOf(n.id));text(button,'small',count+' 道工序　↗');
 }
 const compare=text(d,'a','比较两道工序的共同供应商 →');compare.href='overlap.html';compare.className='compare-link';
 const distribution=new Map();
 for(const n of model.nodes)if(n.kind==='Company'&&n.hq)distribution.set(n.hq,(distribution.get(n.hq)||0)+1);
 const key=text(d,'section','');key.className='origin-index';
 text(key,'h3','企业总部地域');const entries=[...distribution].sort((a,b)=>b[1]-a[1]);
 const more=document.createElement('details');text(more,'summary','其余地域');
 for(const [i,[code,count]] of entries.entries()){
   const row=text(i<4?key:more,'div','');row.className='origin-row';
   const dot=text(row,'i','');dot.style.background=geography[code]?.[1]||'#879781';
   text(row,'span',geography[code]?.[0]||code);text(row,'small',count+' 家');
 }
 if(entries.length>4)key.append(more);
}
function clusterLayout(groups){
 layoutGroup=new Map();processStage=new Map();
 for(const [key,members] of groups)for(const n of members)layoutGroup.set(n.id,key||'unplaced');
 for(const e of model.edges)if(e.t==='IN_STAGE')processStage.set(e.a,e.b);
 clusterInfo=new Map();for(const [key,point] of Object.entries(anchors)){
   layoutGroup.set(key,key);
   const members=groups.get(key)||[];
   const radius=Math.max(65,43+Math.sqrt(members.length)*22);
   clusterInfo.set(key,{point:{x:point[0],y:point[1]},rx:radius*1.16,ry:radius});
 }
}
const iconPaths={
 Company:'M3 20V9l6 3V8l6 3V4h4l2 16z M7 16h2m3 0h2m3 0h1',
 Product:'M7 7h10v10H7z M9 3v4m6-4v4M9 17v4m6-4v4M3 9h4m-4 6h4m10-6h4m-4 6h4',
 Process:'M3 6h18M3 12h18M3 18h18M7 3v6m9 0v6m-7 0v6',
 Stage:'M2 8l10-5 10 5-10 5zM3 12l9 5 9-5M3 16l9 5 9-5'
};
const penPaths=Object.fromEntries(Object.entries(iconPaths).map(([kind,d])=>[kind,new Path2D(d)]));
const processIcons=new Map(Object.entries({
 N117:'M3 9l9-5 9 5-9 5z M3 13l9 5 9-5 M3 17l9 5 9-5',
 N118:'M15.5 15.5l5 5 M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0 M6 11l2-2 2 2 3-4',
 N25:'M7 3h10l-2 5H9z M10 10l-4 6m6-6v6m2-6 4 6 M3 19h18 M5 22h14',
 N35:'M6 3v7m-2-2 2 2 2-2m4-5v7m-2-2 2 2 2-2m4-5v7m-2-2 2 2 2-2 M3 15h18 M3 19h18',
 N46:'M7 3h10 M10 6l-2 4m6-4 2 4 M3 14h6v4h6v-4h6v7H3z',
 N16:'M13 2L6 13h6l-1 6 8-12h-7z M3 22h18',
 N57:'M10 2h4v5h-4z M6 8h12l2 5H4z M4 17h16 M2 21h20',
 N7:'M3 5h7v5H3z M14 14h7v5h-7z M10 7h7v7 M5 10v7h9',
 N0:'M6 6h12v12H6z M9 9h6v6H9z M9 3v3m6-3v3M9 18v3m6-3v3M3 9h3m-3 6h3m12-6h3m-3 6h3',
 N69:'M3 8l9-5 9 5-9 5z M3 8v9l9 5 9-5V8 M12 13v9',
 N78:'M3 17h4l3-11 4 13 3-8h4'
}).map(([id,path])=>[id,new Path2D(path)]));
function emblemRadius(p,id,zoom){
 if(branchLayout?.sector){
   const radius={Stage:37,Process:24,Product:13,Company:10}[byId.get(id).kind];
   return Math.max(2,Math.min(32,radius*zoom));
 }
 const max=p.tier?(id===p.tier.root?32:21):48;
 return Math.max(2.8,Math.min(max,typeSize[byId.get(id).kind]*zoom));
}
function lineMarker(ctx,head,x,y,angle,size){
 ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.scale(size,size);ctx.lineWidth=.9;ctx.setLineDash([]);ctx.beginPath();
 if(head==='pair'){ctx.arc(0,0,1.1,0,Math.PI*2);ctx.fill();}
 else if(head==='diamond'){ctx.moveTo(1.6,0);ctx.lineTo(0,-1);ctx.lineTo(-1.6,0);ctx.lineTo(0,1);ctx.closePath();ctx.fill();}
 else{ctx.moveTo(-1.5,-1.1);ctx.lineTo(.7,0);ctx.lineTo(-1.5,1.1);if(head==='arrow'){ctx.closePath();ctx.fill();}else ctx.stroke();}
 ctx.restore();
}
function relationLegend(holder,types){
 holder.replaceChildren();
 if(types.size)text(holder,'b','连线');
 for(const [type,style] of Object.entries(edgeKeys)){
   if(!types.has(type))continue;
   const item=text(holder,'span',''),swatch=document.createElement('canvas');swatch.width=68;swatch.height=24;swatch.setAttribute('aria-hidden','true');item.append(swatch,style.label);
   const c=swatch.getContext('2d');c.scale(2,2);c.strokeStyle=c.fillStyle=style.color;c.lineWidth=1.7;c.setLineDash(style.dash);
   c.beginPath();c.moveTo(2,6);c.lineTo(29,6);c.stroke();lineMarker(c,style.head,29,6,0,2.6);if(style.head==='pair')lineMarker(c,'pair',2,6,0,1.8);
 }
}
function parallelLanes(edges){
 const pairs=new Map(),lanes=new Map();
 for(const e of edges){const key=[e.a,e.b].sort().join('|');if(!pairs.has(key))pairs.set(key,[]);pairs.get(key).push(e);}
 for(const group of pairs.values())group.forEach((e,i)=>lanes.set(e.id,(i-(group.length-1)/2)*(e.a<e.b?1:-1)));
 return lanes;
}
function buildStrokes(p,at,z){
 const out=[];
 for(const e of p.es){
   if(!p.shownEdges.has(e.id))continue;
   const a=at(e.a),b=at(e.b),dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);
   if(len<1)continue;
   const lane=p.lanes.get(e.id)||0,bend=lane*Math.min(len*.24,20);
   const ra=emblemRadius(p,e.a,z),rb=emblemRadius(p,e.b,z);
   const t0=Math.min(.47,ra/len),t1=1-Math.min(.47,rb/len);
   const sectors=branchLayout?.sector;
   const primary=sectors&&(branchLayout.parent.get(e.a)===e.b||branchLayout.parent.get(e.b)===e.a);
   const curved=focus?.isolated&&branchLayout&&!p.tier&&!sectors&&p.scope?.ids.size<75;
   const skip=curved&&!branchLayout.spine.has(e.a+'|'+e.b)&&Math.abs(branchLayout.vertical?dy:dx)> (branchLayout.vertical?190:290)*z;
   const pt=t=>{
     if(sectors){
       const hubA=at(sectors.get(e.a)||e.a),hubB=at(sectors.get(e.b)||e.b);
       const sibling=sectors.get(e.a)===sectors.get(e.b),pull=primary?.12:sibling?.44:.69;
       const u=1-t,ca={x:a.x+.32*dx+pull*(hubA.x-a.x),y:a.y+.32*dy+pull*(hubA.y-a.y)};
       const cb={x:b.x-.32*dx+pull*(hubB.x-b.x),y:b.y-.32*dy+pull*(hubB.y-b.y)};
       return {x:u*u*u*a.x+3*u*u*t*ca.x+3*u*t*t*cb.x+t*t*t*b.x-4*t*u*dy/len*bend,
         y:u*u*u*a.y+3*u*u*t*ca.y+3*u*t*t*cb.y+t*t*t*b.y+4*t*u*dx/len*bend};
     }
     const smooth=t*t*(3-2*t);
     const tx=curved&&branchLayout.vertical?smooth:t,ty=curved&&!branchLayout.vertical?smooth:t;
     const bow=skip?-Math.min(50*z,len*.2)*Math.sin(Math.PI*t):0;
     return {x:a.x+dx*tx-4*t*(1-t)*dy/len*bend+(curved&&branchLayout.vertical?bow:0),y:a.y+dy*ty+4*t*(1-t)*dx/len*bend+(curved&&!branchLayout.vertical?bow:0)};
   };
   const steps=sectors||curved?20:bend?8:1;
   let points=Array.from({length:steps+1},(_,i)=>pt(sectors?i/steps:t0+(t1-t0)*i/steps));
   if(sectors){
     // A bundle bends independently of the straight-line length. Clip its
     // own polyline to both glyphs, including when a node was dragged.
     const boundary=(node,point,radius)=>{
       const x=point.x-node.x,y=point.y-node.y,f=radius/Math.max(.01,Math.hypot(x,y));
       return {x:node.x+x*f,y:node.y+y*f};
     };
     const first=points.findIndex(q=>Math.hypot(q.x-a.x,q.y-a.y)>ra);
     const last=points.findLastIndex(q=>Math.hypot(q.x-b.x,q.y-b.y)>rb);
     if(first>=0&&last>=first)points=[boundary(a,points[first],ra),...points.slice(first,last+1),boundary(b,points[last],rb)];
   }
   const lit=p.scope?p.scope.edges.has(e.id):p.changed.has(e.id);
   out.push({e,points,lit,primary,mid:pt(.5),len:len*(t1-t0)});
 }
 return out;
}
function strokeRelation(ctx,s,style,width,alpha,markerSize){
 const pts=s.points;ctx.save();ctx.globalAlpha=alpha;ctx.strokeStyle=ctx.fillStyle=style.color;ctx.lineWidth=width;
 ctx.lineJoin='round';ctx.lineCap=style.head==='diamond'?'round':'butt';ctx.setLineDash(style.dash);
 ctx.beginPath();ctx.moveTo(pts[0].x,pts[0].y);for(let i=1;i<pts.length;i++)ctx.lineTo(pts[i].x,pts[i].y);ctx.stroke();
 if(markerSize&&s.len>markerSize*4){
   const end=pts.at(-1),prev=pts.at(-2);lineMarker(ctx,style.head,end.x,end.y,Math.atan2(end.y-prev.y,end.x-prev.x),markerSize);
   if(style.head==='pair')lineMarker(ctx,'pair',pts[0].x,pts[0].y,0,markerSize);
 }
 ctx.restore();
}
function pickInk(p,evt){
 const r=el(p.id).getBoundingClientRect(),x=evt.clientX-r.left,y=evt.clientY-r.top;
 const glyph=(p.nodeHits||[]).findLast(n=>{
   const dx=Math.abs(x-n.x),dy=Math.abs(y-n.y),radius=n.r+1.5;
   return n.kind==='Product'?dx+dy<=radius:Math.hypot(dx,dy)<=radius;
 });
 const emphasis=p.scope||p.changed.size;
 if(glyph&&(!emphasis||p.frontNodes?.has(glyph.id)))return {node:glyph.id};
 let closest=null,best=5;
 for(const s of p.strokes||[]){
   if(emphasis&&!s.lit)continue;
   for(let i=1;i<s.points.length;i++){
     const a=s.points[i-1],b=s.points[i],dx=b.x-a.x,dy=b.y-a.y;
     const t=Math.max(0,Math.min(1,((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy||1)));
     const d=Math.hypot(x-a.x-t*dx,y-a.y-t*dy);if(d<best){best=d;closest=s.e;}
   }
 }
 return closest?{edge:closest}:glyph?{node:glyph.id}:null;
}
function waterPoint(q,time,zoom){
 if(time===null)return q;
 const strength=Math.min(1,0.65/zoom);
 return {x:q.x+strength*(9*Math.sin(time*.39+q.y*.0025)+3*Math.sin(time*.24+q.x*.0017+q.y*.002)),
   y:q.y+strength*(7*Math.sin(time*.36+q.x*.0022)+3*Math.cos(time*.27-q.y*.0017))};
}
function drawEmblems(ctx,p,zoom,pan,w,h){
 const scale=devicePixelRatio;
 if(ctx.canvas.width!==Math.round(w*scale)||ctx.canvas.height!==Math.round(h*scale)){ctx.canvas.width=Math.round(w*scale);ctx.canvas.height=Math.round(h*scale);}
 ctx.setTransform(scale,0,0,scale,0,0);ctx.clearRect(0,0,w,h);
 const projected=new Map();
 const at=id=>{
   if(!projected.has(id)){
     const q=waterPoint(coords.get(id),p.waterTime,zoom);
     projected.set(id,{x:(q.x-pan.x)*zoom+w/2,y:(q.y-pan.y)*zoom+h/2});
   }
   return projected.get(id);
 };
 const strokes=buildStrokes(p,at,zoom),foreground=strokes.filter(s=>s.lit);
 const emphasis=!!p.scope||isShockLayer(p);
 const preview=focus?.kind==='node'&&!focus.isolated;
 const retainContext=preview||isShockLayer(p)&&!active.rule.exit&&!p.scope;
 const limited=e=>isShockLayer(p)&&active.changed.has(e.id)&&active.rule.rate<100;
 const reducedStyle={...edgeKeys.SUPPLIES,color:'#b55126',dash:[5,3]};
 const frontNodes=p.scope?.ids||new Set([...(active?.hits||[]).flatMap(e=>[e.a,e.b]),...foreground.flatMap(s=>[s.e.a,s.e.b])].filter(id=>p.shown.has(id)));
 p.frontNodes=frontNodes;p.strokes=strokes;p.nodeHits=[];
 const width=s=>s.e.t==='SUPPLIES'?.85+(s.e.available??s.e.pct??0)*.019:1.25;
 // NVL handles the camera and interaction. Keep every visible glyph on one moving layer.
 ctx.fillStyle=emphasis?'#f7f9f3':'#f6f8f2';ctx.fillRect(0,0,w,h);
 if(p.shown.size>0&&p.shown.size<=28){
   ctx.fillStyle='#78988932';
   for(let y=12;y<h;y+=24)for(let x=12;x<w;x+=24)ctx.fillRect(x,y,1.2,1.2);
 }
 for(const s of strokes)if(!s.lit){
   const style=emphasis?{color:preview?'#90a39a':'#afbbb1',dash:[]}:edgeKeys[s.e.t];
   const derived=s.e.t==='CANDIDATE_INPUT'||s.e.t==='SHARES_SUPPLIERS';
   const overviewAlpha=derived ? .08 : s.len>105 ? .12 : .28;
   strokeRelation(ctx,s,style,emphasis?.7:Math.min(1.25,width(s)),emphasis?.16:zoom>.8?.48:overviewAlpha,emphasis?0:zoom>.65?2:0);
 }
 if(emphasis){
   ctx.fillStyle='#c0cfc5';
   for(const n of p.ns)if(!retainContext&&p.shown.has(n.id)&&!frontNodes.has(n.id)){
     const {x,y}=at(n.id),r=Math.min(4.5,Math.max(1.4,typeSize[n.kind]*zoom*.40));
     ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();p.nodeHits.push({id:n.id,kind:'context',x,y,r});
   }
   const dense=foreground.length>30;
   if(!dense)for(const s of foreground)strokeRelation(ctx,s,{color:'#f9faf5',dash:[]},width(s)+4,1,0);
   for(const s of foreground){
     if(limited(s.e)){
       const fraction=1-active.rule.rate/100;
       strokeRelation(ctx,s,reducedStyle,1+width(s)*fraction,dense?.6:1,dense?1.75:3);
       continue;
     }
     if(branchLayout?.sector){
       const related=p.hovered===s.e.id||p.hovered===s.e.a||p.hovered===s.e.b;
       const alpha=p.hovered ? .10 : s.primary ? .62 : .20;
       if(!related)strokeRelation(ctx,s,edgeKeys[s.e.t],s.primary?1.2:.8,alpha,s.len>17?1.8:0);
       continue;
     }
     const accent=branchLayout?.spine.has(s.e.a+'|'+s.e.b);
     const alpha=accent?1:dense?.46:branchLayout?.spine.size ? .63 : 1;
     strokeRelation(ctx,s,edgeKeys[s.e.t],accent?width(s)+1.5:dense?Math.min(1.4,width(s)):width(s)+.65,alpha,dense&&zoom<.48?1.35:2.7);
   }
   if(branchLayout?.sector&&p.hovered){
     for(const s of foreground)if(p.hovered===s.e.id||p.hovered===s.e.a||p.hovered===s.e.b)
       strokeRelation(ctx,s,limited(s.e)?reducedStyle:edgeKeys[s.e.t],2.25,1,3.1);
   }
 }
 if(isShockLayer(p)&&!p.scope&&!active.rule.exit&&active.rule.rate===100){
   ctx.save();ctx.strokeStyle='#b45430';ctx.lineWidth=1.65;
   const firms=new Set(active.hits.map(e=>e.a));
   for(const id of firms){
     const {x,y}=at(id),r=emblemRadius(p,id,zoom)+2;
     ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.stroke();
   }
   ctx.restore();
 }
 if(p.id==='sim'&&!p.scope&&active?.removed.size){
   ctx.save();ctx.strokeStyle='#8b9991';ctx.fillStyle='#f5f6f1';ctx.setLineDash([3,3]);
   for(const id of active.removed){const {x,y}=at(id),r=Math.max(5,Math.min(25,typeSize.Company*zoom));ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fill();ctx.stroke();}
   ctx.restore();
 }
 const selected=byId.get(focus?.peek||focus?.id);
 const nodeOrder=selected?[...p.ns.filter(n=>n.id!==selected.id).sort((a,b)=>Number(frontNodes.has(a.id))-Number(frontNodes.has(b.id))),selected]:p.ns;
 for(const n of nodeOrder){
   if(!p.shown.has(n.id)||!retainContext&&emphasis&&!frontNodes.has(n.id))continue;
   const {x,y}=at(n.id),r=emblemRadius(p,n.id,zoom);
   if(x< -r||y< -r||x>w+r||y>h+r)continue;
   p.nodeHits.push({id:n.id,kind:n.kind,x,y,r});
   ctx.save();if(retainContext&&!frontNodes.has(n.id))ctx.globalAlpha=preview?.38:.35;ctx.translate(x,y);ctx.beginPath();
   if(n.kind==='Product'||n.kind==='Process'){const sides=n.kind==='Product'?4:6;
     for(let i=0;i<sides;i++){const a=2*Math.PI*i/sides-Math.PI/2;const xx=r*Math.cos(a),yy=r*Math.sin(a);if(i)ctx.lineTo(xx,yy);else ctx.moveTo(xx,yy);}ctx.closePath();
   }else ctx.arc(0,0,r,0,Math.PI*2);
   ctx.fillStyle=n.kind==='Company'?(geography[n.hq]?.[1]||'#879781'):n.kind==='Product'?'#e6edda':n.kind==='Process'?'#507461':'#1e453b';
   const lost=isShockLayer(p)&&!p.scope&&active.lostProducts.has(n.id);
   const processLeaf=p.tier&&n.kind==='Process'&&n.id!==p.tier.root;
   if(processLeaf)ctx.fillStyle='#e6efe6';
   if(lost)ctx.fillStyle='#ffded0';
   ctx.fill();ctx.lineWidth=lost?2.4:r>9?1.6:.85;ctx.strokeStyle=lost?'#aa452c':processLeaf?'#7eaa91':n.kind==='Product'?'#6d866a':'#fff';ctx.stroke();
   if(n.id===selected?.id){ctx.beginPath();ctx.arc(0,0,r+3,0,Math.PI*2);ctx.strokeStyle='#1d644c';ctx.lineWidth=2;ctx.stroke();}
   if(r>=3.8){const s=r*1.4/24;ctx.scale(s,s);ctx.translate(-12,-12);ctx.lineCap='round';ctx.lineJoin='round';ctx.lineWidth=r<8?3:1.8;ctx.strokeStyle=n.kind==='Product'||processLeaf?'#41624d':'#fff';ctx.stroke(processIcons.get(n.id)||penPaths[n.kind]);}
   ctx.restore();
 }
}
function labelLayer(id,p){
 const host=el(id),layer=document.createElement('div');layer.className='graph-labels';host.append(layer);
 const toolsBar=document.createElement('div');toolsBar.className='branch-toolbar';toolsBar.setAttribute('aria-label','分层浏览');host.before(toolsBar);
 let legend=host.parentElement.querySelector('.relation-key');if(!legend){legend=text(host.parentElement,'div','');legend.className='relation-key';legend.setAttribute('aria-label','连线图例');}
 const emblems=document.createElement('canvas');emblems.className='emblems';host.insertBefore(emblems,layer);const ctx=emblems.getContext('2d');
 const tip=text(host,'div','');tip.className='hover-tip';tip.hidden=true;
 let marks=[],previous='',pointerFrame=0;
 function refresh(){
   layer.replaceChildren();marks=[];previous='';
   host.classList.toggle('tier-map',!!p.tier);
   host.classList.toggle('sector-map',!!(focus?.isolated&&!p.tier&&focus.kind==='node'&&(p.scope?.ids.size>=30)));
   p.hovered=null;
   toolsBar.replaceChildren();toolsBar.hidden=!p.tier;
   const sc=p.scope,subjects=new Set();
   const comparing=!sc&&isShockLayer(p);
   const preview=focus?.kind==='node'&&!focus?.isolated;
   if(comparing)for(const e of active.hits){subjects.add(e.a);subjects.add(e.b);}
   if(comparing&&id==='sim'&&active.rule.exit&&active.removed.size===1){
     for(const e of p.es)if(active.survivingEdges.has(e.id))subjects.add(e.a);
   }
   const mark=(cls,title,props)=>{
     const tag=text(layer,props.jump?'button':'span',title);tag.className=cls;
     if(props.jump){tag.type='button';tag.dataset.node=props.jump;tag.title='拖动移动簇，点一次看周边，再点看'+title+'分支';tag.onmousedown=tag.onpointerdown=e=>e.stopPropagation();tag.onclick=e=>{e.stopPropagation();tapNode(props.jump,id);};}
     marks.push({tag,...props});
   };
   if(focus?.isolated&&sc&&!sc.ids.size){const note=text(layer,'p','此情景中没有保留所选分支的节点。');note.className='empty-graph';}
   if(comparing&&id==='sim'&&active.removed.size<=4){
     for(const firm of active.removed)mark('graph-label exit-ghost',nameOf(firm)+' · 已退出',{id:firm,nodeSize:15,dy:12,priority:0});
   }
   for(const [key,g] of clusterInfo){
     if(sc&&!preview||comparing&&active.rule.exit)continue;
     mark('graph-label cluster-title',key==='unplaced'?'工序待归属':nameOf(key),{anchor:p.ids.has(key)?key:null,pt:g.point,offset:-g.ry-13,priority:2,jump:p.ids.has(key)?key:null});
   }
   if(p.tier){
     const tier=p.tier,change=(group,page)=>selectNode(tier.root,focus.side,true,{group,page});
     for(const g of tier.groups){
       const label=g.title+' '+new Set(g.records.get(id).map(e=>e.a===tier.root?e.b:e.a)).size;
       if(tier.groups.length===1)text(toolsBar,'strong',label);
       else action(toolsBar,label,()=>change(g.type,0)).setAttribute('aria-pressed',String(g===tier.group));
     }
     if(tier.pages>1){
       const pager=text(toolsBar,'span','');pager.className='tier-pager';
       action(pager,'上一页',()=>change(tier.group.type,tier.page-1)).disabled=tier.page===0;
       text(pager,'small',(tier.page+1)+' / '+tier.pages);
       action(pager,'下一页',()=>change(tier.group.type,tier.page+1)).disabled=tier.page===tier.pages-1;
     }
     for(const [node,caption] of tier.captions){
       const root=node===tier.root;
       const tag=root?text(layer,'span',''):action(layer,'',()=>tapNode(node,id));
       tag.className='tier-caption'+(root?' tier-root':'');tag.dataset.node=node;
       tag.title=nameOf(node)+' · '+caption;
       text(tag,'strong',nameOf(node));text(tag,'small',caption);
       if(!root){
         const capture=e=>{e.stopPropagation();p.ignoreClickUntil=performance.now()+450;};
         for(const type of ['pointerdown','mousedown','pointerup','mouseup','dblclick'])tag.addEventListener(type,capture);
         tag.onclick=e=>{capture(e);tapNode(node,id);};
       }
       marks.push({id:node,tag,tier:true,root});
     }
   }
   for(const n of p.tier?[]:p.ns){
     if(!p.shown.has(n.id)||sc&&!sc.ids.has(n.id)&&!(preview&&n.kind==='Stage')||comparing&&!subjects.has(n.id)&&(active.rule.exit||n.kind!=='Stage'))continue;
     const stage=n.kind==='Stage',process=n.kind==='Process',subject=n.id===(focus?.peek||focus?.id)||subjects.size<=4&&subjects.has(n.id);
     const denseArea=sc&&sc.ids.size>24&&['Process','Stage'].includes(byId.get(focus?.id)?.kind);
     if((!sc||preview)&&process)continue;
     const loss=comparing&&active.lostProducts.has(n.id);
     mark('graph-label '+(loss?'market-loss':stage?'stage-title':process?'cluster-title':subject?'active-name':''),nameOf(n.id)+(loss?' · 列名供给归零':''),{
       id:n.id,jump:stage&&(!sc||preview)?n.id:null,nodeSize:stage&&(!sc||preview)?-typeSize[n.kind]:typeSize[n.kind],dy:stage&&(!sc||preview)?-8:8,priority:loss||subject?0:stage?1:process?2:sc||comparing?4:7,min:denseArea&&!stage&&!process?.85:sc||subject||stage||comparing?0:.85});
   }
   const visible=p.es.filter(e=>p.shownEdges.has(e.id)&&(sc?sc.edges.has(e.id):!comparing||p.changed.has(e.id)&&active.rule.exit));
   relationLegend(legend,new Set(visible.map(e=>e.t)));legend.hidden=!visible.length;
   if(isShockLayer(p)){
     legend.hidden=false;
     if(active.rule.exit)text(legend,'span','◌  已退出').className='exit-key';
     else if(active.rule.rate===100)text(legend,'span','○  涉及断供的企业').className='loss-key';
     else text(legend,'span','限供后保留 '+Number((100-active.rule.rate).toFixed(1))+'%').className='cut-key';
     if(active.lostProducts.size)text(legend,'span','◇  当期失去全部列名供应商').className='loss-key';
   }
   const inspected=focus?.kind==='edge'?p.edgeMap.get(focus.id):!sc&&active?.hits.length===1?p.edgeMap.get(active.hits[0].id):null;
   if(inspected){
     const value=inspected.available??inspected.pct;
     if(value!=null)mark('edge-tag',Number(value.toFixed(2))+'%',{id:inspected.a,to:inspected.b,dy:-13,edge:inspected,priority:1});
   }
   marks.sort((a,b)=>(a.priority??-1)-(b.priority??-1));
 }
 let phase=0,lastTime=0;
 function draw(now=performance.now()){
   const z=p.graph.getScale()/devicePixelRatio,pan=p.graph.getPan(),w=host.clientWidth,h=host.clientHeight;
   const dt=Math.min(64,Math.max(0,now-lastTime));lastTime=now;
   const water=id==='base'&&!active&&(!focus||focus.kind==='node'&&!focus.isolated)&&!document.hidden&&!reduceMotion.matches&&el('water-motion').checked;
   if(water&&!focus&&!p.pointerHeld&&!spring&&!host.querySelector('.supply-pulse')&&!el('help').open)phase+=dt;
   p.waterTime=water?phase/1000:null;
   const key=[z,pan.x,pan.y,w,h,coordinateVersion,p.hovered,p.waterTime].join('/');
   if(previous!==key){
     previous=key;drawEmblems(ctx,p,z,pan,w,h);const occupied=[];
     const budget=Math.max(7,Math.min(34,Math.floor(w*h/21000)));
     let nodeLabels=0;
     for(const m of marks){
       let q=m.anchor?coords.get(m.anchor):m.pt||coords.get(m.id);if(m.to){const b=coords.get(m.to);q={x:(q.x+b.x)/2,y:(q.y+b.y)/2};}
       q=waterPoint(q,p.waterTime,z);
       if(m.tier){
         const px=(q.x-pan.x)*z+w/2,py=(q.y-pan.y)*z+h/2;
         const radius=emblemRadius(p,m.id,z);
         const side=branchLayout?.narrow&&!m.root;
         m.tag.classList.toggle('tier-side',!!side);
         m.tag.hidden=px<0||px>w||py<0||py>h;
         m.tag.style.left=(side?px+radius+7:px)+'px';
         m.tag.style.top=(side?py:py+radius+4)+'px';
         continue;
       }
       let x=(q.x-pan.x)*z+w/2;
       const pad=Math.min(48,(m.nodeSize||0)*z);
       let y=(q.y-pan.y+(m.offset||0))*z+h/2+(m.dy||0)+pad;
       let hidden=z<(m.min||0)||x<0||x>w||y<0||y>h||m.priority>2&&nodeLabels>=budget;
       if(!hidden){const half=Math.min(95,6+[...m.tag.textContent].reduce((a,c)=>a+(c.charCodeAt(0)>127?5.6:3.4),0));
         if(m.priority===0)x=Math.min(w-half-2,Math.max(half+2,x));
         const box={l:x-half,r:x+half,t:y-8,b:y+8};
         const collides=()=>occupied.some(o=>box.l<o.r&&box.r>o.l&&box.t<o.b&&box.b>o.t);
         // At reading zoom a caption may yield to a nearby glyph, never cover it.
         const overlapsBall=()=>p.nodeHits.some(n=>n.id!==m.id&&n.x+n.r+2>box.l&&n.x-n.r-2<box.r&&n.y+n.r+2>box.t&&n.y-n.r-2<box.b);
         hidden=collides()||(!p.scope&&m.priority>2&&overlapsBall());
         if(hidden&&(m.priority<=2||p.scope?.ids.size<=12)){
           for(const offset of [16,-16,32,-32]){
             box.t=y+offset-8;box.b=y+offset+8;
             if(box.t>=0&&box.b<h&&!collides()){y+=offset;hidden=false;break;}
           }
         }
         if(!hidden){occupied.push(box);if(m.id&&!m.edge)nodeLabels++;}
       }
       m.tag.hidden=hidden;if(!hidden){m.tag.style.left=x+'px';m.tag.style.top=y+'px';}
     }
   }
   p.frame=requestAnimationFrame(draw);
 }
 host.onpointermove=evt=>{
   cancelAnimationFrame(pointerFrame);pointerFrame=requestAnimationFrame(()=>{
     if(evt.buttons||!p.graph){tip.hidden=true;return;}
     const hit=pickInk(p,evt);p.hovered=branchLayout?.sector?(hit?.node||hit?.edge?.id):null;
     if(!hit){tip.hidden=true;return;}const b=host.getBoundingClientRect(),e=hit.edge;
     tip.textContent=hit.node?nameOf(hit.node)+' · '+kinds[byId.get(hit.node).kind]:relationLabel(e)+(e.year?' · '+e.year:'')+((e.available??e.pct)!=null?' · '+Number((e.available??e.pct).toFixed(2))+'%':'');
     tip.hidden=false;tip.style.left=Math.max(2,Math.min(evt.clientX-b.left+12,b.width-tip.offsetWidth-4))+'px';tip.style.top=Math.max(0,Math.min(evt.clientY-b.top+14,b.height-tip.offsetHeight))+'px';
   });
 };
 host.onpointerleave=()=>{cancelAnimationFrame(pointerFrame);p.hovered=null;tip.hidden=true;};
 const resize=new ResizeObserver(()=>{
   if(p.id==='base'&&(branchLayout?.sector)){
     const aspect=Math.max(.72,Math.min(1.9,host.clientWidth/host.clientHeight));
     if(Math.abs(aspect-branchLayout.aspect)>.12){restoreLayout();layOutBranch();}else fitBranch();
     return;
   }
   if(!p.tier||!branchLayout?.tier||p.id!=='base')return;
   const narrow=Math.min(...[...panes.keys()].map(key=>el(key).clientWidth))<570;
   if(narrow!==branchLayout.narrow){restoreLayout();tierLayout();}else fitTier();
 });
 resize.observe(host);
 p.stopLabels=()=>{resize.disconnect();toolsBar.remove();host.classList.remove('tier-map');cancelAnimationFrame(pointerFrame);host.onpointermove=null;host.onpointerleave=null;};p.refreshLabels=refresh;refresh();draw();
}
function writePositions(list,skip){
 if(!list.length)return;for(const v of list)coords.set(v.id,{x:v.x,y:v.y});
 for(const p of panes.values())if(p!==skip){
   const present=list.filter(v=>p.shown.has(v.id));if(present.length)p.graph.setNodePositions(present);
 }coordinateVersion++;
}
function stopSpring(){
 if(!spring)return;
 cancelAnimationFrame(spring.frame);
 writePositions(spring.neighbors.map(n=>({id:n.id,x:n.tx,y:n.ty})));spring=null;
}
function beginDrag(p,id){
 stopSpring();
 const start=coords.get(id),kind=byId.get(id).kind,sector=branchLayout?.sector;
 const groupOf=n=>sector?.get(n)??layoutGroup.get(n);
 const isRoot=focus?.isolated&&focus.id===id;
 const whole=isRoot&&(kind==='Stage'||kind==='Process'||p.tier);
 const isHub=kind==='Process'||kind==='Stage'||(sector?.get(id)===id);
 const siblings=[...p.shown].filter(n=>groupOf(n)===groupOf(id));
 const anchor=!isHub&&groupOf(id)!==id&&p.shown.has(groupOf(id))?coords.get(groupOf(id)):null;
 const radius=anchor?Math.max(85,...siblings.map(n=>Math.hypot(coords.get(n).x-anchor.x,coords.get(n).y-anchor.y)))+32:Infinity;
 const adjacent=new Set([...p.out.get(id)||[],...p.into.get(id)||[]].map(e=>e.a===id?e.b:e.a));
 const carried=[],neighbors=[];
 for(const n of p.shown){
   const q=coords.get(n),group=groupOf(n);
   const member=whole||n===id||(isHub&&(group===id||(kind==='Stage'&&processStage.get(group)===id)));
   const item={id:n,x:q.x,y:q.y,r:Math.min(23,typeSize[byId.get(n).kind])};
   if(member)carried.push(item);
   else neighbors.push({...item,tx:q.x,ty:q.y,vx:0,vy:0,linked:adjacent.has(n),same:group===groupOf(id)});
 }
 spring={id,start,anchor,radius,carried,neighbors,reach:carried.length>1?340:155,frame:0,last:0,released:false};
}
function moveDrag(dx,dy){
 const s=spring;if(!s)return;
 if(s.anchor){
   const ax=s.start.x+dx-s.anchor.x,ay=s.start.y+dy-s.anchor.y,d=Math.hypot(ax,ay);
   if(d>s.radius){dx+=ax*(s.radius/d-1);dy+=ay*(s.radius/d-1);}
 }
 const movers=s.carried.map(n=>({id:n.id,x:n.x+dx,y:n.y+dy,r:n.r}));
 const reach2=s.reach*s.reach,force=Math.hypot(dx,dy);
 for(const n of s.neighbors){
   const dist2=(n.x-s.start.x)**2+(n.y-s.start.y)**2;
   const near=Math.exp(-dist2/(2*reach2));
   const far=.045*Math.exp(-dist2/(32*reach2));
   const follow=(n.same ? .34 : .21)*near+far+(n.linked ? .06 : 0);
   let x=n.x+dx*follow,y=n.y+dy*follow;
   for(const m of movers){
     const sx=x-m.x,sy=y-m.y,separation=Math.hypot(sx,sy),limit=n.r+m.r+8;
     if(separation>=limit||force<1)continue;
     const push=Math.min(limit-separation,force);
     x+=push*(separation?sx/separation:1);y+=push*(separation?sy/separation:0);
   }
   n.tx=x;n.ty=y;
 }
 writePositions(movers);
 if(branchLayout)branchLayout.edited=true;
 if(reduceMotion.matches){writePositions(s.neighbors.map(n=>({id:n.id,x:n.tx,y:n.ty})));return;}
 if(!s.frame)s.frame=requestAnimationFrame(relaxDrag);
}
function relaxDrag(now){
 const s=spring;if(!s)return;
 const dt=Math.min(2,Math.max(.2,(now-(s.last||now-16))/16.667));s.last=now;
 const points=[];let energy=0;
 for(const n of s.neighbors){
   const q=coords.get(n.id),dx=n.tx-q.x,dy=n.ty-q.y;
   const stiffness=n.linked||n.same ? .18 : .12;
   n.vx=(n.vx+stiffness*dx*dt)*Math.pow(.64,dt);n.vy=(n.vy+stiffness*dy*dt)*Math.pow(.64,dt);
   const rest=Math.max(Math.abs(dx),Math.abs(dy),Math.abs(n.vx),Math.abs(n.vy));
   if(rest<.03)continue;
   energy=Math.max(energy,rest);
   points.push({id:n.id,x:q.x+n.vx*dt,y:q.y+n.vy*dt});
 }
 writePositions(points);s.frame=0;
 if(energy>.10)s.frame=requestAnimationFrame(relaxDrag);
 else if(s.released)stopSpring();
}
function releaseDrag(){
 if(!spring)return;spring.released=true;
 if(!spring.frame)stopSpring();
}
function renderPane(id,ns,es,changed=new Set()){
 destroyPane(id);const p={id,ns,es,changed,ids:new Set(ns.map(n=>n.id)),edgeMap:new Map(es.map(e=>[e.id,e])),...connectIndex(es)};
 p.lanes=parallelLanes(es);
 const graph=new NeoGraph.NVL(el(id),ns.map(n=>nodeStyle(n)),es.map(e=>edgeStyle(e,p)),{layout:'free',renderer:'canvas',disableTelemetry:true,disableWebWorkers:true,minZoom:.02,maxZoom:5,initialZoom:.35});
 p.graph=graph;p.shown=new Set(p.ids);p.shownEdges=new Set(p.edgeMap.keys());panes.set(id,p);
 graph.setNodePositions(ns.map(n=>({id:n.id,...coords.get(n.id)})));
 const click=new NeoGraph.ClickInteraction(graph,{selectOnClick:false});
 const pan=new NeoGraph.PanInteraction(graph),zoom=new NeoGraph.ZoomInteraction(graph);
 pan.updateCallback('onPan',pos=>{for(const other of panes.values())if(other!==p)other.graph.setPan(pos.x,pos.y);});
 zoom.updateCallback('onZoomAndPan',(level,x,y)=>{for(const other of panes.values())if(other!==p)other.graph.setZoomAndPan(level,x,y);});
 p.handlers=[click,pan,zoom];
 function pick(evt){
   if(evt.target?.closest?.('.tier-caption'))return;
   if(performance.now()<=p.ignoreClickUntil)return;
   const hit=pickInk(p,evt);
   if(hit?.edge)selectEdge(hit.edge,id);else if(hit?.node)tapNode(hit.node,id);else if(focus)backView();
 }
 click.updateCallback('onNodeClick',(_n,_hits,evt)=>pick(evt));
 click.updateCallback('onCanvasClick',pick);
 click.updateCallback('onNodeDoubleClick',n=>{if(performance.now()>p.ignoreClickUntil)tapNode(n.id,id);});
 click.updateCallback('onRelationshipClick',(_r,_hits,evt)=>pick(evt));
 p.ignoreClickUntil=0;p.stopGestures=bindGestures(p);labelLayer(id,p);
 if(!active)requestAnimationFrame(()=>{if(panes.get(id)===p&&!focus)graph.fit([...p.ids],{animated:false});});
}
function destroyPane(id){
 const p=panes.get(id);if(p){stopSpring();cancelAnimationFrame(p.frame);p.stopLabels();p.stopGestures();p.handlers.forEach(h=>h.destroy());p.graph.destroy();panes.delete(id);}el(id).replaceChildren();
}
function action(parent,label,fn){const b=text(parent,'button',label);b.type='button';b.onclick=fn;return b;}
function chainPaths(id,p){
 const kind=byId.get(id)?.kind,paths=[];
 function visit(path){
   const tail=path.at(-1),next=(p.out.get(tail)||[]).filter(e=>pathTypes.has(e.t)&&!path.includes(e.b));
   if(!next.length){paths.push(path);return;}for(const e of next)visit([...path,e.b]);
 }
 if(kind==='Company'){for(const product of new Set((p.out.get(id)||[]).filter(e=>e.t==='SUPPLIES').map(e=>e.b)))visit([id,product]);}
 else if(kind==='Product'||kind==='Process')visit([id]);return paths;
}
function inspectPath(nodes,edges,side,isolated){
 const ids=new Set(nodes),edgeIds=new Set(edges.map(e=>e.id));
 choose({kind:'rows',ids,edges:edgeIds,route:nodes,side,isolated});
 const d=el('detail');d.replaceChildren();d.dataset.selected='true';
 text(d,'div',(side==='sim'?'政策情景':'基准网络')+' / 已选路径').className='eyebrow';
 text(d,'h2',nameOf(nodes[0]));const tools=text(d,'div','');tools.className='tools';
 action(tools,isolated?'在全图中看':'只看这条路径',()=>inspectPath(nodes,edges,side,!isolated));action(tools,'上一步',backView);
 const list=text(d,'ol','');list.className='route-records';
 for(const [i,node] of nodes.entries()){
   const row=text(list,'li','');action(row,nameOf(node),()=>selectNode(node,side));
   for(const e of edges.filter(e=>e.a===node&&e.b===nodes[i+1])){
     const val=e.available??e.pct,caption=[relationVerb[e.t],e.year,val==null?'':Number(val.toFixed(2))+'%'].filter(Boolean).join(' · ');
     const link=action(row,caption,()=>selectEdge(e,side));link.className='route-source';link.title='查看关系与来源';
   }
 }
 frameIds(nodes);
}
function stageEvidence(id,p,detail){
 const isStage=byId.get(id).kind==='Stage';
 const processEdges=isStage?(p.into.get(id)||[]).filter(e=>e.t==='IN_STAGE'):[];
 const processes=isStage?processEdges.map(e=>e.a):[id];
 const scope=scopeFor(p,{kind:'node',id}),companies=[...scope.ids].filter(v=>byId.get(v)?.kind==='Company').length;
 text(detail,'p',(isStage?'阶段覆盖图 · '+processes.length+' 道工序':'工序投入图')+' · '+companies+' 家已列名供应企业');
 if(p.tier&&!focus?.peek)text(detail,'p',isStage?'点工序查看投入产品。各工序的企业数分别去重，一家企业可以出现在多道工序。':'点产品查看下属细类及直接供应商。').className='muted';
 // Prefer the documented EUV example when present, then choose a path from surviving edges.
 const ordered=[...processes].sort((a,b)=>Number(b==='N25')-Number(a==='N25')||a.localeCompare(b));
 for(const process of ordered){
   const queue=[process],toward=new Map([[process,null]]),supply=[];
   for(let i=0;i<queue.length;i++){
     const child=queue[i];for(const e of p.into.get(child)||[]){
       if(e.t==='SUPPLIES')supply.push(e);
       if(!['USED_IN','IS_TYPE_OF'].includes(e.t)||byId.get(e.a)?.kind!=='Product'||toward.has(e.a))continue;
       toward.set(e.a,e);queue.push(e.a);
     }
   }
   const rank=e=>Number(e.b==='N20')*4+Number(e.pct!=null)*2+Number(e.year==='2025');
   supply.sort((a,b)=>rank(b)-rank(a)||a.b.localeCompare(b.b)||a.a.localeCompare(b.a));
   if(!supply.length)continue;
   const path=[supply[0]];for(let e=toward.get(path[0].b);e;e=toward.get(e.b))path.push(e);
   if(isStage)path.push(processEdges.find(e=>e.a===process));
   text(detail,'h3','供给到工序 · 路径示例');const box=text(detail,'div','');box.className='chain';
   text(box,'strong',nameOf(path[0].a));
   for(const e of path){box.append(' → ');action(box,relationVerb[e.t]+' · '+nameOf(e.b),()=>selectEdge(e,p.id));}
   const record=path[0],year=record.year||'年份未列';
   text(detail,'p',year+' · '+(record.pct==null?'销售份额未列':'基准销售份额 '+record.pct+'%')+' · 点击关系查看原表').className='muted';
   const nodes=[path[0].a,...path.map(e=>e.b)];
   action(detail,'在全图中突出',()=>inspectPath(nodes,path,p.id,false));action(detail,'只看这条路径',()=>inspectPath(nodes,path,p.id,true));
   return;
 }
 text(detail,'p','当前情景中没有可连接到该处的已列名供给路径。');
}
function tapNode(id,side){
 const same=focus?.kind==='node'&&focus.id===id&&focus.side===side&&!focus.peek;
 if(same&&focus.isolated)return;
 if(same||focus?.peek===id&&focus.peekSide===side){selectNode(id,side,true,{full:!panes.get(side)?.tier});return;}
 // A first click within an isolated view keeps its layout, edited positions and camera.
 selectNode(id,side,false,{inPlace:!!focus?.isolated});
}
function selectNode(id,side='base',isolated=false,options={}){
 const p=panes.get(side);if(!p?.ids.has(id))return;
 const full=options.full??(isolated&&!p.tier&&!options.group);
 selection=id;
 if(options.inPlace){
   const next={...focus,peek:id,peekSide:side};
   rememberView(next);focus=next;panes.forEach(pane=>pane.refreshLabels());
 }else choose({kind:'node',id,side,isolated,...options,full});
 const n=byId.get(id),d=el('detail');d.dataset.selected='true';d.replaceChildren();
 const back=text(d,'a','↑ 回到图谱');back.className='jump-network';back.href='#panes';
 text(d,'div',(side==='sim'?'政策情景':'基准网络')+' / '+kinds[n.kind]+'  '+id).className='eyebrow';text(d,'h2',nameOf(id));
 if(n.hq)text(d,'p','总部地域 · '+(geography[n.hq]?.[0]||n.hq));const toolsBox=text(d,'div','');toolsBox.className='tools';
 const edges=[...p.out.get(id)||[],...p.into.get(id)||[]];
 const scope=scopeFor(p,{kind:'node',id});
 action(toolsBox,isolated?'还原周边':'仅看此分支',()=>{selectNode(id,side,!isolated,{full:!isolated});if(isolated)fitBranch();});
 action(toolsBox,'返回全图',()=>clearFocus());
 if(isolated&&(p.tier||n.kind!=='Company'||p.scope.ids.size>26))action(toolsBox,p.tier?'展开全部关系':'按层浏览',()=>selectNode(id,side,true,{full:!!p.tier}));
 if(n.kind==='Company')action(toolsBox,'模拟企业退出',()=>{configurePolicy('exit',id);el('policy').requestSubmit();});
 const scopeHint={
   Stage:'逐级回溯所属工序、投入产品和供应企业。',
   Process:'产品分类逐级追到供应商。前后工序各走一步，共享供应商不向外展开。',
   Product:'回溯细分类和供应商，向下查看产品归类、投入工序与阶段。',
   Company:'沿产品、分类和投入工序追踪到阶段。候选企业联系列在邻居表中。'
 };
 text(d,'p',(isolated?'供给分支 · ':'再点此节点进入分支。')+scopeHint[n.kind]).className='scope-hint';
 nodeInsights(d,p,id,edges,scope,options.neighbors);
 if(n.kind==='Process'){
   const ordered=edges.filter(e=>e.t==='NEXT_PROCESS');
   const cross=edges.filter(e=>e.t==='SHARES_SUPPLIERS'&&!scope.ids.has(e.a===id?e.b:e.a));
   if(ordered.length){
     const before=ordered.filter(e=>e.b===id).map(e=>nameOf(e.a)),after=ordered.filter(e=>e.a===id).map(e=>nameOf(e.b));
     text(d,'h3','工序边界');
     if(before.length)text(d,'p','前序　'+before.join('、'));
     if(after.length)text(d,'p','后续　'+after.join('、'));
   }
   if(cross.length){
     const note=text(d,'details','');text(note,'summary','仅共享供应商的工序 · '+cross.length);
     for(const e of cross)action(note,nameOf(e.a===id?e.b:e.a)+' · '+(e.companies||[]).length+' 家共同供应商',()=>selectEdge(e,side));
   }
 }
 if(n.kind==='Stage'||n.kind==='Process')stageEvidence(id,p,d);
 const paths=chainPaths(id,p);
 if(paths.length){text(d,'h3','供应链路径 · '+paths.length);
   const appendPath=(parent,path)=>{
     const edges=path.slice(1).flatMap((to,i)=>(p.out.get(path[i])||[]).filter(e=>e.b===to&&(e.t==='SUPPLIES'||pathTypes.has(e.t))));
     const b=action(parent,'',()=>inspectPath(path,edges,side,false));b.className='path-choice';b.title='在图中突出整条路径';
     text(b,'strong',nameOf(path[1]||path[0]));text(b,'small',path.slice(2).map(nameOf).join(' → ')||nameOf(path[0]));text(b,'i','↗');
   };
   paths.slice(0,5).forEach(path=>appendPath(d,path));
   if(paths.length>5){const more=text(d,'details','');text(more,'summary','其余 '+(paths.length-5)+' 条路径');paths.slice(5).forEach(path=>appendPath(more,path));}
 }
 const m=seed.meta[id];if(m?.aliases?.length)text(d,'p','别名 · '+m.aliases.join('、')).className='muted';
 if(m?.description){const info=text(d,'details','');text(info,'summary','产品定义与数据年份');text(info,'p',[m.year,m.description].filter(Boolean).join(' · '));}
 if(isolated)fitBranch();
 if(isolated&&(p.tier||branchLayout?.sector)&&matchMedia('(max-width:690px)').matches){
   const board=el(side).closest('article'),bounds=board.getBoundingClientRect();
   if(bounds.top<0||bounds.bottom>innerHeight)board.scrollIntoView({block:'start'});
 }
 el('inspector').scrollTop=0;
 el('inspector').parentElement.scrollTop=0;
}
function relationLabel(e){
 return nameOf(e.a)+' —'+relationVerb[e.t]+(e.t==='SHARES_SUPPLIERS'?'— ':'→ ')+nameOf(e.b);
}
function selectEdge(e,side){
 if(!e)return;choose({kind:'edge',id:e.id,side,ends:[e.a,e.b],isolated:Boolean(focus?.isolated)});inspectEdge(e);
 const d=el('detail');d.dataset.selected='true';const toolsBox=text(d,'div','');toolsBox.className='tools';
 action(toolsBox,nameOf(e.a),()=>selectNode(e.a,side));action(toolsBox,nameOf(e.b),()=>selectNode(e.b,side));action(toolsBox,'返回全图',()=>clearFocus());
}
function locate(id){if(!byId.has(id))return;selectNode(id,'base');fitBranch();}
