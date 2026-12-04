'use strict';
const assert=require('node:assert/strict');
const D=require('./demo-fixtures.cjs');
const {client,assign,complete}=require('./demo-runner.cjs');
const {gradeExams,gradeIndex}=require('../lib/grade-course');

const classTitle='11A1 Demo theo tình huống';
const owner='gv-khoi11',viewer='gv-xem',emptyTeacher='gv-moi',admin='qtv-demo';
const teachers=[
 {username:owner,name:'Thầy Duy · Phụ trách khối 11'},
 {username:viewer,name:'Cô Yến · Xem báo cáo'},
 {username:emptyTeacher,name:'Thầy Phúc · Chưa nhận lớp'}
];
const profiles=[
 {username:'hs15',name:'Anh Khoa',plan:[1,5,4]},
 {username:'hs16',name:'Mai Phương',plan:[5,5,5]},
 {username:'hs17',name:'Ngọc Hà',plan:[0,1,1]},
 {username:'hs18',name:'Minh Triết',plan:[3,2,4],hidden:4},
 {username:'hs19',name:'An Nhiên',plan:[],lesson:true},
 {username:'hs20',name:'Tuấn Kiệt',plan:[]},
 {username:'hs21',name:'Hà My',plan:[5,4,1]},
 {username:'hs22',name:'Thiên Phúc',plan:[3,3,3]}
];
const exams=['grade-11-lesson-1-1','grade-11-lesson-6-1','grade-11-lesson-6-2','grade-11-lesson-6-3']
 .map(id=>gradeExams.find(exam=>exam.id===id));

async function activate(api,rows){
 for(const {username,password,error} of rows){
  assert(!error,username+': '+error);
  await api.login(username,password);
  await api.call(username,'changePassword',{oldPassword:password,password:D.password});
 }
}

async function seedScenarios(base){
 const api=client(base);
 // This guard keeps the fixture out of normal application and Supabase instances.
 const before=await fetch(base+'/demo-blackbox',{method:'GET',signal:AbortSignal.timeout(5000)});
 assert.equal(before.status,405,'Tác vụ chỉ chạy trên máy chủ demo cục bộ.');
 await api.login(admin);
 const {teachers:existingTeachers,students,classes}=await api.call(admin,'portalData');
 const newTeachers=teachers.filter(t=>!existingTeachers.some(row=>row.id===t.username));
 if(newTeachers.length)await activate(api,(await api.call(admin,'teacherCreate',{rows:newTeachers})).results);
 const cls=classes.find(c=>c.name===classTitle) ||
   {...await api.call(admin,'classSave',{name:classTitle,ownerId:owner}),name:classTitle};
 const newStudents=profiles.filter(p=>!students.some(row=>row.id===p.username));
 if(newStudents.length)await activate(api,(await api.call(admin,'studentsImport',{
  classId:cls.id,rows:newStudents.map(({username,name})=>({username,name}))
 })).results);
 const original=classes.find(c=>c.id===D.className.id);
 if(!original.reportViewerIds?.includes(viewer))await api.call(admin,'classOwner',{
  classId:original.id,accessVersion:original.accessVersion,reportViewerIds:[...(original.reportViewerIds||[]),viewer]
 });
 await api.login(owner);
 const assignments=[];
 for(const [i,exam] of exams.entries()){
  assignments.push(await assign(api,owner,cls,exam,i===3?'after_close':'after_submit'));
 }
 for(const [i,p] of profiles.entries()){
  await api.login(p.username);
  for(const [j,correct] of p.plan.entries())await complete(api,p.username,exams[j],assignments[j],String(correct),i+j);
  if(p.hidden!==undefined)await complete(api,p.username,exams[3],assignments[3],String(p.hidden),i,{answersHidden:true});
  if(p.lesson){
   for(const [index,choice] of gradeIndex[1101].answers.entries())
    await api.call(p.username,'learnProgress',{lesson:1101,readPct:100,check:{index,choice}});
  }
 }
 const {report}=await api.call(owner,'studentReport',{id:'hs15'});
 if(!report.notes.some(note=>note.text==='Điểm tăng từ 2 lên 10 và 8; tiếp tục ôn chủ đề A.'))
  await api.call(owner,'noteAdd',{studentId:'hs15',text:'Điểm tăng từ 2 lên 10 và 8; tiếp tục ôn chủ đề A.'});
 return verify(api,cls.id);
}

async function verify(api,classId){
 const getReport=async id=>(await api.call(id,'myReport')).report;
 const improved=await getReport('hs15'),strong=await getReport('hs16'),weak=await getReport('hs17'),hidden=await getReport('hs18'),studied=await getReport('hs19'),fresh=await getReport('hs20');
 assert.deepEqual(improved.timeline.map(a=>a.score),[2,10,8]);
 assert.equal(improved.summary.trend,'Tiến bộ');
 assert.equal(strong.summary.rating,'Giỏi');
 assert.equal(weak.summary.rating,'Chưa đạt');
 const {attempts}=await api.call('hs18','dashboard');
 const secretAttempt=attempts.find(a=>a.examId===exams[3].id);
 assert(secretAttempt);
 assert.equal((await api.call('hs18','review',{attemptId:secretAttempt.id})).result.answersHidden,true);
 assert.equal(hidden.matrix.reduce((n,row)=>n+row.total,0),15);
 assert.equal(studied.summary.gradedCount,0);
 assert((await api.call('hs19','learnData')).progress.some(row=>row.complete));
 assert.equal(fresh.summary.gradedCount,0);
 await api.login(viewer);
 await api.call(viewer,'classStats',{classId:D.className.id});
 assert.equal((await api.request(viewer,'assignmentSave',{classId:D.className.id,examId:D.core.id})).status,403);
 assert.equal((await api.request(viewer,'classStats',{classId})).status,404);
 await api.login(emptyTeacher);
 assert.equal((await api.call(emptyTeacher,'portalData')).classes.length,0);
 assert.equal((await api.call(owner,'classStats',{classId})).analytics.summary.students,8);
 return {newStudents:profiles.length,newTeachers:teachers.length,classTitle};
}

module.exports={seedScenarios};
if(require.main===module){
 seedScenarios('http://127.0.0.1:'+D.port).then(result=>console.log(result)).catch(err=>{console.error(err.message);process.exitCode=1;});
}
