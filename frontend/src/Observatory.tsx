import { lazy, Suspense, useMemo, useState, type ReactNode } from 'react';
import { useApi, type Graph, type Metrics } from './api';
import { CurriculumFilters, filterGraph, SUBJECTS, type CurriculumScope } from './Curriculum';
import CurriculumMatrix from './CurriculumMatrix';
import { COLORS, Empty, ErrorLine, Heading, useArchive } from './ui';

const GraphView=lazy(()=>import('./Graph'));
type Counts=Record<string,number>;
type Groups=Record<string,Counts>;
const labelStyle={fill:'#c3d3db',fontSize:10};

export function Universe(){
  const {dataset}=useArchive();const {data,error}=useApi<Graph>('/graph?dataset='+dataset);
  const {data:options}=useApi<Record<string,(string|number)[]>>('/search/filters?dataset='+dataset);
  const [mode,setMode]=useState('Relationship graph');
  const [curriculum,setCurriculum]=useState<CurriculumScope>({subject:'',semester:''});
  const scope=useMemo(()=>data?filterGraph(data,curriculum):null,[data,curriculum]);
  const plotted=useMemo(()=>{
    if(!scope||mode!=='Curriculum map')return scope;
    const years=scope.nodes.flatMap(node=>node.year?[node.year]:[]);
    const first=years.reduce((low,year)=>Math.min(low,year),Infinity);
    const last=years.reduce((high,year)=>Math.max(high,year),-Infinity);
    const subjects=[...new Set([...SUBJECTS,...scope.nodes.map(node=>node.subject)])].filter(Boolean);
    const nodes=scope.nodes.filter(node=>node.semester&&node.subject).map(node=>({
      ...node, coordinates:[
        ((node.semester!-1)/7*2-1)*.82,
        (.5-subjects.indexOf(node.subject)/Math.max(1,subjects.length-1))*1.48+(node.id%5-2)*.012,
        node.year&&last>first?((node.year-first)/(last-first)*2-1)*.74+(node.id%7-3)*.014:0,
      ] as [number,number,number],
    }));
    return {nodes,edges:[]};
  },[scope,mode]);
  return <><Heading label="SPATIAL DISCOVERY" title="Knowledge Universe" description="Explore research neighborhoods, semantic clusters, and projects across the curriculum."/>
    <CurriculumFilters value={curriculum} onChange={setCurriculum} subjects={options?.subject?.map(String)??SUBJECTS}/>
    <div className="tab-bar">{['Relationship graph','Semantic landscape','Curriculum map'].map(view=><button key={view}
      className={mode===view?'active':''} aria-pressed={mode===view} onClick={()=>setMode(view)}>{view}</button>)}</div>
    {mode==='Semantic landscape'&&<p>Three principal components approximate the relationships between the original project vectors.</p>}
    {mode==='Curriculum map'&&<p>Semester runs left to right, subjects stack vertically, and academic year adds depth. Select a project to inspect its record.</p>}
    <ErrorLine error={error}/>{plotted&&<section className="panel"><Suspense fallback={<Empty>Loading graph…</Empty>}>
      <GraphView key={dataset+mode+curriculum.subject+curriculum.semester} graph={plotted} landscape={mode!=='Relationship graph'} curriculum={mode==='Curriculum map'}/>
    </Suspense></section>}
  </>;
}
function Chart({name,description,children}:{name:string;description?:string;children:ReactNode}){
  return <section className="panel chart"><h2>{name}</h2>{description&&<p>{description}</p>}{children}</section>;
}
function Bars({values,sort=true}:{values:Counts;sort?:boolean}){
  const entries=Object.entries(values).sort(sort?(a,b)=>b[1]-a[1]:(a,b)=>a[0].localeCompare(b[0])).slice(0,14);
  const max=Math.max(1,...entries.map(v=>v[1]));
  return entries.length?<div className="bars">{entries.map(([name,value],i)=><div key={name} title={name+': '+value}>
    <span>{name}</span><i><b style={{width:(value/max*100)+'%',background:COLORS[i%COLORS.length]}}/></i><strong>{value}</strong></div>)}</div>:<Empty>No records in this view.</Empty>;
}
function Legend({keys}:{keys:string[]}){return <div className="graph-legend">{keys.map((key,i)=><span key={key}><i style={{background:COLORS[i%COLORS.length]}}/>{key}</span>)}</div>;}
function Trend({groups,stack=false}:{groups:Groups;stack?:boolean}){
  const years=Object.keys(groups).filter(x=>x!=='Unspecified').sort();
  const keys=[...new Set(years.flatMap(year=>Object.keys(groups[year])))].sort((a,b)=>years.reduce((s,y)=>s+(groups[y][b]??0)-(groups[y][a]??0),0)).slice(0,7);
  if(!years.length||!keys.length)return <Empty>No dated records in this view.</Empty>;
  const max=Math.max(1,...years.map(y=>stack?keys.reduce((s,k)=>s+(groups[y][k]??0),0):Math.max(...keys.map(k=>groups[y][k]??0))));
  const x=(i:number)=>42+i*440/Math.max(1,years.length-1);
  const y=(v:number)=>166-v/max*130;
  return <><svg className="chart-svg" viewBox="0 0 510 205" role="img" aria-label="Counts by academic year">
    {[0,.5,1].map(v=><g key={v}><line x1="40" x2="491" y1={y(v*max)} y2={y(v*max)} stroke="#2b3d4b"/><text x="33" y={y(v*max)+4} textAnchor="end">{Math.round(v*max)}</text></g>)}
    {years.map((year,i)=><text key={year} x={x(i)} y="185" textAnchor="middle">{year}</text>)}
    {keys.map((key,k)=>stack?years.map((year,i)=>{
      const sum=keys.slice(0,k).reduce((s,other)=>s+(groups[year][other]??0),0);
      const value=groups[year][key]??0;
      return <rect key={year+key} x={x(i)-10} y={y(sum+value)} width="20" height={value/max*130} fill={COLORS[k]}><title>{year} · {key}: {value}</title></rect>;
    }):<g key={key}><polyline fill="none" stroke={COLORS[k]} strokeWidth="2" points={years.map((year,i)=>[x(i),y(groups[year][key]??0)].join(',')).join(' ')}/>
      {years.map((year,i)=><circle key={year} cx={x(i)} cy={y(groups[year][key]??0)} r="4" fill={COLORS[k]}><title>{year} · {key}: {groups[year][key]??0}</title></circle>)}</g>)}
  </svg><Legend keys={keys}/></>;
}
function Tiles({values}:{values:Counts}){
  const entries=Object.entries(values).sort((a,b)=>b[1]-a[1]);
  if(!entries.length)return <Empty>No themes in this view.</Empty>;
  const rows=Array.from({length:Math.ceil(entries.length/4)},(_,i)=>entries.slice(i*4,i*4+4));
  return <div className="treemap">{rows.map((row,i)=><div key={i} style={{flex:row.reduce((n,[,v])=>n+v,0)}}>{row.map(([key,count],j)=><div title={key+': '+count} key={key} style={{flex:count,background:COLORS[(i*4+j)%COLORS.length]}}>{key}<strong>{count}</strong></div>)}</div>)}</div>;
}
function Heatmap({values}:{values:Groups}){
  const keys=[...new Set(Object.keys(values).concat(Object.values(values).flatMap(Object.keys)))].sort();
  if(!keys.length)return <Empty>No cross-department links in this view.</Empty>;
  const max=Math.max(1,...Object.values(values).flatMap(Object.values));
  return <div className="table-wrapper chart-matrix"><table><thead><tr><th>Department</th>{keys.map(k=><th key={k} title={k}>{k.split(' ').map(s=>s[0]).join('')}</th>)}</tr></thead>
    <tbody>{keys.map(a=><tr key={a}><th>{a}</th>{keys.map(b=>{const value=values[a]?.[b]??values[b]?.[a]??0;return <td key={b} style={{backgroundColor:'rgba(125,220,179,'+(value/max*.65)+')'}} title={a+' ↔ '+b+': '+value}>{value||'—'}</td>;})}</tr>)}</tbody></table></div>;
}
function Connections({values,chord=false}:{values:Groups;chord?:boolean}){
  const rows=Object.entries(values).flatMap(([a,targets])=>Object.entries(targets).map(([b,v])=>({a,b,v}))).sort((a,b)=>b.v-a.v).slice(0,32);
  if(!rows.length)return <Empty>No connections in this view.</Empty>;
  const left=[...new Set(rows.map(r=>r.a))],right=[...new Set(rows.map(r=>r.b))];
  const union=[...new Set([...left,...right])];
  const point=(key:string,start:boolean)=>{
    const list=start?left:right;
    const angle=union.indexOf(key)/union.length*2*Math.PI-Math.PI/2;
    return chord?[250+Math.cos(angle)*110,140+Math.sin(angle)*110]:[start?140:358,22+list.indexOf(key)*232/Math.max(1,list.length-1)];
  };
  const labels=chord?union.map(key=>({key,start:true})):left.map(key=>({key,start:true})).concat(right.map(key=>({key,start:false})));
  return <svg className="chart-svg" viewBox="0 0 500 280" role="img" aria-label={chord?'Cross-department chord diagram':'Bipartite connection network'}>
    {rows.map(({a,b,v},i)=>{const [x1,y1]=point(a,true),[x2,y2]=point(b,false);
      return <path key={i} d={'M'+x1+','+y1+(chord?' Q250,140 ':' C240,'+y1+' 260,'+y2+' ')+x2+','+y2} fill="none" stroke={COLORS[left.indexOf(a)%COLORS.length]} strokeWidth={1+v/rows[0].v*8} opacity=".55"><title>{a} ↔ {b}: {v}</title></path>;})}
    {labels.map(({key,start})=>{const [x,y]=point(key,start);const rightSide=chord?x>=250:!start;
      return <g key={key+start}><circle cx={x} cy={y} r="4" fill="#ace5c3"/><text x={x+(rightSide?8:-8)} y={y+4} textAnchor={rightSide?'start':'end'} style={labelStyle}>{key}</text></g>;})}
  </svg>;
}
function Sunburst({nodes}:{nodes:Graph['nodes']}){
  const groups:Groups={};
  nodes.forEach(n=>{groups[n.theme]??={};groups[n.theme][n.category]=(groups[n.theme][n.category]??0)+1;});
  const keys=Object.keys(groups);
  if(!keys.length)return <Empty>No topics in this view.</Empty>;
  let angle=0;
  const arcs=keys.flatMap((theme,i)=>{
    const start=angle;
    const children=Object.entries(groups[theme]).map(([cat,count])=>{
      const length=count/nodes.length;const part={label:theme+' / '+cat,count,start:angle,length,i,r:77};angle+=length;return part;
    });
    return [{label:theme,count:children.reduce((n,c)=>n+c.count,0),start,length:angle-start,i,r:50},...children];
  });
  return <><svg className="chart-svg" viewBox="0 0 300 210" role="img" aria-label="Research themes and project categories">
    {arcs.map(a=>{const circumference=2*Math.PI*a.r;return <circle key={a.label} cx="150" cy="105" r={a.r} fill="none" stroke={COLORS[a.i%COLORS.length]}
      opacity={a.r===50?1:.65} strokeWidth={a.r===50?25:20} strokeDasharray={Math.max(.1,a.length*circumference-2)+' '+circumference}
      strokeDashoffset={-a.start*circumference} transform="rotate(-90 150 105)"><title>{a.label}: {a.count}</title></circle>;})}
    <text x="150" y="110" textAnchor="middle">{nodes.length} projects</text></svg><Legend keys={keys}/></>;
}
export function Observatory(){
  const {dataset}=useArchive();
  const {data:graph}=useApi<Graph>('/graph?dataset='+dataset);
  const {data:options}=useApi<Record<string,(string|number)[]>>('/search/filters?dataset='+dataset);
  const initial={department:'',year:'',theme:'',subject:'',semester:''};
  const [filters,setFilters]=useState(initial);
  const params=new URLSearchParams({dataset,...Object.fromEntries(Object.entries(filters).filter(([,v])=>v))});
  const {data:m,error}=useApi<Metrics>('/analytics/overview?'+params);
  const scope=useMemo(()=>{
    const nodes=(graph?filterGraph(graph,filters).nodes:[]).filter(p=>(!filters.department||p.department===filters.department)&&(!filters.year||String(p.year)===filters.year)&&(!filters.theme||p.theme===filters.theme));
    const ids=new Set(nodes.map(n=>n.id));
    return {nodes,edges:(graph?.edges??[]).filter(e=>ids.has(e.source)&&ids.has(e.target))};
  },[graph,filters]);
  const clusterLinks:Groups={};
  const clusters=new Map(scope.nodes.map(p=>[p.id,p.cluster]));
  scope.edges.filter(e=>e.score!==null).forEach(edge=>{
    const a='Cluster '+clusters.get(edge.source),b='Cluster '+clusters.get(edge.target);
    clusterLinks[a]??={}; clusterLinks[a][b]=(clusterLinks[a][b]??0)+1;
  });
  return <><Heading label="ARCHIVE ANALYTICS" title="Research Observatory" description="Track research themes, technologies, and links across the selected archive."/>
    <CurriculumFilters value={filters} onChange={scope=>setFilters({...filters,...scope})} subjects={options?.subject?.map(String)??SUBJECTS}/>
    <div className="toolbar">{(['department','year','theme'] as const).map(key=><label key={key}>{({department:'Department',year:'Academic year',theme:'Research theme'})[key]}
      <select value={filters[key]} onChange={e=>setFilters({...filters,[key]:e.target.value})}><option value="">All</option>{options?.[key]?.map(v=><option key={v}>{v}</option>)}</select></label>)}
      <button className="secondary" onClick={()=>setFilters(initial)}>Reset filters</button></div><ErrorLine error={error}/>
    {m?<div className="chart-grid">
      <div className="wide"><Chart name="3D subject–semester distribution" description="Column height is the project count. Rotate the matrix or use the count table.">
        <CurriculumMatrix nodes={scope.nodes}/>
      </Chart></div>
      <Chart name="Department research distribution"><Bars values={m.departments}/></Chart>
      <Chart name="Projects by academic year"><Bars values={m.years} sort={false}/></Chart>
      <Chart name="Research theme treemap" description="Area represents number of projects."><Tiles values={m.themes}/></Chart>
      <Chart name="Technology adoption trends" description="Seven most-used technologies in this view."><Trend groups={m.technology_years}/></Chart>
      <Chart name="Cross-department similarity heatmap"><Heatmap values={m.connections}/></Chart>
      <Chart name="Research theme evolution" description="Counts for up to seven leading themes."><Trend groups={m.theme_years} stack/></Chart>
      <Chart name="Project similarity distribution" description="Vector cosine ranges for displayed inferred edges."><Bars values={m.scores} sort={false}/></Chart>
      <Chart name="Research cluster network" description="Links aggregated between and within computed communities."><Connections values={clusterLinks}/></Chart>
      <Chart name="Project extension lineage" description="Recorded and verified links within the archive.">
        {m.lineage.length?<div className="lineage">{m.lineage.map((l,i)=><div key={i} title={l.from+' → '+l.to}><span>{l.year??'—'}</span>{l.from} → {l.to}</div>)}</div>:<Empty>No confirmed extensions in this view.</Empty>}
      </Chart>
      <Chart name="Research activity calendar" description="Dates represent additions to this database.">
        {Object.keys(m.activity).length?<div className="calendar-grid">{Object.entries(m.activity).sort().map(([date,count])=><time key={date} dateTime={date} title={date+': '+count+' additions'}>{date}<strong>{count}</strong></time>)}</div>:<Empty>No dated archive activity.</Empty>}
      </Chart>
      <Chart name="Department–technology network" description="Up to 32 highest-count connections."><Connections values={m.department_technologies}/></Chart>
      <Chart name="Institutional knowledge growth" description="Cumulative count by academic year."><Trend groups={Object.fromEntries(Object.entries(m.growth).map(([year,count])=>[year,{'Cumulative projects':count}]))}/></Chart>
      <Chart name="Research topic sunburst" description="The outer ring groups projects by category within each theme."><Sunburst nodes={scope.nodes}/></Chart>
      <Chart name="Cross-department chord diagram" description="Chord thickness represents inferred link count."><Connections values={m.connections} chord/></Chart>
      <div className="wide"><Chart name="3D semantic research landscape" description="A principal-component projection of the archive vectors.">
        <Suspense fallback={<Empty>Loading projection…</Empty>}><GraphView graph={scope} landscape compact/></Suspense>
      </Chart></div>
    </div>:!error&&<Empty>Loading archive metrics…</Empty>}
  </>;
}
