'use strict';

const roleEntry = {
  student: { path: '/student', label: 'Học sinh' },
  teacher: { path: '/teacher', label: 'Giáo viên' },
  admin: { path: '/admin', label: 'Quản trị viên' }
};

let currentAccountId = null;

function resetWorkspaceAccount() {
  const accountId = user?.id ?? null;
  if (currentAccountId === accountId) return;
  currentAccountId = accountId;
  clearTimeout(LS.flushTimer);
  clearInterval(PT.liveTimer);
  Object.assign(LS, { data: null, lesson: null, view: 'path', query: '', flushTimer: null, staffData: null, fc: null });
  Object.assign(LS.staff, { tab: 'progress', cls: '', lesson: 1, draft: null });
  Object.assign(PT, { data: null, student: null, cls: '', exam: '', cart: [], live: null, teacher: null, report: null });
  Object.assign(UI, { examFilter: 'all', query: '', semester: 'all', status: 'all', reviewFilter: 'wrong', mixLesson: null });
  dashboard = null;
  admin = null;
  tab = 'lessons';
}

function entryRole() {
  const path = location.pathname.replace(/\/$/, '');
  return Object.keys(roleEntry).find(role => roleEntry[role].path === path) || 'student';
}

function setWorkspace(role) {
  document.body.dataset.role = role;
  document.title = `${roleEntry[role].label} · Learning Quizz · Tin học THPT`;
}

function openWorkspace(role) {
  setWorkspace(role);
  const path = roleEntry[role].path;
  if (location.pathname !== path) history.replaceState(history.state, '', path);
}

const studentGroups = [
  ['Học tập', [['lessons','Bài học'],['library','Học liệu lớp'],['theory','Lý thuyết'],['exams','Đề kiểm tra'],['practice','Luyện tập'],['assignments','Bài được giao']]],
  ['Theo dõi', [['progress','Tiến độ'],['history','Lịch sử làm bài'],['analysis','Phân tích câu trả lời'],['report','Báo cáo của tôi'],['leaderboard','Bảng xếp hạng']]],
  ['Lớp học', [['forum','Hỏi đáp'],['bulletin','Thông báo']]],
  ['Tài khoản', [['help','Hướng dẫn'],['password','Đổi mật khẩu']]]
];
const studentTabs = studentGroups.flatMap(([, items]) => items);

function studentNavigation() {
  const excluded = lowerGrade() ? new Set(['theory','exams','practice']) : new Set();
  return `<nav class="student-nav no-print" aria-label="Điều hướng học tập">
    ${studentGroups.map(([title, items]) => `<section>
      <h2>${title}</h2><div>${items.filter(([key]) => !excluded.has(key)).map(([key,label]) => `<button type="button" data-tab="${key}" ${tab === key ? 'aria-current="page"' : ''}>${label}</button>`).join('')}</div>
    </section>`).join('')}
  </nav>`;
}

function studentHero() {
  const className = esc(user.className || 'Tin học THPT');
  if (tab !== 'lessons') return `<header class="student-title"><p>${className}</p><h1>${esc(studentTabs.find(([id]) => id === tab)?.[1] || 'Học tập')}</h1></header>`;
  const assigned = dashboard.assignments.length;
  const younger = lowerGrade();
  return `<header class="student-title study-hero">
    <div class="study-hero-copy">
    <p class="study-context">${className}</p><h1>Mở bài học tiếp theo</h1>
    <div class="student-overview">
      <span><strong>${dashboard.progress.count}</strong> lượt làm đã hoàn thành</span>
      <span><strong>${assigned}</strong> bài được giao</span>
      ${dashboard.progress.streak ? `<span class="study-streak"><strong>${dashboard.progress.streak}</strong> ngày học liên tiếp</span>` : ''}
    </div>
    <div class="hero-actions">
      <button class="primary" data-student-go="${younger ? 'library' : 'theory'}">${younger ? 'Mở học liệu lớp' : 'Vào lộ trình tự học'}</button>
      <button class="ghost" data-student-go="assignments">Xem bài được giao</button>
    </div>
    </div>
    <img class="study-hero-image" src="/ict12-study-hero.webp" alt="" width="960" height="640">
  </header>`;
}

