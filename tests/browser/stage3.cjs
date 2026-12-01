// 브라우저 테스트 (Playwright). 혼자 돌리지 말고 tests/browser/run.sh로 실행하세요.
const { chromium } = require('playwright');
const SP = process.argv[2];
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1100, height: 1400 } });
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  const answers = ['영어', '', '빈칸 추론'];
  page.on('dialog', d => d.type() === 'prompt' ? d.accept(answers.shift() ?? '') : d.accept());
  await page.goto('http://localhost:8123/#settings');
  await page.waitForTimeout(700); if (await page.locator('.modal.welcome').count()) { await page.click('text=처음이에요, 새로 시작할게요'); await page.waitForTimeout(200); }
  await page.click('text=테스트 모드 켜기'); await page.waitForSelector('.test-card');
  await page.fill('.test-card input[type=date]', '2026-11-01'); await page.dispatchEvent('.test-card input[type=date]', 'change');
  for (let i = 0; i < 4; i++) { await page.click('text=예시 오답 5개 만들기'); await page.waitForTimeout(400); }
  // fake history: graduate 6, add reviews over weeks, varied conditions
  await page.evaluate(() => new Promise(r => { const q = indexedDB.open('wrongnote-test'); q.onsuccess = () => {
    const t = q.result.transaction('problems', 'readwrite'); const st = t.objectStore('problems'); const g = st.getAll();
    g.onsuccess = () => { const conds = ['x>0', 'x > 0, 정수 조건', '정의역', 'n은 자연수', '정수조건'];
      g.result.forEach((p, i) => {
        p.createdDate = ['2026-11-01','2026-11-05','2026-11-10','2026-11-14'][i % 4];
        p.reasonIds = [['calc'], ['missed'], ['concept','missed'], ['time'], ['calc','direction']][i % 5];
        p.reasonDetails = p.reasonIds.includes('missed') ? { missed: conds[i % 5] } : {};
        p.reviews = [{ date: '2026-11-08', result: i % 3 ? 'correct' : 'wrong', stage: 0 }, { date: '2026-11-15', result: i % 4 ? 'correct' : 'vague', stage: 1 }];
        if (i < 6) { p.stage = 'graduated'; p.dueDate = null; p.graduatedDate = '2026-11-20'; }
        st.put(p);
      }); };
    t.oncomplete = r; }; }));
  await page.fill('.test-card input[type=date]', '2026-11-28'); await page.dispatchEvent('.test-card input[type=date]', 'change');
  await page.click('#tabbar [data-go=stats]'); await page.waitForTimeout(500);
  await page.screenshot({ path: SP + '/s3-stats.png', fullPage: true });
  // graduated
  await page.click('#tabbar [data-go=home]'); await page.click('text=🎓 졸업 모아보기'); await page.waitForTimeout(300);
  console.log('grad head:', await page.locator('.grad-head').innerText());
  await page.click('text=모두 펼치기'); await page.waitForTimeout(600);
  await page.locator('.grad-item >> text=👀 풀이 보기').first().click(); await page.waitForTimeout(300);
  await page.screenshot({ path: SP + '/s3-grad.png' });
  await page.locator('.grad-item >> text=🔁 다시 복습에 넣기').first().click(); await page.waitForTimeout(400);
  console.log('items after restart:', await page.locator('.grad-item').count());
  // reason-type subject
  await page.click('#tabbar [data-go=settings]');
  await page.click('text=+ 과목 추가'); await page.click('.choice:has-text("근거 메모형")'); await page.waitForTimeout(300);
  await page.locator('.subject-block:has-text("영어") >> text=+ 단원 추가').click(); await page.waitForTimeout(300);
  console.log('settings subjects:', (await page.locator('.subject-block').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').slice(0, 60)));
  await page.click('#tabbar [data-go=add]');
  await page.click('#screen-add .chip:has-text("영어")');
  console.log('solution card hidden:', await page.locator('#screen-add .card:has-text("2. 풀이")').isHidden(), '| memo card visible:', await page.locator('#screen-add .card:has-text("2. 답과 근거")').isVisible());
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#screen-add >> text=🖼 갤러리에서 고르기')]);
  await fc.setFiles(SP + '/test.jpg'); await page.click('text=✓ 자르기 완료');
  await page.click('#screen-add .chip:has-text("빈칸 추론")');
  await page.fill('#screen-add textarea >> nth=0', '②번. 두 번째 문장이 주제문이라고 생각함');
  await page.fill('#screen-add textarea >> nth=1', '정답 ④. 마지막 문장 However 뒤가 주제');
  await page.click('#screen-add .chip:has-text("개념 부족")');
  await page.click('text=💾 저장'); await page.waitForTimeout(600);
  // jump 3 days, review the english one
  for (let i = 0; i < 3; i++) { await page.click('#testbar button'); await page.waitForTimeout(150); }
  await page.click('#tabbar [data-go=list]'); await page.selectOption('.filters select >> nth=0', { label: '영어' }); await page.waitForTimeout(300);
  await page.click('.item'); await page.waitForTimeout(400);
  await page.screenshot({ path: SP + '/s3-eng-detail.png', fullPage: true });
  await page.click('#tabbar [data-go=stats]'); await page.click('.filter-chips .chip:has-text("영어")'); await page.waitForTimeout(300);
  console.log('eng stats:', (await page.locator('#screen-stats').innerText()).replace(/\s+/g, ' ').slice(0, 200));
  console.log('ERRORS:', errors);
  await browser.close();
})();
