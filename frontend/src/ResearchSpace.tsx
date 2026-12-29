import {useEffect,useRef,useState,type PointerEvent as ReactPointerEvent} from 'react';
import {RotateCcw, Rotate3D, Minus, Plus, Maximize2, ArrowRight, ExternalLink} from 'lucide-react';
import {Link} from 'react-router-dom';
import type {Hit,Project,Proposal,Roadmap} from './api';
import './research-space.css';

type Point={id:string; title:string; label:string; note:string; color:string; xyz:[number,number,number]; large?:boolean};
type Edge={a:string;b:string};
const palette=['#b8c6ff','#e4ff79','#ffb9db','#88e8d1','#ffcb92','#c9a9ff'];
const shorten=(text:string,n=80)=>text.length>n?text.slice(0,n-1)+'…':text;
const plain=(text:string)=>text.replaceAll('_',' ');
const projectLabel=(title:string)=>shorten(title.includes(' — ')?title.split(' — ').at(-1)!:title,26);

/** Perspective projection of real XYZ coordinates, with interactive camera orbit and depth-sorted nodes. */
function SpatialScene({points,edges,selected,onSelect,label}:{points:Point[];edges:Edge[];selected:string;onSelect:(id:string)=>void;label:string}){
  const box=useRef<HTMLDivElement>(null);
  const drag=useRef<{x:number;y:number}|null>(null);
  const [size,setSize]=useState({w:640,h:340});
  const [camera,setCamera]=useState({yaw:-.26,pitch:.16,zoom:1});
  const [full,setFull]=useState(false);
  useEffect(()=>{
    const el=box.current;if(!el)return;
    const observer=new ResizeObserver(([entry])=>setSize({w:entry.contentRect.width,h:entry.contentRect.height}));
    observer.observe(el);return()=>observer.disconnect();
  },[]);
  useEffect(()=>{if(!full)return;const esc=(e:KeyboardEvent)=>{if(e.key==='Escape')setFull(false)};window.addEventListener('keydown',esc);return()=>window.removeEventListener('keydown',esc)},[full]);
  const base=Math.min(size.w/2.5,size.h/2.6)*camera.zoom;
  const projected=points.map(p=>{
    const [x,y,z]=p.xyz,cy=Math.cos(camera.yaw),sy=Math.sin(camera.yaw),cp=Math.cos(camera.pitch),sp=Math.sin(camera.pitch);
    const rx=x*cy+z*sy, rz=z*cy-x*sy, ry=y*cp-rz*sp, depth=y*sp+rz*cp;
    const scale=3.8/(3.8-depth);
    return {...p,x:size.w/2+rx*base*scale,y:size.h/2+ry*base*scale,z:depth,scale};
  });
  const map=new Map(projected.map(p=>[p.id,p]));
  function down(e:ReactPointerEvent<HTMLDivElement>){if(e.button!==0|| (e.target as HTMLElement).closest('button'))return;drag.current={x:e.clientX,y:e.clientY};e.currentTarget.setPointerCapture(e.pointerId)}
  function move(e:ReactPointerEvent<HTMLDivElement>){if(!drag.current)return;const dx=e.clientX-drag.current.x,dy=e.clientY-drag.current.y;drag.current={x:e.clientX,y:e.clientY};setCamera(c=>({...c,yaw:c.yaw+dx*.009,pitch:Math.max(-1.25,Math.min(1.25,c.pitch+dy*.009))}))}
  const rotate=(dx:number,dy:number)=>setCamera(c=>({...c,yaw:c.yaw+dx,pitch:Math.max(-1.25,Math.min(1.25,c.pitch+dy))}));
  return <div className={'spatial-shell '+(full?'spatial-full':'')}>
    <div className="spatial-controls"><span><Rotate3D size={16}/> Rotate / select</span><div>
      <button type="button" title="Rotate left" aria-label="Rotate left" onClick={()=>rotate(-.35,0)}>↶</button>
      <button type="button" title="Rotate right" aria-label="Rotate right" onClick={()=>rotate(.35,0)}>↷</button>
      <button type="button" aria-label="Zoom out visualization" onClick={()=>setCamera(c=>({...c,zoom:Math.max(.65,c.zoom-.15)}))}><Minus size={15}/></button>
      <button type="button" aria-label="Zoom in visualization" onClick={()=>setCamera(c=>({...c,zoom:Math.min(1.6,c.zoom+.15)}))}><Plus size={15}/></button>
      <button type="button" aria-label="Reset visualization" onClick={()=>setCamera({yaw:-.26,pitch:.16,zoom:1})}><RotateCcw size={15}/></button>
      <button type="button" aria-label={full?'Exit expanded view':'Expand visualization'} onClick={()=>setFull(x=>!x)}><Maximize2 size={15}/></button>
    </div></div>
    <div ref={box} className={'spatial-scene '+(points.length<=6?'few-nodes':'')} role="group" aria-label={label} onPointerDown={down} onPointerMove={move} onPointerUp={()=>drag.current=null} onPointerCancel={()=>drag.current=null} onLostPointerCapture={()=>drag.current=null}>
      <div className="spatial-floor" aria-hidden="true" style={{transform:`translate(-50%,-50%) perspective(360px) rotateX(58deg) rotateZ(${camera.yaw*57}deg)`}}/>
      {edges.map(({a,b})=>{
        const start=map.get(a),end=map.get(b);if(!start||!end)return null;
        const dx=end.x-start.x,dy=end.y-start.y;
        return <span key={a+'-'+b} className={'spatial-edge '+(selected===a||selected===b?'lit':'')} aria-hidden="true" style={{left:start.x,top:start.y,width:Math.hypot(dx,dy),transform:`rotate(${Math.atan2(dy,dx)}rad)`}}/>;
      })}
      {[...projected].sort((a,b)=>a.z-b.z).map((p,i)=><button type="button" key={p.id} className={'spatial-node '+(p.large?'large ':'')+(p.id===selected?' chosen':'')} aria-label={p.title+' — '+p.note} aria-pressed={p.id===selected} title={p.title+' · '+p.note} style={{left:p.x,top:p.y,zIndex:i+1,'--node-color':p.color,'--node-scale':Math.max(.66,Math.min(1.36,p.scale))} as React.CSSProperties} onClick={()=>onSelect(p.id)}>
        <span className="spatial-sphere"/><span className="spatial-node-tag">{p.label}</span>
      </button>)}
    </div>
  </div>
}

