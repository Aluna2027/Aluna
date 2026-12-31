'use client';
import {useRef,useState} from 'react';
import Link from 'next/link';
import {contributionTypes,resultKeys} from '@/lib/contributions';
import {uploadContributionEvidence} from '@/lib/contribution-evidence-upload';
import {boundedFetch} from '@/lib/mobile-fetch';
type Actor={id:string;name:string;kind:string};
type Project={id:string;name:string;city_id:string|null;community_id?:string|null;location?:string;owner_actor_id?:string;steward_actor_ids?:string[]};
export function PR43ContributionForm({actors,missions,communities,cityNames,initial}:{actors:Actor[];missions:Project[];communities:Project[];cityNames:Record<string,string>;initial:{actor?:string;mission?:string;community?:string}}){
 const [actor,setActor]=useState(initial.actor&&actors.some(a=>a.id===initial.actor)?initial.actor:actors[0]?.id??'');
 const [mission,setMission]=useState(initial.mission??'');
 const [community,setCommunity]=useState(initial.community??'');
 const [types,setTypes]=useState<string[]>(['data']);
 const [natures,setNatures]=useState<Record<string,string>>({});
 const [busy,setBusy]=useState(false);
 const [saved,setSaved]=useState(false);
 const [error,setError]=useState('');
 const [uncertain,setUncertain]=useState(false);
 const inFlight=useRef(false);
 const evidence=useRef<{submission:string;files:{type:string;file:File}[]}|null>(null);
 const m=missions.find(x=>x.id===mission),c=communities.find(x=>x.id===community);
 const city=m?.city_id??c?.city_id??null;
 const possibleMissions=missions.filter(x=>!community||x.community_id===community);
 const possibleCommunities=communities.filter(x=>!mission||m?.community_id===x.id);
 const availableTypes=contributionTypes.filter(t=>t.value==='complete_sdg_mission'?Boolean(m&&m.owner_actor_id===actor):t.value==='complete_wifi_community'?Boolean(c&&c.steward_actor_ids?.includes(actor)):true);
 const fields='mt-1 w-full rounded-xl border border-line bg-panel-raised p-3';
 const today=new Date().toISOString().slice(0,10);
 async function uploadRemaining(){
  const attempt=evidence.current;
  if(!attempt)return;
  while(attempt.files.length){
   const {type,file}=attempt.files[0];
   const media=new FormData();
   media.set('submission',attempt.submission);media.set('type',type);media.set('file',file);
   await uploadContributionEvidence(media);
   attempt.files.shift();
  }
  evidence.current=null;
  window.location.assign('/contributions?status=created');
 }
 async function retryEvidence(){
  if(inFlight.current||!evidence.current)return;
  inFlight.current=true;setBusy(true);setError('');
  try{await uploadRemaining();}
  catch(e){setError(e instanceof Error?e.message:'Evidence could not be confirmed.');}
  finally{inFlight.current=false;setBusy(false);}
 }
 async function submit(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();if(inFlight.current||saved||uncertain||!actor||(!mission&&!community)||!types.length)return;
  if(!navigator.onLine){setError('Reconnect before recording the contribution.');return;}
  inFlight.current=true;
  setBusy(true);setError('');
  let awaitingContribution=false;
  const fd=new FormData(e.currentTarget);
  try{
   const items=types.map(type=>{
    const title=String(fd.get(type+'_title')||'').trim(),description=String(fd.get(type+'_description')||'').trim(),date=String(fd.get(type+'_date')||today);
    const details:Record<string,string>={},metrics:{key:string;quantity:number;unit:string;reference?:string;indicator?:string;sdgs?:number[]}[]=[];
    for(const k of ['hours','skill','completion_status','operational','reference','indicator','period','currency','nature','amount','paid_by','funding_source','payment_reference','research_output','research_measurable','research_indicator','research_value','research_unit','research_period','research_method']){const v=String(fd.get(type+'_'+k)||'').trim();if(v)details[k]=v;}
    if(type==='data'){
     for(const metric of resultKeys){
      const v=String(fd.get('data_'+metric.key)||'').trim();
      if(v!=='')metrics.push({key:metric.key,quantity:Number(v),unit:metric.unit,reference:String(fd.get('data_reference')||'').trim()||undefined,indicator:metric.key==='sdg_metrics'?String(fd.get('data_indicator')||''):undefined,sdgs:metric.key==='sdg_metrics'?fd.getAll('data_sdg').map(Number):undefined});
     }
    } else if(type==='time')metrics.push({key:'volunteer_hours',quantity:Number(fd.get('time_hours')),unit:'hours'});
    else if(type==='skills')metrics.push({key:'skills_contributed',quantity:1,unit:'contributions'});
    else if(type==='complete_sdg_mission')metrics.push({key:'mission_completed',quantity:1,unit:'mission'});
    else if(type==='complete_wifi_community')metrics.push({key:'wifi_completed',quantity:1,unit:'community'});
    else metrics.push({key:'contribution_verified',quantity:1,unit:'contribution'});
    return {type,title,description,date,details,metrics};
   });
   awaitingContribution=true;
   const send=boundedFetch(window.fetch.bind(window));
   const res=await send('/api/pr43/contributions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({actor,mission:mission||null,community:community||null,items})});
   const result=await res.json();
   if(!res.ok){
    if(res.status>=400&&res.status<500)awaitingContribution=false;
    throw Error(result.error||'Could not record the contribution.');
   }
   if(typeof result.submission!=='string'||!result.submission)throw Error('The contribution result could not be confirmed.');
   awaitingContribution=false;
   setSaved(true);
   const inputs=types.flatMap(type=>Array.from(fd.getAll(type+'_files')).filter(x=>x instanceof File && x.size>0).map(x=>({type,file:x as File})));
   evidence.current={submission:result.submission,files:inputs};
   await uploadRemaining();
  }catch(e){
   setUncertain(awaitingContribution);
   setError(awaitingContribution?'Check your contributions before sending again. The first submission may already be recorded.':e instanceof Error?e.message:'Unexpected error');
  }finally{inFlight.current=false;setBusy(false);}
 }
 return <form onSubmit={submit} className="max-w-3xl space-y-5">
  {error&&<p role="alert" className="rounded-xl border border-red-700 p-3 text-red-300">{error}{(saved||uncertain)&&<Link className="ml-2 underline" href="/contributions">View contributions</Link>}</p>}
  {saved&&error&&evidence.current&&<button type="button" disabled={busy} className="text-gold underline" onClick={()=>void retryEvidence()}>Retry the original attachments</button>}
  <label className="block text-sm">Wi-Fi Mesh Community<select className={fields} value={community} onChange={e=>{setCommunity(e.target.value);if(e.target.value&&m?.community_id!==e.target.value)setMission('')}}><option value="">No community selected</option>{possibleCommunities.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
  <label className="block text-sm">SDG Mission<select className={fields} value={mission} onChange={e=>{setMission(e.target.value);if(e.target.value&&c?.id!==missions.find(x=>x.id===e.target.value)?.community_id)setCommunity('')}}><option value="">No mission selected</option>{possibleMissions.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
  <label className="block text-sm">City<input className={fields} readOnly value={city?cityNames[city]??'Linked project city':m?.location??'Determined from selected project'} /></label>
  <p className="text-xs text-muted">Select a Wi-Fi Mesh Community and/or SDG Mission. When both are selected they must belong to the same project.</p>
  <label className="block text-sm">Contribute as *<select required className={fields} value={actor} onChange={e=>setActor(e.target.value)}>{actors.map(v=><option key={v.id} value={v.id}>{v.name} · {v.kind}</option>)}</select></label>
  <fieldset className="space-y-3"><legend className="font-semibold text-ink">Contribution types * (select multiple)</legend><div className="grid gap-3 sm:grid-cols-2">{availableTypes.map(t=><label key={t.value} className="flex items-center gap-3 rounded-xl border border-line p-3 text-sm"><input type="checkbox" checked={types.includes(t.value)} onChange={e=>setTypes(old=>e.target.checked?[...old,t.value]:old.filter(x=>x!==t.value))}/>{t.label}</label>)}</div></fieldset>
  {types.map(type=><section key={type} className="space-y-3 rounded-2xl border border-line bg-panel p-4"><h3 className="font-semibold text-gold">{contributionTypes.find(t=>t.value===type)?.label}</h3>
   <label className="block text-sm">Title *<input className={fields} name={type+'_title'} required minLength={3} maxLength={160}/></label>
   <label className="block text-sm">Description *<textarea className={fields} name={type+'_description'} required minLength={10} maxLength={3000} rows={3}/></label>
   <label className="block text-sm">Date contribution *<input type="date" className={fields} name={type+'_date'} defaultValue={today} required/></label>
   {type==='data'&&<><p className="text-sm text-muted">Report the latest concurrent connections, active installed nodes and women who have formally become owners. Leave unmeasured fields empty. These values count only after independent verification.</p><div className="grid gap-3 sm:grid-cols-2">{resultKeys.map(metric=><label key={metric.key} className="block text-sm">{metric.label}<input type="number" min="0" step={metric.key==='money_invested'?'0.01':'1'} name={'data_'+metric.key} className={fields} placeholder="Not measured"/></label>)}</div>
    <label className="block text-sm">Measurement batch / invoice reference<input name="data_reference" maxLength={200} className={fields} placeholder="Unique source reference required for network counts and invested money"/></label>
    <label className="block text-sm">SDG indicator<input name="data_indicator" maxLength={200} className={fields} placeholder="For example: indicator 4.4.1"/></label>
    <fieldset><legend className="text-sm">Related SDGs (select multiple)</legend><div className="grid grid-cols-3 gap-2">{Array.from({length:17},(_,i)=>i+1).map(n=><label key={n} className="text-sm"><input name="data_sdg" type="checkbox" value={n} className="mr-2"/>SDG {n}</label>)}</div></fieldset>
   </>}
   {type==='time'&&<label className="block text-sm">Volunteer Hours *<input className={fields} type="number" min="0.25" max="100000" step="0.25" name="time_hours" required/></label>}
   {type==='skills'&&<label className="block text-sm">Skill performed *<input className={fields} name="skills_skill" required/></label>}
   {['equipment','services','materials','research'].includes(type)&&<>
    <p className="text-sm text-muted">Record actual project spending separately from the value of goods or services donated in kind. Donated value is never counted as project expenditure.</p>
    <label className="block text-sm">Contribution nature *<select className={fields} name={type+'_nature'} required value={natures[type]??'purchased'} onChange={e=>setNatures(old=>({...old,[type]:e.target.value}))}><option value="purchased">Purchased (money spent)</option><option value="donated_in_kind">Donated in kind</option><option value="provided_free">Provided free of charge</option></select></label>
    <div className="grid gap-3 sm:grid-cols-2">
     <label className="block text-sm">Currency *<select className={fields} name={type+'_currency'} required><option value="EUR">EUR (€)</option><option value="USD">USD ($)</option></select></label>
     <label className="block text-sm">Paid amount or contribution value *<input className={fields} name={type+'_amount'} type="number" min="0" max="1000000000" step="0.01" required placeholder="0.00" readOnly={natures[type]==='provided_free'} value={natures[type]==='provided_free'?'0':undefined}/></label>
    </div>
    <label className="block text-sm">Paid by / Provided by<input className={fields} name={type+'_paid_by'} required={(natures[type]??'purchased')==='purchased'} maxLength={160} placeholder="Name of paying or providing party"/></label>
    <label className="block text-sm">Funding source (for paid expenses)<select className={fields} name={type+'_funding_source'} required={(natures[type]??'purchased')==='purchased'} defaultValue=""><option value="">Select funding source</option><option value="fundraising">Fundraising</option><option value="invested_funds">Invested funds</option><option value="other">Other</option></select></label>
    <label className="block text-sm">Invoice / payment / delivery reference<input className={fields} name={type+'_payment_reference'} required={(natures[type]??'purchased')==='purchased'} maxLength={200}/></label>
   </>}
   {type==='research'&&<>
    <label className="block text-sm">Research output *<select name="research_research_output" required className={fields}><option value="dataset">Dataset</option><option value="report">Report</option><option value="study">Study</option><option value="sdg_measurement">SDG Measurement</option></select></label>
    <label className="block text-sm">Produces measurable impact data?<select name="research_research_measurable" className={fields} defaultValue="no"><option value="no">No</option><option value="yes">Yes — provide measurement details</option></select></label>
    <label className="block text-sm">Related SDG indicator (if applicable)<input name="research_research_indicator" className={fields} maxLength={200} placeholder="e.g. 9.c.1"/></label>
    <div className="grid gap-3 sm:grid-cols-2">
     <label className="block text-sm">Measured value<input name="research_research_value" className={fields} type="number" step="any" min="0"/></label>
     <label className="block text-sm">Measurement unit<input name="research_research_unit" className={fields} maxLength={60}/></label>
    </div>
    <label className="block text-sm">Measurement period<input name="research_research_period" className={fields} maxLength={100}/></label>
    <label className="block text-sm">Method / source reference<input name="research_research_method" className={fields} maxLength={200}/></label>
    <p className="text-xs text-muted">Research measurements are recorded as source evidence. A verified Data record is still needed before the related Impact metric can be counted.</p>
   </>}
   {type==='complete_sdg_mission'||type==='complete_wifi_community'?<><p className="text-sm">Only the project creator or steward can submit project completion.</p><fieldset className="space-y-2"><legend className="text-sm">Were the objectives achieved? *</legend>{['all','partial','none'].map(x=><label key={x} className="block text-sm"><input type="radio" name={type+'_completion_status'} value={x} required className="mr-2"/>{x==='all'?'All objectives achieved':x==='partial'?'Partially achieved':'Not achieved'}</label>)}</fieldset>{type==='complete_wifi_community'&&<label className="block text-sm">Network operational?<select name={type+'_operational'} className={fields}><option value="yes">Yes</option><option value="no">Not yet</option></select></label>}</>:null}
   <label className="block text-sm">Photos, videos and files (multiple)<input type="file" name={type+'_files'} multiple accept="image/*,video/mp4,video/webm,video/quicktime,.pdf,.doc,.docx,.xls,.xlsx" className={fields}/></label>
  </section>)}
  <button disabled={busy||saved||uncertain||!actor||(!mission&&!community)||!types.length} className="rounded-xl bg-gold px-5 py-3 font-semibold text-navy disabled:opacity-50">{busy?'Recording…':saved?'Contribution recorded':'Record Contribution'}</button>
 </form>;
}
