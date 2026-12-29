import { useAuth } from './Auth';
import { DeleteProject } from './DeleteProject';
import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle, Database, RefreshCw, Upload } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api, useApi, type Metadata, type Project } from './api';
import { cleanMetadata, Empty, ErrorLine, Heading, MetaFields, useArchive } from './ui';

import { clearTrails, setTrailsEnabled, trailsEnabled } from './trails';

type Health={status:string;engine:string;count:number;duplicates:number[][];thresholds:{medium:number;high:number}};
type Draft={draft_id:string;metadata:Metadata;text:string};
type ImportResult={filename:string;error?:string;draft?:Draft;indexed?:number};
export function Admin(){
  const {dataset}=useArchive();const [refresh,setRefresh]=useState(0);
  const {data:health,error}=useApi<Health>('/admin/health?dataset='+dataset,refresh);
  const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');const [actionError,setActionError]=useState('');
  const [items,setItems]=useState<ImportResult[]>([]);const [active,setActive]=useState(-1);
  const selected=items[active];
  async function stage(files:FileList){
    const form=new FormData();Array.from(files).forEach(f=>form.append('files',f));
    setBusy(true);setMessage('');setActionError('');setActive(-1);
    try{const result=await api<{items:ImportResult[]}>('/admin/import?dataset=institutional',form);setItems(result.items);}
    catch(err){setActionError((err as Error).message);}finally{setBusy(false);}
  }
  async function publish(e:FormEvent){
    e.preventDefault();if(!selected?.draft)return;setBusy(true);setActionError('');
    try{
      const p=await api<Project>('/projects',{dataset:'institutional',draft_id:selected.draft.draft_id,metadata:cleanMetadata(selected.draft.metadata)});
      setItems(items.map((item,i)=>i===active?{...item,indexed:p.id}:item));setActive(-1);setRefresh(v=>v+1);
    }catch(err){setActionError((err as Error).message);}finally{setBusy(false);}
  }
  async function rebuild(){
    setBusy(true);setActionError('');setMessage('');
    try{const r=await api<{indexed:number}>('/admin/reindex?dataset='+dataset,{});setMessage('Rebuilt vectors for '+r.indexed+' projects.');setRefresh(v=>v+1);}
    catch(e){setActionError((e as Error).message);}finally{setBusy(false);}
  }
  return <><Heading label="ARCHIVE OPERATIONS" title="Administration" description="Stage document imports, inspect duplicates, and manage the local retrieval index."/>
    <ErrorLine error={error||actionError}/><div className="workflow-grid"><main>
      <section className="panel form-panel"><h2>Bulk document import</h2><p>Stage up to 60 authorized documents, then review each record before entering it in the institutional archive.</p>
        <label className="file-well"><Upload size={24}/><strong>{busy?'Processing…':'Choose files to stage'}</strong><small>PDF, DOCX, TXT, Markdown</small>
          <input multiple disabled={busy} type="file" accept=".pdf,.docx,.txt,.md,.markdown" onChange={e=>{if(e.target.files?.length)void stage(e.target.files);}}/></label>
        {items.map((item,i)=><div className="import-row" key={item.filename+i}><strong>{item.filename}</strong>{item.error?<span className="error">{item.error}</span>:item.indexed?
          <Link to={'/archive/'+item.indexed}>Indexed ↗</Link>:<button className="secondary" onClick={()=>setActive(i)}>Review extracted data</button>}</div>)}</section>
      {selected?.draft&&<form className="panel form-panel" onSubmit={publish}><h2>{selected.filename}</h2><details><summary>Source text</summary><pre className="document-preview">{selected.draft.text}</pre></details>
        <MetaFields value={selected.draft.metadata} onChange={metadata=>setItems(items.map((item,i)=>i===active&&item.draft?{...item,draft:{...item.draft,metadata}}:item))}/>
        <button disabled={busy} className="primary">Index reviewed record</button></form>}
    <ManageProjects onChanged={()=>setRefresh(v=>v+1)}/></main><aside><section className="panel side-section"><h2>System health</h2>
      {health?<dl><dt>API status</dt><dd><CheckCircle size={15}/> {health.status}</dd><dt>Retrieval model</dt><dd>{health.engine}</dd><dt>Projects in selected archive</dt><dd>{health.count}</dd></dl>:<Empty>Checking system health…</Empty>}
      <button className="secondary" disabled={busy} onClick={()=>void rebuild()}><RefreshCw size={16}/> Rebuild vector index</button><p role="status">{message}</p>
    </section><section className="panel side-section"><h2>Exact title collisions</h2>
      {health?.duplicates.length?health.duplicates.map(group=><p key={group.join('-')}>{group.map(id=><Link className="inline-link" to={'/archive/'+id} key={id}>Review project {id}</Link>)}</p>):<Empty>No duplicate titles detected.</Empty>}
    </section></aside></div></>;
}
function ManageProjects({onChanged}:{onChanged:()=>void}){
  const {dataset}=useArchive();
  const [q,setQ]=useState(''),[offset,setOffset]=useState(0),[refresh,setRefresh]=useState(0),[message,setMessage]=useState('');
  const {data,error}=useApi<{items:Project[];total:number}>('/projects?'+new URLSearchParams({dataset,q,offset:String(offset),limit:'10'}),refresh);
  useEffect(()=>{setOffset(0);setMessage('');},[dataset]);
  return <section className="panel form-panel"><h2>Manage archived projects</h2>
    <p>Search and permanently remove individual records from the {dataset==='institutional'?'institutional archive':'synthetic demo archive'}.</p>
    <label>Find project<input type="search" placeholder="Search by title, topic or branch" value={q} onChange={e=>{setQ(e.target.value);setOffset(0);setMessage('');}}/></label>
    <ErrorLine error={error}/><p role="status">{message}</p>
    {data&&<small>{data.total} matching projects</small>}
    {data?.items.map(p=><div className="import-row" key={p.id}><div><Link to={'/archive/'+p.id}>{p.title}</Link><small>{p.department} · {p.subject||p.category}</small></div><DeleteProject project={p} onDeleted={()=>{setMessage('Deleted '+p.title+'.');if(data.items.length===1&&offset>0)setOffset(v=>Math.max(0,v-10));setRefresh(v=>v+1);onChanged();}}/></div>)}
    {data&&!data.items.length&&<Empty>No matching projects.</Empty>}
    {data&&data.total>10&&<div className="toolbar"><button className="secondary" disabled={offset===0} onClick={()=>setOffset(v=>Math.max(0,v-10))}>Previous</button><button className="secondary" disabled={offset+10>=data.total} onClick={()=>setOffset(v=>v+10)}>Next</button></div>}
  </section>;
}

