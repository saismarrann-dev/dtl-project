import { lazy, Suspense, useState, useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Route, Routes, Navigate, useLocation } from 'react-router-dom';
import { Archive as ArchiveIcon, ArrowUpRight, BookOpen, Boxes, ChartNoAxesCombined, ChevronDown, CircleHelp, Database, Focus, GitBranch, LayoutDashboard, Menu, LogOut, Search, Settings as Gear, ShieldCheck, X, Workflow } from 'lucide-react';
import { Overview, Archive, Upload, ProjectPage, Compare } from './Discovery';
import { Similarity, Extensions, Faculty } from './Workflows';
import { Admin, Settings } from './Admin';
import { ArchiveContext, Empty } from './ui';
import { AuthGate, useAuth } from './Auth';
import { Accounts, Profile, Submissions } from './Submissions';
import type { Dataset } from './api';
import { Wordmark } from './Prints';
import './style.css';
import './edition.css';
import './studio.css';

const Pipeline=lazy(()=>import('./Pipeline'));
const Universe=lazy(()=>import('./Observatory').then(module=>({default:module.Universe})));
const Observatory=lazy(()=>import('./Observatory').then(module=>({default:module.Observatory})));

const sections=[
  ['Archive',[['/','Overview',LayoutDashboard],['/universe','Knowledge Universe',Boxes],['/similarity','Similarity Lab',Focus],['/extensions','Extension Studio',GitBranch],['/archive','Project Archive',ArchiveIcon],['/submissions','Submissions',BookOpen],['/pipeline','Algorithm Lab',Workflow]]],
  ['Research',[['/observatory','Research Observatory',ChartNoAxesCombined],['/faculty','Faculty Workspace',BookOpen]]],
  ['Administration',[['/admin','Administration',ShieldCheck],['/settings','Settings',Gear],['/accounts','Accounts',ShieldCheck]]],
] as const;
function Site(){
  const [dataset,setDatasetState]=useState<Dataset>(()=>localStorage.getItem('episteme-dataset')==='institutional'?'institutional':'demo');
  const dialog=useRef<HTMLDialogElement>(null);
  const [filter,setFilter]=useState('');
  function jump(){setFilter('');dialog.current?.showModal();}
  useEffect(()=>{
    function keys(e:KeyboardEvent){
      if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();jump();}
    }
    window.addEventListener('keydown',keys);
    return ()=>window.removeEventListener('keydown',keys);
  },[]);
  const {user,logout}=useAuth();
  const [sessionError,setSessionError]=useState('');
  const staff=user.role!=='student';
  const admin=user.role==='admin';
  const location=useLocation();
  useEffect(()=>{window.scrollTo(0,0);},[location.pathname]);
  function setDataset(value:Dataset){localStorage.setItem('episteme-dataset',value);setDatasetState(value);}
  const navigation:{label:string;children:{value:string;label:string;icon:React.ReactNode}[]}[]=sections.filter(([name])=>name!=='Administration'||admin).map(([label,entries])=>({
    label, children:entries.filter(([to])=>to!=='/faculty'||staff).map(([value,label,Icon])=>({value,label,icon:<Icon size={16}/>}))
  }));
  navigation.push({label:'Account',children:[{value:'/profile',label:'Profile',icon:<Gear size={16}/>} ]});
  const active=navigation.flatMap(group=>group.children).find(route=>route.value===location.pathname)?.value
    ?? (location.pathname.startsWith('/archive/')?'/archive':'');
  return <ArchiveContext.Provider value={{dataset,setDataset}}>
    <div className="app-shell">
      <div className="application">
        <header className="topbar">
          <Link to="/" aria-label="Episteme home"><Wordmark/></Link>
          <nav className="studio-nav" aria-label="Workspace">
            {navigation[0].children.map(({value,label})=><Link key={value} to={value} aria-current={active===value?'page':undefined}>{label}</Link>)}
          </nav>
          <button className="jump" onClick={jump} aria-label="Open navigation" title="All pages (Ctrl or Command + K)"><Menu size={18}/><span>All pages</span></button>
          <dialog ref={dialog} className="jump-dialog" aria-label="All pages" onClick={e=>{if(e.target===dialog.current)dialog.current.close()}}>
            <div><div className="jump-head"><Search size={19}/><input autoFocus aria-label="Find a page" placeholder="Find a page" value={filter} onChange={e=>setFilter(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')dialog.current?.querySelector<HTMLAnchorElement>('a')?.click()}}/><button aria-label="Close menu" onClick={()=>dialog.current?.close()}><X size={20}/></button></div>
            {navigation.map(group=>{
              const matches=group.children.filter(p=>p.label.toLowerCase().includes(filter.trim().toLowerCase()));
              return matches.length?<section key={group.label}><h3>{group.label}</h3>{matches.map(p=><Link key={p.value} to={p.value} onClick={()=>dialog.current?.close()}>{p.icon}{p.label}<ArrowUpRight size={15}/></Link>)}</section>:null;
            })}
            <p className="no-page">No matching pages</p>{!filter&&<a href="/docs" target="_blank" rel="noreferrer"><CircleHelp size={16}/>API documentation<ArrowUpRight size={15}/></a>}</div>
          </dialog>
          <div className="top-actions"><label className="dataset-switch"><Database size={15}/><select aria-label="Active archive" value={dataset}
            onChange={e=>setDataset(e.target.value==='demo'?'demo':'institutional')}><option value="demo">Synthetic demo</option><option value="institutional">Institutional archive</option></select><ChevronDown size={13}/></label>
            <a className="icon-link" href="/docs" target="_blank" rel="noreferrer" title="API documentation" aria-label="API documentation"><CircleHelp size={18}/></a>
            <Link to="/profile" className="session-label" title={user.username}>{user.role}</Link><button className="icon-link" title="Sign out" aria-label="Sign out" onClick={()=>void logout().catch(err=>setSessionError(err.message))}><LogOut size={17}/></button></div>
        </header>
        <main className="content" key={location.pathname} id="main-content">{sessionError&&<p role="alert" className="error">{sessionError}</p>}<Suspense fallback={<Empty>Loading workspace…</Empty>}><Routes>
          <Route path="/" element={<Overview/>}/><Route path="/discover" element={<Navigate replace to={'/archive'+location.search}/>}/><Route path="/universe" element={<Universe/>}/>
          <Route path="/similarity" element={<Similarity/>}/><Route path="/pipeline" element={<Pipeline/>}/><Route path="/extensions" element={<Extensions/>}/>
          <Route path="/archive" element={<Archive/>}/><Route path="/archive/upload" element={<Upload/>}/><Route path="/archive/:id" element={<ProjectPage/>}/>
          <Route path="/compare" element={<Compare/>}/><Route path="/observatory" element={<Observatory/>}/>
          <Route path="/profile" element={<Profile/>}/><Route path="/submissions" element={<Submissions/>}/>
          <Route path="/faculty" element={staff?<Faculty/>:<AccessDenied/>}/><Route path="/admin" element={admin?<Admin/>:<AccessDenied/>}/>
          <Route path="/settings" element={admin?<Settings/>:<AccessDenied/>}/><Route path="/accounts" element={admin?<Accounts/>:<AccessDenied/>}/>
          <Route path="*" element={<Empty>This page could not be found. <Link to="/">Return to overview</Link></Empty>}/>
        </Routes></Suspense></main>
      </div>
    </div>
  </ArchiveContext.Provider>;
}
function AccessDenied(){return <Empty>This page requires a different account role. <Link to="/">Return to overview</Link></Empty>;}
createRoot(document.getElementById('root')!).render(<BrowserRouter><AuthGate><Site/></AuthGate></BrowserRouter>);
