import './project-tracker.css';
const reviews={
  public:{review:'Public pages demo'},
  admin:{review:'Admin portal demo'},
  client:{review:'Client portal demo'},
  midpoint:{review:'Public pages demo'},
  finished:{review:'Final approval'}
};
export function currentReview(p){
  return p.review_path[Math.min(p.approved_reviews-(p.step===5?1:0),p.review_path.length-1)];
}
export const reviewLabel=p=>reviews[currentReview(p)].review;
function milestones(p){
  const stages=[{key:'onboard',label:'Onboarding'}];
  p.review_path.forEach((phase,i)=>{
    const info=reviews[phase];
    stages.push({key:phase,label:info.review});
    if(i===0 && p.setup_plan==='40-30-30')stages.push({key:'mid-pay',label:phase==='public'?'Second payment':'Midpoint payment'});
  });
  if(p.setup_plan!=='full')stages.push({key:'final-pay',label:'Final payment'});
  stages.push({key:'domain',label:'Domain connection'});
  return stages;
}
function currentMilestone(p){
  if(p.step<=2)return 'onboard';
  if(p.step>=6)return 'domain';
  if(p.step===5)return isMidpoint(p)?'mid-pay':'final-pay';
  return currentReview(p);
}
export const money=cents=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);
export function element(tag,text,cls){
 const node=document.createElement(tag);if(text!=null)node.textContent=text;if(cls)node.className=cls;return node;
}
export function field(parent,label,tag='input'){
 const wrapper=element('label',label),input=element(tag);wrapper.append(input);parent.append(wrapper);return input;
}
export const isMidpoint=p=>p.setup_plan==='40-30-30' && !p.midpoint_paid_at;
export function tracker(p,events){
 const card=element('article',null,'system-tracker');
 const split=p.setup_plan==='40-30-30',midpoint=isMidpoint(p),first=Math.round(p.setup_cents*.3);
 const plan=p.setup_plan==='full'?'Setup paid in full':split?'40% deposit · 30% at midpoint · 30% at completion':'40% deposit · 60% at completion';
 card.append(element('h2',p.title),element('strong',plan),element('p',p.setup_plan==='full'?money(p.setup_cents)+' setup paid before tax · Monthly maintenance begins 30 days after domain launch.':'Setup '+money(p.setup_cents)+' · Deposit '+money(p.setup_cents-p.balance_cents)+(split?' · Midpoint '+money(first)+' · Final '+money(p.balance_cents-first):' · Final '+money(p.balance_cents))+' before applicable tax'));
 const stages=milestones(p),currentIndex=stages.findIndex(s=>s.key===currentMilestone(p));
 const steps=element('ol');steps.className='project-milestones';
 steps.style.setProperty('--stage-count',String(stages.length));steps.setAttribute('aria-label','Project milestones');
 stages.forEach(({label},i)=>{
   const done=i<currentIndex || p.step===7,current=i===currentIndex;
   const row=element('li',null,'milestone'+(done?' complete':''));
   if(current && p.step!==7)row.setAttribute('aria-current','step');
   row.append(element('span',String(i+1),'marker'),element('strong',label),element('small',done?'Done':current?'Current':'Upcoming'));steps.append(row);
 });
 card.append(steps);
 const next=element('section',null,'next-action');
 const hints={
   1:p.setup_plan==='full'?'Setup is paid in full. RE IMAGE can start onboarding.':'The deposit is recorded. RE IMAGE can start onboarding.',
   2:'Collect the content and access needed for the build.',
   3:'Prepare the '+reviewLabel(p).toLowerCase()+' for the customer.',
   4:'Open the preview, then approve this stage or request changes.',
   5:midpoint?(p.demo_delivery_payment?'Your first demo link is ready. The second payment of 30% is due.':'The first demo is approved. The 30% midpoint installment is due.'):'The completed build is approved. The final setup payment is due.',
   6:'The setup balance is paid. Connect the domain and confirm launch.',
   7:'Your website is live.'
 };
 next.append(element('h3',p.step===7?'Live':stages[currentIndex].label),element('p',hints[p.step]));
 if(p.first_monthly_charge_at)next.append(element('p','First monthly billing date: '+new Intl.DateTimeFormat('en-US',{dateStyle:'long',timeZone:'America/New_York'}).format(new Date(p.first_monthly_charge_at))));
 if(p.step<6 && p.setup_plan!=='full')next.append(element('p','Your website stays on its preview address until the final payment clears.'));
 if(p.step>=4 && p.preview_url && /^https:\/\//.test(p.preview_url)){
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
 if(['review','approve','revise'].includes(action))action+=':'+currentReview(p);
 const {error}=await db.rpc('system_project_action',{project:p.id,expected:p.step,action,message,link,delivery,request_id:crypto.randomUUID()});
 if(error)throw error;
}
export async function billing(db,p,action,total){
 const {data,error}=await db.functions.invoke('storefront/project-payment',{body:{project:p.id,action,total,installment:isMidpoint(p)?'midpoint':'final'}});
 if(error || data?.error)throw new Error(data?.error || 'Payment service unavailable. Refresh to check the payment status before retrying.');
 return data;
}
