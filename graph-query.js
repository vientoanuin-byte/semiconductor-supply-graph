'use strict';
let readAura=null,queryRevision=0;
const facetNames={region:'总部地域',firm:'企业',process:'工序',product:'产品',year:'年份'};
const examples=[
 ['日本企业的产品',"MATCH (c:Company {hq:'JPN'})-[r:SUPPLIES]->(p:Product) RETURN c,r,p LIMIT 25"],
 ['工序顺序','MATCH (a:Process)-[r:NEXT_PROCESS]->(b:Process) RETURN a,r,b'],
 ['企业名称',"MATCH (c:Company) WHERE c.name CONTAINS 'Advantest' RETURN c"]
];
function panelToggle(button,panel,open){el(panel).hidden=!open;el(button).setAttribute('aria-expanded',String(open));}
function configurePolicy(type,firm='P175'){
 el('mode').value=type==='exit'?'exit':'edge';el('region').value=type==='region'?'JPN':'';
 el('firm').value=type==='region'?'':firm;el('product').value=type==='one'?'N80':'';
 el('process').value='';el('year').value='2025';el('rate').value=50;preview();
}
function drawChips(){
 const box=el('chips');box.replaceChildren();for(const [id,label] of Object.entries(facetNames)){
   const s=el(id);if(!s.value||s.disabled)continue;
   const b=action(box,label+' · '+s.selectedOptions[0].text+' ×',()=>{s.value='';preview();});b.setAttribute('aria-label','移除'+label+'条件');
 }
}
function facetChoices(){
 const list=el('facet-list'),needle=el('facet-input').value.trim().toLowerCase();list.replaceChildren();list.hidden=false;
 for(const [id,label] of Object.entries(facetNames)){
   const s=el(id);if(s.disabled)continue;
   const found=[...s.options].filter(o=>o.value&&[label,o.value,o.text].join(' ').toLowerCase().includes(needle));
   for(const o of found.slice(0,needle?30:3))action(list,label+' · '+o.text,()=>{s.value=o.value;el('facet-input').value='';list.hidden=true;preview();el('facet-input').focus();list.hidden=true;});
 }
 if(!list.childElementCount)text(list,'p','没有匹配条件。');
}
function parseMatch(input){
 // This read-only subset can be evaluated identically on the snapshot and on Aura.
 const identifier='[A-Za-z_][A-Za-z0-9_]*',literal="('[^']*'|\"[^\"]*\")";
 const node='\\(\\s*('+identifier+')\\s*(?::\\s*('+identifier+'))?\\s*(?:\\{\\s*(id|name|hq)\\s*:\\s*'+literal+'\\s*\\})?\\s*\\)';
 const edge='-\\[\\s*('+identifier+')\\s*(?::\\s*('+identifier+'))?\\s*\\]->';
 const exp=new RegExp('^MATCH\\s+'+node+'(?:\\s*'+edge+'\\s*'+node+')?(?:\\s+WHERE\\s+('+identifier+')\\.(id|name|hq)\\s*(=|CONTAINS)\\s*'+literal+')?\\s+RETURN\\s+('+identifier+'(?:\\s*,\\s*'+identifier+')*)(?:\\s+LIMIT\\s+([0-9]+))?\\s*;?$','i');
 const m=exp.exec(input.trim());if(!m)throw Error('支持 MATCH 单节点或一条有向关系，可加 WHERE、RETURN、LIMIT。可从“查询示例”开始。');
 const [,v1,k1,f1,l1,rv,rt,v2,k2,f2,l2,wv,wf,op,wl,projection,limit]=m;
 if([k1,k2].some(k=>k&&k!=='ETOEntity'&&!Object.hasOwn(kinds,k))||rt&&!Object.hasOwn(relations,rt))throw Error('图谱中没有这个节点标签或关系类型。');
 const vars=[v1,...rv?[rv,v2]:[]];const columns=projection.split(',').map(v=>v.trim());
 if(new Set(vars).size!==vars.length||columns.length!==vars.length||new Set(columns).size!==vars.length||columns.some(v=>!vars.includes(v))||wv&&wv!==v1&&wv!==v2)throw Error('RETURN 应包含已匹配的全部变量。WHERE 可限定任一端节点。');
 const tests=[];if(f1)tests.push(['a',f1.toLowerCase(),'=',l1.slice(1,-1)]);
 if(f2)tests.push(['b',f2.toLowerCase(),'=',l2.slice(1,-1)]);if(wv)tests.push([wv===v1?'a':'b',wf.toLowerCase(),op.toUpperCase(),wl.slice(1,-1)]);
 return {edge:!!rv,k1,k2,rt,tests,limit:Math.min(Number(limit??500),10000)};
}
function matchLocal(q){
 const has=(n,k)=>!k||k==='ETOEntity'||n.kind===k;
 const test=(a,b)=>q.tests.every(([v,k,op,value])=>{const t=(v==='a'?a:b)?.[k];return t!=null&&(op==='='?t===value:t.includes(value));});
 if(!q.edge)return model.nodes.filter(n=>has(n,q.k1)&&test(n)).sort((a,b)=>a.id.localeCompare(b.id,'en',{numeric:false})).map(n=>[n.id]).slice(0,q.limit);
 return model.edges.filter(e=>(!q.rt||q.rt===e.t)&&has(byId.get(e.a),q.k1)&&has(byId.get(e.b),q.k2)&&test(byId.get(e.a),byId.get(e.b))).map(e=>[e.a,e.b,e.t,e.year,e.pct,e.up,e.down]).sort(rowOrder).slice(0,q.limit);
}
function rowOrder(a,b){for(let i=0;i<a.length;i++){if(a[i]===b[i])continue;if(a[i]==null)return 1;if(b[i]==null)return -1;return a[i]<b[i]?-1:1;}return 0;}
function matchAura(q){
 const label=k=>':ETOEntity'+(k&&k!=='ETOEntity'?':'+k:'');
 let statement='MATCH (a'+label(q.k1)+')';if(q.edge)statement+='-[r'+(q.rt?':'+q.rt:'')+']->(b'+label(q.k2)+')';
 const parameters={limit:q.limit},where=q.tests.map(([v,k,op,value],i)=>{parameters['p'+i]=value;return v+'.'+k+' '+op+' $p'+i;});
 if(where.length)statement+=' WHERE '+where.join(' AND ');
 const fields=q.edge?'a.id,b.id,type(r),r.year,r.share_pct,r.upstream,r.downstream':'a.id';
 return readAura(statement+' RETURN '+fields+' ORDER BY '+fields+' LIMIT $limit',parameters);
}
function queryResults(rows,origin){
 const p=panes.get('base'),index=new Map();
 const key=r=>JSON.stringify(r.map(v=>v===''?null:v));
 for(const e of model.edges){const k=key([e.a,e.b,e.t,e.year,e.pct,e.up,e.down]);if(!index.has(k))index.set(k,[]);index.get(k).push(e);}
 const ids=new Set(),edges=new Set(),items=[];
 for(const row of rows){if(!p.ids.has(row[0]))continue;
   if(row.length===1){ids.add(row[0]);items.push({id:row[0]});continue;}
   const e=index.get(key(row))?.find(e=>!edges.has(e.id));if(e){ids.add(e.a);ids.add(e.b);edges.add(e.id);items.push({e});}
 }
 choose({kind:'rows',ids,edges});const d=el('detail');d.dataset.selected='true';d.replaceChildren();
 text(d,'div',origin+' / 基准网络').className='eyebrow';text(d,'h2',items.length+' 条查询结果');
 const controls=text(d,'div','');controls.className='tools';
 if(items.length)action(controls,'仅看结果',()=>{choose({kind:'rows',ids,edges,isolated:true});fitBranch();});action(controls,'返回全图',()=>clearFocus());
 if(!items.length){text(d,'p','没有匹配记录。');return;}
 const append=(parent,item)=>{const e=item.e;action(parent,e?nameOf(e.a)+' —'+relationVerb[e.t]+'→ '+nameOf(e.b)+(e.year?' · '+e.year:''):nameOf(item.id)+' · '+kinds[byId.get(item.id).kind],()=>e?selectEdge(e,'base'):locate(item.id)).className='query-row';};
 items.slice(0,30).forEach(i=>append(d,i));
 if(items.length>30){const more=text(d,'details','');text(more,'summary','其余 '+(items.length-30)+' 条');items.slice(30).forEach(i=>append(more,i));}
}
async function runQuery(event,raw){
 event?.preventDefault();const v=(raw??el('search').value).trim();if(!v)return;
 const rev=++queryRevision;panelToggle('examples','query-examples',false);
 try{
   if(/^MATCH\b/i.test(v)){const q=parseMatch(v),live=readAura,rows=live?await matchAura(q):matchLocal(q);if(rev===queryRevision)queryResults(rows,live?'Aura Cypher':'快照查询');}
   else{const value=v.toLowerCase();const matches=model.nodes.filter(n=>[n.id,n.name,nameOf(n.id),...(seed.meta[n.id]?.aliases||[])].some(s=>s&&s.toLowerCase().includes(value)));
     if(matches.length===1)locate(matches[0].id);else queryResults(matches.map(n=>[n.id]),'名称查询');
   }
 }catch(err){if(rev!==queryRevision)return;choose(null);const d=el('detail');d.dataset.selected='true';d.replaceChildren();text(d,'h2','查询提示');text(d,'p',err.message);action(d,'返回全图',()=>clearFocus());}
}
function wireCommands(){
 wireAtlasUI();
 el('query').onsubmit=runQuery;el('overview').onclick=()=>clearFocus();
 el('examples').onclick=()=>panelToggle('examples','query-examples',el('query-examples').hidden);
 el('cypher-form').onsubmit=e=>runQuery(e,el('cypher-text').value);
 const ex=el('cypher-samples');text(ex,'small','只读 Cypher · 单节点或单跳 · 默认最多 500 条');
 examples.forEach(([title,q])=>action(ex,title,()=>{el('cypher-text').value=q;el('cypher-text').focus();}));
 el('filters').onclick=()=>panelToggle('filters','filter-panel',el('filter-panel').hidden);
 el('facet-input').oninput=facetChoices;el('facet-input').onfocus=facetChoices;
 el('facet-input').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();el('facet-list').querySelector('button')?.click();}if(e.key==='ArrowDown'){e.preventDefault();el('facet-list').querySelector('button')?.focus();}};
 document.addEventListener('click',e=>{if(!e.target.closest('.facets'))el('facet-list').hidden=true;});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!el('help').open&&!e.defaultPrevented){el('facet-list').hidden=true;panelToggle('examples','query-examples',false);if(focus)backView();else panelToggle('filters','filter-panel',false);}});
 document.querySelectorAll('[data-demo]').forEach(b=>b.onclick=()=>configurePolicy(b.dataset.demo));
}

