'use strict';
const assert = require('node:assert/strict');
const { gradeExams } = require('../lib/grade-course');
const { client, assign, complete } = require('./demo-runner.cjs');
const radarStudent = 'hs-radar10';
const radarClass = { id: 'local-radar-10', name: '10A1 Demo Radar', ownerId: 'gv-demo', disabled: false };
const radarActor = [radarStudent, 'student', 'Học sinh đối chiếu 41 câu', radarClass.name];
const topics = ['A', 'B', 'C', 'D', 'E', 'F'];
const totals = [10, 9, 5, 4, 3, 10];
const bank = [...new Map(gradeExams.filter(e => e.grade === 10).flatMap(e => e.mcq).map(q => [q.id, q])).values()];
const radarExam = {
  id: 'gv-demo-radar41', title: 'Radar trắc nghiệm khối 10 · Bộ đối chiếu 41 câu', ownerId: 'gv-demo',
  custom: true, kind: 'custom', grade: 10, seconds: 40, topics, showAnswers: true, open: true, attemptLimit: 1, maxViolations: 3,
  mcq: topics.flatMap((topic, i) => bank.filter(q => q.topic === topic).slice(0, totals[i])), tf: []
};

async function seedRadar(base) {
  const api = client(base);
  await api.login('gv-demo');
  const assignment = await assign(api, 'gv-demo', radarClass, radarExam);
  await api.login(radarStudent);
  await complete(api, radarStudent, radarExam, assignment, '865435', 0, { allowBlanks: false });
}

async function verifyRadar(base) {
  const api = client(base);
  assert.equal((await api.request('', 'myRadar', { grade: 10 })).status, 401);
  await api.login(radarStudent);
  const { radar } = await api.call(radarStudent, 'myRadar', { grade: 10 });
  assert.deepEqual(radar.topics.map(roưw => row.total), totals);
  assert.deepEqual(radar.topics.map(row => row.accuracy), [80, 66.7, 100, 100, 100, 50]);
  assert.deepEqual(radar.topics.map(row => row.wrong), [2, 3, 0, 0, 0, 5]);
  assert(radar.topics.every(row => row.blank === 0));
  const other = (await api.call(radarStudent, 'myRadar', { grade: 12 })).radar;
  assert(other.topics.every(row => row.accuracy === null));
  assert.equal((await api.request(radarStudent, 'myRadar', { grade: 9 })).status, 400);
  await api.login('hs15');
  const isolated = (await api.call('hs15', 'myRadar', { grade: 10, studentId: radarStudent })).radar;
  assert(isolated.topics.every(row => row.total === 0));
  await api.login('gv-demo');
  assert.equal((await api.request('gv-demo', 'myRadar', { grade: 10 })).status, 403);
  const teacher = (await api.call('gv-demo', 'studentReport', { id: radarStudent })).report.radar;
  assert.deepEqual(teacher, radar);
  await api.login('gv-khoi11');
  assert.equal((await api.request('gv-khoi11', 'studentReport', { id: radarStudent })).status, 404);
  console.log('Radar HTTP: bộ 41 câu, đổi khối, quyền học sinh và phạm vi giáo viên đều đạt.');
}

module.exports = { radarClass, radarActor, radarExam, seedRadar, verifyRadar };
if (require.main === module) {
  verifyRadar('http://127.0.0.1:' + (process.env.STUDIO_PORT || require('./demo-fixtures.cjs').port))
    .catch(error => { console.error(error); process.exitCode = 1; });
}
