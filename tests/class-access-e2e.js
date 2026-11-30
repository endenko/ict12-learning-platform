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
const port=Number(process.env.ICT12_TEST_PORT||38412);
const base='http://localhost:'+port;
const list=(rows,key='id')=>rows.map(row=>row[key]).sort();

test('class access, reports, scoring and browser workflows',async t=>{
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
 const createdAt=new Date().toISOString(),passwordHash=password(pw);
 for(const [id,role,className=''] of [
  ['ict-admin','admin'],['teacher-anh','teacher'],['teacher-binh','teacher'],['teacher-chi','teacher'],
  ['student-an','student','12A1'],['student-bao','student','12A2']
 ]){
  await rpc('put','users',id,{id,username:id,name:id,role,className,password:passwordHash,createdAt,sessionVersion:id,locked:false});
 }
 for(const [id,name,ownerId] of [['class-a','12A1','teacher-anh'],['class-b','12A2','teacher-binh']]){
  await rpc('put','classes',id,{id,name,ownerId,createdAt,disabled:false});
 }
 const attempts=[
  ['an-current','lesson-1','12A1',8],['an-current2','lesson-2','12A1',4],
  ['an-former','lesson-1','12A2',2]
 ];
 for(const [id,examId,className,score] of attempts){
  const question={id:'seed-'+examId,index:0,type:'mcq',topic:'A',lesson:examId==='lesson-1'?1:2,question:'Câu kiểm thử',options:['A','B','C','D'],answer:0,selected:0,correct:true};
  await rpc('put','attempts',id,{id,userId:'student-an',name:'An',className,examId,status:'submitted',startedAt:createdAt,finishedAt:createdAt,
    steps:[],result:{raw:score,max:10,score,answers:[question]}});
  await rpc('put','violations','v-'+id,{id:'v-'+id,userId:'student-an',attemptId:id,kind:'tab',at:createdAt});
 }
 const cls=await rpc('get','classes','class-a');
 const forbiddenDoc={...cls,reportViewerIds:['teacher-chi']};
 delete forbiddenDoc._version;
 await assert.rejects(rpc('scoped_put','classes',cls.id,{actor:'teacher-anh',doc:forbiddenDoc},cls._version),e=>e.code==='42501');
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
 const admin='ict-admin',owner='teacher-anh',viewer='teacher-binh',outside='teacher-chi',an='student-an',bao='student-bao';
 await call('anon','portalData',{},401);
 for(const actor of [admin,owner,viewer,outside,an,bao])await call(actor,'login',{username:actor,password:pw});
 await t.test('admin grants, validates and revokes access and teachers cannot delegate',async()=>{
  const state=(await call(admin,'portalData')).classes.find(c=>c.id==='class-a');
  await call(owner,'classOwner',{classId:'class-a',reportViewerIds:[outside]},403);
  await call(admin,'classOwner',{classId:'class-a',reportViewerIds:[an]},400);
  await call(admin,'classOwner',{classId:'class-a',accessVersion:state.accessVersion,reportViewerIds:[owner,viewer,viewer]});
  await call(admin,'classOwner',{classId:'class-a',accessVersion:state.accessVersion,reportViewerIds:[]},409);
  assert.deepEqual((await rpc('get','classes','class-a')).reportViewerIds,[viewer]);
  const p=await call(viewer,'portalData');
  assert.deepEqual(list(p.classes),['class-a','class-b']);
  assert.equal(p.classes.find(c=>c.id==='class-a').canManage,false);
  assert.equal(p.classes.find(c=>c.id==='class-b').canManage,true);
  assert(!('reportViewerIds' in p.classes[0]));
  await call(an,'portalData',{},403);
  await call(outside,'classStats',{classId:'class-a'},404);
 });
 await t.test('read-only teacher sees the correct reports and cannot change class or student data',async()=>{
  const {analytics}=await call(viewer,'classStats',{classId:'class-a'});
  assert.equal(analytics.summary.attempts,2);
  assert.equal(analytics.summary.average,6);
  assert.equal(analytics.summary.median,6);
  assert.equal(analytics.ranking[0].violations,2);
  assert.deepEqual((await call(viewer,'classStats',{grade:'10'})).classes,[]);
  assert((await call(viewer,'classStats',{grade:'12'})).classes.includes('12A1'));
  const filtered=(await call(admin,'classStats',{classId:'class-a',examId:'lesson-1'})).analytics;
  assert.equal(filtered.ranking[0].average,8);
  assert.equal(filtered.ranking[0].violations,1);
  const rep=(await call(viewer,'studentReport',{id:an})).report;
  assert.deepEqual(list(rep.attempts),['an-current','an-current2']);
  assert.equal(rep.canManage,false);
  assert.equal((await call(viewer,'learnClass',{classId:'class-a'})).students[0].lessonExams,2);
  assert(Buffer.from((await call(viewer,'classExport',{classId:'class-a'})).base64,'base64').subarray(0,2).equals(Buffer.from('PK')));
  await call(viewer,'attemptDetail',{id:'an-current'});
  await call(viewer,'review',{attemptId:'an-former'},404);
  await call(owner,'studentReport',{id:bao},404);
  await call(bao,'review',{attemptId:'an-current'},404);
  assert.equal((await call(an,'myReport')).report.attempts.length,3);
  assert.equal((await call(admin,'studentReport',{id:an})).report.attempts.length,3);
  for(const [action,data] of [
   ['classSave',{id:'class-a',name:'12A1'}],['classArchive',{id:'class-a',archived:true}],
   ['studentsImport',{classId:'class-a',rows:[{name:'Một học sinh'}]}],['studentMove',{classId:'class-b',ids:[an]}],
   ['studentRename',{id:an,name:'Fail'}],['studentReset',{id:an}],['studentLock',{id:an,locked:true}],
   ['noteAdd',{studentId:an,text:'Fail'}],['assignmentSave',{classId:'class-a'}],
   ['announce',{classId:'class-a'}],['materialSave',{lesson:1,classIds:['class-a']}],['studyTaskSave',{lesson:1,classId:'class-a'}],
   ['teachingDraft',{classId:'class-a'}],['teachingPublish',{classId:'class-a'}]
  ])await call(viewer,action,data,403);
  const raw=await rpc('get','users',an);
  const doc={...raw,name:'Fail'};
  delete doc._version;
  await assert.rejects(rpc('scoped_put','users',an,{actor:viewer,doc},raw._version),e=>e.code==='42501');
 });
 await t.test('delegated reports show practice submissions without granting feedback rights',async()=>{
  const task=await call(owner,'teachingPublish',{classId:'class-a',grade:12,kind:'exercise',title:'Bài thực hành thử nghiệm',draft:{body:'Giải thích các bước thực hành.',questions:[]}});
  const materialId=task.id;
  await call(an,'exerciseSubmit',{materialId,body:'Bài làm của học sinh'});
  const [[work],ownerInbox]=await Promise.all([call(viewer,'exerciseInbox',{materialId}).then(result=>{
   assert.equal(result.canManage,false);
   return result.rows;
  }),call(owner,'exerciseInbox',{materialId})]);
  assert.equal(work.userId,an);
  assert.equal(ownerInbox.canManage,true);
  const feedback={materialId,studentId:an,submittedAt:work.submittedAt,body:'Nhận xét của giáo viên'};
  await call(viewer,'exerciseFeedback',feedback,403);
  await call(outside,'exerciseInbox',{materialId},404);
  await call(bao,'exerciseWork',{materialId},404);
  await call(owner,'exerciseFeedback',feedback);
  assert.equal((await call(an,'exerciseWork',{materialId})).work.feedback,feedback.body);
 });
 await t.test('owner workflows save to SQL and student submits a graded assignment',async()=>{
  const testClass=(await call(owner,'classSave',{name:'12A3',schoolYear:'2026–2027'})).id;
  const [imported]=(await call(owner,'studentsImport',{classId:testClass,rows:[{name:'Nguyễn Trần Hoa',username:'qa-hoa'}]})).results;
  assert.equal(imported.className,'12A3');
  await call('qa-hoa','login',{username:imported.username,password:imported.password});
  await call(owner,'studentRename',{id:imported.username,name:'Nguyễn Hoa'});
  await call(owner,'studentMove',{classId:'class-a',ids:[imported.username]});
  assert.equal((await call('qa-hoa','me')).user.className,'12A1');
  await call(owner,'studentLock',{id:imported.username,locked:true});
  await call('qa-hoa','me',{},401);
  await call(owner,'studentLock',{id:imported.username,locked:false});
  const reset=await call(owner,'studentReset',{id:imported.username});
  await call('qa-hoa','login',{username:imported.username,password:reset.password});
  const note=(await call(owner,'noteAdd',{studentId:an,text:'Ghi chú kiểm thử'})).note;
  assert.equal((await call(viewer,'studentReport',{id:an})).report.notes.length,0);
  await call(owner,'noteDelete',{id:note.id});
  const ann=await call(owner,'announce',{classId:'class-a',title:'Thông báo thử',body:'Nội dung thử'});
  assert((await call(an,'dashboard')).announcements.some(a=>a.id===ann.id));
  assert(!(await call(bao,'dashboard')).announcements.some(a=>a.id===ann.id));
  await call(owner,'announceDelete',{id:ann.id});
  const dueAt=new Date(Date.now()+3600000).toISOString();
  const task=(await call(owner,'studyTaskSave',{classId:'class-a',lesson:1,dueAt})).task;
  assert((await call(an,'learnData')).tasks.some(x=>x.id===task.id));
  await call(an,'learnProgress',{lesson:1,readPct:90,card:{index:0,known:true},check:{index:0,choice:0}});
  assert.equal((await call(an,'learnData')).progress[0].read,90);
  await call(owner,'studyTaskClose',{id:task.id});
  const material=(await call(owner,'materialSave',{lesson:1,classIds:['class-a'],title:'Tài liệu thử',html:'<p>Chi tiết</p>'})).material;
  assert((await call(an,'learnData')).materials.some(x=>x.id===material.id));
  assert(!(await call(bao,'learnData')).materials.some(x=>x.id===material.id));
  await call(owner,'materialDelete',{id:material.id});
  const video=(await call(owner,'videoCheck',{url:'https://youtu.be/W5sviVD_ALg'})).video;
  await call(owner,'learnVideosSave',{lesson:1,items:[video]});
  await call(owner,'videoCheck',{url:'https://youtu.be/zzzzzzzzzz0'},400);
  await call(owner,'learnVideosSave',{lesson:1,scope:'global',items:[]},403);
  const assignment=await call(owner,'assignmentSave',{classId:'class-a',examId:'lesson-1',opensAt:new Date(Date.now()-60000).toISOString(),closesAt:dueAt,attemptLimit:5,showAnswers:'never'});
  await call(bao,'start',{examId:'lesson-1',assignmentId:assignment.id},403);
  const started=await call(an,'start',{examId:'lesson-1',assignmentId:assignment.id});
  assert.equal(started.attempt.status,'active');
  await call(an,'violation',{attemptId:started.attempt.id,kind:'blur'});
  await call(an,'answer',{attemptId:started.attempt.id,index:0,value:0});
  const submitted=await call(an,'submit',{attemptId:started.attempt.id});
  assert.equal(submitted.attempt.status,'submitted');
  assert.equal(submitted.result.answersHidden,true);
  assert.equal((await call(owner,'review',{attemptId:started.attempt.id})).result.answersHidden,false);
  const pending=await call(an,'start',{examId:'lesson-1',assignmentId:assignment.id});
  await call(owner,'assignmentClose',{id:assignment.id});
  await call(an,'submit',{attemptId:pending.attempt.id},403);
  assert.equal((await rpc('get','attempts',pending.attempt.id)).status,'closed');
  assert.equal((await call(an,'review',{attemptId:started.attempt.id})).result.answersHidden,true);
  await call(owner,'classArchive',{id:testClass,archived:true});
  await call(owner,'classArchive',{id:testClass,archived:false});
 });
 await t.test('browser saves and revokes a grant, verifies student and teacher screens',{skip:process.env.ICT12_SKIP_BROWSER==='1'},async()=>{
  const browser=process.env.ICT12_BROWSER_CDP
   ?await chromium.connectOverCDP(process.env.ICT12_BROWSER_CDP)
   :await chromium.launch({executablePath:process.env.ICT12_BROWSER||undefined,headless:true});
  try{
   const errors=[];
   async function logIn(actor,route){
    const page=await browser.newPage({viewport:{width:1280,height:900}});
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(base+route);
    await page.locator('#username').fill(actor);
    await page.locator('#password').fill(pw);
    await page.locator('#login-form button').first().click();
    return page;
   }
   const ap=await logIn(admin,'/admin');
   await ap.getByRole('button',{name:'Vận hành & giáo viên',exact:true}).click();
   await ap.locator('[data-pv=classes]').click();
   await ap.locator('[data-caccess=class-a]').click();
   const dlg=ap.locator('dialog');
   await dlg.locator('[name=viewer][value=teacher-chi]').check();
   await dlg.getByRole('button',{name:'Lưu phân quyền'}).click();
   await dlg.waitFor({state:'hidden'});
   const vp=await logIn(outside,'/teacher');
   await vp.locator('[data-pv=classes]').click();
   await vp.locator('[data-cstats=class-a]').waitFor();
   assert.equal(await vp.locator('[data-carch=class-a]').count(),0);
   await vp.locator('[data-cstats=class-a]').click();
   await vp.locator('#an-out table').first().waitFor();
   const sp=await logIn(an,'/student');
   await sp.locator('[data-tab]').first().waitFor();
   for(const tab of ['theory','assignments']){
    await sp.locator('[data-tab='+tab+']').click();
   }
   await ap.locator('[data-caccess=class-a]').click();
   await dlg.locator('[name=viewer][value=teacher-chi]').uncheck();
   await dlg.getByRole('button',{name:'Lưu phân quyền'}).click();
   await dlg.waitFor({state:'hidden'});
   await call(outside,'classStats',{classId:'class-a'},404);
   assert.deepEqual(errors,[]);
  }finally{await browser.close()}
 });
 await t.test('ownership transfer is reflected on the next request',async()=>{
  await call(admin,'classOwner',{classId:'class-a',teacherId:viewer,reportViewerIds:[owner]});
  await call(owner,'studentLock',{id:an,locked:true},403);
  await call(viewer,'studentRename',{id:an,name:'An sau chuyển giao'});
  assert.equal((await call(admin,'studentReport',{id:an})).report.student.name,'An sau chuyển giao');
 });
});
