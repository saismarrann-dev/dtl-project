import { useEffect, useMemo, useRef, useState } from 'react';
import { Focus, Maximize, Minus, Plus, RotateCcw } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import type { Graph, Node } from './api';
import { COLORS, Empty } from './ui';

const EDGE_NAMES:Record<string,string>={SEMANTICALLY_SIMILAR:'Semantic similarity',CROSS_DEPARTMENT_RELATED:'Cross-department',
  SHARES_RESEARCH_THEME:'Shared theme',EXTENDS:'Confirmed extension',SHARES_TECHNOLOGY:'Shared technology',FACULTY_CONFIRMED:'Faculty confirmed'};
const EDGE_COLORS:Record<string,string>={SEMANTICALLY_SIMILAR:'#7ce6c4',CROSS_DEPARTMENT_RELATED:'#82bde9',SHARES_RESEARCH_THEME:'#bdabf4',EXTENDS:'#f2c46b',SHARES_TECHNOLOGY:'#ff9f91',FACULTY_CONFIRMED:'#f8e9b2'};
const normalized=(value:string)=>value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const matchesTerm=(node:Node,term:string)=>normalized(term).split(' ').every(word=>normalized([node.title,node.department,node.theme,node.subject,node.semester,...node.technologies].join(' ')).includes(word));
const defaultCamera={yaw:-.68,pitch:.48,scale:1,x:0,y:0};
type View={node:Node;x:number;y:number;z:number;r:number;color:string};

function scene(nodes:Node[],edges:Graph['edges'],landscape:boolean){
  const positions=nodes.map(n=>[...n.coordinates]);
  if(landscape||positions.length>600)return positions;
  const ids=new Map(nodes.map((n,i)=>[n.id,i]));
  const connections=edges.map(e=>[ids.get(e.source)!,ids.get(e.target)!]);
  for(let step=0;step<16;step++){
    const forces=positions.map(()=>[0,0,0]);
    for(let i=0;i<positions.length;i++)for(let j=i+1;j<positions.length;j++){
      const diff=positions[i].map((x,k)=>x-positions[j][k]);
      if(!diff.some(x=>Math.abs(x)>0))diff[(i+j)%3]=.025;
      const distance=Math.hypot(...diff);
      const amount=distance<.19?(.19-distance)*.085/distance:0;
      if(amount)diff.forEach((x,k)=>{forces[i][k]+=x*amount;forces[j][k]-=x*amount;});
    }
    connections.forEach(([i,j])=>{
      const diff=positions[i].map((x,k)=>x-positions[j][k]);
      const distance=Math.hypot(...diff);
      if(distance>.12)diff.forEach((x,k)=>{forces[i][k]-=x*.017;forces[j][k]+=x*.017;});
    });
    positions.forEach((p,i)=>p.forEach((v,k)=>p[k]=v+forces[i][k]+(nodes[i].coordinates[k]-v)*.035));
  }
  return positions;
}