export function SimilaritySpace({hits,proposal,selected,onSelect}:{hits:Hit[];proposal:Proposal;selected:number;onSelect:(id:number)=>void}){
  const [focus,setFocus]=useState(false);
  const visible=focus?hits.filter(h=>h.project.id===selected):hits;
  const points:Point[]=[{id:'proposal',title:proposal.title,label:'Your proposal',note:'Reference • show first match',color:'#e4ff79',xyz:[0,0,0],large:true},...visible.map((h,i)=>{
    const golden=i*2.399963, vertical=visible.length===1?0:1-2*(i+.5)/visible.length, ring=Math.sqrt(1-vertical*vertical);
    const distance=h.semantic==null?1.32:.70+.62*(1-Math.max(-1,Math.min(1,h.semantic)))/2;
    return {id:String(h.project.id),title:h.project.title,label:projectLabel(h.project.title),note:h.semantic==null?'Cosine unavailable':'Cosine '+h.semantic.toFixed(3),color:h.assessment?.startsWith('Substantial')?'#ff9b9d':h.assessment?.startsWith('Some')?'#ffcb92':'#9ebaff',xyz:[distance*Math.cos(golden)*ring,distance*vertical,distance*Math.sin(golden)*ring] as Point['xyz']};
  })];
  const hit=hits.find(h=>h.project.id===selected);
  return <section className="research-visual"><div className="research-visual-head"><div><h3>Similarity in 3D</h3><p>Distance from your proposal represents cosine relatedness. Direction separates matches for inspection.</p></div><button type="button" className="secondary" aria-pressed={focus} onClick={()=>setFocus(v=>!v)}>{focus?'Show all matches':'Focus selected'}</button></div>
    <SpatialScene points={points} edges={points.slice(1).map(p=>({a:'proposal',b:p.id}))} selected={String(selected)} onSelect={id=>{if(id==='proposal'){setFocus(false);onSelect(hits[0].project.id)}else onSelect(Number(id))}} label="3D similarity map"/>
    <div className="research-visual-legend"><span><i style={{background:'#e4ff79'}}/>Your proposal</span><span><i style={{background:'#ff9b9d'}}/>Substantial overlap</span><span><i style={{background:'#ffcb92'}}/>Some overlap</span><span><i style={{background:'#9ebaff'}}/>Other matches</span></div>
    {hit&&<div className="research-inspector"><div><small>Selected match</small><h4>{hit.project.title}</h4><p>{hit.assessment||'Conceptual match'} · {hit.project.department} · {hit.shared_technology?.length??0} shared technologies</p></div><strong>{hit.semantic?.toFixed(3)??'—'}<small>Cosine</small></strong></div>}
    <label>Inspect a match<select value={selected} onChange={e=>onSelect(Number(e.target.value))}>{hits.map(h=><option key={h.project.id} value={h.project.id}>{h.project.title} · {h.semantic?.toFixed(3)??'—'}</option>)}</select></label>
  </section>;
}
const steps:[keyof Pick<Roadmap,'limitation'|'proposal'|'requirements'|'expected'|'validation'>,string][]=[['limitation','Limitation'],['proposal','Improvement'],['requirements','Technical requirements'],['expected','Expected contribution'],['validation','Validation']];
export function ExtensionSpace({project,roadmap,onEdit}:{project:Project;roadmap:Roadmap;onEdit:(key:string)=>void}){
  const [selected,setSelected]=useState('limitation');
  const active=steps.find(([key])=>key===selected);
  const coords:Point['xyz'][]=[[-1.08,.30,.16],[-.64,-.39,-.24],[-.05,.20,.30],[.55,-.35,-.24],[1.09,.24,.12],[.65,.82,-.38]];
  const points:Point[]=[{id:'source',title:project.title,label:'Source project',note:'Archived baseline',color:'#aabaff',xyz:coords[0],large:true},...steps.map(([key,label],i)=>({id:key,title:label,label,note:roadmap[key]?'Drafted':'Not specified',color:palette[i+1],xyz:coords[i+1]}))];
  return <section className="panel form-panel research-visual extension-visual"><div className="research-visual-head"><div><h2>Extension pathway</h2><p>Explore the source and the five parts of your generated research plan. Select a stage to inspect or edit it.</p></div></div>
    <SpatialScene points={points} edges={points.slice(1).map((p,i)=>({a:points[i].id,b:p.id}))} selected={selected} onSelect={setSelected} label="3D extension pathway"/>
    <div className="stage-tabs">{points.map(p=><button type="button" key={p.id} aria-pressed={selected===p.id} onClick={()=>setSelected(p.id)}><i style={{background:p.color}}/>{p.label}</button>)}</div>
    <div className="research-inspector stage-inspector"><div><small>{active?'Roadmap stage':'Original evidence'}</small><h3>{active?.[1]??project.title}</h3><p>{active?roadmap[active[0]]||'Not specified':project.abstract||project.methodology||'No abstract recorded.'}</p></div>{active?<button type="button" className="secondary" onClick={()=>onEdit(active[0])}>Edit stage <ArrowRight size={15}/></button>:<Link className="secondary" to={'/archive/'+project.id}>Open source <ExternalLink size={15}/></Link>}</div>
  </section>;
}
export function ArchiveSpace({projects}:{projects:Project[]}){
  const [selection,setSelection]=useState('');
  const selected=projects.find(p=>String(p.id)===selection)??projects[0];
  const tools=projects.map(p=>new Set(p.technologies.map(t=>t.trim().toLowerCase()).filter(Boolean)));
  const shared=projects.flatMap(p=>p.technologies).filter((t,i,arr)=>arr.findIndex(v=>v.toLowerCase()===t.toLowerCase())===i&&tools.filter(set=>set.has(t.trim().toLowerCase())).length>1);
  const coordinates:Point['xyz'][]=[[-.84,-.38,.4],[.84,-.38,.4],[.64,.62,-.48],[-.64,.62,-.48]];
  const points:Point[]=[{id:'tools',title:'Shared technology',label:'Shared tools',note:shared.length+' shared tools',color:'#e4ff79',xyz:[0,0,0],large:true},...projects.map((p,i)=>({id:String(p.id),title:p.title,label:projectLabel(p.title),note:p.technologies.length+' technologies',color:palette[(i+2)%palette.length],xyz:coordinates[i]}))];
  const edges=projects.filter(p=>p.technologies.some(t=>shared.some(v=>v.toLowerCase()===t.toLowerCase()))).map(p=>({a:'tools',b:String(p.id)}));
  return <section className="panel form-panel research-visual"><div className="research-visual-head"><div><h2>Project comparison in 3D</h2><p>Connections show technologies shared by at least two selected projects. Positions are arranged for exploration, not semantic ranking.</p></div></div>
    <SpatialScene points={points} edges={edges} selected={selection==='tools'?'tools':String(selected.id)} onSelect={setSelection} label="3D project comparison"/>
    <div className="stage-tabs">{points.map(p=><button type="button" key={p.id} title={p.title} aria-pressed={p.id===(selection==='tools'?'tools':String(selected.id))} onClick={()=>setSelection(p.id)}><i style={{background:p.color}}/>{p.label}</button>)}</div>
    <div className="research-inspector stage-inspector"><div><small>{selection==='tools'?'Across selected projects':'Selected project'}</small><h3>{selection==='tools'?'Shared technologies':selected.title}</h3><p>{selection==='tools'?shared.map(plain).join(', ')||'No shared technology names recorded.':selected.technologies.map(plain).join(', ')||'No technologies recorded.'}</p>{selection!=='tools'&&<p>{selected.department} · Semester {selected.semester??'—'} · {selected.subject}</p>}</div>{selection!=='tools'&&<Link className="secondary" to={'/archive/'+selected.id}>Open project <ExternalLink size={14}/></Link>}</div>
  </section>;
}
