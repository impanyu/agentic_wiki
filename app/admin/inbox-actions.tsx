'use client';
import {useState} from 'react';
// Answer a message from the manager (the answer goes back to it as a request), or close it without one.
export function InboxActions({id}:{id:string}){
 const [note,setNote]=useState('');const [busy,setBusy]=useState(false);const [error,setError]=useState('');
 const send=async(reply:string)=>{
  setBusy(true);setError('');
  try{const r=await fetch('/api/admin/inbox',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,reply})});
   if(!r.ok)throw Error(((await r.json().catch(()=>({}))) as {error?:string}).error||'Could not save.');location.reload();}
  catch(e){setError((e as Error).message);setBusy(false);}
 };
 return <div className="adm-actions">
  <input value={note} onChange={e=>setNote(e.target.value)} placeholder="Your answer to the manager" maxLength={4000}/>
  <button type="button" disabled={busy||!note.trim()} onClick={()=>send(note)}>Answer</button>
  <button type="button" disabled={busy} className="quiet" onClick={()=>send('')}>Close without answer</button>
  {error&&<span className="adm-error" role="alert">{error}</span>}
 </div>;
}