export default function GraphView({graph,compact=false,landscape=false,curriculum=false}:{graph:Graph;compact?:boolean;landscape?:boolean;curriculum?:boolean}){
  const navigate=useNavigate();
  const [orbit,setOrbit]=useState(false);
  const holder=useRef<HTMLDivElement>(null);
  const canvas=useRef<HTMLCanvasElement>(null);
  const projected=useRef<View[]>([]);
  const drag=useRef<{x:number;y:number;dist:number;pan:boolean}|null>(null);
  const [camera,setCamera]=useState(defaultCamera);
  const [flat,setFlat]=useState(false);
  const [selected,setSelected]=useState(0);
  const [hover,setHover]=useState<Node|null>(null);
  const [term,setTerm]=useState('');
  const [dept,setDept]=useState('');
  const [year,setYear]=useState<number|undefined>();
  const [kind,setKind]=useState('');
  const [cluster,setCluster]=useState('');
  const [focus,setFocus]=useState(false);
  const [width,setWidth]=useState(800);
  const departments=useMemo(()=>[...new Set(graph.nodes.map(n=>n.department))].sort(),[graph]);
  const years=useMemo(()=>graph.nodes.flatMap(n=>n.year?[n.year]:[]),[graph]);
  const maximum=years.length?Math.max(...years):2026;
  const minimum=years.length?Math.min(...years):maximum;
  const scopedNodes=useMemo(()=>graph.nodes.filter(node=>(!dept||node.department===dept)&&(!year||!node.year||node.year<=year)&&(!cluster||String(node.cluster)===cluster)),[graph,dept,year,cluster]);
  const scopedIds=useMemo(()=>new Set(scopedNodes.map(n=>n.id)),[scopedNodes]);
  const scopedEdges=useMemo(()=>graph.edges.filter(e=>scopedIds.has(e.source)&&scopedIds.has(e.target)),[graph,scopedIds]);
  const kindCounts=useMemo(()=>scopedEdges.reduce<Record<string,number>>((acc,e)=>({...acc,[e.kind]:(acc[e.kind]||0)+1}),{}),[scopedEdges]);
  const typedEdges=useMemo(()=>scopedEdges.filter(e=>!kind||e.kind===kind),[scopedEdges,kind]);
  const endpoints=useMemo(()=>new Set(typedEdges.flatMap(e=>[e.source,e.target])),[typedEdges]);
  const candidates=useMemo(()=>scopedNodes.filter(n=>!kind||endpoints.has(n.id)),[scopedNodes,kind,endpoints]);
  const matches=useMemo(()=>candidates.filter(n=>matchesTerm(n,term)),[candidates,term]);
  const allowed=useMemo(()=>{
    const ids=new Set([selected]);
    if(focus)typedEdges.forEach(e=>{if(e.source===selected)ids.add(e.target);if(e.target===selected)ids.add(e.source)});
    return ids;
  },[focus,selected,typedEdges]);
  const visibleNodes=useMemo(()=>matches.filter(n=>!focus||allowed.has(n.id)),[matches,focus,allowed]);
  const visibleIds=useMemo(()=>new Set(visibleNodes.map(n=>n.id)),[visibleNodes]);
  const visibleEdges=useMemo(()=>typedEdges.filter(e=>visibleIds.has(e.source)&&visibleIds.has(e.target)),[typedEdges,visibleIds]);
  const selectedNode=visibleNodes.find(n=>n.id===selected);
  const position=useMemo(()=>new Map(scene(graph.nodes,graph.edges.filter(e=>!['SHARES_RESEARCH_THEME','SHARES_TECHNOLOGY'].includes(e.kind)),landscape).map((p,i)=>[graph.nodes[i].id,p])),[graph,landscape]);
  useEffect(()=>{if(selected&&!matches.some(n=>n.id===selected)){setSelected(0);setFocus(false);}},[matches,selected]);
  function searchFor(value:string){
    setTerm(value);setFocus(false);setSelected(0);setOrbit(false);setCamera(defaultCamera);
  }
  function locate(node:Node){
    setSelected(node.id);setFocus(false);setOrbit(false);setCamera(defaultCamera);
    canvas.current?.focus({preventScroll:true});
  }
  function clearFilters(){setTerm('');setDept('');setKind('');setYear(undefined);setCluster('');setFocus(false);setSelected(0);setCamera(defaultCamera);}
  useEffect(()=>{
    if(!holder.current)return;
    const observer=new ResizeObserver(([entry])=>setWidth(Math.round(entry.contentRect.width)));
    observer.observe(holder.current);
    return ()=>observer.disconnect();
  },[]);
  const height=compact?334:570;
  useEffect(()=>{
    if(!orbit||flat)return;
    let frame=0,last=0;
    function animate(time:number){if(last)setCamera(c=>({...c,yaw:c.yaw+Math.min(40,time-last)*.00018}));last=time;frame=requestAnimationFrame(animate)}
    frame=requestAnimationFrame(animate);
    return ()=>cancelAnimationFrame(frame);
  },[orbit,flat]);
  useEffect(()=>{
    const element=canvas.current;
    if(!element||!width)return;
    const ratio=Math.min(window.devicePixelRatio||1,2);
    if(element.width!==Math.round(width*ratio))element.width=Math.round(width*ratio);
    if(element.height!==Math.round(height*ratio))element.height=Math.round(height*ratio);
    const ctx=element.getContext('2d');
    if(!ctx)return;
    ctx.setTransform(ratio,0,0,ratio,0,0);
    ctx.clearRect(0,0,width,height);
    const cx=width/2, cy=height/2;
    const background=ctx.createRadialGradient(cx,cy,0,cx,cy,Math.max(width,height)*.72);
    background.addColorStop(0,'#153c45');background.addColorStop(.48,'#0c222f');background.addColorStop(1,'#050c16');
    ctx.fillStyle=background;ctx.fillRect(0,0,width,height);
    for(let i=0;i<150;i++){
      const x=((i*137.507)%1000)/1000*width,y=((i*173.213)%1000)/1000*height;
      ctx.fillStyle=i%11===0?'#a9cbd563':'#67899c32';ctx.fillRect(x,y,i%11===0?1.7:.85,i%11===0?1.7:.85);
    }
    const {yaw,pitch,scale,x:panX,y:panY}=camera;
    // Fit the active perspective before applying the user's zoom and pan.
    const project=(point:number[])=>{
      const [a,b,c]=point;
      const x=flat?a:a*Math.cos(yaw)+c*Math.sin(yaw);
      const z=flat?0:c*Math.cos(yaw)-a*Math.sin(yaw);
      const y=flat?b:b*Math.cos(pitch)-z*Math.sin(pitch);
      const depth=flat?0:b*Math.sin(pitch)+z*Math.cos(pitch);
      const lens=flat?1:2.65/Math.max(.9,2.65-depth);
      return {x:x*lens,y:y*lens,depth,lens};
    };
    let maxX=.35,maxY=.35;
    const projectedNodes=visibleNodes.map(node=>project(position.get(node.id)!));
    const centerX=projectedNodes.length?(Math.min(...projectedNodes.map(p=>p.x))+Math.max(...projectedNodes.map(p=>p.x)))/2:0;
    const centerY=projectedNodes.length?(Math.min(...projectedNodes.map(p=>p.y))+Math.max(...projectedNodes.map(p=>p.y)))/2:0;
    projectedNodes.forEach(p=>{maxX=Math.max(maxX,Math.abs(p.x-centerX));maxY=Math.max(maxY,Math.abs(p.y-centerY));});
    const unit=Math.min(Math.max(30,width/2-32)/maxX,Math.max(30,height/2-55)/maxY)*scale;
    const lookup=new Map<number,View>();
    visibleNodes.forEach(node=>{
      const {x,y,depth,lens}=project(position.get(node.id)!);
      lookup.set(node.id,{node,x:cx+(x-centerX)*unit+panX,y:cy+(y-centerY)*unit+panY,z:depth,
        r:(2.2+Math.min(node.degree,18)*.14)*lens,color:COLORS[departments.indexOf(node.department)%COLORS.length]});
    });
    if(!landscape)visibleEdges.forEach(edge=>{
      const a=lookup.get(edge.source),b=lookup.get(edge.target);
      if(!a||!b||(kind&&kind!==edge.kind))return;
      ctx.strokeStyle=(EDGE_COLORS[edge.kind]||'#83e4b0')+(kind?'ad':edge.verified?'88':'38');
      ctx.lineWidth=kind?1.4:edge.verified?1.2:.55;
      ctx.setLineDash(edge.kind==='CROSS_DEPARTMENT_RELATED'?[3,3]:edge.kind==='SHARES_TECHNOLOGY'?[1,3]:[]);
      ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
    });
    ctx.setLineDash([]);
    const views=[...lookup.values()].sort((a,b)=>a.z-b.z);
    projected.current=views;

    views.forEach(({node,x,y,r,color,z})=>{

      const highlighted=node.id===selected||node.id===hover?.id;
      ctx.globalAlpha=flat?1:Math.max(.35,Math.min(1,.78+z*.22));
      const glow=ctx.createRadialGradient(x,y,0,x,y,r*3.1);
      glow.addColorStop(0,color+'80');glow.addColorStop(1,color+'00');
      ctx.fillStyle=glow;ctx.beginPath();ctx.arc(x,y,r*3.1,0,Math.PI*2);ctx.fill();
      const sphere=ctx.createRadialGradient(x-r*.28,y-r*.35,r*.06,x,y,r);
      sphere.addColorStop(0,'#ffffff');sphere.addColorStop(.32,color);sphere.addColorStop(1,color+'79');
      ctx.fillStyle=sphere;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
      if(node.category!=='Experiential Learning'||highlighted){
        ctx.beginPath();ctx.arc(x,y,r+(highlighted?5:1.2),0,Math.PI*2);ctx.strokeStyle=color;ctx.lineWidth=1;ctx.stroke();
      }
      if(highlighted||visibleNodes.length===1){
        ctx.font='12px system-ui';ctx.lineWidth=4;ctx.strokeStyle='#0a141c';ctx.strokeText(node.title,x+10,y-8);
        ctx.fillStyle='#f4fff9';ctx.fillText(node.title,x+10,y-8);
      }
      ctx.globalAlpha=1;
    });
  });
  function find(event:React.MouseEvent<HTMLCanvasElement>){
    const bounds=event.currentTarget.getBoundingClientRect();
    const x=event.clientX-bounds.left,y=event.clientY-bounds.top;
    return projected.current.slice().reverse().find(point=>Math.hypot(point.x-x,point.y-y)<point.r+5)?.node;
  }
  function zoom(change:number){setCamera(c=>({...c,scale:Math.max(.4,Math.min(4,c.scale*change))}));}
  if(!graph.nodes.length)return <Empty>There are no indexed projects in this archive.</Empty>;
  const selectedEdges=visibleEdges.filter(e=>selected&&[e.source,e.target].includes(selected)).sort((a,b)=>Number(b.verified)-Number(a.verified)||(b.score??0)-(a.score??0)).slice(0,7);
  return <div className={compact?'spatial compact':'spatial'} ref={holder}>
    {!compact&&<div className="graph-filters">
      <input aria-label="Find graph projects" placeholder="Find a project or theme" value={term} onChange={e=>searchFor(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&matches.length){e.preventDefault();locate(matches[0]);}}}/>
      <select aria-label="Graph department" value={dept} onChange={e=>setDept(e.target.value)}><option value="">All departments</option>{departments.map(d=><option key={d}>{d}</option>)}</select>
      {curriculum?null:landscape?<select aria-label="Semantic cluster" value={cluster} onChange={e=>setCluster(e.target.value)}><option value="">All clusters</option>{[...new Set(graph.nodes.map(n=>n.cluster))].map(c=><option key={c} value={c}>Cluster {c}</option>)}</select>:
      <select aria-label="Relationship" value={kind} onChange={e=>{setKind(e.target.value);setFocus(false);setCamera(defaultCamera);}}><option value="">All connections ({scopedEdges.length})</option>{Object.entries(EDGE_NAMES).map(([key,name])=><option key={key} value={key}>{name} ({kindCounts[key]||0})</option>)}</select>}
      <label className="timeline">Through {year??maximum}<input aria-label="Academic year" type="range" min={minimum} max={maximum} value={year??maximum} onChange={e=>setYear(Number(e.target.value))}/></label>
    </div>}
    {!compact&&<div className="graph-result-strip"><strong>{visibleNodes.length} projects{!landscape&&!curriculum?' · '+visibleEdges.length+' connections':''}</strong>
      {kind&&<span style={{color:EDGE_COLORS[kind],background:'#18312e',padding:'3px 8px',borderRadius:6}}>{EDGE_NAMES[kind]}</span>}
      {term.trim()&&<span>{matches.length} search matches</span>}
      {(term||kind||dept||year||cluster||focus)&&<button className="secondary" onClick={clearFilters}>Clear filters</button>}
    </div>}
    {!compact&&term.trim()&&matches.length>0&&<div className="graph-search-matches" aria-label="Matching projects">{matches.slice(0,8).map(node=><button className={node.id===selected?'secondary selected':'secondary'} key={node.id} onClick={()=>locate(node)}>{node.title}</button>)}{matches.length>8&&<small>Refine search or use the project selector for all matches.</small>}</div>}
    <div className="canvas-frame" style={{height}}>
      <div className="canvas-label"><span className="dot"/>{curriculum?'SEMESTER × SUBJECT × YEAR':landscape?'EMBEDDING PROJECTION':'RESEARCH CONSTELLATION'}</div>
      <canvas ref={canvas} tabIndex={0} aria-label="Interactive project graph. Arrow keys rotate. Project selector follows."
        style={{width:'100%',height,touchAction:'none'}} onDoubleClick={e=>{const node=find(e);if(node)navigate('/archive/'+node.id);}} onPointerDown={e=>{setOrbit(false);drag.current={x:e.clientX,y:e.clientY,dist:0,pan:e.shiftKey||e.button===1};e.currentTarget.setPointerCapture(e.pointerId);}}
        onPointerMove={e=>{
          const d=drag.current;
          if(!d){const next=find(e)??null;setHover(previous=>previous?.id===next?.id?previous:next);return;}
          const dx=e.clientX-d.x,dy=e.clientY-d.y;
          d.x=e.clientX;d.y=e.clientY;d.dist+=Math.abs(dx)+Math.abs(dy);
          setCamera(c=>d.pan||flat?{...c,x:c.x+dx,y:c.y+dy}:{...c,yaw:c.yaw+dx*.009,pitch:c.pitch+dy*.009});
        }}
        onPointerUp={e=>{if(drag.current&&drag.current.dist<6){setSelected(find(e)?.id??0);setFocus(false);}drag.current=null;}}
        onPointerCancel={()=>{drag.current=null;}} onPointerLeave={()=>setHover(null)}
        onKeyDown={e=>{
          if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
          e.preventDefault();
          setCamera(c=>({...c,yaw:c.yaw+(e.key==='ArrowRight'?.15:e.key==='ArrowLeft'?-.15:0),pitch:c.pitch+(e.key==='ArrowDown'?.15:e.key==='ArrowUp'?-.15:0)}));
        }}/>
      <div className="canvas-tools"><button title="Toggle automatic orbit" aria-pressed={orbit} disabled={flat} onClick={()=>setOrbit(v=>!v)}>{orbit?'Pause':'Orbit'}</button><button title="Zoom in" aria-label="Zoom in" onClick={()=>zoom(1.2)}><Plus size={16}/></button>
        <button title="Zoom out" aria-label="Zoom out" onClick={()=>zoom(.83)}><Minus size={16}/></button>
        <button title="Reset camera" aria-label="Reset camera" onClick={()=>setCamera(defaultCamera)}><RotateCcw size={15}/></button>
        {!compact&&<button title="Fullscreen" aria-label="Fullscreen" onClick={()=>{if(document.fullscreenElement)void document.exitFullscreen();else void holder.current?.requestFullscreen().catch(()=>{});}}><Maximize size={15}/></button>}
        <button className={flat?'selected':''} onClick={()=>{setOrbit(false);setFlat(v=>!v)}}>{flat?'3D':'2D'}</button></div>
      {!visibleNodes.length&&<div className="graph-empty" role="status">No projects match these filters. {kind==='FACULTY_CONFIRMED'?'Faculty must record a confirmed relationship first.':'Clear filters or search for another project.'}</div>}
      {!compact&&<div className="constellation-guide">{flat?'2D':'3D perspective'} · Drag to {flat?'pan':'orbit'} · Double-click to open project</div>}
      {selectedNode&&compact&&<Link className="canvas-selection" to={'/archive/'+selectedNode.id}>{selectedNode.title} ↗</Link>}
    </div>
    <div className="graph-legend">{departments.map((d,i)=><span key={d}><i style={{background:COLORS[i%COLORS.length]}}/>{d}</span>)}</div>
    {!compact&&<div className="graph-selection">
      <select aria-label="Select graph project" value={selected} onChange={e=>{const node=matches.find(n=>n.id===Number(e.target.value));if(node)locate(node);else {setSelected(0);setFocus(false);}}}>
        <option value={0}>Select a project</option>{matches.map(n=><option key={n.id} value={n.id}>{n.title}</option>)}
      </select>
      {!curriculum&&<button disabled={!selected} className="secondary" onClick={()=>setFocus(v=>!v)}><Focus size={16}/>{focus?'Show all projects':'Isolate neighborhood'}</button>}
      {selectedNode&&curriculum&&<small>{selectedNode.subject} · Semester {selectedNode.semester} · {selectedNode.year??"Year unspecified"}</small>}
      {selectedNode&&<Link className="text-link" to={'/archive/'+selectedNode.id}>Open project ↗</Link>}
    </div>}
    {!compact&&selectedEdges.length>0&&<div className="graph-edges">{selectedEdges.map(e=><div key={e.source+'-'+e.target+e.kind}>
      <strong>{EDGE_NAMES[e.kind]} · {graph.nodes.find(n=>n.id===(e.source===selected?e.target:e.source))?.title}</strong><p>{e.evidence}</p>
    </div>)}</div>}
  </div>;
}
