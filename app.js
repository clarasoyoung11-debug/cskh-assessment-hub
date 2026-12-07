const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store=(k,v)=>localStorage.setItem('cskh_'+k,JSON.stringify(v));const load=(k,d)=>{try{return JSON.parse(localStorage.getItem('cskh_'+k))??d}catch{return d}};
let state={page:'home',user:null,mode:'demo',client:null,qs:load('questions',window.DEFAULT_QUESTIONS),attempts:load('attempts',[]),profiles:load('profiles',[{id:'demo-1',name:'Nguyễn Minh Anh',employee_code:'CS001',role:'employee',active:true},{id:'demo-2',name:'Trần Thảo Vy',employee_code:'CS002',role:'employee',active:true}]),exam:null,qindex:0,filter:'',detail:null,employeeToken:load('employeeToken',null),examSets:load('examSets',[]),reportMonth:'all',selectedExamIds:[]};
let archivedQ=new Set(load('archivedQuestions',[])),archivedE=new Set(load('archivedSets',[])),archiveDbReady=false;
let qaQuestionPools=new Map(),qaPoolsReady=false;
const CATS=[...new Set(window.DEFAULT_QUESTIONS.map(q=>q.category))];
const CAT_TRANSLATIONS={
'Từ chối khoản vay':['Loan Application Rejection','贷款申请被拒'],
'Thu hồi & làm phiền':['Collections & Contact Complaints','催收与骚扰投诉'],
'Hoàn tiền & giải ngân':['Refunds & Disbursement','退款与放款'],
'Pháp lý & chính sách':['Legal & Policy Questions','法律与政策咨询'],
'OTP & đăng nhập':['OTP & Login Support','验证码与登录'],
'Xác minh danh tính':['Identity Verification','身份核验'],
'Giao tiếp & xoa dịu':['Communication & De-escalation','沟通与情绪安抚'],
'QA & quy trình':['QA Standards & Procedures','质检标准与流程'],
'Thanh toán & tra soát':['Repayment & Transaction Review','还款与交易核查']
};
function catSubtitle(cat){const t=CAT_TRANSLATIONS[cat];return t?`<small class="category-subtitle">${esc(t[0])} · ${esc(t[1])}</small>`:''}
function catCell(cat){return `<span class="category-label">${esc(cat)}${catSubtitle(cat)}</span>`}

function notice(s){$('#toast').textContent=s;$('#toast').style.display='block';setTimeout(()=>$('#toast').style.display='none',3200)}
function saveLocal(){store('questions',state.qs);store('attempts',state.attempts);store('profiles',state.profiles);store('examSets',state.examSets)}
const fmt=d=>d?new Date(d).toLocaleString('vi-VN'):'—';const pct=x=>Math.round(x||0)+'%';const ID=()=>crypto.randomUUID?crypto.randomUUID():'a'+Date.now()+Math.random().toString(16).slice(2);
function isAdmin(){return state.user?.role==='admin'}
function setPage(p){state.page=p;state.detail=null;render()}
function initClient(){let cfg=(window.CSKH_PUBLIC_SUPABASE?.key&&!window.CSKH_PUBLIC_SUPABASE.key.includes('PASTE_'))?window.CSKH_PUBLIC_SUPABASE:load('supabase',null);if(cfg?.url&&cfg?.key&&window.supabase){try{state.client=window.supabase.createClient(cfg.url,cfg.key);state.mode='cloud'}catch(e){notice(e.message)}}}
async function startup(){initClient();if(state.client){const {data}=await state.client.auth.getSession();if(data.session)await loadCloudUser(data.session.user);else if(state.employeeToken){try{const r=await state.client.rpc('employee_history',{p_token:state.employeeToken});if(!r.error){state.user=load('employeeIdentity',null);state.attempts=r.data||[]}else{state.employeeToken=null;store('employeeToken',null)}}catch(e){}}}else state.user=load('demoUser',null);render()}
async function loadCloudUser(authUser){try{const {data,error}=await state.client.from('profiles').select('*').eq('id',authUser.id).single();if(error)throw error;state.user=data;if(!data.active){await state.client.auth.signOut();state.user=null;notice('Tài khoản đã bị khóa');return}await refreshCloud()}catch(e){notice('Không tải được hồ sơ: '+e.message)}}
async function refreshCloud(){if(!state.client||!state.user)return;const [q,a,p]=await Promise.all([isAdmin()?state.client.from('questions').select('*').order('sort_order'):Promise.resolve({data:[],error:null}),state.client.from('attempts').select('*').order('started_at',{ascending:false}),state.client.from('profiles').select('*').order('created_at',{ascending:false})]);if(q.error||a.error||p.error){notice('Không đồng bộ được: '+(q.error||a.error||p.error).message);return}state.qs=isAdmin()?q.data.map(x=>({id:x.id,category:x.category,type:x.type,question:x.question,options:x.options,correct:x.correct,explanation:x.explanation,guide:x.guide,points:x.points})):[];state.attempts=a.data;state.profiles=p.data;if(isAdmin()){const r=await state.client.from('exam_sets').select('*').order('exam_month',{ascending:false});if(!r.error)state.examSets=r.data;else notice('Chưa tải được kỳ thi: '+r.error.message);await loadArchiveFlags();await loadQuestionPools()}}

async function persistAttempt(a){if(state.client){const {error}=await state.client.from('attempts').upsert(a);if(error)throw error;await refreshCloud()}else{const idx=state.attempts.findIndex(x=>x.id===a.id);if(idx<0)state.attempts.unshift(a);else state.attempts[idx]=a;saveLocal()}}
function render(){let active=!!state.user;$('#modePill').textContent=state.mode==='cloud'?'● CLOUD • SYNC':'● DEMO • LOCAL';$('#syncStatus').textContent=state.mode==='cloud'?'● Supabase trực tuyến':'● Dữ liệu trong trình duyệt';$('#identity').innerHTML=active?`<b>${esc(state.user.name)}</b><br><span>${esc(state.user.employee_code||'')} · ${isAdmin()?'QA / Quản trị':'Nhân viên'}</span>`:'Chưa đăng nhập';$('#logoutBtn').style.display=active?'block':'none';let links=!active?[]:isAdmin()?[['home','◫  Tổng quan QA'],['attempts','▤  Kết quả & chấm bài'],['staff','♙  Nhân viên'],['bank','▦  Ngân hàng câu hỏi'],['examsets','▣  Bộ đề theo tháng'],['setup','⚙  Cài đặt']]:[['home','◫  Trang chủ'],['exam','✎  Bài kiểm tra'],['history','▤  Kết quả của tôi'],['setup','⚙  Cài đặt']];$('#nav').innerHTML=links.map(([p,l])=>`<button onclick="setPage('${p}')" class="${state.page===p?'active':''}">${l}</button>`).join('');if(!active){$('#pageTitle').textContent='Đăng nhập';$('#view').innerHTML=renderAuth();return}const names={home:isAdmin()?'Dashboard QA':'Trang chủ học viên',exam:'Bài kiểm tra',history:'Kết quả của tôi',attempts:'Kết quả và chấm tự luận',staff:'Quản lý nhân viên',bank:'Ngân hàng câu hỏi',examsets:'Quản lý bộ đề theo tháng',setup:'Cài đặt kết nối'};$('#pageTitle').textContent=names[state.page]||names.home;const el=$('#view');el.innerHTML=({home:isAdmin()?renderDashboard:renderStudent,exam:renderExam,history:renderHistory,attempts:renderAttempts,staff:renderStaff,bank:renderBank,examsets:renderExamSets,setup:renderSetup}[state.page]||renderStudent)();}
function renderAuth(){return `<div class="auth panel"><h2>CSKH Assessment Hub</h2><div class="intro-translation"><strong>Periodic Customer Service Knowledge Assessment</strong><span>客户服务业务知识定期测评</span></div><p class="muted">Bài kiểm tra giúp củng cố kiến thức nghiệp vụ, rèn luyện xử lý tình huống và hỗ trợ cải thiện đào tạo; không nhằm mục đích xử phạt.</p><p class="muted small intro-note">Strengthening customer service skills and improving training—not disciplinary action.<span class="translation-line">巩固客服知识、提升实务技能并优化培训，不以处罚为目的。</span></p>${state.mode==='demo'?`<div class="notice">BẢN DEMO — dữ liệu chỉ lưu trên máy này.</div><label>Vai trò dùng thử</label><select id="demoRole"><option value="employee">Nhân viên CSKH</option><option value="admin">QA / Quản trị viên</option></select><label>Họ tên</label><input id="demoName" placeholder="Họ tên"><label>Mã nhân viên</label><input id="demoCode" placeholder="CS001"><div class="toolbar" style="margin-top:20px"><button class="btn" onclick="demoLogin()">Vào bản demo →</button><button class="ghost" onclick="openConfig()">Kết nối lưu tập trung</button></div>`:`<div class="notice">Nhân viên nhập họ tên và mã nhân viên để bắt đầu. Nếu mã chưa có, hệ thống tự tạo hồ sơ lần đầu. Hãy dùng lại đúng mã này ở các kỳ tiếp theo.</div><label>Họ và tên nhân viên</label><input id="employeeName" autocomplete="name" placeholder="Nguyễn Văn A"><label>Mã nhân viên</label><input id="employeeCode" placeholder="CS001"><div class="toolbar" style="margin-top:16px"><button class="btn" onclick="employeeLogin()">Bắt đầu →</button><button class="ghost" onclick="showQAAuth()">Đăng nhập QA</button><button class="ghost" onclick="openConfig()">Cấu hình Cloud</button></div><div id="qaAuth" style="display:none"><hr><h3>QA / Quản trị viên</h3><p class="muted small">Khu vực quản trị được xác thực an toàn bởi Supabase.</p><label>Mật khẩu QA</label><input type="password" id="pass" autocomplete="current-password" placeholder="Nhập mật khẩu quản trị" onkeydown="if(event.key==='Enter')cloudLogin()"><div class="toolbar"><button class="btn" onclick="cloudLogin()">Vào Dashboard QA →</button></div></div>`}</div>`}
function showQAAuth(){const el=document.getElementById('qaAuth');el.style.display=el.style.display==='none'?'block':'none';if(el.style.display==='block')document.getElementById('pass')?.focus()}
async function employeeLogin(){try{let name=$('#employeeName').value.trim(),code=$('#employeeCode').value.trim();let {data,error}=await state.client.rpc('employee_login',{p_name:name,p_employee_code:code});if(error)throw error;state.employeeToken=data.token;store('employeeToken',data.token);state.user=data.user;store('employeeIdentity',data.user);let h=await state.client.rpc('employee_history',{p_token:data.token});if(h.error)throw h.error;state.attempts=h.data||[];setPage('home')}catch(e){notice('Không đăng nhập được: '+e.message)}}

