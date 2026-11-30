// ☁️ 깃허브 비공개 저장소 자동 백업 (화면 코드와 분리 → 자동 테스트 대상)
//
// 저장소 안 모습 (폴더 이름은 설정에서 바꿀 수 있음, 기본 "backups"):
//   backups/2026-11-30.json   ← 하루 1개: 글자 기록 (같은 날은 덮어씀, 28일 지나면 지움)
//   backups/images/<번호>.jpg ← 사진: 한 장당 한 번만 올림 (자동으로 지우지 않음)
//
// 열쇠(토큰)는 앱 기록과 다른 곳(localStorage "wrongnote.gh")에만 두고,
// 백업 파일에는 절대 넣지 않아요.
import { addDays } from './schedule.js';
import { referencedImageIds, realDataEmpty, DEVICE_SETTINGS } from './safety.js';

export const GH_KEY = 'wrongnote.gh';
export const KEEP_DAYS = 28;
export const APP_ID = 'wrongnote';
export const DEFAULTS = { repo: 'wrongnote-backups', folder: 'backups' };
const DAILY_RE = /^\d{4}-\d{2}-\d{2}\.json$/;

// ---------- 작은 도구 ----------

/** 한글이 들어 있는 글자를 base64로 (깃허브에 올릴 때 필요) */
export function textToBase64(str) {
  return btoa(unescape(encodeURIComponent(str)));
}

/** 사진(Blob)을 base64로 */
export async function blobToBase64(blob) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
  return btoa(s);
}

/** 간단한 해시: 기록이 바뀌었는지 빠르게 비교하는 용도 */
export function strHash(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16);
}

const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const MIME = Object.fromEntries(Object.entries(EXT).map(([k, v]) => [v, k]));
export const imageFileName = (id, type) => `${id}.${EXT[type] || 'jpg'}`;
export const mimeFromName = (name) => MIME[name.split('.').pop()] || 'image/jpeg';

/** 4주(28일) 지난 날짜 파일만 고르기. "YYYY-MM-DD.json"이 아닌 파일(README 등)은 절대 안 건드림 */
export function backupsToDelete(names, today, keepDays = KEEP_DAYS) {
  const limit = addDays(today, -keepDays);
  return names.filter((n) => DAILY_RE.test(n) && n.slice(0, 10) < limit);
}

/** 되살리기 목록: 날짜 파일만, 최신이 위 */
export function dailyFilesNewestFirst(names) {
  return names.filter((n) => DAILY_RE.test(n)).sort().reverse();
}

// ---------- 오류 메시지 (고등학생이 이해할 수 있게) ----------
export class GhError extends Error {
  constructor(status, detail = '') {
    super(ghMessage(status) + (detail && status >= 500 ? ` (${detail})` : ''));
    this.status = status;
  }
}
export function ghMessage(status) {
  return {
    0: '인터넷에 연결되지 않았어요 (다음에 열 때 다시 올려요)',
    401: '열쇠(토큰)가 틀렸거나 기한이 지났어요',
    403: '열쇠에 이 저장소 쓰기 권한이 없어요 (Contents: Read and write 확인)',
    404: '저장소를 찾을 수 없어요 (사용자·저장소 이름, 또는 열쇠의 저장소 선택 확인)',
    409: '다른 백업과 겹쳤어요 (자동으로 다시 시도해요)',
    422: '깃허브가 요청을 거절했어요 (저장소가 비어 있는지 확인 — README가 있어야 해요)',
  }[status] || `깃허브 오류가 났어요 (${status})`;
}

// ---------- 백업 파일 만들기 / 검사 ----------

/**
 * 하루 백업 파일 내용. 사진은 번호와 종류만 넣고(사진 자체는 따로 올림),
 * 목록용 작은 미리보기(thumb)는 빼요(되살릴 때 다시 만들어요).
 */
export function buildDailyBackup({ subjects, reasons, problems, settings, images }, now = new Date()) {
  const used = referencedImageIds(problems);
  return {
    app: APP_ID,
    version: 1,
    exportedAt: now.toISOString(),
    data: {
      subjects,
      reasons,
      problems: problems.map(({ thumb, ...rest }) => rest),
      settings: settings.filter((x) => !DEVICE_SETTINGS.includes(x.key)),
    },
    images: images.filter((x) => used.has(x.id)).map((x) => ({ id: x.id, type: x.type })),
  };
}

