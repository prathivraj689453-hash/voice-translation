const $=id=>document.getElementById(id), BCP={en:"en-US",ta:"ta-IN",hi:"hi-IN",te:"te-IN",ml:"ml-IN",kn:"kn-IN"};
const NAMES={en:"English",ta:"Tamil",hi:"Hindi",te:"Telugu",ml:"Malayalam",kn:"Kannada"};
const GLYPH={en:"A",ta:"அ",hi:"अ",te:"అ",ml:"അ",kn:"ಅ"};
const REDUCE=matchMedia("(prefers-reduced-motion:reduce)").matches;
const REQUIRED_API=4;
let available=["en"],lastOut="",pollT,lastPacks=null,langKey="";
const busyPacks=new Map();   // pack id -> "add" | "remove"  (request in flight)
const esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const chip=c=>`<span class="chip" style="--c:var(--c-${c})">${NAMES[c]}</span>`;
function toast(m,err){const t=$("toast");t.textContent=m;t.className=err?"err":"";t.style.display="block";clearTimeout(t._h);t._h=setTimeout(()=>t.style.display="none",err?6000:3500)}
function ask(title,text,yes){return new Promise(res=>{$("mTitle").textContent=title;$("mText").textContent=text;$("mYes").textContent=yes||"Confirm";
  const m=$("modal");m.classList.add("on");$("mNo").focus();
  const done=v=>{m.classList.remove("on");$("mYes").onclick=$("mNo").onclick=m.onclick=null;res(v)};
  $("mYes").onclick=()=>done(true);$("mNo").onclick=()=>done(false);m.onclick=e=>{if(e.target===m)done(false)}})}
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&$("modal").classList.contains("on"))$("mNo").click()});

/* theme, tabs, 3D tilt */
document.documentElement.dataset.theme=localStorage.theme||"dark";
$("themeBtn").onclick=()=>{const d=document.documentElement.dataset.theme==="dark"?"light":"dark";document.documentElement.dataset.theme=d;localStorage.theme=d};
$("nav").onclick=e=>{const b=e.target.closest(".nv");if(!b)return;const t=b.dataset.t;
  document.querySelectorAll(".nv").forEach(x=>x.classList.toggle("on",x===b));
  document.querySelectorAll(".tab").forEach(x=>x.classList.toggle("on",x.id===t));
  if(t==="history")loadHistory();if(t==="stats")loadStats();if(t==="packs")loadPacks()};
document.querySelectorAll("[data-tilt]").forEach(el=>{
  const [my,mx,bx=0]=el.dataset.tilt.split(",").map(Number);
  const set=(ry,rx)=>{el.style.setProperty("--ry",ry+"deg");el.style.setProperty("--rx",rx+"deg")};
  set(0,bx);if(REDUCE)return;
  el.addEventListener("pointermove",e=>{const r=el.getBoundingClientRect();
    set(((e.clientX-r.left)/r.width-.5)*my,bx-((e.clientY-r.top)/r.height-.5)*mx)});
  el.addEventListener("pointerleave",()=>set(0,bx))});

/* 3D language ring */
$("ringSpin").innerHTML=Object.keys(NAMES).map((c,i)=>
  `<div class="tile" data-l="${c}" style="--i:${i};--c:var(--c-${c})" role="button" tabindex="0" aria-label="Translate into ${NAMES[c]}"><b>${GLYPH[c]}</b><span>${NAMES[c]}</span></div>`).join("");
function pickTarget(l){if(!available.includes(l))return toast(`${NAMES[l]} is not downloaded yet. Open Language packs to add it.`,true);
  $("tgt").value=l;if($("src").value===l)$("src").value=l==="en"?"ta":"en";updBtn();toast("Translating into "+NAMES[l])}
$("ringSpin").onclick=e=>{const t=e.target.closest(".tile");if(t)pickTarget(t.dataset.l)};
$("ringSpin").onkeydown=e=>{if(e.key==="Enter"){const t=e.target.closest(".tile");if(t)pickTarget(t.dataset.l)}};
function markTiles(){document.querySelectorAll(".tile").forEach(t=>t.classList.toggle("off",!available.includes(t.dataset.l)))}

