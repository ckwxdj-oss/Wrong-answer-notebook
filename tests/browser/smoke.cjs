// 브라우저 테스트 (Playwright). 혼자 돌리지 말고 tests/browser/run.sh로 실행하세요.
const { chromium } = require('playwright');
const fs = require('fs');
const SP = process.argv[2];
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1100, height: 1500 } });
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('dialog', d => { console.log('dialog:', d.message()); d.accept(); });
  await page.goto('http://localhost:8123/');
  await page.waitForTimeout(700); if (await page.locator('.modal.welcome').count()) { await page.click('text=처음이에요, 새로 시작할게요'); await page.waitForTimeout(200); }
  // make a test image
  const dataUrl = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 3000; c.height = 2000; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0,0,3000,2000); x.fillStyle='#000'; x.font='200px sans-serif'; x.fillText('문제 1. x^2=4', 100, 400); return c.toDataURL('image/jpeg', .9); });
  fs.writeFileSync(SP + '/test.jpg', Buffer.from(dataUrl.split(',')[1], 'base64'));
  await page.screenshot({ path: SP + '/1-home.png' });
  await page.click('#tabbar [data-go=add]');
  // try saving empty
  await page.click('text=💾 저장');
  // pick photo from gallery
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('text=🖼 갤러리에서 고르기')]);
  await fc.setFiles(SP + '/test.jpg');
  await page.waitForSelector('.cropper');
  await page.waitForTimeout(300);
  // drag se handle inward
  const se = await page.locator('.crop-h.se').boundingBox();
  await page.mouse.move(se.x + 28, se.y + 28); await page.mouse.down(); await page.mouse.move(se.x - 200, se.y - 150, { steps: 5 }); await page.mouse.up();
  await page.screenshot({ path: SP + '/2-crop.png' });
  await page.click('text=✓ 자르기 완료');
  await page.waitForSelector('#screen-add .photo-preview');
  // draw with mouse on the canvas
  await page.evaluate(() => window.scrollBy(0, document.querySelector('.pen-canvas').getBoundingClientRect().top - 300));
  const cb = await page.locator('.pen-canvas').boundingBox();
  await page.mouse.move(cb.x + 50, cb.y + 50); await page.mouse.down();
  for (let i = 0; i < 20; i++) await page.mouse.move(cb.x + 50 + i * 15, cb.y + 50 + Math.sin(i) * 30);
  await page.mouse.up();
  await page.click('text=⬇️ 아래로 늘리기');
  // reasons
  await page.click('#screen-add .chip:has-text("계산 실수")');
  await page.click('#screen-add .chip:has-text("조건 놓침")');
  console.log('chips on:', await page.locator('#screen-add .chip.on').allTextContents(), await page.locator('#screen-add label.field').count()); await page.screenshot({path: SP+'/dbg.png', fullPage:true});
  await page.fill('#screen-add .field input', 'x>0');
  await page.click('#screen-add summary');
  await page.fill('input[placeholder="교재 이름"]', '쎈 수학1');
  await page.fill('input[placeholder="페이지"]', '45');
  await page.click('#screen-add .chip:has-text("삼각함수")');
  await page.screenshot({ path: SP + '/3-add.png', fullPage: true });
  await page.click('text=💾 저장');
  await page.waitForTimeout(800);
  console.log('after save: book field =', await page.inputValue('input[placeholder="교재 이름"]'), '| photo-empty present =', await page.locator('#screen-add .photo-empty').count());
  console.log('selected unit chip:', await page.locator('#screen-add .chip.on').allTextContents());
  await page.click('#tabbar [data-go=list]');
  await page.waitForSelector('.item');
  await page.screenshot({ path: SP + '/4-list.png' });
  await page.click('.item');
  await page.waitForSelector('#screen-detail .photo-preview');
  await page.waitForTimeout(300);
  await page.screenshot({ path: SP + '/5-detail.png', fullPage: true });
  const rec = await page.evaluate(() => new Promise(r => { const q = indexedDB.open('wrongnote'); q.onsuccess = () => { const t = q.result.transaction(['problems','images']); const a = t.objectStore('problems').getAll(); const b = t.objectStore('images').getAll(); t.oncomplete = () => r({ p: a.result.map(x => ({...x, thumb: x.thumb.size})), imgs: b.result.map(i => i.blob.type + ' ' + i.blob.size) }); }; }));
  console.log(JSON.stringify(rec, null, 1));
  // edit
  await page.click('text=✏️ 수정');
  await page.waitForSelector('#screen-edit .drawing-holder');
  await page.click('#screen-edit .chip:has-text("시간 부족")');
  await page.click('text=💾 수정 저장');
  await page.waitForSelector('#screen-detail .tag:has-text("시간 부족")');
  await page.click('#tabbar [data-go=settings]');
  await page.waitForTimeout(300);
  await page.screenshot({ path: SP + '/6-settings.png', fullPage: true });
  // reload persists
  await page.reload(); await page.click('#tabbar [data-go=list]'); await page.waitForSelector('.item');
  console.log('items after reload:', await page.locator('.item').count());
  console.log('ERRORS:', errors);
  await browser.close();
})();
