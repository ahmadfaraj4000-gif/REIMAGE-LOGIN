import React,{useEffect,useRef} from 'react';
import {supabase} from './supabaseClient';
import {element,field,tracker,updateProject,billing,money} from './project-tracker';

export default function SystemProject({orderId}){
 const host=useRef(null);
 useEffect(()=>{
   let active=true,last='',running=false;
   async function refresh(){
     if(running || !active)return;
     running=true;
     try{
       const result=await supabase.from('system_projects').select('*,system_updates(*)').eq('order_id',orderId).single();
       if(!active)return;
       if(result.error){if(!last)host.current.textContent='Loading your project tracker. Please refresh if it does not appear.';return;}
       const p=result.data;
       if(p.step===5 && p.invoice_id){
         const sync=await billing(supabase,p,'sync').catch(()=>null);
         if(sync?.paid){last='';return;}
       }
       if(!active)return;
       const snapshot=JSON.stringify(p);if(snapshot===last)return;last=snapshot;
       const {card,next,button,status}=tracker(p,p.system_updates);
       async function advance(action,message=''){await updateProject(supabase,p,action,{message});await refresh();}
       if(p.step===4){
         button(next,'Approve for launch',()=>advance('approve'));
         const remarks=field(next,'Requested changes','textarea');remarks.maxLength=2000;
         button(next,'Request changes',()=>{if(!remarks.value.trim())throw new Error('Describe the change you need.');return advance('revise',remarks.value.trim());});
       }
       if(p.step===5)button(next,'Review final payment',async()=>{
         const quote=await billing(supabase,p,'quote');if(quote.paid)return refresh();
         const controls=element('div');next.querySelector('.invoice-controls')?.remove();controls.className='invoice-controls';
         controls.append(element('p','Billing contact: '+quote.contact));
         controls.append(element('p','Final amount including applicable tax: '+money(quote.total)));
         button(controls,'Pay '+money(quote.total)+' with deposit card',async()=>{
           const result=await billing(supabase,p,'pay',quote.total);
           if(result.paid)await refresh();else status.textContent=result.message || 'Awaiting payment confirmation.';
         });
         if(quote.hosted){const link=element('a','Use another card or verify payment with Stripe');link.href=quote.hosted;controls.append(link);}
         next.append(controls);
       });
       host.current.replaceChildren(card);
     }finally{running=false;}
   }
   refresh();const timer=setInterval(refresh,15000);window.addEventListener('focus',refresh);
   return ()=>{active=false;clearInterval(timer);window.removeEventListener('focus',refresh);};
 },[orderId]);
 return <div ref={host}>Loading project tracker…</div>;
}
