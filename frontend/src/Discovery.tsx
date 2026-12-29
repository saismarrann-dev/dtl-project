import { useAuth } from './Auth';
import { DeleteProject } from './DeleteProject';
import { semesterLabel } from './Curriculum';
import { applyScope, ArchiveFilters, emptyScope, facetKeys, readScope, type Facets, type Scope } from './ArchiveFilters';
import { lazy, Suspense, useEffect, useState, type FormEvent } from 'react';
import { ArrowDownToLine, ArrowLeft, ArrowRight, ArrowUpRight, Bookmark, Boxes, FilePlus2, FileText, GitFork, Layers, Route, UploadCloud } from 'lucide-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, emptyMetadata, useApi, type Detail, type Graph, type Hit, type Metadata, type Metrics, type Project, type SearchResult } from './api';
import { cleanMetadata, Empty, ErrorLine, examples, Heading, MetaFields, RecordLink, SearchBox, Source, useArchive } from './ui';

import { addTrail, trails } from './trails';
import {Prints} from './Prints';
import {ArchiveSpace} from './ResearchSpace';
import ScrollExpand from './bits/ScrollExpand';

const uploadMiB=import.meta.env.VITE_EPISTEME_VERCEL==='1'?4:12;

const GraphView=lazy(()=>import('./Graph'));
export function Overview(){
  const [value,setValue]=useState('');
  const {dataset}=useArchive();
  const navigate=useNavigate();
  const {data:metrics,error}=useApi<Metrics>('/analytics/overview?dataset='+dataset);
  const {data:graph}=useApi<Graph>('/graph?dataset='+dataset);
  function search(query:string){navigate('/archive?view=ranked&q='+encodeURIComponent(query));}
  return <>
    <section className="hero">
      <div className="hero-content"><div className="eyebrow">{dataset==='demo'?'Synthetic demo':'Institutional archive'}</div>
        <h1>Find earlier work.<br/><em>Build on it.</em></h1>
        <p>Search student projects across engineering branches, trace related ideas, and check your proposal against what came before.</p>
        <SearchBox value={value} onChange={setValue} onSubmit={()=>search(value)}/>
        <div className="quick-search">{examples.slice(0,4).map(q=><button key={q} onClick={()=>search(q)}>{q}</button>)}</div>
      </div>
      <Prints interactive/>
    </section>
    <ErrorLine error={error}/>
    <section className="metric-strip" aria-label="Archive totals">
      {[[Layers,metrics?.count,'Archived projects'],[Boxes,metrics&&Object.keys(metrics.departments).length,'Departments'],
      [FileText,metrics&&Object.keys(metrics.years).length,'Academic years'],[GitFork,metrics?.cross_count,'Cross-department links'],
      [Route,metrics?.lineage.length,'Recorded extensions']].map(([Icon,value,label])=>{
        const Glyph=Icon as typeof Layers;
        return <div className="metric" key={String(label)}><Glyph size={15}/><small>{label as string}</small><strong>{typeof value==='number'?value.toLocaleString():'—'}</strong></div>;
      })}
    </section>
    <div className="overview-grid">
      <section className="panel"><header className="panel-head"><div><h2>Knowledge Universe</h2><p>Projects connected by similarity and recorded extensions</p></div><Link className="icon-link" aria-label="Open Knowledge Universe" to="/universe"><ArrowUpRight size={19}/></Link></header>
      {graph?<Suspense fallback={<Empty>Loading graph…</Empty>}><GraphView graph={graph} compact/></Suspense>:<Empty>Loading indexed projects…</Empty>}</section>
      <section className="panel activity"><header className="panel-head"><div><h2>Latest additions</h2><p>{dataset==='demo'?'Synthetic project archive':'Institutional project archive'}</p></div></header>
        {metrics?.recent.length?metrics.recent.map(p=><RecordLink key={p.id} project={p}/>):<Empty>{metrics?'Upload a document to start your institutional archive.':'Loading archive activity…'}</Empty>}
        <Link className="activity-footer text-link" to="/archive">Browse project archive <ArrowRight size={15}/></Link>
      </section>
    </div>
    <section className="panel pipe-overview-link"><div><h2>Explore the retrieval pipeline</h2><p>Watch OCR, text extraction, vector scoring and archive matching work together in Algorithm Lab.</p></div><Link className="primary" to="/pipeline">Open Algorithm Lab <ArrowRight size={16}/></Link></section>
    <section className="archive-feature" aria-label="Explore the collection">
      <ScrollExpand src="/archive-plate.webp" startWidth={72} startHeight={80} startRadius={28} endRadius={22} mediaZoom={1.08}
        scrollDistance={0.46} holdDistance={0.14} useWindowScroll stageHeight={300} alt=""/>
      <div className="archive-feature-copy"><h2>Explore the collection</h2><Link className="primary" to="/archive">Open Project Archive</Link></div>
    </section>
  </>;
}

