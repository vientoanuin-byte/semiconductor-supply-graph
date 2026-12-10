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
let focus=null,spring=null,coordinateVersion=0,clusterInfo=new Map();
let branchLayout=null;
let orbitEnabled=!reduceMotion.matches,orbitLast=0,orbitHoldUntil=0;
function setOrbit(enabled){
 orbitEnabled=enabled;orbitLast=0;
 const button=el('orbit');button.setAttribute('aria-pressed',String(enabled));
 button.textContent=enabled?'暂停旋转':'开启旋转';
}
function orbitFrame(now){
 if(!orbitEnabled||focus||active||spring||document.hidden||now<orbitHoldUntil){orbitLast=0;return;}
 if(!orbitLast){orbitLast=now;return;}
 if(now-orbitLast<50)return;
 const dt=Math.min(100,now-orbitLast)/1000;orbitLast=now;
 const updates=[];
 for(const group of clusterInfo.values()){
   const angle=group.speed*dt,cos=Math.cos(angle),sin=Math.sin(angle);
   for(const id of group.members){
     const q=coords.get(id),dx=(q.x-group.point.x)/1.14,dy=q.y-group.point.y;
     updates.push({id,x:group.point.x+1.14*(dx*cos-dy*sin),y:group.point.y+dx*sin+dy*cos});
   }
 }
 writePositions(updates);
}
function restoreLayout(){
 if(!branchLayout)return;
 cancelAnimationFrame(branchLayout.frame);writePositions([...branchLayout.original].map(([id,q])=>({id,...q})));branchLayout=null;
}
function layOutBranch(){
 const rows=new Map(),edges=new Map();
 for(const p of panes.values()){
   p.scope?.ids.forEach(id=>rows.set(id,byId.get(id)));
   p.scope?.edges.forEach(id=>{const e=p.edgeMap.get(id);if(e)edges.set(id,e);});
 }
 if(!rows.size)return;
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
 let x=0;const targets=[];
 for(const [,ids] of [...columns].sort((a,b)=>a[0]-b[0])){
   ids.sort((a,b)=>nameOf(a).localeCompare(nameOf(b)));const rowsPerCol=Math.max(8,Math.ceil(Math.sqrt(ids.length)*2));
   ids.forEach((id,i)=>{const column=Math.floor(i/rowsPerCol),row=i%rowsPerCol,count=Math.min(rowsPerCol,ids.length-column*rowsPerCol);
     targets.push({id,x:x+column*120,y:(row-(count-1)/2)*85});});
   x+=235+(Math.ceil(ids.length/rowsPerCol)-1)*120;
 }
 const original=new Map(targets.map(t=>[t.id,{...coords.get(t.id)}]));
 const work={original,frame:0};branchLayout=work;
 function finish(){writePositions(targets);fitBranch();}
 if(reduceMotion.matches){finish();return;}
 const start=performance.now();
 function step(now){
   if(work!==branchLayout)return;
   const t=Math.min(1,(now-start)/330),k=1+2.25*(t-1)**3+1.25*(t-1)**2;
   writePositions(targets.map(to=>{const from=original.get(to.id);return {id:to.id,x:from.x+(to.x-from.x)*k,y:from.y+(to.y-from.y)*k};}));
   if(t<1)work.frame=requestAnimationFrame(step);else finish();
 }
 work.frame=requestAnimationFrame(step);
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
   const inputs=kind==='Process'||kind==='Stage';
   if(inputs)climb([id],pane.into,true);
   for(const product of [...ids])for(const e of pane.into.get(product)||[])if(e.t==='SUPPLIES')add(e);
   climb([id],pane.out,false);
   if(kind==='Process')for(const e of [...pane.out.get(id)||[],...pane.into.get(id)||[]])if(e.t==='NEXT_PROCESS')add(e);
 }
 return {ids,edges};
}
function nodeStyle(n,muted=false){
 return {id:n.id,color:muted?'#e4eae1':n.kind==='Company'?(geography[n.hq]?.[1]||'#89988a'):({Stage:'#244b40',Process:'#5a786a',Product:'#b4c5ab'})[n.kind],
   icon:muted?'':glyphs[n.kind],size:muted?typeSize[n.kind]*.78:typeSize[n.kind],caption:'',selected:!muted&&focus?.id===n.id};
}
function edgeStyle(e,p,scope){
 const lit=scope?.edges.has(e.id),muted=scope&&!lit,changed=p.changed.has(e.id);
 const width=e.t==='SUPPLIES'?1+.045*(e.available??e.pct??0):e.t==='NEXT_PROCESS'?2:1.1;
 return {id:e.id,from:e.a,to:e.b,type:e.t,width:muted?.65:lit?Math.max(3,width):width,
 color:muted?'#e6ece4':changed?'#203d38':lit?'#396c5e':e.t==='NEXT_PROCESS'?'#7c9383':e.t==='SUPPLIES'?'#b0c1b5':'#d2ddd2'};
}
function paintFocus(p){
 const scope=scopeFor(p,focus);p.scope=scope;
 const hide=focus?.isolated&&scope;
 const nn=p.ns.filter(n=>!hide||scope.ids.has(n.id)),rr=p.es.filter(e=>!hide||scope.edges.has(e.id));
 const next=new Set(nn.map(n=>n.id)),edgeIds=new Set(rr.map(e=>e.id));
 const lost=[...p.shown].filter(id=>!next.has(id)),lostEdges=[...p.shownEdges].filter(id=>!edgeIds.has(id));
 if(lostEdges.length)p.graph.removeRelationshipsWithIds(lostEdges);
 if(lost.length)p.graph.removeNodesWithIds(lost);
 const styles=nn.map(n=>nodeStyle(n,scope&&!scope.ids.has(n.id)));
 p.graph.addAndUpdateElementsInGraph(styles,rr.map(e=>edgeStyle(e,p,scope)));
 const restored=nn.filter(n=>!p.shown.has(n.id));if(restored.length)p.graph.setNodePositions(restored.map(n=>({id:n.id,...coords.get(n.id)})));
 p.shown=next;p.shownEdges=edgeIds;p.refreshLabels();
 const count=el(p.id==='base'?'basecount':'simcount');
 count.textContent=(scope?(hide?'当前分支 ':'突出显示 '):'')+(scope?scope.ids.size:p.ns.length)+' 个节点 · '+(scope?scope.edges.size:p.es.length)+' 条关系';
}
function choose(selector){
 restoreLayout();focus=selector;panes.forEach(paintFocus);el('overview').disabled=!focus;
 if(focus?.isolated)layOutBranch();
}
function fitBranch(){
 const ids=new Set();for(const p of panes.values())for(const id of p.scope?.ids||p.shown)ids.add(id);
 if(ids.size)frameIds([...ids]);
}
function frameIds(ids){
 if(active){fitComparison(ids);return;}
 const p=panes.get('base');if(p&&ids.length)p.graph.fit(ids,{animated:!reduceMotion.matches,maxZoom:1.35});
}
function clearFocus(reframe=true){
 choose(null);selection=null;showOverview();if(reframe)fitBranch();
}
function showOverview(){
 const d=el('detail');delete d.dataset.selected;d.replaceChildren();
 text(d,'div','网络全貌').className='eyebrow';text(d,'h2','产业链结构');
 text(d,'p','企业 → 产品 → 工序 → 生产阶段');
 text(d,'p','点选企业可追踪其供给路径。工序簇按生产阶段排列，企业颜色对应总部地域。').className='muted';
}
function clusterLayout(groups){
 clusterInfo=new Map();for(const [key,point] of Object.entries(anchors)){
   const members=groups.get(key)||[];
   const radius=Math.max(65,43+Math.sqrt(members.length)*22);
   const speed=(clusterInfo.size%2?-1:1)*(.105+.012*(clusterInfo.size%3));
   clusterInfo.set(key,{point:{x:point[0],y:point[1]},rx:radius*1.16,ry:radius,members:members.map(n=>n.id),speed});
 }
}
const iconPaths={
 Company:'M3 20V9l6 3V8l6 3V4h4l2 16z M7 16h2m3 0h2m3 0h1',
 Product:'M7 7h10v10H7z M9 3v4m6-4v4M9 17v4m6-4v4M3 9h4m-4 6h4m10-6h4m-4 6h4',
 Process:'M3 6h18M3 12h18M3 18h18M7 3v6m9 0v6m-7 0v6',
 Stage:'M2 8l10-5 10 5-10 5zM3 12l9 5 9-5M3 16l9 5 9-5'
};
const penPaths=Object.fromEntries(Object.entries(iconPaths).map(([kind,d])=>[kind,new Path2D(d)]));
function drawEmblems(ctx,p,zoom,pan,w,h){
 const scale=devicePixelRatio;
 if(ctx.canvas.width!==Math.round(w*scale)||ctx.canvas.height!==Math.round(h*scale)){ctx.canvas.width=Math.round(w*scale);ctx.canvas.height=Math.round(h*scale);}
 ctx.setTransform(scale,0,0,scale,0,0);ctx.clearRect(0,0,w,h);
 const at=id=>{const q=coords.get(id);return {x:(q.x-pan.x)*zoom+w/2,y:(q.y-pan.y)*zoom+h/2};};
 if(p.scope)for(const id of p.scope.edges){
   const e=p.edgeMap.get(id),a=at(e.a),b=at(e.b),dx=b.x-a.x,dy=b.y-a.y;
   if(Math.hypot(dx,dy)<24)continue;
   ctx.save();ctx.translate(a.x+dx*.66,a.y+dy*.66);ctx.rotate(Math.atan2(dy,dx));
   ctx.fillStyle='#285e4d';ctx.beginPath();ctx.moveTo(5,0);ctx.lineTo(-3,-3.4);ctx.lineTo(-1,0);ctx.lineTo(-3,3.4);ctx.fill();ctx.restore();
 }
 for(const n of p.ns){
   if(!p.shown.has(n.id)||p.scope&&!p.scope.ids.has(n.id))continue;
   const {x,y}=at(n.id),r=Math.max(2.8,Math.min(48,typeSize[n.kind]*zoom));
   if(x< -r||y< -r||x>w+r||y>h+r)continue;
   ctx.save();ctx.translate(x,y);ctx.beginPath();
   if(n.kind==='Product'||n.kind==='Process'){const sides=n.kind==='Product'?4:6;
     for(let i=0;i<sides;i++){const a=2*Math.PI*i/sides-Math.PI/2;const xx=r*Math.cos(a),yy=r*Math.sin(a);if(i)ctx.lineTo(xx,yy);else ctx.moveTo(xx,yy);}ctx.closePath();
   }else ctx.arc(0,0,r,0,Math.PI*2);
   ctx.fillStyle=n.kind==='Company'?(geography[n.hq]?.[1]||'#879781'):n.kind==='Product'?'#e6edda':n.kind==='Process'?'#507461':'#1e453b';
   ctx.fill();ctx.lineWidth=r>9?1.6:.85;ctx.strokeStyle=n.kind==='Product'?'#6d866a':'#fff';ctx.stroke();
   if(n.id===focus?.id){ctx.beginPath();ctx.arc(0,0,r+3,0,Math.PI*2);ctx.strokeStyle='#1d644c';ctx.lineWidth=2;ctx.stroke();}
   if(r>=3.8){const s=r*1.4/24;ctx.scale(s,s);ctx.translate(-12,-12);ctx.lineCap='round';ctx.lineJoin='round';ctx.lineWidth=r<8?3:2.1;ctx.strokeStyle=n.kind==='Product'?'#41624d':'#fff';ctx.stroke(penPaths[n.kind]);}
   ctx.restore();
 }
}
function labelLayer(id,p){
 const host=el(id),layer=document.createElement('div');layer.className='graph-labels';host.append(layer);
 const emblems=document.createElement('canvas');emblems.className='emblems';host.insertBefore(emblems,layer);const ctx=emblems.getContext('2d');
 const tip=text(host,'div','');tip.className='hover-tip';tip.hidden=true;
 let marks=[],previous='',pointerFrame=0;
 function refresh(){
   layer.replaceChildren();marks=[];previous='';
   const sc=p.scope,subjects=new Set();
   if(!sc&&(active?.hits.length||0)<=8)for(const e of active?.hits||[]){subjects.add(e.a);subjects.add(e.b);}
   const mark=(cls,title,props)=>{
     const tag=text(layer,props.jump?'button':'span',title);tag.className=cls;
     if(props.jump){tag.type='button';tag.title='查看'+title+'分支';tag.onmousedown=tag.onpointerdown=e=>e.stopPropagation();tag.onclick=e=>{e.stopPropagation();selectNode(props.jump,id,true);};}
     marks.push({tag,...props});
   };
   if(focus?.isolated&&sc&&!sc.ids.size){const note=text(layer,'p','此情景中没有保留所选分支的节点。');note.className='empty-graph';}
   for(const [key,g] of clusterInfo){
     if(sc)continue;
     mark('cluster-ring','',{pt:g.point,ring:g});
     mark('graph-label cluster-title',key==='unplaced'?'工序待归属':nameOf(key),{pt:g.point,offset:-g.ry-13,priority:2,jump:p.ids.has(key)?key:null});
   }
   for(const n of p.ns){
     if(!p.shown.has(n.id)||sc&&!sc.ids.has(n.id))continue;
     const stage=n.kind==='Stage',process=n.kind==='Process',subject=n.id===focus?.id||subjects.has(n.id);
     if(!sc&&process&&!subject)continue;
     mark('graph-label '+(stage?'stage-title':process?'cluster-title':subject?'active-name':''),nameOf(n.id),{
       id:n.id,jump:stage&&!sc?n.id:null,nodeSize:stage&&!sc?-typeSize[n.kind]:typeSize[n.kind],dy:stage&&!sc?-8:8,priority:subject?0:stage?1:process||sc&&sc.ids.size<=18?2:sc?4:7,min:sc||subject||stage?0:.85});
   }
   const shortlist=p.es.filter(e=>p.shownEdges.has(e.id)&&(sc?sc.edges.has(e.id):subjects.has(e.a)&&p.changed.has(e.id)));
   for(const e of shortlist){
     const direct=e.a===focus?.id||e.b===focus?.id||focus?.id===e.id;
     const pct=e.available??e.pct;
     const caption=relationVerb[e.t]+(e.t==='SUPPLIES'&&pct!=null?' '+Number(pct.toFixed(2))+'%':'');
     mark('edge-tag',caption,{id:e.a,to:e.b,dy:-7,priority:focus?.id===e.id?1:direct||!sc?3:5,min:shortlist.length<10?0:.42});
   }
   marks.sort((a,b)=>(a.priority??-1)-(b.priority??-1));
 }
 function draw(){
   if(id==='base')orbitFrame(performance.now());
   const z=p.graph.getScale()/devicePixelRatio,pan=p.graph.getPan(),w=host.clientWidth,h=host.clientHeight;
   const key=[z,pan.x,pan.y,w,h,coordinateVersion].join('/');
   if(previous!==key){
     previous=key;drawEmblems(ctx,p,z,pan,w,h);const occupied=[];
     for(const m of marks){
       let q=m.pt||coords.get(m.id);if(m.to){const b=coords.get(m.to);q={x:(q.x+b.x)/2,y:(q.y+b.y)/2};}
       const x=(q.x-pan.x)*z+w/2,y=(q.y-pan.y+(m.offset||0))*z+h/2+(m.dy||0)+Math.min(48,(m.nodeSize||0)*z);
       if(m.ring){m.tag.style.cssText='left:'+x+'px;top:'+y+'px;width:'+2*m.ring.rx*z+'px;height:'+2*m.ring.ry*z+'px';continue;}
       let hidden=z<(m.min||0)||x<0||x>w||y<0||y>h;
       if(!hidden){const half=Math.min(95,6+[...m.tag.textContent].reduce((a,c)=>a+(c.charCodeAt(0)>127?5.6:3.4),0));
         const box={l:x-half,r:x+half,t:y-8,b:y+8};
         hidden=m.priority>=3&&occupied.some(o=>box.l<o.r&&box.r>o.l&&box.t<o.b&&box.b>o.t);
         if(!hidden)occupied.push(box);
       }
       m.tag.hidden=hidden;if(!hidden){m.tag.style.left=x+'px';m.tag.style.top=y+'px';}
     }
   }
   p.frame=requestAnimationFrame(draw);
 }
 host.onpointermove=evt=>{
   orbitHoldUntil=performance.now()+1200;
   cancelAnimationFrame(pointerFrame);pointerFrame=requestAnimationFrame(()=>{
     if(evt.buttons||!p.graph){tip.hidden=true;return;}
     const hits=p.graph.getHits(evt,['node','relationship']).nvlTargets;
     const n=hits.nodes.find(v=>v.insideNode)?.data,e=p.edgeMap.get(hits.relationships?.[0]?.data?.id);
     if(!n&&!e){tip.hidden=true;return;}const b=host.getBoundingClientRect();
     tip.textContent=n?nameOf(n.id)+' · '+kinds[byId.get(n.id).kind]:nameOf(e.a)+' → '+relationVerb[e.t]+' → '+nameOf(e.b);
     tip.hidden=false;tip.style.left=Math.max(2,Math.min(evt.clientX-b.left+12,b.width-tip.offsetWidth-4))+'px';tip.style.top=Math.max(0,Math.min(evt.clientY-b.top+14,b.height-tip.offsetHeight))+'px';
   });
 };
 host.onpointerdown=()=>{orbitHoldUntil=Infinity;};
 const release=()=>{if(orbitHoldUntil===Infinity)orbitHoldUntil=performance.now()+1000;};
 window.addEventListener('pointerup',release);window.addEventListener('pointercancel',release);window.addEventListener('blur',release);
 host.onpointerleave=()=>{cancelAnimationFrame(pointerFrame);tip.hidden=true;};p.stopLabels=()=>{cancelAnimationFrame(pointerFrame);host.onpointermove=null;host.onpointerleave=null;host.onpointerdown=null;window.removeEventListener('pointerup',release);window.removeEventListener('pointercancel',release);window.removeEventListener('blur',release);release();};p.refreshLabels=refresh;refresh();draw();
}
function writePositions(list,skip){
 if(!list.length)return;for(const v of list)coords.set(v.id,{x:v.x,y:v.y});
 for(const p of panes.values())if(p!==skip){
   const present=list.filter(v=>p.shown.has(v.id));if(present.length)p.graph.setNodePositions(present);
 }coordinateVersion++;
}
function stopSpring(){
 if(!spring)return;cancelAnimationFrame(spring.frame);writePositions(spring.neighbors.map(n=>({id:n.id,x:n.x,y:n.y})));spring=null;
}
function beginDrag(p,nodes){
 if(!nodes.length)return;stopSpring();const id=nodes[0].id,start={...coords.get(id)};
 const adjacent=new Set();for(const e of [...p.out.get(id)||[],...p.into.get(id)||[]])adjacent.add(e.a===id?e.b:e.a);
 const neighbors=[...adjacent].filter(i=>p.shown.has(i)&&i!==id).map(i=>({id:i,...coords.get(i)}));
 const s={id,start,neighbors,dx:0,dy:0,vx:0,vy:0,x:0,y:0,release:false,frame:0};spring=s;
 if(!focus?.isolated&&focus?.id!==id)selectNode(id,p.id,false);
 if(reduceMotion.matches||!neighbors.length)return;
 const tick=()=>{
   if(s!==spring)return;
   s.vx=(s.vx+(s.dx-s.x)*.19)*.71;s.vy=(s.vy+(s.dy-s.y)*.19)*.71;s.x+=s.vx;s.y+=s.vy;
   writePositions(neighbors.map(n=>({id:n.id,x:n.x+s.x,y:n.y+s.y})));
   if(s.release&&Math.abs(s.x)+Math.abs(s.y)+Math.abs(s.vx)+Math.abs(s.vy)<.12){stopSpring();return;}
   s.frame=requestAnimationFrame(tick);
 };s.frame=requestAnimationFrame(tick);
}
function renderPane(id,ns,es,changed=new Set()){
 destroyPane(id);const p={id,ns,es,changed,ids:new Set(ns.map(n=>n.id)),edgeMap:new Map(es.map(e=>[e.id,e])),...connectIndex(es)};
 const graph=new NeoGraph.NVL(el(id),ns.map(n=>nodeStyle(n)),es.map(e=>edgeStyle(e,p)),{layout:'free',renderer:'canvas',disableTelemetry:true,disableWebWorkers:true,minZoom:.02,maxZoom:5,initialZoom:.35});
 p.graph=graph;p.shown=new Set(p.ids);p.shownEdges=new Set(p.edgeMap.keys());panes.set(id,p);
 graph.setNodePositions(ns.map(n=>({id:n.id,...coords.get(n.id)})));
 const drag=new NeoGraph.DragNodeInteraction(graph),click=new NeoGraph.ClickInteraction(graph,{selectOnClick:false});
 const pan=new NeoGraph.PanInteraction(graph),zoom=new NeoGraph.ZoomInteraction(graph);
 pan.updateCallback('onPan',pos=>{for(const other of panes.values())if(other!==p)other.graph.setPan(pos.x,pos.y);});
 zoom.updateCallback('onZoomAndPan',(level,x,y)=>{for(const other of panes.values())if(other!==p)other.graph.setZoomAndPan(level,x,y);});
 p.handlers=[drag,click,pan,zoom];
 drag.updateCallback('onDragStart',nodes=>beginDrag(p,nodes));
 const sync=nodes=>{writePositions(nodes.map(n=>({id:n.id,...graph.getPositionById(n.id)})),p);
   if(spring){const q=coords.get(spring.id);spring.dx=Math.max(-60,Math.min(60,(q.x-spring.start.x)*.27));spring.dy=Math.max(-60,Math.min(60,(q.y-spring.start.y)*.27));}};
 drag.updateCallback('onDrag',sync);drag.updateCallback('onDragEnd',nodes=>{sync(nodes);if(spring){spring.dx=0;spring.dy=0;spring.release=true;if(!spring.frame)stopSpring();}});
 click.updateCallback('onNodeClick',n=>selectNode(n.id,id));
 click.updateCallback('onNodeDoubleClick',n=>selectNode(n.id,id,true));
 click.updateCallback('onRelationshipClick',r=>selectEdge(p.edgeMap.get(r.id),id));
 labelLayer(id,p);
 if(!active)requestAnimationFrame(()=>{if(panes.get(id)===p&&!focus)graph.fit([...p.ids],{animated:false});});
}
function destroyPane(id){
 const p=panes.get(id);if(p){stopSpring();cancelAnimationFrame(p.frame);p.stopLabels();p.handlers.forEach(h=>h.destroy());p.graph.destroy();panes.delete(id);}el(id).replaceChildren();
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
function stageEvidence(id,p,detail){
 const isStage=byId.get(id).kind==='Stage';
 const processEdges=isStage?(p.into.get(id)||[]).filter(e=>e.t==='IN_STAGE'):[];
 const processes=isStage?processEdges.map(e=>e.a):[id];
 const scope=p.scope,companies=[...scope.ids].filter(v=>byId.get(v)?.kind==='Company').length;
 text(detail,'p',(isStage?'阶段覆盖图 · '+processes.length+' 道工序':'工序投入图')+' · '+companies+' 家已列名供应企业');
 text(detail,'p','圆簇按工序组织，位置接近只反映排版。供应同类产品的企业是否能互相替代，还需规格、客户认证和产能资料。').className='muted';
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
   action(detail,'只看这条路径',()=>{choose({kind:'rows',ids:new Set([path[0].a,...path.map(e=>e.b)]),edges:new Set(path.map(e=>e.id)),isolated:true});});
   return;
 }
 text(detail,'p','当前情景中没有可连接到该处的已列名供给路径。');
}
function selectNode(id,side='base',isolated=Boolean(focus?.isolated)){
 const p=panes.get(side);if(!p?.ids.has(id))return;
 selection=id;choose({kind:'node',id,isolated});const n=byId.get(id),d=el('detail');d.dataset.selected='true';d.replaceChildren();
 text(d,'div',(side==='sim'?'政策情景':'基准网络')+' / '+kinds[n.kind]+'  '+id).className='eyebrow';text(d,'h2',nameOf(id));
 if(n.hq)text(d,'p','总部地域 · '+(geography[n.hq]?.[0]||n.hq));const toolsBox=text(d,'div','');toolsBox.className='tools';
 action(toolsBox,isolated?'还原周边':'仅看此分支',()=>{selectNode(id,side,!isolated);if(isolated)fitBranch();});action(toolsBox,'返回全图',()=>clearFocus());
 if(n.kind==='Company')action(toolsBox,'模拟企业退出',()=>{configurePolicy('exit',id);el('policy').requestSubmit();});
 if(n.kind==='Stage'||n.kind==='Process')stageEvidence(id,p,d);
 const paths=chainPaths(id,p);
 if(paths.length){text(d,'h3','供应链路径 · '+paths.length);
   const appendPath=(parent,path)=>{const box=text(parent,'div','');box.className='chain';for(const [i,k] of path.entries()){
     if(i){const edge=(p.out.get(path[i-1])||[]).find(e=>e.b===k);text(box,'small',' '+(relationVerb[edge.t]||edge.t)+' → ');}
     action(box,nameOf(k),()=>selectNode(k,side));
   }};
   paths.slice(0,5).forEach(path=>appendPath(d,path));
   if(paths.length>5){const more=text(d,'details','');text(more,'summary','其余 '+(paths.length-5)+' 条路径');paths.slice(5).forEach(path=>appendPath(more,path));}
 }
 const m=seed.meta[id];if(m?.aliases?.length)text(d,'p','别名 · '+m.aliases.join('、')).className='muted';
 if(m?.description){const info=text(d,'details','');text(info,'summary','产品定义与数据年份');text(info,'p',[m.year,m.description].filter(Boolean).join(' · '));}
 const edges=[...p.out.get(id)||[],...p.into.get(id)||[]],list=text(d,'details','');list.open=n.kind!=='Company';text(list,'summary','有向关系 · '+edges.length);
 for(const e of edges)action(list,nameOf(e.a)+' —'+relationVerb[e.t]+'→ '+nameOf(e.b),()=>selectEdge(e,side));
 if(!matchMedia('(max-width:690px)').matches)el('inspector').parentElement.scrollTop=el('inspector').offsetTop-el('inspector').parentElement.offsetTop;
}
function selectEdge(e,side){
 if(!e)return;choose({kind:'edge',id:e.id,ends:[e.a,e.b],isolated:Boolean(focus?.isolated)});inspectEdge(e);
 const d=el('detail');d.dataset.selected='true';const toolsBox=text(d,'div','');toolsBox.className='tools';
 action(toolsBox,nameOf(e.a),()=>selectNode(e.a,side));action(toolsBox,nameOf(e.b),()=>selectNode(e.b,side));action(toolsBox,'返回全图',()=>clearFocus());
}
function locate(id){if(!byId.has(id))return;selectNode(id,'base');frameIds([id]);}