function demoLogin(){let role=$('#demoRole').value,name=$('#demoName').value.trim(),code=$('#demoCode').value.trim();if(!name||!code)return notice('Vui lòng nhập tên và mã nhân viên');let user={id:role==='admin'?'demo-admin':'demo-'+code,name,employee_code:code,role,active:true};state.user=user;if(!state.profiles.some(p=>p.id===user.id))state.profiles.push(user);store('demoUser',user);saveLocal();setPage('home')}
async function cloudLogin(){
 const email=(window.CSKH_QA_LOGIN_EMAIL||'').trim(),pass=$('#pass')?.value||'';
 if(!email)return notice('Chưa cấu hình tài khoản QA trong config.js');
 if(!pass)return notice('Vui lòng nhập mật khẩu QA');
 const {data,error}=await state.client.auth.signInWithPassword({email,password:pass});
 if(error)return notice('Mật khẩu QA không đúng hoặc tài khoản chưa sẵn sàng');
 const {data:profile,error:profileError}=await state.client.from('profiles').select('*').eq('id',data.user.id).single();
 if(profileError||!profile?.active||profile.role!=='admin'){
  await state.client.auth.signOut();return notice('Tài khoản chưa được cấp quyền quản trị QA');
 }
 await loadCloudUser(data.user);setPage('home');
}
async function cloudRegister(){const email=$('#email').value.trim(),pass=$('#pass').value;const name=prompt('Họ và tên nhân viên:');if(!name)return;const code=prompt('Mã nhân viên:');if(!code)return;const {data,error}=await state.client.auth.signUp({email,password:pass,options:{data:{name,employee_code:code}}});if(error)return notice(error.message);notice('Đã đăng ký. Kiểm tra email xác nhận nếu hệ thống yêu cầu.');if(data.session){await loadCloudUser(data.user);setPage('home')}}
async function logout(){if(state.client && isAdmin())await state.client.auth.signOut();if(!state.client)store('demoUser',null);state.employeeToken=null;store('employeeToken',null);store('employeeIdentity',null);state.user=null;state.exam=null;state.attempts=[];setPage('home')}
function myAttempts(){return state.attempts.filter(a=>a.user_id===state.user.id)}
function attemptMaxRaw(a){return (a.question_snapshot||[]).reduce((sum,q)=>sum+(Number(q.points)||2),0)||100}
function attemptMaxMcq(a){return (a.question_snapshot||[]).filter(q=>q.type==='mcq').reduce((sum,q)=>sum+(Number(q.points)||2),0)||90}
function attemptPct(a){return a.total_score==null?null:Math.round(1000*a.total_score/attemptMaxRaw(a))/10}
function attemptPassed(a){return a.total_score!=null&&attemptPct(a)>=80}
function attemptScore(a){return a.total_score==null?'Chờ chấm':attemptPct(a)+' / 100'}
function renderStudent(){let mine=myAttempts(),latest=mine.find(a=>a.status==='submitted');return `<div class="welcome"><span class="eyebrow" style="color:#a9c5ff">ÔN TẬP · ĐÀO TẠO · PHÁT TRIỂN</span><h2>CSKH Assessment Hub</h2><div class="intro-translation"><strong>Periodic Customer Service Knowledge Assessment</strong><span>客户服务业务知识定期测评</span></div><p>Xin chào, ${esc(state.user.name)}!</p><p>Bài kiểm tra giúp bạn ôn tập nghiệp vụ và thực hành xử lý các tình huống thường gặp. Kết quả hỗ trợ xác định nội dung cần củng cố và nâng cao hiệu quả đào tạo, không nhằm mục đích xử phạt. Số câu của bài kiểm tra phụ thuộc bộ đề được phát; kết quả quy đổi về thang 100 điểm.</p><p class="intro-note">For knowledge reinforcement, practical skills and better training—not punishment.<span class="translation-line">用于巩固知识、提升实务能力和优化培训，而非处罚。</span></p><button class="btn" onclick="setPage('exam')">${state.exam?'Tiếp tục bài đang làm':'Bắt đầu bài kiểm tra'} →</button></div><div class="grid" style="margin-top:20px"><div class="card"><span class="kicker">CÂU HỎI / BÀI</span><div class="metric">${state.exam?.question_ids?.length||"Theo đề"}</div><span class="muted">Làm đầy đủ số câu được phát</span></div><div class="card"><span class="kicker">THỜI GIAN</span><div class="metric">${state.exam?Math.round((state.exam.deadline-new Date(state.exam.started_at).getTime())/60000)+" phút":"Theo đề"}</div><span class="muted">Thời gian phù hợp số câu</span></div><div class="card"><span class="kicker">ĐIỂM ĐẠT</span><div class="metric">80%</div><span class="muted">Sau QA chấm tự luận</span></div><div class="card"><span class="kicker">LẦN ĐÃ NỘP</span><div class="metric">${mine.filter(a=>a.status==='submitted').length}</div><span class="muted">${latest?'Gần nhất: '+attemptScore(latest):'Chưa có bài nộp'}</span></div></div><div class="panel"><h2>Hướng dẫn</h2><p class="small">Chọn đáp án phù hợp nhất trong mỗi tình huống. Với câu tự luận, trình bày cách xử lý theo quy trình, tránh cam kết vượt thẩm quyền và bảo vệ dữ liệu của khách hàng. Mỗi câu có giá trị gốc 2 điểm; bài dài được quy đổi về thang 100. Trắc nghiệm tự chấm; tự luận do QA đánh giá. Có thể lưu tạm trên trình duyệt trong khi làm bài.</p></div>`}
function monthKey(d){const parts=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit'}).formatToParts(new Date(d));return parts.find(x=>x.type==='year').value+'-'+parts.find(x=>x.type==='month').value}
function monthAttempt(){const key=monthKey(new Date());return myAttempts().find(a=>(a.exam_month||monthKey(a.started_at))?.slice(0,7)===key)}
function hydrateServerExam(data){let a=data?.attempt;if(!a)return;state.attempts=[a,...state.attempts.filter(x=>x.id!==a.id)];if(a.status==='submitted'){state.exam=null;setPage('history');return}let draft=load('draft_'+state.user.id,null);let serverNow=new Date(data.server_now).getTime();state.clockOffset=serverNow-Date.now();state.exam={id:a.id,started_at:a.started_at,deadline:new Date(a.deadline_at).getTime(),question_ids:a.question_snapshot.map(q=>q.id),questions:a.question_snapshot,answers:draft?.id===a.id?draft.answers:{}};state.qs=a.question_snapshot;state.qindex=0;store('draft_'+state.user.id,state.exam)}
async function resumeCloud(){try{const {data,error}=await state.client.rpc(state.employeeToken?'employee_start_exam':'start_monthly_exam',state.employeeToken?{p_token:state.employeeToken}:{});if(error)throw error;hydrateServerExam(data);render()}catch(e){notice(e.message)}}
async function startExam(){if(state.client){try{const {data,error}=await state.client.rpc(state.employeeToken?'employee_start_exam':'start_monthly_exam',state.employeeToken?{p_token:state.employeeToken}:{});if(error)throw error;hydrateServerExam(data);render()}catch(e){notice('Không thể bắt đầu: '+e.message)}return}if(state.qs.length<50)return notice('Ngân hàng cần 50 câu hỏi');let demoPlan=state.examSets.find(x=>String(x.exam_month).slice(0,7)===monthKey(new Date())&&x.status==='published');let demoQs=demoPlan?demoPlan.question_ids.map(id=>state.qs.find(q=>q.id===id)):state.qs.slice(0,50);if(demoQs.some(q=>!q))return notice('Bộ đề tham chiếu câu hỏi không tồn tại');state.exam={id:ID(),started_at:new Date().toISOString(),deadline:Date.now()+Math.ceil(Math.max(50,demoQs.length)*45/50)*60e3,question_ids:demoQs.map(q=>q.id),answers:{}};state.qindex=0;store('draft_'+state.user.id,state.exam);render()}

function getExam(){if(!state.exam&&!state.client){let draft=load('draft_'+state.user.id,null);if(draft)state.exam=draft}return state.exam}

function remaining(){return Math.max(0,(getExam()?.deadline||0)-(Date.now()+(state.clockOffset||0)))}

function renderExam(){let ex=getExam();if(!ex)return `<div class="welcome"><h2>Kiểm tra nghiệp vụ CSKH</h2><p>Số câu theo bộ đề đã công bố; bài thi ghi nhận tất cả câu hỏi và quy đổi kết quả về thang 100 điểm khi chấm hoàn tất. Hệ thống lưu bài nháp tại trình duyệt; kết quả chỉ gửi lên cơ sở dữ liệu khi nộp.</p><button class="btn" onclick="${state.client?'resumeCloud()':'startExam()'}">${state.exam?'Tiếp tục bài đang làm':'Bắt đầu lượt thi mới'} →</button></div>`;if(remaining()<=0){setTimeout(()=>submitExam(true),10);return '<div class="notice">Đã hết giờ, hệ thống đang nộp bài.</div>'}let ids=ex.question_ids,question=state.qs.find(q=>q.id===ids[state.qindex]);if(!question)return '<div class="notice error">Không tìm thấy câu hỏi, vui lòng liên hệ QA.</div>';let answered=ids.filter(id=>ex.answers[id]!=null&&String(ex.answers[id]).trim()!=='').length;setTimeout(updateTimer,30);return `<div class="panel"><div class="flex wrap"><div><span class="tag">Câu ${state.qindex+1} / ${ids.length}</span> <span class="tag orange">${answered}/${ids.length} đã trả lời</span></div><div class="timer" id="timer">${timeStr(remaining())}</div></div><div class="progress" style="margin:18px 0"><i style="width:${ids.length?100*answered/ids.length:0}%"></i></div><div class="question"><div class="qhead"><span class="tag">${esc(question.category)}</span>${catSubtitle(question.category)}<span class="muted">${question.type==='mcq'?'Trắc nghiệm':'Tự luận'} · 2 điểm</span></div><h3>${esc(question.question)}</h3>${question.type==='mcq'?question.options.map((o,i)=>`<label class="option"><input type="radio" name="choice" value="${i}" ${ex.answers[question.id]===i?'checked':''} onchange="answer('${question.id}',${i})"><span>${String.fromCharCode(65+i)}. ${esc(o)}</span></label>`).join(''):`<textarea id="essay" placeholder="Viết câu trả lời của bạn ở đây..." oninput="answerText('${question.id}',this.value)">${esc(ex.answers[question.id]||'')}</textarea>`}</div><div class="flex wrap"><div class="toolbar"><button class="ghost" onclick="move(-1)" ${state.qindex===0?'disabled':''}>← Trước</button><button class="btn" onclick="move(1)" ${state.qindex===ids.length-1?'disabled':''}>Câu tiếp →</button></div><button class="ghost danger" onclick="submitExam(false)">Nộp bài kiểm tra</button></div></div><div class="panel"><h3>Chuyển nhanh đến câu hỏi</h3><div class="pager">${ids.map((id,i)=>`<button class="${ex.answers[id]!=null&&String(ex.answers[id]).trim()!==''?'answered':''} ${i===state.qindex?'current':''}" onclick="jump(${i})">${i+1}</button>`).join('')}</div></div><p class="muted small">Bài nháp được giữ trên thiết bị này; không đóng/đổi trình duyệt trước khi nộp.</p>`}
function timeStr(ms){let s=Math.ceil(ms/1000);return `${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`}
function updateTimer(){if(state.page!=='exam'||!state.exam)return;let el=$('#timer');if(el)el.textContent=timeStr(remaining());if(remaining()<=0)submitExam(true)}
setInterval(updateTimer,1000);
function answer(id,val){state.exam.answers[id]=val;store('draft_'+state.user.id,state.exam);let i=state.qindex;render();if(state.exam?.question_ids[i]===id&&state.qs.find(q=>q.id===id)?.type==='essay'){let t=$('#essay');if(t){t.focus();t.setSelectionRange(t.value.length,t.value.length)}}}
function answerText(id,value){state.exam.answers[id]=value;store('draft_'+state.user.id,state.exam)}
function jump(i){state.qindex=i;render()}function move(n){jump(Math.min((getExam()?.question_ids.length||1)-1,Math.max(0,state.qindex+n)))}
let submitting=false;
async function submitExam(auto){if(submitting||!state.exam)return;let ex=state.exam,unanswered=ex.question_ids.filter(id=>ex.answers[id]==null||String(ex.answers[id]).trim()==='').length;if(!auto&&!confirm(`Nộp bài? Còn ${unanswered} câu chưa trả lời. Sau khi nộp không thể sửa.`))return;submitting=true;let expired=false;try{if(state.client){const {data,error}=await state.client.rpc(state.employeeToken?'employee_submit_exam':'submit_monthly_exam',{...(state.employeeToken?{p_token:state.employeeToken}:{}),p_attempt_id:ex.id,p_answers:ex.answers});if(error)throw error;state.attempts=[data.attempt,...state.attempts.filter(a=>a.id!==ex.id)];expired=!!data.expired;notice(data.expired?'Đã quá 45 phút: hệ thống khóa lượt thi.':'Đã nộp. Điểm trắc nghiệm đã sẵn sàng.')}else{let questions=ex.question_ids.map(id=>state.qs.find(q=>q.id===id)),mcq=questions.filter(q=>q?.type==='mcq'),score=mcq.reduce((s,q)=>s+(ex.answers[q.id]===q.correct?q.points:0),0);await persistAttempt({id:ex.id,user_id:state.user.id,started_at:ex.started_at,submitted_at:new Date().toISOString(),status:'submitted',question_snapshot:questions,answers:ex.answers,auto_score:score,essay_grades:{},total_score:null})}state.exam=null;store('draft_'+state.user.id,null);setPage('history');if(!expired)celebrate()}catch(e){notice('Không nộp được: '+e.message+' — bài nháp được giữ lại')}finally{submitting=false}}

function renderHistory(){let ar=myAttempts().filter(a=>a.status==='submitted');return `<div class="panel"><h2>Lịch sử bài kiểm tra</h2>${ar.length?`<div class="scroll"><table><tr><th>Ngày nộp</th><th>Điểm trắc nghiệm</th><th>Điểm tổng</th><th>Trạng thái</th><th></th></tr>${ar.map(a=>`<tr><td>${fmt(a.submitted_at)}</td><td>${a.auto_score}/${attemptMaxMcq(a)}</td><td><b>${attemptScore(a)}</b></td><td>${a.total_score==null?'<span class="tag orange">Chờ QA chấm</span>':`<span class="tag ${attemptPassed(a)?'green':'red'}">${attemptPassed(a)?'Đạt':'Chưa đạt'}</span>`}</td><td><button class="ghost" onclick="viewAttempt('${a.id}')">Chi tiết</button></td></tr>`).join('')}</table></div>`:'<div class="empty">Bạn chưa nộp bài kiểm tra nào.</div>'}</div>${state.detail?renderDetail():''}`}
function renderDashboard(){let ar=filteredMonthlyAttempts(),graded=ar.filter(a=>a.total_score!=null),avg=graded.length?graded.reduce((s,a)=>s+attemptPct(a),0)/graded.length:0,pass=graded.filter(a=>attemptPassed(a)).length;let categories=CATS.map(c=>{let total=0,wrong=0;ar.forEach(a=>a.question_snapshot?.forEach(q=>{if(q.category===c&&q.type==='mcq'){total++;if(a.answers?.[q.id]!==(state.qs.find(x=>x.id===q.id)||q).correct)wrong++}}));return {cat:c,rate:total?100*wrong/total:0,total}});return `<div class="panel"><div class="flex wrap"><h2>Báo cáo theo kỳ thi</h2>${monthPicker()}</div>${monthlyComparison()}</div><div class="grid"><div class="card"><div class="kicker">NHÂN VIÊN</div><div class="metric">${state.profiles.filter(p=>p.role==='employee').length}</div><span class="muted">Tài khoản hệ thống</span></div><div class="card"><div class="kicker">BÀI ĐÃ NỘP</div><div class="metric">${ar.length}</div><span class="muted">Tổng lượt kiểm tra</span></div><div class="card"><div class="kicker">ĐIỂM TRUNG BÌNH</div><div class="metric">${graded.length?avg.toFixed(1):'—'}</div><span class="muted">Chỉ tính bài đã chấm</span></div><div class="card"><div class="kicker">CHỜ CHẤM TỰ LUẬN</div><div class="metric">${ar.length-graded.length}</div><span class="muted">Cần QA duyệt</span></div></div><div class="layout"><div class="panel"><div class="flex"><h2>Kết quả gần đây</h2><button class="ghost" onclick="setPage('attempts')">Xem tất cả →</button></div>${attemptTable(ar.slice(0,7))}</div><div class="panel"><h2>Tổng quan đánh giá</h2><p class="muted">Tỷ lệ đạt sau khi QA hoàn thành chấm điểm</p><div class="metric">${graded.length?pct(pass/graded.length*100):'—'}</div><div class="progress"><i style="width:${graded.length?pass/graded.length*100:0}%"></i></div><p class="muted small">${pass} / ${graded.length} bài đạt từ 80 điểm</p><hr style="border:0;border-top:1px solid #e6eaf2;margin:24px 0"><h3>Hệ thống</h3><div class="notice">${state.mode==='demo'?'Dữ liệu demo chỉ lưu trong trình duyệt này.':'Đang đồng bộ dữ liệu với Supabase.'}</div></div></div><div class="panel"><h2>Tỷ lệ trả lời sai theo nhóm nghiệp vụ</h2><p class="muted small">Knowledge Areas / 业务知识模块 · Dùng để xác định nội dung cần củng cố trong đào tạo.</p><div class="bar-chart">${categories.map(x=>`<div class="bar-row"><span>${catCell(x.cat)}</span><div class="progress"><i style="width:${x.rate}%;background:#e58fb4"></i></div><b>${x.total?pct(x.rate):'—'}</b></div>`).join('')}</div><p class="muted small">Tỷ lệ được tính trên số câu trắc nghiệm đã nộp ở từng nhóm.</p></div>`}
function attemptTable(ar){return ar.length?`<div class="scroll"><table><tr><th>Nhân viên</th><th>Ngày nộp</th><th>Điểm</th><th>Trạng thái</th><th></th></tr>${ar.map(a=>{let p=state.profiles.find(x=>x.id===a.user_id);return `<tr><td><b>${esc(p?.name||a.user_id)}</b><br><span class="muted">${esc(p?.employee_code||'')}</span></td><td>${fmt(a.submitted_at)}</td><td>${attemptScore(a)}</td><td>${a.total_score==null?'<span class="tag orange">Chờ QA</span>':`<span class="tag ${attemptPassed(a)?'green':'red'}">${attemptPassed(a)?'Đạt':'Chưa đạt'}</span>`}</td><td><button class="ghost" onclick="viewAttempt('${a.id}')">Xem</button></td></tr>`}).join('')}</table></div>`:'<div class="empty">Chưa có bài nộp.</div>'}
function renderAttempts(){let ar=filteredMonthlyAttempts();return `<div class="panel"><div class="flex wrap"><h2>Danh sách bài làm (${ar.length})</h2><div>${monthPicker()}</div><div class="toolbar"><select id="statusFilter" onchange="renderFilteredAttempts()"><option value="all">Tất cả trạng thái</option><option value="pending">Chưa chấm</option><option value="graded">Đã chấm</option></select><button class="ghost" onclick="exportCSV()">↓ Xuất tổng hợp CSV</button><button class="ghost" onclick="exportDetailedCSV()">↓ Xuất chi tiết từng câu</button><button class="ghost" onclick="exportCategoriesCSV()">↓ Xuất đánh giá theo nghiệp vụ</button><button class="ghost" onclick="reloadData()">↻ Đồng bộ</button></div></div><p class="muted small">Chỉ QA được xuất dữ liệu; gồm bảng tổng hợp điểm, câu trả lời chi tiết hoặc tỷ lệ đúng theo từng nghiệp vụ để xác định nhu cầu đào tạo. File CSV mở được bằng Excel.</p><div id="filteredAttempts">${attemptTable(ar)}</div></div>${state.detail?renderDetail():''}`}
function renderFilteredAttempts(){let f=$('#statusFilter').value,ar=state.attempts.filter(a=>a.status==='submitted'&&(f==='all'||(f==='pending'?a.total_score==null:a.total_score!=null)));$('#filteredAttempts').innerHTML=attemptTable(ar)}
function viewAttempt(id){state.detail=id;render();setTimeout(()=>$('#detailPanel')?.scrollIntoView({behavior:'smooth'}),30)}
function renderDetail(){let a=state.attempts.find(x=>x.id===state.detail);if(!a)return '';let person=state.profiles.find(p=>p.id===a.user_id);return `<div class="panel" id="detailPanel"><div class="flex wrap"><div><h2>Chi tiết bài làm — ${esc(person?.name||'Nhân viên')}</h2><span class="muted">${fmt(a.submitted_at)} · Trắc nghiệm: ${a.auto_score}/${attemptMaxMcq(a)} · Tổng: ${attemptScore(a)}</span></div><button class="ghost" onclick="state.detail=null;render()">Đóng</button></div><div class="notice" style="margin-top:16px">Mỗi câu tối đa 2 điểm. QA đánh giá tự luận theo độ chính xác nghiệp vụ, cách diễn đạt, tính an toàn và mức độ phù hợp với tình huống.</div>${(a.question_snapshot||[]).map((q,i)=>`<div class="result-answer"><div class="flex"><b>Câu ${i+1} · ${catCell(q.category)}</b><span class="tag">${q.type==='mcq'?(isAdmin()?(a.answers?.[q.id]===(state.qs.find(x=>x.id===q.id)||q).correct?'Đúng +2':'Sai 0'):'Đã ghi nhận'):'Tự luận'}</span></div><p>${esc(q.question)}</p>${q.type==='mcq'?`<p>Nhân viên chọn: <b>${a.answers?.[q.id]!=null?esc(q.options[a.answers[q.id]]):'Không trả lời'}</b></p>${isAdmin()?`<p class="muted">Đáp án: ${esc(q.options[(state.qs.find(x=>x.id===q.id)||q).correct])} · ${esc((state.qs.find(x=>x.id===q.id)||q).explanation)}</p>`:''}`:`<p><b>Bài làm:</b> ${esc(a.answers?.[q.id]||'(Bỏ trống)')}</p>${isAdmin()?`<p class="muted">Gợi ý chấm: ${esc(q.guide||'')}</p><label>Điểm tự luận / 2</label><select id="grade_${q.id}">${[0,.5,1,1.5,2].map(v=>`<option value="${v}" ${(a.essay_grades?.[q.id]??'')===v?'selected':''}>${v} điểm</option>`).join('')}</select>`:`<p class="muted">Điểm QA: ${a.essay_grades?.[q.id]??'Chờ chấm'}/2</p>`}`}</div>`).join('')}${isAdmin()?`<div class="flex wrap"><div class="muted">Lưu điểm sẽ xác nhận hoàn tất chấm bài và tính đạt/chưa đạt.</div><button class="btn" onclick="saveGrades('${a.id}')">Lưu điểm tự luận</button></div>`:''}</div>`}
async function saveGrades(id){let a=state.attempts.find(x=>x.id===id);if(!a)return;let grades={};for(let q of a.question_snapshot.filter(q=>q.type==='essay'))grades[q.id]=Number($('#grade_'+q.id).value);try{if(state.client){const {data,error}=await state.client.rpc('grade_monthly_essay',{p_attempt_id:id,p_grades:grades});if(error)throw error;await refreshCloud()}else{let sum=Object.values(grades).reduce((x,y)=>x+y,0);await persistAttempt({...a,essay_grades:grades,total_score:a.auto_score+sum,reviewed_by:state.user.id,reviewed_at:new Date().toISOString()})}state.detail=id;notice('Đã lưu điểm tự luận');render()}catch(e){notice(e.message)}}

function renderStaff(){return `<div class="panel"><div class="flex wrap"><h2>Nhân viên (${state.profiles.length})</h2>${state.mode==='demo'?'<button class="btn" onclick="addDemoStaff()">+ Thêm nhân viên demo</button>':'<button class="btn" onclick="addCloudStaff()">+ Thêm nhân viên</button>'}</div><div class="scroll"><table><tr><th>Mã</th><th>Họ tên</th><th>Vai trò</th><th>Trạng thái</th><th>Bài đã nộp</th><th>Thao tác</th></tr>${state.profiles.map(p=>`<tr><td>${esc(p.employee_code)}</td><td>${esc(p.name)}</td><td>${p.role==='admin'?'QA':'CSKH'}</td><td><span class="tag ${p.active?'green':'red'}">${p.active?'Hoạt động':'Đã khóa'}</span></td><td>${state.attempts.filter(a=>a.user_id===p.id).length}</td><td>${p.id===state.user.id?'—':`<button class="ghost" onclick="toggleStaff('${p.id}')">${p.active?'Khóa':'Mở khóa'}</button>`}</td></tr>`).join('')}</table></div></div>`}
async function addCloudStaff(){const name=prompt('Họ và tên nhân viên:'),code=prompt('Mã nhân viên:');if(!name||!code)return;try{let {error}=await state.client.rpc('qa_add_employee',{p_name:name,p_employee_code:code});if(error)throw error;await refreshCloud();notice('Đã thêm nhân viên');render()}catch(e){notice('Không thêm được: '+e.message)}}
function addDemoStaff(){let name=prompt('Tên nhân viên:'),code=prompt('Mã nhân viên:');if(!name||!code)return;state.profiles.push({id:'demo-'+code,name,employee_code:code,role:'employee',active:true});saveLocal();render()}
async function toggleStaff(id){let p=state.profiles.find(x=>x.id===id);if(!p||!confirm(`${p.active?'Khóa':'Mở khóa'} tài khoản ${p.name}?`))return;try{if(state.client){const {error}=await state.client.from('profiles').update({active:!p.active}).eq('id',id);if(error)throw error;await refreshCloud()}else{p.active=!p.active;saveLocal()}render()}catch(e){notice(e.message)}}
let bankOpenQuestionId=null,bankEditingQuestionId=null,bankNewQuestion=null;
async function loadArchiveFlags(){
 if(!state.client||!isAdmin())return;
 const [a,b]=await Promise.all([state.client.from('qa_archived_questions').select('question_id'),state.client.from('qa_archived_exam_sets').select('set_id')]);
 if(a.error||b.error){archiveDbReady=false;archivedQ=new Set();archivedE=new Set();return}
 archiveDbReady=true;archivedQ=new Set(a.data.map(x=>String(x.question_id)));archivedE=new Set(b.data.map(x=>String(x.set_id)));
}
async function archiveToggle(type,id,hide){
 if(!isAdmin())return notice('Chỉ QA được lưu trữ.');
 if(state.client&&!archiveDbReady)return notice('Cần kích hoạt qa_safe_archive.sql trên Supabase trước.');
 if(!confirm((hide?'Đưa vào lưu trữ: ':'Khôi phục: ')+id+'? Lịch sử 2 lượt thi và các bài đã nộp được giữ nguyên.'))return;
 try{
  const table=type==='q'?'qa_archived_questions':'qa_archived_exam_sets',key=type==='q'?'question_id':'set_id';
  if(state.client){
   const req=hide?state.client.from(table).upsert({[key]:String(id)}):state.client.from(table).delete().eq(key,String(id));
   const {error}=await req;if(error)throw error;await loadArchiveFlags();
  }else{
   const set=type==='q'?archivedQ:archivedE;
   if(hide)set.add(String(id));else set.delete(String(id));
   store(type==='q'?'archivedQuestions':'archivedSets',[...set]);
  }
  state.selectedExamIds=[];bankOpenQuestionId=null;bankEditingQuestionId=null;render();
  notice(hide?'Đã lưu trữ. Không ảnh hưởng kết quả thi.':'Đã khôi phục.');
 }catch(e){notice('Lưu trữ thất bại: '+(e.message||e))}
}
function archiveQuestion(id){return archiveToggle('q',id,true)}
function restoreQuestion(id){return archiveToggle('q',id,false)}
function archiveExamSet(id){return archiveToggle('e',id,true)}
function restoreExamSet(id){return archiveToggle('e',id,false)}
function renderBank(){
 return `<div class="panel"><div class="flex wrap"><h2 id="bankCount">Ngân hàng câu hỏi (${state.qs.filter(q=>!archivedQ.has(q.id)).length})</h2><div class="toolbar"><input id="bankSearch" type="search" placeholder="Tìm mã hoặc nội dung câu hỏi..." oninput="filterBank()" style="min-width:220px;max-width:310px" aria-label="Tìm câu hỏi"><select id="catFilter" onchange="filterBank()"><option value="">Tất cả nhóm</option>${CATS.map(x=>`<option>${esc(x)}</option>`).join('')}</select><button class="ghost" onclick="exportQuestionBank()">↓ Xuất ngân hàng câu hỏi</button><button class="ghost" onclick="downloadQuestionTemplate()">↓ Tải file mẫu</button><button class="btn" onclick="document.getElementById('questionImportFile').click()">↑ Nhập Excel / CSV</button><input id="questionImportFile" type="file" accept=".xlsx,.xls,.csv,text/csv" hidden onchange="prepareQuestionImport(this.files[0])"><button class="btn" onclick="editQuestion(null)">+ Thêm câu hỏi</button></div></div><p class="muted small">Nhấn <b>Sửa</b> ở ngay dòng câu hỏi để chỉnh sửa rồi lưu. Bốn đáp án có ô riêng. Không cần mở bộ đề hay tạo mã câu mới.</p><div id="importPreview"></div><div id="newBankEditor"></div><div id="bankTable">${bankTable(state.qs.filter(q=>!archivedQ.has(q.id)))}</div><details style="margin-top:18px"><summary>Câu hỏi đã ẩn (${state.qs.filter(q=>archivedQ.has(q.id)).length})</summary>${state.qs.filter(q=>archivedQ.has(q.id)).map(q=>`<div class="toolbar" style="padding:8px"><span>${esc(q.id)}: ${esc(q.question)}</span><button class="ghost" onclick="restoreQuestion(decodeURIComponent('${encodeURIComponent(q.id)}'))">Khôi phục</button></div>`).join('')}</details>${state.client&&!archiveDbReady?'<p class="muted small">Chưa kích hoạt lưu trữ trên Supabase. Cần chạy file qa_safe_archive.sql một lần.</p>':''}</div>`;
}
function bankTable(qs){
 return `<div class="scroll"><table><thead><tr><th>Mã</th><th>Nhóm</th><th>Loại</th><th>Nội dung</th><th>Thao tác</th></tr></thead><tbody>${qs.map(q=>{
  const code=encodeURIComponent(String(q.id)).replace(/'/g,'%27');
  const open=bankOpenQuestionId===q.id;
  return `<tr><td>${esc(q.id)}</td><td>${catCell(q.category)}</td><td>${q.type==='mcq'?'Trắc nghiệm':'Tự luận'}</td><td style="max-width:540px;white-space:normal"><button class="ghost" style="text-align:left;white-space:normal" onclick="toggleBankQuestion(decodeURIComponent('${code}'))">${esc(q.question)}</button></td><td><button class="btn" onclick="editQuestion(decodeURIComponent('${code}'))">✎ Sửa</button> <button class="ghost" onclick="toggleBankQuestion(decodeURIComponent('${code}'))">${open?'Thu gọn':'Xem'}</button></td></tr>${open?`<tr><td colspan="5"><div style="padding:14px 10px;border-left:4px solid #e990ae;background:#fff8fb;border-radius:9px"><div id="inlineBankContent">${bankEditingQuestionId===q.id?bankQuestionForm(q,true):bankQuestionDetail(q)}</div></div></td></tr>`:''}`;
 }).join('')}</tbody></table></div>`;
}
function bankQuestionDetail(q){
 const code=encodeURIComponent(String(q.id)).replace(/'/g,'%27');
 const answers=q.type==='mcq'?`<div style="display:grid;gap:8px;margin:12px 0">${(q.options||[]).map((a,i)=>`<div style="padding:9px 12px;border-radius:8px;white-space:normal;background:${Number(q.correct)===i?'#e6f5ea':'#fff'};border:1px solid ${Number(q.correct)===i?'#83c69a':'#edd9e2'}"><b>${'ABCD'[i]||i}.</b> ${esc(a)} ${Number(q.correct)===i?'<b style="color:#267a44">✓ Đáp án đúng</b>':''}</div>`).join('')}</div><p><b>Giải thích:</b> ${esc(q.explanation||'Chưa có')}</p>`:`<p><b>Hướng dẫn chấm tự luận:</b> ${esc(q.guide||'Chưa có')}</p>`;
 return `<div style="white-space:normal"><p style="font-size:16px"><b>${esc(q.id)} — ${esc(q.question)}</b></p>${answers}<div class="toolbar"><button class="btn" onclick="editQuestion(decodeURIComponent('${code}'))">✎ Sửa tại đây</button><button class="ghost danger" onclick="archiveQuestion(decodeURIComponent('${code}'))">Ẩn khỏi đề mới</button><button class="ghost" onclick="toggleBankQuestion(decodeURIComponent('${code}'))">Đóng</button></div></div>`;
}
function questionIsReferenced(id){
 const sets=(state.examSets||[]).filter(s=>{
  let ids=s.question_ids;
  if(typeof ids==='string'){try{ids=JSON.parse(ids)}catch{ids=[]}}
  return Array.isArray(ids)&&ids.includes(id);
 });
 const used=(state.attempts||[]).some(a=>{
  let snap=a.question_snapshot||[];
  if(typeof snap==='string'){try{snap=JSON.parse(snap)}catch{snap=[]}}
  let ids=a.question_ids||[];
  if(typeof ids==='string'){try{ids=JSON.parse(ids)}catch{ids=[]}}
  return (Array.isArray(ids)&&ids.includes(id))||(Array.isArray(snap)&&snap.some(q=>q?.id===id||q===id));
 });
 return {sets,used};
}
async function deleteQuestion(id){
 if(!isAdmin())return notice('Chỉ QA được xóa câu hỏi.');
 const q=state.qs.find(x=>x.id===id);
 if(!q)return notice('Không tìm thấy câu hỏi này.');
 const refs=questionIsReferenced(id);
 if(refs.sets.length||refs.used){
  const why=refs.sets.length?'câu hỏi đang nằm trong bộ đề đã lưu hoặc đã công bố':'câu hỏi đã xuất hiện trong bài thi';
  return notice('Không thể xóa '+id+' vì '+why+'. Cần giữ nguyên để bảo vệ lịch sử thi.');
 }
 if(!confirm('Xóa vĩnh viễn câu '+id+' khỏi ngân hàng?\\n\\n'+q.question+'\\n\\nKhông thể hoàn tác.'))return;
 try{
  if(state.client){
   const {data,error}=await state.client.from('questions').delete().eq('id',id).select('id');
   if(error)throw error;
   if(!data?.some(item=>item.id===id))throw Error('Supabase chưa cho phép xóa câu này. Kiểm tra quyền QA hoặc ràng buộc dữ liệu.');
   await refreshCloud();
  }else{
   state.qs=state.qs.filter(x=>x.id!==id);
   saveLocal();
  }
  bankOpenQuestionId=null;bankEditingQuestionId=null;bankNewQuestion=null;
  render();
  notice('Đã xóa câu '+id+' khỏi ngân hàng.');
 }catch(e){
  notice('Không thể xóa '+id+': '+(e.message||e));
 }
}
function bankQuestionForm(q,exists){
 const code=encodeURIComponent(String(q.id)).replace(/'/g,'%27');
 return `<div class="panel" id="questionEditor" style="margin:0"><h3>${exists?'Chỉnh sửa':'Thêm'} câu hỏi ${esc(q.id)}</h3><div class="formgrid"><div><label>Nhóm nghiệp vụ</label><select id="qcat">${CATS.map(c=>`<option ${q.category===c?'selected':''}>${esc(c)}</option>`).join('')}</select></div><div><label>Loại</label><select id="qtype" onchange="updateEditorType()"><option value="mcq" ${q.type==='mcq'?'selected':''}>Trắc nghiệm</option><option value="essay" ${q.type==='essay'?'selected':''}>Tự luận</option></select></div></div><label>Câu hỏi</label><textarea id="qtext">${esc(q.question)}</textarea><div id="qmcq"><label>4 đáp án (chỉnh từng ô)</label><div class="formgrid">${[0,1,2,3].map(i=>`<div><label>Đáp án ${'ABCD'[i]}</label><input class="qoption" id="qoption${i}" value="${esc((q.options||[])[i]||'')}" placeholder="Nhập phương án ${'ABCD'[i]}"></div>`).join('')}</div><label>Đáp án đúng</label><select id="qcorrect">${[0,1,2,3].map(i=>`<option value="${i}" ${Number(q.correct)===i?'selected':''}>${'ABCD'[i]}</option>`).join('')}</select></div><label>Giải thích / Hướng dẫn chấm</label><textarea id="qguide">${esc(q.type==='mcq'?(q.explanation||''):(q.guide||''))}</textarea><div class="toolbar"><button class="btn" onclick="saveQuestion(decodeURIComponent('${code}'),${exists})">Lưu câu hỏi</button><button class="ghost" onclick="cancelBankEdit()">Hủy</button></div></div>`;
}
function toggleBankQuestion(id){
 bankOpenQuestionId=bankOpenQuestionId===id?null:id;
 bankEditingQuestionId=null;
 bankNewQuestion=null;
 const add=document.querySelector('#newBankEditor');if(add)add.innerHTML='';
 filterBank();
}
function filterBank(){
 const filter=document.querySelector('#catFilter');
 const v=filter?filter.value:'';
 const key=(document.querySelector('#bankSearch')?.value||'').trim().toLocaleLowerCase('vi-VN');
 const qs=state.qs.filter(q=>!archivedQ.has(q.id)&&(!v||q.category===v)&&(!key||[q.id,q.question,q.category].some(s=>String(s||'').toLocaleLowerCase('vi-VN').includes(key))));
 const table=document.querySelector('#bankTable');if(table)table.innerHTML=bankTable(qs);
 const add=document.querySelector('#newBankEditor');
 if(add)add.innerHTML=bankNewQuestion?bankQuestionForm(bankNewQuestion,false):'';
 if(document.querySelector('#qtype'))updateEditorType();
}
function editQuestion(id){
 if(!isAdmin())return notice('Chỉ QA được chỉnh sửa ngân hàng câu hỏi');
 if(id===null){
  bankNewQuestion={id:'Q'+Date.now(),category:CATS[0],type:'mcq',question:'',options:['','','',''],correct:0,points:2,explanation:'',guide:''};
  bankEditingQuestionId=null;
  bankOpenQuestionId=null;
 }else{
  if(!state.qs.some(q=>q.id===id))return notice('Không tìm thấy câu hỏi');
  bankNewQuestion=null;
  bankOpenQuestionId=id;
  bankEditingQuestionId=id;
 }
 filterBank();
}
function cancelBankEdit(){
 bankEditingQuestionId=null;
 bankNewQuestion=null;
 filterBank();
}
function updateEditorType(){$('#qmcq').style.display=$('#qtype').value==='mcq'?'block':'none'}
function isQuestionInPublishedSet(id){
 return (state.examSets||[]).some(s=>s.status==='published'&&(
  (Array.isArray(s.question_ids)&&s.question_ids.includes(id))||
  (typeof s.question_ids==='string'&&(()=>{try{return JSON.parse(s.question_ids).includes(id)}catch{return false}})())
 ));
}
function isPublishedQuestionError(error){
 const msg=String(error?.message||error||'').toLowerCase();
 return msg.includes('câu hỏi đang thuộc bộ đề đã công bố')||
        (msg.includes('câu hỏi')&&msg.includes('đã công bố'))||
        (msg.includes('question')&&(msg.includes('published')||msg.includes('immutable')));
}
async function nextQuestionVersionId(originalId){
 const base=String(originalId).replace(/-V\d+$/i,'').slice(0,53);
 for(let n=2;n<1000;n++){
  const candidate=base+'-V'+n;
  if(state.qs.some(q=>q.id===candidate))continue;
  if(state.client){
   const {data,error}=await state.client.from('questions').select('id').eq('id',candidate).maybeSingle();
   if(error)throw error;
   if(data)continue;
  }
  return candidate;
 }
 throw Error('Không còn mã phiên bản trống. Hãy liên hệ QA.');
}
async function saveQuestion(id,exists){
 if(!isAdmin())return notice('Chỉ QA được lưu câu hỏi');
 const saveButton=document.querySelector('#questionEditor .btn');
 if(saveButton?.disabled)return;
 const type=$('#qtype').value;
 const options=[0,1,2,3].map(i=>document.querySelector('#qoption'+i)?.value.trim()||'');
 const question=$('#qtext').value.trim();
 if(!question||(type==='mcq'&&(options.length!==4||options.some(o=>!o))))return notice('Điền câu hỏi và đủ 4 đáp án');
 const q={id,category:$('#qcat').value,type,question,options:type==='mcq'?options:null,correct:type==='mcq'?Number($('#qcorrect').value):null,explanation:type==='mcq'?$('#qguide').value:null,guide:type==='essay'?$('#qguide').value:null,points:2};
 try{
  if(saveButton){saveButton.disabled=true;saveButton.textContent='Đang lưu...'}
  if(state.client){
   const sort=exists?state.qs.findIndex(x=>x.id===id)+1:state.qs.length+1;
   const {error}=await state.client.from('questions').upsert({...q,sort_order:sort});
   if(error){
    if(isPublishedQuestionError(error)){
     throw new Error('Supabase vẫn khóa câu hỏi cũ. QA chỉ cần chạy bản SQL mở khóa chỉnh sửa một lần; nội dung bạn nhập vẫn còn trên màn hình để lưu lại.');
    }
    throw error;
   }
   await refreshCloud();
  }else{
   if(exists){
    const idx=state.qs.findIndex(x=>x.id===id);
    if(idx<0)throw Error('Không tìm thấy câu hỏi');
    state.qs[idx]=q;
   }else state.qs.push(q);
   saveLocal();
  }
  bankOpenQuestionId=id;bankEditingQuestionId=null;bankNewQuestion=null;
  render();
  notice('Đã lưu trực tiếp câu '+id+' — không tạo mã phiên bản mới.');
 }catch(e){
  notice('Chưa lưu được: '+(e.message||e));
  if(saveButton){saveButton.disabled=false;saveButton.textContent='Lưu câu hỏi'}
 }
}
function renderSetup(){let cfg=load('supabase',{})||{};return `<div class="panel"><h2>Cơ sở dữ liệu tập trung</h2><p class="small">Để đồng bộ bài thi và kết quả giữa nhiều thiết bị, triển khai dự án Supabase, chạy file <b>schema.sql</b>, tạo tài khoản QA và cấp quyền admin theo README. Chỉ nhập <b>Publishable / anon key</b>; tuyệt đối không nhập service_role key.</p><div class="notice ${state.mode==='demo'?'':' '}" >${state.mode==='demo'?'Hiện đang ở chế độ demo ngoại tuyến. Dữ liệu trên máy không tự chuyển lên cloud.':'Đã bật kết nối cloud. Kết quả được lưu trong dự án Supabase của bạn.'}</div><label>Supabase project URL</label><input id="dbUrl" placeholder="https://xxxx.supabase.co" value="${esc(cfg.url||'')}"><label>Supabase anon / publishable key</label><input id="dbKey" placeholder="eyJ... hoặc sb_publishable_..." value="${esc(cfg.key||'')}"><div class="toolbar" style="margin-top:20px"><button class="btn" onclick="saveConfig()">Lưu & kết nối</button><button class="ghost" onclick="resetConfig()">Chuyển về demo</button></div></div><div class="panel"><h2>Quy định chấm điểm</h2><p>Mỗi câu tối đa 2 điểm gốc. Kết quả được quy đổi về thang 100, đạt khi từ 80/100 sau khi QA chấm tự luận.</p><p class="muted small">Bộ đề có thể chứa hơn 50 câu, nhưng Supabase phải được cập nhật tương ứng trước khi công bố. Khi chỉnh sửa ngân hàng, bài đã nộp vẫn lưu bản chụp câu hỏi tại thời điểm thi. Hãy rà soát và phê duyệt đáp án nội bộ trước khi sử dụng chính thức.</p></div>`}
function openConfig(){state.user={id:'temp',name:'Thiết lập',role:'employee'};setPage('setup')}
function saveConfig(){let url=$('#dbUrl').value.trim(),key=$('#dbKey').value.trim();if(!/^https:\/\/.+\.supabase\.co$/.test(url)||!key)return notice('Nhập đúng URL Supabase và publishable/anon key');store('supabase',{url,key});location.reload()}
function resetConfig(){localStorage.removeItem('cskh_supabase');location.reload()}
async function reloadData(){if(state.client){await refreshCloud();render();notice('Đã cập nhật dữ liệu')}else notice('Đang dùng dữ liệu demo trên máy')}
function exportRows(rows,filename){
 const safe=v=>{let x=String(v??''); if(/^[\s]*[=+\-@]/.test(x))x="'"+x;return '"'+x.replaceAll('"','""')+'"'};
 const csv='\ufeff'+rows.map(row=>row.map(safe).join(',')).join('\r\n');
 const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));let a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function exportQuestionBank(){if(!isAdmin())return notice('Chỉ QA được xuất ngân hàng câu hỏi');const rows=[['Mã câu hỏi','Nhóm nghiệp vụ','Knowledge area','业务模块','Loại câu hỏi','Nội dung câu hỏi','Đáp án A','Đáp án B','Đáp án C','Đáp án D','Đáp án đúng','Giải thích / Tiêu chí chấm','Điểm tối đa']];state.qs.forEach(q=>{let t=CAT_TRANSLATIONS[q.category]||['',''];rows.push([q.id,q.category,...t,q.type==='mcq'?'Trắc nghiệm':'Tự luận',q.question,...(q.options||[]).concat(['','','','']).slice(0,4),q.type==='mcq'?'ABCD'[q.correct]||'':'',q.type==='mcq'?q.explanation:q.guide,q.points||2])});exportRows(rows,'CSKH_Ngan_hang_cau_hoi_'+new Date().toISOString().slice(0,10)+'.csv')}
function exportDetailedCSV(){if(!isAdmin())return notice('Chỉ QA được xuất dữ liệu');
 const rows=[['Kỳ thi','Mã nhân viên','Họ tên','Mã bài','Ngày nộp','Mã câu','Nhóm nghiệp vụ','Knowledge area','业务模块','Loại câu','Nội dung câu hỏi','Trả lời của nhân viên','Đáp án đúng (trắc nghiệm)','Kết quả trắc nghiệm','Điểm từng câu','Trạng thái chấm']];
 filteredMonthlyAttempts().forEach(a=>{let p=state.profiles.find(x=>x.id===a.user_id);
 (a.question_snapshot||[]).forEach(q=>{const stored=state.qs.find(x=>x.id===q.id)||q,t=CAT_TRANSLATIONS[q.category]||['',''],answer=a.answers?.[q.id],essay=q.type==='essay',correct=stored.correct,hasAnswer=answer!==undefined&&answer!==null&&String(answer).trim()!=='';
 const isRight=!essay&&hasAnswer&&Number(answer)===Number(correct);
 const point=essay?(a.essay_grades?.[q.id]??''):(isRight?q.points||2:0);
 rows.push([a.exam_month||monthKey(a.started_at),p?.employee_code||'',p?.name||'',a.id,fmt(a.submitted_at),q.id,q.category,...t,essay?'Tự luận':'Trắc nghiệm',q.question,essay?(answer||''):(hasAnswer?(q.options?.[answer]||''):''),essay?'':(stored.options?.[correct]||''),essay?'':isRight?'Đúng':'Sai',point,essay?(a.essay_grades?.[q.id]==null?'Chờ QA chấm':'Đã chấm'):'Tự động']);
 });});exportRows(rows,'CSKH_Chi_tiet_cau_tra_loi_'+new Date().toISOString().slice(0,10)+'.csv');}
function exportCategoriesCSV(){if(!isAdmin())return notice('Chỉ QA được xuất dữ liệu');
 const rows=[['Kỳ thi','Mã nhân viên','Họ tên','Nhóm nghiệp vụ','Knowledge area','业务模块','Số câu trắc nghiệm','Số câu đúng','Tỷ lệ đúng (%)','Số câu tự luận','Điểm tự luận đã chấm','Số câu tự luận chờ chấm','Nội dung gợi ý đào tạo']];
 filteredMonthlyAttempts().forEach(a=>{let p=state.profiles.find(x=>x.id===a.user_id);
 const cats=[...new Set((a.question_snapshot||[]).map(q=>q.category))];cats.forEach(cat=>{let qs=a.question_snapshot.filter(q=>q.category===cat),mcq=qs.filter(q=>q.type==='mcq'),essay=qs.filter(q=>q.type==='essay'),right=mcq.filter(q=>Number(a.answers?.[q.id])===Number((state.qs.find(x=>x.id===q.id)||q).correct)&&a.answers?.[q.id]!=null).length,graded=essay.filter(q=>a.essay_grades?.[q.id]!=null),t=CAT_TRANSLATIONS[cat]||['',''];
 rows.push([a.exam_month||monthKey(a.started_at),p?.employee_code||'',p?.name||'',cat,...t,mcq.length,right,mcq.length?(right/mcq.length*100).toFixed(1):'',essay.length,graded.reduce((s,q)=>s+Number(a.essay_grades[q.id]),0),essay.length-graded.length,mcq.length&&right/mcq.length<.8?'Ưu tiên ôn tập nghiệp vụ này':'Theo dõi / củng cố định kỳ']);});});exportRows(rows,'CSKH_Danh_gia_theo_nghiep_vu_'+new Date().toISOString().slice(0,10)+'.csv');}
function exportCSV(){if(!isAdmin())return notice('Chỉ QA được xuất dữ liệu');let lines=[['Kỳ thi','Mã nhân viên','Tên','Ngày nộp','Điểm trắc nghiệm / 90','Điểm tự luận / 10','Tổng điểm / 100','Trạng thái']];filteredMonthlyAttempts().forEach(a=>{let p=state.profiles.find(x=>x.id===a.user_id);lines.push([a.exam_month||monthKey(a.started_at),p?.employee_code||'',p?.name||'',fmt(a.submitted_at),a.auto_score??'',a.total_score==null?'':Object.values(a.essay_grades||{}).reduce((x,y)=>x+Number(y),0),a.total_score==null?'':attemptPct(a),a.total_score==null?'Chờ chấm':attemptPassed(a)?'Đạt':'Chưa đạt'])});exportRows(lines,'CSKH_Ket_qua_tong_hop_'+new Date().toISOString().slice(0,10)+'.csv')}
startup();

function celebrate(){if(document.querySelector('.celebrate'))return;const wrap=document.createElement('div');wrap.className='celebrate';wrap.innerHTML=`<canvas></canvas><div class="celebrate-card"><div class="emoji">🎉</div><h2>Chúc mừng ${esc(state.user?.name||'bạn')}!</h2><p>Bạn đã hoàn thành bài kiểm tra. Cảm ơn bạn đã nỗ lực hết mình ♡<br>Điểm trắc nghiệm đã sẵn sàng, phần tự luận sẽ được QA chấm sớm.</p><button class="btn">Xem kết quả ✿</button></div>`;document.body.appendChild(wrap);const cv=wrap.querySelector('canvas'),ctx=cv.getContext('2d'),dpr=window.devicePixelRatio||1,colors=['#f48fb1','#f06292','#ce93d8','#ffd1dc','#ffb74d','#fff59d','#b39ddb','#ff8a80'];let W,H,parts=[],raf,running=true,launched=0;const size=()=>{W=innerWidth;H=innerHeight;cv.width=W*dpr;cv.height=H*dpr;ctx.setTransform(dpr,0,0,dpr,0,0)};size();addEventListener('resize',size);const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;const burst=()=>{const x=W*(.15+Math.random()*.7),y=H*(.12+Math.random()*.4),c=colors[Math.random()*colors.length|0],n=reduce?24:70;for(let i=0;i<n;i++){const a=Math.PI*2*i/n,v=2+Math.random()*4.5;parts.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,life:1,c:Math.random()<.25?colors[Math.random()*colors.length|0]:c,r:1.6+Math.random()*2})}};const timer=setInterval(()=>{if(launched++>(reduce?3:14)){clearInterval(timer);return}burst();if(!reduce&&Math.random()<.5)burst()},380);burst();const tick=()=>{if(!running)return;ctx.globalCompositeOperation='destination-out';ctx.fillStyle='rgba(0,0,0,.22)';ctx.fillRect(0,0,W,H);ctx.globalCompositeOperation='lighter';parts=parts.filter(p=>p.life>0);for(const p of parts){p.vx*=.985;p.vy=p.vy*.985+.06;p.x+=p.vx;p.y+=p.vy;p.life-=.012;ctx.globalAlpha=Math.max(p.life,0);ctx.fillStyle=p.c;ctx.beginPath();ctx.arc(p.x,p.y,p.r,0,Math.PI*2);ctx.fill()}ctx.globalAlpha=1;raf=requestAnimationFrame(tick)};tick();const close=()=>{running=false;clearInterval(timer);cancelAnimationFrame(raf);removeEventListener('resize',size);wrap.remove()};wrap.querySelector('button').onclick=close;wrap.addEventListener('click',e=>{if(e.target===wrap||e.target===cv)close()});setTimeout(()=>{if(running)close()},12000)}



