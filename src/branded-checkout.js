import {mountIntake} from './full-scale.js';
import {signAgreement} from './system-signature.js';
let loading;
export async function stripeClient(key){
  if(!key?.startsWith('pk_'))throw new Error('Secure payment is unavailable.');
  if(!window.Stripe){
    loading??=new Promise((resolve,reject)=>{
      const script=document.createElement('script');script.src='https://js.stripe.com/endive/stripe.js';
      script.onload=resolve;script.onerror=()=>{loading=null;script.remove();reject(new Error('Unable to load secure card fields. Please retry.'));};
      document.head.append(script);
    });
    await loading;
  }
  return window.Stripe(key);
}
const appearance={theme:'stripe',variables:{colorPrimary:'#023671',colorText:'#142e44',colorBackground:'#ffffff',colorDanger:'#9a2639',fontFamily:'system-ui, sans-serif',borderRadius:'8px',spacingUnit:'4px'}};
export {appearance};
function el(tag,text){const n=document.createElement(tag);if(text)n.textContent=text;return n;}
function input(parent,label,type,value=''){
  const l=el('label',label),i=el('input');i.type=type;i.value=value;i.required=true;l.append(i);parent.append(l);return i;
}
// Card fields live in processor-hosted frames. The merchant page receives payment status.
export function showSteps(list, index, listing=false,split=false){
  const labels=listing?['Order','Business','Details','Payment']:split?['Order','Plan','Details','Payment']:['Order','Details','Payment'];
  list.replaceChildren(...labels.map((label,i)=>{
    const step=el('li',label);
    if(i===index)step.setAttribute('aria-current','step');
    if(i<index)step.className='done';
    return step;
  }));
}
export function mountPurchase(root,{sku,offer,email='',contactDefaults={},createSession,complete,steps,back}){
  const listing=sku.startsWith('discover');
  const progress=steps || el('ol');
  progress.className='purchase-steps';
  progress.setAttribute('aria-label','Checkout progress');
  const split=['foundation','business-hub','operations'].includes(sku);
  showSteps(progress,listing?2:1,listing,split);
  const form=el('form');form.className='reimage-payment';
  if(back){
    const previous=el('button',listing?'← Business details':'← Order summary');previous.type='button';previous.className='purchase-back';previous.onclick=back;form.append(previous);
  }
  form.append(el('h2','Contact details'));
  let businessName, customerName;
  if(split){
    businessName=input(form,'Business name','text',contactDefaults.business);businessName.autocomplete='organization';businessName.maxLength=160;
    customerName=input(form,'Customer full name','text',contactDefaults.name);customerName.autocomplete='name';customerName.maxLength=120;
  }
  const phone=input(form,'Phone number','tel',contactDefaults.phone);phone.autocomplete='tel';phone.maxLength=30;
  const emailField=input(form,'Email','email',email);emailField.autocomplete='email';emailField.readOnly=Boolean(email);
  const money=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n/100);
  const terms=el('a','Terms & billing');terms.href='https://reimagebs.com/terms.html';terms.target='_blank';terms.rel='noopener';
  const auth=el('fieldset');form.append(auth);auth.append(el('legend','Payment authorization'));
  let choice, monthlyConsent, planChoice, planGroup;
  if(split){
    const deposit=Math.round(offer.once*.4);
    const midpoint=Math.round(offer.once*.3);
    const balance=offer.once-deposit;
    function choices(title,name,rows){
      const group=el('fieldset');group.className='balance-choices';group.append(el('legend',title));
      for(const [value,heading,detail] of rows){
        const label=el('label'),radio=el('input'),copy=el('span');
        radio.type='radio';radio.name=name;radio.value=value;radio.required=true;
        copy.append(el('strong',heading),el('small',detail));label.append(radio,copy);group.append(label);
      }
      auth.append(group);
      return ()=>group.querySelector(':checked')?.value;
    }

    planChoice=choices('Choose your setup payment plan','setupPlan',[
      ['40-60','40% now · 60% at completion',money(deposit)+' today. '+money(balance)+' after final approval.'],
      ['full','Pay in full',money(offer.once)+' today. Maintenance begins 30 days after your domain goes live.'],
      ['40-30-30','40% down · 30% at midpoint · 30% at completion',
        money(midpoint)+' when you receive the first demo link, then '+money(balance-midpoint)+' after you approve the completed build.']
    ]);
    planGroup=auth.lastElementChild;planGroup.classList.add('setup-plans');
    const recommended=planGroup.querySelector('label');recommended.querySelector('input').checked=true;
    recommended.querySelector('span').prepend(el('small','Most popular'));recommended.classList.add('recommended');
    choice=choices('How will you pay your setup installments?','balancecard',[
      ['self','Pay in my account','I’ll sign in and pay each installment when it is due under my selected payment plan.'],
      ['staff','Use my saved card','I authorize Reimage Business Solutions to charge my deposit card for each setup installment when it is due under my selected payment plan.']
    ]);
    const installmentMethod=auth.lastElementChild;
    installmentMethod.classList.add('installment-method');
    installmentMethod.querySelector('input[value=staff]').checked=true;
    const monthlyLabel=el('label');
    monthlyConsent=el('input');monthlyConsent.type='checkbox';monthlyConsent.required=true;monthlyConsent.checked=true;
    monthlyLabel.className='monthly-authorization';
    const monthlyCopy=el('span');
    monthlyCopy.append(
      el('strong','Monthly billing authorization'),
      el('small','I authorize Reimage Business Solutions to save my deposit card and charge it '+money(offer.monthly)+' plus applicable tax every month, starting one calendar month after my last setup payment clears.')
    );
    monthlyLabel.append(monthlyConsent,monthlyCopy);
    auth.append(monthlyLabel);
    function termsForPlan(){
      const full=planChoice()==='full';
      installmentMethod.hidden=full;installmentMethod.disabled=full;
      monthlyCopy.querySelector('small').textContent='I authorize Reimage Business Solutions to save my card and charge '+money(offer.monthly)+' plus applicable tax every month, starting '+(full?'30 days after my domain goes live.':'one calendar month after my final setup payment clears.');
    }
    planGroup.onchange=termsForPlan;termsForPlan();
  }else{
    const label=el('label'),check=el('input');check.type='checkbox';check.required=true;
    label.append(check,document.createTextNode(offer.weekly?' I agree to six months of weekly payments at '+money(offer.weekly)+' plus applicable tax.':
      offer.monthly?' I authorize the displayed purchase and '+money(offer.monthly)+' monthly payments plus applicable tax.':' I authorize this one-time purchase.'));
    auth.append(label);choice=()=>check.checked?'accepted':'';
  }
  auth.append(terms);
  const start=el('button',split?'Review and sign agreement':'Continue to payment');start.className='btn btn-primary';form.append(start);
  const feedback=el('p');feedback.setAttribute('role','status');root.replaceChildren(...(steps?[]:[progress]),form,feedback);
  if(split){
    const planPanel=el('section');planPanel.className='reimage-payment plan-panel';
    const previous=form.querySelector('.purchase-back');if(previous)planPanel.append(previous);
    planPanel.append(planGroup);
    const next=el('button','Continue to contact details');next.type='button';next.className='btn btn-primary';planPanel.append(next);
    const edit=el('button','← Payment plan');edit.type='button';edit.className='purchase-back';form.prepend(edit);
    form.before(planPanel);form.hidden=true;
    next.onclick=()=>{showSteps(progress,2,false,true);planPanel.hidden=true;form.hidden=false;businessName.focus();};
    edit.onclick=()=>{showSteps(progress,1,false,true);form.hidden=true;planPanel.hidden=false;planGroup.querySelector(':checked').focus();};
  }
  const intake=['growth-foundation','full-scale'].includes(sku)?mountIntake(form,{phone,emailField,auth,start,progress,defaults:contactDefaults || {}}):null;
  let session,checkout,actions,busy=false;const mounted=[];
  const payment=el('section');payment.className='reimage-payment';payment.hidden=true;root.append(payment);
  const placeholder=el('div');
  placeholder.className='checkout-loading';
  placeholder.hidden=true;
  placeholder.setAttribute('aria-hidden','true');
  placeholder.innerHTML='<i></i><i></i><i></i><i></i>';
  feedback.after(placeholder);
  function showLoading(stage){
    form.hidden=true;
    placeholder.dataset.stage=stage;
    placeholder.hidden=false;
    feedback.textContent=stage==='agreement'?'Loading agreement…':'Loading secure payment…';
    feedback.scrollIntoView({block:'center'});
  }
  form.onsubmit=async e=>{
    if(e.defaultPrevented)return;
    e.preventDefault();if(busy)return;busy=true;start.disabled=true;
    try{
      const number=phone.value.trim();
      if(!/^\d{7,15}$/.test(number.replace(/\D/g,'')))throw new Error('Enter a valid phone number, including the area code.');
      const contact={...(intake?{intake:intake.values()}:{}),presentation:'elements',buyerEmail:emailField.value.trim(),buyerPhone:number,approval:split && planChoice()==='full'?'self':choice(),...(split?{businessName:businessName.value.trim(),customerName:customerName.value.trim(),monthlyAutopay:monthlyConsent.checked,setupPlan:planChoice()}:{})};
      if(split){
        showLoading('agreement');
        const preview=await createSession({...contact,agreementPreview:true});
        if(!placeholder.isConnected)return;
        placeholder.hidden=true;form.hidden=false;feedback.textContent='';
        const signature=await signAgreement(preview,contact.customerName);
        if(!signature){start.focus();return;}
        contact.signature=signature;
      }
      showLoading('payment');
      session=await createSession(contact);
      if(!payment.isConnected)return;
      const stripe=await stripeClient(session.publishableKey);
      checkout=stripe.initCheckoutElementsSdk({clientSecret:session.clientSecret,elementsOptions:{appearance,syncAddressCheckbox:'billing'}});
      const ready=await checkout.loadActions();if(ready.type==='error')throw new Error(ready.error.message);
      if(!payment.isConnected)return;
      actions=ready.actions;
      placeholder.hidden=true;
      payment.replaceChildren();form.hidden=true;payment.hidden=false;
      showSteps(progress,(listing||split)?3:2,listing,split);payment.append(el('h2','Payment'));progress.scrollIntoView({block:'start'});
      if(split){
        const plan=planChoice()==='40-30-30'?'40% today · 30% after the midpoint demo · 30% at completion':'40% today · 60% at completion';
        payment.append(el('p',planChoice()==='full'?'Setup paid in full today. Monthly maintenance starts 30 days after your domain goes live.':plan+'. Monthly billing starts one calendar month after your final setup payment clears.'));
      }
      function mount(label,component){
        const host=el('div');
        host.className='stripe-field-loading';
        host.setAttribute('aria-busy','true');
        function loaded(){
          host.classList.remove('stripe-field-loading');
          host.setAttribute('aria-busy','false');
        }
        component.on('ready',loaded);
        component.on('loaderror',event=>{
          loaded();
          feedback.textContent=event.error?.message || 'Unable to load secure payment fields. Refresh to try again.';
        });
        payment.append(el('h3',label),host);
        component.mount(host);
        mounted.push(component);
      }
      if(offer.ship)mount('Shipping address',checkout.createShippingAddressElement({fields:{phone:'never'}}));
      mount('Billing name and address',checkout.createBillingAddressElement({fields:{phone:'never'}}));
      mount('Payment method',checkout.createPaymentElement({fields:{billingDetails:{name:'never',email:'never',phone:'never',address:'never'}}}));
      const amount=el('p'),pay=el('button','Pay');pay.type='button';pay.className='btn btn-primary';pay.disabled=true;payment.append(amount,pay);
      function render(s){
        const total=s.total.total;
        amount.textContent=s.tax.status==='ready'?'Total including applicable tax: '+total.amount:'Enter your address to confirm the total.';
        pay.textContent='Pay '+total.amount;pay.disabled=!s.canConfirm || s.tax.status!=='ready' || busy;
      }
      checkout.on('change',render);
      pay.onclick=async()=>{
        if(busy)return;busy=true;pay.disabled=true;feedback.textContent='Confirming payment…';
        try{
          const result=await actions.confirm({redirect:'if_required'});
          if(result.type==='error')throw new Error(result.error.message);
          complete();
        }catch(err){feedback.textContent=err.message || 'Payment needs attention.';}
        finally{busy=false;if(root.isConnected)render(actions.getSession());}
      };
      busy=false;render(actions.getSession());feedback.textContent='';
    }catch(err){
      for(const item of mounted.splice(0))item.destroy();
      showSteps(progress,(listing||split)?2:1,listing,split);form.hidden=false;payment.hidden=true;feedback.textContent=err.message || 'Unable to load payment.';
    }finally{placeholder.hidden=true;busy=false;start.disabled=false;}
  };
  return ()=>{intake?.dispose();for(const item of mounted)item.destroy();root.replaceChildren();};
}

