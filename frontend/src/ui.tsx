import {Prints} from './Prints';
import {useLocation as usePageLocation} from 'react-router-dom';
import { createContext, useContext, type ReactNode } from 'react';
import { ArrowUpRight, FileText, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { BRANCHES, SEMESTERS, SUBJECTS, TOPICS, semesterLabel } from './Curriculum';
import type { Dataset, Evidence, Metadata, Project } from './api';

export const ArchiveContext=createContext<{dataset:Dataset;setDataset:(value:Dataset)=>void}>({dataset:'demo',setDataset:()=>{}});
export const useArchive=()=>useContext(ArchiveContext);
export const COLORS=['#9be4c0','#84bfe2','#ddbd83','#d8a3cf','#a6a8ef','#e89b8b','#7ad4d8','#bfcc83','#b6c7d0'];
export const examples=['Campus routing','Water treatment','Digital controllers','Vibration monitoring','Process scheduling'];
export const fields:[keyof Metadata,string][]=[['title','Project title'],['abstract','Abstract'],['department','Branch'],['year','Academic year'],
  ['subject','Subject'],['semester','Semester'],['theme','Project topic'],['category','Category'],['authors','Authors'],['supervisor','Supervisor'],['technologies','Technologies'],
  ['problem','Problem statement'],['objectives','Objectives'],['methodology','Methodology'],['outcomes','Outcomes'],
  ['limitations','Limitations'],['future_scope','Future scope']];
export function Heading({label,title,description,action}:{label?:string;title:string;description?:string;action?:ReactNode}){
  const path=usePageLocation().pathname;
  const cover:Record<string,string>={'/archive':'timeline','/discover':'tree','/universe':'mission','/similarity':'performance','/extensions':'lab','/submissions':'dashboard','/observatory':'mission','/faculty':'dashboard','/admin':'tree','/archive/upload':'dashboard','/compare':'performance'};
  return <header className="page-heading"><div className="heading-copy">{label&&<div className="eyebrow">{label}</div>}<h1>{title}</h1>{description&&<p>{description}</p>}{action}</div>{cover[path]&&<Prints cover={cover[path]} interactive/>}</header>;
}
export function Empty({children}:{children:ReactNode}){return <div className="empty">{children}</div>;}
export function ErrorLine({error}:{error:string}){return error?<p className="error" role="alert">{error}</p>:null;}
export function Source({item}:{item:Evidence}){return <blockquote><p>{item.text}</p><cite>{[item.filename,item.location].filter(Boolean).join(' · ')}</cite></blockquote>;}
export function SearchBox({value,onChange,onSubmit,label='Search for an idea, method, or research topic',button='Search archive'}:
  {value:string;onChange:(s:string)=>void;onSubmit:()=>void;label?:string;button?:string}){
  return <form className="search-box" onSubmit={e=>{e.preventDefault();onSubmit();}}><Search size={21} aria-hidden/><input value={value}
    onChange={e=>onChange(e.target.value)} aria-label={label} placeholder={label}/><button className="primary" aria-label={button}>{button}<ArrowUpRight size={17}/></button></form>;
}
export function RecordLink({project}:{project:Pick<Project,'id'|'title'|'department'|'year'>}){
  return <Link className="record-link" to={'/archive/'+project.id}><FileText size={17}/><span><strong>{project.title}</strong>
    <small>{[project.department,project.year].filter(Boolean).join(' · ')}</small></span><ArrowUpRight size={16}/></Link>;
}
export function MetaFields({value,onChange,requireClassification=false}:{value:Metadata;onChange:(value:Metadata)=>void;requireClassification?:boolean}){
  const update=(key:keyof Metadata, raw:string)=>{
    onChange({...value,[key]:(key==='year'||key==='semester')?(raw?Number(raw):null):['authors','technologies'].includes(key)?raw.split(','):raw});
  };
  return <div className="form-grid">{fields.map(([key,label])=><label key={key} className={['abstract','problem','objectives','methodology','outcomes','limitations','future_scope'].includes(key)?'wide':''}>
    {label}{requireClassification&&(key==='department'||key==='subject')?
      <select required value={value[key]} onChange={e=>update(key,e.target.value)}><option value="">{key==='department'?'Choose a branch':'Choose a subject'}</option>
        {(key==='department'?BRANCHES:SUBJECTS).map(option=><option key={option}>{option}</option>)}</select>:
      key==='department'?<input list="curriculum-branches" value={value.department} onChange={e=>update(key,e.target.value)}/>:
      key==='theme'?<input list="project-topics" required={requireClassification} placeholder="Enter or choose a topic" value={value.theme==='Unclassified'?'':value.theme} onChange={e=>update(key,e.target.value)}/>:
      key==='subject'?<input list="curriculum-subjects" value={value.subject??''} onChange={e=>update(key,e.target.value)}/>:
      key==='semester'?<select required={requireClassification} value={value.semester??''} onChange={e=>update(key,e.target.value)}><option value="">Unspecified</option>{SEMESTERS.map(n=><option key={n} value={n}>{semesterLabel(n)}</option>)}</select>:
      ['abstract','problem','objectives','methodology','outcomes','limitations','future_scope'].includes(key)?
      <textarea value={String(value[key]??'')} onChange={e=>update(key,e.target.value)} rows={3}/>:
      <input required={key==='title'} type={key==='year'?'number':'text'} value={Array.isArray(value[key])?(value[key] as string[]).join(','):String(value[key]??'')}
      onChange={e=>update(key,e.target.value)} />}</label>)}<datalist id="curriculum-subjects">{SUBJECTS.map(subject=><option key={subject} value={subject}/>)}</datalist><datalist id="curriculum-branches">{BRANCHES.map(branch=><option key={branch} value={branch}/>)}</datalist><datalist id="project-topics">{TOPICS.map(topic=><option key={topic} value={topic}/>)}</datalist></div>;
}
export function cleanMetadata(metadata:Metadata){return {...metadata,authors:metadata.authors.map(v=>v.trim()).filter(Boolean),technologies:metadata.technologies.map(v=>v.trim()).filter(Boolean)};}
