import './project-tracker.css';
export const labels=['Deposit received','Onboarding','In production','Customer review','Final payment','Domain connection','Live'];
const hints=['RE IMAGE starts onboarding next.','RE IMAGE gathers the content and access needed for your build.','RE IMAGE is building your system and will share a preview here.','Review the preview. Approve it for launch or tell us what needs changing.','The preview is approved. Pay the remaining setup balance here.','Balance received. RE IMAGE can now connect the domain.','Your website is live. Monthly service starts at launch.'];
export const money=cents=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);
export function element(tag,text,cls){
 const node=document.createElement(tag);if(text!=null)node.textContent=text;if(cls)node.className=cls;return node;
}
export function field(parent,label,tag='input'){
 const wrapper=element('label',label),input=element(tag);wrapper.append(input);parent.append(wrapper);return input;
}
export function tracker(p,events){
 const card=element('article',null,'system-tracker');
 card.append(element('h2',p.title),element('p','Setup '+money(p.setup_cents)+' · Deposit '+money(p.setup_cents-p.balance_cents)+' · Final balance '+money(p.balance_cents)+' before applicable tax'));
 const steps=element('ol');steps.setAttribute('aria-label','Project milestones');
 labels.forEach((label,i)=>{
   const done=i+1<p.step || p.step===7,current=i+1===p.step;
   const row=element('li',null,'milestone'+(done?' complete':''));
   if(current)row.setAttribute('aria-current','step');
   row.append(element('span',done?'✓':String(i+1),'marker'),element('strong',label),element('small',done?'Done':current?'Current':'Upcoming'));steps.append(row);
 });
 card.append(steps);
 const next=element('section',null,'next-action');
 next.append(element('h3',labels[p.step-1]),element('p',hints[p.step-1]));
 if(p.step<6)next.append(element('p','Your website stays on its preview address until the final payment clears.'));
 if(p.preview_url && /^https:\/\//.test(p.preview_url)){
   const a=element('a','Open website preview ↗');a.href=p.preview_url;a.target='_blank';a.rel='noopener noreferrer';next.append(a);
 }
 card.append(next);
 const history=element('details');history.open=true;history.append(element('summary','Project updates'));
 for(const e of [...events].sort((a,b)=>b.created_at.localeCompare(a.created_at))){
   const row=element('div',null,'project-event');row.append(element('small',new Date(e.created_at).toLocaleString()),element('p',e.body));
   if(e.repo_url && /^https:\/\/github\.com\//.test(e.repo_url)){const a=element('a','Open GitHub repository ↗');a.href=e.repo_url;a.rel='noopener noreferrer';a.target='_blank';row.append(a);}
   if(e.channel!=='portal')row.append(element('small',p.demo?' · Practice email':e.sent_at?' · Email sent':' · Email queued'));
   history.append(row);
 }
 if(!events.length)history.append(element('p','Project updates will appear here.'));
 card.append(history);
 const status=element('p');status.setAttribute('role','status');card.append(status);
 function button(parent,label,fn){
   const b=element('button',label);b.type='button';parent.append(b);
   b.onclick=async()=>{if(card.getAttribute('aria-busy')==='true')return;card.setAttribute('aria-busy','true');b.disabled=true;status.textContent='';
    try{await fn();}catch(e){status.textContent=e.message||'Unable to save. Refresh and try again.';}
    finally{card.removeAttribute('aria-busy');b.disabled=false;}};
 }
 return {card,next,status,history,button};
}
export async function updateProject(db,p,action,{message='',link='',delivery='portal'}={}){
 const {error}=await db.rpc('system_project_action',{project:p.id,expected:p.step,action,message,link,delivery,request_id:crypto.randomUUID()});
 if(error)throw error;
}
export async function billing(db,p,action,total){
 const {data,error}=await db.functions.invoke('storefront/project-payment',{body:{project:p.id,action,total}});
 if(error || data?.error)throw new Error(data?.error || 'Payment service unavailable. Refresh to check the payment status before retrying.');
 return data;
}
