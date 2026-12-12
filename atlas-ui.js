'use strict';
const previousViews=[];
function clearViewHistory(){previousViews.length=0;el('back-view').disabled=true;}
function rememberView(next){
 if(!next)return;
 if(focus?.id&&next.id===focus.id&&next.side===focus.side&&next.kind===focus.kind&&!!next.isolated===!!focus.isolated&&next.group===focus.group&&next.page===focus.page&&next.peek===focus.peek&&next.peekSide===focus.peekSide&&!!next.full===!!focus.full)return;
 const camera=new Map([...panes].map(([id,p])=>[id,{zoom:p.graph.getScale(),...p.graph.getPan()}]));
 const detail=el('detail');
 const positions=branchLayout?.edited?[...branchLayout.original.keys()].map(id=>({id,...coords.get(id)})):null;
 previousViews.push({focus,camera,positions,content:[...detail.childNodes],selected:detail.hasAttribute('data-selected'),scroll:el('inspector').parentElement.scrollTop});
 if(previousViews.length>16)previousViews.shift();
 el('back-view').disabled=false;
}
function backView(){
 if(!el('metric-view').hidden){closeMetricView();return;}
 const view=previousViews.pop();if(!view){clearFocus();return;}
 stopSpring();queryRevision++;choose(view.focus,false);selection=view.focus?.peek||view.focus?.id||null;
 if(view.positions&&branchLayout){writePositions(view.positions);branchLayout.edited=true;}
 const d=el('detail');d.replaceChildren(...view.content);
 if(view.selected)d.dataset.selected='true';else delete d.dataset.selected;
 for(const [id,c] of view.camera)panes.get(id)?.graph.setZoomAndPan(c.zoom,c.x,c.y);
 el('inspector').parentElement.scrollTop=view.scroll;el('back-view').disabled=!previousViews.length;
}
function bindGestures(p){
 const host=el(p.id),events=new AbortController(),opts={capture:true,passive:false,signal:events.signal};
 let pair=null,blockTouch=false,start=null,grab=null,suppressUntil=0;
 function finishGrab(){
   if(!grab)return;
   const token=grab.pointer;grab=null;p.pointerHeld=false;
   if(host.hasPointerCapture(token))host.releasePointerCapture(token);
   releaseDrag();
 }
 host.addEventListener('pointerdown',e=>{
   if(grab&&e.pointerId!==grab.pointer){finishGrab();return;}
   if(!e.isPrimary||e.button!==0||blockTouch)return;
   const tag=e.target.closest?.('[data-node]'),node=tag?.dataset.node||pickInk(p,e)?.node;
   if(!node||!p.shown.has(node))return;
   grab={node,pointer:e.pointerId,x:e.clientX,y:e.clientY,scale:p.graph.getScale()/devicePixelRatio,moved:false};
   p.pointerHeld=true;host.setPointerCapture(e.pointerId);
   e.preventDefault();e.stopImmediatePropagation();
 },opts);
 host.addEventListener('pointermove',e=>{
   if(!grab||grab.pointer!==e.pointerId)return;
   const dx=e.clientX-grab.x,dy=e.clientY-grab.y;
   if(!grab.moved&&Math.hypot(dx,dy)>4){beginDrag(p,grab.node);grab.moved=true;}
   if(grab.moved)moveDrag(dx/grab.scale,dy/grab.scale);
   e.preventDefault();e.stopImmediatePropagation();
 },opts);
 host.addEventListener('pointerup',e=>{
   if(!grab||grab.pointer!==e.pointerId)return;
   const {moved,node}=grab;
   if(moved)moveDrag((e.clientX-grab.x)/grab.scale,(e.clientY-grab.y)/grab.scale);
   finishGrab();suppressUntil=performance.now()+380;p.ignoreClickUntil=suppressUntil;
   e.preventDefault();e.stopImmediatePropagation();
   if(!moved)tapNode(node,p.id);
 },opts);
 for(const type of ['pointercancel','lostpointercapture'])host.addEventListener(type,e=>{
   if(grab?.pointer===e.pointerId){finishGrab();suppressUntil=performance.now()+300;p.ignoreClickUntil=suppressUntil;}
 },opts);
 for(const type of ['mousedown','mouseup','click','dblclick'])host.addEventListener(type,e=>{
   if(grab||(e.detail!==0&&performance.now()<suppressUntil)){e.preventDefault();e.stopImmediatePropagation();}
 },opts);
 const setCamera=(z,x,y)=>panes.forEach(pane=>pane.graph.setZoomAndPan(z,x,y));
 const center=(x,y)=>{const r=host.getBoundingClientRect();return {x:x-r.left-r.width/2,y:y-r.top-r.height/2};};
 function track(touches){
   const [a,b]=touches;return {...center((a.clientX+b.clientX)/2,(a.clientY+b.clientY)/2),span:Math.max(1,Math.hypot(b.clientX-a.clientX,b.clientY-a.clientY))};
 }
 host.addEventListener('touchstart',e=>{
   if(e.touches.length<2){if(grab){e.preventDefault();e.stopImmediatePropagation();}return;}
   finishGrab();
   const mid=track(e.touches),z=p.graph.getScale(),pan=p.graph.getPan();
   pair={...mid,z,worldX:pan.x+mid.x*devicePixelRatio/z,worldY:pan.y+mid.y*devicePixelRatio/z};blockTouch=true;
   e.preventDefault();e.stopImmediatePropagation();p.ignoreClickUntil=Infinity;
 },opts);
 host.addEventListener('touchmove',e=>{
   if(!blockTouch){if(grab){e.preventDefault();e.stopImmediatePropagation();}return;}e.preventDefault();e.stopImmediatePropagation();
   if(!pair||e.touches.length!==2)return;
   const mid=track(e.touches),z=Math.max(.02,Math.min(5,pair.z*mid.span/pair.span));
   setCamera(z,pair.worldX-mid.x*devicePixelRatio/z,pair.worldY-mid.y*devicePixelRatio/z);
 },opts);
 function end(e){if(!blockTouch)return;e.preventDefault();e.stopImmediatePropagation();pair=null;
   if(!e.touches.length){blockTouch=false;p.ignoreClickUntil=performance.now()+300;}}
 host.addEventListener('touchend',end,opts);host.addEventListener('touchcancel',end,opts);
 host.addEventListener('wheel',e=>{
   e.preventDefault();e.stopImmediatePropagation();const z=p.graph.getScale(),pan=p.graph.getPan(),unit=e.deltaMode===1?16:e.deltaMode===2?host.clientHeight:1;
   if(e.ctrlKey||e.metaKey){
     const newZ=Math.max(.02,Math.min(5,z*Math.exp(-.012*e.deltaY*unit))),pt=center(e.clientX,e.clientY);
     setCamera(newZ,pan.x+pt.x*devicePixelRatio*(1/z-1/newZ),pan.y+pt.y*devicePixelRatio*(1/z-1/newZ));
   }else setCamera(z,pan.x+(e.deltaX+(e.shiftKey?e.deltaY:0))*unit*devicePixelRatio/z,pan.y+(e.shiftKey?0:e.deltaY)*unit*devicePixelRatio/z);
 },opts);
 host.addEventListener('pointerdown',e=>{start=[e.clientX,e.clientY];},opts);
 host.addEventListener('pointermove',e=>{if(start&&e.buttons&&Math.hypot(e.clientX-start[0],e.clientY-start[1])>5&&!blockTouch)p.ignoreClickUntil=performance.now()+320;},opts);
 window.addEventListener('pointerup',()=>{start=null;},{signal:events.signal});
 return ()=>{events.abort();finishGrab();};
}
const guideSteps=[
 {title:'从一家企业开始',body:'在搜索框输入企业或产品名。也可以直接点“ASML 供应什么？”，沿着箭头看它供应的设备。',sample:'ASML　→ 供应 →　EUV 光刻机',action:'在图中查看 ASML',run:()=>selectNode('P88','base',true)},
 {title:'读懂一条产业链',body:'点“制造”再点“只看这条路径”。点边查年份和来源，双指同向移动可平移，捏合可缩放。误触时点空白处或“上一步”，会回到刚才的视野。',sample:'光刻设备　→ 投入 →　光刻　→ 属于阶段 →　制造',action:'查看制造的路径示例',run:()=>selectNode('S2','base')},
 {title:'比较一次政策冲击',body:'在“政策筛选”中选“单项限供”，输入削减比例，再点“生成情景对照”。左边是原始网络，右边是模拟结果，两幅图共用视野。',sample:'基准供给份额 65.5%　×　削减 50%　＝　暴露 32.75 个百分点',action:'试试单项限供',run:()=>{panelToggle('filters','filter-panel',true);configurePolicy('one');el('rate-number').focus();}}
];
function pref(key){try{return localStorage.getItem('supply-atlas.'+key);}catch{return null;}}
function savePref(key,value){try{localStorage.setItem('supply-atlas.'+key,value);}catch{}}
// A candidate is justified by two independently observed product records.
// These edges form a directed motif. Never splice them into a fictitious transaction chain.
function visibleSupplyRoutes(p,w,h){
 const inside=q=>q.x>=4&&q.y>=4&&q.x<=w-4&&q.y<=h-4;
 const visible=(p.strokes||[]).filter(s=>s.points.every(inside));
 const products=new Map(),buyers=new Map();
 for(const s of visible)if(s.e.t==='SUPPLIES')products.set(s.e.a+'|'+s.e.b,s);
 for(const stroke of visible){
   const e=stroke.e;if(e.t!=='CANDIDATE_INPUT')continue;
   const up=products.get(e.a+'|'+e.up),down=products.get(e.b+'|'+e.down);
   if(!up||!down)continue;
   const key=e.b+'|'+e.down;
   if(!buyers.has(key))buyers.set(key,[]);
   buyers.get(key).push({stroke,up,down});
 }
 const routes=[];
 for(const rows of buyers.values()){
   for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++){
     const a=rows[i],b=rows[j];
     if(a.stroke.e.a===b.stroke.e.a||a.up.e.b===b.up.e.b)continue;
     routes.push([a.up,b.up,a.down,a.stroke,b.stroke]);
   }
 }
 // Alternate downstream firms before comparing other equipment makers.
 return routes.sort((x,y)=>y.length-x.length||x[0].e.a.localeCompare(y[0].e.a));
}
function animateSupplyRoute(host,path,overlay,valid){
 const canvas=text(overlay,'canvas',''),bar=text(overlay,'div','');bar.className='route-caption';
 const ids=[...new Set(path.flatMap(s=>[s.e.a,s.e.b]))];
 const candidates=path.filter(s=>s.e.t==='CANDIDATE_INPUT');
 const upstream=candidates.map(s=>s.e.a),downstream=candidates[0].e.b;
 overlay.dataset.nodes=ids.join(' ');overlay.dataset.edges=path.map(s=>s.e.id).join(' ');
 const inputs=path.filter(s=>s.e.t==='SUPPLIES'&&s.e.a!==downstream);
 const output=path.find(s=>s.e.a===downstream&&s.e.t==='SUPPLIES');
 // The two observed equipment records justify the inference, not additional hops.
 // A single normalized clock drives both paths to the same buyer.
 const heading=text(bar,'div','');heading.className='route-steps';
 const count=text(heading,'b','');text(heading,'small','虚线表示候选投入 · 采购关系待核实');
 const evidence=text(bar,'div','');evidence.className='route-flow';
 const feeds=text(evidence,'div','');feeds.className='route-feeds';
 for(const s of inputs){
   const row=text(feeds,'div','');text(row,'b',nameOf(s.e.a));text(row,'small',nameOf(s.e.b)+' · '+s.e.year);
 }
 function lineDiagram(merge){
   const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
   svg.setAttribute('viewBox','0 0 72 72');svg.setAttribute('preserveAspectRatio','none');evidence.append(svg);
   const make=(type,props)=>{
     const el=document.createElementNS(svg.namespaceURI,type);
     for(const [k,v] of Object.entries(props))el.setAttribute(k,v);svg.append(el);return el;
   };
   const ink=merge?'#995b2d':'#246951';
   const tracks=(merge?[18,54]:[36]).map(y=>{
     const curve=make('path',{d:'M4 '+y+' C 38 '+y+' 27 36 65 36',stroke:ink,'stroke-dasharray':merge?'4 3':'none',fill:'none','stroke-width':1.8});
     return {curve,length:curve.getTotalLength(),dot:make('circle',{r:3.9,fill:ink})};
   });
   make('path',{d:'M61 31 L70 36 61 41Z',fill:ink});
   return (fraction,on)=>{
     for(const t of tracks){
       const here=t.curve.getPointAtLength(fraction*t.length);
       t.dot.setAttribute('cx',here.x);t.dot.setAttribute('cy',here.y);t.dot.setAttribute('opacity',on?1:0);
     }
   };
 }
 const convergeDots=lineDiagram(true);
 const buyer=text(evidence,'b',nameOf(downstream));
 const outputDots=lineDiagram(false);
 const endCell=text(evidence,'div','');text(endCell,'b',nameOf(output.e.b));text(endCell,'small',output.e.year||'');
 const guideLines=[...candidates,output].flatMap(s=>s.points.slice(1).flatMap((b,i)=>{
   const a=s.points[i],n=Math.ceil(Math.hypot(a.x-b.x,a.y-b.y)/5);
   return Array.from({length:n},(_,j)=>({x:a.x+(b.x-a.x)*j/n,y:a.y+(b.y-a.y)*j/n}));
 }));
 const hits=new Map(panes.get('base').nodeHits.map(q=>[q.id,q]));
 let displayed=-1;
 const w=host.clientWidth,h=host.clientHeight,scale=devicePixelRatio,ctx=canvas.getContext('2d');
 canvas.width=w*scale;canvas.height=h*scale;ctx.scale(scale,scale);
 const start=performance.now(),approach=6000,release=7300,complete=11000,finish=14400;
 const smooth=t=>t*t*(3-2*t);
 function draw(now){
   if(!overlay.isConnected)return;
   const ms=Math.max(0,now-start);
   if(!valid()||ms>=finish){overlay.remove();return;}
   const converge=smooth(Math.min(1,ms/approach)),forward=smooth(Math.max(0,Math.min(1,(ms-release)/(complete-release))));
   const phase=ms<approach?0:ms<release?1:ms<complete?2:3;
   overlay.style.opacity=String(Math.min(1,ms/360,(finish-ms)/700));
   if(phase!==displayed){
     displayed=phase;overlay.dataset.phase=['converge','arrived','output','hold'][phase];
     count.textContent=['01　同步汇聚','02　同时抵达','03　下游供给','完整路径'][phase];
     buyer.classList.toggle('at-buyer',phase>=1);
     endCell.classList.toggle('at-output',phase>=2);
     bar.classList.toggle('is-inferred',phase<2);
   }
   convergeDots(converge,phase===0);outputDots(forward,phase===2);
   bar.style.setProperty('--progress',String(Math.min(1,ms/complete)));
   ctx.clearRect(0,0,w,h);ctx.fillStyle='#f7f9f38a';ctx.fillRect(0,0,w,h);
   function trace(stroke,fraction,moving){
     const points=stroke.points,where=(points.length-1)*fraction,index=Math.min(points.length-2,Math.floor(where));
     const a=points[index],b=points[index+1],t=where-index;
     const end={x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t};
     const segment={...stroke,points:[...points.slice(0,index+1),end],len:stroke.len*fraction};
     const ink=edgeKeys[stroke.e.t];
     strokeRelation(ctx,segment,{color:'#fff',dash:[]},6,.92,0);
     strokeRelation(ctx,segment,ink,2.5,1,3.4);
     if(moving){
       ctx.fillStyle=ink.color;ctx.beginPath();ctx.arc(end.x,end.y,4.2,0,2*Math.PI);ctx.fill();
       ctx.strokeStyle='#fff';ctx.lineWidth=1.4;ctx.stroke();
     }
   }
   for(const s of candidates)trace(s,converge,phase===0);
   if(phase>=2)trace(output,forward,phase===2);
   if(phase===1){
     const q=hits.get(downstream),wave=(ms-approach)/(release-approach);
     if(q){ctx.save();ctx.strokeStyle='#b56e30';ctx.lineWidth=2.4;ctx.globalAlpha=1-wave;
       ctx.beginPath();ctx.arc(q.x,q.y,q.r+3+23*wave,0,2*Math.PI);ctx.stroke();ctx.restore();}
   }
   const seen=new Set([...upstream,downstream]);if(phase>=2)seen.add(output.e.b);
   const labels=[];
   for(const id of seen){
     const q=hits.get(id);if(!q)continue;
     const target=phase<2?id===downstream:id===output.e.b,hot=id===downstream||phase===0||target,progress=phase<2?converge:forward;
     // Reveal the original node and icon together above the muted backdrop.
     ctx.save();ctx.beginPath();ctx.arc(q.x,q.y,q.r+1,0,2*Math.PI);ctx.clip();
     ctx.clearRect(q.x-q.r-2,q.y-q.r-2,2*q.r+4,2*q.r+4);ctx.restore();
     ctx.strokeStyle=hot?'#1b6b54':'#418b74';
     ctx.lineWidth=hot?2:1.1;ctx.beginPath();
     ctx.arc(q.x,q.y,q.r+2.5+(target?2*(1-progress):0),0,2*Math.PI);ctx.stroke();
     if(q.kind==='Company'||id===output.e.b)labels.push({id,q,hot});
   }
   ctx.font='600 12px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
   for(const {id,q,hot} of labels){
     const title=nameOf(id),width=ctx.measureText(title).width+14;
     const dx=width/2+q.r+9,dy=q.r+18;
     const slot=[[0,-dy],[0,dy],[-dx,0],[dx,0],[-dx,-dy],[dx,-dy],[-dx,dy],[dx,dy]]
       .map(([a,b])=>({x:q.x+a,y:q.y+b})).find(({x,y})=>x>width/2+2&&x<w-width/2-2&&y>11&&y<h-11&&
       !guideLines.some(v=>Math.abs(y-v.y)<13&&Math.abs(x-v.x)<width/2+3)&&
       !labels.some(o=>o.y&&Math.abs(y-o.y)<23&&Math.abs(x-o.x)<(o.width+width)/2+2)&&
       ![...upstream,downstream,output.e.b].some(n=>{const z=hits.get(n);return z&&Math.abs(y-z.y)<z.r+11&&Math.abs(x-z.x)<width/2+z.r;}));
     if(!slot)continue;const {x,y}=slot;
     Object.assign(labels.find(l=>l.id===id),{x,y,width});
     ctx.fillStyle=hot?'#174f43':'#fbfdf9';ctx.beginPath();ctx.roundRect(x-width/2,y-10,width,20,5);ctx.fill();
     ctx.fillStyle=hot?'white':'#19483d';ctx.fillText(title,x,y);
   }
   requestAnimationFrame(draw);
 }
 requestAnimationFrame(draw);
 return finish;
}
function wireAtlasUI(){
 const help=el('help'),invite=el('welcome'),nextTime=el('help-pref');
 let page=0,terms=false;
 const remember=checked=>{nextTime.checked=el('welcome-pref').checked=checked;savePref('invite',checked?'always':'off');};
 function dismissInvite(){remember(el('welcome-pref').checked);invite.hidden=true;}
 function display(){
   el('show-guide').setAttribute('aria-pressed',String(!terms));el('show-terms').setAttribute('aria-pressed',String(terms));
   el('terms-body').hidden=!terms;const box=el('guide-body');box.hidden=terms;if(terms)return;
   box.replaceChildren();const step=guideSteps[page];
   text(box,'small','操作导览　'+(page+1)+' / '+guideSteps.length).className='eyebrow';text(box,'h3',step.title);text(box,'p',step.body);
   text(box,'div',step.sample).className='guide-sample';const controls=text(box,'div','');controls.className='guide-controls';
   if(page>0)action(controls,'上一步',()=>{page--;display();});
   action(controls,step.action,()=>{help.close();step.run();});
   action(controls,page===2?'完成':'下一步',()=>{if(page===2)help.close();else{page++;display();}}).className='primary';
 }
 function open(tab=false){if(!invite.hidden)dismissInvite();terms=tab;page=0;display();help.showModal();}
 invite.hidden=pref('invite')==='off';nextTime.checked=el('welcome-pref').checked=pref('invite')==='always';
 el('welcome-pref').onchange=()=>remember(el('welcome-pref').checked);nextTime.onchange=()=>remember(nextTime.checked);
 el('skip-tour').onclick=dismissInvite;el('start-tour').onclick=()=>open();el('manual').onclick=()=>open();
 el('help-close').onclick=()=>help.close();el('show-terms').onclick=()=>{terms=true;display();};el('show-guide').onclick=()=>{terms=false;display();};
 el('back-view').onclick=backView;
 el('ask-firm').onclick=()=>selectNode('P88','base',true);el('ask-product').onclick=()=>selectNode('N20','base',true);el('ask-stage').onclick=()=>selectNode('S2','base');
 const idleDelay=12000,restAfterRoute=20000;
 let nextDemo=performance.now()+idleDelay,hintIndex=0,pulse=null;
 const hints=el('idle-hints');hints.checked=pref('idleHints')!=='off';
 const water=el('water-motion');water.checked=pref('waterMotion')!=='off';
 water.onchange=()=>savePref('waterMotion',water.checked?'on':'off');
 hints.onchange=()=>savePref('idleHints',hints.checked?'on':'off');
 function stopPulse(){
   const now=performance.now();
   nextDemo=pulse?.isConnected?now+idleDelay:Math.max(nextDemo,now+idleDelay);
   pulse?.remove();pulse=null;
 }
 for(const type of ['pointermove','pointerdown','keydown','wheel','scroll','visibilitychange'])document.addEventListener(type,e=>{
   if(e.type==='pointermove'&&pulse?.dataset.manual==='true')return;
   stopPulse();
 },{capture:true,passive:true});
 window.addEventListener('resize',stopPulse);reduceMotion.addEventListener('change',stopPulse);
 const play=el('play-firms');
 function demo(manual=false){
   if(focus||active||pulse?.isConnected||document.hidden||help.open||!manual&&(!hints.checked||reduceMotion.matches||performance.now()<nextDemo))return;
   const host=el('base'),p=panes.get('base'),w=host.clientWidth,h=host.clientHeight;
   const routes=visibleSupplyRoutes(p,w,h);
   if(!routes.length){nextDemo=performance.now()+idleDelay;return false;}
   const path=routes[hintIndex++%routes.length];
   pulse=text(host,'div','');pulse.className='supply-pulse';pulse.dataset.manual=String(manual);pulse.setAttribute('aria-hidden','true');
   const duration=animateSupplyRoute(host,path,pulse,()=>!focus&&!active&&!document.hidden&&!help.open&&(manual||hints.checked&&!reduceMotion.matches));
   nextDemo=performance.now()+duration+restAfterRoute;
   return true;
 }
 play.onclick=()=>{
   if(focus||active)return;
   stopPulse();
   if(demo(true)===false){fitBranch();setTimeout(()=>demo(true),250);}
 };
 setInterval(()=>demo(),350);
}

