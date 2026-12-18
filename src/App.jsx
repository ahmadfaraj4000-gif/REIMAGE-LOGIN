import Maintenance from './Maintenance';
import TopicSelect from './TopicSelect';
import {useCustomerContact} from './useCustomerContact';
import ClientWorkspace,{currentSection} from './ClientWorkspace';
import SystemDocuments from './SystemDocuments';
import {mountDiscount,mountPurchase} from './branded-checkout.js';
import './branded-checkout.css';
import './full-scale.css';
import SystemProject from './SystemProject';
import ProjectAgreement from './ProjectAgreement';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { supabase, missingEnv } from './supabaseClient';
import { SITE, STATUS_HELP, STATUS_LABELS } from './site.config';

function clean(value){ return String(value || '').trim(); }
function labelStatus(status){ return STATUS_LABELS[status || 'new'] || status || 'Received'; }
function helpStatus(status){ return STATUS_HELP[status || 'new'] || 'Your request is being reviewed.'; }
function formatDate(value){ return value ? new Date(value).toLocaleString([], { dateStyle:'medium', timeStyle:'short' }) : '-'; }


function App(){
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [linkToken,setLinkToken]=useState(()=>new URLSearchParams(location.hash.slice(1)).get('store_token'));
  const [linkError,setLinkError]=useState('');
  const verification=useRef(null);
  useEffect(()=>{
    if(!linkToken || missingEnv)return;
    let active=true;
    verification.current??=supabase.auth.verifyOtp({token_hash:linkToken,type:'email'});
    const finish=(session)=>{
      if(!active)return;
      history.replaceState(null,'',location.pathname+location.search);
      if(session)setSession(session);
      else setLinkError('This link has expired or was already used. Request a fresh sign-in link below.');
      setLinkToken(null);
    };
    verification.current.then(({data,error})=>finish(error?null:data.session)).catch(()=>finish(null));
    return ()=>{active=false;};
  },[linkToken]);

  useEffect(() => {
    if(missingEnv){ 
      setLoading(false); 
      return; 
    }

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });

    return () => sub.subscription.unsubscribe();
  }, []);

  if(missingEnv){
    return (
      <ShellNotice 
        title="Missing Supabase keys" 
        text="Create .env.local with VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY, then run npm run dev again." 
      />
    );
  }

  if(loading){
    return <ShellNotice title="Loading portal" text="Checking your login session..." />;
  }

  if(linkToken)return <ShellNotice title="Signing you in" text="Opening your client portal…"/>;
  if(linkError)return <Auth initialNotice={linkError}/>;
  const agreement = new URLSearchParams(window.location.search).get('agreement');
  if (agreement && session) return <ProjectAgreement key={session.user.id + agreement} id={agreement}/>;
  return session ? <Portal key={session.user.id} session={session} /> : <Auth />;
}

function ShellNotice({ title, text }){
  return (
    <main className="auth-wrap">
      <section className="auth-card">
        <img src={SITE.logo} className="auth-logo" alt="Reimage logo" />
        <div className="kicker">{SITE.portalName}</div>
        <h1>{title}</h1>
        <p className="muted">{text}</p>
      </section>
    </main>
  );
}

function Auth({initialNotice=''}){
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(initialNotice);
  async function submit(e){
    e.preventDefault();
    setBusy(true);
    setNotice('');
    try {
        const params = new URLSearchParams(location.search);
        const response = await fetch(import.meta.env.VITE_SUPABASE_URL + '/functions/v1/storefront/login', {
          method: 'POST',
          headers: {'Content-Type':'application/json'},
          body: JSON.stringify({email: email.trim(), agreement: params.get('agreement'), order: params.get('order')}),
          signal: AbortSignal.timeout(20000)
        });
        if (!response.ok) throw new Error('Sign-in request failed');
        setNotice('If this email is linked to a purchase or client account, your sign-in link is on its way.');
    } catch (error) {
      if ( ['TimeoutError','AbortError','TypeError'].includes(error.name)) {
        setNotice('The connection was interrupted. Check your inbox first, then try again if no link arrives.');
        return;
      }
      setNotice('Unable to send a sign-in link. Please try again.');
    } finally {setBusy(false);}
  }
  return <main className="auth-wrap"><form className="auth-card" onSubmit={submit}>
    <img src={SITE.logo} className="auth-logo" alt="Reimage"/>
    <h1>Client sign-in</h1>
    <label>Email used at checkout
      <input className="input" type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} required/></label>
    <button className="btn btn-primary full" disabled={busy}>{busy ? 'Please wait…' : 'Email me a magic link'}</button>
    <p role="status">{notice}</p>
  </form></main>;
}

