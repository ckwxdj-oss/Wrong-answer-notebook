// 브라우저 테스트 (Playwright). 혼자 돌리지 말고 tests/browser/run.sh로 실행하세요.
const { chromium } = require('playwright');
const SP = process.argv[2];
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1100, height: 1400 } });
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('dialog', d => d.accept());
  const dump = () => page.evaluate(() => new Promise(r => { const q = indexedDB.open('wrongnote-test'); q.onsuccess = () => { const t = q.result.transaction(['problems', 'images']); const a = t.objectStore('problems').getAll(); const b = t.objectStore('images').count(); t.oncomplete = () => r({ images: b.result, rv: a.result.map(p => p.reviews.map(x => `${x.date}:${x.result}${x.images ? `[사진${x.images.photos.length},펜${x.images.drawing ? 1 : 0}]` : ''}`).join(' ')), due: a.result.map(p => p.dueDate) }); }; }));
  const draw = async (sel) => {
    await page.locator(sel).scrollIntoViewIfNeeded();
    const cb = await page.locator(sel).boundingBox();
    await page.mouse.move(cb.x + 60, cb.y + 60); await page.mouse.down();
    for (let i = 0; i < 12; i++) await page.mouse.move(cb.x + 60 + i * 20, cb.y + 60 + (i % 2) * 30);
    await page.mouse.up();
  };
  await page.goto('http://localhost:8123/#settings');
  await page.waitForTimeout(700); if (await page.locator('.modal.welcome').count()) { await page.click('text=처음이에요, 새로 시작할게요'); await page.waitForTimeout(200); }
  await page.click('text=테스트 모드 켜기'); await page.waitForSelector('.test-card');
  await page.fill('.test-card input[type=date]', '2026-11-27'); await page.dispatchEvent('.test-card input[type=date]', 'change'); await page.waitForTimeout(200);

  // ---- 등록 화면: 11/10 문제 + 지난 복습(11/11 맞음, 사진 2장 + 펜)
  await page.click('#tabbar [data-go=add]'); await page.waitForTimeout(300);
  await page.fill('#screen-add .date-input', '2026-11-10'); await page.dispatchEvent('#screen-add .date-input', 'change');
  let [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#screen-add >> text=🖼 갤러리에서 고르기')]);
  await fc.setFiles(SP + '/test.jpg'); await page.click('text=✓ 자르기 완료');
  await page.click('#screen-add .chip:has-text("개념 부족")');
  await page.click('#screen-add summary:has-text("이미 복습한 기록")');
  await page.click('#screen-add >> text=+ 지난 복습 기록 추가');
  await page.fill('.modal input[type=date]', '2026-11-11'); await page.click('.modal .chip:has-text("맞음")');
  [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('.modal >> text=🖼 갤러리 (여러 장 가능)')]);
  await fc.setFiles([SP + '/sol1.jpg', SP + '/sol2.jpg']); await page.waitForTimeout(700);
  await page.click('.modal >> text=✍️ S펜으로 쓰기'); await page.waitForTimeout(300);
  await draw('.modal .pen-canvas');
  await page.screenshot({ path: SP + '/ps-dialog.png' });
  await page.click('.modal button:has-text("확인")'); await page.waitForTimeout(1500);
  console.log('modal still open?', await page.locator('.modal').count(), '| errors so far:', errors);
  await page.screenshot({ path: SP + '/ps-after-ok.png' });
  // 두 번째: 취소한 기록은 저장 안 됨
  await page.click('#screen-add >> text=+ 지난 복습 기록 추가');
  [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('.modal >> text=🖼 갤러리 (여러 장 가능)')]);
  await fc.setFiles([SP + '/sol3.jpg']); await page.waitForTimeout(500);
  await page.click('.modal button:has-text("취소")');
  console.log('past list:', (await page.locator('.past-list').innerText()).replace(/\s+/g, ' '));
  await page.click('#screen-add >> text=💾 저장'); await page.waitForTimeout(800);
  console.log('after register:', JSON.stringify(await dump()));

  // ---- 상세 화면: 지난 복습 추가 (11/14 애매함, 사진 1장)
  const id = await page.evaluate(() => new Promise(r => { const q = indexedDB.open('wrongnote-test'); q.onsuccess = () => { const a = q.result.transaction('problems').objectStore('problems').getAll(); a.onsuccess = () => r(a.result[0].id); }; }));
  await page.goto('http://localhost:8123/#detail/' + id); await page.waitForTimeout(600);
  await page.click('#screen-detail >> text=+ 지난 복습 기록 추가');
  await page.fill('.modal input[type=date]', '2026-11-14'); await page.click('.modal .chip:has-text("애매함")');
  [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('.modal >> text=🖼 갤러리 (여러 장 가능)')]);
  await fc.setFiles([SP + '/sol3.jpg']); await page.waitForTimeout(500);
  await page.click('.modal button:has-text("확인")'); await page.waitForTimeout(700);
  console.log('after detail add:', JSON.stringify(await dump()));
  console.log('summary:', await page.locator('.rv-sols summary').innerText(), '| 📎:', await page.locator('table.log .clip').count());
  await page.click('.rv-sols summary'); await page.waitForTimeout(600);
  console.log('headings:', await page.locator('.rv-sol h3').allInnerTexts(), '| imgs:', await page.locator('.rv-sols img').count());
  // 지난 기록 없이 추가하면 풀이 없이 저장
  await page.click('#screen-detail >> text=+ 지난 복습 기록 추가');
  await page.fill('.modal input[type=date]', '2026-11-20'); await page.click('.modal .chip:has-text("맞음")'); await page.click('.modal button:has-text("확인")'); await page.waitForTimeout(600);
  console.log('after plain add:', JSON.stringify(await dump()));
  console.log('ERRORS:', errors);
  await browser.close();
})();
