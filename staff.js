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
  const {data,error} = await db.functions.invoke('oust',{body});
  const msg = error?.message || data?.error;
  if(msg){ alert(msg); throw new Error(msg) }
  return data;
}

async function adminPanel(){
  const list = await rpc('oq_admin');
  app.innerHTML = `<h2>Admin</h2><button id="quiz">Create a quiz</button><h3>Add a doctor</h3><input id="de" type="email" placeholder="Doctor email"><input id="dp" type="password" placeholder="Temporary password (8+ characters)"><button id="add">Add doctor</button>
  <h3>Doctors</h3>${list.map(e=>`<p>${esc(e)}</p><button data-a="reset" data-e="${esc(e)}">Reset face</button><button data-a="remove" data-e="${esc(e)}">Remove</button>`).join('')}<button id="out">Sign out</button>`;
  $('quiz').onclick = teacherPage; $('out').onclick = signOut;
  $('add').onclick = async () => {
    const r = await fn({action:'adddoctor',email:$('de').value.trim(),password:$('dp').value});
    if(r.existed) alert('Account already existed: its password was not changed');
    adminPanel();
  };
  app.querySelectorAll('[data-a]').forEach(b => b.onclick = async () => { await rpc('oq_admin',{p_action:b.dataset.a,p_email:b.dataset.e}); adminPanel() });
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
  $('qs').insertAdjacentHTML('beforebegin', `<h3>Generate from a lecture</h3><input id="file" type="file" accept=".pdf,.docx,.pptx,.txt"><textarea id="src" rows="4" dir="auto" placeholder="Or paste lecture text"></textarea><input id="count" type="number" value="10" min="1" max="30" aria-label="Number of questions"><button id="gen">Generate questions</button>`);
  $('gen').onclick = async () => {
    const f = $('file').files[0], body = {action:'generate',count:+$('count').value,text:$('src').value};
    if(!f && !body.text.trim()) return alert('Choose a file or paste text');
    if(f && f.size > 10e6) return alert('File must be under 10 MB');
    $('gen').disabled = true; $('gen').textContent = 'Generating…';
    try{
      if(f && /\.pdf$/i.test(f.name)) body.pdf = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.readAsDataURL(f) });
      else if(f) body.text += '\n' + (/\.(docx|pptx)$/i.test(f.name) ? await officeText(f) : await f.text());
      const {questions} = await fn(body);
      const made = questions.map(q => [q.t, ...q.o.map((o,i)=>(i===q.a?'*':'')+o)].map(s=>String(s).replace(/\s+/g,' ')).join('\n')).join('\n\n');
      $('qs').value = [$('qs').value.trim(), made].filter(Boolean).join('\n\n'); $('qs').oninput();
    } finally { $('gen').disabled = false; $('gen').textContent = 'Generate questions' }
  };
}