function createScenarioLens(){
 // A separate camera over the surviving graph. No NVL pan or zoom events
 // are forwarded to the paired views and branch edits never move the lens.
 const panel=el('scenario-lens'),canvas=el('lens-map'),tip=el('lens-tip'),dialog=el('lens-dialog');
 const ctx=canvas.getContext('2d'),pointers=new Map();
 let data=null,x=0,y=0,z=1,area='all',frame=0;
 function refresh(){
   if(!frame)frame=requestAnimationFrame(draw);
 }
 function draw(){
   frame=0;if(!data)return;
   const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
   if(area){
     const ids=area==='all'?data.shown:data.targets;
     const pts=[...ids].map(id=>data.positions.get(id)).filter(Boolean);
     if(pts.length){
       const xs=pts.map(pt=>pt.x),ys=pts.map(pt=>pt.y);
       const l=Math.min(...xs),r=Math.max(...xs),t=Math.min(...ys),b=Math.max(...ys);
       x=(l+r)/2;y=(t+b)/2;
       z=Math.min(1.7,(w-26)/(r-l+95),(h-40)/(b-t+112));
     }
   }
   drawEmblems(ctx,data,z,{x,y},w,h);
   canvas.dataset.scale=z.toFixed(5);
   if(dialog.open||z>.48){
     ctx.font='600 12px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
     const occupied=[];
     for(const q of data.nodeHits.filter(n=>n.kind==='Stage'||n.kind==='Process'||z>.95).sort((a,b)=>Number(b.kind==='Process')-Number(a.kind==='Process'))){
       const label=nameOf(q.id),width=ctx.measureText(label).width+10;
       const top=q.y-(q.kind==='Process'&&clusterInfo.get(q.id)?clusterInfo.get(q.id).ry*z+12:q.r+15);
       if(top<11||q.x<width/2||q.x+width/2>w||top>h-10)continue;
       if(occupied.some(r=>Math.abs(r.y-top)<21&&Math.abs(r.x-q.x)<(r.width+width)/2+4))continue;
       if(q.kind!=='Stage'&&q.kind!=='Process'&&data.nodeHits.some(m=>Math.abs(m.x-q.x)<m.r+width/2&&Math.abs(m.y-top)<m.r+10))continue;
       occupied.push({x:q.x,y:top,width});
       ctx.fillStyle='#fbfcf6ec';ctx.fillRect(q.x-width/2,top-10,width,20);
       ctx.fillStyle='#1d5143';ctx.fillText(label,q.x,top);
     }
   }
 }
 function fit(mode){
   area=mode;tip.hidden=true;
   el('lens-fit').setAttribute('aria-pressed',String(mode==='all'));
   el('lens-target').setAttribute('aria-pressed',String(mode==='targets'));refresh();
 }
 function zoom(factor,px=0,py=0){
   const next=Math.min(6,Math.max(.028,z*factor));x+=px*(1/z-1/next);y+=py*(1/z-1/next);z=next;fit(null);
 }
 function gesture(){
   const [a,b]=pointers.values();
   return b?{x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.hypot(a.x-b.x,a.y-b.y)}:{...a,d:0};
 }
 canvas.addEventListener('wheel',e=>{
   e.preventDefault();zoom(Math.exp(-Math.max(-2,Math.min(2,e.deltaY*.002))),e.offsetX-canvas.clientWidth/2,e.offsetY-canvas.clientHeight/2);
 },{passive:false});
 canvas.onpointerdown=e=>{
   if(e.button!==0)return;
   canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.offsetX,y:e.offsetY});tip.hidden=true;
 };
 canvas.onpointermove=e=>{
   if(!pointers.has(e.pointerId)){
     const q=data?.nodeHits?.findLast(n=>Math.hypot(n.x-e.offsetX,n.y-e.offsetY)<=n.r+3);
     tip.hidden=!q;
     if(q){tip.textContent=nameOf(q.id);tip.style.left=Math.max(2,Math.min(e.offsetX+8,canvas.clientWidth-tip.offsetWidth-2))+'px';tip.style.top=Math.max(2,e.offsetY-30)+'px';}
     return;
   }
   const prev=gesture();pointers.set(e.pointerId,{x:e.offsetX,y:e.offsetY});const next=gesture();
   x-=(next.x-prev.x)/z;y-=(next.y-prev.y)/z;
   zoom(prev.d&&next.d?next.d/prev.d:1,next.x-canvas.clientWidth/2,next.y-canvas.clientHeight/2);
 };
 canvas.onlostpointercapture=canvas.onpointercancel=canvas.onpointerup=e=>pointers.delete(e.pointerId);
 canvas.onpointerleave=()=>{tip.hidden=true;};
 canvas.onkeydown=e=>{
   if(e.key==='+'||e.key==='=')zoom(1.3);
   else if(e.key==='-')zoom(1/1.3);
   else if(e.key==='0')fit('all');
   else if(e.key.startsWith('Arrow')){
     e.preventDefault();x+=({ArrowRight:50,ArrowLeft:-50}[e.key]||0)/z;y+=({ArrowDown:50,ArrowUp:-50}[e.key]||0)/z;fit(null);
   }
 };
 el('lens-fit').onclick=()=>fit('all');el('lens-target').onclick=()=>fit('targets');
 el('lens-out').onclick=()=>zoom(1/1.35);el('lens-in').onclick=()=>zoom(1.35);
 const expand=el('lens-expand');
 expand.onclick=()=>{
   if(dialog.open){dialog.close();return;}
   dialog.append(panel);expand.textContent='退出全屏';dialog.showModal();fit('all');canvas.focus();
 };
 dialog.onclose=()=>{
   el('lens-home').append(panel);expand.textContent='全屏查看';fit('all');expand.focus({preventScroll:true});
 };
 new ResizeObserver(refresh).observe(canvas);
 return {
   clear(){data=null;tip.hidden=true;pointers.clear();if(dialog.open)dialog.close();},
   show(p){
     const targets=new Set(active.hits.flatMap(e=>[e.a,e.b]).filter(id=>p.ids.has(id)));
     data={id:'sim',independent:true,positions:new Map([...coords].map(([k,v])=>[k,{...v}])),
       ns:p.ns,es:p.es,shown:p.ids,shownEdges:new Set(p.edgeMap.keys()),changed:p.changed,lanes:p.lanes,targets,waterTime:null};
     el('lens-target').disabled=!targets.size;
     fit('all');
   }
 };
}

