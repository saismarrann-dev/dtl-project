import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowRight, BookOpen, GraduationCap, Layers3, ShieldCheck } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api, HttpError } from './api';
import { Empty, ErrorLine } from './ui';
import MaskedHeading from './bits/MaskedHeading';

export type Role = 'student' | 'faculty' | 'admin';
export type User = {id:number;username:string;role:Role};
const portals = [
  {role:'student', label:'Student', icon:GraduationCap, detail:'Explore past projects and submit your work.', home:'/archive'},
  {role:'faculty', label:'Faculty', icon:BookOpen, detail:'Review proposals and approve project submissions.', home:'/submissions'},
  {role:'admin', label:'Admin', icon:ShieldCheck, detail:'Manage accounts, imports, and the archive index.', home:'/admin'},
] as const;
const AuthContext=createContext<{user:User;logout:()=>Promise<void>}|null>(null);
export function useAuth(){return useContext(AuthContext)!;}

export function AuthGate({children}:{children:ReactNode}){
  const [user,setUser]=useState<User|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const navigate=useNavigate();
  const {pathname}=useLocation();
  const portal=portals.find(item=>pathname==='/login/'+item.role);
  useEffect(()=>{
    const controller=new AbortController();
    api<User>('/auth/me',undefined,'GET',controller.signal).then(account=>{if(!controller.signal.aborted)setUser(account);}).catch(err=>{
      if(!controller.signal.aborted&&(!(err instanceof HttpError)||err.status!==401))setError(err.message);
    }).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    const expired=()=>setUser(null);
    window.addEventListener('episteme-session-expired',expired);
    return ()=>{controller.abort();window.removeEventListener('episteme-session-expired',expired);};
  },[]);
  useEffect(()=>{
    if(!loading&&!user&&!error&&!pathname.startsWith('/login'))navigate('/login',{replace:true});
  },[loading,user,error,pathname,navigate]);
  async function logout(){
    await api('/auth/logout',{},'POST');
    setUser(null);
    navigate('/login',{replace:true});
  }
  if(loading)return <main className="auth-shell"><Empty>Opening Episteme…</Empty></main>;
  if(user)return <AuthContext.Provider value={{user,logout}}>{children}</AuthContext.Provider>;
  return <main className="auth-shell"><div className="auth-layout">
    <section className="auth-intro"><div className="brand"><div className="brand-mark"><Layers3 size={24}/></div><strong>Episteme</strong></div>
      <MaskedHeading tag="h1" className="login-title" text="Episteme" src="/archive-plate.webp"
        align="left" reveal="rise" trigger="mount" textScale={0.22} tracking={-0.065} weight={400}
        drift={0} parallax={10} brightness={1.4} />
      <p>Explore your institution’s student projects, from Experiential Learning to capstones and theses.</p>

    </section>
    <section className="auth-login"><ErrorLine error={error}/>
      {portal?<LoginForm key={portal.role} role={portal.role} label={portal.label} onLogin={account=>{setUser(account);navigate(portal.home,{replace:true});}} onBack={()=>navigate('/login')}/>:
        <><h2>Choose your workspace</h2><div className="portal-list">{portals.map(({role,label,icon:Icon,detail})=>
          <button key={role} onClick={()=>navigate('/login/'+role)}><Icon size={24}/><span><strong>{label}</strong><small>{detail}</small></span><ArrowRight size={18}/></button>)}</div></>}
    </section>
  </div></main>;
}

function LoginForm({role,label,onLogin,onBack}:{role:Role;label:string;onLogin:(user:User)=>void;onBack:()=>void}){
  const [username,setUsername]=useState('');
  const [password,setPassword]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  async function submit(event:FormEvent){
    event.preventDefault();
    setBusy(true);setError('');
    try{onLogin(await api<User>('/auth/login',{username,password,role}));}
    catch(err){setError((err as Error).message);}
    finally{setBusy(false);}
  }
  return <form onSubmit={submit} className="login-form"><button className="secondary auth-back" type="button" onClick={onBack}>← Change workspace</button>
    <h2>{label} sign-in</h2>
    <label>Username<input required autoComplete="username" value={username} onChange={e=>setUsername(e.target.value)} maxLength={80}/></label>
    <label>Password<input required type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} maxLength={256}/></label>
    <ErrorLine error={error}/><button className="primary" disabled={busy}>{busy?'Signing in…':'Sign in'}<ArrowRight size={17}/></button>
  </form>;
}