function NewPurchase({email,profile}){
  const [offers,setOffers]=useState(null),[selected,setSelected]=useState(''),[notice,setNotice]=useState('');
  const [attempt,setAttempt]=useState(0);
  useEffect(()=>{
    let active=true;
    async function load(){
    const {data,error}=await supabase.functions.invoke('storefront/catalog',{method:'GET'});
    if(!active)return;
    if(error){setNotice('Unable to load the project catalog.');return;}
    setOffers(data.offers);setNotice('');
    }
    load();return ()=>{active=false;};
  },[attempt]);
  const panel=useRef(null),[buying,setBuying]=useState(false);
  const discountRoot=useRef(null),[discount,setDiscount]=useState(null),[pending,setPending]=useState(false);
  const offer=offers?.[selected], split=['foundation','business-hub','operations'].includes(selected);
  useEffect(()=>{
    if(!split || buying || !discountRoot.current)return;
    return mountDiscount(discountRoot.current,{offer,initial:discount,async lookup(code){
      const {data,error}=await supabase.functions.invoke('storefront/discount',{body:{offer:selected,promoCode:code}});
      if(error)throw Error('This code is invalid, expired, or unavailable for this system.');
      return data;
    },changed(quote,incomplete){setDiscount(quote);setPending(incomplete);}});
  },[selected,offer,buying]);
  useEffect(()=>{
    if(!buying || !panel.current)return;
    return mountPurchase(panel.current,{sku:selected,offer:discount?{...offer,once:discount.setupCents}:offer,email,contactDefaults:checkoutContact.current,back:()=>setBuying(false),
      async createSession(contact){
        const {data,error}=await supabase.functions.invoke('storefront/checkout',{body:{offer:selected,systemTerms:'split-v4',portalPurchase:true,...(discount?{promoCode:discount.code,quotedSetupCents:discount.setupCents}:{}),...contact}});
        if(error || !(contact.agreementPreview?data?.digest:data?.clientSecret))throw new Error('Unable to start checkout. Please check your contact details and try again.');
        return data;
      },
      complete:()=>location.assign('/?checkout=complete')});
  },[buying,selected,offers,email,discount]);
  const checkoutContact=useRef(null);
  function buy(){
    checkoutContact.current=profile;
    if(selected.startsWith('discover')){location.assign('https://reimagebs.com/checkout.html?offer='+encodeURIComponent(selected));return;}
    setBuying(true);
  }
  const setup=discount?.setupCents ?? offer?.once;
  const money=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n/100);
  const groups=[['Systems',['foundation','business-hub','operations']],['Marketing',['growth-foundation','full-scale']],['Products & listings',Object.keys(offers||{}).filter(k=>!['foundation','business-hub','operations','growth-foundation','full-scale'].includes(k))]];
  return <section><h1>Start a project</h1>{!offers && !notice && <p role="status">Loading catalog…</p>}
    {!selected && offers && groups.map(([title,keys])=><section key={title}><h2>{title}</h2><div className="catalog-grid">{keys.filter(k=>offers[k]).map(k=>{
      const o=offers[k];return <button type="button" className="catalog-card" key={k} onClick={()=>{setSelected(k);setDiscount(null);setPending(false);}}><strong>{o.title}</strong><small>{[o.once && money(o.once)+' setup',o.monthly && money(o.monthly)+'/month',o.weekly && money(o.weekly)+'/week'].filter(Boolean).join(' · ')}</small></button>;
    })}</div></section>)}
    {!selected && offers && <a href="/?view=messages&compose=1">Ask about a custom project</a>}
    {offer && !buying && <article className="workspace-card offer-review">
      <ol aria-label="Checkout progress" className="purchase-steps">{(split?['Order','Plan','Details','Payment']:['Order','Details','Payment']).map((label,i)=><li key={label} aria-current={i===0?'step':undefined}>{label}</li>)}</ol>
      <header><button className="catalog-back" onClick={()=>setSelected('')}>← All projects and services</button><h2>{offer.title}</h2></header>
      <div className="offer-columns"><div className="offer-prices"><h3>Order summary</h3><dl>
        {offer.once>0 && <div><dt>{split?'Project setup':'One-time purchase'}</dt><dd>{money(offer.once)}</dd></div>}
        {discount && <><div><dt>Discount</dt><dd>−{money(offer.once-setup)}</dd></div><div><dt>Setup after discount</dt><dd>{money(setup)}</dd></div></>}
        {offer.monthly>0 && <div><dt>Monthly service</dt><dd>{money(offer.monthly)}/month</dd></div>}
        {offer.weekly>0 && <div><dt>Weekly service</dt><dd>{money(offer.weekly)}/week</dd></div>}
      </dl>{split && <div className="setup-discount" ref={discountRoot}/>}</div>
      <div className="offer-next"><h3>{split?'Payment options':'Checkout details'}</h3>
        <p>{split?'Pay in full or start with a 40% deposit of '+money(Math.round(setup*.4))+'. Choose your payment schedule in the next step.':'Review your contact details and payment authorization before paying.'}</p>
        <p className="checkout-tax">Applicable tax is shown before payment.</p>
        <button className="btn btn-primary" disabled={pending} onClick={buy}>{selected.startsWith('discover')?'Continue to listing details':split?'Choose payment plan':'Continue to details'}</button>
      </div></div></article>}
    <div className="client-checkout" ref={panel}/>{notice && <p role="status">{notice} <button className="btn btn-light" onClick={()=>{setNotice('');setAttempt(n=>n+1);}}>Retry</button></p>}</section>;
}

