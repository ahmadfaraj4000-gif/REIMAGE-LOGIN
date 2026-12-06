import {mountDiscount,mountPurchase} from './branded-checkout.js';
import './branded-checkout.css';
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
function initials(email){ return clean(email).slice(0,2).toUpperCase() || 'CL'; }

function App(){
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);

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

  if(new URLSearchParams(location.hash.slice(1)).has('store_token')) return <Auth/>;
  const agreement = new URLSearchParams(window.location.search).get('agreement');
  if (agreement && session) return <ProjectAgreement key={session.user.id + agreement} id={agreement}/>;
  return session ? <Portal session={session} /> : <Auth />;
}

function ShellNotice({ title, text }){
  return (
    <main className="auth-wrap">
      <section className="auth-card">
        <img src={SITE.logo} className="auth-logo" alt="RE IMAGE logo" />
        <div className="kicker">{SITE.portalName}</div>
        <h1>{title}</h1>
        <p className="muted">{text}</p>
      </section>
    </main>
  );
}

function Auth(){
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const token = new URLSearchParams(location.hash.slice(1)).get('store_token');

  async function submit(e){
    e.preventDefault();
    setBusy(true);
    setNotice('');
    try {
      if(token){
        const { error } = await supabase.auth.verifyOtp({token_hash:token, type:'email'});
        if(error) throw error;
        history.replaceState(null, '', location.pathname + location.search);
        location.reload();
      } else {
        const params = new URLSearchParams(location.search);
        const response = await fetch(import.meta.env.VITE_SUPABASE_URL + '/functions/v1/storefront/login', {
          method: 'POST',
          headers: {'Content-Type':'application/json'},
          body: JSON.stringify({email: email.trim(), agreement: params.get('agreement'), order: params.get('order')}),
          signal: AbortSignal.timeout(20000)
        });
        if (!response.ok) throw new Error('Sign-in request failed');
        setNotice('If this email is linked to a purchase or client account, your sign-in link is on its way.');
      }
    } catch (error) {
      if (!token && ['TimeoutError','AbortError','TypeError'].includes(error.name)) {
        setNotice('The connection was interrupted. Check your inbox first, then try again if no link arrives.');
        return;
      }
      if(token) history.replaceState(null,'',location.pathname+location.search);
      setNotice(token ? 'This link has expired or was already used. Request a fresh link below.' : 'Unable to send a sign-in link. Please try again.');
    } finally {setBusy(false);}
  }
  return <main className="auth-wrap"><form className="auth-card" onSubmit={submit}>
    <img src={SITE.logo} className="auth-logo" alt="RE IMAGE"/>
    <h1>{token ? 'Open your portal' : 'Client sign-in'}</h1>
    {token ? <p>Continue to your purchases and project updates.</p> : <label>Email used at checkout
      <input className="input" type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} required/></label>}
    <button className="btn btn-primary full" disabled={busy}>{busy ? 'Please wait…' : token ? 'Open my portal' : 'Email me a magic link'}</button>
    <p role="status">{notice}</p>
  </form></main>;
}

