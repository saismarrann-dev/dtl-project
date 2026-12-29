import type { Graph } from './api';

export const BRANCHES=['CSE','CI','CD','CY','ECE','ETE','Chemical','Civil','Mechanical'];
export const SUBJECTS=['ADLD','DTL','DSA','Main EL','Material Science','Bio-Inspired','Environmental','C PBL','Python PBL','Capstone','Thesis','Research Project','Other'];
export const TOPICS=['Algorithms & Systems','Applied AI','Bio-Inspired Engineering','Built Environment','Circuits & Embedded','Data & Analytics','Human-Centered Design','Materials & Manufacturing','Networks & Signals','Security & Privacy','Sustainability'];
export const SEMESTERS=[1,2,3,4,5,6,7,8];
export type CurriculumScope={subject:string;semester:string};
export const semesterLabel=(value:number)=>value+(value===1?'st':value===2?'nd':value===3?'rd':'th')+' semester';

export function CurriculumFilters({value,onChange,subjects=SUBJECTS}:{value:CurriculumScope;onChange:(value:CurriculumScope)=>void;subjects?:string[]}){
  return <div className="curriculum-controls">
    <label>Subject<select value={value.subject} onChange={e=>onChange({...value,subject:e.target.value})}>
      <option value="">All subjects</option>{subjects.map(subject=><option key={subject}>{subject}</option>)}
    </select></label>
    <div><span className="filter-caption">Semester</span><div className="tab-bar semester-tabs" aria-label="Filter by semester">
      {['',...SEMESTERS.map(String)].map(semester=><button type="button" key={semester} className={value.semester===semester?'active':''}
        aria-pressed={value.semester===semester} aria-label={semester?semesterLabel(Number(semester)):'All semesters'}
        onClick={()=>onChange({...value,semester})}>{semester||'All'}</button>)}
    </div></div>
  </div>;
}

export function filterGraph(graph:Graph, {subject,semester}:CurriculumScope):Graph{
  const nodes=graph.nodes.filter(node=>(!subject||node.subject===subject)&&(!semester||String(node.semester)===semester));
  const ids=new Set(nodes.map(node=>node.id));
  return {nodes,edges:graph.edges.filter(edge=>ids.has(edge.source)&&ids.has(edge.target))};
}