function PurchaseProgress({userId,billing=false}){
  const [orders,setOrders]=useState([]);
  const [status,setStatus]=useState('Loading purchases…');
  useEffect(()=>{
    let current=true;
    async function refresh(){
      const rows=[];
      const selectedOrder=new URLSearchParams(location.search).get('order');
      for(let offset=0;current;offset+=500){
        let query=supabase.from('store_orders').select('id,title,project_deleted_at,business_name,buyer_name,offer,created_at,amount_paid,contract_ends_at,stage,stages,note,subscription_status,updated_at,store_history(stage,note,changed_at)').eq('customer_id',userId);
        if(!billing)query=query.is('project_deleted_at',null);
        if(selectedOrder)query=query.eq('id',selectedOrder);
        const {data,error}=await query.order('created_at',{ascending:false}).order('id').range(offset,offset+499);
        if(!current)return;
        if(error){setStatus('Unable to load purchases.');return;}
        rows.push(...data);
        if(data.length<500)break;
      }
      if(!current)return;
      setOrders(rows);
      setStatus(rows.length?'':selectedOrder?'This purchase is unavailable for this account.':'No projects or purchases yet.');
    }
    refresh();
    const timer=setInterval(refresh,15000);window.addEventListener('focus',refresh);
    return ()=>{current=false;clearInterval(timer);window.removeEventListener('focus',refresh);};
  },[userId,billing]);
  const orderId = new URLSearchParams(location.search).get('order');
  const visible = orderId ? orders.filter(order => order.id === orderId) : orders;
  const date = value=>new Intl.DateTimeFormat('en-US',{dateStyle:'long',timeZone:'America/New_York'}).format(new Date(value));
  const money = cents=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);
  
  if(billing)return <section className="client-billing"><h1>Billing &amp; documents</h1><div className="workspace-card billing-account"><div><h2>Billing account</h2><p>Manage your payment method and subscriptions through Stripe.</p></div><a className="workspace-action" href="https://billing.stripe.com/p/login/bJe9AV8UWe3G3cT9Of5Ne00">Open billing account</a></div>
    {status && <p className="workspace-card" role="status">{status}</p>}
    {visible.map(o=><article key={o.id} className="workspace-card billing-purchase"><h2>{o.business_name || o.title}</h2><p>{o.business_name && o.title+' · '}{money(o.amount_paid)} paid at checkout · {date(o.created_at)}</p>{o.stages?.[0]==='System project tracker' && <SystemDocuments orderId={o.id}/>}{!o.project_deleted_at && <a href={'/?order='+encodeURIComponent(o.id)}>View purchase and payments</a>}</article>)}</section>;
  return <section className="requests-card pad purchase-log">{orderId && <a href="/">← All purchases</a>}<h1>{orderId && visible.length ? visible[0].title : 'My projects'}</h1>
    {orderId && !visible.length && !status && <p>This purchase is unavailable for this account.</p>}
    {status && <div className="workspace-empty" role="status"><p>{status}</p>{status==='No projects or purchases yet.' && <a className="workspace-action" href="/?view=start">Start a project</a>}</div>}
    {visible.map(o=>{
      if(o.stages?.[0]==='System project tracker')return <SystemProject key={o.id} orderId={o.id} businessName={o.business_name} customerName={o.buyer_name}/>;
      const marketing=['growth-foundation','full-scale'].includes(o.offer);
      const discover=o.offer.startsWith('discover');
      const tracked=!marketing && !discover;
      return <article key={o.id} className="purchase-card">
      {!orderId && <h2>{o.title}</h2>}<p>{date(o.created_at)} · {money(o.amount_paid)} paid</p>
      <p>{marketing?'Purchased':discover?(o.stage>=4?'Live on Discover':o.stage>=2?'Ad approved':'Ad received'):o.stages[o.stage-1]}</p>
      {o.contract_ends_at && <p>Contract ends {date(o.contract_ends_at)}. Billing stops on that date. {Date.parse(o.contract_ends_at)<=Date.now() && <a href={'https://reimagebs.com/checkout.html?offer='+o.offer}>Start a new contract</a>}</p>}
      {tracked && <ol className="progress-track">{o.stages.map((label,i)=><li key={label} className={i<o.stage?'done':''} aria-current={i+1===o.stage?'step':undefined}>{label}</li>)}</ol>}
      {o.note && <p>{o.note}</p>}{o.subscription_status && <small>Subscription · {o.subscription_status} · <a href="https://billing.stripe.com/p/login/bJe9AV8UWe3G3cT9Of5Ne00">Manage billing</a></small>}
      {tracked && <details><summary>Progress history</summary><ol className="update-history">
        {[...(o.store_history || [])].sort((a,b)=>a.changed_at.localeCompare(b.changed_at)).map((event,i)=>
          <li key={i}><strong>{o.stages[event.stage-1]}</strong> · {formatDate(event.changed_at)}{event.note && <p>{event.note}</p>}</li>)}
      </ol></details>}
    </article>;})}</section>;
}

