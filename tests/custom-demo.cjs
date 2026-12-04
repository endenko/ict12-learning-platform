'use strict';
const assert=require('node:assert/strict');
const {TextDecoder}=require('node:util');
const {readFileSync}=require('node:fs');
const path=require('node:path');
const {client}=require('./demo-runner.cjs');

const supported={
 student:{list:'students',fields:['name','className']},
 teacher:{list:'teachers',fields:['name']},
 class:{list:'classes',fields:['note','schoolYear']}
};
const limits={name:100,className:50,note:200,schoolYear:20};

function prepare(changes,inventory){
 assert(Array.isArray(changes)&&changes.length<=100,'Cần một mảng gồm tối đa 100 dòng thay đổi.');
 const seen=new Set();
 return changes.map(change=>{
  assert(change&&typeof change==='object','Mỗi dòng phải là một đối tượng.');
  const {type,id}=change;
  assert(Object.hasOwn(supported,type),'Loại dòng hợp lệ: student, teacher, class.');
  assert(typeof id==='string'&&id.trim(),'Thiếu mã tài khoản hoặc tên lớp.');
  const {list,fields}=supported[type];
  const target=inventory[list].find(row=>type==='class'?row.name===id:row.id===id);
  assert(target,`Không tìm thấy ${type}: ${id}`);
  const key=type+':'+target.id;
  assert(!seen.has(key),`Gộp các thay đổi của ${id} vào một dòng.`);
  seen.add(key);
  const updates={};
  for(const [field,value] of Object.entries(change)){
   if(field==='type'||field==='id')continue;
   assert(fields.includes(field),`Trường ${field} không được hỗ trợ cho ${type}.`);
   assert(typeof value==='string',`${field} phải là chữ.`);
   const normalized=field==='name'?value.trim().replace(/\s+/g,' '):value.trim();
   assert((field==='note'||normalized.length>0)&&normalized.length<=limits[field],`${field} không hợp lệ.`);
   if((target[field]??'')!==normalized)updates[field]=normalized;
  }
  let destination;
  if(updates.className){
   destination=inventory.classes.find(row=>row.name===updates.className&&!row.disabled);
   assert(destination,`Không thấy lớp đang hoạt động: ${updates.className}`);
  }
  return {type,id,target,list,updates,destination};
 });
}

async function save(api,step){
 const {type,target,updates,destination}=step;
 if(type==='class')return api.call('qtv-demo','classSave',{
  id:target.id,name:target.name,note:updates.note??target.note??'',schoolYear:updates.schoolYear??target.schoolYear??''
 });
 if(type==='teacher')return api.call('qtv-demo','teacherUpdate',{id:target.id,name:updates.name});
 if(updates.name)await api.call('qtv-demo','studentRename',{id:target.id,name:updates.name});
 if(destination)await api.call('qtv-demo','studentMove',{ids:[target.id],classId:destination.id});
}

async function main(){
 const port=process.env.STUDIO_PORT||'38426';
 assert(/^[1-9]\d{0,4}$/.test(port)&&Number(port)<=65535,'Cổng local không hợp lệ.');
 const base='http://127.0.0.1:'+port;
 const status=await fetch(base+'/demo-blackbox',{signal:AbortSignal.timeout(1500)});
 assert.equal(status.status,405,'Mục 9 cần máy chủ demo cục bộ đang chạy.');
 const mode=process.argv[2];
 assert(['--preview','--apply'].includes(mode),'Chọn --preview hoặc --apply.');
 const file=path.resolve(process.argv[3]||path.join(__dirname,'../tuy-chinh-kiem-thu.cjs'));
 // Catch accidental ANSI saves in Notepad before Node substitutes replacement characters.
 new TextDecoder('utf-8',{fatal:true}).decode(readFileSync(file));
 const changes=require(file);
 const api=client(base);
 await api.login('qtv-demo');
 const plan=prepare(changes,await api.call('qtv-demo','portalData'));
 const pending=plan.filter(step=>Object.keys(step.updates).length);
 if(!pending.length){console.log('Không có thay đổi mới.');return;}
 console.table(pending.flatMap(step=>Object.entries(step.updates).map(([field,after])=>({
  'Đối tượng':step.id,'Trường':field,'Trước':step.target[field]??'','Sau':after
 }))));
 if(mode==='--preview'){console.log('Mới xem trước. Chưa ghi dữ liệu.');return;}
 let saved=0;
 try{
  for(const step of pending){await save(api,step);saved++;}
  const actual=await api.call('qtv-demo','portalData');
  for(const step of pending){
   const row=actual[step.list].find(item=>item.id===step.target.id);
   for(const [field,value] of Object.entries(step.updates))assert.equal(row[field],value,`Chưa xác nhận được ${step.id}.${field}`);
  }
  console.log(`Đã cập nhật và đọc lại thành công ${saved} đối tượng tại ${base}.`);
 }catch(error){throw Error(`Đã chạy xong ${saved}/${pending.length} dòng ghi. Chạy Xem trước để rà lại trước khi thử tiếp. ${error.message}`);}
}

main().catch(error=>{console.error(error.message);process.exitCode=1;});
