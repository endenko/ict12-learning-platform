const {radarRows}=require('../lib/radar');
const crypto=require('crypto'),{db,hash,password,verify,clean}=require('../lib/db'),E=require('../lib/engine'),lessons=require('../lib/lessons.json'),F=require('../lib/features'),{workbook}=require('../lib/xlsx'),C=require('../lib/curriculum'),legacyExams=require('../lib/legacy-exams-v2.json'),P=require('../lib/portal'),L=require('../lib/learn'),R=require('../lib/report'),AI=require('../lib/ai');
const G=require('../lib/grade-course');
const err=(msg,status=400)=>{const e=Error(msg);e.status=status;throw e};
const publicUser=u=>({id:u.id,username:u.username,name:u.name,className:u.className,role:u.role,locked:u.locked,rankAlias:F.pseudonym(u.id)});
const selfUser=u=>({...publicUser(u),profile:u.role==='student'?u.profile:undefined});
const avatarChoices=new Set(['initials','orbit','code','spark','pixel','wave','leaf']);
function profileInput(data){
 const {displayName,avatar,photo}=data;
 if(typeof displayName!=='string'||displayName.trim().length>32||/[\u0000-\u001f\u007f]/.test(displayName)||!avatarChoices.has(avatar))err('Tên hiển thị tối đa 32 ký tự và cần chọn một biểu tượng hợp lệ.');
 if(typeof photo!=='string'||photo.length>32000)err('Ảnh đại diện vượt dung lượng cho phép.');
 if(photo){
  if(!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(photo))err('Ảnh đại diện cần ở định dạng JPEG.');
  const encoded=photo.slice(23),image=Buffer.from(encoded,'base64');
  if(image.length<4||image.toString('base64')!==encoded||image[0]!==255||image[1]!==216||image.at(-2)!==255||image.at(-1)!==217)err('Không đọc được ảnh đại diện.');
 }
 return {displayName:displayName.trim(),avatar,photo};
}
const meta=e=>({id:e.id,grade:e.grade||(!e.ownerId?12:undefined),title:e.title,kind:e.kind,topics:e.topics,mcq:e.mcq.length,tf:e.tf.length,minutes:Math.ceil((e.mcq.length+4*e.tf.length)*40/60),open:e.open,attemptLimit:e.attemptLimit,showAnswers:e.showAnswers,maxViolations:e.maxViolations,semester:e.semester,scopeLessons:e.scopeLessons,mappingRecommended:e.mappingRecommended,variant:e.variant||1,lessonId:e.kind==='lesson'?e.mcq[0]?.lesson:undefined,termKey:e.termKey||(/^(midterm|final)-[12]$/.test(e.id)?e.id:undefined),custom:!!e.custom,description:e.description});
async function curriculum(){return C.resolve((await preferences()).curriculum)}
async function settings(){const custom=await db('list','exams'),c=await curriculum();const imported=custom.filter(x=>x.custom&&!x.deleted&&/^gv-/.test(x.id)&&Array.isArray(x.mcq)).map(x=>C.apply({seconds:40,...clean(x)},c));return [...E.exams.map(e=>C.apply({...e,...clean(custom.find(x=>x.id===e.id)||{})},c)),...G.gradeExams.map(e=>({...e,...clean(custom.find(x=>x.id===e.id)||{}),grade:e.grade})),...imported]}
const M=require('../lib/mix');
async function save(coll,x){return db('put',coll,x.id,x,x._version??null)}
function summary(a){return{id:a.id,examId:a.examId,userId:a.userId,name:a.name,className:a.className,startedAt:a.startedAt,finishedAt:a.finishedAt,status:a.status,score:a.result?.score,raw:a.result?.raw,max:a.result?.max,violations:a.violationCount,reason:a.reason,practice:!!a.practice,title:a.customExam?.title||legacyExams.find(e=>e.id===a.examId)?.title,practiceInfo:a.practice?{id:a.examId,title:a.customExam.title,mcq:a.customExam.mcq.length,tf:a.customExam.tf.length,topics:a.customExam.topics,maxViolations:a.maxViolations}:undefined,assignmentId:a.assignmentId,assignmentClose:a.assignmentClose,duration:a.finishedAt?Math.round((Date.parse(a.finishedAt)-Date.parse(a.startedAt))/1000):null}}
async function reconcile(a,retries=0){
 if(!a.customExam&&['active','closed'].includes(a.status)){const legacy=legacyExams.find(e=>e.id===a.examId);if(legacy)a={...a,customExam:legacy,contentSnapshotVersion:2}}
 if(a.status!=='active')return a;
 try{let reason=null;if(a.assignmentId){const [member,assignment]=await Promise.all([db('get','users',a.userId),db('get','assignments',a.assignmentId)]);if(!member||member.locked||member.className!==a.className)reason='Tài khoản/lớp nhận bài đã thay đổi — bài đóng, đáp án đã gửi được giữ lại.';else if(!assignment||assignment.disabled)reason='Bài giao đã bị hủy. Đáp án đã gửi được giữ lại, không nhận điểm.';}
 if(!reason&&a.assignmentClose&&Date.now()>=a.assignmentClose)reason='Quá hạn bài giao — chưa nộp hợp lệ trước hạn; giữ đáp án đã gửi, không nhận điểm.';
 if(reason){a.status='closed';a.finishedAt=new Date().toISOString();a.reason=reason;return await save('attempts',a)}
 const before=a.index;E.expire(a);return before!==a.index?await save('attempts',a):a;
 }catch(e){if(retries<2&&(e.conflict||e.status===403&&a.assignmentId)){const fresh=await db('get','attempts',a.id);if(fresh)return reconcile(fresh,retries+1)}throw e}
}
async function hasActive(userId){const rows=await db('list','attempts',userId);for(const a of rows)if((await reconcile(a)).status==='active')return true;return false}
async function throttle(res,id,limit,windowMs){const r=await db('throttle','rate',hash(id),{limit,windowMs});if(!r.allowed){res.setHeader('Retry-After',String(r.retryAfter));err('Thao tác quá nhanh. Vui lòng chờ '+r.retryAfter+' giây rồi thử lại.',429)}}
function revealRule(a,all,assignments){if(a.assignmentId){const as=assignments.find(x=>x.id===a.assignmentId);if(as&&as.showAnswers){if(as.showAnswers==='never')return false;if(as.showAnswers==='after_close')return Date.now()>=as.closesAt;return true}}return a.practice?a.customExam.origins.every(id=>all.find(e=>e.id===id)?.showAnswers):!!all.find(e=>e.id===a.examId)?.showAnswers}
async function answersAllowed(a,user){if(user.role==='admin'||user.role==='teacher')return true;if(await hasActive(user.id))return false;const all=await settings();return revealRule(a,all,a.assignmentId?[await db('get','assignments',a.assignmentId)].filter(Boolean):[])}
async function view(a,user){a=await reconcile(a);if(a.status==='active')return{attempt:summary(a),step:E.current(a)};if(a.status==='closed')return{attempt:summary(a),closed:true,draft:user.role!=='student'?{answers:E.grade(a).answers,notice:'Bản nháp để kiểm tra, KHÔNG phải bài nộp hợp lệ và không có điểm được công nhận.'}:undefined};const allowed=await answersAllowed(a,user);return{attempt:summary(a),result:{raw:a.result.raw,max:a.result.max,score:a.result.score,answers:allowed?a.result.answers:[],answersHidden:!allowed,answersHiddenReason:!allowed?'Lời giải đang bị ẩn theo thiết lập giáo viên hoặc vì bạn còn bài đang làm.':''}}}
const preferences=async()=>await db('get','preferences','site')||{id:'site',leaderboard:false};
async function assignmentsFor(u){
 if(u.role!=='student'||!u.className)return [];
 return (await db('list_in','assignments','className',{values:[u.className]})).filter(a=>!a.disabled).map(clean);
}
function selectRows(all,data){const includeTests=data.includeTests===true||/^TEST/i.test(data.className||'')||/^test[_.-]/i.test(data.userId||'');return all.filter(a=>(includeTests||!(/^TEST/i.test(a.className||'')||/^test[_.-]/i.test(a.userId||'')))&&(!data.userId||a.userId===data.userId)&&(!data.examId||a.examId===data.examId)&&(!data.className||a.className===data.className))}
async function touch(u,where){try{const id='p:'+u.id,p=await db('get','presence',id);if(p&&Date.now()-p.lastSeen<45000&&p.where===where)return;await db('put','presence',id,{id,userId:u.id,role:u.role,lastSeen:Date.now(),where},p?._version??null)}catch{}}
async function auth(req){const cookie=req.headers.cookie||'',token=cookie.match(/(?:^|;\s*)ict12=([^;]+)/)?.[1];if(!token||!/[a-f0-9]{64}/.test(token)||token.length!==64)err('Vui lòng đăng nhập.',401);const s=await db('get','sessions',hash(token));if(!s||s.revoked||!Number.isFinite(s.expires)||s.expires<=Date.now())err('Phiên đăng nhập đã hết hạn.',401);const u=await db('get','users',s.userId);if(!u||u.locked||!['admin','student','teacher'].includes(u.role)||u.sessionVersion!==s.sessionVersion)err('Tài khoản bị khóa hoặc phiên đã hết hiệu lực.',401);return{u,s};}
async function handler(req,res){res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('X-Content-Type-Options','nosniff');let body=req.body;
 try{
 if(req.method!=='POST')err('Chỉ chấp nhận POST.',405);
 if(req.headers['sec-fetch-site']==='cross-site'||(req.headers.origin&&req.headers.host&&new URL(req.headers.origin).origin!==`${process.env.LOCAL_DEV?'http':'https'}://${req.headers.host}`))err('Nguồn yêu cầu không hợp lệ.',403);
 if(!String(req.headers['content-type']||'').toLowerCase().startsWith('application/json'))err('Yêu cầu cần định dạng JSON.',415);if(typeof body==='string')body=JSON.parse(body);if(!body||Array.isArray(body)||typeof body!=='object'||JSON.stringify(body).length>200000)err('Yêu cầu không hợp lệ.');const {action,data={}}=body;if(typeof action!=='string'||action.length>50||!data||Array.isArray(data)||typeof data!=='object')err('Dữ liệu tác vụ không hợp lệ.');
 if(action==='login'){
  const username=String(data.username||'').trim().toLowerCase(),pass=String(data.password||'');if(!/^[a-z0-9._-]{3,50}$/.test(username)||pass.length>128)err('Tài khoản hoặc mật khẩu không đúng.',401);
  const ip=String(req.headers['x-forwarded-for']||req.socket?.remoteAddress||'').split(',')[0];await throttle(res,'login-ip:'+ip,300,900000);await throttle(res,'login-account:'+username,30,900000);const rateId=hash(username+'|'+ip),r=await db('get','rate',rateId);if(r&&r.until>Date.now()&&r.count>=8)err('Thử sai nhiều lần. Hãy chờ 15 phút.',429);
  const u=await db('get','users',username);if(!u||u.locked||!verify(pass,u.password)){await save('rate',{...(r||{}),id:rateId,count:r?.until>Date.now()?r.count+1:1,until:Date.now()+900000});err('Tài khoản hoặc mật khẩu không đúng.',401)}
  if(r)await save('rate',{...r,count:0});const token=crypto.randomBytes(32).toString('hex');await save('sessions',{id:hash(token),userId:u.id,expires:Date.now()+12*3600000,sessionVersion:u.sessionVersion});res.setHeader('Set-Cookie',`ict12=${token}; HttpOnly; Path=/; SameSite=Strict; Max-Age=43200${process.env.LOCAL_DEV?'':'; Secure'}`);return res.status(200).json({user:selfUser(u)});
 }
 const{u,s}=await auth(req);const isAdmin=u.role==='admin',isStaff=isAdmin||u.role==='teacher';await throttle(res,'api:'+u.id,180,60000);if(['exportXlsx','adminAnalysis'].includes(action))await throttle(res,'heavy:'+u.id,20,60000);
 if(action==='logout'){await save('sessions',{...s,revoked:true});res.setHeader('Set-Cookie','ict12=; HttpOnly; Path=/; SameSite=Strict; Max-Age=0; Secure');return res.status(200).json({ok:true})}
 if(['exerciseWork','exerciseSubmit','exerciseFeedback','exerciseInbox'].includes(action)){
  const material=await db('get','announcements',String(data.materialId||''));
  if(!material||material.deleted||material.materialKind!=='exercise')err('Không tìm thấy bài tập.',404);
  const cls=await db('get','classes',material.classId);
  if(!cls||cls.disabled||material.className!==cls.name||u.role==='student'&&u.className!==cls.name)err('Không tìm thấy lớp.',404);
  const canManage=isAdmin||u.role==='teacher'&&cls.ownerId===u.id;
  if(u.role==='teacher'&&!canManage&&!(Array.isArray(cls.reportViewerIds)&&cls.reportViewerIds.includes(u.id)))err('Không tìm thấy lớp.',404);
  if(action==='exerciseInbox'){
   if(!isStaff)err('Chỉ giáo viên xem danh sách nộp.',403);
   const rows=await db('list_in','preferences','className',{values:[cls.name]});
   return res.status(200).json({canManage,rows:rows.filter(r=>r.materialId===material.id).map(({userId,name,body,submittedAt,feedback})=>({userId,name,body,submittedAt,feedback}))});
  }
  if(action==='exerciseFeedback'?!canManage:u.role!=='student')err('Sai vai trò.',403);
  const userId=isStaff?String(data.studentId||''):u.id;
  const id='exercise-'+hash(material.id+'|'+userId);
  const prior=await db('get','preferences',id);
  if(action==='exerciseWork')return res.status(200).json({work:prior?{body:prior.body,feedback:prior.feedback,submittedAt:prior.submittedAt}:null});
  const body=String(data.body||'').trim();
  if(!body||body.length>5000)err('Nội dung cần từ 1 đến 5000 ký tự.');
  if(isStaff){
   if(!prior||prior.materialId!==material.id||prior.className!==cls.name)err('Không tìm thấy bài nộp.',404);
   if(data.submittedAt!==prior.submittedAt)err('Học sinh vừa nộp bản mới. Hãy mở lại.',409);
   await save('preferences',{...prior,feedback:body});
  }else await save('preferences',{...prior,id,userId,name:u.name,materialId:material.id,className:cls.name,body,feedback:'',submittedAt:new Date().toISOString()});
  return res.status(200).json({ok:true});
 }
 if(action==='forumList'||action==='forumPost'){
  const cls=u.role==='student'?(await db('list','classes')).find(c=>!c.disabled&&c.name===u.className):await db('get','classes',String(data.classId||''));
  if(!cls||cls.disabled||(u.role==='teacher'&&cls.ownerId!==u.id))err('Không tìm thấy lớp.',404);
  if(action==='forumList'){
   const rows=(await db('list_in','announcements','className',{values:[cls.name]})).filter(p=>!p.deleted&&p.forum&&p.classId===cls.id);
   return res.status(200).json({posts:rows.map(({id,title,body,parent,createdAt,authorName})=>({id,title,body,parent,createdAt,authorName})).sort((a,b)=>a.createdAt.localeCompare(b.createdAt))});
  }
  const parent=String(data.parent||''),title=String(data.title||'').trim(),body=String(data.body||'').trim();
  if(!body||body.length>1800||(!parent&&!title)||title.length>120)err('Kiểm tra tiêu đề và nội dung.');
  if(parent){const p=await db('get','announcements',parent);if(!p?.forum||p.deleted||p.parent||p.classId!==cls.id)err('Không tìm thấy chủ đề.',404);}
  await throttle(res,'forum:'+u.id,12,60000);
  const post={id:crypto.randomUUID(),classId:cls.id,className:cls.name,forum:true,parent,title,body,authorName:u.name,ownerId:u.id,createdAt:new Date().toISOString()};
  if(u.role==='teacher')await P.put(u,'announcements',post);else await save('announcements',post);
  return res.status(200).json({id:post.id});
 }
 if(action==='updateProfile'){
  if(u.role!=='student')err('Tính năng hồ sơ dành cho học sinh.',403);
  const profile=profileInput(data);
  const saved=await save('users',{...u,profile});
  return res.status(200).json({profile:saved?.profile||profile});
 }
 if(action==='me')return res.status(200).json({user:selfUser(u),lessons:u.role==='student'?G.lessonsFor(G.gradeOf(u.className)):lessons});
 if(action==='gradeTheory'){
  const grade=G.gradeOf(u.className);
  if(u.role!=='student'||grade===12)err('Không có quyền truy cập học liệu này.',403);
  return res.status(200).json(G.theoryFor(grade));
 }
 if(action==='markNoticeRead'){
  if(u.role!=='student')err('Chỉ dành cho học sinh.',403);
  const notice=await db('get','announcements',String(data.id||''));
  if(!notice||notice.deleted||notice.forum||notice.materialKind||!u.className||notice.className!==u.className)err('Không tìm thấy thông báo.',404);
  const id='read-'+hash(u.id+'|'+notice.id);
  if(!(await db('get','preferences',id)))await save('preferences',{id,userId:u.id,noticeId:notice.id});
  return res.status(200).json({ok:true});
 }
 if(action==='dashboard'){const grade=G.gradeOf(u.className);let attempts=await db('list','attempts',u.id);for(let i=0;i<attempts.length;i++)attempts[i]=await reconcile(attempts[i]);const myAssign=await assignmentsFor(u),all=await settings(),assignedIds=new Set(myAssign.map(a=>a.examId));const ann=u.className?(await db('list_in','announcements','className',{values:[u.className]})).filter(a=>!a.deleted&&!a.forum).map(clean).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).map(a=>({id:a.id,title:a.title,body:a.body,materialKind:a.materialKind,grade:a.grade,authorName:a.authorName,createdAt:a.createdAt})):[];const readIds=new Set((await db('list','preferences',u.id)).map(p=>p.noticeId).filter(Boolean));for(const n of ann)n.read=readIds.has(n.id);await touch(u,'dashboard');
 return res.status(200).json({user:selfUser(u),serverNow:Date.now(),exams:all.filter(e=>G.examFits(e,grade)&&(!e.ownerId||assignedIds.has(e.id))).map(meta),attempts:attempts.map(summary).sort((a,b)=>b.startedAt.localeCompare(a.startedAt)),lessons:G.lessonsFor(grade),curriculum:grade===12?await curriculum():{topicLabels:G.topicsFor(grade)},assignments:myAssign.map(a=>({...a,title:a.title||all.find(e=>e.id===a.examId)?.title})),announcements:ann,preferences:{leaderboard:!!(await preferences()).leaderboard},progress:F.progress(attempts,grade)})}
 if(action==='progress')return res.status(200).json({progress:F.progress(await db('list','attempts',u.id),G.gradeOf(u.className))});
 if(action==='leaderboard'){const pref=await preferences();if(!pref.leaderboard&&!isAdmin)return res.status(200).json({hidden:true,rows:[]});return res.status(200).json({hidden:!pref.leaderboard,rows:F.leaderboard(await db('list','attempts'),await db('list','users'),data.examId,isAdmin),rule:'Điểm tốt nhất mỗi đề; tổng thể = trung bình các điểm tốt nhất. Đồng điểm ưu tiên số đề. Không tính luyện câu sai, tài khoản khóa hoặc TEST.'})}
 if(['start','practiceWrong','practiceMix','practiceBookmarks'].includes(action)){
  if(isStaff)err('Hãy sử dụng tài khoản học sinh để làm bài.');const all=await settings();const grade=G.gradeOf(u.className),practiceSources=all.filter(e=>!e.ownerId&&G.examFits(e,grade));if(await hasActive(u.id))err('Bạn còn một bài đang làm. Hãy tiếp tục bài đó.',409);let e,assignment=null,practice=action!=='start';
  if(action==='practiceWrong'){e=F.remedial(await db('list','attempts',u.id),practiceSources);if(!e.mcq.length&&!e.tf.length)err('Chưa có câu sai đủ điều kiện. Đề nguồn phải mở và cho phép xem đáp án.');e={...e,attemptLimit:100,maxViolations:3};}
  else if(action==='practiceMix'){e={...M.mix(practiceSources,data),attemptLimit:100,maxViolations:3}}
  else if(action==='practiceBookmarks'){e={...M.fromBookmarks(practiceSources,(await db('get','preferences','bm:'+u.id))?.items||[]),attemptLimit:100,maxViolations:3}}
  else{e=all.find(x=>x.id===data.examId);if(!e||!G.examFits(e,grade))err('Đề không thuộc khối của bạn.',404);const assigned=(await assignmentsFor(u)).filter(a=>a.examId===e.id);if(data.assignmentId){assignment=assigned.find(a=>a.id===data.assignmentId);if(!assignment)err('Bài giao không thuộc lớp của bạn.',403)}else if(assigned.length)err('Hãy mở bài từ mục Bài được giao để tuân thủ lịch lớp.',403);if(!assignment&&(!e.open||e.ownerId))err('Đề đang đóng.');if(assignment&&assignment.attemptLimit)e={...e,attemptLimit:assignment.attemptLimit};if(assignment){if(Date.now()<assignment.opensAt)err('Bài giao chưa mở.',403);if(Date.now()>=assignment.closesAt)err('Đã quá hạn bài giao.',403)}}
  const id=crypto.randomUUID();const a=await db('start','attempts',id,{id,examId:practice?e.id:e.id,practice,customExam:e,contentSnapshotVersion:3,assignmentId:assignment?.id,assignmentOpen:assignment?.opensAt,assignmentClose:assignment?.closesAt,attemptLimit:e.attemptLimit,userId:u.id,name:u.name,className:u.className,steps:E.prepare(e),index:0,answers:[],times:[],status:'active',violationCount:0,maxViolations:e.maxViolations,startedAt:new Date().toISOString(),deadline:Date.now()+40000});return res.status(200).json({attempt:summary(a),step:E.current(a)});
 }
 if(['current','answer','submit','violation','review'].includes(action)){
  let a=await db('get','attempts',String(data.attemptId));if(!a||a.userId!==u.id&&!isAdmin&&!(u.role==='teacher'&&P.inAttemptScope(await P.scope(u),await db('get','users',a.userId),a)))err('Không tìm thấy bài làm.',404);if(isStaff&&action!=='review')err('Không được thay đổi bài làm học sinh.',403);a=await reconcile(a);if(a.status==='closed'&&['answer','submit','violation'].includes(action))err(a.reason||'Bài giao đã đóng, không nhận bài nộp.',403);
  if(a.status==='active'&&action==='answer'){
   if(data.index!==a.index)err('Câu hỏi đã hết hạn hoặc được trả lời. Hãy tải lại câu hiện tại.',409);
   const step=a.steps[a.index];if(data.value!==null){if(step.type==='mcq'&&(!Number.isInteger(data.value)||data.value<0||data.value>3))err('Đáp án không hợp lệ.');if(step.type==='tf'&&typeof data.value!=='boolean')err('Đáp án không hợp lệ.')}
   a.answers[a.index]=data.value===null?null:step.type==='mcq'?step.order[data.value]:data.value;if(Array.isArray(a.times))a.times[a.index]=Math.max(0,Math.min(40000,Date.now()-(a.deadline-40000)));a.index++;a.deadline=Date.now()+40000;if(a.index===a.steps.length)E.finish(a,'Hoàn thành');a=await save('attempts',a);
  }
  if(a.status==='active'&&action==='violation'){
   const kind=['tab','blur','fullscreen','reload','shortcut'].includes(data.kind)?data.kind:'blur';const now=Date.now();if(!a.lastViolation||now-a.lastViolation>1800){a.violationCount++;a.lastViolation=now;await save('violations',{id:crypto.randomUUID(),attemptId:a.id,userId:u.id,kind,at:new Date(now).toISOString(),clientAt:String(data.clientAt||'').slice(0,40),questionIndex:a.index});if(a.violationCount>=a.maxViolations)E.finish(a,'Tự nộp do vi phạm');a=await save('attempts',a)}
  }
  if(a.status==='active'&&action==='submit'){E.finish(a,'Nộp bài sớm');a=await save('attempts',a)}return res.status(200).json(await view(a,u));
 }
 if(action==='bookmarks'){const doc=await db('get','preferences','bm:'+u.id);return res.status(200).json({items:M.describe(doc?.items||[],(await settings()).filter(e=>!e.ownerId))})}
 if(action==='toggleBookmark'){const type=data.type==='tf'?'tf':'mcq',qid=String(data.id||'').slice(0,80);if(!M.exists(type,qid,(await settings()).filter(e=>!e.ownerId)))err('Không tìm thấy câu hỏi.');const doc=await db('get','preferences','bm:'+u.id)||{id:'bm:'+u.id,items:[]};let items=(doc.items||[]).filter(x=>!(x.type===type&&x.id===qid));const on=items.length===(doc.items||[]).length;if(on){if(items.length>=300)err('Tối đa 300 câu đánh dấu.');items.unshift({type,id:qid,at:new Date().toISOString()})}await save('preferences',{...doc,items});return res.status(200).json({bookmarked:on,count:items.length})}
 if(action==='analysis'){const attempts=await db('list','attempts',u.id),busy=!isAdmin&&await hasActive(u.id),allS=await settings(),asg=await Promise.all([...new Set(attempts.map(a=>a.assignmentId).filter(Boolean))].map(id=>db('get','assignments',id)));const visible=attempts.map(a=>!busy&&(revealRule(a,allS,asg.filter(Boolean))||isAdmin)?a:{...a,result:a.result?{...a.result,answers:a.result.answers.map(q=>({...q,hidden:true,question:'Lời giải đang tạm ẩn',options:undefined,answer:undefined,selected:undefined,explanation:'',review:`Bài ${q.lesson} – ${G.allLessons.find(l=>l.id===q.lesson)?.title}`}))}:a.result});return res.status(200).json({analysis:E.analytics(visible),attempts:attempts.map(summary),reviewBlocked:busy})}
 if(action==='changePassword'){if(!verify(String(data.oldPassword||''),u.password))err('Mật khẩu hiện tại không đúng.');if(typeof data.password!=='string'||data.password.length<10||data.password.length>128)err('Mật khẩu mới cần từ 10 đến 128 kí tự.');await save('users',{...u,password:password(data.password),sessionVersion:crypto.randomUUID()});return res.status(200).json({ok:true,relogin:true})}
 if(action==='ping'){await touch(u,String(data.where||'').slice(0,20));return res.status(200).json({ok:true,serverNow:Date.now()})}
  if(action==='aiStudyAdvice'){
   if(u.role!=='student')err('Chỉ dành cho học sinh.',403);
   AI.assertConfigured();
   await throttle(res,'ai-study:'+u.id,6,600000);
   if(await hasActive(u.id))err('Hãy hoàn thành bài đang làm trước khi nhận gợi ý.',409);
   const attempts=await db('list','attempts',u.id);
   if(attempts.some(attempt=>attempt.status==='active'))err('Hãy hoàn thành bài đang làm trước khi nhận gợi ý.',409);
   return res.status(200).json({advice:await AI.studyAdvice(R.lessonStats(attempts).lessons)});
  }
 if(action==='myReport'||action==='myRadar'){
  if(u.role!=='student')err('Chỉ dành cho học sinh.',403);
  const grade=action==='myRadar'?data.grade:G.gradeOf(u.className);
  if(![10,11,12].includes(grade))err('Khối phải là 10, 11 hoặc 12.');
  const [attempts,violations,assign,all,plan]=await Promise.all([db('list','attempts',u.id),action==='myReport'?db('list','violations',u.id):[],assignmentsFor(u),settings(),curriculum()]);
  const busy=attempts.some(a=>a.status==='active')&&await hasActive(u.id);
  const submitted=attempts.filter(a=>a.status==='submitted'&&!a.practice);
  const published=new Map(assign.map(a=>[a.id,a]));
  const previousIds=[...new Set(submitted.map(a=>a.assignmentId).filter(id=>id&&!published.has(id)))];
  if(!busy)for(const a of await Promise.all(previousIds.map(id=>db('get','assignments',id))))if(a)published.set(a.id,a);
  const matrixAttempts=busy?[]:submitted.filter(a=>{
   if(!a.assignmentId)return revealRule(a,all,[]);
   const assignment=published.get(a.assignmentId);
   return assignment&&assignment.className===a.className&&revealRule(a,all,[assignment]);
  });
  const radar={grade,topics:radarRows({attempts:matrixAttempts,studentId:u.id,grade,topicLabels:plan.topicLabels})};
  if(action==='myRadar')return res.status(200).json({radar,busy});
  return res.status(200).json({report:R.studentReport({student:u,attempts,violations,matrixAttempts,topicLabels:plan.topicLabels,assignments:assign.map(a=>({...a,title:a.title||all.find(e=>e.id===a.examId)?.title})),self:true}),radar,busy});
 }
 if(L.ACTIONS.has(action))return await L.handle({settings,meta,hash,throttle},u,action,data,res);
 if(P.ACTIONS.has(action)){if(!isStaff)err('Không có quyền giáo viên.',403);return await P.handle({settings,meta,hash,throttle,curriculum},u,action,data,res)}
 if(!isAdmin)err('Không có quyền quản trị.',403);
 if(action==='adminSettings'){
  if(data.section==='examSettings')return res.status(200).json({exams:(await settings()).map(meta)});
  if(data.section==='curriculum')return res.status(200).json({curriculum:await curriculum(),lessons,exams:(await settings()).filter(e=>!e.grade&&!e.ownerId&&!e.custom).map(meta)});
  if(data.section==='import')return res.status(200).json({lessons});
  if(data.section==='ranking')return res.status(200).json({preferences:{leaderboard:!!(await preferences()).leaderboard}});
  err('Mục cấu hình không hợp lệ.');
 }
 if(action==='adminData'){
  let attempts=await db('list','attempts');for(let i=0;i<attempts.length;i++)attempts[i]=await reconcile(attempts[i]);const users=(await db('list','users')).map(publicUser);return res.status(200).json({users,exams:(await settings()).map(meta),attempts:attempts.map(summary).sort((a,b)=>b.startedAt.localeCompare(a.startedAt)),lessons,classes:(await db('list','classes')).map(clean),assignments:(await db('list','assignments')).map(clean),preferences:{leaderboard:!!(await preferences()).leaderboard},curriculum:await curriculum()});
 }
 if(action==='saveCurriculum'){const pref=await preferences(),configuration=C.validate(data.curriculum);await save('preferences',{...pref,curriculum:configuration,curriculumUpdatedAt:new Date().toISOString()});return res.status(200).json({ok:true,curriculum:configuration})}
 if(action==='resetCurriculum'){const pref=await preferences();await save('preferences',{...pref,curriculum:C.defaults(),curriculumUpdatedAt:new Date().toISOString()});return res.status(200).json({ok:true})}
 if(action==='savePreferences'){const pref=await preferences();await save('preferences',{...pref,leaderboard:!!data.leaderboard});return res.status(200).json({ok:true})}
 if(action==='createClass'){const name=String(data.name||'').trim();if(!name||name.length>50)err('Tên lớp cần từ 1–50 kí tự.');const id=hash(name.toLocaleLowerCase('vi'));if(await db('get','classes',id))err('Lớp đã tồn tại.');await save('classes',{id,name,createdAt:new Date().toISOString(),disabled:false});return res.status(200).json({ok:true})}
 if(action==='assignStudents'){const cls=await db('get','classes',String(data.classId));if(!cls||cls.disabled)err('Không tìm thấy lớp.');if(!Array.isArray(data.userIds)||!data.userIds.length||data.userIds.length>200)err('Chọn từ 1–200 học sinh.');const students=await Promise.all([...new Set(data.userIds)].map(id=>db('get','users',String(id))));if(students.some(u=>!u||u.role!=='student'))err('Danh sách học sinh không hợp lệ.');for(const student of students)await save('users',{...student,className:cls.name});return res.status(200).json({ok:true})}
 if(action==='createAssignment'){const cls=await db('get','classes',String(data.classId)),e=(await settings()).find(e=>e.id===data.examId),opensAt=Date.parse(data.opensAt),closesAt=Date.parse(data.closesAt);if(!cls||cls.disabled||!e)err('Lớp hoặc đề không hợp lệ.');if(!Number.isFinite(opensAt)||!Number.isFinite(closesAt)||closesAt<=opensAt||closesAt<=Date.now())err('Hạn đóng phải sau giờ mở và sau hiện tại.');await save('assignments',{id:crypto.randomUUID(),className:cls.name,classId:cls.id,examId:e.id,opensAt,closesAt,disabled:false,createdAt:new Date().toISOString()});return res.status(200).json({ok:true})}
 if(action==='disableAssignment'){const a=await db('get','assignments',String(data.id));if(!a)err('Không tìm thấy bài giao.');await save('assignments',{...a,disabled:true});return res.status(200).json({ok:true})}
 if(action==='exportXlsx'){const rows=selectRows(await db('list','attempts'),data),time=v=>v?new Date(v).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})+' UTC+7':'';const sheets=[{name:'Bảng điểm',rows:[['Tài khoản','Họ tên','Lớp','Đề','Điểm /10','Điểm gốc','Tối đa','Bắt đầu UTC+7','Nộp UTC+7','Vi phạm','Trạng thái','Bài giao'],...rows.map(a=>[a.userId,a.name,a.className,a.customExam?.title||E.exams.find(e=>e.id===a.examId)?.title||a.examId,a.result?.score,a.result?.raw,a.result?.max,time(a.startedAt),time(a.finishedAt),a.violationCount,a.status,a.assignmentId||''])]}];if(data.detail)sheets.push({name:'Chi tiết câu trả lời',rows:[['Bài làm','Tài khoản','Lớp','Mã câu','Loại','Chủ đề','Bài','Câu hỏi','Đã chọn','Đáp án','Kết quả','Giải thích'],...rows.flatMap(a=>(a.result?.answers||[]).map(q=>{const val=v=>v==null?'Bỏ trống':q.type==='tf'?(v?'Đúng':'Sai'):q.options[v];return[a.id,a.userId,a.className,q.id,q.type,q.topic,q.lesson,q.question,val(q.selected),val(q.answer),q.correct?'Đúng':'Sai',q.explanation]}))]});const file=workbook(sheets);if(file.length>3000000)err('Dữ liệu quá lớn. Hãy lọc theo lớp hoặc đề.');return res.status(200).json({filename:'bang-diem-ict12.xlsx',base64:file.toString('base64')})}
 if(action==='createStudents'){
  if(!Array.isArray(data.rows)||data.rows.length>200)err('Mỗi lần thêm tối đa 200 tài khoản.');const results=[];
  const occupied=new Set((await db('list','users')).map(x=>x.id));
  const jobs=data.rows.map(row=>{if(!row||typeof row!=='object'||Array.isArray(row))return{username:'(dòng không hợp lệ)',error:'Mỗi dòng phải là dữ liệu tài khoản hợp lệ.'};const username=String(row.username||'').trim().toLowerCase(),name=String(row.name||'').trim().slice(0,100),className=String(row.className||'').trim().slice(0,50),p=String(row.password||'');
   if(!/^[a-z0-9._-]{3,50}$/.test(username)||!name||p.length<8||p.length>128)return{username,error:'Tên đăng nhập 3–50 kí tự a-z/0-9/._-, cần họ tên, mật khẩu 8–128 kí tự.'};
   if(occupied.has(username))return{username,error:'Tài khoản đã tồn tại hoặc trùng trong danh sách.'};occupied.add(username);return{username,name,className,p};});
  for(let offset=0;offset<jobs.length;offset+=10){const batch=await Promise.all(jobs.slice(offset,offset+10).map(async j=>{if(j.error)return{username:j.username,error:j.error};try{await save('users',{id:j.username,username:j.username,name:j.name,className:j.className,role:'student',locked:false,password:password(j.p),sessionVersion:crypto.randomUUID(),createdAt:new Date().toISOString()});return{username:j.username,ok:true}}catch{return{username:j.username,error:'Không lưu được; hãy kiểm tra lại danh sách trước khi thử lại.'}}}));results.push(...batch)}
  return res.status(200).json({results});
 }
 if(action==='updateStudent'){
  let student=await db('get','users',String(data.id));if(!student||student.role!=='student')err('Không tìm thấy học sinh.');if(typeof data.locked==='boolean')student.locked=data.locked;if('name'in data){if(typeof data.name!=='string'||!data.name.trim()||data.name.trim().length>100)err('Họ tên cần từ 1–100 kí tự.');student.name=data.name.trim()}if(typeof data.className==='string')student.className=data.className.trim().slice(0,50);if(data.password){if(typeof data.password!=='string'||data.password.length<8||data.password.length>128)err('Mật khẩu cần 8–128 kí tự.');student.password=password(data.password)}student.sessionVersion=crypto.randomUUID();await save('users',student);return res.status(200).json({ok:true});
 }
 if(action==='updateExam'){
  const base=(await settings()).find(e=>e.id===data.id);if(!base)err('Không có đề.');const previous=await db('get','exams',data.id);const attemptLimit=+data.attemptLimit,maxViolations=+data.maxViolations;if(!Number.isInteger(attemptLimit)||attemptLimit<1||attemptLimit>100||!Number.isInteger(maxViolations)||maxViolations<1||maxViolations>20)err('Số lượt 1–100, ngưỡng vi phạm 1–20.');await save('exams',{...(previous||{}),id:base.id,open:!!data.open,showAnswers:!!data.showAnswers,attemptLimit,maxViolations});return res.status(200).json({ok:true});
 }
 if(action==='importQuestions'){const parsed=M.parseImport(data);const id='gv-'+crypto.randomUUID().slice(0,12);await save('exams',{id,custom:true,kind:'custom',title:parsed.title,description:parsed.description,topics:parsed.topics,mcq:parsed.mcq,tf:parsed.tf,seconds:40,open:false,showAnswers:true,attemptLimit:3,maxViolations:3,createdAt:new Date().toISOString(),createdBy:u.id});return res.status(200).json({ok:true,id,mcq:parsed.mcq.length,tf:parsed.tf.length,warnings:parsed.warnings})}
 if(action==='deleteImported'){const x=await db('get','exams',String(data.id||''));if(!x||!x.custom)err('Không tìm thấy đề nhập.');await save('exams',{...x,deleted:true,open:false,deletedAt:new Date().toISOString()});return res.status(200).json({ok:true})}
 if(action==='adminAnalysis'){
  const all=await db('list','attempts');const selected=selectRows(all,data);const questionStats={};for(const a of selected.filter(a=>a.status==='submitted'))for(const q of a.result.answers){const key=q.type+':'+q.id+':'+hash(q.question).slice(0,12);const stat=questionStats[key]??={id:q.id,question:q.question,total:0,correct:0,wrongChoices:{}};stat.total++;stat.correct+=q.correct?1:0;if(!q.correct){let v=q.selected===null?'Bỏ trống':q.type==='mcq'?q.options[q.selected]:q.selected?'Đúng':'Sai';stat.wrongChoices[v]=(stat.wrongChoices[v]||0)+1}}
  return res.status(200).json({analysis:E.analytics(selected),progress:F.progress(selected),questionStats:Object.values(questionStats).map(q=>({...q,accuracy:Math.round(q.correct/q.total*100),mostWrong:Object.entries(q.wrongChoices).sort((a,b)=>b[1]-a[1])[0]||null})),violations:(await db('list','violations')).filter(v=>selected.some(a=>a.id===v.attemptId))});
 }
 err('Tác vụ không hợp lệ.',404);
 }catch(e){console.error('ICT12 request failed:',e.status|| (e.conflict?409:400));res.status(e.status|| (e.conflict?409:400)).json({error:e instanceof SyntaxError?'JSON không hợp lệ.':e.message||'Có lỗi xảy ra.'})}
}
module.exports=handler;
