const CDN = 'https://cdn.jsdelivr.net/npm/';
const load = src => new Promise((ok,no) => { const s = document.createElement('script'); s.src = CDN+src; s.onload = ok; s.onerror = no; document.head.append(s) });

async function staff(){
  const me = await rpc('oq_me');
  if(!me.teacher && !me.admin){ alert('This account is not a doctor or admin'); return signOut() }
  if(!me.verified) return faceGate(me.enrolled);
  me.admin ? adminPanel() : teacherPage();
}
async function signOut(){ await db.auth.signOut(); location.reload() }

async function faceGate(enrolled){
  app.innerHTML = `<h2>${enrolled?'Verify your face':'Register your face'}</h2><p>Look straight at the camera in good light. Your face is stored as numbers only, not as a photo.</p>
  <video id="cam" autoplay muted playsinline style="width:100%;border-radius:8px"></video><button id="scan" disabled>Loading…</button><button id="out">Sign out</button>`;
  let stream;
  $('out').onclick = signOut;
  try{
    if(!window.faceapi) await load('@vladmandic/face-api@1.7.15/dist/face-api.js');
    const url = CDN+'@vladmandic/face-api@1.7.15/model';
    await Promise.all(['tinyFaceDetector','faceLandmark68Net','faceRecognitionNet'].map(n => faceapi.nets[n].loadFromUri(url)));
    stream = await navigator.mediaDevices.getUserMedia({video:{facingMode:'user'}});
    $('cam').srcObject = stream;
  }catch(e){ return alert('Camera or face model failed: '+e.message) }
  $('scan').disabled = false; $('scan').textContent = enrolled?'Verify':'Register';
  $('scan').onclick = async () => {
    $('scan').disabled = true;
    const found = [];
    for(let i=0;i<8 && found.length<3;i++){
      const r = await faceapi.detectSingleFace($('cam'), new faceapi.TinyFaceDetectorOptions()).withFaceLandmarks().withFaceDescriptor();
      if(r) found.push(r.descriptor);
    }
    let ok = false;
    if(found.length===3) ok = await rpc('oq_face',{d:Array.from({length:128},(_,i)=>(found[0][i]+found[1][i]+found[2][i])/3)});
    if(!ok){ $('scan').disabled = false; return alert(found.length<3?'No clear face found':'Face does not match') }
    stream.getTracks().forEach(t=>t.stop());
    staff();
  };
}

async function fn(body){
  for(let i=1;;i++){
    const {data,error} = await db.functions.invoke('oust',{body});
    if(error?.name==='FunctionsFetchError' && body.action==='generate' && i<3){ await new Promise(r=>setTimeout(r,i*2000)); continue }
    const msg = error ? (error.name==='FunctionsFetchError' ? 'No connection to the server. Check your network and try again.' : error.message) : data?.error;
    if(msg){ alert(msg); throw new Error(msg) }
    return data;
  }
}

async function adminPanel(){
  const list = await rpc('oq_admin');
  app.innerHTML = `<section><h2>Add a doctor</h2><input id="de" type="email" placeholder="Doctor email"><input id="dp" type="password" placeholder="Password (8+ characters)"><button id="add">Add doctor</button></section>
  <section><h2>Doctors (${list.length})</h2>${list.map(e=>`<div class="row"><span>${esc(e)}</span><button class="ghost" data-a="reset" data-e="${esc(e)}">Reset face</button><button class="danger" data-a="remove" data-e="${esc(e)}">Remove</button></div>`).join('')||'<p>No doctors yet. Add one above.</p>'}</section><button class="ghost" id="out">Sign out</button>`;
  $('out').onclick = signOut;
  $('add').onclick = async () => {
    const email = $('de').value.trim(), password = $('dp').value;
    if(!email || password.length<8) return alert('Enter an email and a password of 8+ characters');
    const r = await fn({action:'adddoctor',email,password});
    if(r.existed) alert('Account already existed: its password was not changed');
    adminPanel();
  };
  app.querySelectorAll('[data-a]').forEach(b => b.onclick = async () => {
    if(!confirm((b.dataset.a==='reset'?'Reset the face for ':'Remove ')+b.dataset.e+'?')) return;
    await rpc('oq_admin',{p_action:b.dataset.a,p_email:b.dataset.e}); adminPanel();
  });
}

async function officeText(file){
  if(!window.JSZip) await load('jszip@3.10.1/dist/jszip.min.js');
  const zip = await JSZip.loadAsync(file);
  const names = Object.keys(zip.files).filter(n => /^(word\/document|ppt\/slides\/slide\d+)\.xml$/.test(n)).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
  const parts = await Promise.all(names.map(async n => {
    const x = new DOMParser().parseFromString(await zip.file(n).async('string'),'text/xml');
    return [...x.getElementsByTagName('*')].filter(e=>e.localName==='p').map(p=>[...p.getElementsByTagName('*')].filter(e=>e.localName==='t').map(e=>e.textContent).join('')).join('\n');
  }));
  return parts.join('\n');
}

