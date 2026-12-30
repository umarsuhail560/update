import {androidUpdate, feed, releases} from '../lib/androidUpdate';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { useEffect, useState } from 'react';
import { useLocation, Link } from 'react-router-dom';
import { ArrowUpCircle } from 'lucide-react';
import release from '../release.json';

const android = Capacitor.getPlatform() === 'android';
const direct = android && !release.playDistribution;
const play = registerPlugin<{
  check(): Promise<{available:boolean; code:number; immediate:boolean}>;
  start(): Promise<void>;
}>('PlayUpdates');
const store = 'https://play.google.com/store/apps/details?id=com.nutriscan.ai';
type Status = 'checking'|'current'|'available'|'offline';

export function VersionPanel({settings=false}:{settings?:boolean}) {
  const {pathname}=useLocation();
  const [status,setStatus]=useState<Status>('checking');
  const [next,setNext]=useState<{version:string; notes:string[]; url?:string}>();
  const [retry,setRetry]=useState(0);
  const [dismissed,setDismissed]=useState(false);
  const [useStore,setUseStore]=useState(false);
  const visible=settings || pathname!=='/settings';

  useEffect(()=>{
    if (!visible) return;
    let active=true, generation=0;
    let lastCheck=0;
    async function check(force=false) {
      if (direct && !force && Date.now()-lastCheck<300000) return;
      lastCheck=Date.now();
      const id=++generation;
      try {
        let available=false, code=0, fallback=false;
        if (direct) {
          const response=await fetch(feed,{cache:'no-cache',signal:AbortSignal.timeout(12000)});
          if(!response.ok) throw Error('Release service unavailable');
          const update=androidUpdate(await response.json(),release.version);
          if(active && id===generation){
            setNext(update);
            setStatus(update?'available':'current');
          }
          return;
        }
        if (android) {
          const info=await play.check();
          available=info.available;
          fallback=!info.immediate;
          code=info.code;
        } else {
          const reg=await navigator.serviceWorker?.getRegistration();
          if (!reg) throw Error('Unavailable');
          if(force && !reg.waiting) await reg.update();
          available=!!reg.waiting && !!navigator.serviceWorker.controller;
        }
        if(!active || id!==generation) return;
        setNext(undefined);
        setUseStore(fallback);
        setStatus(available?'available':'current');
        if(!available) return;
        const url=android?'https://nutri-scan-ai-olive.vercel.app/release.json':'/release.json';
        const data=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(6000)}).then(r=>r.json()).catch(()=>null);
        if(active && id===generation && data?.code>release.code && (!android || code===data.code)
          && typeof data.version==='string' && Array.isArray(data.notes) && data.notes.every((n:unknown)=>typeof n==='string')) setNext(data);
      } catch {
        if(active && id===generation) setStatus('offline');
      }
    }
    const refresh=()=>void check(true);
    const focus=()=>void check(!direct);
    void check(true);
    window.addEventListener('nutriscan-update',refresh);
    window.addEventListener('online',refresh);
    window.addEventListener('focus',focus);
    return ()=>{
      active=false;
      window.removeEventListener('nutriscan-update',refresh);
      window.removeEventListener('online',refresh);
      window.removeEventListener('focus',focus);
    };
  },[retry,visible]);

  async function apply(){
    try {
      if(android) return await play.start();
      const reg=await navigator.serviceWorker.getRegistration();
      if(!reg?.waiting) { setRetry(n=>n+1); return; }
      navigator.serviceWorker.addEventListener('controllerchange',()=>window.location.reload(),{once:true});
      reg.waiting.postMessage({type:'SKIP_WAITING'});
    } catch {
      if(android) setUseStore(true);
      else setStatus('offline');
    }
  }

  if(!visible) return null;
  const available=status==='available';
  if(!settings) return available && !dismissed ? (
    <aside className="flex items-center justify-center gap-4 bg-blue-950 text-white text-sm" role="status">
      <Link className="p-3 underline" to="/settings">Update available · See what’s new</Link>
      <button className="p-3" onClick={()=>setDismissed(true)}>Later</button>
    </aside>
  ) : null;
  const action="inline-block py-3 px-4 rounded-xl bg-blue-700 text-white font-semibold";
  return <section className="rounded-3xl p-5 bg-slate-900 text-white space-y-3 text-sm">
    <h3 className="flex items-center gap-2 font-bold text-lg"><ArrowUpCircle/> App version {release.version}</h3>
    <p role="status" className="text-sky-200">{available?'Update available '+(next?.version||''):
      status==='checking'?'Checking for updates…':status==='offline'?'Update check unavailable':'No update found'}</p>
    <details open={available}>
      <summary className="cursor-pointer py-2">{available && next?'What’s new in '+next.version:'In this version'}</summary>
      <ul className="list-disc ps-5 space-y-1">{(available && next?next:release).notes.map(note=><li key={note}>{note}</li>)}</ul>
    </details>
    {direct && available && next?.url ?
      <a className={action} href={next.url} target="_blank" rel="noopener noreferrer">Download signed APK</a> :
      !direct && android && (useStore && available || status==='offline') ?
      <a href={store} className={action}>Open Google Play</a> :
      available ? <button className={action} onClick={apply}>Update now</button> :
      <button className={action} disabled={status==='checking'} onClick={()=>{setStatus('checking');setRetry(n=>n+1)}}>Check for updates</button>}
    {direct && <p className="text-xs text-slate-200">Android test channel · Open the downloaded APK and tap Update. <a href={releases} target="_blank" rel="noopener noreferrer" className="underline">All releases</a></p>}
  </section>;
}