function Portal({ session }){
  const section=currentSection();
  const profile=useCustomerContact(session.user);
  const [composing,setComposing]=useState(()=>new URLSearchParams(location.search).has('compose'));
  const [requests, setRequests] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');

  const selected = useMemo(() => {
    return requests.find(r => r.id === selectedId) || requests[0] || null;
  }, [requests, selectedId]);

  async function load(){
    setLoading(true);
    setNotice('');

    const { data, error } = await supabase
      .from('start_requests')
      .select('*')
      .or(`customer_id.eq.${session.user.id},email.eq.${session.user.email}`)
      .order('created_at', { ascending:false });

    if(error){
      setNotice(error.message);
      setRequests([]);
    } else {
      setRequests(data || []);
      setSelectedId(previous=>data?.some(r=>r.id===previous)?previous:data?.[0]?.id || null);
    }

    setLoading(false);
  }

  const [messageRevision,setMessageRevision]=useState(0);
  useEffect(()=>{if(section==='messages')load();},[section,session.user.id]);
  useEffect(()=>{
    let active=true;
    setMessages([]);
    if(section!=='messages' || !selected?.id)return;
    async function refresh(){
      const {data,error}=await supabase.from('messages').select('*').eq('request_id',selected.id).order('created_at',{ascending:true});
      if(!active)return;
      if(error){setNotice('Unable to load this conversation.');return;}
      setMessages(data||[]);
    }
    refresh();const timer=setInterval(refresh,15000);
    return ()=>{active=false;clearInterval(timer);};
  },[section,selected?.id,messageRevision]);

  async function signOut(){
    await supabase.auth.signOut();
  }

  return (
    <ClientWorkspace firstName={profile.first} section={section} email={session.user.email} onSignOut={signOut}>
      {section==='maintenance' && <Maintenance userId={session.user.id}/>}
      {section==='start' && <NewPurchase profile={profile} email={session.user.email}/>}
      {(section==='projects' || section==='billing') && <PurchaseProgress userId={session.user.id} billing={section==='billing'}/>}
      {section==='messages' && <section className="client-inbox"><header className="inbox-heading"><h1>Messages</h1>
        {!composing && <button className="btn btn-primary" onClick={()=>setComposing(true)}>New message</button>}</header>
        {composing && <RequestForm session={session} profile={profile} onCancel={()=>setComposing(false)} onCreated={async id=>{setComposing(false);setSelectedId(id);await load();}}/>}
        {notice && <div className="notice show error">{notice}</div>}

        {!composing && <section className="dashboard-grid">
          <div className="requests-card">
            <div className="card-head">
              <h2>Conversations</h2>
              <span>{requests.length} total</span>
            </div>

            {loading ? (
              <p className="muted pad">Loading requests...</p>
            ) : requests.length === 0 ? (
              <p className="muted pad">Your conversations with Reimage will appear here.</p>
            ) : (
              requests.map(r => (
                <button
                  key={r.id}
                  className={`request-row ${selected?.id === r.id ? 'active' : ''}`}
                  onClick={() => setSelectedId(r.id)}
                >
                  <strong>{r.service_choice || 'Service Request'}</strong>
                  <span>{r.business_name || r.email}</span>
                  <em className={`status status-${r.status || 'new'}`}>{labelStatus(r.status)}</em>
                </button>
              ))
            )}
          </div>

          <div className="detail-card" hidden={!selected}>
            {selected ? (
              <RequestDetail
                key={selected.id} request={selected}
                messages={messages}
                session={session}
                onMessageSent={() => setMessageRevision(n=>n+1)}
              />
            ) : (
              <p className="muted pad">Start a conversation to message the Reimage team.</p>
            )}
          </div>
        </section>}
        </section>}
    </ClientWorkspace>
  );
}

