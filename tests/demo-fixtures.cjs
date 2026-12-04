'use strict';

const {exams}=require('../lib/engine');
const password='ICT12-Local-2026';
const port='38422';
const className={id:'local-preview',name:'12A1 Demo',ownerId:'gv-demo',disabled:false};
const practiceClass={...className,id:'local-practice',name:'12A2 Thực hành'};
const probeClass={...className,id:'local-blackbox',name:'12A3 Kiểm thử',ownerId:'gv-blackbox'};
const names=['Minh Anh','Hoàng Bảo','Gia Hân','Đức Huy','Thảo Linh','Quang Minh','Ngọc My','Khánh Ngân','Hải Nam','Thanh Phúc','Bảo Trân','Tuệ Vy'];
const students=names.map((_,i)=>'hs'+String(i+1).padStart(2,'0'));
const actors=[
 ['qtv-demo','admin','Quản trị viên Demo',''],
 ['gv-demo','teacher','Cô Khánh',''],
 ['gv-blackbox','teacher','Giáo viên kiểm thử',''],
 ['bb-hs','student','Học sinh kiểm thử hộp đen',probeClass.name],
 ...names.map((name,i)=>[students[i],'student',name,className.name]),
 ['hs13','student','Học sinh thực hành 1',practiceClass.name],
 ['hs14','student','Học sinh thực hành 2',practiceClass.name]
];
const bank=[...new Map(exams.flatMap(e=>e.mcq).map(q=>[q.id,q])).values()];
function exam(id,title,topics,levels,variant=0){
 const mcq=topics.flatMap(topic=>{
  const used=new Set();
  return levels.map(level=>{
   const pool=bank.filter(q=>q.topic===topic&&q.level===level&&!used.has(q.id));
   const question=pool[variant%pool.length];
   used.add(question.id);
   return question;
  });
 });
 return {id,title,topics,mcq,tf:[],kind:'custom',grade:12,open:true,custom:true,ownerId:'gv-demo',showAnswers:true,attemptLimit:1,maxViolations:3};
}
const core=exam('gv-demo-abc','Kiểm tra Tin học 12 · Chủ đề A, B và D',['A','B','D'],['NB','TH','VD','NB']);
const survey=exam('gv-demo-cefg','Kiểm tra Tin học 12 · Chủ đề C, E, F và G',['C','E','F','G'],['NB','TH','VD']);
const followup=exam('gv-demo-followup','Kiểm tra củng cố · Chủ đề A, B và D',['A','B','D'],['NB','TH','VD','NB'],5);
const hidden={...core,id:'gv-demo-after-close',title:'Kiểm tra Tin học 12 · Đáp án công bố sau hạn'};
const probe={...core,id:'gv-demo-blackbox',title:'Đề chuyên dùng cho kiểm thử hộp đen',ownerId:'gv-blackbox'};

// Each digit is the number of correct answers in the corresponding topic.
const profiles=[
 ['444','3333','444',4],['424','3232','434',3],['244','1323','244',3],
 ['323','2332','333',2],['331','1222','232',2],['222','1212',null,2],
 ['411','1012',null,1],['121','1110',null,1],['134','2121','234',2],
 ['302','3002',null,1],['043','0303','143',1],['102','1020',null,0]
];
module.exports={password,port,className,practiceClass,probeClass,students,actors,core,survey,followup,hidden,probe,profiles};
