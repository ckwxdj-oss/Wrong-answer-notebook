// 브라우저 테스트 (Playwright). 혼자 돌리지 말고 tests/browser/run.sh로 실행하세요.
const { chromium } = require('playwright');
const SP = process.argv[2];
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1100, height: 1400 } });
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('dialog', d => { console.log('  [dialog]', d.message().replace(/\n+/g, ' / ')); d.accept(); });
  const dump = () => page.evaluate(() => new Promise(r => { const q = indexedDB.open('wrongnote-test'); q.onsuccess = () => { const t = q.result.transaction(['problems', 'images']); const a = t.objectStore('problems').getAll(); const b = t.objectStore('images').count(); t.oncomplete = () => r({ images: b.result, rv: a.result.filter(p => p.reviews.length).map(p => p.reviews.map(x => `${x.date}:${x.result}${x.images ? `[사진${x.images.photos.length},펜${x.images.drawing ? 1 : 0}]` : ''}`).join(' ')) }); }; }));
  await page.goto('http://localhost:8123/#settings');
  await page.waitForTimeout(700); if (await page.locator('.modal.welcome').count()) { await page.click('text=처음이에요, 새로 시작할게요'); await page.waitForTimeout(200); }
  await page.click('text=테스트 모드 켜기'); await page.waitForSelector('.test-card');
  await page.fill('.test-card input[type=date]', '2026-12-01'); await page.dispatchEvent('.test-card input[type=date]', 'change'); await page.waitForTimeout(200);
  await page.click('text=예시 오답 5개 만들기'); await page.waitForTimeout(1200);
  await page.click('#testbar button'); await page.waitForTimeout(300); // 12/2
  console.log('start:', JSON.stringify(await dump()));
  await page.click('#tabbar [data-go=home]'); await page.click('text=▶ 복습 시작'); await page.waitForSelector('text=👀 풀이 보기');
  // 1번 문제: 맞음 → 사진 2장 + 펜
  await page.click('text=👀 풀이 보기'); await page.click('.grade.ok');
  await page.waitForSelector('text=이번에 푼 풀이 넣기');
  let [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#screen-review >> text=🖼 갤러리 (여러 장 가능)')]);
  await fc.setFiles([SP + '/sol1.jpg', SP + '/sol2.jpg']); await page.waitForTimeout(800);
  await page.click('#screen-review >> text=✍️ S펜으로 쓰기'); await page.waitForTimeout(300);
  await page.evaluate(() => window.scrollBy(0, document.querySelector('#screen-review .pen-canvas').getBoundingClientRect().top - 300));
  const cb = await page.locator('#screen-review .pen-canvas').boundingBox();
  await page.mouse.move(cb.x + 60, cb.y + 60); await page.mouse.down();
  for (let i = 0; i < 15; i++) await page.mouse.move(cb.x + 60 + i * 20, cb.y + 60 + (i % 2) * 30);
  await page.mouse.up();
  await page.screenshot({ path: SP + '/rv-step.png', fullPage: true });
  await page.click('text=💾 풀이 저장하고 다음'); await page.waitForTimeout(700);
  // 2번 문제: 애매함 → 풀이 없이 저장 버튼 누르면 안내, 그다음 풀이 없이 다음
  await page.click('text=👀 풀이 보기'); await page.click('.grade.meh'); await page.waitForSelector('text=이번에 푼 풀이 넣기');
  await page.click('text=💾 풀이 저장하고 다음'); await page.waitForTimeout(200);
  await page.click('text=풀이 없이 다음 →'); await page.waitForTimeout(700);
  // 3번 문제: 틀림 → 이유 → 평가 다시 고르기 → 맞음 → 풀이 없이
  await page.click('text=👀 풀이 보기'); await page.click('.grade.bad'); await page.click('.modal .chip >> nth=1'); await page.click('.modal button:has-text("확인")');
  await page.waitForSelector('text=이번에 푼 풀이 넣기'); await page.click('text=← 평가 다시 고르기');
  console.log('back to grades:', await page.locator('.grade-row').count() === 1);
  await page.click('.grade.ok'); await page.click('text=풀이 없이 다음 →'); await page.waitForTimeout(700);
  console.log('after 3 reviews:', JSON.stringify(await dump()));
  // 1번 문제가 다시 나오는 날(12/5)로 가서 풀이 보기
  for (let i = 0; i < 3; i++) { await page.click('#testbar button'); await page.waitForTimeout(200); }
  await page.click('#tabbar [data-go=list]'); await page.waitForSelector('.item');
  // 사진 붙은 문제 찾아서 상세로
  const id = await page.evaluate(() => new Promise(r => { const q = indexedDB.open('wrongnote-test'); q.onsuccess = () => { const a = q.result.transaction('problems').objectStore('problems').getAll(); a.onsuccess = () => r(a.result.find(p => p.reviews.some(x => x.images)).id); }; }));
  await page.goto('http://localhost:8123/#detail/' + id); await page.waitForTimeout(600);
  console.log('summary:', await page.locator('.rv-sols summary').innerText(), '| 📎 in table:', await page.locator('table.log .clip').count());
  await page.click('.rv-sols summary'); await page.waitForTimeout(600);
  console.log('images in review solutions:', await page.locator('.rv-sols img').count(), '| heading:', await page.locator('.rv-sol h3').innerText());
  await page.screenshot({ path: SP + '/rv-detail.png', fullPage: true });
  await page.locator('table.log button[aria-label="기록 지우기"]').first().click(); await page.waitForTimeout(500);
  console.log('after deleting that record:', JSON.stringify(await dump()));
  console.log('ERRORS:', errors);
  await browser.close();
})();