export function Settings(){
  const {user}=useAuth();
  const {dataset,setDataset}=useArchive();
  const {data,error}=useApi<Health>('/admin/health?dataset='+dataset);
  const [saveSearches,setSaveSearches]=useState(()=>trailsEnabled(user.username));const [trailsMessage,setTrailsMessage]=useState('');
  const [medium,setMedium]=useState('.35');const [high,setHigh]=useState('.65');
  const [actionError,setActionError]=useState('');const [message,setMessage]=useState('');
  useEffect(()=>{if(data){setMedium(String(data.thresholds.medium));setHigh(String(data.thresholds.high));}},[data]);
  async function save(e:FormEvent){
    e.preventDefault();setActionError('');setMessage('');
    try{await api('/settings/thresholds',{medium:Number(medium),high:Number(high)},'PUT');setMessage('Thresholds saved.');}
    catch(err){setActionError((err as Error).message);}
  }
  return <><Heading label="LOCAL PREFERENCES" title="Settings" description="Choose the active archive and adjust provisional overlap thresholds."/>
    <ErrorLine error={error||actionError}/><div className="workflow-grid">
      <form className="panel form-panel" onSubmit={save}><h2>Overlap review thresholds</h2><p>These vector cosine thresholds are provisional. Changes apply to new analyses.</p>
        <div className="form-grid"><label>Some conceptual overlap<input type="number" min="0" max="1" step=".01" required value={medium} onChange={e=>setMedium(e.target.value)}/></label>
        <label>Substantial overlap<input type="number" min="0" max="1" step=".01" required value={high} onChange={e=>setHigh(e.target.value)}/></label></div>
        <button className="primary">Save thresholds</button><p role="status">{message}</p></form>
      <section className="panel side-section align-start"><h2><Database size={17}/> Archive</h2><label>Active dataset
        <select value={dataset} onChange={e=>setDataset(e.target.value==='demo'?'demo':'institutional')}><option value="demo">Synthetic demonstration</option><option value="institutional">Institutional archive</option></select></label>
        <dl><dt>Active retrieval model</dt><dd>{data?.engine??'Checking model…'}</dd></dl>
        <h2>Search privacy</h2><label className="check-row"><input type="checkbox" checked={saveSearches} onChange={e=>{setTrailsEnabled(user.username,e.target.checked);setSaveSearches(e.target.checked);}}/> Remember recent searches in this browser</label>
        <button className="secondary" onClick={()=>{clearTrails(user.username);setTrailsMessage('Recent searches cleared.');}}>Clear recent searches</button><p role="status">{trailsMessage}</p>
      </section>
    </div></>;
}
