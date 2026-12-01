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
  await page.goto('http://localhost:8123/#settings');
  await page.waitForTimeout(700); if (await page.locator('.modal.welcome').count()) { await page.click('text=처음이에요, 새로 시작할게요'); await page.waitForTimeout(200); }
  await page.click('text=테스트 모드 켜기'); await page.waitForSelector('.test-card');
  const add = async (title, unit, reason) => {
    await page.click('#tabbar [data-go=add]'); await page.waitForTimeout(300);
    if (title) await page.fill('#screen-add .title-input', title);
    await page.click(`#screen-add .chip:has-text("${unit}")`);
    const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#screen-add >> text=🖼 갤러리에서 고르기')]);
    await fc.setFiles(SP + '/test.jpg'); await page.click('text=✓ 자르기 완료');
    await page.click(`#screen-add .chip:has-text("${reason}")`);
    await page.click('#screen-add >> text=💾 저장'); await page.waitForTimeout(700);
    console.log(`saved "${title}" → title input cleared:`, (await page.inputValue('#screen-add .title-input')) === '');
  };
  await add('지수방정식 — 밑 조건 확인', '지수함수와 로그함수', '조건 놓침');
  await add('', '미분', '계산 실수');
  await page.click('#tabbar [data-go=list]'); await page.waitForSelector('.item');
  console.log('cards:', (await page.locator('.item-body').allInnerTexts()).map(t => t.split('\n').slice(0, 2).join(' / ')));
  await page.screenshot({ path: SP + '/t-list.png' });
  for (const q of ['밑 조건', '지수', '미분', '없는말']) {
    await page.fill('.search-input', q); await page.waitForTimeout(150);
    console.log(`search "${q}":`, await page.locator('.item').count(), '| focus kept:', await page.evaluate(() => document.activeElement?.classList.contains('search-input')));
  }
  await page.fill('.search-input', '');
  // 제목 없는 문제에 수정으로 제목 붙이기
  await page.locator('.item:has-text("미분")').click(); await page.waitForTimeout(400);
  await page.click('text=✏️ 수정'); await page.waitForTimeout(400);
  await page.fill('#screen-edit .title-input', '극값 계산 — 부호 실수');
  await page.click('#screen-edit >> text=💾 수정 저장'); await page.waitForTimeout(600);
  console.log('detail header:', (await page.locator('#screen-detail .title-block').innerText()).replace(/\n/g, ' / '));
  await page.screenshot({ path: SP + '/t-detail.png', clip: { x: 0, y: 0, width: 1100, height: 400 } });
  // 복습 화면
  for (let i = 0; i < 1; i++) { await page.click('#testbar button'); await page.waitForTimeout(200); }
  await page.click('#tabbar [data-go=home]'); await page.click('text=▶ 복습 시작'); await page.waitForTimeout(500);
  console.log('review header:', (await page.locator('#screen-review .title-block').first().innerText()).replace(/\n/g, ' / '));
  console.log('ERRORS:', errors);
  await browser.close();
})();
