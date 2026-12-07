'use strict';
const $=id=>document.getElementById(id);
const data=JSON.parse($('graph-data').textContent);
const source='https://github.com/georgetown-cset/eto-supply-chain/blob/98dcb7821ff96d723a2ca4ff0feed77e591b204e/data/';
const palette={USA:'#88bde6',JPN:'#f0acb5',NLD:'#f3b174',DEU:'#b5a9de',CHN:'#da9089',TWN:'#6ac4b7',KOR:'#96a7dc',GBR:'#c8ac87',FRA:'#e8a1c3',SGP:'#a9c57e',ITA:'#c6bd75',ISR:'#95d3dc',AUT:'#d59d91',CHE:'#d4accc',CAN:'#dcad96',SWE:'#8bb8b9',MYS:'#c49bc8',CZE:'#adbd8f',HUN:'#bca379',BLR:'#96b9a6',LUX:'#ac9bad',EUR:'#bdb6cc'};
const zh={N19:'光刻设备',N20:'EUV 光刻机',N21:'干式 ArF 光刻机',N22:'浸没式 ArF 光刻机',N105:'KrF 光刻机',N106:'i-line 光刻机',N79:'存储器测试设备',N80:'片上系统测试设备',N120:'测试设备',N26:'晶圆',N31:'光刻胶',N33:'光刻掩模'};
const kind={company:'企业',product:'产品',process:'工序',stage:'阶段'};
const rel={supply:'供应',type:'属于类别',uses:'用于工序',stage:'归属阶段',candidate:'候选投入依赖'};
const nodes=new Map(), edges=[], unique=new Set();
function node(id,type,name,meta={}){if(!nodes.has(id))nodes.set(id,{id,type,name,meta});}
function edge(a,b,type,meta={}){const key=[a,b,type,meta.upstream,meta.downstream].join('|');if(nodes.has(a)&&nodes.has(b)&&!unique.has(key)){unique.add(key);edges.push({a,b,type,meta});}}
for(const c of Object.values(data.companies))node(c.id,'company',c.name,c);
for(const p of Object.values(data.products))node(p.id,'product',zh[p.id]||p.shortName||p.name,p);
for(const s of data.stages){if(s.id==='unplaced')continue;node(s.id,'stage',s.name);for(const p of s.processes){node(p.id,'process',p.name);edge(p.id,s.id,'stage');}}
for(const p of Object.values(data.products))for(const c of p.suppliers)edge(c,p.id,'supply',p.markets[c]);
for(const s of data.stages)for(const p of s.processes)for(const item of p.products){const path=item.path;for(let j=1;j<path.length;j++)edge(path[j-1],path[j],j===path.length-1?'uses':'type');}
for(const c of data.candidates)edge(c.source,c.target,'candidate',c);
const SVG='http://www.w3.org/2000/svg';
function svg(tag,attrs,parent){const x=document.createElementNS(SVG,tag);for(const [k,v] of Object.entries(attrs))x.setAttribute(k,v);parent.append(x);return x;}
function add(parent,tag,value,cls){const x=document.createElement(tag);x.textContent=value;if(cls)x.className=cls;parent.append(x);return x;}
let shown=new Set(),pos=new Map(),selected=null,scene='',view=[],scale=1,pan={x:0,y:0},drag=null,scenario=null;
const incident=id=>edges.filter(e=>(e.a===id||e.b===id)&&(e.type!=='candidate'||$('candidates').checked));
function updateCamera(){ $('world').setAttribute('transform','translate('+pan.x+' '+pan.y+') scale('+scale+')'); }
function fit(){pan={x:0,y:0};scale=1;updateCamera();}
function zoom(k,x=500,y=320){const z=Math.min(9,Math.max(.35,scale*k));pan={x:x-(x-pan.x)*z/scale,y:y-(y-pan.y)*z/scale};scale=z;updateCamera();}
function point(ev){const p=$('graph').createSVGPoint();p.x=ev.clientX;p.y=ev.clientY;return p.matrixTransform($('graph').getScreenCTM().inverse());}
function setScene(id){
 document.body.classList.toggle('atlas',id==='clusters');
 $('candidates').disabled=id==='clusters';
 if(id==='clusters'){scene=id;fit();renderAtlas('N25');return;}
 scene=id;scenario=null;let ids;
 if(id==='all')ids=[...nodes.keys()];
 else if(id==='lith'||id==='test'){const products=id==='lith'?['N20','N21','N22','N105']:['N79','N80'];ids=[...products,...products.flatMap(k=>data.products[k].suppliers),...(id==='lith'?['N19','N25']:['N120','N78'])];}
 else ids=[id,...incident(id).map(e=>e.a===id?e.b:e.a)];
 shown=new Set(ids);selected=id==='lith'?'P88':id==='test'?'N80':id==='all'?'S2':id;
 $('title').textContent=id==='lith'?'光刻设备供应网络':id==='test'?'测试设备供应网络':id==='all'?'完整供应网络':nodes.get(id).name;
 document.querySelectorAll('[data-scene]').forEach(b=>b.classList.toggle('on',b.dataset.scene===id));
 layout();fit();draw();details(selected);
}
function layout(){
 const ids=[...shown];pos=new Map();
 if(scene==='lith'){
 const fixed={P88:[160,265],N20:[445,125],N22:[505,237],N21:[485,365],N105:[457,515],N19:[760,309],N25:[891,170]};
 for(const id of ids){const nm=nodes.get(id).name;const a=fixed[id]||(nm==='Nikon'?[175,430]:[210,545]);pos.set(id,{x:a[0],y:a[1]});}return;}
 if(scene==='test'){let left=0,right=0;
 for(const id of ids){let a={N79:[410,235],N80:[610,370],N120:[730,155],N78:[885,112]}[id];
 if(!a){const both=['N79','N80'].filter(k=>data.products[k].suppliers.includes(id));a=both.length===2?(nodes.get(id).name==='Advantest'?[445,95]:[365,480]):both[0]==='N79'?[125,170+(left++)*112]:[640+(right++)*110,515];}pos.set(id,{x:a[0],y:a[1]});}return;}
 const all=scene==='all',others=ids.filter(i=>i!==scene);
 if(!all)pos.set(scene,{x:500,y:322});
 others.forEach((id,i)=>{const tier=Math.floor(i/16),offset=i%16,ang=all?i*2.399963:2*Math.PI*offset/Math.min(16,others.length-tier*16)-Math.PI/2+tier*.19;
 const r=all?Math.sqrt((i+.5)/ids.length):others.length<=16?.73:(tier+1)/(Math.ceil(others.length/16)+.15);
 pos.set(id,{x:500+445*r*Math.cos(ang),y:325+260*r*Math.sin(ang)});});
 if(all){
 // Relax a deterministic starting layout; keep connected components in the same frame.
 const active=edges.filter(e=>e.type!=='candidate');
 for(let k=0;k<78;k++){const delta=ids.map(()=>[0,0]),idx=new Map(ids.map((id,i)=>[id,i]));
 for(let i=0;i<ids.length;i++){const a=pos.get(ids[i]);for(let j=i+1;j<ids.length;j++){const b=pos.get(ids[j]),dx=a.x-b.x,dy=a.y-b.y,q=Math.max(30,dx*dx+dy*dy),f=255/(q*Math.sqrt(q));delta[i][0]+=dx*f;delta[i][1]+=dy*f;delta[j][0]-=dx*f;delta[j][1]-=dy*f;}}
 for(const e of active){const a=pos.get(e.a),b=pos.get(e.b),f=.017;delta[idx.get(e.a)][0]+=(b.x-a.x)*f;delta[idx.get(e.a)][1]+=(b.y-a.y)*f;delta[idx.get(e.b)][0]-=(b.x-a.x)*f;delta[idx.get(e.b)][1]-=(b.y-a.y)*f;}
 ids.forEach((id,i)=>{const a=pos.get(id);a.x+=delta[i][0];a.y+=delta[i][1];});}
 const pts=[...pos.values()],xmin=Math.min(...pts.map(p=>p.x)),ymin=Math.min(...pts.map(p=>p.y)),xmax=Math.max(...pts.map(p=>p.x)),ymax=Math.max(...pts.map(p=>p.y));for(const a of pts){a.x=45+910*(a.x-xmin)/(xmax-xmin||1);a.y=70+500*(a.y-ymin)/(ymax-ymin||1);}}
}
function radius(id){if(shown.size>80)return nodes.get(id).type==='company'?4.5:7;return nodes.get(id).type==='company'?29:23;}
function draw(){
 const root=$('world');root.replaceChildren();view=edges.filter(e=>shown.has(e.a)&&shown.has(e.b)&&(e.type!=='candidate'||$('candidates').checked));
 $('count').textContent=shown.size+' 个节点 · '+view.length+' 条关系';const dense=shown.size>42;
 for(const e of view){const a=pos.get(e.a),b=pos.get(e.b),dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||1,ax=a.x+dx*radius(e.a)/d,ay=a.y+dy*radius(e.a)/d,bx=b.x-dx*(radius(e.b)+2)/d,by=b.y-dy*(radius(e.b)+2)/d;
 const g=svg('g',{class:'edge'},root),active=e===selected||e===scenario?.edge;
 const share=e.meta.share,known=share!=null&&share!=='',base=known?Number(share):null,remaining=e===scenario?.edge?base*(1-scenario.rate/100):base;
 const width=v=>dense?.65:v==null?1.4:1+Math.sqrt(v)*.36;
 const attr={x1:ax,y1:ay,x2:bx,y2:by};if(e===scenario?.edge)svg('line',{...attr,stroke:'#cfd6d2','stroke-width':width(base)},g);
 svg('line',{...attr,stroke:active?'#264e4a':dense?'#b2bebb':'#97a9a5','stroke-width':remaining===0?.65:width(remaining),'stroke-dasharray':e.type==='candidate'||remaining===0?'4 4':'none','marker-end':dense?'none':'url(#arrow)'},g);
 svg('line',{...attr,stroke:'transparent','stroke-width':dense?2:12},g);
 if(!dense&&(view.length<=20||active)){const label=svg('text',{x:(ax+bx)/2,y:(ay+by)/2-5},g);label.textContent=e.type==='supply'&&known?Number(remaining.toFixed(2))+'%':rel[e.type];}
 svg('title',{},g).textContent=nodes.get(e.a).name+' → '+nodes.get(e.b).name+' · '+rel[e.type];g.onclick=()=>choose(e);}
 for(const id of shown){const n=nodes.get(id),p=pos.get(id),r=radius(id),g=svg('g',{class:'node',transform:'translate('+p.x+' '+p.y+')','data-id':id},root);
 if(id===selected)svg('circle',{r:r+4,fill:'none',stroke:'#345855','stroke-width':1.7},g);
 const fill=n.type==='company'?(palette[n.meta.country]||'#c1ccc8'):n.type==='process'?'#455e60':n.type==='stage'?'#293e40':'#e4ebe5';
 svg('circle',{r,fill,stroke:'#516762','stroke-width':dense?.55:1.2},g);
 if(!dense){let label=svg('text',{class:'inside',y:5,'font-size':13},g);label.style.fill=['process','stage'].includes(n.type)?'#fff':'#203b3b';label.textContent=n.type==='company'?n.meta.country||'—':n.type==='product'?n.id:kind[n.type];}
 if(!dense||id===selected){const label=svg('text',{y:r+20,'font-size':dense?13:16,'font-weight':600},g);label.textContent=n.name.length>24?n.name.slice(0,22)+'…':n.name;}
 svg('title',{},g).textContent=n.name+' · '+kind[n.type]+' · '+id;
 g.onpointerdown=ev=>startDrag(ev,id);g.ondblclick=()=>setScene(id);}
 const key=$('key');key.replaceChildren();for(const c of new Set([...shown].map(i=>nodes.get(i)).filter(n=>n.type==='company').map(n=>n.meta.country).sort())){const s=add(key,'span','');add(s,'i','','dot').style.background=palette[c]||'#c1ccc8';s.append(c||'未记录');}
}
function choose(item){selected=item;draw();details(item);}
function reference(box,file){const a=add(box,'a','查看 '+file+' ↗');a.href=source+file;a.target='_blank';a.rel='noopener';}
function details(item){
 const box=$('detail');box.replaceChildren();
 if(typeof item==='string'){const n=nodes.get(item);add(box,'small',kind[n.type]+'  /  '+n.id);add(box,'h2',n.name);
 if(n.meta.country)add(box,'p','最终母公司总部 · '+n.meta.country);
 if(n.meta.name&&n.name!==n.meta.name)add(box,'p',n.meta.name);
 const related=incident(item);add(box,'p',related.length+' 条关联记录');add(box,'button','展开这一节点的邻域','action').onclick=()=>setScene(item);
 add(box,'h3','相邻关系');for(const e of related){const other=nodes.get(e.a===item?e.b:e.a);add(box,'button',rel[e.type]+' · '+other.name,'row').onclick=()=>{if(!shown.has(other.id))setScene(item);choose(e);};}
 reference(box,{company:'providers.csv',product:'inputs.csv',process:'inputs.csv',stage:'stages.csv'}[n.type]);return;}
 const e=item;add(box,'small','关系详情');add(box,'h2',rel[e.type]);add(box,'p',nodes.get(e.a).name+' → '+nodes.get(e.b).name);
 if(e.type==='supply'){const m=e.meta,known=m.share!==''&&m.share!=null;add(box,'div',known?Number(m.share)+'%':'份额未记录','amount');add(box,'p',(m.year||'年份未记录')+' · 全球销售份额');if(m.evidence)add(box,'p',m.evidence);reference(box,'provision.csv');
 if(known){add(box,'h3','假想政策情景');add(box,'p','假设目的地采购构成与全球份额相同，仅对这条供给关系施加限制。');const lab=add(box,'label','收缩强度 '),out=add(lab,'output','');const slider=add(lab,'input','');slider.type='range';slider.min=0;slider.max=100;slider.step=5;slider.value=scenario?.edge===e?scenario.rate:0;const stat=add(box,'p','');const change=()=>{out.value=slider.value+'%';stat.textContent='基准 '+m.share+'% → 可用 '+Number((Number(m.share)*(1-slider.value/100)).toFixed(2))+'%';};slider.oninput=()=>{scenario=Number(slider.value)?{edge:e,rate:Number(slider.value)}:null;change();draw();};change();}}
 else{if(e.type==='candidate'){add(box,'p',e.meta.evidence+' 根据产品投入关系推导。');add(box,'p',nodes.get(e.meta.upstream)?.name+' → '+nodes.get(e.meta.downstream)?.name);for(const [id,firm] of [[e.meta.upstream,e.a],[e.meta.downstream,e.b]]){const m=data.products[id]?.markets[firm];if(m)add(box,'p',(m.year||'年份未记录')+' · '+(m.share===''?'份额未记录':m.share+'%'));}}reference(box,e.type==='stage'?'inputs.csv':'sequence.csv');}
}
function startDrag(ev,id){if(ev.button!==0)return;ev.stopPropagation();const p=point(ev);drag={id,p,initial:p,moved:false,pointer:ev.pointerId};$('graph').setPointerCapture(ev.pointerId);}
$('graph').onpointerdown=ev=>{if(!ev.target.closest('.edge,.cluster'))startDrag(ev,null);};
$('graph').onpointermove=ev=>{if(!drag||ev.pointerId!==drag.pointer)return;const p=point(ev);if(!drag.moved&&Math.hypot(p.x-drag.initial.x,p.y-drag.initial.y)<4)return;drag.moved=true;const dx=p.x-drag.p.x,dy=p.y-drag.p.y;if(drag.id){const a=pos.get(drag.id);a.x+=dx/scale;a.y+=dy/scale;draw();}else{pan.x+=dx;pan.y+=dy;updateCamera();}drag.p=p;};
$('graph').onpointerup=()=>{if(drag?.id&&!drag.moved)choose(drag.id);drag=null;};
$('graph').onpointercancel=()=>drag=null;
$('graph').addEventListener('wheel',ev=>{ev.preventDefault();const p=point(ev);zoom(Math.exp(-ev.deltaY*.0016),p.x,p.y);},{passive:false});
$('plus').onclick=()=>zoom(1.3);$('minus').onclick=()=>zoom(1/1.3);$('fit').onclick=()=>{fit();if(scene!=='clusters'){layout();draw();}};
document.querySelectorAll('[data-scene]').forEach(b=>b.onclick=()=>setScene(b.dataset.scene));
$('candidates').onchange=()=>{if(nodes.has(scene))setScene(scene);else{if(selected?.type==='candidate'&&!$('candidates').checked)selected=[...shown][0];draw();details(selected);}};
$('search').oninput=()=>{const term=$('search').value.toLowerCase().trim(),box=$('results');box.replaceChildren();if(!term)return;const found=[...nodes.values()].filter(n=>[n.id,n.name,n.meta.name,...(n.meta.aliases||[])].some(v=>v&&v.toLowerCase().includes(term))).slice(0,30);
 for(const n of found)add(box,'button',n.name+' · '+n.id).onclick=()=>{box.replaceChildren();$('search').value='';setScene(n.id);};if(!found.length)add(box,'span','未找到匹配节点');};
