import {DocumentCheck} from "./DocumentCheck";
import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, ArrowUpRight, FileUp, GitBranch, Save } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, emptyMetadata, useApi, type Detail, type Graph, type History, type Hit, type Proposal, type Report, type Roadmap, type SearchResult } from './api';
import { Empty, ErrorLine, Heading, Source, useArchive } from './ui';

const proposalFields:[keyof Omit<Proposal,'previous'>,string][]=[['title','Proposal title'],['problem','Problem statement'],['abstract','Abstract'],
  ['objectives','Objectives'],['methodology','Methodology'],['technologies','Technologies, separated by commas'],['outcomes','Expected outcomes']];
const initial:Proposal={title:'',problem:'',abstract:'',objectives:'',methodology:'',technologies:[],outcomes:''};

export function Similarity(){
  const {dataset}=useArchive();const [params,setParams]=useSearchParams();const active=params.get('report');
  const {data:report,error:reportError}=useApi<Report>(active?'/similarity/reports/'+active:null);
  const [proposal,setProposal]=useState<Proposal>(initial);const [editing,setEditing]=useState(false);
  const [refresh,setRefresh]=useState(0);const {data:history}=useApi<History[]>('/similarity/history?dataset='+dataset,refresh);
  const [busy,setBusy]=useState(false);const [error,setError]=useState('');
  const [radar,setRadar]=useState<Hit[]>([]);
  useEffect(()=>{
    const controller=new AbortController();
    const text=[proposal.title,proposal.problem,proposal.abstract,proposal.objectives,proposal.methodology].join(' ').trim();
    if(text.length<30||(active&&!editing)){setRadar([]);return;}
    const timer=window.setTimeout(()=>{
      api<SearchResult>('/search',{dataset,query:text,limit:3},'POST',controller.signal)
        .then(result=>setRadar(result.results)).catch(()=>{if(!controller.signal.aborted)setRadar([]);});
    },550);
    return ()=>{window.clearTimeout(timer);controller.abort();};
  },[proposal,dataset,active,editing]);
  useEffect(()=>{setEditing(false);setProposal(initial);setError('');},[dataset]);
  async function analyze(e:FormEvent){
    e.preventDefault();setBusy(true);setError('');
    try{
      const result=await api<Report>('/similarity/analyze',{...proposal,technologies:proposal.technologies.map(v=>v.trim()).filter(Boolean),dataset});
      setParams({report:String(result.id)});setEditing(false);setRefresh(v=>v+1);
    }catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  async function extract(file:File){
    const body=new FormData();body.append('file',file);setBusy(true);setError('');
    try{const r=await api<{metadata:Proposal}>('/proposals/extract',body);
      const {title,problem,abstract,objectives,methodology,technologies,outcomes}=r.metadata;
      const extracted={title,problem,abstract,objectives,methodology,technologies,outcomes};
      setProposal({...extracted,previous:proposal.previous});}
    catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  return <><Heading label="PROPOSAL REVIEW" title="Similarity Lab" description="Check a draft idea for conceptual overlap using evidence from the selected archive."
      action={active?<button className="secondary" onClick={()=>{setParams({});setProposal(initial);setEditing(false);}}>New analysis</button>:undefined}/>
    {!active&&<DocumentCheck edit={value=>{setProposal(value);document.querySelector(".workflow-grid")?.scrollIntoView({behavior:"smooth"});}}/>}
    <div className="workflow-grid"><main>
      {(!active||editing)&&<form className="panel form-panel" onSubmit={analyze}>
        <header className="section-line"><h2>{editing?'Analyze revised proposal':'Describe your project idea'}</h2>
          <label className="secondary file-button"><FileUp size={16}/> Import proposal<input aria-label="Import proposal" type="file" accept=".pdf,.docx,.txt,.md,.markdown" disabled={busy} onChange={e=>{if(e.target.files?.[0])void extract(e.target.files[0]);}}/></label></header>
        <div className="form-grid">{proposalFields.map(([key,name])=><label className={key==='title'||key==='technologies'?'':'wide'} key={key}>{name}
          {key==='title'||key==='technologies'?<input value={String(proposal[key]??'')} required={key==='title'} onChange={e=>setProposal({...proposal,[key]:key==='technologies'?e.target.value.split(','):e.target.value})}/>:
          <textarea rows={3} value={String(proposal[key]??'')} onChange={e=>setProposal({...proposal,[key]:e.target.value})}/>}</label>)}</div>
        <ErrorLine error={error}/><button className="primary" disabled={busy}>{busy?'Analyzing…':'Analyze conceptual overlap'}<ArrowRight size={17}/></button>
      </form>}
      <ErrorLine error={reportError}/>
      {active&&report?.dataset===dataset&&!editing&&<ReportBody report={report} revise={()=>{setProposal({...report.proposal,previous:report.id});setEditing(true);}}/>}
      {active&&!report&&!reportError&&<Empty>Loading report…</Empty>}
      {active&&report&&report.dataset!==dataset&&<Empty>This report belongs to the other archive. Switch archives to reopen it.</Empty>}
    </main><aside>
      {radar.length>0&&<section className="panel side-section"><h2>Idea Collision Radar</h2><p>Related records as you draft</p>{radar.map(r=><Link className="inline-link" key={r.project.id} to={'/archive/'+r.project.id}>{r.project.title}</Link>)}</section>}
      <section className="panel side-section"><h2>Analysis history</h2>{history?.length?history.map(row=><button className={'history-item '+(String(row.id)===active?'selected':'')} key={row.id}
        onClick={()=>{setEditing(false);setParams({report:String(row.id)});}}><strong>{row.title}</strong><small>Report {row.id} · {row.matches} matches</small></button>):<Empty>Completed analyses appear here.</Empty>}</section>
    </aside></div>
  </>;
}

function ReportBody({report,revise}:{report:Report;revise:()=>void}){
  const {data:previous}=useApi<Report>(report.previous?'/similarity/reports/'+report.previous:null);
  const feedback=useApi<{id:number;status:string;comment:string}[]>('/faculty/reviews?report_id='+report.id);
  return <article>
    {feedback.data?.length?<section className="panel form-panel"><h2>Faculty feedback</h2>
      {feedback.data.map(review=><div key={review.id}><strong>{review.status}</strong><p>{review.comment}</p></div>)}</section>:null}
    <section className="panel form-panel">
      <div className="section-line"><h2>{report.proposal.title}</h2><button className="secondary" onClick={revise}>Analyze a revision</button></div>
      <p>Overlap labels use provisional vector cosine thresholds ({report.thresholds.medium.toFixed(2)} and {report.thresholds.high.toFixed(2)}). Faculty retain final academic judgment.</p>
      {previous&&<details><summary>Compare with previous revision</summary><div className="comparison-pair">{[previous,report].map(r=><div key={r.id}><h3>Report {r.id}</h3>
        {proposalFields.map(([key,label])=><div key={key}><small>{label}</small><p>{String(r.proposal[key]||'—')}</p></div>)}</div>)}</div></details>}
    </section>
    {report.results.length?report.results.map((hit,i)=><details className="panel result" key={hit.project.id} open={i===0||undefined}>
      <summary><strong>{hit.project.title}</strong><span className="report-assessment">{hit.assessment}</span></summary>
      <HitComparison hit={hit} proposal={report.proposal}/></details>):<Empty>No relevant projects were retrieved in this archive.</Empty>}
  </article>;
}

export function HitComparison({hit,proposal}:{hit:Hit;proposal:Proposal}){
  return <>
    <p>Vector cosine {hit.semantic?.toFixed(3)} · {hit.project.department} · {hit.project.year??'Year unspecified'}</p>
    <div className="comparison-pair">{[proposal,hit.project].map((p,i)=><section key={i}>
      <div className="eyebrow">{i?'ARCHIVED PROJECT':'PROPOSED PROJECT'}</div><h3>{p.title}</h3>
      {proposalFields.slice(1).map(([key,label])=><div key={key}><small>{label}</small><p>{Array.isArray(p[key])?(p[key] as string[]).join(', '):p[key]||'—'}</p></div>)}
    </section>)}</div>
    <div className="overlap-lines">
      {([['Shared concepts',hit.concepts],['Shared technology',hit.shared_technology],['Objective terms in common',hit.objectives_shared],
        ['Method terms in common',hit.methods_shared],['Proposal-specific terms for novelty review',hit.proposal_only]] as [string,string[]|undefined][]).map(([label,values])=>
        <p key={label}><strong>{label}</strong> {values?.length?values.map(v=>v.replaceAll('_',' ')).join(', '):'None identified'}</p>)}
    </div>
    <h3>Archived evidence</h3>{hit.evidence.map((source,i)=><Source item={source} key={i}/>)}
    <Link className="text-link" to={'/archive/'+hit.project.id}>Open archived work <ArrowUpRight size={15}/></Link>
  </>;
}

const roadmapFields:[keyof Pick<Roadmap,'limitation'|'proposal'|'requirements'|'expected'|'validation'>,string][]=[
  ['limitation','Identified limitation'],['proposal','Proposed improvement'],['requirements','Technical requirements'],
  ['expected','Expected contribution'],['validation','Validation plan']];
export function Extensions(){
  const {dataset}=useArchive();const [params,setParams]=useSearchParams();
  const id=Number(params.get('project'))||0;
  const {data:graph}=useApi<Graph>('/graph?dataset='+dataset);
  const {data:project,error}=useApi<Detail>(id?'/projects/'+id:null);
  const [refresh,setRefresh]=useState(0);const {data:roadmaps}=useApi<Roadmap[]>('/extensions?dataset='+dataset,refresh);
  const [roadmap,setRoadmap]=useState<Roadmap|null>(null);const [saveError,setSaveError]=useState('');
  const [status,setStatus]=useState('');const [busy,setBusy]=useState(false);
  useEffect(()=>{setRoadmap(null);setStatus('');setSaveError('');},[id]);
  const opportunity=project?.extensions?.[0];
  async function importRoadmap(file:File){
    setSaveError('');setStatus('');
    try{
      if(!project||project.dataset!==dataset)throw Error('Select a source project in the current archive first.');
      if(file.size>65536)throw Error('Roadmap JSON must be under 64 KB.');
      const content=JSON.parse(await file.text());
      if(content.source_title && content.source_title!==project.title)throw Error('This roadmap belongs to '+content.source_title+'. Select that project first.');
      const fields=['name','limitation','proposal','requirements','expected','validation'] as const;
      if(fields.some(key=>typeof content[key]!=='string'||!content[key].trim()))throw Error('Roadmap JSON requires name, limitation, proposal, requirements, expected and validation.');
      setRoadmap({project_id:project.id,name:content.name.slice(0,250),limitation:content.limitation.slice(0,8000),proposal:content.proposal.slice(0,8000),requirements:content.requirements.slice(0,8000),expected:content.expected.slice(0,8000),validation:content.validation.slice(0,8000)});
      setStatus('Roadmap imported. Review and save it below.');
    }catch(e){setSaveError((e as Error).message)}
  }
  async function submit(e:FormEvent){
    e.preventDefault();if(!roadmap)return;setSaveError('');setStatus('');setBusy(true);
    try{const result=await api<Roadmap>(roadmap.id?'/extensions/'+roadmap.id:'/extensions',roadmap,roadmap.id?'PATCH':'POST');
      setRoadmap(result);setRefresh(v=>v+1);setStatus('Roadmap saved.');}
    catch(e){setSaveError((e as Error).message);}finally{setBusy(false);}
  }
  return <><Heading label="RESEARCH CONTINUITY" title="Extension Studio" description="Start with a documented limitation or future-work passage and build a testable follow-up."/>
    <div className="toolbar"><select value={id||''} aria-label="Choose a source project" onChange={e=>setParams(e.target.value?{project:e.target.value}:{})}><option value="">Choose a source project</option>
      {id&&project&&!graph?.nodes.some(n=>n.id===id)&&<option value={id}>{project.title}</option>}
      {graph?.nodes.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select></div><ErrorLine error={error}/>
    <div className="workflow-grid"><main>
    {project&&opportunity?<section className="panel form-panel">
      <div className="tag-row"><span>{opportunity.label}</span><span>{opportunity.category}</span></div><h2>{project.title}</h2>
      <p>{opportunity.contribution}</p><h3>Source passages</h3>{opportunity.evidence.map((source,i)=><Source item={source} key={i}/>)}
      <div className="roadmap-steps">{roadmapFields.map(([key,label],i)=><div key={key}><span>{String(i+1).padStart(2,'0')}</span><div><h3>{label}</h3><p>{opportunity[key]}</p></div></div>)}</div>
      <button className="primary" onClick={()=>{setStatus('');setRoadmap({project_id:project.id,name:'Extension for '+project.title.slice(0,215),
        limitation:opportunity.limitation,proposal:opportunity.proposal,requirements:opportunity.requirements,expected:opportunity.expected,validation:opportunity.validation});}}>Create editable roadmap<ArrowRight size={17}/></button>
    </section>:<Empty>{id&&project?'This project has no limitation or future-work entry.':id?'Loading source project…':'Select a project to view its extension opportunities.'}</Empty>}
    {project&&project.dataset===dataset&&<div className="panel form-panel"><label className="secondary file-button"><FileUp size={16}/> Import roadmap JSON<input aria-label="Import roadmap JSON" type="file" accept=".json,application/json" onChange={e=>{if(e.target.files?.[0])void importRoadmap(e.target.files[0]);e.target.value='';}}/></label>{!roadmap&&<ErrorLine error={saveError}/>}</div>}
    {roadmap&&<form className="panel form-panel" onSubmit={submit}><h2>{roadmap.id?'Edit saved roadmap':'Draft roadmap'}</h2>
      <label>Roadmap name<input value={roadmap.name} required onChange={e=>setRoadmap({...roadmap,name:e.target.value})}/></label>
      {roadmapFields.map(([key,label])=><label key={key}>{label}<textarea value={roadmap[key]} onChange={e=>setRoadmap({...roadmap,[key]:e.target.value})}/></label>)}
      <ErrorLine error={saveError}/><p role="status">{status}</p><button disabled={busy} className="primary"><Save size={16}/> Save roadmap</button></form>}
    </main><aside className="panel side-section align-start"><h2>Saved roadmaps</h2>{roadmaps?.length?roadmaps.map(item=><button className="history-item" key={item.id} onClick={()=>{
      if(item.project_id===id){setRoadmap(item);setStatus('');}else setParams({project:String(item.project_id),roadmap:String(item.id)});
    }}><strong>{item.name}</strong><small>Roadmap {item.id}</small></button>):<Empty>No saved roadmaps.</Empty>}
    {params.get('roadmap')&&roadmaps?.some(i=>String(i.id)===params.get('roadmap'))&&<button className="secondary" onClick={()=>setRoadmap(roadmaps.find(i=>String(i.id)===params.get('roadmap'))??null)}>Edit selected roadmap</button>}
    </aside></div></>;
}

type Review={id:number;status:string;comment:string};
export function Faculty(){
  const {dataset}=useArchive();const [reportId,setReportId]=useState('');const [refresh,setRefresh]=useState(0);
  const {data:history}=useApi<History[]>('/similarity/history?dataset='+dataset);
  const {data:report}=useApi<Report>(reportId?'/similarity/reports/'+reportId:null);
  const {data:reviews}=useApi<Review[]>(reportId?'/faculty/reviews?report_id='+reportId:null,refresh);
  const {data:graph}=useApi<Graph>('/graph?dataset='+dataset);
  const [comment,setComment]=useState('');const [status,setStatus]=useState('Reviewed');
  const [source,setSource]=useState('');const [target,setTarget]=useState('');const [kind,setKind]=useState('EXTENDS');const [evidence,setEvidence]=useState('');
  const [error,setError]=useState('');const [message,setMessage]=useState('');
  useEffect(()=>{setReportId('');setSource('');setTarget('');},[dataset]);
  async function save(e:FormEvent){
    e.preventDefault();setError('');
    try{await api('/faculty/reviews',{report_id:Number(reportId),status,comment});setRefresh(v=>v+1);setComment('');}
    catch(err){setError((err as Error).message);}
  }
  async function confirm(e:FormEvent){
    e.preventDefault();setError('');setMessage('');
    try{await api('/faculty/relationships',{source:Number(source),target:Number(target),kind,evidence});setMessage('Relationship recorded.');setEvidence('');}
    catch(err){setError((err as Error).message);}
  }
  return <><Heading label="LOCAL REVIEW" title="Faculty Workspace" description="Inspect proposal evidence, record a human review, and confirm archive relationships."/>
    <ErrorLine error={error}/><div className="workflow-grid"><main>
    <section className="panel form-panel"><label>Proposal report<select value={reportId} onChange={e=>setReportId(e.target.value)}><option value="">Select a saved analysis</option>
      {history?.map(h=><option key={h.id} value={h.id}>{h.title} · Report {h.id}</option>)}</select></label></section>
    {report&&<><section className="panel form-panel"><h2>{report.proposal.title}</h2><p>{report.proposal.abstract||report.proposal.problem||report.proposal.objectives}</p>
      {report.results.slice(0,5).map(hit=><details key={hit.project.id}><summary>{hit.project.title} · {hit.assessment}</summary><HitComparison hit={hit} proposal={report.proposal}/></details>)}</section>
      <form className="panel form-panel" onSubmit={save}><h2>Record a review</h2><label>Review status<select value={status} onChange={e=>setStatus(e.target.value)}>
        {['Reviewed','Revision recommended','Further evidence requested'].map(x=><option key={x}>{x}</option>)}</select></label>
        <label>Faculty comment<textarea required rows={4} value={comment} onChange={e=>setComment(e.target.value)}/></label><button className="primary">Save review</button>
        {reviews?.map(r=><blockquote key={r.id}><strong>{r.status}</strong><p>{r.comment}</p></blockquote>)}</form></>}
    </main><aside><form className="panel side-section" onSubmit={confirm}><h2>Confirm a relationship</h2>
      {[[source,setSource,'Source project'],[target,setTarget,'Prior or related project']].map(([value,set,label])=><label key={String(label)}>{String(label)}<select required value={String(value)} onChange={e=>(set as (s:string)=>void)(e.target.value)}>
        <option value="">Choose a project</option>{graph?.nodes.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select></label>)}
      <label>Relationship type<select value={kind} onChange={e=>setKind(e.target.value)}><option value="EXTENDS">Extends prior work</option><option value="FACULTY_CONFIRMED">Confirmed relationship</option><option value="SHARES_TECHNOLOGY">Shares technology</option></select></label>
      <label>Supporting evidence<textarea required value={evidence} onChange={e=>setEvidence(e.target.value)}/></label>
      <button className="secondary"><GitBranch size={16}/> Record relationship</button><p role="status">{message}</p>
    </form></aside></div></>;
}
