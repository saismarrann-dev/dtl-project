import {ComparisonResults,HitComparison} from "./ComparisonResults";
import {ExtensionSpace} from './ResearchSpace';
import {DocumentCheck} from "./DocumentCheck";
import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, FileUp, GitBranch, Save, Download, Search } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, useApi, type Detail, type Graph, type Project, type History, type Hit, type Proposal, type Report, type Roadmap, type SearchResult } from './api';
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
    <div className={active&&!editing?"workflow-grid comparison-workflow":"workflow-grid"}><main>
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
    <section className="panel form-panel"><ComparisonResults key={report.id} report={report}/></section>
  </article>;
}

const roadmapFields:[keyof Pick<Roadmap,'limitation'|'proposal'|'requirements'|'expected'|'validation'>,string][]=[
  ['limitation','Identified limitation'],['proposal','Proposed improvement'],['requirements','Technical requirements'],
  ['expected','Expected contribution'],['validation','Validation plan']];
export function Extensions(){
  const {dataset}=useArchive();const [params,setParams]=useSearchParams();
  const id=Number(params.get('project'))||0;
  const {data:project,error}=useApi<Detail>(id?'/extension-source/'+id:null);
  const [query,setQuery]=useState('');const [debounced,setDebounced]=useState('');
  const [refresh,setRefresh]=useState(0);const {data:roadmaps}=useApi<Roadmap[]>('/extensions?dataset='+dataset,refresh);
  const {data:suggestions,error:searchError}=useApi<Project[]>(debounced.trim()?'/projects/suggest?dataset='+dataset+'&q='+encodeURIComponent(debounced):null);
  const [roadmap,setRoadmap]=useState<Roadmap|null>(null);const [saveError,setSaveError]=useState('');
  const [status,setStatus]=useState('');const [busy,setBusy]=useState(false);const [pdfBusy,setPdfBusy]=useState(false);
  const opportunity=project?.dataset===dataset?project.extensions?.[0]:undefined;
  const savedId=params.get('roadmap');
  useEffect(()=>{const timer=setTimeout(()=>setDebounced(query),180);return ()=>clearTimeout(timer)},[query]);
  useEffect(()=>{setQuery('');setDebounced('');setRoadmap(null);setStatus('');setSaveError('');},[dataset,id]);
  useEffect(()=>{
    if(!project||project.dataset!==dataset)return;
    if(savedId){const item=roadmaps?.find(x=>String(x.id)===savedId&&x.project_id===id);if(item)setRoadmap(item);return;}
    if(opportunity)setRoadmap({project_id:project.id,name:'Extension for '+project.title.slice(0,215),
      limitation:opportunity.limitation,proposal:opportunity.proposal,requirements:opportunity.requirements,expected:opportunity.expected,validation:opportunity.validation});
  },[project,opportunity,dataset,savedId,id,roadmaps]);
  async function download(){
    if(!roadmap)return;setPdfBusy(true);setSaveError('');
    try{
      const r=await fetch('/api/extensions/pdf',{method:'POST',headers:{'Content-Type':'application/json','X-Episteme-Request':'1'},body:JSON.stringify(roadmap)});
      if(!r.ok)throw Error('PDF generation failed. Check the roadmap fields and try again.');
      const url=URL.createObjectURL(await r.blob()); const a=document.createElement('a');a.href=url;a.download='extension-roadmap-'+roadmap.project_id+'.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch(e){setSaveError((e as Error).message)}finally{setPdfBusy(false)}
  }
  async function submit(e:FormEvent){
    e.preventDefault();if(!roadmap)return;setSaveError('');setStatus('');setBusy(true);
    try{const result=await api<Roadmap>(roadmap.id?'/extensions/'+roadmap.id:'/extensions',roadmap,roadmap.id?'PATCH':'POST');
      setRoadmap(result);setParams({project:String(result.project_id),roadmap:String(result.id)});setRefresh(v=>v+1);setStatus('Roadmap saved.');}
    catch(e){setSaveError((e as Error).message);}finally{setBusy(false);}
  }
  return <><Heading label="RESEARCH CONTINUITY" title="Extension Studio" description="Start with a documented limitation or future-work passage and build a testable follow-up."/>
    <section className="panel extension-search"><label htmlFor="source-query">Search source projects</label><div className="extension-input"><Search size={19}/><input id="source-query" value={query} placeholder="Type a title, topic or department…" onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&suggestions?.[0])setParams({project:String(suggestions[0].id)})}}/></div>
      {query.trim()&&<div className="extension-results">{searchError?<ErrorLine error={searchError}/>:suggestions&&debounced===query?suggestions.length?suggestions.map(p=><button key={p.id} onClick={()=>setParams({project:String(p.id)})}><strong>{p.title}</strong><small>{p.department} · Semester {p.semester??'—'} · {p.subject}</small></button>):<p>No matching projects.</p>:<p>Searching…</p>}</div>}
      {project?.dataset===dataset&&<p className="selected-source">Source: <strong>{project.title}</strong></p>}
    </section><ErrorLine error={error}/>
    <div className="workflow-grid"><main>
    {project?.dataset===dataset&&opportunity?<section className="panel form-panel">
      <div className="tag-row"><span>{opportunity.label}</span><span>{opportunity.category}</span></div><h2>{project.title}</h2>
      <p>{opportunity.contribution}</p><details><summary>View source passages</summary>{opportunity.evidence.map((source,i)=><Source item={source} key={i}/>)}</details>
      <p>Roadmap automatically drafted from the source evidence. Review the proposed research plan before saving or exporting.</p>
    </section>:<Empty>{id&&project?'This source has insufficient information or belongs to another archive.':id?'Loading source project…':'Search for a project to generate a roadmap.'}</Empty>}
    {roadmap&&project?.dataset===dataset&&roadmap.project_id===id&&<ExtensionSpace key={id} project={project} roadmap={roadmap} onEdit={key=>{const field=document.getElementById('roadmap-field-'+key);field?.scrollIntoView({block:'center'});field?.focus({preventScroll:true})}}/>}
    {roadmap&&project?.dataset===dataset&&roadmap.project_id===id&&<form className="panel form-panel" onSubmit={submit}><div className="section-line"><h2>{roadmap.id?'Edit saved roadmap':'Generated roadmap'}</h2><button type="button" className="secondary" disabled={pdfBusy} onClick={download}><Download size={16}/>{pdfBusy?'Preparing PDF…':'Download PDF'}</button></div>
      <label>Roadmap name<input value={roadmap.name} required maxLength={250} onChange={e=>setRoadmap({...roadmap,name:e.target.value})}/></label>
      <div className="generated-roadmap">{roadmapFields.map(([key,label],i)=><label key={key}><span className="roadmap-index">{i+1}</span><div>{label}<textarea id={'roadmap-field-'+key} rows={4} maxLength={8000} value={roadmap[key]} onChange={e=>setRoadmap({...roadmap,[key]:e.target.value})}/></div></label>)}</div>
      <ErrorLine error={saveError}/><p role="status">{status}</p><button disabled={busy} className="primary"><Save size={16}/> Save roadmap</button></form>}
    </main><aside className="panel side-section align-start"><h2>Saved roadmaps</h2>{roadmaps?.length?roadmaps.map(item=><button className="history-item" key={item.id} onClick={()=>{setParams({project:String(item.project_id),roadmap:String(item.id)});setStatus('');}}><strong>{item.name}</strong><small>Roadmap {item.id}</small></button>):<Empty>No saved roadmaps.</Empty>}</aside></div></>;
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