function RequestForm({ session, profile, onCancel, onCreated }){
  const [form, setForm] = useState({
    first_name:null,
    last_name:'',
    phone:'',
    business_name:'',
    service_choice:'General Question',
    message:''
  });
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  function update(key, value){
    setForm(prev => ({ ...prev, [key]: value }));
  }

  async function submit(e){
    e.preventDefault();

    setBusy(true);
    setNotice('Sending message…');

    const row = {
      customer_id: session.user.id,
      email: session.user.email,
      first_name: clean(form.first_name ?? profile.name),
      last_name: clean(form.last_name),
      phone: profile.phone,
      business_name: profile.business,
      service_choice: clean(form.service_choice),
      message: clean(form.message),
      status: 'new'
    };

    const { data, error } = await supabase.from('start_requests').insert(row).select('id').single();

    setBusy(false);

    if(error){
      setNotice(error.message);
      return;
    }

    await onCreated(data.id);
  }

  return (
    <form className="workspace-card message-composer" onSubmit={submit}>
      <h2>New message</h2>
      <div className="composer-grid"><label className="composer-field">Your name<input className="composer-control" autoComplete="name" value={form.first_name ?? profile.name} onChange={e=>update('first_name',e.target.value)} required/></label>
        <TopicSelect value={form.service_choice} onChange={value=>update('service_choice',value)}/></div>
      <label className="composer-field">Message to Reimage<textarea className="composer-control" value={form.message} onChange={e=>update('message',e.target.value)} required/></label>
      <div className="action-row">
        <button className="btn btn-primary" disabled={busy}>Send message</button>
        <button type="button" className="btn btn-secondary" onClick={onCancel}>Cancel</button>
      </div>

      {notice && <div className="notice show">{notice}</div>}
    </form>
  );
}

