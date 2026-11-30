// 깃허브 자동 백업 자동 테스트 (가짜 깃허브로). 실행: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  backupsToDelete, dailyFilesNewestFirst, ghClient, putWithRetry, runBackup, buildDailyBackup,
  checkDailyBackup, textToBase64, blobToBase64, ghMessage, strHash, backupHash,
} from '../js/github.js';
import { createFakeGitHub } from './fake-github.js';

const TOKEN = 'good-token';
const cfgBase = () => ({ owner: 'me', repo: 'wrongnote-backups', folder: 'backups', token: TOKEN });

function sampleRecords(n = 2) {
  const problems = [];
  const images = [];
  for (let i = 1; i <= n; i++) {
    problems.push({ id: `p${i}`, title: `오답 ${i}`, thumb: new Blob(['thumb']), images: { problem: `img${i}`, solutionPhotos: [`sol${i}`], drawing: null }, reviews: [] });
    images.push({ id: `img${i}`, type: 'image/jpeg', blob: new Blob([`사진${i}`], { type: 'image/jpeg' }) });
    images.push({ id: `sol${i}`, type: 'image/png', blob: new Blob([`풀이${i}`], { type: 'image/png' }) });
  }
  images.push({ id: 'unused', type: 'image/jpeg', blob: new Blob(['x']) }); // 아무도 안 쓰는 사진 → 안 올림
  return {
    records: {
      subjects: [{ id: 'math', name: '수학', units: [] }], reasons: [{ id: 'calc', name: '계산 실수' }], problems,
      settings: [{ key: 'dailyMax', value: 10 }, { key: 'notifyOn', value: true }],
      images: images.map(({ id, type }) => ({ id, type })),
    },
    getImage: async (id) => images.find((x) => x.id === id)?.blob,
  };
}

test('4주 지난 백업 고르기: 오늘 12/1 → 11/1, 11/2는 지움 / 11/3, 11/30, 12/1, README.md는 남김', () => {
  const names = ['2026-11-01.json', '2026-11-02.json', '2026-11-03.json', '2026-11-30.json', '2026-12-01.json', 'README.md', 'images', 'notes.json'];
  assert.deepEqual(backupsToDelete(names, '2026-12-01', 28), ['2026-11-01.json', '2026-11-02.json']);
});

test('되살리기 목록: 날짜 파일만, 최신이 위', () => {
  assert.deepEqual(dailyFilesNewestFirst(['README.md', '2026-11-29.json', 'images', '2026-11-30.json']), ['2026-11-30.json', '2026-11-29.json']);
});

test('한글 base64, 사진 base64, 해시', async () => {
  assert.equal(Buffer.from(textToBase64('오답노트 ✓'), 'base64').toString('utf8'), '오답노트 ✓');
  assert.equal(Buffer.from(await blobToBase64(new Blob([new Uint8Array([0, 255, 10])])), 'base64').toString('hex'), '00ff0a');
  assert.equal(strHash('abc'), strHash('abc'));
  assert.notEqual(strHash('abc'), strHash('abd'));
});

test('오류 메시지', () => {
  assert.match(ghMessage(401), /열쇠\(토큰\)가 틀렸거나 기한이 지났어요/);
  assert.match(ghMessage(403), /Contents: Read and write/);
  assert.match(ghMessage(404), /저장소를 찾을 수 없어요/);
  assert.match(ghMessage(0), /인터넷에 연결되지 않았어요/);
});

test('하루 백업 파일: 미리보기·기기 설정 빠짐, 쓰는 사진만, 열쇠 없음, 검사 통과', () => {
  const { records } = sampleRecords();
  const b = buildDailyBackup(records);
  const text = JSON.stringify(b);
  assert.equal(checkDailyBackup(b), null);
  assert.ok(!('thumb' in b.data.problems[0]));
  assert.deepEqual(b.data.settings.map((x) => x.key), ['dailyMax'], '알림 켜짐 같은 기기 설정은 빠짐');
  assert.deepEqual(b.images.map((x) => x.id).sort(), ['img1', 'img2', 'sol1', 'sol2']);
  assert.ok(!text.includes(TOKEN));
  assert.equal(checkDailyBackup({ app: 'studyplan', data: {} }), '이 앱의 백업 파일이 아니에요');
  assert.equal(backupHash(b), backupHash({ ...b, exportedAt: 'other' }), '만든 시각은 해시에 안 들어감');
});

