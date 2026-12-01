// 브라우저 테스트 (Playwright). 혼자 돌리지 말고 tests/browser/run.sh로 실행하세요.
const { chromium } = require('playwright');
const SP = process.argv[2];
(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 900, height: 1300 } });
  const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('http://localhost:8123/'); await page.waitForTimeout(500);
  await page.waitForTimeout(700); if (await page.locator('.modal.welcome').count()) { await page.click('text=처음이에요, 새로 시작할게요'); await page.waitForTimeout(200); }
  await page.screenshot({ path: SP + '/h-home.png', clip: { x: 0, y: 0, width: 900, height: 300 } });
  await page.click('#helpBtn'); await page.waitForTimeout(300);
  console.log('title:', await page.locator('#title').innerText(), '| help btn hidden on help page:', await page.locator('#helpBtn').isHidden());
  await page.screenshot({ path: SP + '/h-help.png' });
  await page.click('summary:has-text("④")'); await page.click('summary:has-text("⑧")');
  await page.screenshot({ path: SP + '/h-help-open.png', fullPage: true });
  console.log('sections:', await page.locator('.help-sec').count());
  await page.click('text=🏠 홈으로'); await page.waitForTimeout(300);
  console.log('back home:', await page.locator('#title').innerText(), '| btn visible:', await page.locator('#helpBtn').isVisible());
  await page.click('#tabbar [data-go=list]'); await page.waitForTimeout(300); console.log('btn hidden on list:', await page.locator('#helpBtn').isHidden());
  console.log('ERRORS:', errors); await b.close();
})();