// Question import: QA review and explicit approval are required before changing the bank.
let pendingQuestionImport=null;
const QUESTION_IMPORT_HEADERS=['Mã câu hỏi','Nhóm nghiệp vụ','Knowledge area','业务模块','Loại câu hỏi','Nội dung câu hỏi','Đáp án A','Đáp án B','Đáp án C','Đáp án D','Đáp án đúng','Giải thích / Tiêu chí chấm','Điểm tối đa'];
function downloadQuestionTemplate(){
 if(!isAdmin())return notice('Chỉ QA được xuất file mẫu');
 const rows=[QUESTION_IMPORT_HEADERS,['Q051','Giao tiếp & xoa dịu','','','Trắc nghiệm','Ví dụ: Khách không hài lòng, cách xử lý phù hợp?','Lắng nghe và ghi nhận','Tranh cãi với khách','Bỏ qua tin nhắn','Đóng chat','A','Ghi nhận phản hồi, không cam kết ngoài quy trình',2],['Q052','QA & quy trình','','','Tự luận','Ví dụ: Viết phản hồi khi khách phản ánh dịch vụ chậm','','','','','','Tiêu chí: đồng cảm, xác minh, theo dõi',2]];
 exportRows(rows,'CSKH_Mau_nhap_ngan_hang_cau_hoi.csv');
}
function parseQuestionCSV(str){
 str=str.replace(/^\uFEFF/,'');let rows=[],row=[],field='',quoted=false;
 for(let i=0;i<str.length;i++){let ch=str[i];if(quoted){if(ch==='"'&&str[i+1]==='"'){field+='"';i++}else if(ch==='"')quoted=false;else field+=ch}
 else if(ch==='"'){if(field.trim()!=='')throw Error('Định dạng dấu nháy không hợp lệ');quoted=true}
 else if(ch===','){row.push(field);field=''}else if(ch==='\n'||ch==='\r'){if(ch==='\r'&&str[i+1]==='\n')i++;row.push(field);if(row.some(c=>c.trim()))rows.push(row);row=[];field=''}else field+=ch;
 }if(quoted)throw Error('File CSV có dấu nháy kép chưa đóng');row.push(field);if(row.some(c=>c.trim()))rows.push(row);return rows;
}
function normalizeImportType(v){v=String(v||'').trim().toLowerCase();return v==='trắc nghiệm'||v==='mcq'?'mcq':v==='tự luận'||v==='essay'?'essay':''}
function mapImportedQuestions(rows){
 if(!rows.length)throw Error('File không có dữ liệu');
 const hdr=rows[0].map(x=>String(x||'').replace(/^\uFEFF/,'').trim());
 const index=QUESTION_IMPORT_HEADERS.map(h=>hdr.indexOf(h));
 const required=[0,1,4,5,10,11,12];if(required.some(j=>index[j]===-1))throw Error('Thiếu cột bắt buộc. Hãy dùng file mẫu hoặc file Xuất ngân hàng câu hỏi.');
 let errors=[],questions=[],seen=new Set();
 rows.slice(1).forEach((r,i)=>{
  const get=j=>index[j]<0?'':String(r[index[j]]??'').trim();
  if(!r.some(v=>String(v||'').trim()))return;
  const id=get(0),category=get(1),type=normalizeImportType(get(4)),question=get(5),options=[get(6),get(7),get(8),get(9)],correct=get(10).toUpperCase(),guide=get(11),points=Number(get(12)||2),bad=[];
  if(!/^[A-Za-z0-9_-]{1,64}$/.test(id))bad.push('mã câu không hợp lệ');
  if(seen.has(id))bad.push('trùng mã câu trong file');seen.add(id);
  if(!CATS.includes(category))bad.push('nhóm nghiệp vụ không nằm trong 9 nhóm');
  if(!type)bad.push('loại câu không hợp lệ');if(!question)bad.push('thiếu nội dung');
  if(points!==2)bad.push('điểm phải bằng 2 để giữ thang điểm 100');
  if(type==='mcq'&&(options.some(x=>!x)||!['A','B','C','D'].includes(correct)))bad.push('cần đủ 4 phương án và đáp án A–D');
  if(type==='essay'&&correct)bad.push('câu tự luận không được có đáp án A–D');
  if(bad.length)errors.push('Dòng '+(i+2)+': '+bad.join(', '));
  else questions.push({id,category,type,question,options:type==='mcq'?options:null,correct:type==='mcq'?'ABCD'.indexOf(correct):null,explanation:type==='mcq'?guide:null,guide:type==='essay'?guide:null,points:2});
 });
 if(!questions.length&&!errors.length)errors.push('Không có câu hỏi nào');
 if(rows.length===51&&!errors.length){const mcq=questions.filter(x=>x.type==='mcq').length;if(mcq!==45)errors.push('Bộ đề 50 câu cần 45 trắc nghiệm và 5 tự luận');}
 return {questions,errors};
}
async function prepareQuestionImport(file){
 pendingQuestionImport=null;if(!isAdmin())return notice('Chỉ QA được nhập câu hỏi');if(!file)return;
 const el=$('#importPreview');if(file.size>4*1024*1024){el.innerHTML='<div class="notice error">File vượt quá 4 MB.</div>';return}
 try{
 let rows;if(/\.csv$/i.test(file.name))rows=parseQuestionCSV(await file.text());
 else if(/\.(xlsx|xls)$/i.test(file.name)){
  if(!window.XLSX)throw Error('Chưa tải được thư viện đọc Excel. Hãy lưu Excel thành CSV UTF-8 rồi nhập lại.');
  const wb=XLSX.read(await file.arrayBuffer(),{type:'array'});rows=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,defval:'',raw:false});
 }else throw Error('Chỉ hỗ trợ CSV, XLSX hoặc XLS');
 const {questions,errors}=mapImportedQuestions(rows),old=new Map(state.qs.map(q=>[q.id,q]));
 const changed=questions.filter(q=>old.has(q.id)&&JSON.stringify(({sort_order,...a})=>a)(q)!=='__never__');
 const additions=questions.filter(q=>!old.has(q.id));
 const modified=questions.filter(q=>old.has(q.id)&&['category','type','question','options','correct','explanation','guide','points'].some(k=>JSON.stringify(q[k]??null)!==JSON.stringify(old.get(q.id)[k]??null)));
 pendingQuestionImport=errors.length?null:questions;
 el.innerHTML=`<div class="import-box"><h3>Kiểm tra file: ${esc(file.name)}</h3><div class="import-stats"><span>${questions.length} câu hợp lệ</span><span>${additions.length} câu mới</span><span>${modified.length} câu cập nhật</span><span>${errors.length} lỗi</span></div>${errors.length?`<div class="notice error">${errors.slice(0,15).map(esc).join('<br>')}${errors.length>15?'…':''}</div>`:`<div class="notice">File hợp lệ. Các câu hiện có khác ID sẽ được giữ lại, câu cùng ID được cập nhật. KHÔNG thay đổi dữ liệu bài thi đã nộp.</div><div class="scroll" style="max-height:240px"><table><tr><th>Mã</th><th>Thay đổi</th><th>Nội dung</th></tr>${[...additions.map(q=>[q,'Thêm mới']),...modified.map(q=>[q,'Cập nhật'])].slice(0,20).map(([q,kind])=>`<tr><td>${esc(q.id)}</td><td>${kind}</td><td>${esc(q.question).slice(0,95)}</td></tr>`).join('')}</table></div>`}<div class="toolbar" style="margin-top:12px"><button class="btn" onclick="confirmQuestionImport()" ${errors.length?'disabled':''}>Xác nhận cập nhật</button><button class="ghost" onclick="cancelQuestionImport()">Hủy</button></div></div>`;
 }catch(e){el.innerHTML='<div class="notice error">Không đọc được file: '+esc(e.message)+'</div>'}
 finally{const input=$('#questionImportFile');if(input)input.value=''}
}
function cancelQuestionImport(){pendingQuestionImport=null;let el=$('#importPreview');if(el)el.innerHTML=''}
async function confirmQuestionImport(){
 if(!isAdmin()||!pendingQuestionImport?.length)return notice('Chưa có file hợp lệ');
 const questions=pendingQuestionImport,old=state.qs.slice(),oldIds=new Map(old.map((q,i)=>[q.id,i]));
 if(!confirm(`Cập nhật ${questions.length} câu hỏi vào ${state.mode==='cloud'?'Supabase':'Demo trên máy'}? Hãy xuất CSV sao lưu trước khi tiếp tục.`))return;
 try{
  if(state.client){
   const payload=questions.map((q,i)=>({...q,sort_order:oldIds.has(q.id)?oldIds.get(q.id)+1:old.length+1+i}));
   // Batch upsert, but no claimed transaction across batches.
   for(let i=0;i<payload.length;i+=50){const {error}=await state.client.from('questions').upsert(payload.slice(i,i+50),{onConflict:'id'});if(error)throw error}
   await refreshCloud();
  }else{for(let q of questions){const idx=state.qs.findIndex(x=>x.id===q.id);if(idx<0)state.qs.push(q);else state.qs[idx]=q}saveLocal()}
  pendingQuestionImport=null;notice('Đã nhập câu hỏi thành công');render();
 }catch(e){notice('Nhập chưa hoàn tất: '+e.message+' — hãy đồng bộ và kiểm tra lại, không nhập lặp khi chưa kiểm tra')}
}