export function mountDiscount(root,{offer,lookup,changed,initial}){
  const label=el('label','Discount code');
  const input=el('input'),button=el('button','Apply'),line=el('div'),status=el('p');
  input.id='setup-discount-code';label.htmlFor=input.id;input.type='text';input.maxLength=32;
  input.autocomplete='off';input.spellcheck=false;input.autocapitalize='characters';
  button.type='button';button.className='discount-action';line.className='discount-entry';
  status.setAttribute('role','status');status.id='setup-discount-status';input.setAttribute('aria-describedby',status.id);
  line.append(input,button);root.replaceChildren(label,line,status);
  let applied=initial,revision=0;
  function reset(){
    revision++;applied=null;input.readOnly=false;button.textContent='Apply';button.disabled=!input.value.trim();
    status.textContent='';changed(null,Boolean(input.value.trim()));
  }
  function confirm(quote){
    applied=quote;input.value=quote.code;input.readOnly=true;button.textContent='Remove';button.disabled=false;
    status.textContent='Applied to your setup price.';changed(quote,false);
  }
  input.oninput=reset;
  button.onclick=async()=>{
    if(applied){input.value='';reset();input.focus();return;}
    const version=++revision,code=input.value.trim();
    if(!code)return;
    button.disabled=true;status.textContent='Checking code…';
    try{
      const quote=await lookup(code);
      if(version!==revision || !root.isConnected)return;
      if(!Number.isSafeInteger(quote?.setupCents) || quote.setupCents<167 || quote.setupCents>=offer.once || !quote.code)throw Error('Unable to apply that code.');
      confirm(quote);
    }catch(e){
      if(version!==revision)return;
      status.textContent=e.message || 'Unable to apply that code.';button.disabled=false;
    }
  };
  input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();if(!button.disabled && !applied)button.click();}};
  if(initial)confirm(initial);else reset();
  return ()=>{revision++;root.replaceChildren();};
}