/* ---------- language packs: Download / Remove ---------- */
const PACK_TEXT={
  hi:["Hindi","Works with English. Two small models, about 300 MB."],
  dra:["Tamil · Telugu · Malayalam · Kannada","These four languages share one model, so you download and remove them together."],
  nllb:["All-in-one · best quality","Optional larger model. Translates directly between any two of the six languages."]};
function art(p){const ls=p.id==="nllb"?["ta","hi","te","ml","kn"]:p.langs;
  return ls.map((l,i)=>`<div class="gt" style="--n:${i};--c:var(--c-${l})">${GLYPH[l]}</div>`).join("")}

function renderPacks(){
  if(!lastPacks)return;
  const inst=lastPacks.filter(p=>p.state==="installed");
  $("sumA").textContent=`${inst.length} of ${lastPacks.length} packs installed`;
  $("sumB").textContent=`${inst.reduce((a,p)=>a+p.disk_mb,0)} MB on disk`;
  $("packList").innerHTML=lastPacks.map(p=>{
    const w=busyPacks.get(p.id),dl=["queued","downloading"].includes(p.state),[title,sub]=PACK_TEXT[p.id]||[p.name,""];
    let st="",btn="";
    if(w){st=w==="remove"?"Removing…":"Starting…";btn=`<button disabled>⏳ Please wait</button>`}
    else if(dl){
      st=p.state==="queued"?"Waiting for the other download to finish…":
        `Downloading · part ${p.step} of ${p.steps}${p.done_mb?` · ${p.done_mb} MB received`:""}`;
      st+='<div class="prog"><i></i></div>';
      btn=`<button disabled>Keep the black window open</button>`}
    else if(p.state==="installed"){
      st=`<span class="pill">✓ Installed · ${p.disk_mb} MB</span>`;
      btn=`<button class="red" data-a="delete" data-id="${p.id}">🗑 Remove ${p.id==="dra"?"all four":"pack"}</button>`}
    else if(p.state==="error"){
      st=`<span class="err-t">Download failed: ${esc((p.error||"").slice(0,120))}</span>`;
      btn=`<button class="warm" data-a="install" data-id="${p.id}">↻ Try again</button>`}
    else if(p.on_disk){st="Model files are already on disk.";btn=`<button class="green" data-a="install" data-id="${p.id}">➕ Add (no download)</button>`}
    else{st=`${esc(p.size)} download`;btn=`<button class="green" data-a="install" data-id="${p.id}">⬇ Download</button>`}
    return `<div class="pk" data-id="${p.id}"><div class="art">${art(p)}</div><h3>${esc(title)}</h3>
      <p class="muted sub">${esc(sub)}</p><div class="state">${st}</div><div class="acts">${btn}</div></div>`}).join("")}

async function loadPacks(){clearTimeout(pollT);let busy=false;
  try{const r=await fetch("/api/packs");if(!r.ok)throw 0;const d=await r.json();
    $("stale").classList.toggle("on",(d.api||0)<REQUIRED_API);
    available=d.available;lastPacks=d.packs;
    busy=d.packs.some(p=>["queued","downloading"].includes(p.state));
    renderPacks();markTiles();
    $("badge").className="status"+(busy?" busy":"");
    $("badgeText").textContent=busy?"Downloading…":available.length+" languages ready"}
  catch(e){$("badge").className="status off";$("badgeText").textContent="Backend offline";busy=true}
  fillLangs();pollT=setTimeout(loadPacks,busy?1500:15000)}

async function pk(id,a){
  const p=(lastPacks||[]).find(x=>x.id===id),title=(PACK_TEXT[id]||[id])[0];
  if(busyPacks.has(id))return;
  if(a==="delete"){
    const ok=await ask(`Remove ${title}?`,`This deletes the downloaded model from your disk and frees about ${p?p.disk_mb:0} MB. You can download it again any time.`,"Remove");
    if(!ok)return}
  busyPacks.set(id,a==="delete"?"remove":"add");renderPacks();
  try{
    const r=await fetch(`/api/packs/${id}/${a}`,{method:"POST"});
    const d=await r.json().catch(()=>({}));
    if(!r.ok)toast(d.error||"Something went wrong.",true);
    else if(a==="delete"){
      if(d.pending)toast("Removed from the app. Windows still has some files open, so they are deleted the next time you start it.");
      else toast(`Removed. Freed ${d.freed_mb} MB.`)}
    else toast(d.instant?"Added.":"Download started. Keep the black window open.")}
  catch(e){toast("Cannot reach the app. Is the black window still open?",true)}
  busyPacks.delete(id);loadPacks()}
