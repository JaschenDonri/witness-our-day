(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const quiz = $("puzzle");
  const choices = Array.from(quiz.querySelectorAll("[data-letter]"));
  const titles = {};
  for (const button of choices) {
    titles[button.dataset.letter] = button.querySelector("span").textContent.trim();
  }
  const answers = Object.keys(titles);
  const reduced = () => !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);

  const invitation = document.querySelector(".secret-invite");
  // Make the invitation the real end of the page until a new gesture starts there.
  // The first flick can coast to a stop without a scroll handler fighting momentum.
  function pauseBeforePuzzle() {
    function target() {
      const node = $(location.hash.slice(1));
      return node && quiz.contains(node) ? node : null;
    }
    if (target()) return () => {};
    quiz.hidden = true;
    invitation.setAttribute("aria-expanded", "false");
    const listeners = [];
    function listen(type, handler, passive = true) {
      window.addEventListener(type, handler, {passive});
      listeners.push([type, handler]);
    }
    function unlock() {
      quiz.hidden = false;
      invitation.setAttribute("aria-expanded", "true");
      for (const [type, handler] of listeners) window.removeEventListener(type, handler);
      listeners.length = 0;
    }
    function atEnd() {
      return !document.documentElement.classList.contains("wishes-open") &&
        Math.abs(invitation.getBoundingClientRect().bottom - document.documentElement.clientHeight) <= 2;
    }
    // Let the browser commit the new page height and any native movement first.
    // Only carry over a gesture if the old scroll limit actually swallowed it.
    function carryIfNeeded(distance) {
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (atEnd()) window.scrollBy(0, distance);
      }));
    }
    let start = null;
    listen("touchstart", event => {
      const finger = event.touches[0];
      start = event.touches.length === 1 && atEnd() ? {x:finger.clientX, y:finger.clientY} : null;
    });
    listen("touchcancel", () => { start = null; });
    function swipe(event) {
      if (!start || event.touches.length > 1) return;
      const finger = event.touches[0] || event.changedTouches[0];
      const dy = start.y - finger.clientY;
      const dx = Math.abs(start.x - finger.clientX);
      if (dy < -5 || dx > Math.max(8, dy) || document.documentElement.classList.contains("wishes-open")) start = null;
      if (!start || dy < 5) return;
      unlock();
      // Some mobile webviews latch onto the old bottom for the whole swipe.
      // Carry over just the finger travel if native scrolling never started.
      const finish = end => {
        window.removeEventListener("touchend", finish);
        window.removeEventListener("touchcancel", finish);
        if (end.type !== "touchend" || end.touches.length) return;
        const distance = start.y - end.changedTouches[0].clientY;
        if (distance > 5) carryIfNeeded(distance);
      };
      if (event.type === "touchend") finish(event);
      else {
        window.addEventListener("touchend", finish, {passive:true});
        window.addEventListener("touchcancel", finish, {passive:true});
      }
    }
    listen("touchmove", swipe);
    listen("touchend", swipe);
    // Read the edge before native wheel scrolling, not after a large delta lands.
    // Ignore the tail of a trackpad gesture without cancelling native scrolling.
    let lastWheel = -Infinity;
    listen("wheel", event => {
      if (event.ctrlKey || event.shiftKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
      const fresh = event.timeStamp - lastWheel > 180;
      lastWheel = event.timeStamp;
      if (!fresh || event.deltaY <= 0 || !atEnd()) return;
      const page = document.documentElement.clientHeight;
      const unit = event.deltaMode === 2 ? page : event.deltaMode === 1 ? 16 : 1;
      unlock();
      // Some webviews deliver device-pixel deltas. Don't skip over the board.
      carryIfNeeded(Math.min(page, event.deltaY * unit));
    }, false);
    listen("keydown", event => {
      if (event.repeat || event.defaultPrevented || event.shiftKey || event.altKey ||
          event.ctrlKey || event.metaKey || event.target.closest?.("input,textarea,select,button,[contenteditable]")) return;
      if (["ArrowDown", "PageDown", "End", " "].includes(event.key) && atEnd()) unlock();
    });
    listen("hashchange", () => {
      const node = target();
      if (node) { unlock(); node.scrollIntoView(); }
    });
    return unlock;
  }
  const unlock = pauseBeforePuzzle();
  invitation.addEventListener("click", event => {
    event.preventDefault();
    unlock();
    quiz.scrollIntoView({block:"start",behavior:reduced()?"auto":"smooth"});
    if (event.detail===0) choices.find(b=>!b.disabled)?.focus({preventScroll:true});
  });
  if (window.IntersectionObserver && !reduced()) {
    const reveal = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      reveal.disconnect();
      quiz.classList.add("just-opened");
    }, {threshold:0.01});
    reveal.observe(quiz.querySelector(".chalk"));
  }
  const svgNS = "http://www.w3.org/2000/svg";
  const dots = {};
  for(const [name,color] of Object.entries({O:"#655141",P:"#824a34",A:"#386e65",M:"#a86222",H:"#ab2339"})){
    const g=document.createElementNS(svgNS,"g");
    const dot=document.createElementNS(svgNS,"circle");
    const label=document.createElementNS(svgNS,"text");
    g.setAttribute("fill",color);
    dot.setAttribute("r",name==="H"?"4.6":"3.4");
    dot.setAttribute("stroke","#fffaf0");
    dot.setAttribute("stroke-width","1.35");
    label.textContent=name;g.append(dot,label);$("curve-labels").append(g);
    dots[name]={g,label};
  }
  let progress=0, frame=0;
  let unit, ox, oy, pathLength;
  const point=(x,y)=>[ox+unit*x,oy-unit*y];
  const pair=([x,y])=>x.toFixed(3)+" "+y.toFixed(3);
  const tpoint=(p)=> {
    const theta = Math.PI/8+2*Math.PI*p;
    const u=Math.cos(theta), v=Math.sin(theta), r=1-v;
    return {A:point(2*u,2*v), M:point(u,v-1), H:point(r*u,r*v), P:point(0,-2), O:point(0,0)};
  };
  const parts=720;
  let samples, distance;
  function axes(){
    unit=55; ox=170; oy=140;
    let axis="M16 "+oy+"H324m-5 -3 5 3-5 3M170 10V266M167 15l3-5 3 5";
    $("axes").setAttribute("d",axis);
    const orbit=$("orbit");orbit.setAttribute("cx",ox);orbit.setAttribute("cy",oy);orbit.setAttribute("r",2*unit);
    samples=[]; distance=[0];
    for(let i=0;i<=parts;i++) {
      const h=tpoint(i/parts).H;
      if(i)distance.push(distance[i-1]+Math.hypot(h[0]-samples[i-1][0],h[1]-samples[i-1][1]));
      samples.push(h);
    }
    const path="M"+samples.map(pair).join("L")+"Z";
    $("heart-line").setAttribute("d",path);
    $("heart-bg").setAttribute("d",path);
    pathLength=distance[parts];
    $("heart-line").style.strokeDasharray=pathLength+" "+(pathLength+2);
  }
  const pointGap=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  function draw(p){
    progress=Math.min(1,Math.max(0,p));
    const coords=tpoint(progress);
    const {A,M,H,P,O}=coords;
    dots.O.label.textContent=pointGap(H,O)<1.5?"H = O":"O";
    dots.P.label.textContent=pointGap(H,P)<1.5?"H = P":"P";
    const i=Math.min(parts-1,Math.floor(progress*parts));
    const length=distance[i]+(distance[i+1]-distance[i])*(progress*parts-i);
    $("heart-line").style.strokeDashoffset=String(pathLength-length);
    $("heart-bg").style.fillOpacity=String(.105*progress);
    const far=pointGap;
    {
      $("radius-oa").setAttribute("d","M"+pair(O)+"L"+pair(A));
      $("chord-pa").setAttribute("d","M"+pair(P)+"L"+pair(A));
      $("projection").setAttribute("d","M"+pair(M)+"L"+pair(H));
      const mh=far(M,H), to=far(A,H);
      if(mh>10 && to>10) {
        const x=(A[0]-H[0])*7/to,y=(A[1]-H[1])*7/to,a=(M[0]-H[0])*7/mh,b=(M[1]-H[1])*7/mh;
        $("right-angle").setAttribute("d","M"+pair([H[0]+x,H[1]+y])+"l"+pair([a,b])+"l"+pair([-x,-y]));
      } else $("right-angle").setAttribute("d","");
    }
    const labels={O:[far(H,O)<1.5?-19:(H[0]<=ox?7:-16),far(H,O)<1.5?-31:-10],P:[far(H,P)<1.5?-18:-6,20],A:[A[0]<ox?-18:8,A[1]<oy?-6:13],M:[M[0]<ox?6:-19,16],H:[H[0]<ox?-18:8,-6]};
    for(const name of Object.keys(dots)){
      const {g,label}=dots[name];
      const hidden= (name==="M" && Math.min(far(M,H),far(M,O),far(M,P))<14) ||
        (name==="A" && far(A,P)<16);
      g.setAttribute("display",hidden?"none":"inline");
      g.setAttribute("transform","translate("+pair(coords[name])+")");
      const merged=name==="H"&&(far(H,O)<1.5 || far(H,P)<1.5);
      label.setAttribute("display",merged?"none":"inline");
      label.setAttribute("x",labels[name][0]);label.setAttribute("y",labels[name][1]);
    }
    $("sweep").value=String(Math.round(progress*360));
    $("sweep").setAttribute("aria-valuetext","A 已转过 "+Math.round(progress*360)+" 度");
  }
  function stop(){ cancelAnimationFrame(frame);frame=0; }
  function trace(explicit=false){
    stop();axes();
    if(!explicit && reduced()){draw(1);return;}
    draw(0);
    const duration=7800;
    let first;
    function animate(now){
      if(first===undefined)first=now;
      let t=Math.min(1,(now-first)/duration);
      draw(t);
      if(t<1)frame=requestAnimationFrame(animate);else frame=0;
    }
    frame=requestAnimationFrame(animate);
  }
  $("redraw").addEventListener("click",()=>trace(true));
  $("sweep").addEventListener("pointerdown",stop);
  $("sweep").addEventListener("input",e=>{stop();draw(Number(e.target.value)/360);});
  if(window.IntersectionObserver){
    new IntersectionObserver(entries=>{
      if(!entries[0].isIntersecting && frame){stop();draw(1);}
    },{rootMargin:"250px 0px"}).observe($("locus"));
  }

  // A random, question-specific key makes retries idempotent, including after a lost response.
  const saveKey="ourday.geometry.v1";
  const apiPath="/api/ourday/v1/answers";
  const endpoint=location.hostname==="jaschendonri.github.io"?"https://ourday.wangliangtravel.online"+apiPath:apiPath;
  let saved=null, busy=false, persisted=false;
  function restore(){
    try{
      const s=JSON.parse(localStorage.getItem(saveKey));
      if(s && /^[0-9a-f]{32}$/.test(s.visitor) && answers.includes(s.choice))return s;
    }catch{}
    return null;
  }
  function remember(){
    try { localStorage.setItem(saveKey,JSON.stringify(saved));persisted=true; } catch { persisted=false; }
  }
  function visitor(){
    const bytes=new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
  }
  const bars={};
  for(const a of answers){
    const line=document.createElement("div");line.className="choice-count";
    const title=document.createElement("span");title.textContent=a+" · "+titles[a];
    const own=document.createElement("span"); own.className="mine";own.textContent="你的选择"; title.append(own);
    const value=document.createElement("span");value.className="n";
    line.append(title,value);
    const track=document.createElement("div"); track.className="bar-track";track.setAttribute("aria-hidden","true");
    const fill=document.createElement("div");fill.className="bar-fill"+(a==="C"?" right":"");
    track.append(fill);$("tally-bars").append(line,track);
    bars[a]={value,fill,own};
  }
  function result(choice, fromTap){
    for(const button of choices){
      const code=button.dataset.letter;
      button.disabled=true;
      button.classList.toggle("picked",code===choice);
      button.classList.toggle("correct",code==="C");
      button.setAttribute("aria-pressed",String(choice===code));
    }
    $("quiz-notice").textContent="你选了 "+choice+" · "+titles[choice]+"　／　正确答案 C · 心形线";
    $("verdict").textContent=choice==="C"?"答对啦！C · 心形线":"你选了 "+choice+"　·　答案是 C，心形线";
    $("solution").hidden=false;
    if(fromTap){
      $("reveal-title").focus({preventScroll:true});
      $("solution").scrollIntoView({block:"start",behavior:reduced()?"auto":"smooth"});
      trace();
    }else{stop();axes();draw(1);}
  }
  const percent=(n,t)=> t?(Math.round(n*1000/t)/10)+"%":"0%";
  function displayTally(data){
    const {counts,total}=data;
    if(!Number.isSafeInteger(total)|| total<0 || !answers.every(a=>Number.isSafeInteger(counts[a])&&counts[a]>=0) ||
        answers.reduce((n,k)=>n+counts[k],0)!==total)throw Error("Invalid totals");
    $("tally-total").textContent="共 "+total+" 份回答　·　正确率 "+percent(counts.C,total);
    for(const a of answers){
      const rate=percent(counts[a],total);
      bars[a].own.hidden=saved.choice!==a;
      bars[a].value.textContent=counts[a]+" 票 · "+rate;
      bars[a].fill.style.width=rate;
    }
    $("tally-bars").hidden=false;
    $("tally-note").textContent=persisted?"按浏览器匿名统计首次作答。":"当前浏览器无法保存答题记录，刷新后可能重复计入。";
  }
  async function send(){
    if(busy||!saved)return;
    if(location.protocol==="file:"){
      $("refresh-tally").hidden=true;
      $("tally-total").textContent="离线预览不计票，请在在线请柬里查看统计。";
      return;
    }
    busy=true;
    const refresh=$("refresh-tally");
    refresh.disabled=true;refresh.textContent="加载中…";
    let timer;
    try{
      const controller=new AbortController();
      timer=setTimeout(()=>controller.abort(),8500);
      const init={credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer",signal:controller.signal};
      const posting=!saved.sent;
      if(posting){
        init.method="POST";
        init.headers={"Content-Type":"application/json"};
        init.body=JSON.stringify({visitor:saved.visitor,choice:saved.choice});
      }
      const res=await fetch(endpoint,init);
      if(!res.ok)throw Error("Unavailable");
      const stats=await res.json();
      if(posting){
        if(!answers.includes(stats.selected))throw Error("Missing choice");
        if(saved.choice!==stats.selected){saved.choice=stats.selected;result(saved.choice,false);}
        saved.sent=true;remember();
      }
      displayTally(stats);
    }catch{
      if($("tally-bars").hidden)$("tally-total").textContent="暂时无法读取统计";
      $("tally-note").textContent=saved.sent?"统计未能更新，请稍后再试。":"暂未确认提交，点「重试提交」即可重试。";
    }finally{
      clearTimeout(timer);
      refresh.disabled=false;refresh.textContent=saved.sent?"刷新统计":"重试提交";
      busy=false;
    }
  }
  $("refresh-tally").addEventListener("click",send);
  function choose(choice){
    if(saved)return;
    saved=restore()||{visitor:visitor(),choice,sent:false};
    remember();
    result(saved.choice,true);
    send();
  }
  for(const button of choices)button.addEventListener("click",()=>choose(button.dataset.letter));
  saved=restore();
  if(saved) {
    persisted=true;
    result(saved.choice,false);
    if(window.IntersectionObserver){
      const observer=new IntersectionObserver(([entry])=>{if(entry.isIntersecting){observer.disconnect();send();}});
      observer.observe($("solution"));
    }else send();
  }
})();
