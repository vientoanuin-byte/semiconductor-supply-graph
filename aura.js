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
function mark(parent,tag,attrs,text='') {
  const n=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for (const [k,v] of Object.entries(attrs)) n.setAttribute(k,v);
  n.textContent=text;parent.append(n);return n;
}
function label(parent,x,y,text,size,color) {
  return mark(parent,'text',{x,y,'text-anchor':'middle',fill:color,'font-size':size,'font-weight':600},text);
}
function draw(selected=0) {
  const p=records.get(get('process').value), peers=p.neighbors.slice(0,3);
  const chart=get('chart'), panel=get('panel');
  chart.replaceChildren();panel.replaceChildren();
  const points=[[585,113],[625,265],[540,408]];
  peers.forEach((n,i)=>{
    const [x,y]=points[i], active=i===selected, color=active?'#285b51':'#8ca79d';
    mark(chart,'line',{x1:227,y1:245,x2:x,y2:y,stroke:color,'stroke-width':2+Math.sqrt(n.count)});
    const tx=(227+x)/2,ty=(245+y)/2;
    mark(chart,'rect',{x:tx-23,y:ty-12,width:46,height:23,rx:8,fill:'#fafbf7'});
    label(chart,tx,ty+5,n.count+' 家',14,color);
    const g=mark(chart,'g',{class:'peer',role:'button',tabindex:0,'aria-label':records.get(n.id).name});
    mark(g,'circle',{cx:x,cy:y,r:41,fill:active?'#d9e8db':'#edf1e9',stroke:color,'stroke-width':2});
    label(g,x,y+6,n.count,21,color);
    label(g,x,y+65,records.get(n.id).name,17,'#24433c');
    g.onclick=()=>draw(i);
    g.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();draw(i);}};
  });
  mark(chart,'circle',{cx:227,cy:245,r:66,fill:'#214c46'});
  label(chart,227,250,p.name,Math.min(22,110/p.name.length),'#fff');
  const peer=peers[selected];
  const heading=document.createElement('h2');
  heading.textContent=peer?p.name+' × '+records.get(peer.id).name:p.name;panel.append(heading);
  const summary=document.createElement('p');summary.textContent=peer?'共享供应商 · '+peer.count+' 家':'数据库中暂无共享供应商关系。';panel.append(summary);
  for(const firm of peer?.firms||[]){const item=document.createElement('span');item.className='tag';item.textContent=firm;panel.append(item);}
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
fetch('aura-snapshot.json').then(r=>{if(!r.ok)throw Error();return r.json();}).then(s=>{
  if(live)return;applyRows(s.rows);
  get('status').textContent='公开查询快照 · '+new Date(s.queried_at).toLocaleDateString('zh-CN',{timeZone:'Asia/Shanghai'});
}).catch(()=>{if(!live)get('status').textContent='公开快照读取失败，可从 Aura 实时查询。';});
