const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const auth = require(path.join(root, 'lib/db'));
const D=require('./demo-fixtures.cjs');
const demo=require('./demo-runner.cjs');
const radar=require('./demo-radar.cjs');
const time = new Date().toISOString();
const question = {
  id: 'q01', type: 'mcq', topic: 'A', lesson: 1, level: 'NB',
  question: 'Thiết bị nào là máy tính?',
  options: ['Máy tính bảng', 'Ghế', 'Bút', 'Vở'], answer: 0,
  explanation: 'Máy tính bảng xử lý dữ liệu.'
};
const exam = {
  id: 'lesson-1', title: 'Luyện tập Bài 1', kind: 'lesson', topics: ['A'],
  mcq: [question], tf: [], open: true, showAnswers: true, attemptLimit: 3, maxViolations: 3
};
const teacherExam = { ...exam, id: 'gv-fixture', title: 'Đề ôn máy tính', custom: true, ownerId: 'teacher-a' };
const actors = [
  ['admin-qa', 'admin', 'Quản trị thử', ''],
  ['teacher-a', 'teacher', 'Cô Khánh', ''],
  ['teacher-b', 'teacher', 'Thầy Minh', ''],
  ['student-10', 'student', 'Học sinh Linh', '10A1'],
  ['student-11', 'student', 'Học sinh Minh', '11A1'],
  ['student-a', 'student', 'Học sinh An', '12A1'],
  ['student-b', 'student', 'Học sinh Bình', '12A2']
].map(([id, role, name, className]) => ({
  id, username: id, role, name, className, locked: false, createdAt: time,
  password: auth.password('NoiBo-ICT12-123'), sessionVersion: id
}));

function attempt(id, className) {
  return {
    id, examId: exam.id, userId: 'student-a', className, index: 1, steps: [],
    name: 'Học sinh An', status: 'submitted', startedAt: time, finishedAt: time,
    result: {
      raw: 1, max: 1, score: 10,
      answers: Array.from({ length: 5 }, (_, n) => ({
        ...question, index: n, selected: 0, correct: true, section: 'Thiết bị'
      }))
    }
  };
}
const future=Date.now()+86400000;
const grade11Exam=require('../lib/grade-course').gradeExams.find(e=>e.id==='grade-11-lesson-1-1');
const publishedAssignment={id:'published',classId:'eleven',className:'11A1',examId:grade11Exam.id,title:'Đề đã công bố',opensAt:Date.now()-86400000,closesAt:future,showAnswers:'after_submit'};
const hiddenAssignment={...publishedAssignment,id:'withheld',title:'Đề chưa công bố',showAnswers:'after_close'};
const assessmentAttempts=[publishedAssignment,hiddenAssignment].map(assignment=>{
  const sample=attempt(assignment.id,assignment.className);
  return {...sample,examId:assignment.examId,assignmentId:assignment.id,userId:'student-11',result:{...sample.result,answers:sample.result.answers.map((answer,i)=>({
    ...answer,lesson:grade11Exam.mcq[0].lesson,selected:i===1?null:i<3?1:0,correct:i>=3
  }))}};
});

