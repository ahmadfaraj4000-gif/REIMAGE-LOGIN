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
const appearance={theme:'stripe',variables:{colorPrimary:'#086b68',colorText:'#142e44',colorBackground:'#ffffff',colorDanger:'#9a2639',fontFamily:'system-ui, sans-serif',borderRadius:'8px',spacingUnit:'4px'}};
export {appearance};
function el(tag,text){const n=document.createElement(tag);if(text)n.textContent=text;return n;}
function input(parent,label,type,value=''){
  const l=el('label',label),i=el('input');i.type=type;i.value=value;i.required=true;l.append(i);parent.append(l);return i;
}
// Card fields live in processor-hosted frames. The merchant page receives payment status.
export function mountPurchase(root,{sku,offer,email='',createSession,complete}){
  const split=['foundation','business-hub','operations'].includes(sku);
  const form=el('form');form.className='reimage-payment';
  form.append(el('h2','Billing details'));
  const emailField=input(form,'Email','email',email);emailField.autocomplete='email';emailField.readOnly=Boolean(email);
  const phone=input(form,'Phone number','tel');phone.autocomplete='tel';phone.maxLength=30;
  const money=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n/100);
  const terms=el('a','Terms & billing');terms.href='https://reimagebs.com/terms.html';terms.target='_blank';terms.rel='noopener';
  const auth=el('fieldset');form.append(auth);auth.append(el('legend','Payment authorization'));
  let choice;
  if(split){
    auth.append(el('p','Pay '+money(Math.round(offer.once*.4))+' today. After preview approval, '+money(offer.once-Math.round(offer.once*.4))+' is due. Your domain is connected after payment. Monthly service starts at launch at '+money(offer.monthly)+'. Applicable tax is added.'));
    const select=el('select');select.setAttribute('aria-label','Final balance');select.required=true;select.add(new Option('Choose how to pay the approved balance',''));
    select.add(new Option('I agree and will pay from my account','self'));
    select.add(new Option('I agree and authorize RE IMAGE to charge my saved card after approval','staff'));
    const label=el('label','Final balance');label.append(select);auth.append(label);choice=()=>select.value;
  }else{
    const label=el('label'),check=el('input');check.type='checkbox';check.required=true;
    label.append(check,document.createTextNode(offer.weekly?' I agree to six months of weekly payments at '+money(offer.weekly)+' plus applicable tax.':
      offer.monthly?' I authorize the displayed purchase and '+money(offer.monthly)+' monthly payments plus applicable tax.':' I authorize this one-time purchase.'));
    auth.append(label);choice=()=>check.checked?'accepted':'';
  }
  auth.append(terms);
  const start=el('button','Continue to payment');start.className='btn btn-primary';form.append(start);
  const feedback=el('p');feedback.setAttribute('role','status');root.replaceChildren(form,feedback);
  let session,checkout,actions,busy=false;const mounted=[];
  const payment=el('section');payment.className='reimage-payment';payment.hidden=true;root.append(payment);
  form.onsubmit=async e=>{
    e.preventDefault();if(busy)return;busy=true;start.disabled=true;feedback.textContent='Loading secure payment…';
    try{
      const number=phone.value.trim();
      if(!/^\d{7,15}$/.test(number.replace(/\D/g,'')))throw new Error('Enter a valid phone number, including the area code.');
      session??=await createSession({presentation:'elements',buyerEmail:emailField.value.trim(),buyerPhone:number,approval:choice()});
      if(!root.isConnected)return;
      const stripe=await stripeClient(session.publishableKey);
      checkout=stripe.initCheckoutElementsSdk({clientSecret:session.clientSecret,elementsOptions:{appearance,syncAddressCheckbox:'billing'}});
      const ready=await checkout.loadActions();if(ready.type==='error')throw new Error(ready.error.message);
      if(!root.isConnected)return;
      actions=ready.actions;
      payment.replaceChildren();form.hidden=true;payment.hidden=false;
      function mount(label,component){const host=el('div');payment.append(el('h3',label),host);component.mount(host);mounted.push(component);}
      if(offer.ship)mount('Shipping address',checkout.createShippingAddressElement({fields:{phone:'never'}}));
      mount('Billing name and address',checkout.createBillingAddressElement({fields:{phone:'never'}}));
      mount('Card details',checkout.createPaymentElement({fields:{billingDetails:{name:'never',email:'never',phone:'never',address:'never'}},wallets:{link:'never'}}));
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
      form.hidden=false;payment.hidden=true;feedback.textContent=err.message || 'Unable to load payment.';
    }finally{busy=false;start.disabled=false;}
  };
  return ()=>{for(const item of mounted)item.destroy();root.replaceChildren();};
}