const filterNames:Record<string,string>={year:'Academic year',technologies:'Technology',supervisor:'Supervisor'};
export function Archive(){
  const {user}=useAuth();
  const {dataset}=useArchive(); const [params,setParams]=useSearchParams();
  const query=params.get('q')??'';
  const [input,setInput]=useState(query);
  const view=params.get('view')==='browse'?'browse':params.get('view')==='ranked'||query.trim()?'ranked':'browse';
  const [savedOnly,setSavedOnly]=useState(false);
  const [offset,setOffset]=useState(0);
  const [comparison,setComparison]=useState<number[]>([]);
  const saved=readCollection(user.username);
  const listingParams=applyScope(new URLSearchParams({dataset,offset:String(offset),q:view==='browse'?query:''}),readScope(params));
  function choose(id:number,checked:boolean){setComparison(old=>checked?[...new Set([...old,id])].slice(0,4):old.filter(x=>x!==id))}
  useEffect(()=>{setComparison([]);setOffset(0);setSavedOnly(false)},[dataset]);
  useEffect(()=>{setOffset(0)},[query,params.toString()]);
  const [filters,setFilters]=useState<Record<string,string>>({});
  Object.entries(filters).forEach(([key,value])=>{if(value)listingParams.set(key,value)});
  const {data:listing,error:listError}=useApi<ArchiveListing>(view==='browse'&&!savedOnly?'/projects?'+listingParams:null);
  const scope=readScope(params);
  const facetParams=applyScope(new URLSearchParams({dataset,limit:'1'}),scope);
  Object.entries(filters).forEach(([key,value])=>{if(value)facetParams.set(key,value)});
  const scopeQuery=facetParams.toString();
  const {data:facetInfo}=useApi<ArchiveListing>(view==='ranked'||savedOnly?'/projects?'+scopeQuery:null);
  function searchFor(q:string){setSavedOnly(false);setOffset(0);setParams(current=>{const next=new URLSearchParams(current);if(q.trim()){next.set('q',q.trim());next.set('view','ranked')}else{next.delete('q');next.set('view','browse')}return next;});}
  const [mode,setMode]=useState('hybrid');
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [data,setData]=useState<SearchResult|null>(null);
  const [preview,setPreview]=useState(false);
  const [enhancing,setEnhancing]=useState(false);
  const [enhanceError,setEnhanceError]=useState('');
  const [enhanced,setEnhanced]=useState(false);
  const [enhanceRequest,setEnhanceRequest]=useState(0);
  const requestBody={query,dataset,filters:{...filters,...readScope(new URLSearchParams(scopeQuery))},mode,limit:24};
  const {data:options}=useApi<Record<string,(number|string)[]>>('/search/filters?dataset='+dataset);
  useEffect(()=>{setInput(query);addTrail(user.username,query,dataset);},[query,dataset,user.username]);
  useEffect(()=>{
    if(view!=='ranked'||savedOnly)return;
    const request=new AbortController();
    setLoading(true);setError('');setData(null);setPreview(false);setEnhanced(false);setEnhanceRequest(0);setEnhanceError('');
    let finished=false;
    if(mode==='hybrid'&&query.trim())api<SearchResult>('/search',{...requestBody,mode:'keyword'},'POST',request.signal)
      .then(result=>{if(!request.signal.aborted&&!finished){setData(result);setPreview(true)}}).catch(()=>{});
    api<SearchResult>('/search',requestBody,'POST',request.signal)
      .then(result=>{if(!request.signal.aborted){finished=true;setPreview(false);setData(result);setLoading(false);}})
      .catch(e=>{if(!request.signal.aborted){setError(e.message);setLoading(false);}});
    return ()=>request.abort();
  },[dataset,filters,mode,query,scopeQuery,view,savedOnly]);
  useEffect(()=>{
    if(!enhanceRequest||view!=='ranked'||savedOnly)return;
    const controller=new AbortController();setEnhancing(true);setEnhanceError('');
    api<SearchResult>('/search',{...requestBody,enhanced:true},'POST',controller.signal)
      .then(result=>{if(!controller.signal.aborted){setData(result);setEnhanced(true);setEnhancing(false)}})
      .catch(e=>{if(!controller.signal.aborted){setEnhanceError(e.message);setEnhancing(false)}});
    return ()=>{controller.abort();setEnhancing(false)};
  },[enhanceRequest,dataset,query,scopeQuery,filters,mode,view,savedOnly]);
  return <><Heading label="REPOSITORY" title="Project Archive" description="Find related prior work, browse indexed records, inspect original evidence and compare projects." action={<Link className="primary" to="/archive/upload"><FilePlus2 size={17}/> {user.role==='student'?'Submit a project':'Upload document'}</Link>}/>
    <SearchBox value={input} onChange={setInput} onSubmit={()=>searchFor(input)}/>
    <div className="quick-search">{examples.map(q=><button key={q} onClick={()=>searchFor(q)}>{q}<ArrowUpRight size={12}/></button>)}{query&&<button onClick={()=>searchFor('')}>Clear search</button>}</div>
    <div className="archive-view-toolbar">
      <div className="tab-bar" aria-label="Archive view">
        <button type="button" className={!savedOnly&&view==='browse'?'active':''} aria-pressed={!savedOnly&&view==='browse'} onClick={()=>{setSavedOnly(false);setParams(p=>{const n=new URLSearchParams(p);n.set('view','browse');return n})}}>Browse records</button>
        <button type="button" className={!savedOnly&&view==='ranked'?'active':''} aria-pressed={!savedOnly&&view==='ranked'} onClick={()=>{setSavedOnly(false);setParams(p=>{const n=new URLSearchParams(p);n.set('view','ranked');return n})}}>Ranked search</button>
        <button type="button" className={savedOnly?'active':''} aria-pressed={savedOnly} onClick={()=>setSavedOnly(v=>!v)}><Bookmark size={15}/> Bookmarks</button>
      </div>
      <Link className={'secondary '+(comparison.length<2?'disabled':'')} aria-disabled={comparison.length<2} to={comparison.length<2?'#':'/compare?ids='+comparison.join(',')}>Compare {comparison.length}/4</Link>
    </div>
    <ArchiveFilters value={scope} counts={view==='browse'&&!savedOnly?listing?.facets:facetInfo?.facets} onChange={next=>{setOffset(0);setParams(current=>applyScope(new URLSearchParams(current),next))}}/>
    <details className="panel archive-advanced"><summary>Advanced filters and search history</summary><div className="archive-advanced-fields">
        {Object.entries(filterNames).map(([key,label])=><label key={key}>{label}
        <select aria-label={label} value={filters[key]??''} onChange={e=>{setOffset(0);setFilters({...filters,[key]:e.target.value})}}><option value="">Any</option>{options?.[key]?.map(o=><option key={o}>{o}</option>)}</select></label>)}
        {view==='ranked'&&!savedOnly&&<label>Retrieval mode<select aria-label="Retrieval mode" value={mode} onChange={e=>setMode(e.target.value)}><option value="hybrid">Hybrid</option><option value="semantic">Semantic</option><option value="keyword">Keyword</option></select></label>}
        <button className="secondary" onClick={()=>{setParams(current=>applyScope(new URLSearchParams(current),emptyScope));setFilters({});setMode('hybrid');setOffset(0)}}>Reset filters</button>
    </div>
        {trails(user.username).filter(t=>t.dataset===dataset).length>0&&<details><summary>Recent searches</summary>{trails(user.username).filter(t=>t.dataset===dataset).slice(0,5).map(t=><button className="history-item" key={t.query} onClick={()=>searchFor(t.query)}>{t.query}</button>)}</details>}
    </details>
    {savedOnly?<Bookmarks ids={saved} dataset={dataset} scope={scope} q={query} filters={filters}/>:view==='browse'?<><p className="archive-result-count" aria-live="polite">{listing?listing.total.toLocaleString()+' matching projects':'Updating archive…'}</p><ErrorLine error={listError}/>{listing?.items.length?<ArchiveTable items={listing.items} comparison={comparison} choose={choose}/>:<Empty>{listing?'No records match this archive view.':'Loading projects…'}</Empty>}{listing&&listing.total>24&&<div className="pagination"><button className="secondary" disabled={offset===0} onClick={()=>setOffset(v=>Math.max(0,v-24))}>Previous</button><span>{offset+1}–{Math.min(offset+24,listing.total)} of {listing.total}</span><button className="secondary" disabled={offset+24>=listing.total} onClick={()=>setOffset(v=>v+24)}>Next</button></div>}</>:<section className="archive-ranked"><div className="section-line"><h2>{preview?'Keyword matches · semantic ranking in progress':loading?'Searching archive…':(data?.results.length??0)+' results shown'}</h2>{data&&<small>{preview||mode==='keyword'?'SQLite FTS5 / BM25':data.engine}</small>}</div>
        <ErrorLine error={error}/>
        {!loading&&!error&&!data?.results.length&&<Empty>No matching projects. Try a broader topic or clear the filters.</Empty>}
        {!loading&&!error&&data?.synthesis.length?<details className="panel evidence-synthesis"><summary>Evidence digest</summary>
        {data.enhanced_available&&<button className="secondary" disabled={enhancing||enhanced} onClick={()=>setEnhanceRequest(v=>v+1)}>{enhancing?'Selecting passages…':enhanced?'AI selection requested':'Refine passages with AI'}</button>}<ErrorLine error={enhanceError}/>{data.synthesis.map((s,i)=><div key={s.id+"-"+i}><small>{s.group} · </small><Link to={'/archive/'+s.id}>{s.project}</Link><Source item={s}/></div>)}</details>:null}
        {(!loading||preview)&&!error&&data?.results.map(hit=><SearchCard key={hit.project.id} hit={hit} checked={comparison.includes(hit.project.id)} disabled={comparison.length>=4&&!comparison.includes(hit.project.id)} onChoose={checked=>choose(hit.project.id,checked)}/>)}
      </section>}</>;
}

