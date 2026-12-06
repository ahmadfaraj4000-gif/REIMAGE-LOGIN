import React,{useEffect,useRef,useState} from 'react';
import {supabase} from './supabaseClient';
export default function SystemDocuments({orderId}){
 const [rows,setRows]=useState([]),[message,setMessage]=useState(''),[opened,setOpened]=useState(null);
 const [downloading,setDownloading]=useState(null);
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
 async function download(row){
   setDownloading(row.id);
   try {
     const {data,error}=await supabase.functions.invoke('project-document',{body:{id:row.id,orderId}});
     if(error || !(data instanceof Blob))throw new Error('Download failed');
     const url=URL.createObjectURL(data);
     const link=document.createElement('a');
     link.href=url;link.download=row.title+' - '+row.created_at.slice(0,10)+'.pdf';
     document.body.append(link);link.click();link.remove();
     setTimeout(()=>URL.revokeObjectURL(url),60000);
     setMessage('');
   }catch{setMessage('Your PDF could not be downloaded. Please try again.');}
   finally{setDownloading(null);}
 }
 return <>{rows.length>0 && <section className="system-file-list"><h3>Agreement and invoices</h3>
   {rows.map(row=><div className="system-file-row" key={row.id}>
     <div><strong>{row.title}</strong><small>{new Date(row.created_at).toLocaleDateString()}</small></div>
     <div className="system-file-actions">
       <button className="btn btn-light" aria-label={'Open '+row.title} onClick={()=>open(row)}>Open</button>
       <button className="btn btn-light" aria-label={'Download '+row.title+' as PDF'} disabled={downloading!==null} onClick={()=>download(row)}>{downloading===row.id?'Preparing PDF…':'Download PDF'}</button>
     </div>
   </div>)}</section>}{message && <p role="status">{message}</p>}
 <dialog className="system-signature" ref={dialog} aria-label={opened?.title||'Project document'} onClose={()=>setOpened(null)}>{opened && <><header><h2>{opened.title}</h2><button onClick={()=>dialog.current.close()}>Close</button></header><iframe style={{height:'62dvh'}} ref={frame} title={opened.title} sandbox="allow-same-origin allow-modals" srcDoc={opened.html}/><button onClick={()=>frame.current.contentWindow.print()}>Print or save PDF</button></>}</dialog></>;
}
