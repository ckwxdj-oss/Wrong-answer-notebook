// 기록 보호 장치에 쓰는 판단 함수들 (화면 코드와 분리 → 자동 테스트 대상)
import { diffDays } from './schedule.js';

export const SNAP_KEEP = 2; // 앱 안 자동 보관본은 최근 2개만

/**
 * 기기마다 다른 설정 (백업·보관본·되살리기에 섞이면 안 되는 것)
 * 예: 이 기기에서 알림을 켰는지, 테스트 모드인지, 안내 창을 이미 봤는지
 */
export const DEVICE_SETTINGS = [
  'testMode', 'testToday', 'notifyOn', 'lastNotified',
  'welcomeDone', 'lastBackupAt', 'weeklyPopup', 'lastWeeklyAsk',
];

/** 진짜 기록이 "비어 있음"인지 (이 앱 기준: 오답이 하나도 없음) */
export function realDataEmpty(problems) {
  return !problems || problems.length === 0;
}

/** 오답들이 쓰고 있는 사진 번호 전부 (문제·풀이 사진, S펜, 복습 때 푼 풀이) */
export function referencedImageIds(problems) {
  const ids = new Set();
  const add = (id) => { if (id) ids.add(id); };
  for (const p of problems || []) {
    add(p.images?.problem);
    add(p.images?.drawing);
    (p.images?.solutionPhotos || []).forEach(add);
    for (const r of p.reviews || []) {
      add(r.images?.drawing);
      (r.images?.photos || []).forEach(add);
    }
  }
  return ids;
}

/**
 * 지워도 되는 사진: 지금 기록에도, 앱 안 보관본에도 안 쓰이는 사진
 * (오답을 지워도 사진을 바로 지우지 않고, 보관본이 더 이상 안 쓸 때 지워요)
 */
export function orphanImageIds(allImageIds, problemLists) {
  const used = new Set();
  problemLists.forEach((list) => referencedImageIds(list).forEach((id) => used.add(id)));
  return allImageIds.filter((id) => !used.has(id));
}

/** 오늘 보관본을 새로 만들어야 하는지: 기록이 있고, 오늘 것이 아직 없을 때 */
export function needsSnapshot(snaps, today, problems) {
  if (realDataEmpty(problems)) return false; // 빈 기록으로 좋은 보관본을 밀어내지 않기
  return !(snaps || []).some((s) => s.date === today);
}

/** 보관본 목록에 새 것을 넣고 최신 keep개만 남기기 (최신이 앞) */
export function addSnapshot(snaps, snap, keep = SNAP_KEEP) {
  return [snap, ...(snaps || []).filter((s) => s.date !== snap.date)]
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    .slice(0, keep);
}

/** "YYYY-MM-DD"가 일요일인지 */
export function isSunday(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() === 0;
}

/**
 * 일요일 백업 팝업을 띄울지
 *  - 일요일 · 설정에서 켜 둠 · 깃허브 자동 백업이 연결 안 됨 · 기록이 있음
 *  - 오늘 이미 물어봤거나 오늘 이미 백업했으면 안 띄움
 */
export function weeklyPopupDue({ today, enabled, ghConnected, lastAsked, lastBackup, hasData }) {
  if (!enabled || ghConnected || !hasData) return false;
  if (!isSunday(today)) return false;
  if (lastAsked === today || lastBackup === today) return false;
  return true;
}

/** 마지막 백업 뒤 며칠 지났는지 (한 번도 안 했으면 null) */
export function daysSince(lastDate, today) {
  return lastDate ? diffDays(lastDate, today) : null;
}