function SearchCard({hit,checked,disabled,onChoose}:{hit:Hit;checked:boolean;disabled:boolean;onChoose:(checked:boolean)=>void}){
  const {project:p}=hit;
  return <article className="panel result"><div className="tag-row"><span>{p.department}</span><span>{p.year??'Year unspecified'}</span><span>{p.category}</span>{p.subject&&<span>{p.subject}</span>}{p.semester&&<span>{semesterLabel(p.semester)}</span>}</div>
    <label className="ranked-compare"><input type="checkbox" aria-label={'Compare '+p.title} checked={checked} disabled={disabled} onChange={e=>onChoose(e.target.checked)}/> Compare</label><Link className="result-title" to={'/archive/'+p.id}>{p.title}<ArrowUpRight size={18}/></Link><p>{p.abstract||'No abstract supplied.'}</p>
    <div className="tag-row">{p.technologies.map(t=><span key={t}>{t}</span>)}{p.authors.length>0&&<small>{p.authors.join(', ')}</small>}</div>
    {hit.evidence.length>0&&<details><summary>Why this matched</summary>
      <p>{hit.concepts.length?'Shared terms and normalized concepts · '+hit.concepts.join(', '):'Supporting passages selected from the indexed record.'}</p>
      <small>Retrieval rank score {hit.score?.toFixed(4)}{hit.semantic!=null?' · Vector cosine '+hit.semantic.toFixed(3):' · Keyword ranking'}</small>
      {hit.evidence.map((s,i)=><Source key={i} item={s}/>)}</details>}
  </article>;
}