$("packList").onclick=e=>{const b=e.target.closest("button[data-a]");if(b)pk(b.dataset.id,b.dataset.a)};

function fillLangs(){const key=available.join(",");if(key===langKey)return;langKey=key;   // rebuild only when something changed
  const dflt=["en","ta","en","ta"];
  document.querySelectorAll(".lang").forEach((s,i)=>{const cur=s.value;
    s.innerHTML=Object.keys(NAMES).map(c=>`<option value="${c}" ${available.includes(c)?"":"disabled"}>${NAMES[c]}${available.includes(c)?"":" (not downloaded)"}</option>`).join("");
    s.value=cur&&available.includes(cur)?cur:(available.includes(dflt[i])?dflt[i]:"en")});
  updBtn()}
function updBtn(){$("goBtn").disabled=!(available.includes($("src").value)&&available.includes($("tgt").value)&&$("src").value!==$("tgt").value)}
$("src").onchange=$("tgt").onchange=updBtn;

/* helpers */
function detectLang(t){const r=[["ta",/[\u0B80-\u0BFF]/],["te",/[\u0C00-\u0C7F]/],["kn",/[\u0C80-\u0CFF]/],["ml",/[\u0D00-\u0D7F]/],["hi",/[\u0900-\u097F]/]];
  for(const[c,re]of r)if(re.test(t))return c;return /[A-Za-z]/.test(t)?"en":null}
async function api(text,src,tgt,save=true){
  const r=await fetch("/api/translate",{method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({text,source_language:src,target_language:tgt,mode:$("mode").value,save})});
  const d=await r.json();if(!r.ok)throw new Error(d.error||"Failed");return d}
function speak(text,lang){if(!text)return;const u=new SpeechSynthesisUtterance(text);u.lang=BCP[lang];u.rate=+$("rate").value;
  const v=speechSynthesis.getVoices().find(v=>v.lang.replace("_","-").toLowerCase()===BCP[lang].toLowerCase());
  if(v)u.voice=v;else toast("No installed voice for "+NAMES[lang]+". Using the browser default.");
  speechSynthesis.cancel();speechSynthesis.speak(u)}
function listen(lang,onText,btn,final){const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!SR)return toast("Speech recognition needs Chrome",true);
  const r=new SR();r.lang=BCP[lang];r.interimResults=true;r.continuous=false;btn.classList.add("live");
  r.onresult=e=>{let t="";for(const x of e.results)t+=x[0].transcript;onText(t,e.results[e.results.length-1].isFinal)};
  r.onerror=e=>toast("Mic error: "+e.error,true);r.onend=()=>{btn.classList.remove("live");final&&final()};r.start()}

/* translate tab */
async function go(){const text=$("orig").value.trim();if(!text)return;
  let src=$("src").value;
  if($("detect").checked){const d=detectLang(text);if(d&&d!==src&&available.includes(d)){src=d;$("src").value=d;if(d===$("tgt").value)$("tgt").value=d==="en"?"ta":"en";toast("Detected "+NAMES[d])}}
  if(src===$("tgt").value)return toast("Choose two different languages",true);
  $("goBtn").disabled=true;$("status").textContent="⏳ Translating…";
  try{const d=await api(text,src,$("tgt").value);$("out").value=lastOut=d.translated_text;
    $("meta").textContent=`${d.ms} ms · ${d.mode}${d.cached?" · cached":""}`;$("status").textContent="";
    if($("autoSpeak").checked)speak(d.translated_text,$("tgt").value)}
  catch(e){$("status").textContent="❌ "+e.message}
  updBtn()}
