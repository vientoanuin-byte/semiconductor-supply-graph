'use strict';
const previousViews=[];
function clearViewHistory(){previousViews.length=0;el('back-view').disabled=true;}
function rememberView(next){
 if(!next)return;
 if(focus?.id&&next.id===focus.id&&next.side===focus.side&&next.kind===focus.kind&&!!next.isolated===!!focus.isolated&&next.group===focus.group&&next.page===focus.page&&!!next.full===!!focus.full)return;
 const camera=new Map([...panes].map(([id,p])=>[id,{zoom:p.graph.getScale(),...p.graph.getPan()}]));
 const detail=el('detail');
 previousViews.push({focus,camera,content:[...detail.childNodes],selected:detail.hasAttribute('data-selected'),scroll:el('inspector').parentElement.scrollTop});
 if(previousViews.length>16)previousViews.shift();
 el('back-view').disabled=false;
}
function backView(){
 const view=previousViews.pop();if(!view){clearFocus();return;}
 stopSpring();queryRevision++;choose(view.focus,false);selection=view.focus?.id||null;
 const d=el('detail');d.replaceChildren(...view.content);
 if(view.selected)d.dataset.selected='true';else delete d.dataset.selected;
 for(const [id,c] of view.camera)panes.get(id)?.graph.setZoomAndPan(c.zoom,c.x,c.y);
 el('inspector').parentElement.scrollTop=view.scroll;el('back-view').disabled=!previousViews.length;
}
function bindGestures(p){
 const host=el(p.id),events=new AbortController(),opts={capture:true,passive:false,signal:events.signal};
 let pair=null,blockTouch=false,start=null;
 const setCamera=(z,x,y)=>panes.forEach(pane=>pane.graph.setZoomAndPan(z,x,y));
 const center=(x,y)=>{const r=host.getBoundingClientRect();return {x:x-r.left-r.width/2,y:y-r.top-r.height/2};};
 function track(touches){
   const [a,b]=touches;return {...center((a.clientX+b.clientX)/2,(a.clientY+b.clientY)/2),span:Math.max(1,Math.hypot(b.clientX-a.clientX,b.clientY-a.clientY))};
 }
 host.addEventListener('touchstart',e=>{
   if(e.touches.length<2)return;
   const mid=track(e.touches),z=p.graph.getScale(),pan=p.graph.getPan();
   pair={...mid,z,worldX:pan.x+mid.x*devicePixelRatio/z,worldY:pan.y+mid.y*devicePixelRatio/z};blockTouch=true;
   e.preventDefault();e.stopImmediatePropagation();p.ignoreClickUntil=Infinity;
 },opts);
 host.addEventListener('touchmove',e=>{
   if(!blockTouch)return;e.preventDefault();e.stopImmediatePropagation();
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
 return ()=>events.abort();
}
const guideSteps=[
 {title:'从一家企业开始',body:'在搜索框输入企业或产品名。也可以直接点“ASML 供应什么？”，沿着箭头看它供应的设备。',sample:'ASML　→ 供应 →　EUV 光刻机',action:'在图中查看 ASML',run:()=>selectNode('P88','base',true)},
 {title:'读懂一条产业链',body:'点“制造”再点“只看这条路径”。点边查年份和来源，双指同向移动可平移，捏合可缩放。误触时点空白处或“上一步”，会回到刚才的视野。',sample:'光刻设备　→ 投入 →　光刻　→ 属于阶段 →　制造',action:'查看制造的路径示例',run:()=>selectNode('S2','base')},
 {title:'比较一次政策冲击',body:'在“政策筛选”中选“单项限供”，输入削减比例，再点“生成情景对照”。左边是原始网络，右边是模拟结果，两幅图共用视野。',sample:'基准供给份额 65.5%　×　削减 50%　＝　暴露 32.75 个百分点',action:'试试单项限供',run:()=>{panelToggle('filters','filter-panel',true);configurePolicy('one');el('rate-number').focus();}}
];
function pref(key){try{return localStorage.getItem('supply-atlas.'+key);}catch{return null;}}
function savePref(key,value){try{localStorage.setItem('supply-atlas.'+key,value);}catch{}}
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
 let idle=performance.now(),hintIndex=0,pulse=null;
 const hints=el('idle-hints');hints.checked=pref('idleHints')!=='off';
 hints.onchange=()=>savePref('idleHints',hints.checked?'on':'off');
 function stopPulse(){idle=performance.now();pulse?.remove();pulse=null;}
 for(const type of ['pointermove','pointerdown','keydown','wheel','scroll','visibilitychange'])document.addEventListener(type,stopPulse,{capture:true,passive:true});
 window.addEventListener('resize',stopPulse);reduceMotion.addEventListener('change',stopPulse);
 setInterval(()=>{
   if(focus||active||document.hidden||help.open||!hints.checked||reduceMotion.matches||performance.now()-idle<5000)return;
   const host=el('base'),p=panes.get('base'),w=host.clientWidth,h=host.clientHeight;
   const inside=q=>q.x>22&&q.y>20&&q.x<w-22&&q.y<h-35;
   const edges=(p?.strokes||[]).filter(s=>s.e.t==='SUPPLIES'&&s.len>45&&s.points.every(inside));
   if(!edges.length)return;
   idle=performance.now();const s=edges[(hintIndex++*17)%edges.length],a=s.points[0],b=s.points.at(-1);
   pulse=text(host,'div','');pulse.className='supply-pulse';pulse.setAttribute('aria-hidden','true');
   const line=text(pulse,'i',''),caption=text(pulse,'span',nameOf(s.e.b));
   const length=Math.hypot(b.x-a.x,b.y-a.y);
   line.style.cssText='left:'+a.x+'px;top:'+a.y+'px;width:'+length+'px;rotate:'+Math.atan2(b.y-a.y,b.x-a.x)+'rad';
   caption.style.left=Math.max(72,Math.min(w-72,b.x))+'px';caption.style.top=(b.y+8)+'px';
   const current=pulse;line.animate([{transform:'scaleX(0)',opacity:0},{offset:.16,opacity:.85},{offset:.7,transform:'scaleX(1)',opacity:.85},{transform:'scaleX(1)',opacity:0}],1400);
   caption.animate([{opacity:0},{offset:.48,opacity:0},{offset:.68,opacity:1},{offset:.83,opacity:1},{opacity:0}],1600);
   setTimeout(()=>{current.remove();if(pulse===current)pulse=null;},1600);
 },350);
}

