'use strict';

// Use the pane's whole data, never the current camera or drawn branch.
function networkStats(p){
 if(p.stats)return p.stats;
 const nodes=p.ns,N=nodes.length,idx=new Map(nodes.map((n,i)=>[n.id,i]));
 const links=nodes.map(()=>new Set()),out=nodes.map(()=>new Set());
 const diffusionEdges=new Set(['SUPPLIES','IS_TYPE_OF','USED_IN','NEXT_PROCESS']);
 for(const e of p.es){
   const a=idx.get(e.a),b=idx.get(e.b);if(a===b)continue;
   links[a].add(b);links[b].add(a);
   if(diffusionEdges.has(e.t))out[a].add(b);
 }
 const zeros=()=>new Float64Array(N);
 // Brandes for unweighted, undirected betweenness. Normalization counts ordered pairs.
 const bridge=zeros();
 for(let root=0;root<N;root++){
   const dist=new Int32Array(N).fill(-1),paths=zeros(),credit=zeros(),queue=[root];
   dist[root]=0;paths[root]=1;
   for(let i=0;i<queue.length;i++){
     const v=queue[i];
     for(const w of links[v]){
       if(dist[w]<0){dist[w]=dist[v]+1;queue.push(w);}
       if(dist[w]===dist[v]+1)paths[w]+=paths[v];
     }
   }
   for(let i=queue.length-1;i>0;i--){
     const w=queue[i];bridge[w]+=credit[w];
     for(const v of links[w])if(dist[v]===dist[w]-1)credit[v]+=paths[v]/paths[w]*(1+credit[w]);
   }
 }
 // Shift by I to avoid oscillation on bipartite components. Unit L2 norm.
 let eig=zeros().fill(1);
 for(let it=0;it<1000;it++){
   const next=zeros();let norm=0,diff=0;
   for(let i=0;i<N;i++){
     if(!links[i].size)continue;
     next[i]=eig[i];for(const j of links[i])next[i]+=eig[j];
     norm+=next[i]*next[i];
   }
   norm=Math.sqrt(norm)||1;
   for(let i=0;i<N;i++){next[i]/=norm;diff+=Math.abs(eig[i]-next[i]);}
   eig=next;if(diff<1e-10)break;
 }
 // Finite-horizon diffusion centrality, sum (qA)^t 1 on forward links.
 const dc=zeros();let walk=zeros().fill(1);
 for(let t=1;t<=4;t++){
   const next=zeros();
   out.forEach((list,i)=>{for(const j of list)next[i]+=.2*walk[j];dc[i]+=next[i];});
   walk=next;
 }
 const stats=new Map();
 nodes.forEach((node,i)=>{
   const k=links[i].size;let pairs=0;
   for(const j of links[i])for(const v of links[j])if(links[i].has(v))pairs++;
   stats.set(node.id,{degree:k,degreeC:k/Math.max(N-1,1),cluster:k<2?0:pairs/(k*(k-1)),
     eigen:eig[i],bridge:N>2?bridge[i]/((N-1)*(N-2)):0,diffusion:dc[i]});
 });
 p.stats=stats;return stats;
}
const statFields=[
 ['degreeC','度中心性','直接邻居数除以其余节点总数。'],
 ['cluster','局部聚类系数','邻居之间已有连边占所有可能连边的比例。邻居少于两个时记 0。'],
 ['bridge','介数中心性','其他节点对之间经过这里的最短路径比例，按全网节点对数归一化。'],
 ['eigen','特征向量中心性','连接高分节点会提高本节点得分。取邻接矩阵的主特征向量，二范数为 1。'],
 ['diffusion','扩散中心性','沿供应、产品分类、投入和工序先后向前走 1 至 4 步。每多一步乘 0.2，累加各条游走的权重。']
];
function statValue(x){
 if(x==null)return '—';
 if(Math.abs(x)<1e-10)return '0';
 return x<.0001?x.toExponential(1):String(+x.toFixed(4));
}
function nodeInsights(d,p,id,edges,scope,openNeighbors){
 const name=nameOf(id),kind=byId.get(id).kind,all=networkStats(p);
 const peers=p.ns.filter(n=>n.kind===kind).map(n=>all.get(n.id)),row=all.get(id);
 const group=new Map(),ins=new Set(),outs=new Set(),shared=new Set();
 for(const e of edges){
   const other=e.a===id?e.b:e.a;
   if(!group.has(other))group.set(other,[]);
   group.get(other).push(e);
   (e.t==='SHARES_SUPPLIERS'?shared:e.a===id?outs:ins).add(other);
 }
 const block=text(d,'div','');block.className='insights';
 const tabs=text(block,'div','');tabs.className='insight-tabs';
 const stats=action(tabs,'节点指标',()=>flip(false)),near=action(tabs,'邻居 · '+group.size,()=>flip(true));
 near.dataset.view='neighbors';
 const info=text(block,'div',''),list=text(block,'div','');list.className='neighbor-list';
 function flip(show){
   info.hidden=show;list.hidden=!show;
   near.setAttribute('aria-pressed',String(show));stats.setAttribute('aria-pressed',String(!show));
 }
 const strip=text(info,'div','');strip.className='stat-summary';
 for(const [key,value] of [['邻居',row.degree],['入邻居',ins.size],['出邻居',outs.size],['共享关系',shared.size]]){
   const cell=text(strip,'div','');text(cell,'strong',value);text(cell,'small',key);
 }
 const table=text(info,'table','');table.className='node-stats';
 const header=text(table,'tr','');text(header,'th','全网指标');
 const compared=!!active;
 const views=compared?[panes.get('base'),panes.get('sim')]:[p];
 for(const v of views)text(header,'th',compared?(v.id==='base'?'基准':'情景'):'数值');
 text(header,'th','同类排名');
 for(const [key,title,hint] of statFields){
   const line=text(table,'tr','');line.dataset.stat=key;
   const field=text(line,'th',title);field.scope='row';field.title=hint;
   for(const v of views){
     const num=networkStats(v).get(id)?.[key],val=text(line,'td',statValue(num));
     if(v.id==='sim'&&num!=null&&Math.abs(num-(networkStats(views[0]).get(id)?.[key]??0))>1e-8)val.className='stat-delta';
   }
   const rank=1+peers.filter(x=>x[key]>row[key]+1e-9).length;
   const score=text(line,'td','');score.className='score-rank';
   text(score,'span',rank+' / '+peers.length);
   const meter=text(score,'i','');
   const ratio=row[key]/(Math.max(...peers.map(x=>x[key]))||1);
   meter.style.setProperty('--fill',Math.round(ratio*1000)/10+'%');
   score.title='相对同类最高值 '+(ratio*100).toFixed(1)+'%';
 }
 const foot=text(info,'small',(compared?(p.id==='base'?'基准':'情景')+' · ':'')+kinds[kind]+'内排名，条长表示相对同类最高值。');foot.className='metric-foot';
 const guide=text(info,'details','');text(guide,'summary','计算口径与参数');
 text(guide,'p','使用当前面板全部年份的网络。前四项合并所有关系，忽略方向，平行边去重。共享供应商按对称关系计，入、出、共享邻居可以重叠。');
 for(const [,title,hint] of statFields){const entry=text(guide,'p','');text(entry,'b',title+'　');entry.append(hint);}
 text(guide,'p','扩散计算排除候选投入、共享与阶段归属。q = 0.2、T = 4 为演示设定。指标按连接计算，部分限供只改变权重，断供才可能改变结构。');
 const src=text(guide,'a','扩散中心性 · Banerjee 等');src.href='https://www.nber.org/papers/w20422';src.target='_blank';src.rel='noopener';
 text(list,'small',edges.length+' 条关系 · 箭头相对「'+name+'」，点关系查看依据。').className='metric-foot';
 for(const [other,records] of [...group].sort((a,b)=>Number(scope.ids.has(b[0]))-Number(scope.ids.has(a[0]))||nameOf(a[0]).localeCompare(nameOf(b[0]),'zh-CN'))){
   const item=text(list,'div','');item.className='neighbor';
   const next=action(item,nameOf(other),()=>selectNode(other,p.id,false));
   next.className='neighbor-name';next.dataset.neighbor=other;
   text(next,'small',kinds[byId.get(other).kind]+(scope.ids.has(other)?'':' · 分支外'));
   for(const e of records){
     const sym=e.t==='SHARES_SUPPLIERS';
     const verb=e.t==='NEXT_PROCESS'&&e.b===id?'前序工序':relationVerb[e.t];
     const tag=action(item,(sym?'↔ ':e.a===id?'→ ':'← ')+verb+(sym?' · '+(e.companies||[]).length+' 家':e.year?' · '+e.year:''),()=>selectEdge(e,p.id));
     tag.className='neighbor-edge';tag.title=relationLabel(e);
   }
 }
 if(!group.size)text(list,'p','当前网络没有直接邻居。');
 flip(!!openNeighbors);
}