// === V4: monthly exam plans, publish workflow & reporting ===
function availableMonths(){return [...new Set(state.attempts.map(a=>String(a.exam_month||monthKey(a.started_at)).slice(0,7)))].sort().reverse()}
function filteredMonthlyAttempts(){return state.attempts.filter(a=>a.status==='submitted'&&(state.reportMonth==='all'||String(a.exam_month||monthKey(a.started_at)).slice(0,7)===state.reportMonth))}
function setReportMonth(v){state.reportMonth=v;render()}
function monthPicker(){return `<label style="margin:0">Kỳ thi <select onchange="setReportMonth(this.value)"><option value="all">Tất cả các tháng</option>${availableMonths().map(m=>`<option value="${m}" ${state.reportMonth===m?'selected':''}>${m}</option>`).join('')}</select></label>`}
function monthlyComparison(){let months=availableMonths();if(!months.length)return '<p class="muted small">Chưa có bài thi đã nộp. Thống kê sẽ hiển thị sau kỳ đầu tiên.</p>';return `<div class="scroll"><table><tr><th>Tháng</th><th>Bài nộp</th><th>Đã chấm</th><th>Điểm TB</th><th>Tỷ lệ đạt</th></tr>${months.map(m=>{let arr=state.attempts.filter(a=>a.status==='submitted'&&String(a.exam_month||monthKey(a.started_at)).slice(0,7)===m),graded=arr.filter(a=>a.total_score!=null);return `<tr><td>${m}</td><td>${arr.length}</td><td>${graded.length}</td><td>${graded.length?(graded.reduce((s,a)=>s+Number(a.total_score),0)/graded.length).toFixed(1):'—'}</td><td>${graded.length?pct(100*graded.filter(a=>attemptPassed(a)).length/graded.length):'—'}</td></tr>`}).join('')}</table></div>`}
function nextMonth(){let d=new Date();return new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1)).toISOString().slice(0,7)}
async function loadQuestionPools(){
 if(!state.client||!isAdmin())return;
 const {data,error}=await state.client.from('qa_exam_question_pools').select('exam_month,title,question_ids');
 if(error){qaPoolsReady=false;return}
 qaQuestionPools=new Map((data||[]).map(p=>[String(p.exam_month).slice(0,7),p]));
 qaPoolsReady=true;
}
function examPoolSelection(){
 const ids=state.selectedExamIds.length?state.selectedExamIds:latestQuestionSelection();
 return ids.filter(id=>state.qs.some(q=>q.id===id&&!archivedQ.has(id)));
}
function examPoolCounts(ids){
 const qs=ids.map(id=>state.qs.find(q=>q.id===id)).filter(Boolean);
 return {mcq:qs.filter(q=>q.type==='mcq').length,essay:qs.filter(q=>q.type==='essay').length};
}
function takeFiftyForExam(ids){
 const unique=[...new Set(ids)];
 const qs=unique.map(id=>state.qs.find(q=>q.id===id)).filter(q=>q&&!archivedQ.has(q.id));
 const mcq=qs.filter(q=>q.type==='mcq').slice(0,45);
 const essay=qs.filter(q=>q.type==='essay').slice(0,5);
 return mcq.length===45&&essay.length===5?[...mcq,...essay].map(q=>q.id):[];
}
async function backendSupportsLongExam(count){
 if(count<=50||!state.client)return true;
 const {data,error}=await state.client.rpc('cskh_supported_exam_size');
 return !error&&Number(data)>=count;
}
async function saveExamQuestionPool(ids,month,title){
 if(!state.client){
  qaQuestionPools.set(month,{exam_month:month+'-01',title,question_ids:ids});
  store('qaQuestionPools',[...qaQuestionPools]);
  return;
 }
 if(!qaPoolsReady)throw Error('Chưa kích hoạt bảng lưu ngân hàng đề trong Supabase. Cần chạy file qa_exam_question_pools.sql.');
 const {error}=await state.client.from('qa_exam_question_pools').upsert({exam_month:month+'-01',title,question_ids:ids,updated_at:new Date().toISOString()},{onConflict:'exam_month'});
 if(error)throw error;
 qaQuestionPools.set(month,{exam_month:month+'-01',title,question_ids:ids});
}
function loadQuestionPoolForMonth(){
 const month=$('#planMonth')?.value;
 if(!month)return;
 const row=qaQuestionPools.get(month);
 const fallback=state.examSets.find(x=>String(x.exam_month).slice(0,7)===month);
 state.selectedExamIds=row?.question_ids||fallback?.question_ids||latestQuestionSelection();
 if(row?.title)$('#planName').value=row.title;
 const wasOpen=document.querySelector('#examAdvanced')?.open;
 const container=document.querySelector('.exam-question-list');
 if(container){
  container.querySelectorAll('.exam-choice').forEach(input=>{input.checked=state.selectedExamIds.includes(input.value)});
  setExamChoices();
 }
 if(wasOpen)document.querySelector('#examAdvanced')?.setAttribute('open','');
}

