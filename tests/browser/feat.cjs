// 브라우저 테스트 (Playwright). 혼자 돌리지 말고 tests/browser/run.sh로 실행하세요.
const { chromium } = require('playwright');
const fs = require('fs');
const SP = process.argv[2];
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 1400 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('dialog', d => { console.log('  [dialog]', d.message().replace(/\n+/g, ' / ')); d.accept(); });

  // ---- 1) 예전 버전 데이터 업그레이드: 앱을 열기 전에 옛날 형식으로 DB를 만든다
  await page.goto('http://localhost:8123/sw.js'); // same origin, app not loaded
  await page.waitForTimeout(700); if (await page.locator('.modal.welcome').count()) { await page.click('text=처음이에요, 새로 시작할게요'); await page.waitForTimeout(200); }
  await page.evaluate(() => new Promise((res) => {
    const r = indexedDB.open('wrongnote', 1);
    r.onupgradeneeded = () => { const d = r.result; ['subjects','reasons','images'].forEach(n => d.createObjectStore(n, { keyPath: 'id' })); const p = d.createObjectStore('problems', { keyPath: 'id' }); p.createIndex('subjectId','subjectId'); p.createIndex('dueDate','dueDate'); d.createObjectStore('settings', { keyPath: 'key' }); };
    r.onsuccess = () => { const t = r.result.transaction(['subjects','reasons','problems','images','settings'], 'readwrite');
      t.objectStore('settings').put({ key: 'seeded', value: true });
      t.objectStore('subjects').put({ id: 'math', name: '수학', type: 'solution', order: 0, units: [{ id: 'm1-trig', group: '수학1', name: '삼각함수' }] });
      [['calc','계산 실수'],['concept','개념 부족'],['time','시간 부족']].forEach(([id,name],i)=>t.objectStore('reasons').put({ id, name, order: i }));
      t.objectStore('images').put({ id: 'img1', blob: new Blob(['x'], { type: 'image/jpeg' }) });
      t.objectStore('images').put({ id: 'sol1', blob: new Blob(['y'], { type: 'image/jpeg' }) });
      t.objectStore('problems').put({ id: 'old1', createdDate: '2026-11-01', createdAt: 1, stage: 1, dueDate: '2026-11-11', reasonIds: ['calc'], subjectId: 'math', unitId: 'm1-trig',
        images: { problem: 'img1', solutionPhoto: 'sol1', drawing: null }, reviews: [{ date: '2026-11-04', result: 'correct', stage: 0 }], thumb: new Blob(['t'], { type: 'image/jpeg' }) });
      t.oncomplete = () => { r.result.close(); res(); }; };
  }));
  await page.goto('http://localhost:8123/'); await page.waitForTimeout(800);
  const old = await page.evaluate(() => new Promise(r => { const q = indexedDB.open('wrongnote'); q.onsuccess = () => { const t = q.result.transaction(['problems','reasons']); const a = t.objectStore('problems').get('old1'); const b = t.objectStore('reasons').getAll(); t.oncomplete = () => r({ p: a.result, light: b.result.filter(x => x.light).map(x => x.id) }); }; }));
  console.log('MIGRATED old problem:', JSON.stringify({ track: old.p.baseTrack, stage: old.p.stage, due: old.p.dueDate, photos: old.p.images.solutionPhotos, hasOld: 'solutionPhoto' in old.p.images, rv: old.p.reviews }), '| light reasons:', old.light);

  // ---- 2) 테스트 모드에서 새 기능
  await page.click('#tabbar [data-go=settings]');
  await page.click('text=테스트 모드 켜기'); await page.waitForSelector('.test-card');
  await page.fill('.test-card input[type=date]', '2026-11-27'); await page.dispatchEvent('.test-card input[type=date]', 'change'); await page.waitForTimeout(200);
  const imgs = [];
  for (let i = 1; i <= 3; i++) {
    const data = await page.evaluate((i) => { const c = document.createElement('canvas'); c.width = 1400; c.height = 1000; const x = c.getContext('2d'); x.fillStyle = ['#fff3f3','#f3fff3','#f3f3ff'][i-1]; x.fillRect(0,0,1400,1000); x.fillStyle = '#000'; x.font = '120px sans-serif'; x.fillText('풀이 ' + i + '쪽', 80, 300); return c.toDataURL('image/jpeg', .9); }, i);
    const f = `${SP}/sol${i}.jpg`; fs.writeFileSync(f, Buffer.from(data.split(',')[1], 'base64')); imgs.push(f);
  }
  await page.click('#tabbar [data-go=add]'); await page.waitForTimeout(300);
  await page.fill('#screen-add .date-input', '2026-11-10'); await page.dispatchEvent('#screen-add .date-input', 'change');
  console.log('date hint:', await page.locator('#screen-add .date-row .hint').innerText());
  let [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#screen-add >> text=🖼 갤러리에서 고르기')]);
  await fc.setFiles(SP + '/test.jpg'); await page.click('text=✓ 자르기 완료');
  [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#screen-add >> text=🖼 갤러리 (여러 장 가능)')]);
  console.log('gallery picker allows multiple:', fc.isMultiple());
  await fc.setFiles(imgs); await page.waitForTimeout(800);
  console.log('solution photos:', await page.locator('#screen-add .sol-photo').count());
  await page.locator('#screen-add .sol-photo').nth(2).locator('button[aria-label="앞으로"]').click(); // 3번을 2번 자리로
  await page.locator('#screen-add .sol-photo').nth(0).locator('button[aria-label="빼기"]').click(); // 1번 빼기
  console.log('after remove:', await page.locator('#screen-add .sol-photo').count());
  await page.click('#screen-add .chip:has-text("계산 실수")');
  await page.click('#screen-add summary:has-text("이미 복습한 기록")');
  for (const [d, res] of [['2026-11-14', '맞음'], ['2026-11-11', '맞음']]) {
    await page.click('text=+ 지난 복습 기록 추가');
    await page.fill('.modal input[type=date]', d);
    await page.click(`.modal .chip:has-text("${res}")`); await page.click('.modal button:has-text("확인")');
  }
  // 범위 밖 날짜 거절
  await page.click('text=+ 지난 복습 기록 추가'); await page.fill('.modal input[type=date]', '2026-11-05'); await page.click('.modal .chip:has-text("맞음")'); await page.click('.modal button:has-text("확인")'); await page.click('.modal button:has-text("취소")');
  console.log('past list:', (await page.locator('.past-list').innerText()).replace(/\s+/g, ' '));
  await page.screenshot({ path: SP + '/f-add.png', fullPage: true });
  await page.click('#screen-add >> text=💾 저장'); await page.waitForTimeout(700);
  const dump = () => page.evaluate(() => new Promise(r => { const q = indexedDB.open('wrongnote-test'); q.onsuccess = () => { const t = q.result.transaction('problems'); const a = t.objectStore('problems').getAll(); t.oncomplete = () => r(a.result.map(p => ({ id: p.id, created: p.createdDate, base: p.baseTrack, track: p.track, stage: p.stage, due: p.dueDate, photos: p.images.solutionPhotos.length, rv: p.reviews.map(x => `${x.date}:${x.result}:${x.fromTrack}${x.stage}${x.track ? '->' + x.track : ''}`) }))); }; }));
  console.log('SAVED:', JSON.stringify(await dump()));
  console.log('home:', (await (async () => { await page.click('#tabbar [data-go=home]'); await page.waitForTimeout(400); return page.locator('#screen-home').innerText(); })()).replace(/\s+/g, ' ').slice(0, 80));

  // ---- 3) 복습: 틀림 → 이유 고르기
  await page.click('text=▶ 복습 시작'); await page.waitForSelector('text=👀 풀이 보기');
  console.log('review top:', (await page.locator('.review-top').innerText()).replace(/\s+/g, ' '), '|', await page.locator('#screen-review .badge').first().innerText());
  await page.click('text=👀 풀이 보기'); await page.waitForSelector('.grade-row');
  console.log('grade:', (await page.locator('.grade-row').innerText()).replace(/\s+/g, ' '));
  await page.screenshot({ path: SP + '/f-review.png', fullPage: true });
  await page.click('.grade.bad'); await page.waitForSelector('.modal');
  await page.click('.modal .chip:has-text("개념 부족")');
  console.log('course note:', await page.locator('.course-note').innerText());
  await page.screenshot({ path: SP + '/f-wrong.png' });
  await page.click('.modal button:has-text("확인")'); await page.click('text=풀이 없이 다음 →'); await page.waitForTimeout(600);
  console.log('AFTER WRONG:', JSON.stringify(await dump()));

  // ---- 4) 상세: 기록 지우기 / 추가
  await page.click('#tabbar [data-go=list]'); await page.waitForSelector('.item'); await page.click('.item'); await page.waitForTimeout(500);
  await page.screenshot({ path: SP + '/f-detail.png', fullPage: true });
  await page.locator('table.log button[aria-label="기록 지우기"]').last().click(); await page.waitForTimeout(500);
  console.log('after delete last:', JSON.stringify(await dump()));
  // ---- 5) 수정: 날짜를 복습 기록보다 늦게 → 거절, 11/9로 → 허용
  await page.click('text=✏️ 수정'); await page.waitForTimeout(500);
  console.log('edit photos shown:', await page.locator('#screen-edit .sol-photo').count());
  await page.fill('#screen-edit .date-input', '2026-11-20'); await page.click('#screen-edit >> text=💾 수정 저장'); await page.waitForTimeout(300);
  await page.fill('#screen-edit .date-input', '2026-11-09'); await page.click('#screen-edit >> text=💾 수정 저장'); await page.waitForTimeout(600);
  console.log('after date edit:', JSON.stringify(await dump()));
  await page.click('#tabbar [data-go=settings]'); await page.waitForTimeout(300);
  console.log('reason rows:', (await page.locator('.card:has-text("틀린 이유") .unit-list').innerText()).replace(/\s+/g, ' '));
  console.log('ERRORS:', errors);
  await browser.close();
})();
