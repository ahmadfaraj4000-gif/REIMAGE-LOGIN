import React,{useEffect,useRef,useState} from 'react';
import {supabase} from './supabaseClient';
export default function SystemDocuments({orderId}){
 const [rows,setRows]=useState([]),[message,setMessage]=useState(''),[opened,setOpened]=useState(null);
 const dialog=useRef(null),frame=useRef(null);
 useEffect(()=>{
   let active=true;
   async function load(){
     const {data,error}=await supabase.from('system_documents').select('id,title,created_at').eq('order_id',orderId).order('created_at',{ascending:false});
     if(active){setMessage(error?'Your project documents could not load.':'');if(data)setRows(data);}
   }
   load();const timer=setInterval(load,30000);return()=>{active=false;clearInterval(timer);};
 },[orderId]);
 async function open(row){
   const {data,error}=await supabase.from('system_documents').select('html').eq('order_id',orderId).eq('id',row.id).single();
   if(error){setMessage('Unable to open this document.');return;}
   setOpened({...row,html:data.html});dialog.current.showModal();
 }
 return <>{rows.length>0 && <section className="system-file-list"><h3>Agreement and invoices</h3>{rows.map(row=><button key={row.id} className="btn btn-light" onClick={()=>open(row)}>{row.title} · {new Date(row.created_at).toLocaleDateString()}</button>)}</section>}{message && <p role="status">{message}</p>}
 <dialog className="system-signature" ref={dialog} aria-label={opened?.title||'Project document'} onClose={()=>setOpened(null)}>{opened && <><header><h2>{opened.title}</h2><button onClick={()=>dialog.current.close()}>Close</button></header><iframe style={{height:'62dvh'}} ref={frame} title={opened.title} sandbox="allow-same-origin allow-modals" srcDoc={opened.html}/><button onClick={()=>frame.current.contentWindow.print()}>Print or save PDF</button></>}</dialog></>;
}
