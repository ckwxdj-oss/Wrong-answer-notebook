// 브라우저 테스트 (Playwright). 혼자 돌리지 말고 tests/browser/run.sh로 실행하세요.
const { chromium } = require('playwright');
const fs = require('fs');
const SP = process.argv[2];
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 1400 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('dialog', d => { console.log('  [dialog]', d.message().replace(/\n+/g, ' / ')); d.accept(); });
  const setDate = async (d) => { await page.click('#tabbar [data-go=settings]'); await page.fill('.test-card input[type=date]', d); await page.dispatchEvent('.test-card input[type=date]', 'change'); await page.waitForTimeout(200); };
  const home = async () => { await page.click('#tabbar [data-go=home]'); await page.waitForTimeout(400); return (await page.locator('#screen-home').innerText()).replace(/\s+/g, ' ').slice(0, 90); };
  const dump = () => page.evaluate(() => new Promise(r => { const q = indexedDB.open('wrongnote-test'); q.onsuccess = async () => {
    const t = q.result.transaction(['problems', 'images', 'subjects', 'reasons']); const a = t.objectStore('problems').getAll(); const b = t.objectStore('images').getAll(); const s = t.objectStore('subjects').getAll(); const rs = t.objectStore('reasons').getAll();
    t.oncomplete = async () => { const sum = async (blob) => { const buf = new Uint8Array(await blob.arrayBuffer()); let h = 0; for (const x of buf) h = (h * 31 + x) >>> 0; return blob.type + ':' + buf.length + ':' + h; };
      const imgs = []; for (const i of b.result.sort((x, y) => x.id < y.id ? -1 : 1)) imgs.push(i.id.slice(0, 4) + '=' + await sum(i.blob));
      const ps = []; for (const p of a.result.sort((x, y) => x.id < y.id ? -1 : 1)) ps.push(JSON.stringify({ ...p, thumb: await sum(p.thumb) }));
      r({ problems: ps, imgs, subjects: s.result.map(x => x.name + '/' + x.units.length), reasons: rs.result.length }); }; }; }));

  await page.goto('http://localhost:8123/#settings');
  await page.waitForTimeout(700); if (await page.locator('.modal.welcome').count()) { await page.click('text=처음이에요, 새로 시작할게요'); await page.waitForTimeout(200); }
  await page.click('text=테스트 모드 켜기'); await page.waitForSelector('.test-card');
  await setDate('2026-11-01');
  await page.click('text=예시 오답 5개 만들기'); await page.waitForTimeout(500);
  await page.click('text=+ 과목 추가'); // prompt accepted with '' → cancelled, fine
  console.log('11/07:', await home());
  console.log('11/08 (7일째, 알림 없어야 함):', (await (async()=>{await setDate('2026-11-08'); return home();})()).slice(0,40));
  await setDate('2026-11-09');
  console.log('11/09:', await home());
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('text=지금 백업하기')]);
  const file = SP + '/' + dl.suggestedFilename(); await dl.saveAs(file);
  console.log('downloaded:', dl.suggestedFilename(), fs.statSync(file).size, 'bytes; lines =', fs.readFileSync(file, 'utf8').trim().split('\n').length);
  console.log('after backup:', await home());
  await setDate('2026-11-16');
  console.log('11/16 (백업 후 7일):', (await home()).slice(0, 40));
  await setDate('2026-11-17');
  console.log('11/17:', await home());
  await page.screenshot({ path: SP + '/s4-home.png' });

  const before = await dump();
  // corrupt file must not touch data
  const lines = fs.readFileSync(file, 'utf8').trim().split('\n'); fs.writeFileSync(SP + '/broken.jsonl', lines.slice(0, -2).join('\n'));
  await page.click('#tabbar [data-go=settings]');
  let [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('text=📥 백업 불러오기')]);
  await fc.setFiles(SP + '/broken.jsonl'); await page.waitForTimeout(800);
  console.log('after broken import, problems =', (await dump()).problems.length);
  // wipe test data, then restore
  await page.click('text=테스트 데이터 모두 지우기'); await page.waitForTimeout(600);
  console.log('after wipe, problems =', (await dump()).problems.length);
  [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('text=📥 백업 불러오기')]);
  await fc.setFiles(file); await page.waitForTimeout(1500);
  const after = await dump();
  console.log('restored identical:', JSON.stringify(before) === JSON.stringify(after), '| problems', after.problems.length, 'images', after.imgs.length, 'subjects', after.subjects, 'reasons', after.reasons);
  console.log('home after restore:', await home());
  await page.click('#tabbar [data-go=list]'); await page.waitForSelector('.item img');
  // offline
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); await page.waitForTimeout(500);
  console.log('controlled by SW:', await page.evaluate(() => !!navigator.serviceWorker.controller));
  await ctx.setOffline(true);
  await page.goto('http://localhost:8123/#stats'); await page.waitForTimeout(800);
  console.log('OFFLINE stats:', (await page.locator('#screen-stats').innerText()).replace(/\s+/g, ' ').slice(0, 60));
  await page.click('#tabbar [data-go=settings]'); await page.waitForTimeout(400);
  await page.screenshot({ path: SP + '/s4-settings-offline.png', fullPage: true });
  await ctx.setOffline(false);
  const man = await page.evaluate(async () => (await fetch('manifest.webmanifest')).json());
  console.log('manifest:', man.name, man.display, man.icons.length);
  console.log('ERRORS:', errors);
  await browser.close();
})();
