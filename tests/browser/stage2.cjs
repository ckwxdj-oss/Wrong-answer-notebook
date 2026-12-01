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
  const homeText = async () => { await page.waitForTimeout(400); return (await page.locator('#screen-home').innerText()).replace(/\s+/g, ' '); };
  await page.goto('http://localhost:8123/');
  await page.waitForTimeout(700); if (await page.locator('.modal.welcome').count()) { await page.click('text=처음이에요, 새로 시작할게요'); await page.waitForTimeout(200); }
  console.log('REAL home:', await homeText());
  await page.click('#tabbar [data-go=settings]');
  await page.click('text=테스트 모드 켜기');
  await page.fill('.test-card input[type=date]', '2026-12-01'); await page.dispatchEvent('.test-card input[type=date]', 'change');
  for (let i = 0; i < 3; i++) { await page.click('text=예시 오답 5개 만들기'); await page.waitForTimeout(400); }
  await page.click('#tabbar [data-go=home]');
  console.log('12/1 home:', await homeText());
  // advance 3 days via top bar
  for (let i = 0; i < 3; i++) { await page.click('#testbar button'); await page.waitForTimeout(150); }
  console.log('12/4 home:', await homeText());
  for (let i = 0; i < 2; i++) { await page.click('#testbar button'); await page.waitForTimeout(150); }
  console.log('12/6 home:', await homeText());
  await page.screenshot({ path: SP + '/s2-home.png' });
  await page.click('text=▶ 복습 시작');
  await page.waitForSelector('text=👀 풀이 보기');
  console.log('review top:', await page.locator('.review-top').innerText());
  await page.screenshot({ path: SP + '/s2-review1.png' });
  await page.click('text=👀 풀이 보기');
  await page.waitForSelector('.grade-row');
  console.log('grade buttons:', (await page.locator('.grade-row').innerText()).replace(/\s+/g, ' '));
  await page.screenshot({ path: SP + '/s2-review2.png', fullPage: true });
  // grade 10: mix
  const plan = ['correct','correct','vague','wrong','correct','correct','correct','correct','correct','correct'];
  for (const r of plan) {
    if (await page.locator('text=👀 풀이 보기').count()) await page.click('text=👀 풀이 보기');
    await page.waitForSelector('.grade-row');
    await page.click({correct:'.grade.ok', vague:'.grade.meh', wrong:'.grade.bad'}[r]);
    if (r === 'wrong') { await page.click('.modal .chip >> nth=0'); await page.click('.modal button:has-text("확인")'); }
    await page.click('text=풀이 없이 다음 →');
    await page.waitForTimeout(250);
  }
  console.log('after 10:', (await page.locator('#screen-review').innerText()).replace(/\s+/g, ' '));
  await page.click('text=🏠 홈으로');
  console.log('12/6 home after:', await homeText());
  await page.click('#testbar button'); await page.waitForTimeout(200);
  console.log('12/7 home:', await homeText());
  // check a problem's history in list/detail
  await page.click('#tabbar [data-go=list]');
  await page.waitForSelector('.item');
  await page.screenshot({ path: SP + '/s2-list.png' });
  const ps = await page.evaluate(() => new Promise(r => { const q = indexedDB.open('wrongnote-test'); q.onsuccess = () => { const t = q.result.transaction('problems'); const a = t.objectStore('problems').getAll(); t.oncomplete = () => r(a.result.map(p => ({ stage: p.stage, due: p.dueDate, rv: p.reviews.map(x => x.date + ':' + x.result).join(',') }))); }; }));
  console.log(JSON.stringify(ps));
  // turn off -> real data
  await page.click('#tabbar [data-go=settings]');
  await page.click('text=테스트 모드 끄기');
  await page.click('#tabbar [data-go=home]');
  console.log('REAL home after off:', await homeText(), '| testbar hidden:', await page.locator('#testbar').isHidden());
  // reload: test mode persisted off; turn on again → test data kept with date
  await page.click('#tabbar [data-go=settings]'); await page.click('text=테스트 모드 켜기'); await page.reload();
  await page.waitForTimeout(500);
  console.log('after reload in test mode:', await page.locator('#testbar').innerText(), '|', await homeText());
  console.log('ERRORS:', errors);
  await browser.close();
})();