/** 이 앱의 하루 백업 파일이 맞는지 검사 */
export function checkDailyBackup(obj) {
  if (!obj || obj.app !== APP_ID) return '이 앱의 백업 파일이 아니에요';
  const d = obj.data;
  if (!d || !Array.isArray(d.problems) || !Array.isArray(d.subjects) || !Array.isArray(d.reasons) || !Array.isArray(d.settings)) {
    return '백업 파일이 손상되었어요';
  }
  if (!Array.isArray(obj.images)) return '백업 파일이 손상되었어요';
  return null;
}

/** 기록이 바뀌었는지 비교할 해시 (만든 시각은 빼고) */
export const backupHash = (backup) => strHash(JSON.stringify({ data: backup.data, images: backup.images }));

// ---------- 깃허브 API ----------
export function ghClient({ owner, repo, token }, fetchFn = (...a) => fetch(...a)) {
  const enc = encodeURIComponent;
  const repoUrl = `https://api.github.com/repos/${enc(owner)}/${enc(repo)}`;
  const pathUrl = (p) => `${repoUrl}/contents/${p.split('/').map(enc).join('/')}`;

  async function call(method, url, { body, raw = false } = {}) {
    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    };
    if (body) headers['Content-Type'] = 'application/json';
    try {
      return await fetchFn(url, { method, headers, cache: 'no-store', body: body ? JSON.stringify(body) : undefined });
    } catch {
      throw new GhError(0);
    }
  }
  const fail = async (res) => new GhError(res.status, (await res.text().catch(() => '')).slice(0, 80));

  return {
    /** 저장소가 있고 열쇠로 열리는지 확인 */
    async checkRepo() {
      const res = await call('GET', `${repoUrl}?t=${Date.now()}`);
      if (!res.ok) throw await fail(res);
    },
    /** 폴더 목록 [{name, sha, type}] (폴더가 없으면 빈 목록) */
    async list(folder) {
      const res = await call('GET', `${pathUrl(folder)}?t=${Date.now()}`);
      if (res.status === 404) return [];
      if (!res.ok) throw await fail(res);
      const arr = await res.json();
      return Array.isArray(arr) ? arr.map((x) => ({ name: x.name, sha: x.sha, type: x.type })) : [];
    },
    /** 파일 정보를 새로 받기 (없으면 null) */
    async info(path) {
      const res = await call('GET', `${pathUrl(path)}?t=${Date.now()}`);
      if (res.status === 404) return null;
      if (!res.ok) throw await fail(res);
      return res.json();
    },
    /** 파일 올리기 → { status, sha } */
    async put(path, base64, message, sha) {
      const res = await call('PUT', pathUrl(path), { body: { message, content: base64, ...(sha ? { sha } : {}) } });
      if (res.ok) return { status: res.status, sha: (await res.json())?.content?.sha };
      return { status: res.status, error: await fail(res) };
    },
    async remove(path, sha, message) {
      const res = await call('DELETE', pathUrl(path), { body: { message, sha } });
      if (!res.ok && res.status !== 404) throw await fail(res);
    },
    /** 파일 내용 그대로 받기 (1MB 넘어도 됨) */
    async raw(path) {
      const res = await call('GET', `${pathUrl(path)}?t=${Date.now()}`, { raw: true });
      if (!res.ok) throw await fail(res);
      return res;
    },
  };
}

/**
 * 파일 고쳐 쓰기 (409 충돌 처리)
 * 깃허브는 백업 직후 약 1분 동안 목록에서 예전 sha를 돌려줄 때가 있어요. 그래서
 *  ① 내가 마지막에 올린 sha → ② 목록의 sha → ③ 파일 정보를 새로 받아 그 sha  순서로 시도해요.
 */
export async function putWithRetry(client, path, base64, message, { knownSha, listSha } = {}) {
  const tries = [];
  if (knownSha) tries.push(knownSha);                       // ① 내가 마지막에 올린 sha
  if (listSha && listSha !== knownSha) tries.push(listSha);  // ② 목록의 sha
  if (!tries.length) tries.push(undefined);                  // 새 파일
  for (const sha of tries) {
    const r = await client.put(path, base64, message, sha);
    if (r.sha) return r.sha;
    if (r.status !== 409 && r.status !== 422) throw r.error;
  }
  const fresh = (await client.info(path))?.sha;              // ③ 파일 정보를 새로 받아서
  const r = await client.put(path, base64, message, fresh);
  if (r.sha) return r.sha;
  throw r.error;
}