function renderExamSets(){
 if(!isAdmin())return '<p>Chỉ QA có quyền quản lý bộ đề.</p>';
 const sets=(state.examSets||[]).filter(x=>!archivedE.has(String(x.id)));
 const archivedSets=(state.examSets||[]).filter(x=>archivedE.has(String(x.id)));
 const chosen=state.selectedExamIds.length?state.selectedExamIds:(qaQuestionPools.get(nextMonth())?.question_ids||latestQuestionSelection());
 const counts=examPoolCounts(chosen);
 const published=sets.filter(s=>s.status==='published');
 return `<div class="panel">
 <h2>Quản lý bộ đề · Đơn giản hơn</h2>
 <p class="muted small"><b>Thi tự do:</b> Nếu hệ thống đang sử dụng chế độ thi tự do, QA không phải công bố bộ đề mỗi tháng. Câu hỏi trong Ngân hàng được quản lý riêng; công bố chỉ dùng khi muốn chốt một bộ đề cố định theo tháng.</p>
 <div class="formgrid"><div><label>Tháng áp dụng</label><input type="month" id="planMonth" value="${nextMonth()}" onchange="loadQuestionPoolForMonth()"></div><div><label>Tên bộ đề</label><input id="planName" value="Bài kiểm tra CSKH định kỳ" maxlength="120"></div></div>
 <div class="toolbar" style="margin:16px 0">
 <button class="btn" onclick="quickPublishExamPlan()">✓ Tạo & công bố bộ đề (1 bước)</button>
 <button class="ghost" onclick="setPage('bank')">Quản lý câu hỏi</button>
 </div>
 <p class="muted small">Có thể chọn và công bố toàn bộ số câu cho một lượt thi (ví dụ 84 câu). Đề dài hơn 50 câu cần cập nhật cả quy tắc phát đề và chấm điểm trong Supabase; điểm được chuẩn hóa theo tỷ lệ đúng và phần QA chấm.</p>
 <details id="examAdvanced"><summary style="cursor:pointer;font-weight:700;padding:12px 0">Tùy chọn nâng cao: chọn câu / lưu bản nháp</summary>
 <div class="toolbar" style="margin:14px 0"><button class="ghost" onclick="selectInitialExamSet()">Chọn tự động 45 trắc nghiệm + 5 tự luận</button><button class="btn" onclick="saveExamPlan()">Lưu danh sách đã chọn</button></div>
 <div class="notice">Đã chọn: <b id="selectedSummary">${chosen.length}</b> câu (<b id="selectedMcq">${counts.mcq}</b> trắc nghiệm, <b id="selectedEssay">${counts.essay}</b> tự luận). Có thể chọn trên 50 câu; toàn bộ các câu được chọn sẽ thuộc bộ đề, không tự cắt xuống 50.</div>
 <div class="exam-question-list">${state.qs.filter(q=>!archivedQ.has(q.id)).map(q=>`<div class="exam-q" style="display:block;padding:12px 14px"><div class="flex wrap" style="align-items:flex-start;gap:10px"><label style="display:flex;align-items:flex-start;gap:10px;flex:1;min-width:220px;margin:0;cursor:pointer"><input type="checkbox" class="exam-choice" value="${esc(q.id)}" ${chosen.includes(q.id)?'checked':''} onchange="setExamChoices()" style="width:auto;margin-top:4px"><span style="white-space:normal"><b>${esc(q.id)}</b> · ${q.type==='mcq'?'Trắc nghiệm':'Tự luận'} · ${esc(q.category)}<br>${esc(q.question)}</span></label><button class="ghost" type="button" onclick="toggleExamQuestionDetail(decodeURIComponent('${encodeURIComponent(q.id)}'))">Xem chi tiết</button><button class="ghost" type="button" onclick="editExamQuestion(decodeURIComponent('${encodeURIComponent(q.id)}'))">Sửa tại đây</button></div><div id="examDetail-${esc(q.id)}" class="exam-inline-detail" style="display:none;margin-top:12px"></div></div>`).join('')}</div>
 </details>
 </div>
 <div class="panel"><h2>Các bộ đề đã lưu</h2>
 ${published.length?'<p class="muted small">Bộ đề đã công bố được giữ nguyên để bảo toàn các lượt thi cũ.</p>':''}
 <div class="scroll"><table><tr><th>Tháng</th><th>Tên</th><th>Số câu</th><th>Trạng thái</th><th>Thao tác</th></tr>${sets.map(x=>`<tr><td>${esc(String(x.exam_month).slice(0,7))}</td><td>${esc(x.title)}</td><td>${Array.isArray(x.question_ids)?x.question_ids.length:'—'}</td><td><span class="tag ${x.status==='published'?'green':'orange'}">${x.status==='published'?'Đã công bố':'Bản nháp'}</span></td><td>${x.status==='draft'?`<button class="ghost" onclick="loadExamPlan('${x.id}')">Chỉnh bản nháp</button> <button class="btn" onclick="syncMonthlyPoolIntoDraft('${x.id}')">Đồng bộ câu vào đề</button> <button class="ghost" onclick="renameDraftExamMonth('${x.id}')">Đổi tháng</button> <button class="ghost" onclick="copyExamQuestionsToMonth('${x.id}')">Chép câu sang tháng khác</button> <button class="btn" onclick="publishExamPlan('${x.id}')">Công bố</button> <button class="ghost danger" onclick="archiveExamSet('${x.id}')">Lưu trữ</button>`:`<button class="ghost danger" onclick="archiveExamSet('${x.id}')">Lưu trữ</button>`}</td></tr>`).join('')}</table></div><details style="margin-top:16px"><summary>Bộ đề đã lưu trữ (${archivedSets.length})</summary>${archivedSets.map(x=>`<div class="toolbar" style="padding:8px"><span>${esc(String(x.exam_month).slice(0,7))} — ${esc(x.title)}</span><button class="ghost" onclick="restoreExamSet('${x.id}')">Khôi phục</button></div>`).join('')}</details></div>`;
}
function monthlyAttemptExists(month){
 return (state.attempts||[]).some(a=>String(a.exam_month||a.started_at||'').slice(0,7)===month);
}
async function syncMonthlyPoolIntoDraft(id){
 if(!isAdmin())return notice('Chỉ QA được đồng bộ bộ đề');
 const x=state.examSets.find(e=>e.id===id);
 if(!x||x.status!=='draft')return notice('Chỉ đồng bộ được bộ đề nháp.');
 const month=String(x.exam_month).slice(0,7);
 const pool=qaQuestionPools.get(month);
 const ids=Array.isArray(pool?.question_ids)?[...new Set(pool.question_ids)]:[];
 if(!ids.length)return notice('Tháng '+month+' chưa có danh sách câu hỏi đã lưu.');
 if(ids.length!==pool.question_ids.length)return notice('Ngân hàng có mã câu hỏi bị trùng, cần rà soát.');
 if(ids.some(key=>archivedQ.has(key)||!state.qs.some(q=>q.id===key)))return notice('Ngân hàng có câu đã ẩn hoặc không còn tồn tại. Hãy rà soát trước.');
 const mix=examPoolCounts(ids);
 if(ids.length<50||mix.mcq<45||mix.essay<5)return notice('Cần ít nhất 45 trắc nghiệm và 5 tự luận để phát đề.');
 if(!(await backendSupportsLongExam(ids.length)))return notice('Máy chủ chưa xác nhận đã nâng cấp để thi '+ids.length+' câu. Hãy chạy đầy đủ bản SQL 84 câu trước.');
 if(!confirm('Cập nhật bản nháp tháng '+month+' từ '+(x.question_ids?.length||0)+' lên '+ids.length+' câu? Các lượt thi đã bắt đầu vẫn giữ nguyên bản chụp.'))return;
 try{
  if(state.client){
   const {data,error}=await state.client.from('exam_sets').update({question_ids:ids,title:pool.title||x.title}).eq('id',id).eq('status','draft').select('id,question_ids').single();
   if(error)throw error;
   if(!data||data.question_ids.length!==ids.length)throw Error('Đồng bộ chưa được xác nhận.');
   await refreshCloud();
  }else{
   x.question_ids=ids;x.title=pool.title||x.title;saveLocal();
  }
  state.selectedExamIds=ids;
  render();
  if($('#planMonth'))$('#planMonth').value=month;
  document.querySelector('#examAdvanced')?.setAttribute('open','');
  notice('Đã đồng bộ '+ids.length+' câu vào bản nháp tháng '+month+'. Chưa tự công bố.');
 }catch(e){notice('Chưa đồng bộ được: '+(e.message||e))}
}
async function renameDraftExamMonth(id){
 if(!isAdmin())return notice('Chỉ QA được đổi tháng');
 const exam=state.examSets.find(x=>x.id===id);
 if(!exam||exam.status!=='draft')return notice('Chỉ đổi tháng được bộ đề nháp.');
 const from=String(exam.exam_month).slice(0,7);
 const to=prompt('Đổi bộ đề nháp '+from+' sang tháng nào? (YYYY-MM)',from);
 if(to===null)return;
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(to))return notice('Nhập tháng dạng YYYY-MM, ví dụ 2026-12.');
 if(to===from)return;
 if(state.examSets.some(x=>String(x.exam_month).slice(0,7)===to))return notice('Tháng '+to+' đã có bộ đề. Hãy dùng "Chép câu sang tháng khác" để giữ cả hai.');
 if(qaQuestionPools.has(from)||qaQuestionPools.has(to))return notice('Tháng gốc hoặc tháng đích đã có ngân hàng câu hỏi riêng. Dùng "Chép câu sang tháng khác" để không làm mất danh sách đã chọn.');
 if(monthlyAttemptExists(from))return notice('Tháng '+from+' đã có lượt thi. Không đổi tháng bộ đề cũ.');
 if(!confirm('Đổi bản nháp từ '+from+' sang '+to+'? Không thay đổi câu hỏi hoặc kết quả thi.'))return;
 try{
  if(state.client){
   const q=await state.client.from('attempts').select('id',{count:'exact',head:true}).eq('exam_month',from+'-01');
   if(q.error)throw q.error;
   if(q.count>0)throw Error('Tháng gốc đã có lượt thi.');
   const {data,error}=await state.client.from('exam_sets').update({exam_month:to+'-01'}).eq('id',id).eq('status','draft').select('id');
   if(error)throw error;
   if(!data?.some(x=>x.id===id))throw Error('Database từ chối đổi tháng bản nháp.');
   await refreshCloud();
  }else{
   exam.exam_month=to+'-01';saveLocal();
  }
  state.selectedExamIds=[];render();
  notice('Đã đổi bộ đề nháp '+from+' thành '+to+'.');
 }catch(e){notice('Chưa đổi được tháng: '+(e.message||e))}
}
async function copyExamQuestionsToMonth(id){
 if(!isAdmin())return notice('Chỉ QA được sao chép câu hỏi');
 const exam=state.examSets.find(x=>x.id===id);if(!exam)return notice('Không tìm thấy bộ đề');
 const from=String(exam.exam_month).slice(0,7);
 const to=prompt('Chép các câu đã chọn từ '+from+' sang tháng nào? (YYYY-MM)','2026-12');
 if(to===null)return;
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(to))return notice('Nhập tháng dạng YYYY-MM.');
 if(from===to)return notice('Hai tháng đang trùng nhau.');
 if(state.client&&!qaPoolsReady)return notice('Chưa kết nối bảng ngân hàng câu hỏi theo tháng trong Supabase.');
 // Copy the full monthly pool, rather than just the 50 issued exam questions.
 const source=qaQuestionPools.get(from);
 const fromIds=Array.isArray(source?.question_ids)?source.question_ids:(Array.isArray(exam.question_ids)?exam.question_ids:[]);
 if(!fromIds.length)return notice('Bộ đề nguồn chưa có câu hỏi.');
 const previous=qaQuestionPools.get(to);
 const toIds=Array.isArray(previous?.question_ids)?previous.question_ids:[];
 const merged=[...new Set([...toIds,...fromIds])];
 if(!confirm('Tháng '+from+' có '+fromIds.length+' câu. Tháng '+to+' đã có '+toIds.length+' câu.\n\nChép và gộp thành '+merged.length+' mã câu (không xóa câu nào)?\n\nBộ đề đã lưu và các lượt thi cũ sẽ KHÔNG thay đổi.'))return;
 try{
  const title=previous?.title||source?.title||exam.title||'Bài kiểm tra CSKH định kỳ';
  await saveExamQuestionPool(merged,to,title);
  state.selectedExamIds=merged;
  render();
  if($('#planMonth'))$('#planMonth').value=to;
  if($('#planName'))$('#planName').value=title;
  document.querySelector('#examAdvanced')?.setAttribute('open','');
  notice('Đã chép '+fromIds.length+' câu từ '+from+' sang ngân hàng '+to+'. Danh sách tháng '+to+' hiện có '+merged.length+' mã.');
 }catch(e){notice('Chưa chép được câu hỏi: '+(e.message||e))}
}
async function deleteExamPlan(id){
 if(!isAdmin())return notice('Chỉ QA được xóa bộ đề.');
 const set=state.examSets.find(s=>s.id===id);
 if(!set)return notice('Không tìm thấy bộ đề.');
 const month=String(set.exam_month).slice(0,7);
 const matching=(state.attempts||[]).filter(a=>String(a.exam_month||a.started_at||'').slice(0,7)===month);
 // Historical attempts may refer to the month and cannot be altered by deleting a set.
 if(matching.length)return notice('Tháng '+month+' đã có '+matching.length+' lượt thi. Không thể xóa bộ đề để tránh ảnh hưởng lịch sử.');
 if(!confirm('Xóa bộ đề '+month+' ('+(set.status==='published'?'đã công bố':'bản nháp')+')?\n\nChỉ xóa cấu hình bộ đề, KHÔNG xóa ngân hàng câu hỏi. Không thể hoàn tác.'))return;
 try{
  if(state.client){
   const check=await state.client.from('attempts').select('id',{count:'exact',head:true}).gte('started_at',month+'-01').lt('started_at',(()=>{const d=new Date(month+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+1);return d.toISOString()})());
   if(check.error)throw check.error;
   if(check.count>0)throw Error('Tháng này đã có bài thi. Không được xóa bộ đề cũ.');
   const deleted=await state.client.from('exam_sets').delete().eq('id',id).select('id');
   if(deleted.error)throw deleted.error;
   if(!deleted.data?.some(x=>x.id===id))throw Error('Supabase không cho phép xóa bộ đề này. Cần cập nhật quyền hoặc ràng buộc trong database.');
   await refreshCloud();
  }else{
   state.examSets=state.examSets.filter(s=>s.id!==id);
   saveLocal();
  }
  state.selectedExamIds=[];
  render();
  notice('Đã xóa bộ đề '+month+'. Câu hỏi được giữ nguyên.');
 }catch(e){notice('Chưa xóa được: '+(e.message||e))}
}
function latestQuestionSelection(){
 const latest=new Map();
 for(const q of state.qs.filter(q=>!archivedQ.has(q.id))){
  const base=String(q.id).replace(/-V\d+$/i,'');
  const ver=Number(String(q.id).match(/-V(\d+)$/i)?.[1]||1);
  if(!latest.has(base)||ver>latest.get(base).ver)latest.set(base,{q,ver});
 }
 const all=[...latest.values()].map(x=>x.q);
 return [...all.filter(q=>q.type==='mcq').slice(0,45),...all.filter(q=>q.type==='essay').slice(0,5)].map(q=>q.id);
}
async function quickPublishExamPlan(){
 if(!isAdmin())return notice('Chỉ QA được công bố');
 const month=$('#planMonth')?.value,title=$('#planName')?.value.trim();
 if(!/^\d{4}-\d{2}$/.test(month)||!title)return notice('Nhập tháng và tên bộ đề');
 const exists=state.examSets.find(x=>String(x.exam_month).slice(0,7)===month);
 if(exists?.status==='published')return notice('Tháng này đã công bố. Không ghi đè bộ đề đang sử dụng.');
 const checked=[...document.querySelectorAll('.exam-choice:checked')].map(el=>el.value);
 const ids=[...new Set(checked.length?checked:examPoolSelection())];
 const selection=[...new Set(ids)].filter(id=>state.qs.some(q=>q.id===id&&!archivedQ.has(id)));
 if(selection.length<50)return notice('Cần tối thiểu 50 câu hợp lệ để công bố.');
 const split=examPoolCounts(selection);
 if(split.mcq<45||split.essay<5)return notice('Cần tối thiểu 45 trắc nghiệm và 5 tự luận.');
 const counts=examPoolCounts(ids);
 if(!(await backendSupportsLongExam(selection.length)))return notice('Bộ đề đã chọn '+selection.length+' câu nhưng Supabase vẫn phát tối đa 50. Cần chạy bản SQL nâng cấp 84 câu trước khi công bố.');
 if(!confirm('Bạn đã chọn '+ids.length+' câu ('+counts.mcq+' trắc nghiệm, '+counts.essay+' tự luận).\n\nHệ thống sẽ đề nghị công bố TOÀN BỘ số câu đã chọn để nhân viên làm trong một lượt. Yêu cầu Supabase đã hỗ trợ đề dài hơn 50 câu.\n\nTiếp tục công bố tháng '+month+'?'))return;
 try{
  await saveExamQuestionPool(ids,month,title);
  if(state.client){
   const payload={exam_month:month+'-01',title,question_ids:selection,status:'draft'};
   const saved=await state.client.from('exam_sets').upsert(exists?{...payload,id:exists.id}:payload,{onConflict:'exam_month'}).select('id').single();
   if(saved.error)throw saved.error;
   const pub=await state.client.rpc('qa_publish_exam_set',{p_set_id:saved.data.id});
   if(pub.error)throw pub.error;
   await refreshCloud();
  }else{
   state.examSets=state.examSets.filter(x=>String(x.exam_month).slice(0,7)!==month);
   state.examSets.push({id:exists?.id||ID(),exam_month:month+'-01',title,question_ids:selection,status:'published'});
   saveLocal();
  }
  state.selectedExamIds=[];
  render();
  notice('Đã công bố '+selection.length+' câu của tháng '+month+'.');
 }catch(e){notice('Không thể công bố: '+(e.message||e))}
}
function showExamQuestionDetail(id,edit){
 const q=state.qs.find(x=>x.id===id);
 const card=document.getElementById('examDetail-'+id);
 if(!q||!card)return;
 // Keep the checkbox selection and all exam settings in place.
 document.querySelectorAll('.exam-inline-detail').forEach(el=>{if(el!==card){el.style.display='none';el.innerHTML=''}});
 card.style.display='block';
 if(edit){
  let html=bankQuestionForm(q,true);
  html=html.replace('onclick="saveQuestion(', 'onclick="saveExamQuestion(')
    .replace('onclick="cancelBankEdit()"','onclick="closeExamQuestionDetail('+JSON.stringify(id).replaceAll('"','&quot;')+')"');
  card.innerHTML=html;
  updateEditorType();
 }else{
  const answers=q.type==='mcq'?'<div style="display:grid;gap:7px;margin:10px 0">'+(q.options||[]).map((o,i)=>'<div style="padding:9px;border-radius:8px;background:'+(Number(q.correct)===i?'#e6f5ea':'#fff')+'"><b>'+('ABCD'[i]||i)+'.</b> '+esc(o)+(Number(q.correct)===i?' <b style="color:#267a44">✓ Đáp án đúng</b>':'')+'</div>').join('')+'</div><p><b>Giải thích:</b> '+esc(q.explanation||'Chưa có')+'</p>':'<p><b>Hướng dẫn chấm:</b> '+esc(q.guide||'Chưa có')+'</p>';
  card.innerHTML='<div class="panel" style="margin:0"><h3>'+esc(q.id)+' — '+esc(q.question)+'</h3>'+answers+'<div class="toolbar"><button class="btn" type="button" id="editExamNow">Sửa câu hỏi</button><button class="ghost" type="button" id="closeExamNow">Thu gọn</button></div></div>';
  card.querySelector('#editExamNow').onclick=()=>editExamQuestion(id);
  card.querySelector('#closeExamNow').onclick=()=>closeExamQuestionDetail(id);
 }
}
function toggleExamQuestionDetail(id){
 const card=document.getElementById('examDetail-'+id);if(!card)return;
 if(card.style.display!=='none'){closeExamQuestionDetail(id);return}
 showExamQuestionDetail(id,false);
}
function editExamQuestion(id){showExamQuestionDetail(id,true)}
function closeExamQuestionDetail(id){
 const card=document.getElementById('examDetail-'+id);if(card){card.innerHTML='';card.style.display='none'}
}
async function saveExamQuestion(id,exists){
 if(!isAdmin())return notice('Chỉ QA được chỉnh sửa');
 const editor=document.querySelector('#questionEditor');if(!editor)return;
 const btn=editor.querySelector('button.btn');if(btn?.disabled)return;
 const type=$('#qtype').value,question=$('#qtext').value.trim();
 const options=[0,1,2,3].map(i=>document.querySelector('#qoption'+i)?.value.trim()||'');
 if(!question||(type==='mcq'&&options.some(x=>!x)))return notice('Cần nội dung câu hỏi và đủ 4 đáp án');
 const payload={id,category:$('#qcat').value,type,question,options:type==='mcq'?options:null,correct:type==='mcq'?Number($('#qcorrect').value):null,explanation:type==='mcq'?$('#qguide').value:null,guide:type==='essay'?$('#qguide').value:null,points:2};
 const month=$('#planMonth')?.value,title=$('#planName')?.value,advanced=document.querySelector('#examAdvanced')?.open;
 const selection=[...document.querySelectorAll('.exam-choice:checked')].map(el=>el.value);
 try{
  if(btn){btn.disabled=true;btn.textContent='Đang lưu...'}
  if(state.client){
   // Edit the existing question ID. Historical attempts retain their own snapshots.
   const {error}=await state.client.from('questions').upsert({...payload,sort_order:exists?state.qs.findIndex(x=>x.id===id)+1:state.qs.length+1});
   if(error)throw error;
   await refreshCloud();
  }else{
   const index=state.qs.findIndex(x=>x.id===id);if(index<0)throw Error('Không tìm thấy câu hỏi');
   state.qs[index]=payload;saveLocal();
  }
  state.selectedExamIds=selection;
  render();
  if($('#planMonth'))$('#planMonth').value=month;
  if($('#planName'))$('#planName').value=title;
  if(advanced)document.querySelector('#examAdvanced')?.setAttribute('open','');
  showExamQuestionDetail(id,false);
  notice('Đã lưu câu '+id+' ngay trong bộ đề.');
 }catch(e){
  notice('Chưa lưu được: '+(e.message||e));
  if(btn){btn.disabled=false;btn.textContent='Lưu câu hỏi'}
 }
}
function setExamChoices(){state.selectedExamIds=[...document.querySelectorAll('.exam-choice:checked')].map(x=>x.value);const el=$('#selectedSummary');if(el)el.textContent=state.selectedExamIds.length;const counts=examPoolCounts(state.selectedExamIds);if($('#selectedMcq'))$('#selectedMcq').textContent=counts.mcq;if($('#selectedEssay'))$('#selectedEssay').textContent=counts.essay}
function selectInitialExamSet(){state.selectedExamIds=latestQuestionSelection();render();document.querySelector('#examAdvanced')?.setAttribute('open','')}
function loadExamPlan(id){let x=state.examSets.find(a=>a.id===id);if(!x||x.status!=='draft')return;state.selectedExamIds=x.question_ids;render();$('#planMonth').value=String(x.exam_month).slice(0,7);$('#planName').value=x.title;document.querySelector('#examAdvanced')?.setAttribute('open','')}
async function saveExamPlan(){
 if(!isAdmin())return;
 setExamChoices();
 const ids=[...new Set(state.selectedExamIds)],month=$('#planMonth').value,title=$('#planName').value.trim();
 if(!/^\d{4}-\d{2}$/.test(month)||!title)return notice('Nhập tháng và tên bộ đề.');
 if(ids.some(id=>!state.qs.some(q=>q.id===id&&!archivedQ.has(id))))return notice('Danh sách có câu hỏi không hợp lệ hoặc đã ẩn.');
 const sample=ids.filter(id=>state.qs.some(q=>q.id===id&&!archivedQ.has(id)));
 const mix=examPoolCounts(sample);
 if(sample.length<50||mix.mcq<45||mix.essay<5)return notice('Cần ít nhất 45 trắc nghiệm và 5 tự luận (tổng tối thiểu 50 câu).');
 try{
  await saveExamQuestionPool(ids,month,title);
  // Existing published sets are not modified; the larger selection lives in QA's monthly pool.
  const exists=state.examSets.find(x=>String(x.exam_month).slice(0,7)===month);
  const canPublish=await backendSupportsLongExam(sample.length);
  if(canPublish&&(!exists||exists.status!=='published')){
   const payload={exam_month:month+'-01',title,question_ids:sample,status:'draft'};
   if(state.client){
    const {error}=await state.client.from('exam_sets').upsert(exists?{...payload,id:exists.id}:payload,{onConflict:'exam_month'});
    if(error)throw error;
    await refreshCloud();
   }else{
    state.examSets=state.examSets.filter(x=>String(x.exam_month).slice(0,7)!==month);
    state.examSets.push({...payload,id:exists?.id||ID()});saveLocal();
   }
  }
  state.selectedExamIds=ids;
  render();
  if($('#planMonth'))$('#planMonth').value=month;
  if($('#planName'))$('#planName').value=title;
  document.querySelector('#examAdvanced')?.setAttribute('open','');
  notice('Đã lưu '+ids.length+' câu vào ngân hàng tháng.'+(sample.length>50&&!await backendSupportsLongExam(sample.length)?' Chưa công bố: cần cập nhật hàm phát đề Supabase.':''));
 }catch(e){notice('Chưa lưu được: '+(e.message||e))}
}
async function publishExamPlan(id){let x=state.examSets.find(e=>e.id===id);if(!x||!confirm(`Công bố bộ đề tháng ${String(x.exam_month).slice(0,7)}? Sau khi công bố không thể chỉnh sửa bộ đề.`))return;try{if(state.client){let r=await state.client.rpc('qa_publish_exam_set',{p_set_id:id});if(r.error)throw r.error;await refreshCloud()}else{x.status='published';saveLocal()}notice('Đã công bố bộ đề');render()}catch(e){notice('Không thể công bố: '+e.message)}}
