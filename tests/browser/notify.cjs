// 브라우저 테스트 (Playwright). 혼자 돌리지 말고 tests/browser/run.sh로 실행하세요.
const { chromium } = require('playwright');
const SP = process.argv[2];
(async () => {
  // 시간대를 정해서 지금이 낮 12시쯤이 되게 함 (알림 시간 7~22시 확인용)
  const utcH = new Date().getUTCHours(); const off = ((12 - utcH) + 24) % 24; const o = off > 12 ? off - 24 : off;
  const tz = o === 0 ? 'Etc/GMT' : `Etc/GMT${o > 0 ? '-' : '+'}${Math.abs(o)}`;
  const browser = await chromium.launch({ channel: 'chromium' });
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 1400 }, timezoneId: tz, permissions: ['notifications'] });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('dialog', d => d.accept());
  await page.goto('http://localhost:8123/');
  await page.waitForTimeout(700); if (await page.locator('.modal.welcome').count()) { await page.click('text=처음이에요, 새로 시작할게요'); await page.waitForTimeout(200); }
  await page.evaluate(() => navigator.serviceWorker.ready); await page.reload(); await page.waitForTimeout(500);
  console.log('tz', tz, 'page hour', await page.evaluate(() => new Date().getHours()), '| sw type module ok:', await page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration()).active));
  const notes = () => page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map(n => n.title + ' | ' + n.body + ' | ' + JSON.stringify(n.data)));
  const send = (msg) => page.evaluate((msg) => new Promise(async (res) => {
    const h = (e) => { if (e.data?.type === 'notify-result') { navigator.serviceWorker.removeEventListener('message', h); res(e.data); } };
    navigator.serviceWorker.addEventListener('message', h);
    (await navigator.serviceWorker.ready).active.postMessage(msg);
    setTimeout(() => res('timeout'), 5000);
  }), msg);

  await page.click('#tabbar [data-go=settings]'); await page.waitForTimeout(500);
  console.log('card before:', (await page.locator('.card:has-text("복습 알림")').innerText()).replace(/\s+/g, ' ').slice(0, 60));
  console.log('CHECK_NOW while off:', JSON.stringify(await send('CHECK_NOW')));
  await page.click('text=🔔 알림 켜기'); await page.waitForTimeout(800);
  console.log('card after on:', (await page.locator('.card:has-text("복습 알림")').innerText()).replace(/\s+/g, ' ').slice(0, 150));
  console.log('CHECK_NOW, nothing due:', JSON.stringify(await send('CHECK_NOW')));
  await page.click('text=테스트 알림 보내기'); await page.waitForTimeout(800);
  console.log('test notification:', await notes());
  // 테스트 모드에서 복습할 문제 만들기 (알림 설정은 진짜 DB에 있어도 테스트 데이터로 확인)
  await page.click('text=테스트 모드 켜기'); await page.waitForSelector('.test-card');
  await page.click('text=예시 오답 5개 만들기'); await page.waitForTimeout(600);
  await page.click('text=다음 날로 ▶'); await page.waitForTimeout(300);
  console.log('notify card still on in test mode:', (await page.locator('.card:has-text("복습 알림")').innerText()).includes('켜져'));
  console.log('CHECK_NOW, 5 due:', JSON.stringify(await send('CHECK_NOW')));
  console.log('notifications:', await notes());
  console.log('CHECK_NOW again same day:', JSON.stringify(await send('CHECK_NOW')));
  // 알림을 누른 것처럼: SW가 보낸 go 메시지 처리 확인
  await page.click('#tabbar [data-go=home]'); await page.waitForTimeout(300);
  await page.evaluate(() => navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { type: 'go', path: 'review' } })));
  await page.waitForTimeout(500);
  console.log('after notification tap → screen:', await page.locator('#title').innerText());
  // 앱을 다시 열면 떠 있던 알림은 닫힘
  await page.reload(); await page.waitForTimeout(800);
  console.log('notifications after reopening app:', await notes());
  // 백업 파일에 알림 설정이 안 들어가는지
  console.log('ERRORS:', errors);
  await browser.close();
})();
