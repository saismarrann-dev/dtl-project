import { lazy, Suspense, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Route, Routes, useLocation } from 'react-router-dom';
import { Activity, Archive as ArchiveIcon, ArrowUpRight, BookOpen, Boxes, ChartNoAxesCombined, ChevronDown, CircleHelp, Database, FlaskConical, Focus, GitBranch, LayoutDashboard, Menu, LogOut, Search, Settings as Gear, ShieldCheck, X } from 'lucide-react';
import { Overview, Discover, Archive, Upload, ProjectPage, Compare } from './Discovery';
import { Similarity, Extensions, Faculty } from './Workflows';
import { Admin, Settings } from './Admin';
import { ArchiveContext, Empty } from './ui';
import { AuthGate, useAuth } from './Auth';
import { Accounts, Profile, Submissions } from './Submissions';
import type { Dataset } from './api';
import BranchedMenu from './bits/FoldNav';
import './style.css';
import './edition.css';

const Universe=lazy(()=>import('./Observatory').then(module=>({default:module.Universe})));
const Observatory=lazy(()=>import('./Observatory').then(module=>({default:module.Observatory})));
const Research=lazy(()=>import('./Research').then(module=>({default:module.Research})));

const sections=[
  ['Archive',[['/','Overview',LayoutDashboard],['/discover','Discover',Search],['/universe','Knowledge Universe',Boxes],['/similarity','Similarity Lab',Focus],['/extensions','Extension Studio',GitBranch],['/archive','Project Archive',ArchiveIcon],['/submissions','Submissions',BookOpen]]],
  ['Research',[['/observatory','Research Observatory',ChartNoAxesCombined],['/empathy','Empathy Research Lab',FlaskConical],['/faculty','Faculty Workspace',BookOpen]]],
  ['Administration',[['/admin','Administration',ShieldCheck],['/settings','Settings',Gear],['/accounts','Accounts',ShieldCheck]]],
] as const;
function Site(){
  const [dataset,setDatasetState]=useState<Dataset>(()=>localStorage.getItem('episteme-dataset')==='institutional'?'institutional':'demo');
  const [menu,setMenu]=useState(false);
  const {user,logout}=useAuth();
  const [sessionError,setSessionError]=useState('');
  const staff=user.role!=='student';
  const admin=user.role==='admin';
  const location=useLocation();
  function setDataset(value:Dataset){localStorage.setItem('episteme-dataset',value);setDatasetState(value);}
  const title=sections.flatMap(section=>[...section[1]]).find(([path])=>path===location.pathname)?.[1]??'Project Archive';
  const navigation=sections.filter(([name])=>name!=='Administration'||admin).map(([label,entries])=>({
    label, children:entries.filter(([to])=>to!=='/faculty'||staff).map(([value,label,Icon])=>({value,label,icon:<Icon size={16}/>}))
  }));
  const active=navigation.flatMap(group=>group.children).find(route=>route.value===location.pathname)?.value
    ?? (location.pathname.startsWith('/archive/')?'/archive':'');
  return <ArchiveContext.Provider value={{dataset,setDataset}}>
    <div className="app-shell">
      <aside className={menu?'sidebar shown':'sidebar'}>
        <Link to="/" className="brand" onClick={()=>setMenu(false)} aria-label="Episteme home">
          <div className="brand-mark"><svg viewBox="0 0 32 32" fill="none" aria-hidden><path d="M16 3L29 10v12L16 29 3 22V10L16 3Z" stroke="currentColor"/><path d="m3 10 13 7 13-7M16 17v12M9 7l13 7v12" stroke="currentColor"/></svg></div>
          <div><strong>Episteme</strong><span>Institutional memory engine</span></div>
        </Link>
        <BranchedMenu items={navigation} active={active} onSelect={()=>setMenu(false)} defaultOpen={0}
          color="#dbe0d4" accentColor="#d6eea5" lineColor="#626c5f" width={246} indent={26} trunk={3} rowHeight={36} />
        <Link to="/empathy" className="sidebar-foot" onClick={()=>setMenu(false)}><Activity size={17}/><div><strong>Design Thinking</strong><small>Empathize phase</small></div><ArrowUpRight size={14}/></Link>
      </aside>
      {menu&&<button className="nav-overlay" aria-label="Close menu" onClick={()=>setMenu(false)}/>}
      <div className="application">
        <header className="topbar">
          <div className="crumb"><button className="mobile-menu" onClick={()=>setMenu(v=>!v)} aria-label="Open navigation">{menu?<X size={19}/>:<Menu size={19}/>}</button><span>Workspace</span><b>/</b><strong>{title}</strong></div>
          <div className="top-actions"><label className="dataset-switch"><Database size={15}/><select aria-label="Active archive" value={dataset}
            onChange={e=>setDataset(e.target.value==='demo'?'demo':'institutional')}><option value="demo">Synthetic demo</option><option value="institutional">Institutional archive</option></select><ChevronDown size={13}/></label>
            <a className="icon-link" href="/docs" target="_blank" rel="noreferrer" title="API documentation" aria-label="API documentation"><CircleHelp size={18}/></a>
            <Link to="/profile" className="session-label" title={user.username}>{user.role}</Link><button className="icon-link" title="Sign out" aria-label="Sign out" onClick={()=>void logout().catch(err=>setSessionError(err.message))}><LogOut size={17}/></button></div>
        </header>
        <main className="content" id="main-content">{sessionError&&<p role="alert" className="error">{sessionError}</p>}<Suspense fallback={<Empty>Loading workspace…</Empty>}><Routes>
          <Route path="/" element={<Overview/>}/><Route path="/discover" element={<Discover/>}/><Route path="/universe" element={<Universe/>}/>
          <Route path="/similarity" element={<Similarity/>}/><Route path="/extensions" element={<Extensions/>}/>
          <Route path="/archive" element={<Archive/>}/><Route path="/archive/upload" element={<Upload/>}/><Route path="/archive/:id" element={<ProjectPage/>}/>
          <Route path="/compare" element={<Compare/>}/><Route path="/observatory" element={<Observatory/>}/><Route path="/empathy" element={<Research/>}/>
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