test('틀린 열쇠 → 401 메시지', async () => {
  const gh = createFakeGitHub();
  await assert.rejects(ghClient({ ...cfgBase(), token: 'wrong' }, gh.fetch).checkRepo(), /열쇠\(토큰\)가 틀렸거나/);
  await assert.rejects(ghClient({ ...cfgBase(), repo: 'nope' }, gh.fetch).checkRepo(), /저장소를 찾을 수 없어요/);
});

test('첫 백업: 사진 올리고, 날짜 파일 올리고, 35일·30일 전 파일은 지우고 10일 전·README는 남김', async () => {
  const gh = createFakeGitHub();
  gh.put('README.md', '# 백업');
  for (const d of ['2026-10-26', '2026-10-31', '2026-11-20']) gh.put(`backups/${d}.json`, '{}'); // 35일, 30일, 10일 전
  const { records, getImage } = sampleRecords();
  const cfg = cfgBase();
  const r = await runBackup({ client: ghClient(cfg, gh.fetch), cfg, records, getImage, today: '2026-11-30', reason: '연결', now: new Date('2026-11-30T21:05:00') });
  assert.equal(r.images, 4);
  assert.deepEqual(r.deleted, ['2026-10-26.json', '2026-10-31.json']);
  assert.ok(gh.files.has('backups/2026-11-30.json'));
  assert.ok(gh.files.has('backups/2026-11-20.json') && gh.files.has('README.md'));
  assert.ok(gh.files.has('backups/images/img1.jpg') && gh.files.has('backups/images/sol1.png'));
  assert.ok(!gh.files.has('backups/images/unused.jpg'), '안 쓰는 사진은 안 올림');
  assert.equal(gh.read('backups/images/img1.jpg'), '사진1');
  const put = gh.log.find((x) => x.method === 'PUT' && x.path.endsWith('2026-11-30.json'));
  assert.match(put.body.message, /^자동 백업 2026-11-30 \d\d:\d\d \(연결\)$/, '기록 메시지에 시각과 이유');
  for (const p of gh.files.keys()) assert.ok(!gh.read(p).includes(TOKEN), '어떤 파일에도 열쇠가 없음');
  assert.equal(cfg.lastDay, '2026-11-30');
  assert.equal(cfg.lastSha, gh.files.get('backups/2026-11-30.json').sha);
});

test('두 번째 백업: 이미 올린 사진은 다시 안 올리고, 새 사진만', async () => {
  const gh = createFakeGitHub();
  const { records, getImage } = sampleRecords(2);
  const cfg = cfgBase();
  await runBackup({ client: ghClient(cfg, gh.fetch), cfg, records, getImage, today: '2026-11-30', reason: 'a' });
  const before = gh.log.length;
  const r = await runBackup({ client: ghClient(cfg, gh.fetch), cfg, records, getImage, today: '2026-11-30', reason: 'b' });
  assert.equal(r.images, 0);
  assert.equal(gh.log.slice(before).filter((x) => x.method === 'PUT').length, 1, '날짜 파일 1개만 다시 올림');
  const more = sampleRecords(3);
  const r3 = await runBackup({ client: ghClient(cfg, gh.fetch), cfg, records: more.records, getImage: more.getImage, today: '2026-11-30', reason: 'c' });
  assert.equal(r3.images, 2, '새 오답의 사진 2장만');
});

test('다른 기기에서 처음 올릴 때 이미 깃허브에 있는 사진(422)은 올린 것으로 침', async () => {
  const gh = createFakeGitHub();
  const { records, getImage } = sampleRecords(1);
  await runBackup({ client: ghClient(cfgBase(), gh.fetch), cfg: cfgBase(), records, getImage, today: '2026-11-29', reason: 'a' });
  const cfg2 = cfgBase(); // 이 기기는 아무것도 모름
  const r = await runBackup({ client: ghClient(cfg2, gh.fetch), cfg: cfg2, records, getImage, today: '2026-11-29', reason: 'b' });
  assert.ok(r.ok);
  assert.equal(cfg2.uploaded.length, 2);
});