if (['--serve','--preview'].includes(process.argv[2])) {
  const preview=process.argv[2]==='--preview';
  process.env.SUPABASE_URL = 'http://ict12-db.test';
  process.env.SUPABASE_KEY = 'fixture';
  process.env.DB_SECRET = 'fixture';
  process.env.LOCAL_DEV = '1';
  process.env.PORT = process.env.STUDIO_PORT || (preview?D.port:'38413');
  process.env.OPENAI_API_KEY = preview?'':'fixture';
  process.env.OPENAI_MODEL = preview?'':'fixture';


  const previewRecords = {
    users:preview?[...D.actors,radar.radarActor].map(([id,role,name,className])=>({
      id,username:id,role,name,className,locked:false,createdAt:time,password:auth.password(D.password),sessionVersion:id
    })):[],
    classes:[D.className,D.practiceClass,D.probeClass,radar.radarClass],
    exams:[D.core,D.survey,D.followup,D.hidden,D.probe,radar.radarExam]
  };
  const records = new Map(Object.entries(preview?previewRecords:{
    users: actors,
    classes: [
      { id: 'ten', name: '10A1', ownerId: 'teacher-a', disabled: false },
      { id: 'eleven', name: '11A1', ownerId: 'teacher-a', disabled: false },
      { id: 'a', name: '12A1', ownerId: 'teacher-a', disabled: false },
      { id: 'b', name: '12A2', ownerId: 'teacher-b', disabled: false }
    ],
    exams: [teacherExam],
    assignments: [publishedAssignment,hiddenAssignment],
    attempts: [attempt('present-class', '12A1'), attempt('former-class', '12A2'),...assessmentAttempts],
    violations: [{ id: 'former-event', userId: 'student-a', attemptId: 'former-class', at: time, kind: 'tab' }]
  }).map(([key, rows]) => [key, new Map(rows.map(row => [row.id, { ...row, _version: 1 }]))]));

  const fetch = globalThis.fetch;
  globalThis.fetch = async function (url, options) {
    if (String(url) === 'https://api.openai.com/v1/responses') {
      const request = JSON.parse(options.body);
      const source = JSON.parse(request.input);
      const exam = request.text.format.name === 'ict12_exam_review';
      assert.equal(request.store, false);
      assert.equal(request.text.format.strict, true);
      assert.match(request.model, /^fixture$/);
      assert(!request.input.includes('Học sinh An'));
      assert(!request.input.includes('student-a'));
      if(request.text.format.name==='teaching_draft'){
        const draft={body:'Bản minh họa: nêu khái niệm, phân tích một ví dụ, sau đó tự giải thích kết quả.',questions:source.kind==='exam'?[question]:[]};
        return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(draft)}]}]});
      }
      if (!exam) {
        assert.deepEqual(Object.keys(source[0]), ['id', 'title', 'total', 'accuracy']);
        assert(source[0].total >= 5);
      }
      const reference = exam ? source[0].number : source[0].id;
      return Response.json({
        status: 'completed',
        output: [{ type: 'message', content: [{ type: 'output_text',
          text: JSON.stringify({ summary: 'Gợi ý kiểm thử', items: [{ reference, text: 'Ôn lại ví dụ trong bài.' }] })
        }] }]
      });
    }
    if (String(url) !== 'http://ict12-db.test/rest/v1/rpc/ict12_access') return fetch(url, options);
    const { p_action: action, p_collection: collection, p_id: id, p_data: data } = JSON.parse(options.body);
    assert.equal(options.headers.apikey, 'fixture');
    if (!records.has(collection)) records.set(collection, new Map());
    const table = records.get(collection);
    const rows = [...table.values()];
    if (action === 'get') return Response.json(table.get(id) ?? null);
    if (action === 'list') return Response.json(id ? rows.filter(row => row.userId === id) : rows);
    if (action === 'list_in') return Response.json(rows.filter(row => data.values.includes(row[id])));
    if (action === 'throttle') return Response.json({ allowed: true });
    if(action==='start'){
      const attempts=rows.filter(a=>a.userId===data.userId);
      if(attempts.some(a=>a.status==='active')||attempts.filter(a=>a.examId===data.examId
        &&(!preview||!data.assignmentId||a.assignmentId===data.assignmentId)).length>=data.attemptLimit)
        return Response.json({code:'P0001',message:'Không thể mở thêm lượt làm.'},{status:400});
      const attempt={...data,_version:1};table.set(id,attempt);return Response.json(attempt);
    }
    if (action === 'put' || action === 'scoped_put') {
      const document = { ...(action === 'put' ? data : data.doc), _version: (table.get(id)?._version || 0) + 1 };
      table.set(id, document);
      return Response.json(document);
    }
    throw new Error('Unexpected fixture RPC: ' + action);
  };
  const server=require(path.join(root,'server'));
  if(preview){
    const base='http://127.0.0.1:'+process.env.PORT;
    let activeRun;
    const initializing=new Promise(resolve=>server.once('listening',resolve)).then(()=>demo.seed(base))
      .then(()=>require('./demo-scenarios.cjs').seedScenarios(base))
      .then(()=>radar.seedRadar(base));
    initializing.then(()=>console.log('Demo ready: 23 student accounts and 5 teacher accounts.'),
      error=>{console.error('Could not prepare the demo:',error);process.exitCode=1;server.close();});
    server.demoBlackbox=async(req,res)=>{
      if(req.method!=='POST')return res.status(405).json({error:'Dùng nút Chạy kiểm thử hộp đen.'});
      if(req.headers['sec-fetch-site']==='cross-site'||req.headers.origin&&req.headers.origin!=='http://'+req.headers.host)
        return res.status(403).json({error:'Nguồn yêu cầu không hợp lệ.'});
      if(!req.headers.cookie)return res.status(401).json({error:'Hãy đăng nhập để chạy kiểm thử.'});
      const response=await fetch(base+'/api',{method:'POST',headers:{'Content-Type':'application/json',Cookie:req.headers.cookie},
        body:JSON.stringify({action:'me'}),signal:AbortSignal.timeout(8000)});
      if(!response.ok)return res.status(response.status).json({error:'Phiên đăng nhập không hợp lệ.'});
      const {user}=await response.json();
      if(!['teacher','admin'].includes(user.role))return res.status(403).json({error:'Chỉ giáo viên và quản trị được chạy kiểm thử.'});
      await initializing;
      if(!activeRun)activeRun=(async()=>{
        try{return await demo.blackbox(base);}
        finally{
          const attempts=records.get('attempts');
          for(const [id,row] of attempts)if(row.userId==='bb-hs'&&row.examId===D.probe.id)attempts.delete(id);
          activeRun=null;
        }
      })();
      return res.status(200).json(await activeRun);
    };
  }
  return;
}

