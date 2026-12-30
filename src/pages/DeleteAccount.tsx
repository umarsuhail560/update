import React,{useState} from 'react';
import {deleteUser,EmailAuthProvider,reauthenticateWithCredential} from 'firebase/auth';
import {collection,deleteDoc,doc,getDocsFromServer,limit,query,where,writeBatch} from 'firebase/firestore';
import {googleAccount} from '../lib/googleAccount';
import {auth,db} from '../lib/firebase';
import {useAuth} from '../context/AuthContext';
import {Link} from 'react-router-dom';

export function DeleteAccount(){
  const {firebaseUser:user,loading}=useAuth();
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const password=user?.providerData.some(p=>p.providerId==='password');
  async function remove(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!user?.email || busy || !window.confirm('Permanently delete this account and its data? This cannot be undone.'))return;
    const form=event.currentTarget;
    setBusy(true);
    setMessage('');
    let verified=false;
    try{
      if(password){
        const credential=EmailAuthProvider.credential(user.email,String(new FormData(form).get('password')));
        form.reset();
        await reauthenticateWithCredential(user,credential);
      }else await googleAccount(user);
      verified=true;
      for(const [name,field] of [['feedback','senderUid'],['scans','userId']]){
        const records=query(collection(db,name),where(field,'==',user.uid),limit(100));
        while(true){
          const page=await getDocsFromServer(records);
          if(page.empty)break;
          const batch=writeBatch(db);
          page.forEach(item=>batch.delete(item.ref));
          await batch.commit();
        }
      }
      await deleteDoc(doc(db,'users',user.uid));
      localStorage.removeItem('nutriscan_scans_'+user.uid);
      await deleteUser(user);
      setMessage('Your account has been deleted.');
    }catch{
      setMessage(verified?'Deletion did not finish. Some records may already be removed. Reconnect and retry or contact support.':'Could not verify your identity. Check your sign-in and connection.');
    }finally{setBusy(false)}
  }
  return <section className="mx-auto max-w-lg p-6 space-y-4 text-slate-800 dark:text-slate-100">
    <h1 className="text-xl font-bold">Delete your NutriScan AI account</h1>
    <p>This permanently removes your sign-in, profile, preferences, saved scans, favorites and feedback. Guest data and local caches on other devices are separate. Clear app or browser storage on those devices.</p>
    {message && <p role="status">{message}</p>}
    {loading ? 'Loading…' : user ? <form onSubmit={remove} className="space-y-4">
      <p>{user.email}</p>
      {password && <label>Confirm your password<input required type="password" autoComplete="current-password" name="password" className="block w-full rounded border p-3 text-black bg-white"/></label>}
      <button disabled={busy} className="rounded-xl bg-red-700 text-white p-3">{busy?'Deleting…':'Delete account permanently'}</button>
    </form> : !message && <Link className="block underline" to="/login">Sign in, then open Settings → Delete account</Link>}
    <Link className="block underline" to="/settings">Back to settings</Link>
  </section>
}
