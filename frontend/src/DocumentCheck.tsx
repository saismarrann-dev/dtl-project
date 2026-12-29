import {useState,useEffect} from 'react';
import {FileText, ScanLine, ArrowRight} from 'lucide-react';
import {api,type Proposal,type Evidence,type Report} from './api';
import {useArchive,ErrorLine} from './ui';
import {Link} from 'react-router-dom';

type Source = {filename:string;text:string;metadata:Proposal;chunks:Evidence[];
  ocr_pages:number[];empty_pages:number[];source_count:number;engine:string};

async function read(file:File){
  const body=new FormData();
  body.append('file',file);
  return api<Source>('/proposals/extract',body);
}

function combine(a:Source,b:Source):Proposal{
  const paper=b.metadata;
  const draft=a.metadata;
  const method=paper.methodology || paper.abstract || b.text;
  return {
    title:draft.title===a.text.split('\n')[0]?paper.title:draft.title,
    abstract:(a.chunks.some(c=>c.section==='abstract')?draft.abstract:a.text).slice(0,8000),
    problem:(draft.problem||paper.problem).slice(0,4000),
    objectives:(draft.objectives||paper.objectives).slice(0,4000),
    methodology:method.slice(0,4000),
    technologies:Array.from(new Set([...draft.technologies,...paper.technologies])).slice(0,50),
    outcomes:(draft.outcomes||paper.outcomes).slice(0,4000)
  };
}

export function DocumentCheck({edit}:{edit:(value:Proposal)=>void}){
  const {dataset,setDataset}=useArchive();
  const [files,setFiles]=useState<(File|null)[]>([null,null]);
  const [sources,setSources]=useState<Source[]>([]);
  const [phase,setPhase]=useState('');
  const [error,setError]=useState('');
  const [report,setReport]=useState<(Report & {archive_count:number})|null>(null);
  useEffect(()=>{setReport(null)},[dataset]);
  const proposal=sources.length===2?combine(sources[0],sources[1]):null;
  async function run(pair:(File|null)[]){
    if(!pair[0]||!pair[1])return;
    setError('');setReport(null);setSources([]);
    try{
      setPhase('Reading the abstract…');
      const a=await read(pair[0]);setSources([a]);
      setPhase('Extracting paper sections and checking for scanned pages…');
      const b=await read(pair[1]);setSources([a,b]);
    }catch(e){setError((e as Error).message)}finally{setPhase('')}
  }
  async function check(){
    if(!proposal)return;
    setError('');setPhase('Ranking archive records by keyword and vector similarity…');
    try{setReport(await api<Report & {archive_count:number}>('/similarity/analyze',{...proposal,dataset}))}
    catch(e){setError((e as Error).message)}finally{setPhase('')}
  }
  function sample(){
    const pair=[new File(['Title: Shuttle demand at morning peak\nAbstract: Predict student wait times for campus buses from arrivals and boarding events.'],'abstract.txt'),
      new File(['Title: Evaluating campus transport\nObjectives: Measure queue delays at morning departures.\nMethodology: Replay boarding and arrival events against a FIFO queue and estimate wait time error.\nTechnologies: C++, deque\nOutcomes: Compare expected waits with observed delays.'],'paper.md')];
    setFiles(pair);void run(pair);
  }
  const target=dataset==='institutional'?'institutional archive':'synthetic demo';
  return <section className="panel doc-check">
    <div className="section-line"><h2>Abstract &amp; research paper</h2>
      {dataset==='demo'?<button className="secondary" disabled={!!phase} onClick={sample}>Try shuttle example</button>:
      <span>Institutional archive</span>}</div>
    <p>Upload two files to inspect extracted text before saving an overlap report. Scanned PDF pages use OCR when available.</p>
    <div className="doc-pair">{['Project abstract','Research paper'].map((name,i)=>
      <label key={name}><FileText size={17}/> {name}
        <input aria-label={name} type="file" accept=".pdf,.txt,.md,.markdown,.docx" disabled={!!phase} onChange={e=>{
          const next=[...files];next[i]=e.target.files?.[0]||null;setFiles(next);
          setSources([]);setReport(null);setError('');e.target.value='';
        }}/><span>{files[i]?.name||'Choose PDF, DOCX, TXT or Markdown'}</span></label>)}</div>
    <div className="doc-actions"><button className="secondary" disabled={files.some(f=>!f)||!!phase} onClick={()=>void run(files)}><ScanLine size={16}/> Extract both files</button>
    {dataset==='demo'&&<button className="secondary" disabled={!!phase} onClick={()=>setDataset('institutional')}>Use institutional archive</button>}</div>
    <div role="status">{phase&&<p className="doc-progress">{phase}</p>}</div><ErrorLine error={error}/>
    {sources.map((s,i)=><details className="doc-step" key={i}>
      <summary>{s.filename} · {s.chunks.length} passages · {s.ocr_pages.length?'OCR on pages '+s.ocr_pages.join(', '):'Direct text extraction'}</summary>
      {s.empty_pages.length>0&&<p>Unreadable pages omitted: {s.empty_pages.join(', ')}</p>}
      <div className="doc-preview">{s.chunks.map((c,j)=><p key={j}><strong>{c.location} · {c.section}</strong><br/>{c.text}</p>)}</div>
    </details>)}
    {proposal&&<div className="doc-step">
      <h3>{proposal.title}</h3><p>{proposal.abstract}</p>
      <details><summary>Review the combined fields</summary>
        {Object.entries(proposal).map(([k,v])=><p key={k}><b>{k}</b> · {Array.isArray(v)?v.join(', '):v||'No extracted value'}</p>)}</details>
      <p>Uses the abstract and the paper’s methods, or its summary if methods are missing. Check shared terms from the reference paper before attributing overlap to your idea.</p>
      <p>{sources[0].engine} · BM25 · Reciprocal rank fusion</p>
      <div className="doc-actions"><button className="primary" disabled={!!phase} onClick={check}>Check {target} <ArrowRight size={16}/></button>
      <button className="secondary" disabled={!!phase} onClick={()=>edit(proposal)}>Edit in form below</button></div>
    </div>}
    {report&&report.dataset===dataset&&<div className="doc-step" role="status"><h3>{report.archive_count} {report.archive_count===1?'record':'records'} checked · {target}</h3>
      {!report.archive_count?<p>No approved records yet. Faculty must approve a submission before this archive can be compared.</p>:
        !report.results.length?<p>No matches returned. This does not establish originality.</p>:
        report.results.slice(0,3).map(h=><div className="doc-hit" key={h.project.id}>
          <Link to={'/archive/'+h.project.id}>{h.project.title}</Link>
          <meter min={-1} max={1} value={h.semantic??0}/><small>Cosine {h.semantic?.toFixed(3)} · {h.assessment}</small>
          <p>{h.evidence[0]?.text}</p><small>{h.evidence[0]?.filename} · {h.evidence[0]?.location}</small>
        </div>)}
      <Link to={'/similarity?report='+report.id}>Open saved comparison →</Link></div>}
  </section>;
}
