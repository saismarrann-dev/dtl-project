import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth, type Role, type User } from './Auth';
import { api, useApi, type Metadata } from './api';
import { Empty, ErrorLine, Heading } from './ui';

type Submission={id:number;metadata:Metadata;status:'pending'|'approved'|'returned'|'rejected';demo_sample?:number;comment:string;username:string;project_id:number|null};

export function Submissions(){
  const {user}=useAuth();
  const staff=user.role!=='student';
  const [refresh,setRefresh]=useState(0);
  const [view,setView]=useState('all');
  const {data,error}=useApi<Submission[]>('/submissions',refresh);
  const visible=data?.filter(item=>view==='all'||item.status===view);
  return <><Heading title={staff?'Submission review':'My submissions'}
    description={staff?'Review source documents and decisions. Only approved institutional proposals become archived projects.':'Track your proposals and faculty feedback. Only approved proposals appear in the institutional archive.'}
    action={<Link className="primary" to="/archive/upload">{staff?'Import a project':'Submit a project'}</Link>}/>
    <div className="tab-bar">{['all','pending','approved','returned','rejected'].map(status=><button key={status}
      className={status===view?'active':''} aria-pressed={status===view} onClick={()=>setView(status)}>{status[0].toUpperCase()+status.slice(1)} ({data?.filter(item=>status==='all'||item.status===status).length??0})</button>)}</div>
    <ErrorLine error={error}/>
    {visible?.map(item=><SubmissionCard key={item.id} item={item} staff={staff} onDecision={()=>setRefresh(v=>v+1)}/>)}
    {!error&&!visible?.length&&<Empty>{data?'No submissions in this view.':'Loading submissions…'}</Empty>}
  </>;
}

function SubmissionCard({item,staff,onDecision}:{item:Submission;staff:boolean;onDecision:()=>void}){
  const [open,setOpen]=useState(false),[comment,setComment]=useState('');
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  const evidence=useApi<{text:string}>(open?'/submissions/'+item.id+'/evidence':null);
  async function decide(decision:'approve'|'return'|'reject'){
    setBusy(true);setError('');
    try{await api('/submissions/'+item.id+'/decision',{decision,comment});onDecision();}
    catch(err){setError((err as Error).message);}
    finally{setBusy(false);}
  }
  return <article className="panel form-panel submission-card"><div className="submission-head">
    <div><h2>{item.metadata.title}</h2><p>{[item.metadata.department,item.metadata.subject,item.metadata.semester?`Semester ${item.metadata.semester}`:'',item.metadata.theme,staff?item.username:''].filter(Boolean).join(' · ')}</p></div>
    <span className={"submission-status status-"+item.status}>{item.status}</span></div>
    {item.demo_sample===1&&<small className="demo-review-label">Synthetic demo submission</small>}{item.comment&&<p><strong>Review feedback</strong> · {item.comment}</p>}
    {item.project_id?<Link className="text-link" to={'/archive/'+item.project_id}>Open archived project ↗</Link>:item.status==='approved'?<small>Archived project no longer available. Original decision retained.</small>:null}
    <details onToggle={e=>setOpen(e.currentTarget.open)}><summary>Source text</summary><ErrorLine error={evidence.error}/>
      {evidence.data?<pre className="document-preview">{evidence.data.text}</pre>:!evidence.error&&<p>Loading source…</p>}</details>
    {staff&&item.status==='pending'&&<div className="submission-actions"><label>Review feedback<textarea maxLength={4000} value={comment} onChange={e=>setComment(e.target.value)}/></label>
      <div className="toolbar"><button className="primary" disabled={busy} onClick={()=>void decide('approve')}>Approve and index</button>
        <button className="secondary" disabled={busy||!comment.trim()} onClick={()=>void decide('return')}>Return with feedback</button><button className="secondary reject-action" disabled={busy||!comment.trim()} onClick={()=>void decide('reject')}>Reject</button></div><ErrorLine error={error}/></div>}
  </article>;
}

export function Accounts(){
  const [username,setUsername]=useState(''),[password,setPassword]=useState('');
  const [role,setRole]=useState<Role>('student'),[refresh,setRefresh]=useState(0);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
  const accounts=useApi<User[]>('/auth/accounts',refresh);
  async function create(event:FormEvent){
    event.preventDefault();setBusy(true);setError('');setMessage('');
    try{await api('/auth/accounts',{username,password,role});setMessage('Created '+username+' as '+role+'.');setUsername('');setPassword('');setRefresh(v=>v+1);}
    catch(err){setError((err as Error).message);}
    finally{setBusy(false);}
  }
  return <><Heading title="Accounts" description="Provision student, faculty, and admin accounts."/>
    <div className="workflow-grid"><form className="panel form-panel" onSubmit={create}><h2>Create an account</h2>
      <label>Username<input required minLength={3} maxLength={80} autoComplete="off" value={username} onChange={e=>setUsername(e.target.value)}/></label>
      <label>Role<select value={role} onChange={e=>setRole(e.target.value as Role)}><option value="student">Student</option><option value="faculty">Faculty</option><option value="admin">Admin</option></select></label>
      <label>Password<input required minLength={12} maxLength={256} type="password" autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)}/></label>
      <ErrorLine error={error}/>{message&&<p role="status">{message}</p>}<button className="primary" disabled={busy}>Create account</button></form>
      <section className="panel form-panel align-start"><h2>Account directory</h2><ErrorLine error={accounts.error}/><dl className="findings">
        {accounts.data?.map(item=><div key={item.id}><dt>{item.username}</dt><dd>{item.role}</dd></div>)}</dl></section></div>
  </>;
}

export function Profile(){
  const {user,logout}=useAuth();
  const [current,setCurrent]=useState(''),[password,setPassword]=useState('');
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  async function update(event:FormEvent){
    event.preventDefault();setError('');setBusy(true);
    try{await api('/auth/password',{current_password:current,new_password:password});await logout();}
    catch(err){setError((err as Error).message);}
    finally{setBusy(false);}
  }
  return <><Heading title="Your account" description={user.username+' · '+user.role}/>
    <form className="panel form-panel" onSubmit={update}><h2>Change password</h2><p>Changing your password signs out every session.</p>
      <label>Current password<input required type="password" autoComplete="current-password" maxLength={256} value={current} onChange={e=>setCurrent(e.target.value)}/></label>
      <label>New password<input required type="password" autoComplete="new-password" minLength={12} maxLength={256} value={password} onChange={e=>setPassword(e.target.value)}/></label>
      <ErrorLine error={error}/><button className="primary" disabled={busy}>Update password</button>
    </form></>;
}