async function verify() {
  const base = 'http://localhost:' + (process.env.STUDIO_PORT || '38413');
  async function call(role, action, data = {}, expected = 200) {
    const response = await fetch(base + '/api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(cookies[role] ? { Cookie: cookies[role] } : {}) },
      body: JSON.stringify({ action, data })
    });
    const body = await response.json();
    assert.equal(response.status, expected, `${role} ${action}: ${JSON.stringify(body)}`);
    const cookie = response.headers.get('set-cookie');
    if (cookie) cookies[role] = cookie.split(';')[0];
    return body;
  }
  const cookies = {};
  for (const route of ['/', '/student', '/teacher', '/admin', '/workspace.js', '/workspace.css']) {
    assert.equal((await fetch(base + route)).status, 200, route);
  }
  await call('anonymous', 'aiStudyAdvice', {}, 401);
  await call('anonymous', 'aiExamReview', { id: teacherExam.id }, 401);
  for (const actor of actors) {
    const signedIn = await call(actor.id, 'login', { username: actor.id, password: 'NoiBo-ICT12-123' });
    assert.equal(signedIn.user.role, actor.role);
    assert.equal((await call(actor.id, 'me')).user.role, actor.role);
  }
  const theoryLesson = require('../public/theory.json').lessons[0];
  for (const [index, item] of theoryLesson.checks.entries()) {
    const response = await call('student-a', 'learnProgress', {lesson:1, readPct:100, check:{index, choice:item.answer}});
    assert.equal(response.check.correct,true);
    assert.equal(response.progress.checksAnswered,index+1);
    assert.equal(response.progress.complete,index===9);
  }
  const resumed = await call('student-a','learnData');
  assert.equal(resumed.progress.find(row=>row.lesson===1).checksAnswered,10);
  await call('student-a', 'portalData', {}, 403);
  await call('student-11', 'assessmentDiagnostics', {}, 403);
  for(const staff of ['teacher-a','admin-qa']){
    assert((await call(staff,'assessmentDiagnostics')).cases.every(row=>row.passed));
    const scoped=await call(staff,'classStats',{classId:'eleven',examId:grade11Exam.id});
    const topic=scoped.analytics.matrix.find(row=>row.topic==='A');
    assert.deepEqual([topic.wrong,topic.blank,topic.wrongStudents,topic.testedStudents],[4,2,1,1]);
    const report=(await call(staff,'studentReport',{id:'student-11',currentClass:true,examId:grade11Exam.id})).report;
    assert.equal(report.matrix.find(row=>row.topic==='A').wrong,4);
    const exportResult=await call(staff,'classExport',{classId:'eleven',examId:grade11Exam.id});
    assert.equal(Buffer.from(exportResult.base64,'base64').toString('ascii',0,2),'PK');
    const {assignments}=await call(staff,'assignmentProgress');
    for(const id of ['published','withheld']){
      const row=assignments.find(a=>a.id===id);
      assert.deepEqual([row.submitted,row.eligible],[1,1]);
    }
  }
  const ownTopic=(await call('student-11','myReport')).report.matrix.find(row=>row.topic==='A');
  assert.deepEqual([ownTopic.total,ownTopic.wrong,ownTopic.blank,ownTopic.accuracy],[5,2,1,40]);
  await call('teacher-b','classStats',{classId:'eleven'},404);
  await call('teacher-b','studentReport',{id:'student-11'},404);
  await call('teacher-a', 'adminData', {}, 403);
  const own = await call('teacher-a', 'studentReport', { id: 'student-a' });
  assert.deepEqual(own.report.attempts.map(attempt => attempt.id), ['present-class']);
  assert.equal(own.report.violations.total, 0);
  await call('teacher-a', 'attemptDetail', { id: 'present-class' });
  await call('teacher-a', 'attemptDetail', { id: 'former-class' }, 404);
  await call('teacher-a', 'review', { attemptId: 'former-class' }, 404);
  await call('teacher-b', 'studentReport', { id: 'student-a' }, 404);
  await call('student-b', 'review', { attemptId: 'present-class' }, 404);
  assert.equal((await call('student-a', 'myReport')).report.attempts.length, 2);
  assert.equal((await call('admin-qa', 'studentReport', { id: 'student-a' })).report.attempts.length, 2);
  await call('student-a', 'aiExamReview', { id: teacherExam.id }, 403);
  await call('teacher-b', 'aiExamReview', { id: teacherExam.id }, 404);
  await call('teacher-a', 'aiStudyAdvice', {}, 403);
  await call('student-b', 'aiStudyAdvice', {}, 422);
  assert.equal((await call('student-a', 'aiStudyAdvice')).advice.items[0].reference, 1);
  const lesson={grade:12,classId:'a',title:'Vòng lặp trong Python',kind:'lesson',topic:'F'};
  const {draft}=await call('teacher-a','teachingDraft',lesson);
  await call('teacher-b','teachingPublish',{...lesson,draft},404);
  await call('student-a','teachingDraft',lesson,403);
  await call('teacher-a','teachingPublish',{...lesson,draft});
  assert((await call('student-a','dashboard')).announcements.some(a=>a.title===lesson.title));
  assert(!(await call('student-b','dashboard')).announcements.some(a=>a.title===lesson.title));
  const examInput={...lesson,kind:'exam'};
  const examDraft=await call('teacher-a','teachingDraft',examInput);
  const saved=await call('teacher-a','teachingPublish',{...examInput,draft:examDraft.draft});
  assert(saved.id.startsWith('gv-'));
  const stats=await call('teacher-a','classStats',{classId:'a',grade:12});
  assert.equal(stats.analytics.matrix[0].cells.NB.correct,5);
  assert.equal(own.report.matrix[0].cells.NB.total,5);
  const task=await call('teacher-a','teachingPublish',{...lesson,kind:'exercise',draft});
  const materialId=task.id;
  await call('student-a','exerciseSubmit',{materialId,body:'Em đã chạy thử ví dụ.'});
  await call('student-b','exerciseWork',{materialId},404);
  const inbox=await call('teacher-a','exerciseInbox',{materialId});
  await call('teacher-a','exerciseFeedback',{materialId,studentId:'student-a',submittedAt:inbox.rows[0].submittedAt,body:'Hãy bổ sung trường hợp rỗng.'});
  assert((await call('student-a','exerciseWork',{materialId})).work.feedback);
  const thread=await call('student-a','forumPost',{title:'Vòng lặp',body:'Vì sao biến đếm tăng?'});
  await call('teacher-a','forumPost',{classId:'a',parent:thread.id,body:'Thử theo dấu sau mỗi lượt.'});
  assert.equal((await call('student-a','forumList')).posts.filter(p=>p.parent===thread.id).length,1);
  assert(!(await call('student-b','forumList')).posts.some(p=>p.id===thread.id));
  const notice=await call('teacher-a','announce',{classId:'a',title:'Hạn nộp bài',body:'Hoàn tất bài luyện tập vào thứ Sáu.'});
  await call('student-a','markNoticeRead',{id:notice.id});
  await call('student-b','markNoticeRead',{id:notice.id},404);
  assert((await call('student-a','dashboard')).announcements.find(a=>a.id===notice.id).read);
  const aiExam = await call('teacher-a', 'aiExamReview', { id: teacherExam.id });
  assert.match(aiExam.version, /^[a-f0-9]{12}$/);
  assert.equal(aiExam.review.items[0].reference, 1);
  await call('admin-qa', 'aiExamReview', { id: teacherExam.id });
  console.log('PASS: role routes, all sessions, role separation, historic results and AI scope/output');
}

if (process.argv[2] === '--test') {
  const server = spawn(process.execPath, [__filename, '--serve'], { stdio: ['ignore', 'pipe', 'inherit'] });
  server.stdout.once('data', () => verify().catch(error => {
    console.error(error);
    process.exitCode = 1;
  }).finally(() => server.kill()));
  server.once('exit', code => { if (code) process.exitCode = code; });
}

if (process.argv[2] === '--probe') {
  verify().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}

if(['--exercise-preview','--blackbox'].includes(process.argv[2])){
  const base='http://127.0.0.1:'+(process.env.STUDIO_PORT||D.port);
  (async()=>{
    const api=demo.client(base);
    await api.login('gv-demo');
    const result=await fetch(base+'/demo-blackbox',{method:'POST',headers:{Cookie:api.cookie('gv-demo')},signal:AbortSignal.timeout(45000)});
    assert.equal(result.status,200);
    const report=await result.json();
    console.table(report.cases);
    const passed=report.cases.filter(row=>row.passed).length;
    console.log(`${passed}/${report.cases.length} ca kiểm thử hộp đen đạt.`);
    process.exitCode=passed===report.cases.length?0:1;
  })().catch(error=>{console.error(error);process.exitCode=1;});
}