function renderLoginWorkspace() {
  const role = entryRole();
  setWorkspace(role);
  const audience = {
    student: ['Học Tin học theo lộ trình', 'Học lý thuyết, luyện câu hỏi và theo dõi tiến độ từng bài.'],
    teacher: ['Từ bài giảng đến lớp học', 'Soạn học liệu, giao bài và xem kết quả theo lớp.'],
    admin: ['Điều hành lớp học', 'Quản lý tài khoản, phân công giáo viên và theo dõi các lớp.']
  }[role];
  const roles = Object.entries(roleEntry);
  app.innerHTML = `<section class="start-layout workspace-login">
    <div class="login-intro">
      <div class="login-intro-copy">
        <h1>${audience[0]}</h1>
        <p class="lead">${audience[1]}</p>
      </div>
      <img class="login-hero-image" src="/ict12-study-hero.webp" alt="" width="960" height="640" fetchpriority="high">
    </div>
    <form class="card login-form" id="login-form">
      <nav class="role-links" aria-label="Chọn vai trò đăng nhập">${roles.map(([id,entry]) => `<a href="${entry.path}" ${id===role?'aria-current="page"':''}>${entry.label}</a>`).join('')}</nav>
      <h2>Đăng nhập</h2>
      <div class="field">
        <label for="username">Tên đăng nhập</label>
        <input id="username" name="username" autocomplete="username" required minlength="3" maxlength="50">
      </div>
      <div class="field">
        <label for="password">Mật khẩu</label>
        <input id="password" name="password" type="password" autocomplete="current-password" required maxlength="128">
      </div>
      <button class="primary" type="submit">Đăng nhập</button>
      <p id="login-error" class="error" role="alert"></p>
      <div class="rules">
        <p>Dùng tài khoản do nhà trường hoặc giáo viên cấp.</p>
      </div>
    </form>
  </section>`;
  const form = $('#login-form');
  form.onsubmit = async event => {
    event.preventDefault();
    const button = form.querySelector('button');
    button.disabled = true;
    $('#login-error').textContent = '';
    try {
      const response = await api('login', {
        username: form.elements.username.value,
        password: form.elements.password.value
      });
      user = response.user;
      account();
      await home();
    } catch (error) {
      if (form.isConnected) $('#login-error').textContent = error.message;
    } finally {
      button.disabled = false;
    }
  };
}