type ArchiveListing={items:Project[];total:number;facets:Facets};
type Draft={draft_id:string;text:string;filename:string;metadata:Metadata};
function ArchiveTable({items,comparison,choose}:{items:Project[];comparison:number[];choose:(id:number,checked:boolean)=>void}){
  return <section className="panel table-wrapper archive-records"><table><thead><tr><th>Compare</th><th>Project</th><th>Subject</th><th>Semester</th><th>Branch</th><th>Year</th><th>Topic</th></tr></thead><tbody>
    {items.map(p=><tr key={p.id}><td><input type="checkbox" aria-label={'Compare '+p.title} checked={comparison.includes(p.id)} disabled={comparison.length>=4&&!comparison.includes(p.id)} onChange={e=>choose(p.id,e.target.checked)}/></td>
    <td><Link to={'/archive/'+p.id}>{p.title}</Link><small>{p.category}</small></td><td>{p.subject||"—"}</td><td>{p.semester??"—"}</td><td>{p.department}</td><td>{p.year??'—'}</td><td>{p.theme}</td></tr>)}
  </tbody></table></section>;
}

function readCollection(username:string):number[]{try{return JSON.parse(localStorage.getItem('episteme-bookmarks:'+username)??'[]');}catch{return [];}}
function BookmarkRow({id,dataset,scope,q,filters}:{id:number;dataset:string;scope:Scope;q:string;filters:Record<string,string>}){
  const {data}=useApi<Detail>('/projects/'+id);
  const matchesText=data&&q.toLowerCase().split(/\s+/).every(word=>[data.title,data.department,data.theme,data.subject,data.abstract,...data.technologies].join(' ').toLowerCase().includes(word));
  return data?.dataset===dataset&&matchesText&&facetKeys.every(key=>!scope[key]||String(data[key])===scope[key])&&Object.entries(filters).every(([key,value])=>!value||(key==='technologies'?data.technologies.some(t=>t.toLowerCase()===value.toLowerCase()):String(data[key as keyof Detail]).toLowerCase()===value.toLowerCase()))?<RecordLink project={data}/>:null;
}
function Bookmarks({ids,dataset,scope,q,filters}:{ids:number[];dataset:string;scope:Scope;q:string;filters:Record<string,string>}){
  return ids.length?<div className="panel">{ids.map(id=><BookmarkRow key={id} id={id} dataset={dataset} scope={scope} q={q} filters={filters}/>)}</div>:<Empty>No bookmarked projects yet.</Empty>;
}

