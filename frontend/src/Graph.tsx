import { useEffect, useMemo, useRef, useState } from 'react';
import { Focus, Maximize, Minus, Plus, RotateCcw } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Graph, Node } from './api';
import { COLORS, Empty } from './ui';
import { drawNodes } from './webgl';

const EDGE_NAMES:Record<string,string>={SEMANTICALLY_SIMILAR:'Semantic similarity',CROSS_DEPARTMENT_RELATED:'Cross-department',
  SHARES_RESEARCH_THEME:'Shared theme',EXTENDS:'Confirmed extension',SHARES_TECHNOLOGY:'Shared technology',FACULTY_CONFIRMED:'Faculty confirmed'};
const defaultCamera={yaw:-.35,pitch:.37,scale:1,x:0,y:0};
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
  const holder=useRef<HTMLDivElement>(null);
  const canvas=useRef<HTMLCanvasElement>(null);
  const glCanvas=useRef<HTMLCanvasElement>(null);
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
  const selectedNode=graph.nodes.find(n=>n.id===selected);
  const allowed=new Set([selected]);
  if(focus)graph.edges.forEach(e=>{
    if(e.source===selected)allowed.add(e.target);
    if(e.target===selected)allowed.add(e.source);
  });
  const position=useMemo(()=>new Map(scene(graph.nodes,graph.edges,landscape).map((p,i)=>[graph.nodes[i].id,p])),[graph,landscape]);
  useEffect(()=>{
    if(!holder.current)return;
    const observer=new ResizeObserver(([entry])=>setWidth(Math.round(entry.contentRect.width)));
    observer.observe(holder.current);
    return ()=>observer.disconnect();
  },[]);
  const height=compact?334:490;
  useEffect(()=>{
    const element=canvas.current;
    if(!element||!width)return;
    const ratio=Math.min(window.devicePixelRatio||1,2);
    element.width=width*ratio; element.height=height*ratio;
    const ctx=element.getContext('2d');
    if(!ctx)return;
    ctx.scale(ratio,ratio);
    ctx.clearRect(0,0,width,height);
    const cx=width/2, cy=height/2;
    ctx.strokeStyle='#24374365';ctx.lineWidth=1;
    for(let x=cx%29;x<width;x+=29){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,height);ctx.stroke();}
    for(let y=cy%29;y<height;y+=29){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(width,y);ctx.stroke();}
    [55,107,157].forEach(r=>{ctx.beginPath();ctx.ellipse(cx,cy,r*1.65,r,0,0,Math.PI*2);ctx.stroke();});
    const {yaw,pitch,scale,x:panX,y:panY}=camera;
    const unit=Math.min(width/2.45,height/2.13)*scale;
    const lookup=new Map<number,View>();
    graph.nodes.forEach(node=>{
      if((dept&&node.department!==dept)||(year&&node.year&&node.year>year)||(focus&&!allowed.has(node.id))||
         (cluster&&String(node.cluster)!==cluster))return;
      const [a,b,c]=position.get(node.id)!;
      const x=flat?a:a*Math.cos(yaw)+c*Math.sin(yaw);
      const z=flat?0:c*Math.cos(yaw)-a*Math.sin(yaw);
      const y=flat?b:b*Math.cos(pitch)-z*Math.sin(pitch);
      const depth=flat?0:b*Math.sin(pitch)+z*Math.cos(pitch);
      const lens=flat?1:3.3/(3.3-depth);
      lookup.set(node.id,{node,x:cx+x*unit*lens+panX,y:cy+y*unit*lens+panY,z:depth,
        r:(2+Math.min(node.degree,18)*.17)*lens,color:COLORS[departments.indexOf(node.department)%COLORS.length]});
    });
    if(!landscape)graph.edges.forEach(edge=>{
      const a=lookup.get(edge.source),b=lookup.get(edge.target);
      if(!a||!b||(kind&&kind!==edge.kind))return;
      ctx.strokeStyle=edge.kind==='EXTENDS'?'#e4bb7288':edge.kind==='CROSS_DEPARTMENT_RELATED'?'#78adc43c':'#83e4b03d';
      ctx.lineWidth=edge.kind==='EXTENDS'?1.25:.7;
      ctx.setLineDash(edge.kind==='CROSS_DEPARTMENT_RELATED'?[3,3]:[]);
      ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
    });
    ctx.setLineDash([]);
    const views=[...lookup.values()].sort((a,b)=>a.z-b.z);
    projected.current=views;
    const active=(node:Node)=>!term||[node.title,node.department,node.theme].join(' ').toLowerCase().includes(term.toLowerCase());
    const glAvailable=drawNodes(glCanvas.current,flat?[]:views.map(view=>({...view,alpha:active(view.node)?1:.12})),width,height,ratio);
    views.forEach(({node,x,y,r,color})=>{
      const match=active(node);
      const highlighted=node.id===selected||node.id===hover?.id;
      ctx.globalAlpha=match?1:.12;
      if(!glAvailable||flat){ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();}
      if(node.category!=='Experiential Learning'||highlighted){
        ctx.beginPath();ctx.arc(x,y,r+(highlighted?5:1.2),0,Math.PI*2);ctx.strokeStyle=color;ctx.lineWidth=1;ctx.stroke();
      }
      if(highlighted){
        ctx.font='12px system-ui';ctx.lineWidth=4;ctx.strokeStyle='#0a141c';ctx.strokeText(node.title,x+10,y-8);
        ctx.fillStyle='#f4fff9';ctx.fillText(node.title,x+10,y-8);
      }
      ctx.globalAlpha=1;
    });
  });
  function find(event:React.PointerEvent<HTMLCanvasElement>){
    const bounds=event.currentTarget.getBoundingClientRect();
    const x=event.clientX-bounds.left,y=event.clientY-bounds.top;
    return projected.current.slice().reverse().find(point=>Math.hypot(point.x-x,point.y-y)<point.r+5)?.node;
  }
  function zoom(change:number){setCamera(c=>({...c,scale:Math.max(.4,Math.min(4,c.scale*change))}));}
  if(!graph.nodes.length)return <Empty>There are no indexed projects in this archive.</Empty>;
  const selectedEdges=graph.edges.filter(e=>selected&&[e.source,e.target].includes(selected)).sort((a,b)=>Number(b.verified)-Number(a.verified)||(b.score??0)-(a.score??0)).slice(0,7);
  return <div className={compact?'spatial compact':'spatial'} ref={holder}>
    {!compact&&<div className="graph-filters">
      <input aria-label="Find graph projects" placeholder="Find a project or theme" value={term} onChange={e=>setTerm(e.target.value)}/>
      <select aria-label="Graph department" value={dept} onChange={e=>setDept(e.target.value)}><option value="">All departments</option>{departments.map(d=><option key={d}>{d}</option>)}</select>
      {curriculum?null:landscape?<select aria-label="Semantic cluster" value={cluster} onChange={e=>setCluster(e.target.value)}><option value="">All clusters</option>{[...new Set(graph.nodes.map(n=>n.cluster))].map(c=><option key={c} value={c}>Cluster {c}</option>)}</select>:
      <select aria-label="Relationship" value={kind} onChange={e=>setKind(e.target.value)}><option value="">All connections</option>{Object.entries(EDGE_NAMES).map(([key,name])=><option key={key} value={key}>{name}</option>)}</select>}
      <label className="timeline">Through {year??maximum}<input aria-label="Academic year" type="range" min={minimum} max={maximum} value={year??maximum} onChange={e=>setYear(Number(e.target.value))}/></label>
    </div>}
    <div className="canvas-frame" style={{height}}>
      <div className="canvas-label"><span className="dot"/>{curriculum?'SEMESTER × SUBJECT × YEAR':landscape?'EMBEDDING PROJECTION':'RESEARCH CONSTELLATION'}</div>
      <canvas ref={canvas} tabIndex={0} aria-label="Interactive project graph. Arrow keys rotate. Project selector follows."
        style={{width:'100%',height,touchAction:'none'}} onPointerDown={e=>{drag.current={x:e.clientX,y:e.clientY,dist:0,pan:e.shiftKey||e.button===1};e.currentTarget.setPointerCapture(e.pointerId);}}
        onPointerMove={e=>{
          const d=drag.current;
          if(!d){setHover(find(e)??null);return;}
          const dx=e.clientX-d.x,dy=e.clientY-d.y;
          d.x=e.clientX;d.y=e.clientY;d.dist+=Math.abs(dx)+Math.abs(dy);
          setCamera(c=>d.pan||flat?{...c,x:c.x+dx,y:c.y+dy}:{...c,yaw:c.yaw+dx*.009,pitch:c.pitch+dy*.009});
        }}
        onPointerUp={e=>{if(drag.current&&drag.current.dist<6)setSelected(find(e)?.id??0);drag.current=null;}}
        onPointerCancel={()=>{drag.current=null;}} onPointerLeave={()=>setHover(null)}
        onKeyDown={e=>{
          if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
          e.preventDefault();
          setCamera(c=>({...c,yaw:c.yaw+(e.key==='ArrowRight'?.15:e.key==='ArrowLeft'?-.15:0),pitch:c.pitch+(e.key==='ArrowDown'?.15:e.key==='ArrowUp'?-.15:0)}));
        }}/>
      <canvas className="webgl-overlay" ref={glCanvas} style={{width:'100%',height}} aria-hidden/>
      <div className="canvas-tools"><button title="Zoom in" aria-label="Zoom in" onClick={()=>zoom(1.2)}><Plus size={16}/></button>
        <button title="Zoom out" aria-label="Zoom out" onClick={()=>zoom(.83)}><Minus size={16}/></button>
        <button title="Reset camera" aria-label="Reset camera" onClick={()=>setCamera(defaultCamera)}><RotateCcw size={15}/></button>
        {!compact&&<button title="Fullscreen" aria-label="Fullscreen" onClick={()=>{if(document.fullscreenElement)void document.exitFullscreen();else void holder.current?.requestFullscreen().catch(()=>{});}}><Maximize size={15}/></button>}
        <button className={flat?'selected':''} onClick={()=>setFlat(v=>!v)}>{flat?'3D':'2D'}</button></div>
      {selectedNode&&compact&&<Link className="canvas-selection" to={'/archive/'+selectedNode.id}>{selectedNode.title} ↗</Link>}
    </div>
    <div className="graph-legend">{departments.map((d,i)=><span key={d}><i style={{background:COLORS[i%COLORS.length]}}/>{d}</span>)}</div>
    {!compact&&<div className="graph-selection">
      <select aria-label="Select graph project" value={selected} onChange={e=>{setSelected(Number(e.target.value));setFocus(false);}}>
        <option value={0}>Select a project</option>{graph.nodes.filter(n=>!term||[n.title,n.theme,n.department].join(' ').toLowerCase().includes(term.toLowerCase())).map(n=><option key={n.id} value={n.id}>{n.title}</option>)}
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
