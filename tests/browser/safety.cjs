// 브라우저 테스트 (Playwright). 혼자 돌리지 말고 tests/browser/run.sh로 실행하세요.
const { chromium } = require('playwright');
const fs = require('fs');
const SP = process.argv[2];
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 1400 }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('dialog', d => { console.log('  [dialog]', d.message().replace(/\n+/g, ' / ')); d.accept(); });
  const q = (fn) => page.evaluate(fn);
  const dbInfo = () => q(() => new Promise(r => { const o = indexedDB.open('wrongnote'); o.onsuccess = () => { const d = o.result; const t = d.transaction(['problems', 'images', 'snapshots']); const a = t.objectStore('problems').count(); const b = t.objectStore('images').count(); const c = t.objectStore('snapshots').getAll(); t.oncomplete = () => { r({ version: d.version, problems: a.result, images: b.result, snaps: c.result.map(s => `${s.date}(${s.count})`) }); d.close(); }; }; }));

  // 1) 처음 열기 → 안내 창
  await page.goto('http://localhost:8123/'); await page.waitForTimeout(800);
  console.log('1) welcome shown:', await page.locator('.modal.welcome').count() === 1, '|', (await page.locator('.modal.welcome').innerText()).split('\n').filter(Boolean).join(' | '));
  await page.click('text=처음이에요, 새로 시작할게요'); await page.waitForTimeout(400); await page.reload(); await page.waitForTimeout(800);
  console.log('   after "처음이에요" + reload, shown again:', await page.locator('.modal.welcome').count());

  // 2) 오답 2개 등록 (진짜 데이터)
  for (const title of ['첫 번째 오답', '두 번째 오답']) {
    await page.click('#tabbar [data-go=add]'); await page.waitForTimeout(300);
    await page.fill('#screen-add .title-input', title);
    const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#screen-add >> text=🖼 갤러리에서 고르기')]);
    await fc.setFiles(SP + '/test.jpg'); await page.click('text=✓ 자르기 완료');
    const [fc2] = await Promise.all([page.waitForEvent('filechooser'), page.click('#screen-add >> text=🖼 갤러리 (여러 장 가능)')]);
    await fc2.setFiles([SP + '/sol1.jpg']); await page.waitForTimeout(500);
    await page.click('#screen-add .chip:has-text("개념 부족")');
    await page.click('#screen-add >> text=💾 저장'); await page.waitForTimeout(600);
  }
  console.log('2) after 2 problems:', JSON.stringify(await dbInfo()));
  // 어제·그제 보관본이 있었던 것처럼 넣고 다시 열기 → 오늘 것 추가, 최근 2개만
  await q(() => new Promise(r => { const o = indexedDB.open('wrongnote'); o.onsuccess = () => { const t = o.result.transaction('snapshots', 'readwrite'); for (const d of ['2026-11-27', '2026-11-28']) t.objectStore('snapshots').put({ date: d, count: 0, data: { subjects: [], reasons: [], problems: [], settings: [] } }); t.oncomplete = () => { o.result.close(); r(); }; }; }));
  await page.reload(); await page.waitForTimeout(1000);
  console.log('   reopen → snapshots:', JSON.stringify((await dbInfo()).snaps), '(today kept + newest older one)');

  // 3) 설정 화면 상태
  await page.click('#tabbar [data-go=settings]'); await page.waitForTimeout(500);
  console.log('3) persist line:', (await page.locator('.persist').innerText()).split('\n')[0]);
  console.log('   snapshot buttons:', await page.locator('.btn-col .btn').allInnerTexts());
  await page.screenshot({ path: SP + '/sf-settings.png', fullPage: true });

  // 4) 오답 하나 지우기 → 사진은 남음 → 보관본으로 되돌리기 → 사진까지 돌아옴
  await page.click('#tabbar [data-go=list]'); await page.locator('.item:has-text("두 번째")').click(); await page.waitForTimeout(400);
  await page.click('text=🗑 삭제'); await page.waitForTimeout(500);
  await page.reload(); await page.waitForTimeout(900);
  console.log('4) after delete + reopen:', JSON.stringify(await dbInfo()), '(images kept for snapshot)');
  await page.click('#tabbar [data-go=settings]'); await page.waitForTimeout(400);
  await page.locator('.btn-col .btn').first().click(); await page.waitForTimeout(800);
  await page.click('#tabbar [data-go=list]'); await page.waitForTimeout(500);
  console.log('   after restore: cards =', await page.locator('.item').count(), JSON.stringify(await dbInfo()));
  await page.locator('.item:has-text("두 번째")').click(); await page.waitForTimeout(600);
  console.log('   restored problem photo shown:', await page.evaluate(() => [...document.querySelectorAll('#screen-detail img.photo-preview')].filter(i => i.complete && i.naturalWidth > 0).length), 'images');

  // 5) 파일 백업 → 크롬이 통째로 지운 상황 → 안내 창 → 파일로 되살리기
  await page.click('#tabbar [data-go=settings]'); await page.waitForTimeout(400);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('text=⬇️ 백업 파일 내려받기')]);
  const file = SP + '/' + dl.suggestedFilename(); await dl.saveAs(file);
  console.log('5) exported', dl.suggestedFilename(), fs.statSync(file).size, 'bytes');
  await page.goto('about:blank');
  await ctx.clearCookies();
  const p2 = page; await p2.goto('http://localhost:8123/sw.js');
  await p2.evaluate(() => new Promise(r => { const x = indexedDB.deleteDatabase('wrongnote'); x.onsuccess = x.onerror = x.onblocked = () => r(); }));
  await p2.goto('http://localhost:8123/'); await p2.waitForTimeout(900);
  console.log('   after wipe → welcome shown:', await page.locator('.modal.welcome').count() === 1);
  // 다른 앱 파일 거절
  fs.writeFileSync(SP + '/other.json', JSON.stringify({ app: 'studyplan', data: {} }));
  let [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('text=⬆️ 백업 파일 불러오기')]);
  await fc.setFiles(SP + '/other.json'); await page.waitForTimeout(600);
  await page.reload(); await page.waitForTimeout(900);
  [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('text=⬆️ 백업 파일 불러오기')]);
  await fc.setFiles(file); await page.waitForTimeout(1500);
  console.log('   restored from file:', JSON.stringify(await dbInfo()));
  await page.click('#tabbar [data-go=list]'); await page.waitForTimeout(500);
  console.log('   list titles:', await page.locator('.item .item-title').allInnerTexts());
  console.log('ERRORS:', errors);
  await browser.close();

  // 6) 일요일 팝업 (시계를 일요일로)
  const b2 = await chromium.launch(); const c2 = await b2.newContext({ serviceWorkers: 'block' }); const pg = await c2.newPage();
  pg.on('dialog', d => d.accept());
  await pg.clock.install({ time: new Date('2026-11-29T10:00:00') });
  await pg.goto('http://localhost:8123/sw.js');
  await pg.goto('http://localhost:8123/'); await pg.waitForTimeout(800);
  await pg.click('text=처음이에요, 새로 시작할게요');
  let [f3] = await Promise.all([pg.waitForEvent('filechooser'), pg.click('#tabbar [data-go=settings]').then(() => pg.waitForTimeout(300)).then(() => pg.click('text=📥 백업 불러오기'))]);
  await f3.setFiles(file); await pg.waitForTimeout(1500);
  await pg.evaluate(() => new Promise(r => { const o = indexedDB.open('wrongnote'); o.onsuccess = () => { const t = o.result.transaction('settings', 'readwrite'); t.objectStore('settings').delete('lastBackupAt'); t.oncomplete = () => { o.result.close(); r(); }; }; }));
  await pg.reload(); await pg.waitForTimeout(1000);
  console.log('6) Sunday popup:', (await pg.locator('.modal h2').allInnerTexts()));
  await pg.click('text=다음에 할게요'); await pg.reload(); await pg.waitForTimeout(1000);
  console.log('   reopen same Sunday → popup again?', await pg.locator('.modal').count());
  await pg.evaluate(() => localStorage.setItem('wrongnote.gh', JSON.stringify({ token: 'x' })));
  await pg.evaluate(() => new Promise(r => { const o = indexedDB.open('wrongnote'); o.onsuccess = () => { const t = o.result.transaction('settings', 'readwrite'); t.objectStore('settings').delete('lastWeeklyAsk'); t.oncomplete = () => { o.result.close(); r(); }; }; }));
  await pg.reload(); await pg.waitForTimeout(1000);
  console.log('   with GitHub connected → popup?', await pg.locator('.modal').count());
  await b2.close();
})();