function aiStudyPanel(host, report) {
  if (!report.lessons.some(lesson => lesson.total >= 5)) return;
  const pane = document.createElement('section');
  pane.className = 'card ai-pane no-print';
  pane.innerHTML = '<h2>Gợi ý ôn tập</h2><p>Nhận gợi ý luyện tập theo những bài bạn đã làm đủ câu.</p><button class="ghost" type="button">Xem gợi ý AI</button><div role="status"></div>';
  host.prepend(pane);
  const button = pane.querySelector('button');
  const output = pane.querySelector('[role="status"]');
  button.onclick = async () => {
    button.disabled = true;
    output.textContent = 'Đang chuẩn bị gợi ý…';
    try {
      const { advice } = await api('aiStudyAdvice');
      output.innerHTML = `<p>${esc(advice.summary)}</p><ol>${advice.items.map(item => `<li><b>Bài ${item.reference}</b> · ${esc(item.text)}</li>`).join('')}</ol>`;
    } catch (error) {
      output.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  };
}

function bindExamReview(host) {
  const panel = host.querySelector('#builder-ai');
  if (!panel) return;
  host.querySelectorAll('[data-ai-review]').forEach(button => {
    button.onclick = async () => {
      host.querySelectorAll('[data-ai-review]').forEach(control => { control.disabled = true; });
      panel.hidden = false;
      panel.textContent = 'Đang rà đề…';
      try {
        const { review, title, version } = await api('aiExamReview', { id: button.dataset.aiReview });
        panel.innerHTML = `<h2>${esc(title)}</h2><p class="small">Bản đề ${esc(version)} · Gợi ý để giáo viên kiểm tra</p><p>${esc(review.summary)}</p><ul>${review.items.map(item => `<li><b>Câu ${item.reference}</b> · ${esc(item.text)}</li>`).join('')}</ul>`;
      } catch (error) {
        panel.textContent = error.message;
      } finally {
        host.querySelectorAll('[data-ai-review]').forEach(control => { control.disabled = false; });
      }
    };
  });
}

async function bootWorkspace() {
  try {
    const response = await api('me');
    user = response.user;
    lessons = response.lessons;
    account();
    await home();
  } catch (error) {
    if (error.status !== 401) toast(error.message, true);
    login();
  }
}

bootWorkspace();

function matrixCard(rows) {
  if (!rows) return '';
  const cells = row => ['NB','TH','VD'].map(level => {
    const {correct,total} = row.cells[level];
    if (!total) return '<td class="matrix-none" aria-label="Chưa có dữ liệu">—</td>';
    const percent = Math.round(correct * 100 / total);
    return `<td class="matrix-cell" data-tone="${percent>=80?'green':percent>=50?'gold':'pink'}"><b>${percent}%</b><small>${correct}/${total} đúng</small></td>`;
  }).join('');
  return `<section class="card matrix"><h2>Ma trận năng lực</h2><p>Tỉ lệ trả lời đúng trong các bài kiểm tra đã nộp. Dấu — là ô chưa có dữ liệu.</p>
    <div class="matrix-scroll"><table><thead><tr><th>Chủ đề Tin học</th><th>Nhận biết</th><th>Thông hiểu</th><th>Vận dụng</th></tr></thead><tbody>
    ${rows.map(row=>`<tr><th scope="row">${esc(row.topic)} · ${esc(row.name)}</th>${cells(row)}</tr>`).join('')}</tbody></table></div></section>`;
}
function classLibrary(host) {
  const materials = dashboard.announcements.filter(a=>a.materialKind);
  const starters=[
    {grade:10,title:'Python · Theo dấu một vòng lặp',body:'Đọc đoạn lệnh dưới đây và dự đoán ba dòng kết quả.\n\ns = 0\nfor i in range(1, 4):\n    s = s + i\n    print(s)\n\nLập hai cột i và s. Sau lượt đầu tiên, s bằng 1. Ở lượt thứ hai, cộng 2 vào giá trị đang giữ. Hãy tự hoàn thành lượt cuối, rồi chạy lại với range(1, 5).',check:'Các dòng lần lượt là 1, 3 và 6. Khi đổi cận trên thành 5, có thêm dòng 10.'},
    {grade:11,title:'Cơ sở dữ liệu · Chọn đúng bản ghi',body:'Bảng Sach gồm ba cột MaSach, TuaSach và NamXB. Thư viện có các sách A (2021), B (2023), C (2024). Hãy viết câu SQL lấy tên sách xuất bản từ năm 2023, mới nhất trước.\n\nGợi ý: SELECT chọn cột, WHERE lọc bản ghi, ORDER BY sắp xếp.',check:'SELECT TuaSach FROM Sach WHERE NamXB >= 2023 ORDER BY NamXB DESC; Kết quả theo thứ tự C, B. Dùng >= để giữ cả sách xuất bản năm 2023.'},
    {grade:12,title:'HTML · Viết nhãn cho ô nhập',body:'Tạo một ô nhập tên người dùng với thẻ input, sau đó dùng thẻ label để ghi nhãn. Hãy kiểm tra xem nhấp vào nhãn có đưa con trỏ vào ô nhập hay chưa.',check:'Đặt id="ten" cho input và for="ten" cho label. Hai giá trị phải trùng nhau. Khi nhấp vào nhãn, ô nhập sẽ nhận tiêu điểm.'}
  ];
  host.innerHTML = '<section class="card"><h2>Học liệu giáo viên gửi lớp</h2><label>Khối <select id="shelf-grade"><option value="">Tất cả</option><option>10</option><option>11</option><option>12</option></select></label><div id="shelf-list"></div></section>';
  const filter=host.querySelector('select'), list=host.querySelector('#shelf-list');
  function show(){
    const rows=materials.filter(a=>!filter.value||String(a.grade)===filter.value);
    list.innerHTML=(rows.map(a=>`<details class="shelf-item"><summary><small>Khối ${esc(a.grade)} · ${a.materialKind==='lesson'?'Bài giảng':'Bài tập'}</small><strong>${esc(a.title)}</strong></summary><p>${esc(a.body)}</p>${a.materialKind==='exercise'?`<button class="ghost" data-work="${esc(a.id)}">Mở bài nộp của tôi</button><div data-sheet></div>`:''}<small>${esc(a.authorName)} · ${fmtD(a.createdAt)}</small></details>`).join('')||'<p>Chưa có học liệu cho lựa chọn này. Khi giáo viên gửi bài, bạn sẽ thấy ở đây.</p>')+'<h3>Bài tự học khởi động</h3>'+starters.filter(s=>!filter.value||String(s.grade)===filter.value).map(s=>`<details class="shelf-item"><summary><small>Tin học ${s.grade}</small><strong>${esc(s.title)}</strong></summary><p>${esc(s.body)}</p><details><summary>Đối chiếu sau khi tự làm</summary><p>${esc(s.check)}</p></details></details>`).join('');
    for(const button of list.querySelectorAll('[data-work]'))button.onclick=()=>run(button,async()=>{
      const materialId=button.dataset.work,{work}=await api('exerciseWork',{materialId}),sheet=button.nextElementSibling;
      sheet.innerHTML=`<form><label>Bài làm<textarea required rows="5" maxlength="5000"></textarea></label><button class="primary">Nộp bài làm</button></form><p>${work?'Đã nộp · '+fmtD(work.submittedAt):'Chưa nộp bài'}</p><p>${work?.feedback?'Giáo viên nhận xét: '+esc(work.feedback):''}</p>`;
      sheet.querySelector('textarea').value=work?.body||'';
      sheet.querySelector('form').onsubmit=ev=>{ev.preventDefault();run(ev.submitter,async()=>{await api('exerciseSubmit',{materialId,body:sheet.querySelector('textarea').value});button.click();});};
    });
  }
  filter.value=String(lowerGrade()||'');filter.onchange=show;show();
}
function teachingStudio(host){
  const box=document.createElement('section');box.className='card studio';
  box.innerHTML=`<h2>Soạn học liệu</h2><form><div class="studio-fields">
    <label>Lớp nhận bài<select name="classId" required>${classOpts(PT.cls,false,true)}</select></label>
    <label>Khối<select name="grade"><option>10</option><option>11</option><option>12</option></select></label>
    <label>Học liệu<select name="kind"><option value="lesson">Bài giảng</option><option value="exercise">Bài thực hành</option>${user.role==='teacher'?'<option value="exam">Đề trắc nghiệm</option>':''}</select></label>
    <label>Chủ đề ma trận<select name="topic">${['A · Máy tính và xã hội','B · Mạng và Internet','C · Tổ chức thông tin','D · Đạo đức số','E · Ứng dụng','F · Giải quyết vấn đề','G · Hướng nghiệp'].map(t=>`<option value="${t[0]}">${t}</option>`).join('')}</select></label></div>
    <label>Tên bài và mục tiêu<input name="title" required maxlength="120" placeholder="Ví dụ: Viết vòng lặp để tính tổng trong Python"></label>
    <button type="button" class="ghost" data-draft>✦ Gợi ý bản nháp bằng AI</button>
    <label>Nội dung giáo viên duyệt<textarea name="body" required maxlength="6000" rows="5"></textarea></label>
    <div data-questions></div><button class="primary">Lưu học liệu</button><p role="status"></p></form>`;
  host.insertBefore(box,host.children[1]||null);
  const inbox=document.createElement('section');inbox.className='card';box.after(inbox);
  function refreshInbox(){
    const tasks=PT.data.announcements.filter(a=>a.materialKind==='exercise');
    inbox.innerHTML='<h2>Bài thực hành đã giao</h2>'+tasks.map(t=>`<details class="shelf-item"><summary>${esc(t.title)} · ${esc(t.className)}</summary><button class="ghost" data-inbox="${esc(t.id)}">Xem bài nộp</button><div></div></details>`).join('')+(tasks.length?'':'<p>Chưa có bài thực hành.</p>');
    for(const button of inbox.querySelectorAll('[data-inbox]'))button.onclick=()=>run(button,async()=>{
      const materialId=button.dataset.inbox,{rows,canManage}=await api('exerciseInbox',{materialId}),panel=button.nextElementSibling;
      const feedback=(r,i)=>canManage?`<form data-row="${i}"><label>Nhận xét<textarea required maxlength="5000">${esc(r.feedback||'')}</textarea></label><button class="ghost">Gửi nhận xét</button><output></output></form>`:`<p>${esc(r.feedback||'Chưa có nhận xét.')}</p>`;
      panel.innerHTML=rows.map((r,i)=>`<article><h3>${esc(r.name)}</h3><p>${esc(r.body)}</p>${feedback(r,i)}</article>`).join('')||'<p>Chưa có bài nộp.</p>';
      for(const form of panel.querySelectorAll('form'))form.onsubmit=ev=>{ev.preventDefault();const r=rows[Number(form.dataset.row)];run(ev.submitter,async()=>{await api('exerciseFeedback',{materialId,studentId:r.userId,submittedAt:r.submittedAt,body:form.querySelector('textarea').value});form.querySelector('output').textContent='Đã gửi nhận xét.';});};
    });
  }
  refreshInbox();
  const form=box.querySelector('form'), f=form.elements, status=form.querySelector('[role=status]'), area=form.querySelector('[data-questions]');
  const model=()=>({classId:f.classId.value,grade:Number(f.grade.value),kind:f.kind.value,title:f.title.value,topic:f.topic.value});
  function syncGrade(){const c=PT.data.classes.find(c=>c.id===f.classId.value);const match=c?.name.match(/^(?:lớp\s*)?(10|11|12)/i);if(match)f.grade.value=match[1];f.grade.disabled=!!match;}
  syncGrade();f.classId.onchange=syncGrade;
  function draw(questions){area.replaceChildren();for(const q of questions){
    const field=document.createElement('fieldset');field.innerHTML='<legend>Câu '+(area.children.length+1)+'</legend><label>Câu hỏi<input data-p required maxlength="600"></label>'+['A','B','C','D'].map(l=>'<label>'+l+'<input data-option required maxlength="240"></label>').join('')+'<label>Đáp án<select data-key>'+['A','B','C','D'].map((l,i)=>'<option value="'+i+'">'+l+'</option>').join('')+'</select></label><label>Mức độ<select data-level><option>NB</option><option>TH</option><option>VD</option></select></label><label>Giải thích<input data-why required maxlength="600"></label>';
    field.querySelector('[data-p]').value=q.question;field.querySelectorAll('[data-option]').forEach((o,i)=>o.value=q.options[i]);field.querySelector('[data-key]').value=q.answer;field.querySelector('[data-level]').value=q.level;field.querySelector('[data-why]').value=q.explanation;area.append(field);
  }}
  f.kind.onchange=()=>{draw(f.kind.value==='exam'?[{question:'',options:['','','',''],answer:0,level:'NB',explanation:''}]:[]);};
  form.querySelector('[data-draft]').onclick=async()=>{
    if(!f.title.reportValidity()||!f.classId.reportValidity())return;
    const data=model();form.inert=true;status.textContent='Đang soạn bản nháp…';
    try{const {draft}=await api('teachingDraft',data);f.body.value=draft.body;draw(draft.questions);status.textContent='Đã có bản nháp. Bạn có thể sửa từng mục trước khi lưu.';}
    catch(error){status.textContent=error.message;}finally{form.inert=false;}
  };
  form.onsubmit=async event=>{event.preventDefault();const data=model();const questions=[...area.children].map(q=>({question:q.querySelector('[data-p]').value,options:[...q.querySelectorAll('[data-option]')].map(o=>o.value),answer:Number(q.querySelector('[data-key]').value),level:q.querySelector('[data-level]').value,explanation:q.querySelector('[data-why]').value}));
    form.inert=true;try{await api('teachingPublish',{...data,draft:{body:f.body.value,questions}});PT.data=await api('portalData');form.reset();draw([]);syncGrade();refreshInbox();status.textContent=data.kind==='exam'?'Đã lưu đề. Mở Giao bài để chọn lớp và hạn nộp.':'Đã gửi vào tủ học liệu của lớp.';}
    catch(error){status.textContent=error.message;}finally{form.inert=false;}
  };
}

function lowerGrade(){return /^(?:lớp\s*)?(10|11)/i.exec(user?.className||'')?.[1]||'';}

async function classForum(host,classId) {
  const {posts}=await api('forumList',{classId});
  const threads=posts.filter(p=>!p.parent).reverse();
  host.innerHTML=`<section class="card studio"><h2>Góc hỏi đáp của lớp</h2><form data-thread><label>Chủ đề<input name="title" required maxlength="120"></label><label>Câu hỏi<textarea name="body" required maxlength="1800"></textarea></label><button class="primary">Đăng câu hỏi</button></form>
  ${threads.map(p=>`<details class="shelf-item"><summary><small>${esc(p.authorName)} · ${fmtD(p.createdAt)}</small><strong>${esc(p.title)}</strong></summary><p>${esc(p.body)}</p>
    ${posts.filter(r=>r.parent===p.id).map(r=>`<blockquote><b>${esc(r.authorName)}</b><p>${esc(r.body)}</p></blockquote>`).join('')}
    <form data-parent="${esc(p.id)}"><label>Phản hồi<textarea required name="body" maxlength="1800"></textarea></label><button class="ghost">Gửi phản hồi</button></form></details>`).join('')||'<p>Chưa có câu hỏi. Bạn có thể mở chủ đề đầu tiên.</p>'}</section>`;
  for(const form of host.querySelectorAll('form'))form.onsubmit=event=>{event.preventDefault();run(event.submitter,async()=>{
    await api('forumPost',{classId,parent:form.dataset.parent,title:form.elements.title?.value,body:form.elements.body.value});await classForum(host,classId);
  });};
}
function classBulletin(host){
  const rows=dashboard.announcements.filter(a=>!a.materialKind);
  host.innerHTML='<section class="card"><h2>Thông báo của lớp</h2><p>'+rows.filter(a=>!a.read).length+' chưa đọc</p>'+rows.map(a=>`<article class="shelf-item"><small>${esc(a.authorName)} · ${fmtD(a.createdAt)}</small><h3>${esc(a.title)}</h3><p>${esc(a.body)}</p>${a.read?'<small>Đã đọc</small>':`<button class="ghost" data-read="${esc(a.id)}">Đánh dấu đã đọc</button>`}</article>`).join('')+(rows.length?'':'<p>Lớp chưa có thông báo.</p>')+'</section>';
  for(const b of host.querySelectorAll('[data-read]'))b.onclick=()=>run(b,async()=>{await api('markNoticeRead',{id:b.dataset.read});rows.find(n=>n.id===b.dataset.read).read=true;classBulletin(host);});
}

function staffShortcuts(admin) {
  const actions = admin
    ? [['teachers','Tài khoản giáo viên','Cấp và quản lý tài khoản'],['classes','Lớp học','Phân công giảng dạy'],['students','Hồ sơ học sinh','Xem danh sách theo lớp']]
    : [['builder','Soạn học liệu','Bài giảng và đề kiểm tra'],['assign','Giao bài','Chọn lớp và hạn nộp'],['analytics','Ma trận của lớp','Xem tiến bộ từng em']];
  return `<div class="quest-strip staff-shortcuts">${actions.map(([key,title,subtitle]) =>
    `<button type="button" data-go="${key}"><b>${title}</b><small>${subtitle}</small></button>`
  ).join('')}</div>`;
}