test('⚠️ 409 처리: 목록이 1분 동안 예전 sha를 주고, 앱이 마지막 sha를 모를 때 → 파일 정보 다시 받아 성공', async () => {
  const gh = createFakeGitHub({ stale: true });
  const { records, getImage } = sampleRecords(1);
  const cfg = cfgBase();
  await runBackup({ client: ghClient(cfg, gh.fetch), cfg, records, getImage, today: '2026-11-30', reason: '첫 번째' });
  await runBackup({ client: ghClient(cfg, gh.fetch), cfg, records, getImage, today: '2026-11-30', reason: '두 번째' }); // 파일이 바뀜 (sha 새로)
  delete cfg.lastSha; // 앱이 마지막 sha를 모르는 상황
  const before = gh.log.length;
  const r = await runBackup({ client: ghClient(cfg, gh.fetch), cfg, records, getImage, today: '2026-11-30', reason: '세 번째' });
  assert.ok(r.ok);
  const steps = gh.log.slice(before).filter((x) => x.path.endsWith('2026-11-30.json')).map((x) => x.method);
  assert.deepEqual(steps, ['PUT', 'GET', 'PUT'], 'PUT 409 → 파일 정보 다시 받기 → PUT 성공');
  assert.match(gh.log.slice(before).filter((x) => x.method === 'PUT').pop().body.message, /세 번째/);
});

test('⚠️ 마지막에 올린 sha를 알면 목록이 예전 것이어도 바로 성공', async () => {
  const gh = createFakeGitHub({ stale: true });
  const { records, getImage } = sampleRecords(1);
  const cfg = cfgBase();
  await runBackup({ client: ghClient(cfg, gh.fetch), cfg, records, getImage, today: '2026-11-30', reason: 'a' });
  await runBackup({ client: ghClient(cfg, gh.fetch), cfg, records, getImage, today: '2026-11-30', reason: 'b' });
  const before = gh.log.length;
  await runBackup({ client: ghClient(cfg, gh.fetch), cfg, records, getImage, today: '2026-11-30', reason: 'c' });
  assert.deepEqual(gh.log.slice(before).filter((x) => x.path.endsWith('2026-11-30.json')).map((x) => x.method), ['PUT']);
});

test('putWithRetry: 409/422가 아닌 오류는 바로 알림', async () => {
  const client = { put: async () => ({ status: 403, error: new Error('권한') }), info: async () => null };
  await assert.rejects(putWithRetry(client, 'a', 'b', 'm', {}), /권한/);
});

test('⚠️ 빈 기록이면 절대 안 올림', async () => {
  const gh = createFakeGitHub();
  const cfg = cfgBase();
  const r = await runBackup({ client: ghClient(cfg, gh.fetch), cfg, records: { subjects: [], reasons: [], problems: [], settings: [], images: [] }, getImage: async () => null, today: '2026-11-30', reason: 'x' });
  assert.deepEqual(r, { skipped: 'empty' });
  assert.equal(gh.log.length, 0, '깃허브에 아무 요청도 안 보냄');
});

test('되살리기: 날짜 파일 검사 + 이 기기에 없는 사진만 받아 옴 (없는 사진은 건너뜀)', async () => {
  const { fetchDailyBackup, downloadImages } = await import('../js/github.js');
  const gh = createFakeGitHub();
  const { records, getImage } = sampleRecords(2);
  const cfg = cfgBase();
  await runBackup({ client: ghClient(cfg, gh.fetch), cfg, records, getImage, today: '2026-11-30', reason: 'a' });
  gh.files.delete('backups/images/sol2.png'); // 깃허브에서 사라진 사진 하나
  gh.put('backups/2026-11-29.json', JSON.stringify({ app: 'studyplan' }));
  const client = ghClient(cfg, gh.fetch);
  await assert.rejects(fetchDailyBackup(client, 'backups', '2026-11-29.json'), /이 앱의 백업 파일이 아니에요/);
  const backup = await fetchDailyBackup(client, 'backups', '2026-11-30.json');
  assert.equal(backup.data.problems.length, 2);
  const local = new Map([['img1', new Blob(['이미 있음'])]]); // 이 기기에 이미 있는 사진
  const r = await downloadImages({ client, folder: 'backups', backup, hasImage: async (id) => local.has(id), putImage: async (x) => local.set(x.id, x.blob) });
  assert.deepEqual(r, { downloaded: 2, missing: 1 });
  assert.equal(await local.get('img2').text(), '사진2', '사진 내용이 그대로');
  assert.equal(local.get('sol1').type, 'image/png', '사진 종류도 그대로');
  assert.equal(await local.get('img1').text(), '이미 있음', '이미 있는 사진은 안 받음');
});
