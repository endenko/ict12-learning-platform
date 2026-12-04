'use strict';
const assert=require('node:assert/strict');
const D=require('./demo-fixtures.cjs');

function client(base){
 const cookies=new Map();
 async function request(id,action,data={}){
  const cookie=cookies.get(id);
  const response=await fetch(base+'/api',{
   method:'POST',headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},
   body:JSON.stringify({action,data}),signal:AbortSignal.timeout(12000)
  });
  const session=response.headers.get('set-cookie');
  if(session)cookies.set(id,session.split(';')[0]);
  return {status:response.status,body:await response.json()};
 }
 async function call(id,action,data){
  const {status,body}=await request(id,action,data);
  assert.equal(status,200,`${id} ${action}: ${body.error||status}`);
  return body;
 }
 const login=(id,password=D.password)=>call(id,'login',{username:id,password});
 return {request,call,login,cookie:id=>cookies.get(id)};
}

const closeTime=()=>new Date(Date.now()+7*86400000).toISOString();
async function assign(api,owner,cls,exam,showAnswers='after_submit'){
 const {assignments}=await api.call(owner,'portalData');
 const prior=assignments.find(row=>row.examId===exam.id&&row.className===cls.name&&!row.disabled);
 if(prior)return prior.id;
 const {id}=await api.call(owner,'assignmentSave',{classId:cls.id,examId:exam.id,attemptLimit:1,
  opensAt:new Date(Date.now()-60000).toISOString(),closesAt:closeTime(),showAnswers});
 return id;
}

async function complete(api,id,exam,assignmentId,digits,sequence,{answersHidden=false,allowBlanks=true}={}){
 const current=await api.call(id,'dashboard');
 const prior=current.attempts.find(a=>a.assignmentId===assignmentId&&a.status==='submitted');
 if(prior)return;
 const grades=Object.fromEntries(exam.topics.map((topic,i)=>[topic,Number(digits[i])]));
 const answers=new Map();
 for(const topic of exam.topics){
  exam.mcq.filter(q=>q.topic===topic).forEach((q,i,group)=>{
   const position=(i+sequence)%group.length;
   answers.set(q.id,{q,correct:position<grades[topic],blank:allowBlanks&&!['A','B'].includes(topic)&&position===group.length-1&&(sequence+i)%3===0});
  });
 }
 let state=await api.call(id,'start',{examId:exam.id,assignmentId});
 const attemptId=state.attempt.id;
 assert.equal(state.step.total,exam.mcq.length);
 while(state.step){
  const step=state.step,{q,correct,blank}=answers.get(step.id);
  assert.equal(step.answer,undefined);
  const key=step.options.indexOf(q.options[q.answer]);
  assert(key>=0);
  const value=correct?key:blank?null:(key+1)%step.options.length;
  state=await api.call(id,'answer',{attemptId,index:step.index,value});
 }
 const correct=Object.values(grades).reduce((a,b)=>a+b,0);
 assert.equal(state.result.score,Math.round(correct/exam.mcq.length*1000)/100);
 assert.equal(state.result.answersHidden,answersHidden);
}

async function seed(base){
 const api=client(base);
 await api.login('gv-demo');
 await api.login('gv-blackbox');
 const assignments=new Map();
 for(const exam of [D.core,D.survey,D.followup,D.hidden]){
  assignments.set(exam.id,await assign(api,'gv-demo',D.className,exam,exam===D.hidden?'after_close':'after_submit'));
 }
 await assign(api,'gv-demo',D.practiceClass,D.core);
 await assign(api,'gv-blackbox',D.probeClass,D.probe);
 const theory=require('../public/theory.json').lessons;
 for(const [i,id] of D.students.entries()){
  const [core,survey,followup,lessons]=D.profiles[i];
  await api.login(id);
  await complete(api,id,D.core,assignments.get(D.core.id),core,i);
  await complete(api,id,D.survey,assignments.get(D.survey.id),survey,i+1);
  if(followup)await complete(api,id,D.followup,assignments.get(D.followup.id),followup,i+2);
  if(id==='hs08')await complete(api,id,D.hidden,assignments.get(D.hidden.id),'222',i,{answersHidden:true});
  for(const lesson of theory.slice(0,lessons)){
   for(const [index,check] of lesson.checks.entries()){
    const choice=(index+i)%4===3?(check.answer+1)%check.options.length:check.answer;
    await api.call(id,'learnProgress',{lesson:lesson.id,readPct:100,check:{index,choice}});
   }
  }
  await api.call(id,'learnProgress',{lesson:theory[lessons].id,readPct:25+i*4});
 }
 const exerciseTitle='Thực hành HTML · Tạo danh sách';
 const {announcements}=await api.call('gv-demo','portalData');
 const materialId=announcements.find(item=>item.title===exerciseTitle)?.id ||
  (await api.call('gv-demo','teachingPublish',{classId:D.className.id,grade:12,kind:'exercise',title:exerciseTitle,
   draft:{body:'Tạo một danh sách có thứ tự gồm ba bước chuẩn bị bài học.',questions:[]}})).id;
 for(const id of ['hs02','hs04','hs06']){
  if(!(await api.call(id,'exerciseWork',{materialId})).work)
   await api.call(id,'exerciseSubmit',{materialId,body:'Em đã dùng danh sách có thứ tự để trình bày ba bước.'});
 }
 const {rows}=await api.call('gv-demo','exerciseInbox',{materialId});
 const work=rows.find(row=>row.userId==='hs02');
 if(!work.feedback)await api.call('gv-demo','exerciseFeedback',{materialId,studentId:'hs02',submittedAt:work.submittedAt,body:'Đạt yêu cầu. Em có thể bổ sung tiêu đề cho danh sách.'});
}