export function Upload(){
  const {setDataset}=useArchive();const navigate=useNavigate();
  const {user}=useAuth();
  const student=user.role==='student';
  const [draft,setDraft]=useState<Draft|null>(null);const [metadata,setMetadata]=useState(emptyMetadata);
  const [busy,setBusy]=useState(false);const [error,setError]=useState('');
  async function extract(file:File){
    setError('');
    setDraft(null);
    if(file.size>uploadMiB*1024*1024){setError(`Choose a document up to ${uploadMiB} MiB.`);return;}
    setBusy(true);
    const form=new FormData();form.append('file',file);
    try{const result=await api<Draft>('/projects/upload',form);setDraft(result);setMetadata(result.metadata);}
    catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  async function publish(event:FormEvent){
    event.preventDefault();setError('');setBusy(true);
    try{const p=await api<Project>(student?'/submissions':'/projects',{metadata:cleanMetadata(metadata),draft_id:draft?.draft_id,dataset:'institutional'});
      setDataset('institutional');navigate(student?'/submissions':'/archive/'+p.id);}
    catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  return <><Heading label="ARCHIVE INGESTION" title={student?'Submit a project for review':'Index a project document'} description={student?'Upload your report, confirm its branch, semester, subject and topic, and send it for faculty review.':'Upload a document you are authorized to archive, verify its text, and correct the extracted metadata before indexing.'}/>
    <label className="file-well"><UploadCloud size={26}/><strong>{busy?'Processing…':draft?.filename??'Choose a project document'}</strong><small>PDF, DOCX, TXT or Markdown · up to {uploadMiB} MiB</small><input type="file" accept=".pdf,.docx,.txt,.md,.markdown" disabled={busy} onChange={e=>{if(e.target.files?.[0])void extract(e.target.files[0]);}}/></label>
    <ErrorLine error={error}/>
    {draft&&<form onSubmit={publish} className="panel form-panel"><h2>Verify extracted text</h2><details><summary>Preview {draft.filename}</summary><pre className="document-preview">{draft.text}</pre></details>
      <h2>Correct metadata</h2><MetaFields value={metadata} onChange={setMetadata} requireClassification={student}/><button disabled={busy} className="primary">{busy?'Saving…':student?'Submit for review':'Index in institutional archive'} <ArrowRight size={17}/></button></form>}
  </>;
}

const detailFields:[keyof Metadata,string][]=[['abstract','Abstract'],['problem','Problem statement'],['objectives','Objectives'],['methodology','Methodology'],['outcomes','Outcomes'],['limitations','Limitations'],['future_scope','Future scope']];
export function ProjectPage(){
  const {user}=useAuth();
  const {id}=useParams();const navigate=useNavigate();const [refresh,setRefresh]=useState(0);
  const {data,error}=useApi<Detail>('/projects/'+id,refresh);
  const [editing,setEditing]=useState(false);const [metadata,setMetadata]=useState(emptyMetadata);
  const [editError,setEditError]=useState('');const [busy,setBusy]=useState(false);
  const [saved,setSaved]=useState(()=>readCollection(user.username).includes(Number(id)));
  useEffect(()=>{setEditing(false);setSaved(readCollection(user.username).includes(Number(id)));},[id]);
  if(!data)return <><ErrorLine error={error}/>{!error&&<Empty>Loading project…</Empty>}</>;
  const p=data;
  async function saveMetadata(e:FormEvent){
    e.preventDefault();setBusy(true);setEditError('');
    try{await api('/projects/'+id,cleanMetadata(metadata),'PATCH');setRefresh(v=>v+1);setEditing(false);}
    catch(err){setEditError((err as Error).message);}finally{setBusy(false);}
  }
  return <><Link className="text-link back" to="/archive"><ArrowLeft size={16}/> Project archive</Link>
    <Heading label={p.dataset==='demo'?'SYNTHETIC DEMONSTRATION RECORD':'INSTITUTIONAL ARCHIVE'} title={p.title} description={[p.department,p.year,p.category,p.subject,p.semester?semesterLabel(p.semester):null,p.theme].filter(Boolean).join(' · ')}
      action={<button className="secondary" onClick={()=>{const ids=readCollection(user.username);localStorage.setItem('episteme-bookmarks:'+user.username,JSON.stringify(saved?ids.filter(i=>i!==p.id):[...ids,p.id]));setSaved(!saved);}}><Bookmark size={17}/>{saved?'Bookmarked':'Bookmark'}</button>}/>
    <div className="toolbar"><Link className="primary" to={'/extensions?project='+p.id}>Explore extensions <ArrowUpRight size={16}/></Link>
      {p.related.length>0&&<Link className="secondary" to={'/compare?ids='+[p.id,p.related[0].project.id].join(',')}>Compare with related work</Link>}
      {user.role!=='student'&&<button className="secondary" onClick={()=>{setMetadata(p);setEditing(v=>!v);}}>{editing?'Cancel editing':'Edit metadata'}</button>}
      {user.role==='admin'&&<DeleteProject project={p} onDeleted={()=>{localStorage.setItem('episteme-bookmarks:'+user.username,JSON.stringify(readCollection(user.username).filter(i=>i!==p.id)));navigate('/archive');}}/>}</div>
    {editing&&<form className="panel form-panel" onSubmit={saveMetadata}><MetaFields value={metadata} onChange={setMetadata}/><ErrorLine error={editError}/><button className="primary" disabled={busy}>Save and reindex</button></form>}
    <div className="detail-grid"><article className="panel project-copy">{detailFields.map(([key,label])=><section key={key}><h2>{label}</h2><p>{String(p[key]||'No information supplied.')}</p></section>)}</article>
      <aside><section className="panel side-section"><h2>Research fingerprint</h2><dl><dt>Research theme</dt><dd>{p.theme}</dd><dt>Application category</dt><dd>{p.category}</dd><dt>Methodology</dt><dd>{p.methodology||'Unspecified'}</dd><dt>Authors and supervisor</dt><dd>{[...p.authors,p.supervisor].filter(Boolean).join(' · ')||'Unspecified'}</dd></dl><div className="tag-row">{p.technologies.map(t=><span key={t}>{t}</span>)}</div></section>
      <section className="panel side-section"><h2>Source documents</h2>{p.documents.length?p.documents.map(d=><a className="download" href={'/api/documents/'+d.id} key={d.id}><ArrowDownToLine size={16}/>{d.filename}</a>):<Empty>No documents attached.</Empty>}</section>
      <section className="panel"><header className="panel-head"><h2>Related work</h2></header>{p.related.map(r=><RecordLink key={r.project.id} project={r.project}/>)}</section></aside>
    </div></>;
}

export function Compare(){
  const [params,setParams]=useSearchParams(); const {dataset}=useArchive();
  const key=params.get('ids')??'';
  const ids=key.split(',').map(Number).filter(n=>n>0).slice(0,4);
  const [loadedProjects,setProjects]=useState<Detail[]>([]);const projects=loadedProjects.filter(p=>ids.includes(p.id)&&p.dataset===dataset);const [error,setError]=useState('');
  const [search,setSearch]=useState('');const [query,setQuery]=useState('');
  useEffect(()=>{const t=setTimeout(()=>setQuery(search.trim()),180);return()=>clearTimeout(t)},[search]);
  const {data:matches,error:searchError}=useApi<Project[]>(query?'/projects/suggest?dataset='+dataset+'&q='+encodeURIComponent(query):null);
  useEffect(()=>{
    setError('');
    const controller=new AbortController();
    Promise.all(key.split(',').map(Number).filter(n=>n>0).slice(0,4).map(n=>api<Detail>('/projects/'+n,undefined,'GET',controller.signal)))
      .then(items=>{if(!controller.signal.aborted)setProjects(items.filter(p=>p.dataset===dataset))}).catch(e=>{if(!controller.signal.aborted)setError(e.message);});
    return ()=>controller.abort();
  },[key,dataset]);
  const lines:[keyof Metadata,string][]=[['department','Department'],['year','Academic year'],['theme','Research theme'],['technologies','Technologies'],...detailFields];
  return <><Heading label="PROJECT ARCHIVE" title="Compare archived projects" description="Review methodology, technology, outcomes and limitations side by side."/>
    <section className="panel extension-search"><label htmlFor="compare-query">Find projects to compare ({projects.length}/4)</label><div className="extension-input"><input id="compare-query" value={search} placeholder="Search archive by title or topic…" onChange={e=>setSearch(e.target.value)}/></div>
      <div className="stage-tabs">{projects.map(p=><button type="button" key={p.id} aria-label={'Remove '+p.title} onClick={()=>setParams({ids:ids.filter(id=>id!==p.id).join(',')})}>{p.title} ×</button>)}</div>
      {search.trim()&&<div className="extension-results">{searchError?<ErrorLine error={searchError}/>:query===search.trim()&&matches?matches.length?matches.map(p=><button type="button" key={p.id} disabled={ids.includes(p.id)||ids.length>=4} onClick={()=>{setParams({ids:[...ids,p.id].join(',')});setSearch('');setQuery('')}}><strong>{p.title}</strong><small>{p.department} · Semester {p.semester??'—'} · {p.subject}</small></button>):<p>No matching projects.</p>:<p>Searching…</p>}</div>}
    </section>
    {projects.length>0&&<ArchiveSpace projects={projects}/>}
    <ErrorLine error={error}/>{projects.length>0?<section className="panel table-wrapper"><table><thead><tr><th>Field</th>{projects.map(p=><th key={p.id}><Link to={'/archive/'+p.id}>{p.title}</Link></th>)}</tr></thead><tbody>
      {lines.map(([key,label])=><tr key={key}><th>{label}</th>{projects.map(p=><td key={p.id}>{Array.isArray(p[key])?(p[key] as string[]).join(', '):String(p[key]||'—')}</td>)}</tr>)}
    </tbody></table></section>:<Empty>Choose projects from the archive above.</Empty>}</>;
}
