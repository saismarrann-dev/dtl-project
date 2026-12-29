import { useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUpRight, ClipboardList, Users } from 'lucide-react';
import { useAuth } from './Auth';
import { api, useApi } from './api';
import { Empty, ErrorLine, Heading } from './ui';

type Study={participants:number;problem:string;findings:[string,string,string|null][];stakeholders:string[][];why:string[];
  questions:Record<string,string[]>;limitations:string[]};
type Insight={feature:string;evidence:string;need:string;hypothesis:string;validation:string};
type Entry={id:number;kind:string;participant:string;date:string;[key:string]:number|string|null};
const entryFields=[['participant','Participant pseudonym'],['date','Observation date'],['minutes','Minutes spent searching'],['sources','Sources consulted'],
  ['workarounds','Workarounds'],['hesitation','Points of hesitation'],['failures','Search failures'],['assistance','Requests for assistance'],
  ['reported','Reported behaviour or statement'],['observation','Observed behaviour or interviewer notes'],['pain','Pain point'],['need','Underlying need'],
  ['interpretation','Researcher interpretation'],['opportunity','Potential design opportunity']];
export function Research(){
  const {user}=useAuth();
  const {data:study,error}=useApi<Study>('/research/studies');
  const {data:insights}=useApi<Insight[]>('/research/insights');
  const [tab,setTab]=useState('Findings');const [who,setWho]=useState(0);const [why,setWhy]=useState(1);
  const [refresh,setRefresh]=useState(0);const {data:entries}=useApi<Entry[]>(tab==='Evidence log'?'/research/entries':null,refresh);
  const [entry,setEntry]=useState<Record<string,string>>({});const [kind,setKind]=useState('observations');const [saveError,setSaveError]=useState('');
  async function save(event:FormEvent){
    event.preventDefault();setSaveError('');
    try{await api('/research/'+kind,{...entry,minutes:entry.minutes?Number(entry.minutes):null});setEntry({});setRefresh(v=>v+1);}
    catch(e){setSaveError((e as Error).message);}
  }
  return <><Heading label="DESIGN THINKING · EMPATHIZE" title="Empathy Research Lab" description="Review how students look for prior work and how the findings inform the proposed intervention."/>
    <ErrorLine error={error}/>
    {study&&<>
      <div className="phase-strip">{['Empathize','Define','Ideate','Prototype','Test'].map((phase,i)=><div className={i===0?'current':''} key={phase}><i className="dot"/>{phase}<small>{i===0?'Current phase':'Pending'}</small></div>)}</div>
      <div className="tab-bar" aria-label="Research sections">{['Findings','Stakeholders','Methodology','Evidence log'].filter(t=>t!=='Evidence log'||user.role!=='student').map(t=><button className={tab===t?'active':''} key={t} onClick={()=>setTab(t)}>{t}</button>)}</div>
      {tab==='Findings'&&<>
        <div className="research-top"><section className="panel form-panel"><div className="eyebrow">SURVEY SAMPLE</div><div className="sample"><strong>{study.participants}</strong><Users size={35}/></div><h2>Student survey responses</h2><p>Multiple engineering departments. Student interviews supplemented the study. The available evidence consists of aggregate survey findings.</p></section>
        <section className="panel form-panel problem"><div className="eyebrow">SOLUTION-NEUTRAL PROBLEM STATEMENT</div><p>“{study.problem}”</p></section></div>
        <div className="research-top">{[['sources','Search behaviour'],['pain','Project-selection pain points']].map(([group,title])=><section className="panel form-panel" key={group}><h2>{title}</h2>
          {study.findings.filter(f=>f[2]===group).map(([label,value])=><div className="meter" key={label}><div><span>{label}</span><strong>{value}</strong></div><div className="meter-track"><span style={{width:value}}/></div></div>)}
          {group==='sources'&&<small>Multiple responses permitted.</small>}</section>)}</div>
        <section className="panel form-panel"><h2>Other survey findings</h2><dl className="findings">{study.findings.filter(f=>!f[2]).map(([name,value])=><div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl></section>
        <section className="panel form-panel"><h2>Evidence-to-design traceability</h2><div className="trace-grid">{insights?.map(item=><article key={item.feature}><h3>{item.feature}</h3>
          <dl>{[['Survey evidence',item.evidence],['Underlying need',item.need],['Design hypothesis',item.hypothesis],['Validation method',item.validation]].map(([label,text])=><div key={label}><dt>{label}</dt><dd>{text}</dd></div>)}</dl></article>)}</div></section>
        <section className="panel form-panel"><h2>Research limitations</h2><ul>{study.limitations.map(l=><li key={l}>{l}</li>)}</ul></section>
      </>}
      {tab==='Stakeholders'&&<div className="workflow-grid"><section className="panel form-panel"><h2>Stakeholder map</h2><div className="stakeholder-map">
        {study.stakeholders.map((stakeholder,i)=><button className={i===who?'selected':''} key={stakeholder[0]} onClick={()=>setWho(i)}><Users size={19}/><span>{stakeholder[0]}</span><ArrowUpRight size={14}/></button>)}</div></section>
        <section className="panel form-panel"><h2>{study.stakeholders[who][0]}</h2><dl>{['Responsibilities','Current workflow','Difficulty to investigate','Underlying need','Supporting evidence','Potential opportunity'].map((label,i)=><div key={label}><dt>{label}</dt><dd>{study.stakeholders[who][i+1]}</dd></div>)}</dl></section></div>}
      {tab==='Methodology'&&<div className="workflow-grid"><section className="panel form-panel"><h2>Interview guides</h2>{Object.entries(study.questions).map(([group,questions])=><details key={group} open={group==='Students'||undefined}><summary>{group}</summary><ol>{questions.map(q=><li key={q}>{q}</li>)}</ol></details>)}
        <h2>Observation study</h2><p>Record reported behaviour and direct observations separately in the Evidence log. Use participant pseudonyms and capture researcher interpretation in its own field.</p></section>
        <section className="panel form-panel"><h2>Five Whys Explorer</h2><p>Illustrative hypothesis requiring validation.</p><div className="why-chain">{study.why.slice(0,why).map((item,i)=><div key={item}>{i>0&&<ArrowDown size={16}/>}<p>{item}</p></div>)}</div>
          {why<study.why.length?<button className="secondary" onClick={()=>setWhy(v=>v+1)}>Explore next cause</button>:<button className="secondary" onClick={()=>setWhy(1)}>Reset chain</button>}</section></div>}
      {tab==='Evidence log'&&<div className="workflow-grid"><form className="panel form-panel" onSubmit={save}><h2>Record evidence</h2><label>Record type<select value={kind} onChange={e=>setKind(e.target.value)}><option value="observations">Observation study</option><option value="interviews">Interview</option></select></label>
        <div className="form-grid">{entryFields.map(([key,label],i)=><label className={i>=3?'wide':''} key={key}>{label}{i<3?
          <input required={key==='participant'} type={key==='date'?'date':key==='minutes'?'number':'text'} min={key==='minutes'?0:undefined} value={entry[key]??''} onChange={e=>setEntry({...entry,[key]:e.target.value})}/>:
          <textarea value={entry[key]??''} onChange={e=>setEntry({...entry,[key]:e.target.value})}/>}</label>)}</div>
        <ErrorLine error={saveError}/><button className="primary"><ClipboardList size={16}/> Save evidence</button></form>
        <section className="panel form-panel align-start"><h2>Recorded evidence</h2>{entries?.length?entries.map(item=><details key={item.id}><summary>{item.participant} · {item.kind} {item.date}</summary>
          <dl>{entryFields.slice(2).map(([key,label])=>item[key]!==null&&item[key]!==''&&<div key={key}><dt>{label}</dt><dd>{item[key]}</dd></div>)}</dl></details>):<Empty>No interview or observation records entered.</Empty>}</section></div>}
    </>}
  </>;
}