function RequestDetail({ request, messages, session, onMessageSent }){
  const [reply, setReply] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  async function sendMessage(e){
    e.preventDefault();

    const messageText = clean(reply);

    if(!messageText){
      setError(true);
      setNotice('Type a message first.');
      return;
    }

    setBusy(true);
    setError(false);
    setNotice('Sending message...');

    const { error: insertError } = await supabase
      .from('messages')
      .insert({
        request_id: request.id,
        sender_id: session.user.id,
        sender_role: 'customer',
        message: messageText
      });

    setBusy(false);

    if(insertError){
      setError(true);
      setNotice(insertError.message);
      return;
    }

    setReply('');
    setError(false);
    setNotice('Message sent.');
    onMessageSent();
  }

  return (
    <>
      <div className="card-head">
        <div>
          <h2>{request.service_choice || 'Request'}</h2>
          <p className="muted">Submitted {formatDate(request.created_at)}</p>
        </div>

        <em className={`status status-${request.status || 'new'}`}>
          {labelStatus(request.status)}
        </em>
      </div>

      <div className="status-box">
        <strong>{labelStatus(request.status)}</strong>
        <span>{helpStatus(request.status)}</span>
      </div>

      <details className="conversation-details"><summary>Contact details</summary><div className="info-grid">
        <div>
          <span>Business</span>
          <strong>{request.business_name || '-'}</strong>
        </div>

        <div>
          <span>Email</span>
          <strong>{request.email || session.user.email}</strong>
        </div>

        <div>
          <span>Phone</span>
          <strong>{request.phone || '-'}</strong>
        </div>

        <div>
          <span>Last Updated</span>
          <strong>{formatDate(request.updated_at || request.created_at)}</strong>
        </div>
      </div>

      </details><label>Opening message</label>
      <div className="message-box">{request.message || 'No message provided.'}</div>

      <div className="messages-head">
        <h3>Messages</h3>
        <span>{messages.length}</span>
      </div>

      <div className="thread">
        {messages.length === 0 ? (
          <p className="muted">No replies yet. Send a message below.</p>
        ) : (
          messages.map(m => (
            <div
              key={m.id}
              className={`bubble ${m.sender_role === 'customer' ? 'mine' : 'theirs'}`}
            >
              <strong>{m.sender_role === 'customer' ? 'You' : 'Reimage'}</strong>
              <p>{m.message}</p>
              <span>{formatDate(m.created_at)}</span>
            </div>
          ))
        )}
      </div>

      <form onSubmit={sendMessage} className="reply-form">
        <textarea
          className="input"
          aria-label="Reply to Reimage" placeholder="Write a reply…"
          value={reply}
          onChange={e => setReply(e.target.value)}
        />

        <button className="btn btn-primary" disabled={busy}>
          Send Message
        </button>
      </form>

      {notice && <div className={`notice show ${error ? 'error' : ''}`}>{notice}</div>}
    </>
  );
}

createRoot(document.getElementById('root')).render(<App />);