function closeMetricView(){
 const host=el('metric-view');if(host.hidden)return;
 host.hidden=true;host.replaceChildren();el('panes').inert=false;
 for(const b of el('detail').querySelectorAll('[data-metrics]')){b.textContent='指标对比';b.setAttribute('aria-pressed','false');}
}
function toggleMetricView(id,side){
 const host=el('metric-view');
 if(!host.hidden){closeMetricView();return;}
 const p=panes.get(side),kind=byId.get(id).kind,peers=p.ns.filter(n=>n.kind===kind);
 const values=networkStats(p),base=networkStats(panes.get('base')),sim=active&&networkStats(panes.get('sim'));
 const trigger=el('detail').querySelector('[data-metrics]');
 if(trigger){trigger.textContent='返回网络';trigger.setAttribute('aria-pressed','true');}
 host.hidden=false;el('panes').inert=true;
 const head=text(host,'div','');head.className='metrics-head';
 const title=text(head,'div','');
 text(title,'small',(side==='base'?'基准网络':'政策情景')+'　/　'+peers.length+' 个'+kinds[kind]+'节点');
 text(title,'h2',nameOf(id));
 action(head,'返回网络',closeMetricView);
 const deck=text(host,'div','');deck.className='metric-plots';
 const panel=text(deck,'div','');panel.className='metric-distributions';
 text(panel,'h3','同类节点分布');
 text(panel,'p','每点代表一个节点，深色圆点为当前选择。各行从 0 到同类最高值。');
 const ranks=text(deck,'div','');ranks.className='metric-league';
 const controls=[];
 for(const [key,label] of statFields){
   const value=values.get(id)[key],max=Math.max(...peers.map(n=>values.get(n.id)[key]));
   const scale=x=>max>1e-10?x/max:0;
   const button=action(panel,'',()=>rankBy(key));button.dataset.field=key;
   const heading=text(button,'span','');text(heading,'b',label);text(heading,'strong',statValue(value));
   const plot=text(button,'span','');plot.className='point-strip';
   const levels=new Map();
   for(const n of peers){
     const offset=scale(values.get(n.id)[key]),bin=Math.round(offset*60),i=levels.get(bin)||0;
     levels.set(bin,i+1);
     const mark=text(plot,'i','');mark.title=nameOf(n.id)+' · '+statValue(values.get(n.id)[key]);
     mark.style.left=(100*offset)+'%';mark.style.top=(50+([0,-1,1,-2,2][i%5])*15)+'%';
     if(n.id===id)mark.className='current-dot';
   }
   const axis=text(button,'span','');axis.className='axis';
   text(axis,'small','0');text(axis,'small',statValue(max));
   controls.push(button);
 }
 function rankBy(key){
   for(const button of controls)button.setAttribute('aria-pressed',String(button.dataset.field===key));
   ranks.replaceChildren();
   const [,label,def]=statFields.find(f=>f[0]===key);
   const list=peers.map(n=>({id:n.id,value:values.get(n.id)[key],a:base.get(n.id)?.[key],b:sim?.get(n.id)?.[key]}));
   const max=Math.max(...list.flatMap(v=>[v.a||0,v.b||0]))||1;
   list.sort((a,b)=>b.value-a.value||nameOf(a.id).localeCompare(nameOf(b.id),'zh-CN'));
   const self=values.get(id)[key],position=1+list.filter(v=>v.value>self+1e-9).length;
   const top=text(ranks,'div','');top.className='league-head';
   text(top,'h3',label);text(top,'strong','第 '+position+' / '+list.length+' 名');
   text(ranks,'p',def);
   const legend=text(ranks,'div','');legend.className='league-legend';
   text(legend,'b','基准');if(sim)text(legend,'b','情景');
   const locate=action(legend,'定位当前节点',()=>selectedRow.scrollIntoView({block:'nearest'}));
   const rows=text(ranks,'div','');rows.className='league-body';rows.tabIndex=0;
   rows.setAttribute('aria-label',label+'排名');
   let selectedRow,rank=0,last=Infinity;
   list.forEach((v,i)=>{
     if(last-v.value>1e-9){rank=i+1;last=v.value;}
     const row=text(rows,'div','');row.className='league-row';
     if(v.id===id){selectedRow=row;row.classList.add('chosen');}
     text(row,'small',rank);
     const node=text(row,'span',nameOf(v.id));node.title=nameOf(v.id);
     const bars=text(row,'div','');bars.className='league-bars';
     const numbers=text(row,'div','');
     for(const x of sim?[v.a,v.b]:[v.a]){
       const line=text(bars,'i','');line.style.width=(100*(x||0)/max)+'%';
       text(numbers,'b',x==null?'已退出':statValue(x));
     }
   });
   locate.hidden=rows.scrollHeight<=rows.clientHeight;
   if(selectedRow)rows.scrollTop=Math.max(0,selectedRow.offsetTop-rows.clientHeight/2);
 }
 rankBy('eigen');
 if(matchMedia('(max-width:690px)').matches)host.scrollIntoView({block:'start'});
}
