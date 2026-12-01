// IndexedDB 저장소 (브라우저 안의 작은 데이터베이스)
//
// 서랍(저장소) 5개:
//   subjects  과목 (단원 목록 포함)
//   reasons   틀린 이유
//   problems  오답 (작은 미리보기 사진 포함)
//   images    큰 사진들 (문제 사진, 풀이 사진, 펜 풀이)
//   settings  설정 값
// 그리고 보관용 서랍 1개 (백업 파일에는 안 들어감):
//   snapshots 앱 안 자동 보관본 (하루 한 번, 최근 2개)

export const MAIN_DB = 'wrongnote';
export const TEST_DB = 'wrongnote-test';
const VERSION = 2;
export const STORES = ['subjects', 'reasons', 'problems', 'images', 'settings']; // 기록 서랍 (백업 대상)
export const SNAP_STORE = 'snapshots';

let current = null;
let currentName = null;

function openDB(name) {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(name, VERSION);
    r.onupgradeneeded = () => {
      // 버전이 올라가도 이미 있는 서랍과 기록은 그대로 두고, 없는 서랍만 새로 만들어요
      const d = r.result;
      const has = (n) => d.objectStoreNames.contains(n);
      if (!has('subjects')) d.createObjectStore('subjects', { keyPath: 'id' });
      if (!has('reasons')) d.createObjectStore('reasons', { keyPath: 'id' });
      if (!has('problems')) {
        const p = d.createObjectStore('problems', { keyPath: 'id' });
        p.createIndex('subjectId', 'subjectId');
        p.createIndex('dueDate', 'dueDate');
      }
      if (!has('images')) d.createObjectStore('images', { keyPath: 'id' });
      if (!has('settings')) d.createObjectStore('settings', { keyPath: 'key' });
      if (!has(SNAP_STORE)) d.createObjectStore(SNAP_STORE, { keyPath: 'date' });
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

/** 데이터베이스 열기 (테스트 모드면 TEST_DB 이름으로) */
export async function use(name = MAIN_DB) {
  if (current && currentName === name) return;
  if (current) current.close();
  current = await openDB(name);
  currentName = name;
  await seedIfEmpty();
}

export function currentDbName() { return currentName; }

/** 테스트 모드여도 "진짜" 데이터베이스의 설정을 읽고 쓰기 (알림 켜기 같은 기기 설정용) */
async function withMain(fn) {
  if (currentName === MAIN_DB) return fn(current);
  const d = await openDB(MAIN_DB);
  try { return await fn(d); } finally { d.close(); }
}
export const getMainSetting = (key, fallback) => withMain((d) => new Promise((resolve) => {
  const q = d.transaction('settings').objectStore('settings').get(key);
  q.onsuccess = () => resolve(q.result === undefined ? fallback : q.result.value);
  q.onerror = () => resolve(fallback);
}));
export const setMainSetting = (key, value) => withMain((d) => new Promise((resolve, reject) => {
  const t = d.transaction('settings', 'readwrite');
  t.objectStore('settings').put({ key, value });
  t.oncomplete = resolve;
  t.onerror = () => reject(t.error);
}));

/** 데이터베이스를 통째로 지우기 (테스트 데이터 초기화 등) */
export async function resetDb(name) {
  if (current && currentName === name) { current.close(); current = null; currentName = null; }
  await new Promise((resolve, reject) => {
    const r = indexedDB.deleteDatabase(name);
    r.onsuccess = resolve;
    r.onblocked = resolve;
    r.onerror = () => reject(r.error);
  });
}

/** 저장 작업 하나를 실행하고 끝날 때까지 기다림 */
function run(storeNames, mode, body) {
  return new Promise((resolve, reject) => {
    const t = current.transaction(storeNames, mode);
    const stores = Array.isArray(storeNames)
      ? Object.fromEntries(storeNames.map((n) => [n, t.objectStore(n)]))
      : t.objectStore(storeNames);
    let result;
    const out = body(stores);
    if (out instanceof IDBRequest) out.onsuccess = () => { result = out.result; };
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('저장이 취소되었어요'));
  });
}

export const get = (store, key) => run(store, 'readonly', (s) => s.get(key));
export const getAll = (store) => run(store, 'readonly', (s) => s.getAll());
export const put = (store, obj) => run(store, 'readwrite', (s) => s.put(obj));
export const del = (store, key) => run(store, 'readwrite', (s) => s.delete(key));

export async function getSetting(key, fallback) {
  const row = await get('settings', key);
  return row === undefined ? fallback : row.value;
}
export const setSetting = (key, value) => put('settings', { key, value });

/**
 * 기록을 통째로 바꾸기: 비우기와 새로 넣기를 "한 번에" 해서
 * 중간에 실패하면 원래 기록이 그대로 남아요. (사진 서랍은 건드리지 않음)
 * items: [{ store, value }]
 * keepSettingKeys: 지우지 않고 그대로 둘 설정 (알림 켜짐 같은 기기 설정)
 */
export function replaceRecords(items, keepSettingKeys = []) {
  const names = STORES.filter((n) => n !== 'images');
  return run(names, 'readwrite', (s) => {
    const keep = s.settings.getAll();
    keep.onsuccess = () => {
      names.forEach((n) => s[n].clear());
      keep.result.filter((x) => keepSettingKeys.includes(x.key)).forEach((x) => s.settings.put(x));
      items.filter((x) => !(x.store === 'settings' && keepSettingKeys.includes(x.value.key))).forEach((x) => s[x.store].put(x.value));
    };
  });
}

/** 안 쓰는 사진 지우기 (ids: 지울 사진 번호들) */
export function deleteImages(ids) {
  if (!ids.length) return Promise.resolve();
  return run('images', 'readwrite', (s) => { ids.forEach((id) => s.delete(id)); });
}

/** 사진 번호만 전부 (사진 내용은 읽지 않아서 빠름) */
export const allImageIds = () => run('images', 'readonly', (s) => s.getAllKeys());

// ---------- 앱 안 자동 보관본 ----------
export const getSnapshots = () => getAll(SNAP_STORE);

/** 보관본을 통째로 바꿔 넣기 (한 번에 처리돼서 중간에 실패하면 원래대로) */
export function putSnapshots(list) {
  return run(SNAP_STORE, 'readwrite', (s) => { s.clear(); list.forEach((x) => s.put(x)); });
}

/**
 * 보관본으로 되돌리기: 과목·틀린 이유·오답·설정을 보관본 내용으로 바꿈
 * (사진은 지우지 않았으니 그대로 쓰고, 기기 설정은 건드리지 않음)
 */
export function restoreSnapshot(snap, deviceKeys) {
  return run(['subjects', 'reasons', 'problems', 'settings'], 'readwrite', (s) => {
    s.subjects.clear();
    s.reasons.clear();
    s.problems.clear();
    const keep = s.settings.getAll();
    keep.onsuccess = () => {
      s.settings.clear();
      keep.result.filter((x) => deviceKeys.includes(x.key)).forEach((x) => s.settings.put(x));
      snap.data.settings.filter((x) => !deviceKeys.includes(x.key)).forEach((x) => s.settings.put(x));
    };
    snap.data.subjects.forEach((x) => s.subjects.put(x));
    snap.data.reasons.forEach((x) => s.reasons.put(x));
    snap.data.problems.forEach((x) => s.problems.put(x));
  });
}

/** 여러 기록을 한 번에 저장: [{ store, value }] */
export function putMany(items) {
  const names = [...new Set(items.map((x) => x.store))];
  return run(names, 'readwrite', (s) => { items.forEach((x) => s[x.store].put(x.value)); });
}

/**
 * 오답 저장: 새 사진(putImages)과 오답 기록을 한 번에 저장
 * 안 쓰게 된 사진은 바로 지우지 않아요. 앱 안 보관본이 아직 쓸 수 있어서,
 * 앱을 열 때 cleanImages()가 아무도 안 쓰는 사진만 정리해요.
 */
export function saveProblem(problem, putImages = []) {
  return run(['problems', 'images'], 'readwrite', (s) => {
    putImages.forEach((img) => s.images.put(img));
    s.problems.put(problem);
  });
}

/** 오답 삭제 (사진은 나중에 cleanImages()가 정리 — 보관본으로 되돌리면 사진도 돌아오게) */
export function deleteProblem(problem) {
  return run('problems', 'readwrite', (s) => s.delete(problem.id));
}

// ---------- 처음 실행할 때 기본 데이터 ----------
const unit = (id, group, name) => ({ id, group, name });

export const DEFAULT_SUBJECTS = [
  {
    id: 'math', name: '수학', type: 'solution', order: 0,
    units: [
      unit('m1-explog', '수학1', '지수함수와 로그함수'),
      unit('m1-trig', '수학1', '삼각함수'),
      unit('m1-seq', '수학1', '수열'),
      unit('m2-limit', '수학2', '함수의 극한과 연속'),
      unit('m2-diff', '수학2', '미분'),
      unit('m2-int', '수학2', '적분'),
      unit('ps-count', '확률과 통계', '경우의 수'),
      unit('ps-prob', '확률과 통계', '확률'),
      unit('ps-stat', '확률과 통계', '통계'),
    ],
  },
];

export const DEFAULT_REASONS = [
  { id: 'calc', name: '계산 실수', order: 0, light: true },
  { id: 'concept', name: '개념 부족', order: 1, light: false },
  { id: 'missed', name: '조건 놓침', order: 2, light: false, needsDetail: true, detailLabel: '어떤 조건을 놓쳤나요? (예: x>0, 정수 조건)' },
  { id: 'direction', name: '풀이 방향 못 잡음', order: 3, light: false },
  { id: 'time', name: '시간 부족', order: 4, light: true },
];

async function seedIfEmpty() {
  if (await getSetting('seeded', false)) return;
  await run(['subjects', 'reasons', 'settings'], 'readwrite', (s) => {
    DEFAULT_SUBJECTS.forEach((x) => s.subjects.put(structuredClone(x)));
    DEFAULT_REASONS.forEach((x) => s.reasons.put({ ...x }));
    s.settings.put({ key: 'seeded', value: true });
  });
}
