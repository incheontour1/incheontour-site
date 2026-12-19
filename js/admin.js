/* ============================================================
   admin.js — 알림마당 관리자 모드 (공지사항 · 언론보도 · 문의사항)
   • 인증: SHA-256 해시 비교 (ADMIN_CONFIG, js/admin-config.js)
   • 저장: 서버 저장소(/api/store — Vercel Function + Upstash Redis)에 저장 → 모든 기기·방문자에게 반영
     서버 저장소가 아직 연결되지 않았으면 이 브라우저 localStorage에만 저장(임시 모드) — README 10장
   ============================================================ */
(function(){
  const LANGS=["ko","en","ja","zh"];
  const $=s=>document.querySelector(s);
  async function sha(s){const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("");}
  const SESSION="itc_admin_session";
  let section="dash",editing=null,INQ=null;
  const todayKST=()=>new Date(Date.now()+9*3600e3).toISOString().slice(0,10); // 한국 시간 기준 오늘
  const escH=v=>String(v??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
  const escA=v=>escH(v).replace(/"/g,"&quot;");
  const sess=()=>{try{return JSON.parse(sessionStorage.getItem(SESSION)||"null");}catch(e){return null;}};
  const online=()=>!!(STORE.online&&sess()&&sess().key);
  async function api(method,k,body){const r=await fetch(`/api/store?k=${k}`,{method,headers:{"Content-Type":"application/json","x-admin-key":(sess()||{}).key||""},body:body?JSON.stringify(body):undefined});const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(r.status===401?"인증이 만료되었습니다. 다시 로그인하세요.":(j.reason||("오류 "+r.status)));return j;}
  const gp=type=>type==="inquiry"&&online()?JSON.parse(JSON.stringify(INQ||[])):getPosts(type);
  // save to the shared server store (all devices) or, in legacy mode, to this browser
  async function persist(type,list,msg,after){
    try{
      if(online()){
        if(type==="inquiry"){await api("PUT","inquiry",list);INQ=list;}
        else{const all={notice:getPosts("notice"),press:getPosts("press")};all[type]=list;await api("PUT","posts",all);setRemotePosts(all);}
      }else savePosts(type,list);
      if(msg)toast(msg+(online()?" — 모든 기기에 반영됨":" (이 브라우저에만 저장)"));
      if(after)after();
    }catch(err){toast("저장 실패: "+err.message);}
  }
  function modeNote(){
    if(online())return `<div class="note" style="background:#e9f7ef;border-color:#9fd5b3">🟢 <b>서버 저장 모드</b> — 저장하는 즉시 모든 기기와 방문자 화면에 반영됩니다.</div>`;
    if(STORE.online)return `<div class="note">🟠 서버 저장소는 연결되어 있지만 Vercel 환경변수 <code>ADMIN_PASSWORD</code>가 없어 <b>이 브라우저에만</b> 저장됩니다. 설정 후 다시 로그인하세요.</div>`;
    return `<div class="note">🟠 <b>임시 모드</b> — 서버 저장소(Upstash Redis)가 아직 연결되지 않아 <b>이 브라우저에만</b> 저장됩니다. 다른 기기·방문자에게는 보이지 않습니다. (README 10장)</div>`;
  }

  function isAuthed(){try{const s=JSON.parse(sessionStorage.getItem(SESSION)||"null");return s&&s.exp>Date.now();}catch(e){return false;}}
  function login(){
    $("#admin-root").innerHTML=`<div class="admin-login"><img src="assets/img/logo-horizontal.png?v=4" alt=""><h2 style="font-size:1.2rem;text-align:center;margin-bottom:18px">관리자 로그인</h2>
      <form class="form" style="box-shadow:none;padding:0" id="lf"><div><label>아이디</label><input name="id" autocomplete="username" required></div><div><label>비밀번호</label><input name="pw" type="password" autocomplete="current-password" required></div><button class="btn btn-primary" type="submit">로그인</button><p style="font-size:.78rem;color:var(--c-muted)">초기 계정은 README 참조 후 반드시 변경하세요. 로그인 세션은 2시간 유지됩니다.</p></form></div>`;
    $("#lf").onsubmit=async e=>{e.preventDefault();const f=e.target;const pw=f.pw.value;const exp=Date.now()+2*3600e3;
      if(STORE.online){let st=0;try{st=(await fetch("/api/store?k=auth",{method:"POST",headers:{"x-admin-key":pw}})).status;}catch(err){}
        if(st===200&&f.id.value===ADMIN_CONFIG.id){sessionStorage.setItem(SESSION,JSON.stringify({exp,key:pw}));await loadInq();shell();return;}
        if(st!==503){toast("아이디 또는 비밀번호가 올바르지 않습니다.");return;}}
      const h=await sha(pw);
      if(f.id.value===ADMIN_CONFIG.id&&h===ADMIN_CONFIG.hash){sessionStorage.setItem(SESSION,JSON.stringify({exp}));shell();}else toast("아이디 또는 비밀번호가 올바르지 않습니다.");};
  }
  function logout(){sessionStorage.removeItem(SESSION);INQ=null;login();}
  async function loadInq(){if(online()){try{INQ=(await api("GET","inquiry")).data||[];}catch(err){INQ=[];toast(err.message);}}}

  function shell(){
    $("#admin-root").innerHTML=`<div class="admin"><aside class="side">
      ${[["dash","대시보드"],["notice","공지사항"],["press","언론보도"],["inquiry","문의사항"],["settings","설정 · 백업"]].map(([k,n])=>`<button data-s="${k}" class="${section===k?"active":""}">${n}</button>`).join("")}
      <hr style="border:0;border-top:1px solid var(--c-line);margin:10px 0"><button id="lo">로그아웃</button><a href="index.html" style="display:block;padding:12px 14px;font-size:.85rem;color:var(--c-muted)">← 사이트로</a></aside><main class="main" id="am"></main></div>`;
    document.querySelectorAll(".side [data-s]").forEach(b=>b.onclick=()=>{section=b.dataset.s;editing=null;shell();});
    $("#lo").onclick=logout;
    ({dash,notice:()=>board("notice"),press:()=>board("press"),inquiry,settings})[section]();
  }

  function dash(){
    const n=gp("notice"),p=gp("press"),i=gp("inquiry");
    $("#am").innerHTML=`<h2>대시보드</h2><div class="kpi"><div><b>${n.length}</b>공지사항</div><div><b>${p.length}</b>언론보도</div><div><b>${i.length}</b>문의 전체</div><div><b>${i.filter(x=>x.status==="new").length}</b>미처리 문의</div></div>
      ${modeNote()}
      <h3 style="font-size:1rem;margin:14px 0 8px">최근 문의</h3><table class="atbl"><thead><tr><th>일자</th><th>유형</th><th>제목</th><th>상태</th></tr></thead><tbody>${i.slice(0,5).map(x=>`<tr><td class="c-date" data-label="일자">${x.date}</td><td class="c-type" data-label="유형">${x.type}</td><td class="c-title" data-label="제목">${x.subject}</td><td class="c-stat" data-label="상태"><span class="status ${x.status}">${x.status==="new"?"미처리":"완료"}</span></td></tr>`).join("")||`<tr class="empty"><td colspan="4" style="color:var(--c-muted)">문의가 없습니다.</td></tr>`}</tbody></table>`;
  }

  function board(type){
    const list=gp(type);
    $("#am").innerHTML=`${modeNote()}<h2>${type==="notice"?"공지사항":"언론보도"} <button class="btn btn-primary btn-sm" id="new">+ 새 글</button></h2>
      <table class="atbl"><thead><tr><th style="width:110px">등록일</th><th>제목 (KO)</th>${type==="press"?"<th>매체</th>":"<th style='width:70px'>고정</th>"}<th style="width:64px">조회</th><th style="width:150px">관리</th></tr></thead><tbody>
      ${list.map(p=>`<tr><td class="c-date" data-label="등록일">${p.date}</td><td class="c-title" data-label="제목">${p.title.ko||p.title.en||""}</td><td class="${type==="press"?"c-src":"c-pin"+(p.pinned?"":" c-empty")}" data-label="${type==="press"?"매체":"고정"}">${type==="press"?(p.src||""):(p.pinned?"📌":"")}</td><td class="c-views" data-label="조회">${viewsOf(p)}</td><td class="act"><button data-e="${p.id}">수정</button><button data-up="${p.id}">위로</button><button class="del" data-d="${p.id}">삭제</button></td></tr>`).join("")||`<tr class="empty"><td colspan="5" style="color:var(--c-muted)">등록된 글이 없습니다.</td></tr>`}</tbody></table><div id="editor"></div>`;
    $("#new").onclick=()=>editor(type,null);
    document.querySelectorAll("[data-e]").forEach(b=>b.onclick=()=>editor(type,list.find(x=>x.id===b.dataset.e)));
    document.querySelectorAll("[data-up]").forEach(b=>b.onclick=()=>{const l=gp(type);const i=l.findIndex(x=>x.id===b.dataset.up);if(i>0){const [it]=l.splice(i,1);l.splice(i-1,0,it);it.date=l[i]?.date>it.date?l[i].date:it.date;persist(type,l,"순서를 바꿨습니다",()=>board(type));}});
    document.querySelectorAll("[data-d]").forEach(b=>b.onclick=()=>{if(!confirm("삭제하시겠습니까? 되돌릴 수 없습니다."))return;persist(type,gp(type).filter(x=>x.id!==b.dataset.d),"삭제되었습니다",()=>board(type));});
    if(editing)editor(type,editing);
  }
  function editor(type,p){
    editing=p;const isNew=!p;p=p||{id:(type[0])+Date.now(),date:todayKST(),pinned:false,views:0,src:"",url:"",title:{},body:{}};
    $("#editor").innerHTML=`<div class="editor"><h3 style="font-size:1rem">${isNew?"새 글 작성":"글 수정"}</h3>
      ${type==="press"?`<div class="og-box"><label>① 기사 링크(원문 URL) 붙여넣기 → ② 불러오기 → ③ 확인 후 저장</label><div class="og-row"><input id="e-url" value="${escA(p.url)}" placeholder="https://뉴스 기사 주소"><button type="button" class="btn btn-primary btn-sm" id="og-btn">불러오기</button></div><div class="og-msg" id="og-msg">${online()?"제목·매체·날짜·대표 사진·요약을 자동으로 채웁니다. 일부 언론사는 막혀 있을 수 있으니, 그때는 아래 칸을 직접 입력하세요.":"🟠 임시 모드에서는 자동 불러오기가 되지 않습니다. 서버 저장 모드(🟢)로 로그인하거나 아래 칸을 직접 입력하세요."}</div><div class="og-prev" id="og-prev"></div></div>`:""}
      <div class="ed-grid"><div><label>등록일</label><input id="e-date" type="date" value="${p.date}"></div>${type==="press"?`<div><label>매체명</label><input id="e-src" value="${escA(p.src)}"></div><div><label>대표 이미지 URL (선택)</label><input id="e-img" value="${escA(p.img)}" placeholder="https://"></div>`:`<div><label>상단 고정</label><select id="e-pin"><option value="0" ${!p.pinned?"selected":""}>아니오</option><option value="1" ${p.pinned?"selected":""}>예</option></select></div><div></div>`}</div>
      <div class="ed-langs" id="lt">${LANGS.map((l,i)=>`<button type="button" class="btn ${i?"btn-outline":"btn-primary"} btn-sm" data-l="${l}">${l.toUpperCase()}</button>`).join("")}<span class="ed-hint">언어별 제목·본문 입력 (비어 있으면 KO → EN 순으로 대체 표시)</span></div>
      ${LANGS.map((l,i)=>`<div data-pane="${l}" style="${i?"display:none":""}"><label>제목 (${l.toUpperCase()})</label><input id="t-${l}" value="${(p.title[l]||"").replace(/"/g,"&quot;")}"><label style="margin-top:8px">${type==="press"?`요약 (${l.toUpperCase()}) — 기사 전문이 아닌 요약만 (저작권)`:`본문 (${l.toUpperCase()}) — 줄바꿈 유지, 링크는 &lt;a href&gt; 사용 가능`}</label><textarea id="b-${l}">${p.body[l]||""}</textarea></div>`).join("")}
      <div style="display:flex;gap:8px"><button class="btn btn-primary btn-sm" id="save">저장</button><button class="btn btn-outline btn-sm" id="cancel">취소</button></div></div>`;
    document.querySelectorAll("#lt [data-l]").forEach(b=>b.onclick=()=>{document.querySelectorAll("#lt [data-l]").forEach(x=>x.className="btn btn-outline btn-sm");b.className="btn btn-primary btn-sm";document.querySelectorAll("[data-pane]").forEach(pn=>pn.style.display=pn.dataset.pane===b.dataset.l?"":"none");});
    $("#cancel").onclick=()=>{editing=null;$("#editor").innerHTML="";};
    if(type==="press"){
      const prev=()=>{const im=$("#e-img").value.trim(),tt=$("#t-ko").value.trim(),sr=$("#e-src").value.trim(),dt=$("#e-date").value;$("#og-prev").innerHTML=(im||tt)?`<div class="og-card">${im?`<img src="${escA(im)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">`:""}<div><b>${escH(tt)}</b><span>${escH(sr)}${sr&&dt?" · ":""}${escH(dt)}</span></div></div>`:"";};
      prev();["e-img","t-ko","e-src","e-date"].forEach(id=>$("#"+id).addEventListener("input",prev));
      $("#og-btn").onclick=async()=>{
        const url=$("#e-url").value.trim(),msg=$("#og-msg");
        if(!/^https?:\/\//i.test(url)){msg.textContent="⚠️ https:// 로 시작하는 기사 주소를 붙여넣어 주세요.";$("#e-url").focus();return;}
        if(!online()){msg.textContent="🟠 임시 모드에서는 자동 불러오기가 되지 않습니다. 아래 칸을 직접 입력하세요.";return;}
        const btn=$("#og-btn");btn.disabled=true;btn.textContent="불러오는 중…";msg.textContent="기사 정보를 가져오고 있습니다…";
        try{
          const r=await api("GET","og&url="+encodeURIComponent(url));
          if(!r.ok){msg.textContent="⚠️ 이 언론사는 자동 불러오기를 막고 있습니다. 제목·매체명·요약을 직접 입력하세요.";return;}
          const https=v=>String(v||"").replace(/^http:\/\//i,"https://");
          if(r.url)$("#e-url").value=r.url;
          if(r.title)$("#t-ko").value=r.title.replace(/[<>]/g,"");
          if(r.desc)$("#b-ko").value=escH(r.desc);
          if(r.site)$("#e-src").value=r.site.replace(/[<>]/g,"");
          
          $("#e-img").value=https(r.image);
          const miss=[!r.title&&"제목",!r.site&&"매체명",!r.desc&&"요약",!r.image&&"대표 사진"].filter(Boolean);
          msg.textContent="✅ 불러왔습니다. 내용을 확인한 뒤 [저장]을 누르세요."+(r.date?` (기사 게시일 ${r.date} — 등록일은 작성일 그대로)`:"")+(miss.length?` (비어 있는 항목: ${miss.join("·")} — 직접 입력)`:"");
          prev();
        }catch(err){msg.textContent="⚠️ 불러오기 실패: "+err.message+" — 직접 입력하세요.";}
        finally{btn.disabled=false;btn.textContent="불러오기";}
      };
    }
    $("#save").onclick=()=>{const title={},body={};LANGS.forEach(l=>{const tv=$("#t-"+l).value.trim(),bv=$("#b-"+l).value.trim();if(tv)title[l]=tv;if(bv)body[l]=bv;});
      if(!title.ko&&!title.en){toast("제목(KO 또는 EN)은 필수입니다.");return;}
      const np={...p,date:$("#e-date").value,title,body};if(type==="press"){np.src=$("#e-src").value.trim();np.url=$("#e-url").value.trim();np.img=$("#e-img").value.trim();if(np.url&&!/^https?:\/\//i.test(np.url)){toast("원문 URL은 https:// 로 시작해야 합니다.");return;}if(np.img&&!/^https?:\/\//i.test(np.img))np.img="";}else{np.pinned=$("#e-pin").value==="1";}
      const l=gp(type);const i=l.findIndex(x=>x.id===np.id);if(i>=0)l[i]=np;else l.unshift(np);persist(type,l,"저장되었습니다",()=>{editing=null;board(type);});};
    $("#editor").scrollIntoView({behavior:"smooth"});
  }

  function inquiry(){
    const list=gp("inquiry");
    $("#am").innerHTML=`${modeNote()}<h2>문의사항 <span style="font-size:.8rem;color:var(--c-muted);font-weight:500">※ 방문자가 홈페이지 문의 폼으로 보낸 내용입니다.${online()?"":" (임시 모드에서는 이 브라우저에서 보낸 문의만 보입니다)"}</span> <button class="btn btn-outline btn-sm" id="reload-inq">새로고침</button></h2>
      <table class="atbl"><thead><tr><th>일자</th><th>유형</th><th>제목</th><th>이름/연락처</th><th>상태</th><th>관리</th></tr></thead><tbody>${list.map(x=>`<tr><td class="c-date" data-label="일자">${x.date}</td><td class="c-type" data-label="유형">${x.type}</td><td class="c-title" data-label="제목"><a href="#" data-v="${x.id}" style="font-weight:600">${x.subject}</a></td><td class="c-who" data-label="이름/연락처" style="font-size:.85rem">${x.name}<br><span style="color:var(--c-muted)">${x.email} ${x.phone||""}</span></td><td class="c-stat" data-label="상태"><span class="status ${x.status}">${x.status==="new"?"미처리":"완료"}</span></td><td class="act"><a class="btn btn-outline btn-sm" href="mailto:${x.email}?subject=${encodeURIComponent("Re: "+x.subject)}">회신</a><button data-t="${x.id}">${x.status==="new"?"완료":"미처리"}</button><button class="del" data-d="${x.id}">삭제</button></td></tr>`).join("")||`<tr class="empty"><td colspan="6" style="color:var(--c-muted)">접수된 문의가 없습니다.</td></tr>`}</tbody></table><div id="iv" class="editor" style="display:none"></div>`;
    document.querySelectorAll("[data-v]").forEach(a=>a.onclick=e=>{e.preventDefault();const x=list.find(y=>y.id===a.dataset.v);const v=$("#iv");v.style.display="";v.innerHTML=`<b>${x.subject}</b><div style="font-size:.85rem;color:var(--c-muted)">${x.date} · ${x.type} · ${x.name} · ${x.email} · ${x.phone||""} · lang:${x.lang}</div><div style="white-space:pre-wrap;line-height:1.7;margin-top:8px">${x.msg}</div>`;});
    document.querySelectorAll("[data-t]").forEach(b=>b.onclick=()=>{const l=gp("inquiry");const x=l.find(y=>y.id===b.dataset.t);x.status=x.status==="new"?"done":"new";persist("inquiry",l,"",inquiry);});
    document.querySelectorAll("[data-d]").forEach(b=>b.onclick=()=>{if(!confirm("삭제하시겠습니까?"))return;persist("inquiry",gp("inquiry").filter(x=>x.id!==b.dataset.d),"삭제되었습니다",inquiry);});
    $("#reload-inq").onclick=async()=>{await loadInq();inquiry();toast("새로고침했습니다");};
  }

  function settings(){
    $("#am").innerHTML=`<h2>설정 · 백업</h2>
      ${modeNote()}<div class="note">정기적으로 JSON을 내보내 보관하세요. 임시 모드에서 쓴 글을 서버로 옮기려면: 그 브라우저에서 JSON 내보내기 → 서버 저장 모드로 로그인 → JSON 가져오기.</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-primary btn-sm" id="exp">JSON 내보내기</button><label class="btn btn-outline btn-sm">JSON 가져오기 <input type="file" id="imp" accept="application/json" hidden></label><button class="btn btn-outline btn-sm" id="reset">기본 데이터로 초기화</button></div>
      <h3 style="font-size:1rem;margin:22px 0 8px">비밀번호 변경</h3><p style="font-size:.85rem;color:var(--c-muted)"><b>서버 저장 모드</b>의 비밀번호는 Vercel › Settings › Environment Variables › <code>ADMIN_PASSWORD</code>에서 바꾼 뒤 재배포합니다. 아래 해시 생성은 임시 모드 로그인용입니다.<br>새 비밀번호의 SHA-256 해시를 생성해 <code>js/admin-config.js</code>의 hash 값을 교체하고 배포하세요. (정적 사이트이므로 파일 교체 방식)</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><input id="npw" type="text" placeholder="새 비밀번호" class="npw"><button class="btn btn-outline btn-sm" id="gen">해시 생성</button></div><pre id="hash" style="margin-top:10px;background:#f4f7fb;padding:12px;border-radius:10px;font-size:.8rem;white-space:pre-wrap"></pre>`;
    $("#exp").onclick=()=>{const data={notice:gp("notice"),press:gp("press"),inquiry:gp("inquiry"),exported:new Date().toISOString()};const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));a.download=`itc_posts_${new Date().toISOString().slice(0,10)}.json`;a.click();};
    $("#imp").onchange=e=>{const f=e.target.files[0];if(!f)return;const r=new FileReader();r.onload=()=>{try{const d=JSON.parse(r.result);(async()=>{for(const k of ["notice","press","inquiry"])if(Array.isArray(d[k]))await persist(k,d[k]);toast("가져오기 완료"+(online()?" — 서버에 저장됨":""));})();}catch(err){toast("JSON 형식 오류");}};r.readAsText(f);};
    $("#reset").onclick=()=>{if(!confirm("모든 변경 사항을 지우고 기본 데이터로 되돌립니다. 계속할까요?"))return;localStorage.removeItem("itc_posts_v1");if(online())persist("notice",JSON.parse(JSON.stringify(DEFAULT_POSTS.notice)),"",()=>persist("press",JSON.parse(JSON.stringify(DEFAULT_POSTS.press)),"초기화되었습니다"));else toast("초기화되었습니다.");};
    $("#gen").onclick=async()=>{const v=$("#npw").value;if(v.length<8){toast("8자 이상 입력하세요.");return;}$("#hash").textContent=`window.ADMIN_CONFIG = { id: "${ADMIN_CONFIG.id}", hash: "${await sha(v)}" };`;};
  }

  window.onPageInit=async function(){await window.postsReady;if(isAuthed()){await loadInq();shell();}else login();};
})();