const pad = (n) => String(n).padStart(2, '0');
export const hhmm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/**
 * 백업 한 번 하기
 *  1) 기록이 비어 있으면 올리지 않음 (좋은 백업을 빈 기록으로 덮어쓰지 않기)
 *  2) 아직 안 올린 사진만 올림 (중간에 멈춰도 다음에 이어서)
 *  3) 오늘 날짜 파일 올리기 (409 처리)
 *  4) 28일 지난 날짜 파일 지우기 (이 앱 폴더 안에서만)
 * cfg는 바뀐 내용을 담아 돌려줘요 (호출한 쪽이 저장).
 */
export async function runBackup({ client, cfg, records, getImage, today, reason, now = new Date(), onProgress, saveCfg }) {
  if (realDataEmpty(records.problems)) return { skipped: 'empty' };
  const folder = cfg.folder;
  const backup = buildDailyBackup(records, now);
  const target = `${cfg.owner}/${cfg.repo}/${folder}`;
  if (cfg.uploadedFor !== target) { cfg.uploaded = []; cfg.uploadedFor = target; } // 저장소가 바뀌면 사진을 다시 확인
  const uploaded = new Set(cfg.uploaded || []);

  // 2) 사진
  const todo = backup.images.filter((x) => !uploaded.has(x.id));
  let n = 0;
  for (const img of todo) {
    n++;
    onProgress?.(`사진 올리는 중 ${n} / ${todo.length}`);
    const blob = await getImage(img.id);
    if (!blob) continue;
    const r = await client.put(`${folder}/images/${imageFileName(img.id, img.type)}`, await blobToBase64(blob), `사진 ${img.id}`);
    if (!r.sha && r.status !== 422) throw r.error; // 422 = 이미 있음 → 올린 것으로 침
    uploaded.add(img.id);
    cfg.uploaded = [...uploaded];
    if (n % 5 === 0) saveCfg?.(cfg); // 중간에 멈춰도 이어서 할 수 있게 가끔 저장
  }
  cfg.uploaded = [...uploaded];

  // 3) 오늘 날짜 파일
  onProgress?.('기록 올리는 중');
  const list = await client.list(folder);
  const name = `${today}.json`;
  const listed = list.find((x) => x.name === name);
  const message = `자동 백업 ${today} ${hhmm(now)} (${reason})`;
  const sha = await putWithRetry(client, `${folder}/${name}`, textToBase64(JSON.stringify(backup)), message, {
    knownSha: cfg.lastName === name ? cfg.lastSha : undefined,
    listSha: listed?.sha,
  });

  // 4) 28일 지난 파일 정리
  const old = backupsToDelete(list.map((x) => x.name), today);
  for (const f of old) {
    const item = list.find((x) => x.name === f);
    await client.remove(`${folder}/${f}`, item.sha, `4주 지난 백업 삭제 ${f}`);
  }

  Object.assign(cfg, {
    last: now.toISOString(), lastDay: today, lastWhy: reason, lastHash: backupHash(backup),
    lastName: name, lastSha: sha, err: null, errAt: null,
  });
  return { ok: true, images: todo.length, deleted: old, name };
}

// ---------- 깃허브에서 되살리기 ----------

/** 날짜 백업 파일 받아서 검사 */
export async function fetchDailyBackup(client, folder, name) {
  const res = await client.raw(`${folder}/${name}`);
  let obj;
  try { obj = JSON.parse(await res.text()); } catch { throw new Error('백업 파일이 손상되었어요'); }
  const bad = checkDailyBackup(obj);
  if (bad) throw new Error(bad);
  return obj;
}

/**
 * 이 기기에 없는 사진만 깃허브에서 받아 오기
 * 깃허브에 없는 사진(404)은 건너뛰고 개수만 세요. 다른 오류면 멈춰요.
 */
export async function downloadImages({ client, folder, backup, hasImage, putImage, onProgress }) {
  const need = [];
  for (const img of backup.images) if (!(await hasImage(img.id))) need.push(img);
  let missing = 0;
  let i = 0;
  for (const img of need) {
    i++;
    onProgress?.(`사진 받는 중 ${i} / ${need.length}`);
    try {
      const res = await client.raw(`${folder}/images/${imageFileName(img.id, img.type)}`);
      const buf = await res.arrayBuffer();
      await putImage({ id: img.id, blob: new Blob([buf], { type: img.type || 'image/jpeg' }) });
    } catch (err) {
      if (err.status === 404) { missing++; continue; }
      throw err;
    }
  }
  return { downloaded: need.length - missing, missing };
}
