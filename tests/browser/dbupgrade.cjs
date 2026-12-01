// 브라우저 테스트 (Playwright). 혼자 돌리지 말고 tests/browser/run.sh로 실행하세요.
// 예전 버전 앱에 기록이 있는 상태에서 새 버전으로 업데이트 → 기록이 그대로 남는지
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const [SITE, NEWREV] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch(); const page = await b.newPage();
  page.on('dialog', d => d.accept());
  await page.goto('http://localhost:8124/'); await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForTimeout(800);
  // 예전 앱에 진짜 오답 1개 + 사진 넣기
  await page.evaluate(() => new Promise(r => { const o = indexedDB.open('wrongnote'); o.onsuccess = () => { const t = o.result.transaction(['problems', 'images'], 'readwrite');
    t.objectStore('images').put({ id: 'img-a', blob: new Blob(['a'], { type: 'image/jpeg' }) });
    t.objectStore('problems').put({ id: 'keep-me', title: '업데이트 전 오답', createdDate: '2026-11-20', createdAt: 1, subjectId: 'math', unitId: 'm1-trig', reasonIds: ['concept'], baseTrack: 'normal', track: 'normal', stage: 0, dueDate: '2026-11-21', reviews: [], images: { problem: 'img-a', solutionPhotos: [], drawing: null }, thumb: new Blob(['t']) });
    t.oncomplete = () => { o.result.close(); r(); }; }; }));
  console.log('old db version:', await page.evaluate(() => new Promise(r => { const o = indexedDB.open('wrongnote'); o.onsuccess = () => { r(o.result.version); o.result.close(); }; })));
  execSync(`git archive ${NEWREV} | tar -x -C ${SITE}`);
  await page.reload(); await page.waitForTimeout(3000);
  console.log('update bar:', await page.locator('.update-bar').count() > 0);
  await Promise.all([page.waitForEvent('load'), page.click('.update-bar button')]); await page.waitForTimeout(1500);
  const info = await page.evaluate(() => new Promise(r => { const o = indexedDB.open('wrongnote'); o.onsuccess = () => { const d = o.result; const t = d.transaction(['problems', 'images', 'snapshots', 'subjects']); const a = t.objectStore('problems').getAll(); const i = t.objectStore('images').count(); const s = t.objectStore('snapshots').count(); const sub = t.objectStore('subjects').count(); t.oncomplete = () => { r({ version: d.version, problems: a.result.map(p => p.title), images: i.result, snapshots: s.result, subjects: sub.result }); d.close(); }; }; }));
  console.log('after update:', JSON.stringify(info), '| welcome popup:', await page.locator('.modal.welcome').count());
  await page.click('#tabbar [data-go=list]'); await page.waitForTimeout(500);
  console.log('list:', await page.locator('.item .item-title').allInnerTexts());
  await b.close();
})();
