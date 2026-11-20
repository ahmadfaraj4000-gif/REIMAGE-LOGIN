import React, {useEffect, useState} from 'react';
import {supabase} from './supabaseClient';
import SignaturePad from './SignaturePad';

export default function ProjectAgreement({id}) {
  const [agreement, setAgreement] = useState(null);
  const [name,setName] = useState('');
  const [ink,setInk] = useState('');
  const [accepted,setAccepted] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [refresh,setRefresh] = useState(0);
  useEffect(() => {
    let current = true;
    supabase.rpc('read_project_agreement',{p_id:id}).then(({data,error}) => {
      if (!current) return;
      if (error) setError('Unable to open this agreement. Check the link and the account you signed in with.');
      else { setAgreement(data); setError(''); }
    });
    return () => {current=false;};
  },[id,refresh]);
  async function sign(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const {error} = await supabase.rpc('sign_project_agreement',{p_id:id,p_name:name,p_png:ink,p_consent:accepted});
      if (error) throw error;
      setAgreement(null);
      setRefresh(value => value+1);
    } catch(e) { setError(e.message); }
    finally { setBusy(false); }
  }
  return <main className="project-agreement">
    {error && <p role="alert">{error}</p>}
    {agreement ? <>
      <article>{agreement.document}</article>
      {agreement.signed_at ? <section className="executed-signature">
        <h2>Electronic signature</h2><img src={agreement.signature_png} alt={'Signature of '+agreement.signer_name}/>
        <p>{agreement.signer_name} · Signed {new Date(agreement.signed_at).toUTCString()}</p>
        <button className="btn btn-primary" onClick={()=>window.print()}>Print or save PDF</button>
      </section> : agreement.can_sign ? <form onSubmit={sign}>
        <label>Full name<input className="input" value={name} required maxLength={160} disabled={busy} onChange={e=>setName(e.target.value)} /></label>
        <SignaturePad disabled={busy} value={ink} onChange={setInk}/>
        <label><input type="checkbox" required checked={accepted} disabled={busy} onChange={e=>setAccepted(e.target.checked)}/> I agree to the terms above and consent to sign this agreement electronically.</label>
        <button className="btn btn-primary" disabled={busy || !ink || !accepted || !name.trim()}>Sign agreement</button>
      </form> : <p>Awaiting customer signature.</p>}
    </> : !error && <p role="status">Loading agreement…</p>}
    <a href="/">Return to client portal</a>
  </main>;
}
