// 브라우저 테스트 (Playwright). 혼자 돌리지 말고 tests/browser/run.sh로 실행하세요.
// 이전 버전을 설치한 상태에서 새 버전으로 바뀌면 업데이트 알림이 뜨는지
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const [SITE, NEWREV] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch(); const page = await b.newPage();
  const logs = []; page.on('console', m => logs.push(m.type() + ': ' + m.text()));
  await page.goto('http://localhost:8124/'); await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForTimeout(500);
  console.log('old version installed:', await page.evaluate(async () => (await caches.keys()).join(',')));
  execSync(`cd ${process.cwd()} && git archive ${NEWREV} | tar -x -C ${SITE}`); // 새 버전 배포
  await page.reload(); await page.waitForTimeout(3000);
  const bar = await page.locator('.update-bar').count();
  console.log('update bar shown after new deploy:', bar > 0);
  if (bar) { await Promise.all([page.waitForEvent('load'), page.click('.update-bar button')]); await page.waitForTimeout(800);
    await page.click('#helpBtn'); await page.waitForTimeout(300);
    console.log('help has 알림 section:', await page.locator('summary:has-text("복습 알림 받기")').count() > 0, '| caches:', await page.evaluate(async () => (await caches.keys()).join(','))); }
  console.log(logs.filter(l => /error|warn/i.test(l)).slice(0, 3));
  await b.close();
})();
