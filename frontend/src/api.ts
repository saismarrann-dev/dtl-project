import { useEffect, useState } from 'react';

export type Dataset = 'demo' | 'institutional';
export type Metadata = {
  title:string; abstract:string; department:string; year:number|null; category:string; theme:string; subject:string; semester:number|null;
  authors:string[]; supervisor:string; technologies:string[]; problem:string; objectives:string;
  methodology:string; outcomes:string; limitations:string; future_scope:string;
};
export type Project = Metadata & {id:number;dataset:Dataset;created:string};
export type Evidence = {section:string;location:string;filename?:string;text:string};
export type Hit = {project:Project;score:number|null;semantic:number|null;concepts:string[];evidence:Evidence[];
  assessment?:string;shared_technology?:string[];objectives_shared?:string[];methods_shared?:string[];proposal_only?:string[];archive_only?:string[]};
export type Opportunity = {category:string;label:string;contribution:string;limitation:string;proposal:string;
  requirements:string;expected:string;validation:string;evidence:Evidence[]};
export type Detail = Project & {related:Hit[];extensions:Opportunity[];documents:{id:number;filename:string}[]};
export type SearchResult = {results:Hit[];engine:string;enhanced_available?:boolean;synthesis:(Evidence & {id:number;project:string;group:string})[]};
export type Node = Pick<Project,'id'|'title'|'department'|'year'|'category'|'theme'|'technologies'|'created'|'subject'|'semester'> &
  {coordinates:[number,number,number];degree:number;cluster:number};
export type Edge = {source:number;target:number;kind:string;score:number|null;verified:boolean;evidence:string};
export type Graph = {nodes:Node[];edges:Edge[]};
type Counts = Record<string,number>;
type Groups = Record<string,Counts>;
export type Metrics = {count:number;departments:Counts;years:Counts;themes:Counts;cross_count:number;
  recent:Node[];technology_years:Groups;theme_years:Groups;department_technologies:Groups;connections:Groups;
  scores:Counts;lineage:{from:string;to:string;year:number}[];growth:Counts;activity:Counts;clusters:Counts};
export type Proposal = Pick<Metadata,'title'|'problem'|'abstract'|'objectives'|'methodology'|'technologies'|'outcomes'> & {previous?:number};
export type Report = {id:number;dataset:Dataset;proposal:Proposal;results:Hit[];previous?:number;
  thresholds:{medium:number;high:number};created?:string};
export type History = {id:number;title:string;matches:number;created:string;previous?:number};
export type Roadmap = Pick<Opportunity,'limitation'|'proposal'|'requirements'|'expected'|'validation'> & {id?:number;project_id:number;name:string};

export class HttpError extends Error {
  constructor(message:string, public status:number){super(message);}
}

export async function api<T>(path:string, body?:unknown, method=body===undefined?'GET':'POST', signal?:AbortSignal):Promise<T>{
  const form = body instanceof FormData;
  const headers=new Headers();
  if(!form&&body!==undefined)headers.set('Content-Type','application/json');
  if(method!=='GET')headers.set('X-Episteme-Request','1');
  const response = await fetch('/api'+path,{method, signal, headers,
    body:form?body:body===undefined?undefined:JSON.stringify(body)});
  if(!response.ok){
    const data=await response.json().catch(()=>({}));
    const message=typeof data.detail==='string'?data.detail:Array.isArray(data.detail)?data.detail.map((e:{loc:string[];msg:string})=>e.loc.slice(1).join(' › ')+' '+e.msg).join(' · '):'The request failed.';
    if(response.status===401&&!path.startsWith('/auth/'))window.dispatchEvent(new Event('episteme-session-expired'));
    throw new HttpError(message,response.status);
  }
  return response.json();
}

export function useApi<T>(path:string|null, refresh=0){
  const [result,setResult]=useState<{data:T|null;error:string;key:string|null}>({data:null,error:'',key:null});
  useEffect(()=>{
    if(!path)return;
    const controller=new AbortController();
    api<T>(path,undefined,'GET',controller.signal)
      .then(data=>setResult({data,error:'',key:path}))
      .catch(error=>{if(!controller.signal.aborted)setResult({data:null,error:error.message,key:path});});
    return ()=>controller.abort();
  },[path,refresh]);
  return result.key===path?result:{data:null,error:'',key:path};
}
export const emptyMetadata:Metadata={title:'',abstract:'',department:'Unclassified',year:null,category:'Experiential Learning',
  theme:'Unclassified',subject:'',semester:null,authors:[],supervisor:'',technologies:[],problem:'',objectives:'',methodology:'',outcomes:'',limitations:'',future_scope:''};
