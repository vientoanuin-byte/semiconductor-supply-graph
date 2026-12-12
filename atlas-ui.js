'use strict';
const previousViews=[];
function clearViewHistory(){previousViews.length=0;el('back-view').disabled=true;}
function rememberView(next){
 if(!next)return;
 if(focus?.id&&next.id===focus.id&&next.side===focus.side&&next.kind===focus.kind&&!!next.isolated===!!focus.isolated&&next.group===focus.group&&next.page===focus.page&&!!next.direct===!!focus.direct&&!!next.full===!!focus.full)return;
 const camera=new Map([...panes].map(([id,p])=>[id,{zoom:p.graph.getScale(),...p.graph.getPan()}]));
 const detail=el('detail');
 const positions=branchLayout?.edited?[...branchLayout.original.keys()].map(id=>({id,...coords.get(id)})):null;
 previousViews.push({focus,camera,positions,content:[...detail.childNodes],selected:detail.hasAttribute('data-selected'),scroll:el('inspector').parentElement.scrollTop});
 if(previousViews.length>16)previousViews.shift();
 el('back-view').disabled=false;
}
function backView(){
 const view=previousViews.pop();if(!view){clearFocus();return;}
 stopSpring();queryRevision++;choose(view.focus,false);selection=view.focus?.id||null;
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
   if(!moved)selectNode(node,p.id,true);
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
function visibleSupplyRoutes(p,w,h){
 const within=q=>q.x>=5&&q.y>=5&&q.x<=w-5&&q.y<=h-5;
 const outgoing=new Map(),starts=[],routes=[];
 // Only the last process may close a demonstration through its stage.
 // Check the data even when a later process is off screen.
 const continuing=new Set(p.es.filter(e=>e.t==='NEXT_PROCESS').map(e=>e.a));
 for(const stroke of p?.strokes||[]){
   if(!stroke.points.every(within))continue;
   if(stroke.e.t==='SUPPLIES')starts.push(stroke);
   else if(pathTypes.has(stroke.e.t)||stroke.e.t==='NEXT_PROCESS'){
     if(!outgoing.has(stroke.e.a))outgoing.set(stroke.e.a,[]);
     outgoing.get(stroke.e.a).push(stroke);
   }
 }
 function walk(path,seen){
   const last=path.at(-1).e;
   if(last.t==='IN_STAGE'){
     if(!continuing.has(last.a)&&path.some(s=>s.e.t==='NEXT_PROCESS'))routes.push(path);
     return;
   }
   for(const next of outgoing.get(last.b)||[]){
     if(!seen.has(next.e.b))walk([...path,next],new Set([...seen,next.e.b]));
   }
 }
 for(const s of starts)walk([s],new Set([s.e.a,s.e.b]));
 if(!routes.length)return [];
 // Prefer more consecutive process steps, then fewer detours across the canvas.
 const longest=Math.max(...routes.map(route=>route.length));
 const ranked=routes.filter(route=>route.length>=longest-2).map(route=>({
   route,steps:route.filter(s=>s.e.t==='NEXT_PROCESS').length,
   distance:route.reduce((sum,s)=>sum+s.len,0)
 })).sort((a,b)=>b.steps-a.steps||b.route.length-a.route.length||a.distance-b.distance);
 const companies=new Map();
 for(const {route} of ranked){
   const id=route[0].e.a;
   if(!companies.has(id))companies.set(id,route);
 }
 return [...companies.values()];
}
function animateSupplyRoute(host,path,overlay,valid){
 const canvas=text(overlay,'canvas',''),bar=text(overlay,'div','');bar.className='route-caption';
 const ids=[path[0].e.a,...path.map(s=>s.e.b)];
 overlay.dataset.nodes=ids.join(' ');overlay.dataset.edges=path.map(s=>s.e.id).join(' ');
 const count=text(bar,'small',''),caption=text(bar,'b','');
 const hits=new Map(panes.get('base').nodeHits.map(q=>[q.id,q]));
 let displayed=-1;
 const w=host.clientWidth,h=host.clientHeight,scale=devicePixelRatio,ctx=canvas.getContext('2d');
 canvas.width=w*scale;canvas.height=h*scale;ctx.scale(scale,scale);
 const start=performance.now(),step=1200,finish=path.length*step+2200;
 function draw(now){
   if(!overlay.isConnected)return;
   const ms=now-start;
   if(!valid()||ms>=finish){overlay.remove();return;}
   const current=Math.min(path.length-1,Math.floor(ms/step));
   const progress=Math.min(1,(ms-current*step)/step);
   overlay.style.opacity=String(Math.min(1,ms/360,(finish-ms)/700));
   const shown=Math.min(path.length,Math.floor(ms/step));
   if(shown!==displayed){
     displayed=shown;
     const origin=shown>0&&w>640?nameOf(ids[0])+'　·　':'';
     count.textContent=shown<path.length?origin+(shown+1)+' / '+path.length:'全程 '+path.length+' 步';
     caption.textContent=shown<path.length?relationLabel(path[shown].e):nameOf(ids[0])+' → … → '+nameOf(ids.at(-2))+' · '+nameOf(ids.at(-1));
   }
   bar.style.setProperty('--progress',String((current+progress)/path.length));
   ctx.clearRect(0,0,w,h);ctx.fillStyle='#f7f9f366';ctx.fillRect(0,0,w,h);
   for(let i=0;i<=current;i++){
     const stroke=path[i],points=stroke.points,fraction=i<current?1:progress;
     const where=(points.length-1)*fraction,index=Math.min(points.length-2,Math.floor(where));
     const a=points[index],b=points[index+1],t=where-index;
     const end={x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t};
     const segment={...stroke,points:[...points.slice(0,index+1),end],len:stroke.len*fraction};
     strokeRelation(ctx,segment,{color:'#fff',dash:[]},5,.92,0);
     strokeRelation(ctx,segment,edgeKeys[stroke.e.t],2.3,1,3);
     if(i===current){ctx.fillStyle=edgeKeys[stroke.e.t].color;ctx.beginPath();ctx.arc(end.x,end.y,3.5,0,2*Math.PI);ctx.fill();}
   }
   for(let i=0;i<=current+1;i++){
     const q=hits.get(ids[i]);if(!q)continue;
     // Reveal the original node and icon together above the muted backdrop.
     ctx.save();ctx.beginPath();ctx.arc(q.x,q.y,q.r+1,0,2*Math.PI);ctx.clip();
     ctx.clearRect(q.x-q.r-2,q.y-q.r-2,2*q.r+4,2*q.r+4);ctx.restore();
     ctx.strokeStyle=i===current+1?'#1b6b54':'#418b74';
     ctx.lineWidth=i===current+1?2:1.1;ctx.beginPath();
     ctx.arc(q.x,q.y,q.r+2.5+(i===current+1?2*(1-progress):0),0,2*Math.PI);ctx.stroke();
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
 for(const type of ['pointermove','pointerdown','keydown','wheel','scroll','visibilitychange'])document.addEventListener(type,stopPulse,{capture:true,passive:true});
 window.addEventListener('resize',stopPulse);reduceMotion.addEventListener('change',stopPulse);
 setInterval(()=>{
   if(focus||active||pulse?.isConnected||document.hidden||help.open||!hints.checked||reduceMotion.matches||performance.now()<nextDemo)return;
   const host=el('base'),p=panes.get('base'),w=host.clientWidth,h=host.clientHeight;
   const routes=visibleSupplyRoutes(p,w,h);
   if(!routes.length){nextDemo=performance.now()+idleDelay;return;}
   const path=routes[hintIndex++%routes.length];
   pulse=text(host,'div','');pulse.className='supply-pulse';pulse.setAttribute('aria-hidden','true');
   const duration=animateSupplyRoute(host,path,pulse,()=>!focus&&!active&&!document.hidden&&!help.open&&hints.checked&&!reduceMotion.matches);
   nextDemo=performance.now()+duration+restAfterRoute;
 },350);
}

