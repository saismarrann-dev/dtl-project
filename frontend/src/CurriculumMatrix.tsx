import { useMemo, useState } from 'react';
import type { Node } from './api';
import { SEMESTERS, SUBJECTS } from './Curriculum';
import { COLORS, Empty } from './ui';

type Point=[number,number,number];
const faces=[[0,1,2,3],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7],[4,5,6,7]];
const startingAngle=-.55;

export default function CurriculumMatrix({nodes}:{nodes:Node[]}){
  const [angle,setAngle]=useState(startingAngle);
  const {subjects,counts,maximum}=useMemo(()=>{
    const counts=new Map<string,number>();
    const used=new Set<string>();
    for(const node of nodes){
      if(!node.subject||!node.semester)continue;
      used.add(node.subject);
      const key=node.subject+'|'+node.semester;
      counts.set(key,(counts.get(key)??0)+1);
    }
    const subjects=[...new Set([...SUBJECTS,...used])].filter(subject=>used.has(subject));
    return {subjects,counts,maximum:Math.max(1,...counts.values())};
  },[nodes]);
  if(!subjects.length)return <Empty>No projects with both subject and semester in this view.</Empty>;
  const unit=Math.min(46,310/(subjects.length/2+3));
  const project=([x,y,z]:Point)=>{
    const horizontal=x*Math.cos(angle)-z*Math.sin(angle);
    const depth=x*Math.sin(angle)+z*Math.cos(angle);
    return {x:360+unit*horizontal,y:170+unit*(depth*.44-y*.92),depth:depth*.92+y*.44};
  };
  const count=(subject:string,semester:number)=>counts.get(subject+'|'+semester)??0;
  const columns=subjects.flatMap((subject,row)=>SEMESTERS.flatMap((semester,index)=>{
    const x=index-3.5,z=(row-(subjects.length-1)/2)*.85;
    const total=count(subject,semester);
    if(!total)return [];
    const height=total/maximum*2.15;
    const base:Point[]=[[x-.35,0,z-.3],[x+.35,0,z-.3],[x+.35,0,z+.3],[x-.35,0,z+.3]];
    const points=[...base,...base.map(([a,,b]):Point=>[a,height,b])].map(project);
    return faces.map((face,i)=>({points:face.map(q=>points[q]),color:COLORS[row%COLORS.length],
      shade:[.5,.7,.84,.58,.65,1][i], label:subject+' · semester '+semester+' · '+total+' projects',
      depth:face.reduce((sum,q)=>sum+points[q].depth,0)/4,
    }));
  })).sort((a,b)=>a.depth-b.depth);
  return <div className="curriculum-matrix">
    <div className="toolbar"><label>Rotate view <input type="range" min={-3.14} max={3.14} step=".01" value={angle} onChange={e=>setAngle(Number(e.target.value))}/></label>
      <button className="secondary" onClick={()=>setAngle(startingAngle)}>Reset view</button></div>
    <svg viewBox="0 0 720 300" role="img" aria-label="Rotatable 3D columns of project counts by subject and semester">
      {SEMESTERS.map((semester,i)=>{
        const a=project([i-3.5,0,-subjects.length*.43]),b=project([i-3.5,0,subjects.length*.43]);
        return <g key={semester}><line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#59707c" strokeDasharray="3 5"/><text x={b.x} y={b.y+16} fill="#c3d3db" textAnchor="middle" fontSize="11">{semester}</text></g>;
      })}
      {columns.map((face,i)=><polygon key={i} points={face.points.map(point=>point.x+','+point.y).join(' ')}
        fill={face.color} style={{filter:'brightness('+face.shade+')'}} stroke="#12282c" strokeWidth=".55"><title>{face.label}</title></polygon>)}
    </svg>
    <div className="graph-legend">{subjects.map((subject,i)=><span key={subject}><i style={{background:COLORS[i%COLORS.length]}}/>{subject}</span>)}</div>
    <details><summary>View project counts</summary><div className="table-wrapper"><table><thead><tr><th scope="col">Subject</th>{SEMESTERS.map(semester=><th key={semester} scope="col">Sem {semester}</th>)}</tr></thead>
      <tbody>{subjects.map(subject=><tr key={subject}><th scope="row">{subject}</th>{SEMESTERS.map(semester=><td key={semester}>{count(subject,semester)}</td>)}</tr>)}</tbody>
    </table></div></details>
  </div>;
}
