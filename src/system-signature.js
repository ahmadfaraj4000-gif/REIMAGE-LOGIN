export function signAgreement(preview, customer){
  const dialog=document.createElement('dialog');dialog.className='system-signature signing-form';
  dialog.setAttribute('aria-labelledby','system-sign-title');
  dialog.innerHTML = `
    <form>
      <header class="signature-heading">
        <h2 id="system-sign-title" tabindex="-1" autofocus>Review and sign</h2>
        <button type="button" data-close aria-label="Close agreement">×</button>
      </header>
      <div class="signature-layout">
        <div class="agreement-document">
          <div class="document-heading"><h3>Website Service Agreement</h3><button type="button" data-jump>Skip to signature</button></div>
          <iframe title="Website Service Agreement" sandbox></iframe>
        </div>
        <section class="signature-panel">
          <h3>Your signature</h3>
          <label class="agreement-consent"><input type="checkbox" name="ack" value="I have read" required><span>I have read and agree to the Website Service Agreement.</span></label>
          <fieldset><legend>Signature method</legend><div class="signature-methods">
            <label><input type="radio" name="method" value="typed" checked><span>Type signature</span></label>
            <label><input type="radio" name="method" value="drawn"><span>Draw signature</span></label>
          </div></fieldset>
          <label data-typed>Type your full name<input name="signature" autocomplete="name"></label>
          <div data-drawn hidden><canvas width="600" height="150" aria-label="Draw your signature"></canvas><button type="button" data-clear>Clear drawing</button></div>
          <p role="status"></p>
          <button class="btn btn-primary" type="submit">Sign agreement and continue to payment</button>
        </section>
      </div>
    </form>`;
  const form=dialog.querySelector('form'),ack=form.elements.ack,canvas=form.querySelector('canvas'),ctx=canvas.getContext('2d');
  const strokes=[];let stroke;
  dialog.querySelector('iframe').srcdoc=preview.html;
  dialog.querySelector('[data-close]').onclick=()=>dialog.close();
  dialog.querySelector('[data-jump]').onclick=()=>ack.focus();
  form.elements.signature.placeholder=customer;
  form.onchange=()=>{
    const drawn=form.elements.method.value==='drawn';
    form.querySelector('[data-drawn]').hidden=!drawn;form.querySelector('[data-typed]').hidden=drawn;
  };
  function point(e){
    const box=canvas.getBoundingClientRect();
    return [Math.max(0,Math.min(600,Math.round((e.clientX-box.left)*600/box.width))),Math.max(0,Math.min(150,Math.round((e.clientY-box.top)*150/box.height)))];
  }
  canvas.onpointerdown=e=>{if(!e.isPrimary)return;canvas.setPointerCapture(e.pointerId);stroke=[point(e)];strokes.push(stroke);ctx.beginPath();ctx.moveTo(...stroke[0]);};
  canvas.onpointermove=e=>{if(!stroke || !e.isPrimary)return;const p=point(e);stroke.push(p);ctx.lineTo(...p);ctx.lineWidth=3;ctx.strokeStyle='#17304a';ctx.stroke();};
  canvas.onlostpointercapture=()=>{stroke=null;};
  form.querySelector('[data-clear]').onclick=()=>{strokes.length=0;ctx.clearRect(0,0,600,150);};
  document.body.append(dialog);dialog.showModal();
  return new Promise(resolve=>{
    let result=null;
    dialog.onclose=()=>{dialog.remove();resolve(result);};
    form.onsubmit=e=>{
      e.preventDefault();const method=form.elements.method.value,name=form.elements.signature.value.trim();
      const status=form.querySelector('[role=status]');
      if(!ack.checked){status.textContent='Check the box to agree before signing.';ack.focus();return;}
      if(method==='typed' && name!==customer){status.textContent='Enter the customer name exactly as shown on the agreement.';return;}
      if(method==='drawn' && !strokes.some(s=>s.length>2)){status.textContent='Draw your signature before continuing.';return;}
      result={digest:preview.digest,method,name,ack:ack.value,strokes:method==='drawn'?strokes:undefined};dialog.close();
    };
  });
}