$("goBtn").onclick=go;
$("orig").oninput=()=>$("chars").textContent=$("orig").value.length;
$("orig").onkeydown=e=>{if(e.ctrlKey&&e.key==="Enter")go()};
$("micBtn").onclick=()=>listen($("src").value,(t,fin)=>{$("orig").value=t;$("orig").oninput();},$("micBtn"),()=>{if($("auto").checked)go()});
$("clearBtn").onclick=()=>{$("orig").value=$("out").value="";$("orig").oninput();$("meta").textContent=""};
$("swapBtn").onclick=()=>{[$("src").value,$("tgt").value]=[$("tgt").value,$("src").value];[$("orig").value,$("out").value]=[$("out").value,$("orig").value];$("orig").oninput();updBtn()};
$("listenBtn").onclick=()=>speak($("out").value,$("tgt").value);
$("copyBtn").onclick=()=>$("out").value?navigator.clipboard.writeText($("out").value).then(()=>toast("Copied")):toast("Nothing to copy",true);
$("dlBtn").onclick=()=>{if(!$("out").value)return toast("Nothing to save",true);
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([$("out").value],{type:"text/plain;charset=utf-8"}));a.download="translation.txt";a.click()};
$("fileBtn").onclick=()=>$("file").click();
$("file").onchange=async e=>{const f=e.target.files[0];if(f){$("orig").value=(await f.text()).slice(0,1000);$("orig").oninput();toast("File loaded")}};

/* conversation */
function bubble(who,from,to,a,b){const c=$("chat");if(c.querySelector("p.muted"))c.innerHTML="";
  c.insertAdjacentHTML("beforeend",`<div class="bubble ${who==="B"?"b":""}"><small>${who}: ${NAMES[from]} → ${NAMES[to]}</small>${esc(a)}<br><b>${esc(b)}</b></div>`);c.lastChild.scrollIntoView({block:"nearest"})}
function turn(who){const from=$(who==="A"?"la":"lb").value,to=$(who==="A"?"lb":"la").value;
  if(from===to)return toast("Pick different languages for A and B",true);
  let said="";listen(from,t=>said=t,$(who==="A"?"micA":"micB"),async()=>{if(!said)return;
    try{const d=await api(said,from,to);bubble(who,from,to,said,d.translated_text);speak(d.translated_text,to)}catch(e){toast(e.message,true)}})}
$("micA").onclick=()=>turn("A");$("micB").onclick=()=>turn("B");
$("chatClear").onclick=()=>$("chat").innerHTML='<p class="muted">Conversation will appear here.</p>';

/* history */
async function loadHistory(){const u=`/api/history?q=${encodeURIComponent($("q").value)}${$("favOnly").checked?"&fav=1":""}`;
  const rows=await (await fetch(u)).json();
  $("hlist").innerHTML=rows.length?rows.map(h=>`<div class="hi"><div style="flex:1"><div class="meta">${chip(h.src)}<span class="muted">→</span>${chip(h.tgt)}<span class="muted">${esc(h.ts)} · ${h.ms} ms</span></div>${esc(h.original)}<br><b>${esc(h.translated)}</b></div>
    <button class="ghost icon" onclick="fav(${h.id})" aria-label="Toggle star">${h.fav?"⭐":"☆"}</button></div>`).join(""):'<p class="muted">No translations yet. Translate something and it shows up here.</p>'}
async function fav(id){await fetch(`/api/history/${id}/fav`,{method:"POST"});loadHistory()}
$("q").oninput=loadHistory;$("favOnly").onchange=loadHistory;
$("exportBtn").onclick=()=>location.href="/api/history/export";
$("clearHist").onclick=async()=>{if(await ask("Clear history?","This deletes every translation that is not starred.","Clear")){await fetch("/api/history/clear",{method:"POST"});loadHistory();toast("History cleared")}};

/* dashboard */
function bars(el,rows,key,label){const m=Math.max(1,...rows.map(r=>r[key]));
  el.innerHTML=rows.length?rows.map(r=>`<div style="margin:14px 0"><div class="muted">${label(r)}</div><div class="bar" style="width:${r[key]/m*100}%"></div></div>`).join(""):'<p class="muted">No data yet.</p>'}
async function loadStats(){const d=await (await fetch("/api/stats")).json();
  $("statBox").innerHTML=[["Translations",d.total],["Avg latency",d.avg_ms+" ms"],["Cache hits",d.cache_hits],["Characters",d.chars]].map(x=>`<div><b>${x[1]}</b>${x[0]}</div>`).join("");
  bars($("pairs"),d.pairs,"n",r=>`${r.p.split("→").map(c=>NAMES[c]).join(" → ")} · ${r.n}`);
  bars($("modes"),d.modes,"a",r=>`${r.mode} · ${r.a} ms (${r.n} runs)`)}

loadPacks();