function NewPurchase({email}){
  const [offers,setOffers]=useState(null),[selected,setSelected]=useState(''),[notice,setNotice]=useState('');
  async function load(event){
    if(!event.currentTarget.open || offers)return;
    const {data,error}=await supabase.functions.invoke('storefront/catalog',{method:'GET'});
    if(error){setNotice('Unable to load offers. Close and reopen to retry.');return;}
    setOffers(data.offers);setNotice('');
  }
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
    return mountPurchase(panel.current,{sku:selected,offer:discount?{...offer,once:discount.setupCents}:offer,email,back:()=>setBuying(false),
      async createSession(contact){
        const {data,error}=await supabase.functions.invoke('storefront/checkout',{body:{offer:selected,systemTerms:'split-v4',portalPurchase:true,...(discount?{promoCode:discount.code,quotedSetupCents:discount.setupCents}:{}),...contact}});
        if(error || !(contact.agreementPreview?data?.digest:data?.clientSecret))throw new Error('Unable to start checkout. Please check your contact details and try again.');
        return data;
      },
      complete:()=>location.assign('/?checkout=complete')});
  },[buying,selected,offers,email,discount]);
  function buy(){
    if(selected.startsWith('discover')){location.assign('https://reimagebs.com/checkout.html?offer='+encodeURIComponent(selected));return;}
    setBuying(true);
  }
  const setup=discount?.setupCents ?? offer?.once;
  const money=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n/100);
  return <details className="requests-card pad" onToggle={load}><summary>Start a purchase</summary>
    {offers && <label>Product or plan <select value={selected} disabled={buying} onChange={e=>{setDiscount(null);setPending(false);setSelected(e.target.value);}}><option value="">Select an offer</option>
      {Object.entries(offers).map(([sku,o])=><option key={sku} value={sku}>{o.title}</option>)}</select></label>}
    {offer && !buying && <>{split && <div className="setup-discount" ref={discountRoot}/>}
      {discount && <p>Setup before tax {money(offer.once)} · Discount {money(offer.once-setup)} · Discounted setup {money(setup)}</p>}
      <p>{split?money(Math.round(setup*.4))+' deposit today · '+money(setup-Math.round(setup*.4))+' remaining in one 60% or two 30% payments · '+money(offer.monthly)+'/month starting one calendar month after final payment':
      [offer.once && money(offer.once)+' one time',offer.monthly && money(offer.monthly)+'/month',offer.weekly && money(offer.weekly)+'/week for six months'].filter(Boolean).join(' · ')}. Applicable tax is shown before payment.</p>
      {discount && <p>Two-payment option · {money(Math.round(setup*.3))} at midpoint and {money(setup-Math.round(setup*.4)-Math.round(setup*.3))} at completion.</p>}
      <p>Use {email} for this purchase. Checkout collects your name, phone and payment authorization.</p>
      <button className="btn btn-primary" hidden={buying} disabled={pending} onClick={buy}>{selected.startsWith('discover')?'Continue to listing details':'Continue to details'}</button></>}
    <div ref={panel}/>{notice && <p role="status">{notice}</p>}</details>;
}

