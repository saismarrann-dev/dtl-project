import type { Dataset } from './api';
type Entry={query:string;dataset:Dataset};
const historyKey=(name:string)=>'episteme-trails:'+name;
const preferenceKey=(name:string)=>'episteme-trails-enabled:'+name;
export function trailsEnabled(name:string){return localStorage.getItem(preferenceKey(name))==='true';}
export function trails(name:string):Entry[]{
  try{return JSON.parse(localStorage.getItem(historyKey(name))??'[]');}catch{return [];}
}
export function setTrailsEnabled(name:string,enabled:boolean){localStorage.setItem(preferenceKey(name),String(enabled));}
export function clearTrails(name:string){localStorage.removeItem(historyKey(name));}
export function addTrail(name:string,query:string,dataset:Dataset){
  if(!query.trim()||!trailsEnabled(name))return;
  const next=[{query,dataset},...trails(name).filter(e=>e.query!==query||e.dataset!==dataset)].slice(0,25);
  localStorage.setItem(historyKey(name),JSON.stringify(next));
}
