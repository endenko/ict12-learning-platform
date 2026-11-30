'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {test}=require('node:test');
const {createRequire}=require('node:module');
const qaRequire=createRequire(path.join(__dirname,'../testing-tools/package.json'));
const {PGlite}=qaRequire('@electric-sql/pglite');
const {chromium}=qaRequire('playwright');
const {password,hash}=require('../lib/db');

const secret='local-class-access-test';
const pw='ICT12-Test!12456';
const port=Number(process.env.ICT12_TEST_PORT||38433);
const base='http://localhost:'+port;
const list=(rows,key='id')=>rows.map(row=>row[key]).sort();

test('12-account grade, access, scoring and browser audit',async t=>{
 const pg=new PGlite();
 const realFetch=globalThis.fetch;
 t.after(async()=>{globalThis.fetch=realFetch;await pg.close()});
 await pg.exec(`
  CREATE ROLE anon;
  CREATE ROLE authenticated;
  CREATE SCHEMA ict12_private;
  CREATE TABLE ict12_private.config(secret_hash text PRIMARY KEY);
  CREATE TABLE ict12_private.documents(
   collection text, id text, data jsonb NOT NULL, version int NOT NULL DEFAULT 1,
   updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(collection,id),
   CONSTRAINT documents_collection_check CHECK(collection IN ('users','classes'))
  );
 `);
 await pg.query('INSERT INTO ict12_private.config VALUES ($1)',[hash(secret)]);
 for(const migration of ['v3-teacher.sql','v3-teacher-2.sql','v4-learning.sql','v5-class-access.sql','v5-class-access.sql']){
  await pg.exec(fs.readFileSync(path.join(__dirname,'../migrations',migration),'utf8'));
 }
 const rpc=async(action,collection,id='',doc={},version=null,key=secret)=>{
  const result=await pg.query('SELECT ict12_private.access($1,$2,$3,$4,$5,$6) AS result',[key,action,collection,id,doc,version]);
  return result.rows[0].result;
 };
 await assert.rejects(rpc('list','users','',{},null,'invalid'),e=>e.code==='42501');
 const G=require('../lib/grade-course');
 const createdAt=new Date().toISOString(),passwordHash=password(pw);
 const names={
   10:['Nguyễn Minh Anh','Trần Quốc Bảo','Lê Khánh Linh'],
   11:['Phạm Ngọc Hà','Võ Đức Huy','Đặng Thu Trang'],
   12:['Hoàng Gia Hân','Bùi Quang Minh']
 };
 const roster=[
  {id:'qa-quan-tri',role:'admin',name:'Nguyễn Thanh An',className:''},
  ...[10,11,12].map((g,i)=>({id:'qa-teacher-'+g,role:'teacher',name:['Trần Thị Mai','Lê Văn Phúc','Phạm Ngọc Lan'][i],className:''})),
  ...[10,11,12].flatMap(g=>names[g].map((name,i)=>({id:'qa-student-'+g+'-'+(i+1),name,role:'student',className:g+'A9'})))
 ];
 assert.equal(roster.length,12);
 for(const actor of roster)await rpc('put','users',actor.id,{...actor,username:actor.id,password:passwordHash,createdAt,sessionVersion:actor.id,locked:false});
 for(const g of [10,11,12]){
  const id='qa-class-'+g;
  await rpc('put','classes',id,{id,name:g+'A9',ownerId:'qa-teacher-'+g,createdAt,disabled:false});
 }
 process.env.SUPABASE_URL='http://ict12-sql.test';
 process.env.SUPABASE_KEY='local-key';
 process.env.DB_SECRET=secret;
 process.env.LOCAL_DEV='1';
 process.env.PORT=String(port);
 globalThis.fetch=async(url,options)=>{
  if(String(url).startsWith('https://www.youtube.com/oembed?')){
   return String(url).includes('zzzzzzzzzz0')?Response.json({}, {status:404}):Response.json({title:'Bài 7',author_name:'Kiểm thử'});
  }
  if(String(url)!=='http://ict12-sql.test/rest/v1/rpc/ict12_access')return realFetch(url,options);
  const {p_secret,p_action,p_collection,p_id,p_data,p_version}=JSON.parse(options.body);
  try{return Response.json(await rpc(p_action,p_collection,p_id,p_data,p_version,p_secret))}
  catch(e){return Response.json({code:e.code,message:e.message},{status:e.code==='42501'?403:e.code==='PT409'?409:400})}
 };
 const httpServer=require('../server');
 t.after(()=>new Promise((resolve,reject)=>httpServer.close(error=>error?reject(error):resolve())));
 let server;
 for(let i=0;i<50&&!server;i++){
  try{server=(await realFetch(base+'/healthz')).ok}catch{await new Promise(resolve=>setTimeout(resolve,50))}
 }
 assert(server,'server health check');
 const cookies=new Map();
 async function call(actor,action,data={},expected=200){
  const response=await realFetch(base+'/api',{method:'POST',headers:{'Content-Type':'application/json',Cookie:cookies.get(actor)||''},body:JSON.stringify({action,data})});
  const result=await response.json();
  assert.equal(response.status,expected,action+' for '+actor+': '+JSON.stringify(result).slice(0,250));
  if(response.headers.has('set-cookie'))cookies.set(actor,response.headers.get('set-cookie').split(';')[0]);
  return result;
 }
 for(const actor of roster){
  const {user}=await call(actor.id,'login',{username:actor.id,password:pw});
  assert.equal(user.name,actor.name);assert.equal(user.role,actor.role);
 }
 console.log('12/12 accounts authenticated:',roster.map(x=>x.role+' '+x.name).join(' | '));
 const bank=require('../lib/engine').exams.concat(G.gradeExams);
 const tracked={};
 for(const g of [10,11,12]){
  const teacher='qa-teacher-'+g, own='qa-class-'+g, other=g===12?10:g+1;
  const portal=await call(teacher,'portalData');
  assert.deepEqual(list(portal.classes),[own]);
  assert.deepEqual(portal.students.map(s=>s.name).sort(),[...names[g]].sort());
  assert.equal(portal.classes[0].students,names[g].length);
  await call(teacher,'classStats',{classId:'qa-class-'+other},404);
  await call(teacher,'studentReport',{id:'qa-student-'+other+'-1'},404);
  const examId=g===10?'grade-10-lesson-20-1':g===11?'grade-11-lesson-14-1':'lesson-1';
  const exam=bank.find(e=>e.id===examId);assert(exam);
  const spec={classId:own,examId,opensAt:new Date(Date.now()-60000).toISOString(),closesAt:new Date(Date.now()+3600000).toISOString(),attemptLimit:1,showAnswers:'after_submit'};
  const invalidGrade=g===12?'grade-10-lesson-1-1':'lesson-1';
  await call(teacher,'assignmentSave',{...spec,examId:invalidGrade},400);
  await call(teacher,'assignmentSave',{...spec,classId:'qa-class-'+other},404);
  await call(teacher,'assignmentSave',spec);
  for(const a of roster.filter(a=>a.className===g+'A9')){
    const id=a.id;
    const db=await call(id,'dashboard');
    assert(db.exams.some(e=>e.id===examId));
    assert.equal((await call(id,'learnData')).progress.length,g===10?34:g===11?31:28);
    assert(db.exams.every(e=>e.grade===g));
    if(g<12)assert(db.exams.length>=165);
    const lessonId=g===10?1020:g===11?1114:1;
    if(g<12){
      const theory=await call(id,'gradeTheory');
      assert.equal(theory.lessons.length,g===10?34:31);
      assert.equal(theory.lessons[0].grade,g);
      assert.equal('answer' in theory.lessons[0].checks[0],false);
      await call(id,'learnProgress',{lesson:1,readPct:99},404);
      const save=await call(id,'learnProgress',{lesson:lessonId,readPct:85,sections:['s1','s2']});
      assert.equal(save.progress.read,85);
    }
    await call(id,'portalData',{},403);
    await call(id,'start',{examId:invalidGrade},404);
    const aSpec=db.assignments.find(a=>a.examId===examId);
    assert(aSpec);
    let state=await call(id,'start',{examId,assignmentId:aSpec.id});
    const attemptId=state.attempt.id;
    tracked[g] ||= {id,attemptId,teacher};
    const rated={NB:{total:0,correct:0},TH:{total:0,correct:0},VD:{total:0,correct:0}};
    while(state.step){
      const step=state.step;
      assert.equal('answer' in step,false);
      const question=exam[step.type].find(q=>q.id===step.id);
      let value;
      if(step.type==='mcq')value=step.options.indexOf(question.options[question.answer]);
      else value=question.statements['abcd'.indexOf(step.label.toLowerCase())]?.answer ?? null;
      const shouldAnswer=!(id.endsWith('-2')&&step.index%2===0);
      rated[step.level].total++;
      state=await call(id,'answer',{attemptId,index:step.index,value:shouldAnswer?value:null});
    }
    assert.equal(state.attempt.status,'submitted');
    for(const row of state.result.answers){
      if(row.correct)rated[row.level].correct++;
    }
    const actual=await call(id,'myReport');
    assert.equal(actual.report.summary.gradedCount,1);
    const totals=Object.fromEntries(Object.keys(rated).map(k=>[k,{total:0,correct:0}]));
    for(const m of actual.report.matrix)for(const k of Object.keys(totals)){
      totals[k].total+=m.cells[k].total;totals[k].correct+=m.cells[k].correct;
    }
    assert.deepEqual(totals,rated);
    if(g<12&&id.endsWith('-1'))assert.equal(state.result.score,10);
    if(g<12&&id.endsWith('-2'))assert(state.result.score>0&&state.result.score<10);
    const teacherReport=await call(teacher,'studentReport',{id});
    assert.equal(teacherReport.report.student.name,a.name);
    assert.equal(teacherReport.report.summary.gradedCount,1);
    await call('qa-teacher-'+other,'attemptDetail',{id:attemptId},404);
    console.log('PASS student HTTP',g,a.name,state.result.score,JSON.stringify(rated));
  }
  const {analytics}=await call(teacher,'classStats',{classId:own});
  assert.equal(analytics.summary.students,names[g].length);
  assert.equal(analytics.summary.attempts,names[g].length);
  const admin=await call('qa-quan-tri','classStats',{classId:own});
  assert.deepEqual(admin.analytics.summary,analytics.summary);
  console.log('PASS teacher scope / administrator',g,names[g].length);
 }
 const overview=await call('qa-quan-tri','adminOverview');
 assert.deepEqual(overview.counts,{students:8,teachers:3,classes:3,missingOwners:0});
 assert.deepEqual(overview.byGrade.map(row=>[row.grade,row.classes,row.students]),[[10,1,3],[11,1,3],[12,1,2]]);
 await call('qa-teacher-10','adminOverview',{},403);
 await call('qa-student-10-1','adminOverview',{},403);
 await call('qa-teacher-11','adminSettings',{section:'examSettings'},403);
 const config=await call('qa-quan-tri','adminSettings',{section:'curriculum'});
 assert.equal(config.lessons.filter(l=>l.id<=28).length,28);
 assert(config.exams.some(e=>e.id==='midterm-1'));
 assert(config.exams.every(e=>e.grade===12));
 const teacher10='qa-teacher-10', student10='qa-student-10-1';
 const dashboard10=await call(teacher10,'teachingOverview');
 assert.equal(dashboard10.classCount,1);
 assert.equal(dashboard10.progress.count,1);
 assert.equal(dashboard10.progress.submitted,3);
 assert.equal(dashboard10.progress.assignments[0].eligible,3);
 assert.equal((await call('qa-teacher-11','assignmentProgress')).assignments[0].className,'11A9');
 await call(student10,'assignmentProgress',{},403);
 const exercise={id:'qa-exercise-10',ownerId:teacher10,classId:'qa-class-10',className:'10A9',title:'Thực hành vòng lặp',materialKind:'exercise',grade:10,body:'Viết vòng lặp Python',createdAt};
 await rpc('put','announcements',exercise.id,exercise);
 await call(student10,'exerciseSubmit',{materialId:exercise.id,body:'for i in range(5): print(i)'});
 assert.equal((await call(teacher10,'reviewQueue')).total,1);
 assert.equal((await call('qa-teacher-11','reviewQueue')).total,0);
 assert.equal((await call('qa-quan-tri','reviewQueue')).total,1);
 const {rows}=await call(teacher10,'exerciseInbox',{materialId:exercise.id});
 assert.equal(rows.length,1);
 await call('qa-teacher-11','exerciseFeedback',{materialId:exercise.id,studentId:student10,submittedAt:rows[0].submittedAt,body:'Tốt'},404);
 await call(teacher10,'exerciseFeedback',{materialId:exercise.id,studentId:student10,submittedAt:rows[0].submittedAt,body:'Tốt'});
 assert.equal((await call(teacher10,'reviewQueue')).total,0);
 assert.equal((await call(student10,'exerciseWork',{materialId:exercise.id})).work.feedback,'Tốt');
 await call(student10,'exerciseSubmit',{materialId:exercise.id,body:'for i in range(6): print(i)'});
 const all=await call('qa-quan-tri','portalData');
 assert.equal(all.classes.length,3);
 assert.equal(all.students.length,8);
 const dashboard=await call('qa-quan-tri','classStats');
 assert.equal(dashboard.analytics.summary.students,8);
 assert.equal(dashboard.analytics.summary.attempts,8);
 assert.match((await call('qa-quan-tri','classExport')).filename,/^phan-tich-lop-.*\.xlsx$/);
 if(process.env.GRADE_BROWSER==='1'){
  const browser=await chromium.launch({headless:true,args:['--disable-gpu','--disable-dev-shm-usage']});
  t.after(()=>browser.close());
  fs.mkdirSync('qa-evidence',{recursive:true});
  const errors=[];
  const page=await browser.newPage({viewport:{width:1440,height:1050},deviceScaleFactor:1});
  page.on('pageerror',e=>errors.push(e.message));
  async function signIn(actor,route){
   await page.context().clearCookies();
   await page.goto(base);
   await page.locator('#login-form').waitFor();
   assert.equal(await page.locator('[data-login-role]').count(),0);
   await page.locator('#username').fill(actor);
   await page.locator('#password').fill(pw);
   await page.locator('#login-form button[type="submit"]').click();
   await page.locator('#logout').waitFor();
   await page.waitForURL(base+'/'+route);
  }
  await signIn(tracked[10].id,'student');
  await page.getByRole('heading',{name:'Tin học 10',exact:true}).waitFor();
  await page.screenshot({path:'qa-evidence/tin-hoc-10.png'});
  await page.locator('[data-route-topic="E"]').click();
  await page.locator('[data-open="1020"]').click();
  await page.getByRole('heading',{name:'Vòng lặp for',exact:true}).waitFor();
  await page.locator('nav[aria-label="Các bước trong bài"]').waitFor();
  await page.screenshot({path:'qa-evidence/tin-hoc-10-bai-hoc.png'});
  await signIn(tracked[11].id,'student');
  await page.getByRole('heading',{name:'Tin học 11',exact:true}).waitFor();
  await page.locator('[data-route-topic="D"]').click();
  await page.screenshot({path:'qa-evidence/tin-hoc-11.png'});
  await signIn('qa-student-11-2','student');
  await page.getByRole('heading',{name:'Tin học 11',exact:true}).waitFor();
  await page.locator('.study-nav-more summary').click();
  await page.locator('[data-tab="report"]').click();
  await page.getByRole('heading',{name:'Radar năng lực'}).waitFor();
  await page.locator('.assessment-value').waitFor();
  await page.locator('.assessment-radar').screenshot({path:'qa-evidence/radar-hoc-sinh.png'});
  await signIn(tracked[10].teacher,'teacher');
  await page.getByRole('heading',{name:/Xin chào/}).waitFor();
  await page.getByText('3/3 đã nộp',{exact:true}).waitFor();
  await page.locator('[data-pv="grading"]').click();
  await page.getByRole('button',{name:/Thực hành vòng lặp/}).click();
  await page.getByLabel('Nhận xét',{exact:true}).fill('Đúng cú pháp Python.');
  await page.getByRole('button',{name:'Gửi nhận xét'}).click();
  await page.getByText('0 bài chờ nhận xét',{exact:true}).waitFor();
  await page.locator('[data-pv="students"]').click();
  await page.getByText(names[10][0],{exact:true}).first().waitFor();
  assert.equal(await page.getByText(names[11][0],{exact:true}).count(),0);
  await page.screenshot({path:'qa-evidence/giao-vien-lop-10.png'});
  await signIn('qa-quan-tri','admin');
  await page.getByRole('heading',{name:'Tổng quan nhà trường',exact:true}).waitFor();
  await page.screenshot({path:'qa-evidence/quan-tri.png'});
  await page.locator('[data-pv="settings"]').click();
  await page.locator('[data-settings="examSettings"]').click();
  await page.locator('#admin-exam-grade').selectOption('10');
  await page.locator('#admin-exam-query').fill('vong lap for');
  await page.getByText('Hiển thị 5 / 5 đề').waitFor();
  await page.locator('[data-settings-back]').click();
  await page.locator('[data-settings="curriculum"]').click();
  await page.locator('#curriculum-form [data-lesson-semester]').first().waitFor();
  assert.equal(await page.locator('#curriculum-form [data-lesson-semester]').count(),28);
  await page.locator('[data-pv="classes"]').click();
  await page.getByText('10A9',{exact:true}).first().waitFor();
  assert.deepEqual(errors,[]);
  console.log('PASS browser and screenshots');
 }
});