function teacherPage(){
  editor();
  $('qs').previousElementSibling.insertAdjacentHTML('beforebegin', `<h3>Generate from a lecture</h3><input id="file" type="file" aria-label="Lecture file"><textarea id="src" rows="4" dir="auto" placeholder="Or paste lecture text"></textarea><input id="count" type="number" value="10" min="1" max="30" aria-label="Number of questions"><button id="gen">Generate questions</button>`);
  app.insertAdjacentHTML('beforeend','<button class="ghost" id="out">Sign out</button>');
  $('out').onclick = signOut;
  $('gen').onclick = async () => {
    const f = $('file').files[0], typed = $('src').value.trim();
    if(!f && !typed) return alert('Choose a file or paste text');
    $('gen').disabled = true; $('gen').textContent = f ? 'Reading file…' : 'Generating…';
    try{
      let got;
      try{ got = f ? await readLecture(f) : {text:''} }
      catch(e){ return alert('Could not read this file: '+e.message) }
      const body = {action:'generate',count:+$('count').value,text:sample(typed+'\n'+got.text),images:got.images};
      if(!body.text.trim() && !body.images) return alert('No readable content in this file');
      $('gen').textContent = 'Generating…';
      const {questions} = await fn(body);
      const made = questions.map(q => [q.t, ...q.o.map((o,i)=>(i===q.a?'*':'')+o)].map(s=>String(s).replace(/\s+/g,' ')).join('\n')).join('\n\n');
      $('qs').value = [$('qs').value.trim(), made].filter(Boolean).join('\n\n'); $('qs').oninput();
    } finally { $('gen').disabled = false; $('gen').textContent = 'Generate questions' }
  };
}

const spread = (n,max) => Array.from({length:Math.min(n,max)},(_,i)=>Math.floor(i*n/Math.min(n,max)));
// Long lectures: take slices from the whole text, not only the start
function sample(s){ if(s.length<=90000) return s; const step = s.length/30; return Array.from({length:30},(_,i)=>s.substr(Math.floor(i*step),3000)).join('\n') }
function jpeg(source,w,h){
  const k = Math.min(1,1100/Math.max(w,h)), c = document.createElement('canvas');
  c.width = w*k; c.height = h*k;
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0,0,c.width,c.height); x.drawImage(source,0,0,c.width,c.height);
  return c.toDataURL('image/jpeg',0.6).split(',')[1];
}
async function readPdf(file){
  const v = 'pdfjs-dist@3.11.174/legacy/build/';
  if(!window.pdfjsLib) await load(v+'pdf.min.js');
  pdfjsLib.GlobalWorkerOptions.workerSrc = CDN+v+'pdf.worker.min.js';
  const url = URL.createObjectURL(file);
  const pdf = await pdfjsLib.getDocument({url}).promise;
  let text = '';
  for(let i=1;i<=pdf.numPages;i++) text += (await (await pdf.getPage(i)).getTextContent()).items.map(x=>x.str+(x.hasEOL?'\n':' ')).join('')+'\n';
  // Scanned pages, or Arabic stored as display shapes: send page pictures instead
  if(text.replace(/\s/g,'').length >= pdf.numPages*80 && !/[\uFB50-\uFDFF\uFE70-\uFEFC]{3}/.test(text)) return {text};
  const images = [];
  for(const i of spread(pdf.numPages,20)){
    const page = await pdf.getPage(i+1), base = page.getViewport({scale:1});
    const view = page.getViewport({scale:1100/Math.max(base.width,base.height)});
    const c = document.createElement('canvas'); c.width = view.width; c.height = view.height;
    await page.render({canvasContext:c.getContext('2d'),viewport:view}).promise;
    images.push(jpeg(c,c.width,c.height));
  }
  return {text:'',images};
}
async function readLecture(f){
  let name = f.name.toLowerCase();
  if(f.type.includes('wordprocessingml')) name += '.docx';
  if(f.type.includes('presentationml')) name += '.pptx';
  if(name.endsWith('.pdf') || f.type==='application/pdf') return readPdf(f);
  if(/\.(docx|pptx)$/.test(name)){
    const text = await officeText(f);
    if(text.trim().length<80) throw new Error('it has almost no text (pictures only?). Save it as PDF and upload that.');
    return {text};
  }
  if(/\.(doc|ppt)$/.test(name)) throw new Error('old .doc and .ppt are not supported. Save as .docx, .pptx or PDF.');
  if(f.type.startsWith('image/')){
    const img = await createImageBitmap(f);
    return {text:'',images:[jpeg(img,img.width,img.height)]};
  }
  if(f.type.startsWith('text/') || /\.(txt|md|csv)$/.test(name)) return {text:await f.text()};
  throw new Error('use PDF, Word, PowerPoint, an image or a text file');
}
