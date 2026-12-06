import React,{useEffect,useRef,useState} from 'react';
import TopicSelect from './TopicSelect';
import {supabase} from './supabaseClient';

const issues=['Page or link','Mobile layout','Contact form or notifications','Checkout or payments','Portal or sign-in','Domain or website offline','Content update','Other issue'];
const pageSize=8;
export default function Maintenance({userId}){
 const [projects,setProjects]=useState(null),[project,setProject]=useState(''),[issue,setIssue]=useState(''),[details,setDetails]=useState('');
 const [rows,setRows]=useState([]),[page,setPage]=useState(0),[revision,refresh]=useState(0),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const attempt=useRef(null);
 useEffect(()=>{let active=true;
   supabase.from('system_projects').select('id,title,store_orders!inner(business_name,customer_id)').eq('store_orders.customer_id',userId).order('id').then(({data,error})=>{
     if(!active)return;if(error){setNotice('Your projects could not be loaded.');return;}
     const choices=data.map(p=>({value:p.id,label:[p.store_orders.business_name,p.title].filter(Boolean).join(' · ')}));setProjects(choices);
     if(choices.length===1)setProject(choices[0].value);
   });return ()=>{active=false;};
 },[userId]);
 useEffect(()=>{if(!projects?.length)return;let active=true;
   supabase.from('system_maintenance_requests').select('id,project_id,category,description,status,created_at').in('project_id',projects.map(p=>p.value)).order('created_at',{ascending:false}).order('id').range(page*pageSize,(page+1)*pageSize).then(({data,error})=>{
     if(!active)return;if(error)setNotice('Request history could not be loaded.');else setRows(data);
   });return ()=>{active=false;};
 },[projects,page,revision]);
 async function submit(e){
   e.preventDefault();if(busy)return;if(!project||!issue||!details.trim()){setNotice('Choose a project and issue, then describe the request.');return;}
   const payload={project,issue,details:details.trim()},key=JSON.stringify(payload);
   if(attempt.current?.key!==key)attempt.current={key,id:crypto.randomUUID()};
   setBusy(true);
   try{const {error}=await supabase.rpc('system_request_maintenance',{...payload,request_id:attempt.current.id});if(error)throw error;
     attempt.current=null;setDetails('');setIssue('');setPage(0);refresh(n=>n+1);setNotice('Your maintenance request has been sent.');
   }catch{setNotice('We couldn’t confirm submission. Try again to check the same request.');}finally{setBusy(false);}
 }
 return <section><h1>Maintenance</h1><div className="maintenance-layout">
 <section className="workspace-card"><h2>New request</h2>{projects===null?<p>Loading projects…</p>:!projects.length?<p>Your system projects will appear here after checkout.</p>:<form className="message-composer" onSubmit={submit}>
 <TopicSelect label="Project" value={project} onChange={setProject} options={projects} placeholder="Choose a project"/>
 <TopicSelect label="Issue" value={issue} onChange={setIssue} options={issues} placeholder="Choose an issue"/>
 <label className="composer-field">Request details<textarea className="composer-control" value={details} maxLength={4000} required onChange={e=>setDetails(e.target.value)} placeholder="Which page is affected? Describe what happened or what you’d like updated."/></label>
 <div className="action-row"><button className="btn btn-primary" disabled={busy}>{busy?'Sending…':'Send maintenance request'}</button></div></form>}
 <p role="status">{notice}</p></section>
 <section className="workspace-card"><h2>My requests</h2>{rows.length===0?<p>Your submitted requests and their status will appear here.</p>:rows.slice(0,pageSize).map(r=><article className="maintenance-ticket" key={r.id}>
 <header><h3>{r.category}</h3><span>{r.status}</span></header><small>{projects?.find(p=>p.value===r.project_id)?.label} · {new Date(r.created_at).toLocaleDateString()}</small><p>{r.description}</p></article>)}
 {(page>0||rows.length>pageSize)&&<nav className="action-row" aria-label="Request pages"><button className="btn" disabled={!page} onClick={()=>setPage(page-1)}>Previous</button> Page {page+1} <button className="btn" disabled={rows.length<=pageSize} onClick={()=>setPage(page+1)}>Next</button></nav>}</section>
 </div></section>;
}