$('search').onkeydown=ev=>{if(ev.key==='Enter')$('results').querySelector('button')?.click();if(ev.key==='Escape')$('results').replaceChildren();};

// Fixed positions keep the production stages legible when the selection changes.
const atlasPositions={N7:[101,200],N0:[192,326],unplaced:[112,513],
 N46:[386,155],N117:[545,157],N25:[442,323],N57:[682,393],
 N118:[329,462],N35:[568,483],N16:[432,561],N69:[845,254],N78:[833,472]};
const groups=data.stages.flatMap(stage=>stage.processes.map(p=>{
 const firms=new Set(p.products.flatMap(k=>data.products[k.product].suppliers));
 const [x,y]=atlasPositions[p.id];
 return {...p,stage:stage.name,firms,x,y,r:11+9*Math.sqrt(firms.size)};
}));
const regionNames={USA:'美国',JPN:'日本',NLD:'荷兰',DEU:'德国',CHN:'中国大陆',TWN:'中国台湾',KOR:'韩国',SGP:'新加坡',GBR:'英国',FRA:'法国',ITA:'意大利',ISR:'以色列',AUT:'奥地利',CHE:'瑞士',CAN:'加拿大',SWE:'瑞典',MYS:'马来西亚',CZE:'捷克',HUN:'匈牙利',BLR:'白俄罗斯',LUX:'卢森堡',EUR:'欧洲'};
const atlasColor=c=>({USA:'#4f8ab4',JPN:'#cd777a',NLD:'#dd9c55',DEU:'#9384ba',TWN:'#54a69d',CHN:'#bc5947',KOR:'#747eb6'}[c]||palette[c]||'#a2afab');
function shared(a,b){return [...a.firms].filter(id=>b.firms.has(id));}
function atlasText(parent,x,y,value,css){const label=svg('text',{x,y,class:css},parent);label.textContent=value;return label;}
function dotPositions(n,r){
 // Fill a circular aperture with close-packed, equally sized company marks.
 const cells=[],limit=Math.ceil(Math.sqrt(n))+1;
 for(let j=-limit;j<=limit;j++)for(let i=-limit;i<=limit;i++){
  const x=i+(Math.abs(j)%2)/2,y=j*Math.sqrt(3)/2;cells.push({x,y,d:x*x+y*y});
 }
 cells.sort((a,b)=>a.d-b.d);const picked=cells.slice(0,n),spacing=(r-5)/(Math.sqrt(picked[n-1].d)+.5);
 return picked.sort((a,b)=>a.x-b.x||a.y-b.y).map(p=>({x:p.x*spacing,y:p.y*spacing,r:spacing*.435}));
}
function renderAtlas(id,peer=null){
 const active=groups.find(g=>g.id===id);
 const related=groups.filter(g=>g!==active&&g.id!=='unplaced').map(g=>({g,ids:shared(active,g)}))
 .filter(a=>a.ids.length).sort((a,b)=>b.ids.length-a.ids.length||a.g.id.localeCompare(b.g.id)).slice(0,3);
 const root=$('world');root.replaceChildren();$('title').textContent='供应商的工序分布';$('count').textContent='11 道工序  /  281 家企业  /  另列待归属产品';
 document.querySelectorAll('[data-scene]').forEach(b=>b.classList.toggle('on',b.dataset.scene==='clusters'));
 for(const [x,name] of [[43,'设计'],[310,'制造'],[766,'封装与测试']]){
  svg('line',{x1:x,y1:92,x2:x+28,y2:92,stroke:'#849b94','stroke-width':2},root);
  atlasText(root,x+36,97,name,'stage-label');
 }
 const links=peer?related.filter(v=>v.g.id===peer):related;
 for(const {g,ids} of links){
  const dx=g.x-active.x,dy=g.y-active.y,d=Math.hypot(dx,dy);
  // A shallow arc across the gap; other clusters mask routes behind them.
  const mx=(g.x+active.x)/2-dy*.12,my=(g.y+active.y)/2+dx*.12;
  svg('path',{d:'M '+active.x+' '+active.y+' Q '+mx+' '+my+' '+g.x+' '+g.y,fill:'none',stroke:'#799490','stroke-width':1.3+Math.sqrt(ids.length),opacity:.83},root);
 }
 for(const g of groups){
  const isActive=g===active,near=links.find(v=>v.g===g);
  const group=svg('g',{class:'cluster',transform:'translate('+g.x+' '+g.y+')',tabindex:0,role:'button','aria-label':g.name+'，'+g.firms.size+' 家供应商'},root);
  const select=()=>renderAtlas(g.id);
  group.onclick=select;group.onkeydown=ev=>{if(['Enter',' '].includes(ev.key)){ev.preventDefault();select();}};
  svg('circle',{r:g.r+3,fill:'#f9faf6',stroke:isActive?'#234e4b':near?'#93aba4':'#d7dfd8','stroke-width':isActive?3:1.2,'stroke-dasharray':g.id==='unplaced'?'4 4':'none'},group);
  const companies=[...g.firms].map(i=>data.companies[i]).sort((a,b)=>a.country.localeCompare(b.country)||a.name.localeCompare(b.name));
  const dots=dotPositions(companies.length,g.r);
  companies.forEach((c,i)=>{const dot=dots[i],highlight=peer&&(g.id===peer||isActive);
   const included=!highlight||(groups.find(v=>v.id===(isActive?peer:id)).firms.has(c.id));
   const mark=svg('circle',{cx:dot.x,cy:dot.y,r:dot.r,fill:atlasColor(c.country),opacity:included?1:.16},group);
   svg('title',{},mark).textContent=c.name+' · '+(regionNames[c.country]||c.country)+' · '+g.name;
  });
  const title=atlasText(group,0,g.r+22,g.name,'cluster-label');title.setAttribute('text-anchor','middle');
 }
 const box=$('detail');box.replaceChildren();add(box,'small',active.stage+'   /   '+(active.id==='unplaced'?'待归属':active.id));add(box,'h2',active.name);
 const stats=add(box,'div','','atlas-stats');for(const [value,name] of [[active.firms.size,'具名供应商'],[active.products.length,'产品类别']]){const cell=add(stats,'div','');add(cell,'strong',value);add(cell,'small',name);}
 add(box,'p','一个圆簇对应一道工序，每颗彩色小圆代表一家供应商。同一企业跨工序供货时，会出现在多个簇中。');
 add(box,'h3','共享供应商最多的工序');add(box,'p','线宽随共同企业数增加。点选下方工序可查看企业名单。','atlas-note');
 for(const {g,ids} of related){const b=add(box,'button','','overlap');add(b,'span',g.name);add(b,'b',ids.length+' 家');b.onclick=()=>renderAtlas(id,g.id===peer?null:g.id);
  if(g.id===peer){for(const firm of ids){const n=nodes.get(firm);add(box,'button',n.name,'firm-link').onclick=()=>setScene(firm);}}}
 if(!related.length)add(box,'p','当前没有与其他已归属工序重合的具名供应商。');
 add(box,'h3','工序中的产品');for(const p of active.products){const n=nodes.get(p.product);add(box,'button',n.name,'row').onclick=()=>setScene(n.id);}
 reference(box,'provision.csv');
 const key=$('key');key.replaceChildren();const codes=new Set(Object.values(data.companies).map(c=>c.country));for(const code of codes){const s=add(key,'span','');add(s,'i','','dot').style.background=atlasColor(code);s.append(regionNames[code]||code||'未记录');}
}
setScene('clusters');
