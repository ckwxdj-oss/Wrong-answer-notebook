// 기록 보호 장치 판단 함수 자동 테스트. 실행: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  realDataEmpty, referencedImageIds, orphanImageIds, needsSnapshot, addSnapshot,
  isSunday, weeklyPopupDue, DEVICE_SETTINGS,
} from '../js/safety.js';

const prob = (id, extra = {}) => ({
  id,
  images: { problem: `${id}-q`, drawing: null, solutionPhotos: [`${id}-s1`] },
  reviews: [],
  ...extra,
});

test('빈 기록 판단: 오답이 하나도 없으면 비어 있음', () => {
  assert.equal(realDataEmpty([]), true);
  assert.equal(realDataEmpty(undefined), true);
  assert.equal(realDataEmpty([prob('a')]), false);
});

test('쓰고 있는 사진: 문제·풀이 사진, S펜, 복습 때 푼 풀이까지 모두', () => {
  const p = prob('a', {
    images: { problem: 'q', drawing: 'd', solutionPhotos: ['s1', 's2'] },
    reviews: [{ date: '2026-11-11', images: { photos: ['r1'], drawing: 'rd' } }, { date: '2026-11-12' }],
  });
  assert.deepEqual([...referencedImageIds([p])].sort(), ['d', 'q', 'r1', 'rd', 's1', 's2']);
});

test('지울 사진: 지금 기록에도 보관본에도 안 쓰는 것만', () => {
  const now = [prob('a')];
  const snap = [prob('a'), prob('b')]; // 어제 보관본에는 b가 있었음 (오늘 지운 오답)
  const all = ['a-q', 'a-s1', 'b-q', 'b-s1', 'old-x'];
  assert.deepEqual(orphanImageIds(all, [now, snap]), ['old-x'], '지운 오답(b)의 사진은 보관본이 쓰니까 남김');
  assert.deepEqual(orphanImageIds(all, [now]).sort(), ['b-q', 'b-s1', 'old-x'], '보관본이 없으면 b 사진도 정리');
});

test('보관본: 하루 한 번, 기록이 비어 있으면 만들지 않음', () => {
  const snaps = [{ date: '2026-11-29' }];
  assert.equal(needsSnapshot(snaps, '2026-11-30', [prob('a')]), true);
  assert.equal(needsSnapshot([...snaps, { date: '2026-11-30' }], '2026-11-30', [prob('a')]), false, '오늘 것이 있으면 안 만듦');
  assert.equal(needsSnapshot(snaps, '2026-11-30', []), false, '빈 기록으로 좋은 보관본을 밀어내지 않음');
});

test('보관본: 최근 2개만 남고, 최신이 앞', () => {
  let s = [];
  for (const d of ['2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30']) s = addSnapshot(s, { date: d });
  assert.deepEqual(s.map((x) => x.date), ['2026-11-30', '2026-11-29']);
  assert.deepEqual(addSnapshot(s, { date: '2026-11-30', v: 2 }).map((x) => x.v ?? 1), [2, 1], '같은 날은 바꿔 넣음');
  assert.equal(addSnapshot(s, { date: '2026-12-01' }, 1).length, 1, '공간이 모자라면 1개만');
});

test('일요일 백업 팝업 조건', () => {
  assert.equal(isSunday('2026-11-29'), true);
  assert.equal(isSunday('2026-11-30'), false);
  const base = { today: '2026-11-29', enabled: true, ghConnected: false, lastAsked: null, lastBackup: '2026-11-20', hasData: true };
  assert.equal(weeklyPopupDue(base), true);
  assert.equal(weeklyPopupDue({ ...base, today: '2026-11-30' }), false, '일요일이 아님');
  assert.equal(weeklyPopupDue({ ...base, ghConnected: true }), false, '깃허브 자동 백업이 대신함');
  assert.equal(weeklyPopupDue({ ...base, enabled: false }), false, '설정에서 끔');
  assert.equal(weeklyPopupDue({ ...base, lastAsked: '2026-11-29' }), false, '오늘 이미 물어봄');
  assert.equal(weeklyPopupDue({ ...base, lastBackup: '2026-11-29' }), false, '오늘 이미 백업함');
  assert.equal(weeklyPopupDue({ ...base, hasData: false }), false, '기록이 없음');
});

test('기기 설정(알림·테스트 모드 등)은 보관본/백업에서 빠짐', () => {
  for (const k of ['testMode', 'notifyOn', 'welcomeDone', 'lastBackupAt']) assert.ok(DEVICE_SETTINGS.includes(k), k);
  assert.ok(!DEVICE_SETTINGS.includes('dailyMax'), '하루 최대 개수는 기록과 같이 감');
});
