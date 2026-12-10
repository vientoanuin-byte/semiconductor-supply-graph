'use strict';
const query = `MATCH (p:ETOEntity:Process)
OPTIONAL MATCH (p)-[r:SHARES_SUPPLIERS]-(q:ETOEntity:Process)
RETURN p.id, p.name, q.id, r.count,
       COLLECT { MATCH (c:ETOEntity:Company) WHERE c.id IN coalesce(r.company_ids, []) RETURN c.name }
ORDER BY p.id, r.count DESC, q.id`;
const host = 'f9a9e717.databases.neo4j.io';
const get = id => document.getElementById(id);
let records = new Map();
let live = false;
function applyRows(rows) {
  if (!Array.isArray(rows) || !rows.length) throw Error('实例中没有可展示的工序。');
  const processes = new Map();
  for (const [id, name, neighbor, count, firms] of rows) {
    if (!processes.has(id)) processes.set(id, {id, name, neighbors: []});
    if (neighbor) processes.get(id).neighbors.push({id:neighbor, count:Number(count), firms:firms.slice().sort()});
  }
  for (const group of processes.values()) {
    if (group.neighbors.some(n => !processes.has(n.id))) throw Error('查询结果缺少相邻工序。');
  }
  const current = get('process').value;
  records = processes;
  get('process').replaceChildren(...Array.from(records.values(),p => new Option(p.name,p.id)));
  get('process').value = records.has(current) ? current : records.has('N25') ? 'N25' : records.keys().next().value;
  draw();
}
const processOrder=['N7','N0','N117','N118','N25','N35','N46','N16','N57','N69','N78'];
const palette=['#eff2ea','#dbebde','#bbd8c5','#83b49b','#4b8b71','#245d4c'];
function item(parent,tag,value){
  const n=document.createElement(tag);n.textContent=value;parent.append(n);return n;
}
function draw(peerId){
  const ids=[...new Set([...processOrder,...records.keys()])].filter(id=>records.has(id));
  const selected=records.get(get('process').value);
  const ordered=[...selected.neighbors].sort((a,b)=>b.count-a.count||a.id.localeCompare(b.id));
  const other=peerId||ordered[0]?.id||ids.find(id=>id!==selected.id);
  const largest=Math.max(1,...ids.flatMap(id=>records.get(id).neighbors.map(n=>n.count)));
  const scale=count=>count?Math.max(1,Math.ceil(5*Math.sqrt(count/largest))):0;
  const key=get('scale-key');key.replaceChildren();key.append('0 ');
  for(const c of palette)item(key,'i','').style.background=c;key.append(' '+largest+' 家');
  const chart=get('chart');chart.replaceChildren();
  const head=chart.createTHead().insertRow();item(head,'th','工序');
  for(const id of ids){const th=item(head,'th','');th.scope='col';if(id===other)th.className='is-col';item(th,'span',records.get(id).name);}
  const body=chart.createTBody();
  for(const rowId of ids){
    const row=records.get(rowId),tr=body.insertRow();if(rowId===selected.id)tr.className='is-row';
    const title=item(tr,'th',row.name);title.scope='row';
    for(const colId of ids){
      const td=tr.insertCell();
      if(colId===rowId){td.textContent='·';td.className='diagonal';continue;}
      const col=records.get(colId),count=row.neighbors.find(n=>n.id===colId)?.count||0;
      const btn=item(td,'button',count||'–'),shade=scale(count);
      btn.style.background=palette[shade];btn.style.color=shade>=4?'#fff':'#234d3e';
      btn.setAttribute('aria-label',row.name+'与'+col.name+'，'+count+' 家共同供应商');
      btn.setAttribute('aria-pressed',String(rowId===selected.id&&colId===other));
      btn.dataset.row=rowId;btn.dataset.col=colId;
      btn.onclick=()=>{get('process').value=rowId;draw(colId);chart.querySelector('button[aria-pressed=true]')?.focus({preventScroll:true});};
    }
  }
  const panel=get('panel');panel.replaceChildren();
  const pair=ordered.find(n=>n.id===other);
  item(panel,'h2',selected.name+(other?' × '+records.get(other).name:''));
  const total=item(panel,'div',String(pair?.count||0));total.className='pair-count';item(total,'small','家共同供应商');
  const list=item(panel,'ul','');list.className='firm-links';
  for(const firm of pair?.firms||[]){
    const link=item(item(list,'li',''),'a',firm),params=new URLSearchParams({company:firm,processes:[selected.id,other].join(',')});
    link.href=(location.protocol==='file:'?'查询图-本地打开.html':'index.html')+'?'+params;
  }
  if(!pair)item(list,'li','快照中没有记录到这两道工序的共同供应商。');
  const rank=item(panel,'div','');rank.className='overlap-rank';item(rank,'h3',selected.name+' · 重叠最多的工序');
  for(const n of ordered.slice(0,5)){
    const btn=item(rank,'button','');btn.setAttribute('aria-pressed',String(n.id===other));item(btn,'span',records.get(n.id).name);item(btn,'b',n.count+' 家');btn.onclick=()=>draw(n.id);
  }
}
async function refresh(file) {
  if(!file)return;
  const button=get('refresh'),status=get('status'),previous=status.textContent;
  button.disabled=true;status.textContent='正在查询 Aura…';
  try {
    if(file.size>65536)throw Error('请选择 Aura 下载的连接文件。');
    const config={};
    for(const line of (await file.text()).split(/\r?\n/)){
      const m=line.trim().match(/^(NEO4J_[A-Z]+)=(.*)$/);if(m)config[m[1]]=m[2].trim().replace(/^["']|["']$/g,'');
    }
    if(!config.NEO4J_URI || new URL(config.NEO4J_URI).hostname!==host || !config.NEO4J_USERNAME || !config.NEO4J_PASSWORD)throw Error('请选择此项目的 Aura 实例连接文件。');
    const db=encodeURIComponent(config.NEO4J_DATABASE||'neo4j');
    const raw=new TextEncoder().encode(config.NEO4J_USERNAME+':'+config.NEO4J_PASSWORD);
    const response=await fetch('https://'+host+'/db/'+db+'/query/v2',{
      method:'POST',credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(30000),
      headers:{'Content-Type':'application/json',Authorization:'Basic '+btoa(String.fromCharCode(...raw))},
      body:JSON.stringify({statement:query,accessMode:'Read'})
    });
    if(!response.ok)throw Error('Aura 请求失败（HTTP '+response.status+'），请检查连接文件及实例状态。');
    const body=await response.json();
    if(body.errors?.length)throw Error('数据库未能执行查询。');
    applyRows(body.data.values);live=true;
    status.textContent='Aura 实时结果 · '+new Date().toLocaleTimeString('zh-CN');
  } catch(e){status.textContent=previous+' · '+(e.message||'连接失败');}
  finally{button.disabled=false;get('credentials').value='';}
}
get('process').onchange=()=>draw();
get('refresh').onclick=()=>get('credentials').click();
get('credentials').onchange=e=>refresh(e.target.files[0]);
get('statement').textContent=query;
(get('bundled-rows')?Promise.resolve(JSON.parse(get('bundled-rows').textContent)):fetch('aura-snapshot.json').then(r=>{if(!r.ok)throw Error();return r.json();})).then(s=>{
  if(live)return;applyRows(s.rows);
  get('status').textContent='公开查询快照 · '+new Date(s.queried_at).toLocaleDateString('zh-CN',{timeZone:'Asia/Shanghai'});
}).catch(()=>{if(!live)get('status').textContent='公开快照读取失败，可从 Aura 实时查询。';});
