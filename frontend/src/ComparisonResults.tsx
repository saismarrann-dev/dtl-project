import {useState} from 'react';
import {ArrowUpRight, ChevronDown} from 'lucide-react';
import {Link} from 'react-router-dom';
import type {Hit,Proposal,Report} from './api';
import {Source,Empty} from './ui';
import {SimilaritySpace} from './ResearchSpace';

const fields:[keyof Omit<Proposal,'previous'>,string][]=[
  ['problem','Problem'],['objectives','Objectives'],['methodology','Methodology'],['technologies','Technologies'],['outcomes','Outcomes'],['abstract','Abstract']];
const display=(p:Proposal,key:keyof Omit<Proposal,'previous'>)=>Array.isArray(p[key])?(p[key] as string[]).join(', '):String(p[key]||'Not documented');
function tone(hit:Hit){return hit.assessment?.startsWith('Substantial')?'high':hit.assessment?.startsWith('Some')?'medium':'low'}
function Score({hit}:{hit:Hit}){
  return <div className={'comparison-score '+tone(hit)}><strong>{hit.semantic==null?'—':hit.semantic.toFixed(3)}</strong><div className="score-track"><span style={{width:Math.max(0,Math.min(1,hit.semantic??0))*100+'%'}}/></div><small>{hit.assessment||'Conceptual match'}</small></div>
}
export function HitComparison({hit,proposal}:{hit:Hit;proposal:Proposal}){
  return <div className="match-detail">
    <div className="match-summary"><div><h3>{hit.project.title}</h3><p>{hit.project.department} · Sem {hit.project.semester??'—'} · {hit.project.subject} · {hit.project.year??'—'}</p></div><Score hit={hit}/></div>
    <div className="match-insights">{([
      ['Shared technology',hit.shared_technology],['Shared method terms',hit.methods_shared],['Shared objective terms',hit.objectives_shared],['Proposal-only terms',hit.proposal_only],['Archive-only terms',hit.archive_only]
    ] as [string,string[]|undefined][]).map(([label,values])=><section key={label}><h4>{label}</h4><div className="match-chips">{values?.length?values.slice(0,12).map(v=><span key={v}>{v.replaceAll('_',' ')}</span>):<small>None identified</small>}</div></section>)}</div>
    <p className="match-note">Term matches are literal indicators, not verified novelty. Inspect the actual differences below.</p>
    <div className="match-table"><div className="match-row match-head"><span>Field</span><strong>Your proposal</strong><strong>Archived project</strong></div>
      {fields.map(([key,label])=><div className="match-row" key={key}><strong>{label}</strong><p>{display(proposal,key)}</p><p>{display(hit.project,key)}</p></div>)}
    </div>
    <details className="match-evidence"><summary>View original archive evidence <ChevronDown size={15}/></summary>{hit.evidence.map((source,i)=><Source item={source} key={i}/>)}</details>
    <Link className="text-link" to={'/archive/'+hit.project.id}>Open archived project <ArrowUpRight size={15}/></Link>
  </div>
}
export function ComparisonResults({report}:{report:Report}){
  const groups=new Map<string,Hit[]>();
  for(const hit of report.results){const key=report.dataset==='demo'?hit.project.title.split(' — ')[0]:hit.project.title+' #'+hit.project.id;groups.set(key,[...(groups.get(key)||[]),hit]);}
  const [selected,setSelected]=useState<number|null>(null);
  const [expanded,setExpanded]=useState<string[]>([]);
  const current=report.results.find(h=>h.project.id===selected)||report.results[0];
  if(!current)return <Empty>No relevant projects were retrieved in this archive.</Empty>;
  const max=report.results.reduce((a,b)=>(b.semantic??-1)>(a.semantic??-1)?b:a);
  return <div className="comparison-results">
    <div className="comparison-kpis"><section><small>Retrieved matches</small><strong>{report.results.length}</strong></section><section><small>Distinct {report.dataset==='demo'?'project families':'projects'}</small><strong>{groups.size}</strong></section><section><small>Highest cosine</small><strong>{max.semantic?.toFixed(3)??'—'}</strong></section></div>
    <p className="match-note">Cosine measures conceptual relatedness (−1 to 1), not a plagiarism percentage. Ranked by combined keyword and semantic relevance; related demo variants are grouped, not hidden.</p>
    <SimilaritySpace hits={report.results} proposal={report.proposal} selected={current.project.id} onSelect={id=>{setSelected(id);const group=[...groups].find(([,matches])=>matches.some(h=>h.project.id===id));if(group)setExpanded(v=>v.includes(group[0])?v:[...v,group[0]])}}/>
    <div className="match-layout"><div className="match-list"><h3>Choose a match</h3>{[...groups.entries()].map(([name,hits])=><section className="match-family" key={name}>
      <button type="button" className={'match-option '+(current.project.id===hits[0].project.id?'active':'')} onClick={()=>setSelected(hits[0].project.id)}><span>{hits[0].project.title}</span><Score hit={hits[0]}/></button>
      {hits.length>1&&<><button className="match-variants" onClick={()=>setExpanded(v=>v.includes(name)?v.filter(x=>x!==name):[...v,name])}>{expanded.includes(name)?'Hide': 'Show'} {hits.length-1} related variants <ChevronDown size={14}/></button>
      {expanded.includes(name)&&hits.slice(1).map(hit=><button type="button" key={hit.project.id} className={'match-option variant '+(current.project.id===hit.project.id?'active':'')} onClick={()=>setSelected(hit.project.id)}><span>{hit.project.title}</span><Score hit={hit}/></button>)}</>}
    </section>)}</div><div className="match-pane"><HitComparison hit={current} proposal={report.proposal}/></div></div>
  </div>
}