function PurchaseProgress({userId}){
  const [orders,setOrders]=useState([]);
  const [status,setStatus]=useState('Loading purchases…');
  useEffect(()=>{
    let current=true;
    async function refresh(){
      const rows=[];
      const selectedOrder=new URLSearchParams(location.search).get('order');
      for(let offset=0;current;offset+=500){
        let query=supabase.from('store_orders').select('id,title,business_name,buyer_name,offer,created_at,amount_paid,contract_ends_at,stage,stages,note,subscription_status,updated_at,store_history(stage,note,changed_at)').eq('customer_id',userId);
        if(selectedOrder)query=query.eq('id',selectedOrder);
        const {data,error}=await query.order('created_at',{ascending:false}).order('id').range(offset,offset+499);
        if(!current)return;
        if(error){setStatus('Unable to load purchases.');return;}
        rows.push(...data);
        if(data.length<500)break;
      }
      if(!current)return;
      setOrders(rows);
      setStatus(rows.length?'':selectedOrder?'This purchase is unavailable for this account.':'Your purchases will appear here.');
    }
    refresh();
    const timer=setInterval(refresh,15000);window.addEventListener('focus',refresh);
    return ()=>{current=false;clearInterval(timer);window.removeEventListener('focus',refresh);};
  },[userId]);
  const orderId = new URLSearchParams(location.search).get('order');
  const visible = orderId ? orders.filter(order => order.id === orderId) : orders;
  const date = value=>new Intl.DateTimeFormat('en-US',{dateStyle:'long',timeZone:'America/New_York'}).format(new Date(value));
  const money = cents=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);
  const project=visible.find(o=>o.business_name && o.stages?.[0]==='System project tracker');
  return <section className="requests-card pad purchase-log">{orderId && <a href="/">← All purchases</a>}<h1>{project ? 'Welcome, '+project.business_name : orderId && visible.length ? visible[0].title : 'Purchase history'}</h1>{project && <p>{project.buyer_name}</p>}
    {orderId && !visible.length && !status && <p>This purchase is unavailable for this account.</p>}
    {status && <p role="status">{status}</p>}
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
  const [section, setSection] = useState('progress');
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
      if(!selectedId && data?.[0]){
        setSelectedId(data[0].id);
      }
    }

    setLoading(false);
  }

  async function loadMessages(requestId){
    if(!requestId){
      setMessages([]);
      return;
    }

    const { data, error } = await supabase
      .from('messages')
      .select('*')
      .eq('request_id', requestId)
      .order('created_at', { ascending:true });

    if(error){
      console.error('Message load failed:', error);
      setMessages([]);
      return;
    }

    setMessages(data || []);
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    loadMessages(selected?.id);
  }, [selected?.id]);

  async function signOut(){
    await supabase.auth.signOut();
  }

  return (
    <div className="portal-shell">
      <header className="topbar">
        <div className="brand">
          <img src={SITE.logo} alt="RE IMAGE logo" />
          <span>{SITE.portalName}</span>
        </div>

        <div className="top-actions">
          <span className="avatar">{initials(session.user.email)}</span>
          <span className="email">{session.user.email}</span>
          <button className="btn btn-light" onClick={load}>Refresh</button>
          <button className="btn btn-light" onClick={signOut}>Sign Out</button>
        </div>
      </header>

      <main className="main">
        <nav className="client-nav" aria-label="Client sections">
          <button className="btn btn-light" aria-pressed={section==='progress'} onClick={()=>setSection('progress')}>Purchases</button>
          <button className="btn btn-light" aria-pressed={section==='requests'} onClick={()=>setSection('requests')}>Requests and messages</button>
        </nav>
        {section==='progress' && <NewPurchase email={session.user.email}/>}
        {section==='progress' ? <PurchaseProgress userId={session.user.id}/> : <><section className="hero-panel">
          <div>
            <h1>Track your requests</h1>
            <p className="muted">Submit a new request, view current status, and keep messages attached to each project.</p>
          </div>

          <RequestForm session={session} onCreated={load} />
        </section>

        {notice && <div className="notice show error">{notice}</div>}

        <section className="dashboard-grid">
          <div className="requests-card">
            <div className="card-head">
              <h2>My Requests</h2>
              <span>{requests.length} total</span>
            </div>

            {loading ? (
              <p className="muted pad">Loading requests...</p>
            ) : requests.length === 0 ? (
              <p className="muted pad">No requests yet.</p>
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

          <div className="detail-card">
            {selected ? (
              <RequestDetail
                request={selected}
                messages={messages}
                session={session}
                onMessageSent={() => loadMessages(selected.id)}
              />
            ) : (
              <p className="muted pad">Select a request to view details.</p>
            )}
          </div>
        </section>
        </>}
      </main>
    </div>
  );
}

function RequestForm({ session, onCreated }){
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    first_name:'',
    last_name:'',
    phone:'',
    business_name:'',
    service_choice:SITE.services[0],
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
    setNotice('Submitting request...');

    const row = {
      customer_id: session.user.id,
      email: session.user.email,
      first_name: clean(form.first_name),
      last_name: clean(form.last_name),
      phone: clean(form.phone),
      business_name: clean(form.business_name),
      service_choice: clean(form.service_choice),
      message: clean(form.message),
      status: 'new'
    };

    const { error } = await supabase
      .from('start_requests')
      .insert(row);

    setBusy(false);

    if(error){
      setNotice(error.message);
      return;
    }

    setNotice('Request submitted. It now appears in your admin portal too.');
    setForm({
      first_name:'',
      last_name:'',
      phone:'',
      business_name:'',
      service_choice:SITE.services[0],
      message:''
    });

    onCreated();
  }

  if(!open){
    return (
      <button className="btn btn-primary" onClick={() => setOpen(true)}>
        Submit New Request
      </button>
    );
  }

  return (
    <form className="quick-form" onSubmit={submit}>
      <div className="form-grid">
        <input
          className="input"
          placeholder="First name"
          value={form.first_name}
          onChange={e => update('first_name', e.target.value)}
          required
        />

        <input
          className="input"
          placeholder="Last name"
          value={form.last_name}
          onChange={e => update('last_name', e.target.value)}
        />

        <input
          className="input"
          placeholder="Phone"
          value={form.phone}
          onChange={e => update('phone', e.target.value)}
        />

        <input
          className="input"
          placeholder="Business name"
          value={form.business_name}
          onChange={e => update('business_name', e.target.value)}
        />

        <select
          className="input"
          value={form.service_choice}
          onChange={e => update('service_choice', e.target.value)}
        >
          {SITE.services.map(s => <option key={s}>{s}</option>)}
        </select>
      </div>

      <textarea
        className="input"
        placeholder="Tell us what you need..."
        value={form.message}
        onChange={e => update('message', e.target.value)}
        required
      />

      <div className="action-row">
        <button className="btn btn-primary" disabled={busy}>Send Request</button>
        <button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>Cancel</button>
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

      <div className="info-grid">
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

      <label>Original Request</label>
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
              <strong>{m.sender_role === 'customer' ? 'You' : 'RE IMAGE'}</strong>
              <p>{m.message}</p>
              <span>{formatDate(m.created_at)}</span>
            </div>
          ))
        )}
      </div>

      <form onSubmit={sendMessage} className="reply-form">
        <textarea
          className="input"
          placeholder="Write a reply..."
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
