import SystemDocuments from './SystemDocuments';
import React,{useEffect,useRef} from 'react';
import {stripeClient,appearance} from './branded-checkout';
import {supabase} from './supabaseClient';
import {element,field,tracker,updateProject,billing,money,isMidpoint,reviewLabel} from './project-tracker';

export default function SystemProject({orderId,businessName,customerName}){
 const host=useRef(null);
 useEffect(()=>{
   let active=true,last='',running=false,cardElement;
   async function refresh(){
     if(running || !active)return;
     running=true;
     try{
       const result=await supabase.from('system_projects').select('*,system_updates(*),system_demo_notes(*)').eq('order_id',orderId).single();
       if(!active)return;
       if(result.error){if(!last)host.current.textContent='Loading your project tracker. Please refresh if it does not appear.';return;}
       const p=result.data;
       if(p.step===5 && (isMidpoint(p)?p.midpoint_invoice_id:p.invoice_id)){
         const sync=await billing(supabase,p,'sync').catch(()=>null);
         if(sync?.paid){const {data:updated}=await supabase.from('system_projects').select('step,paid_at,midpoint_paid_at,first_monthly_charge_at').eq('id',p.id).single();if(updated)Object.assign(p,updated);}
       }
       if(!active)return;
       const snapshot=JSON.stringify({...p,invoice_id:undefined,midpoint_invoice_id:undefined});if(snapshot===last)return;last=snapshot;
       const {card,next,button,status}=tracker(p,p.system_updates);
       if(businessName){
         const heading=card.querySelector('h2');heading.textContent=businessName;
         heading.after(element('p',[customerName,p.title].filter(Boolean).join(' · ')));
       }
       async function advance(action,message=''){await updateProject(supabase,p,action,{message});await refresh();}
       if(p.step===4){
         button(next,reviewLabel(p)==='Final approval'?'Approve finished website':'Approve '+reviewLabel(p).toLowerCase(),()=>advance('approve'));

       }
       if(p.step===5)button(next,isMidpoint(p)?'Pay second installment · 30%':'Pay final installment · '+(p.setup_plan==='40-60'?'60%':'30%'),async()=>{
         const quote=await billing(supabase,p,'quote');if(quote.paid)return refresh();
         const controls=element('div');next.querySelector('.invoice-controls')?.remove();controls.className='invoice-controls';
         controls.append(element('p','Billing contact: '+quote.contact));
         controls.append(element('p','Installment including applicable tax: '+money(quote.total)));
         button(controls,'Pay '+money(quote.total)+' with deposit card',async()=>{
           const result=await billing(supabase,p,'pay',quote.total);
           if(result.paid)await refresh();else status.textContent=result.message || 'Awaiting payment confirmation.';
         });
         if(quote.clientSecret)button(controls,'Use another card or verify payment',async()=>{
           if(controls.querySelector('.balance-card-fields'))return;
           const stripe=await stripeClient(quote.publishableKey);
           const elements=stripe.elements({clientSecret:quote.clientSecret,appearance});
           cardElement?.destroy();
           const slot=element('div',null,'balance-card-fields');controls.append(slot);
           cardElement=elements.create('payment',{fields:{billingDetails:'never'},wallets:{link:'never'}});cardElement.mount(slot);
           button(controls,'Confirm payment · '+money(quote.total),async()=>{
             const result=await stripe.confirmPayment({elements,redirect:'if_required',confirmParams:{
               return_url:location.origin+'/?order='+encodeURIComponent(orderId),payment_method_data:{billing_details:quote.billingDetails}}});
             if(result.error)throw new Error(result.error.message);
             status.textContent='Confirming payment…';await refresh();
           });
         });
         next.append(controls);
       });
       const demos=(p.system_updates||[]).filter(u=>['review','demo_payment'].includes(u.mail_kind)||/ ready for customer review[.] https:\/\//.test(u.body)).sort((a,b)=>b.created_at.localeCompare(a.created_at));
       if(demos.length){
         const section=element('section',null,'demo-feedback');section.append(element('h3','Demo notes'));
         for(const [i,demo] of demos.entries()){
           const panel=element('details');panel.open=i===0;
           const title=demo.body.split(' ready for customer review')[0];
           panel.append(element('summary',title+' · '+new Date(demo.created_at).toLocaleDateString()));
           const link=demo.body.match(/https:\/\/[^\s]+/)?.[0];
           if(link){const open=element('a','Open demo');open.href=link;open.target='_blank';open.rel='noopener noreferrer';panel.append(open);}
           for(const n of (p.system_demo_notes||[]).filter(n=>n.demo_id===demo.id).sort((a,b)=>a.created_at.localeCompare(b.created_at))){
             panel.append(element('small',new Date(n.created_at).toLocaleString()),element('p',n.body));
           }
           const remarks=field(panel,'Notes for '+title,'textarea');remarks.maxLength=2000;
           const draftKey='demo-note:'+demo.id;remarks.value=sessionStorage.getItem(draftKey)||'';
           remarks.oninput=()=>sessionStorage.setItem(draftKey,remarks.value);
           const save=async(request_changes)=>{
             if(!remarks.value.trim())throw new Error('Enter a note for this demo.');
             const {error}=await supabase.rpc('system_leave_demo_note',{project:p.id,demo_event:demo.id,note:remarks.value.trim(),request_id:crypto.randomUUID(),request_changes});
             if(error)throw error;sessionStorage.removeItem(draftKey);await refresh();
           };
           button(panel,'Send note',()=>save(false));
           if(i===0 && p.step===4)button(panel,'Request changes',()=>save(true));
           section.append(panel);
         }
         card.append(section);
       }
       cardElement?.destroy();cardElement=null;host.current.replaceChildren(card);
     }finally{running=false;}
   }
   refresh();const timer=setInterval(refresh,15000);window.addEventListener('focus',refresh);
   return ()=>{active=false;cardElement?.destroy();clearInterval(timer);window.removeEventListener('focus',refresh);};
 },[orderId,businessName,customerName]);
 return <><div ref={host}>Loading project tracker…</div><SystemDocuments orderId={orderId}/></>;
}
