import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { api, type Project } from './api';
import { ErrorLine } from './ui';

export function DeleteProject({project,onDeleted}:{project:Pick<Project,'id'|'title'|'dataset'>;onDeleted:()=>void}){
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  async function remove(){
    if(!window.confirm('Permanently delete "'+project.title+'"?\n\nThis removes the archived record, source documents, search index, relationships and saved extension roadmaps. Submission decisions and feedback are retained. This cannot be undone.'))return;
    setBusy(true);setError('');
    try{await api('/projects/'+project.id,undefined,'DELETE');onDeleted();}
    catch(err){setError((err as Error).message);}finally{setBusy(false);}
  }
  return <div><button className="secondary reject-action" disabled={busy} onClick={()=>void remove()}><Trash2 size={15}/>{busy?'Deleting…':'Delete project'}</button><ErrorLine error={error}/></div>;
}