function matrixFingerprint(rows){
 return rows.filter(r=>r.total).map(r=>[r.topic,r.correct,r.total,r.wrong,r.blank,r.band]);
}

async function blackbox(base){
 const api=client(base), cases=[];
 async function check(name,expected,observe){
  try{
   const actual=await observe();
   cases.push({name,expected,actual,passed:JSON.stringify(actual)===JSON.stringify(expected)});
  }catch(error){cases.push({name,expected,actual:error.message,passed:false});}
 }
 await check('Chưa đăng nhập, báo cáo cá nhân trả HTTP 401',401,async()=>(await api.request('', 'myReport')).status);
 await check('Đăng nhập đúng vai trò học sinh, giáo viên và quản trị','student / teacher / admin',async()=>{
  const roles=[];
  for(const id of ['hs05','gv-demo','qtv-demo'])roles.push((await api.login(id)).user.role);
  await api.login('gv-blackbox');
  return roles.join(' / ');
 });
 await check('Tất cả 12 hồ sơ có bài đã chấm và radar đủ 7 chủ đề',12,async()=>{
  let verified=0;
  for(const id of D.students){
   if(id!=='hs05')await api.login(id);
   const {report}=await api.call(id,'myReport');
   const {progress}=await api.call(id,'dashboard');
   if(report.summary.gradedCount>=2&&progress.count>=2&&report.matrix.filter(r=>r.band).length===7)verified++;
  }
  return verified;
 });
 await check('Hồ sơ 12 em có cấu hình radar và kết quả khác nhau',12,async()=>{
  const signatures=new Set();
  for(const id of D.students){
   const {report}=await api.call(id,'myReport');
   signatures.add(JSON.stringify(matrixFingerprint(report.matrix)));
  }
  return signatures.size;
 });
 await check('Điểm và mức đánh giá của hs05','5,83/10 · Đạt',async()=>{
  const {report}=await api.call('hs05','myReport');
  return `${report.summary.recentAverage.toLocaleString('vi-VN')}/10 · ${report.summary.rating}`;
 });
 await check('Tiến độ tự học của hs01 và hs08 khác nhau',[4,1],async()=>{
  const counts=[];
  for(const id of ['hs01','hs08'])counts.push((await api.call(id,'learnData')).progress.filter(row=>row.complete).length);
  return counts;
 });
 await check('Học sinh chỉ xem báo cáo của mình, truy cập hồ sơ người khác bị từ chối',403,async()=>
  (await api.request('hs05','studentReport',{id:'hs01'})).status);
 await check('Giáo viên ngoài lớp không xem được số liệu 12A1',404,async()=>
  (await api.request('gv-blackbox','classStats',{classId:D.className.id})).status);
 await check('Bài chưa công bố vẫn có điểm, không hiển thị câu trả lời hay cộng vào ma trận',[5,true,0,24],async()=>{
  const {attempts}=await api.call('hs08','dashboard');
  const hidden=attempts.find(a=>a.examId===D.hidden.id);
  const {result}=await api.call('hs08','review',{attemptId:hidden.id});
  const {report}=await api.call('hs08','myReport');
  return [result.score,result.answersHidden,result.answers.length,report.matrix.reduce((sum,row)=>sum+row.total,0)];
 });
 await check('Thống kê đề A/B/D có 12 bài, số học sinh trả lời sai mỗi chủ đề là duy nhất',[12,9,9],async()=>{
  const {analytics}=await api.call('gv-demo','classStats',{classId:D.className.id,examId:D.core.id});
  return [analytics.summary.attempts,...['A','B'].map(topic=>analytics.matrix.find(row=>row.topic===topic).wrongStudents)];
 });
 await check('Giáo viên và quản trị nhận cùng dữ liệu ma trận của một lớp',true,async()=>{
  const data={classId:D.className.id,examId:D.core.id};
  const teacher=(await api.call('gv-demo','classStats',data)).analytics.matrix;
  const admin=(await api.call('qtv-demo','classStats',data)).analytics.matrix;
  return JSON.stringify(teacher)===JSON.stringify(admin);
 });
 await check('Xuất báo cáo lớp tạo tệp Excel',true,async()=>{
  const {base64}=await api.call('gv-demo','classExport',{classId:D.className.id,examId:D.core.id});
  return Buffer.from(base64,'base64').subarray(0,2).toString()==='PK';
 });
 await check('Luồng HTTP từ nhận đề đến chấm và xếp hạng khi nộp sớm',[12,true,0,'Chưa đạt',12],async()=>{
  await api.login('bb-hs');
  const {assignments}=await api.call('bb-hs','dashboard');
  const assignment=assignments.find(a=>a.examId===D.probe.id);
  const initial=await api.call('bb-hs','start',{examId:assignment.examId,assignmentId:assignment.id});
  const {attempt}=initial;
  await api.call('bb-hs','answer',{attemptId:attempt.id,index:initial.step.index,value:null});
  const {result}=await api.call('bb-hs','submit',{attemptId:attempt.id});
  const {report}=await api.call('bb-hs','myReport');
  return [initial.step.total,initial.step.answer===undefined,result.score,report.summary.rating,report.matrix.reduce((sum,row)=>sum+row.blank,0)];
 });
 return {cases,at:new Date().toISOString()};
}

module.exports={client,seed,blackbox,assign,complete};
