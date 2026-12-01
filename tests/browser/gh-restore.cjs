// 브라우저 테스트 (Playwright). 혼자 돌리지 말고 tests/browser/run.sh로 실행하세요.
const { chromium } = require('playwright');
const path = require('path');
const SP = process.argv[2];
(async () => {
  const { createFakeGitHub } = await import(path.join(process.argv[3], 'tests/fake-github.js'));
  const gh = createFakeGitHub({ owner: 'ckwxdj-oss', token: 'github_pat_GOOD', stale: true });
  gh.put('README.md', '# wrongnote backups');
  gh.put('backups/2026-11-29.json', JSON.stringify({ app: 'wrongnote', version: 1, exportedAt: '2026-11-29T12:00:00Z', data: { subjects: [], reasons: [], problems: [], settings: [] }, images: [] }));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 1400 }, serviceWorkers: 'block' });
  await ctx.route('https://api.github.com/**', async (route) => { const r = route.request(); const res = await gh.fetch(r.url(), { method: r.method(), headers: r.headers(), body: r.postData() || undefined }); route.fulfill({ status: res.status, headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' }, body: Buffer.from(await res.arrayBuffer()) }); });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('dialog', d => { console.log('  [dialog]', d.message().replace(/\n+/g, ' / ')); d.accept(); });
  const dump = () => page.evaluate(() => new Promise(r => { const o = indexedDB.open('wrongnote'); o.onsuccess = async () => { const d = o.result; const t = d.transaction(['problems', 'images', 'subjects', 'reasons']);
    const a = t.objectStore('problems').getAll(); const b = t.objectStore('images').getAll(); const s = t.objectStore('subjects').getAll(); const rs = t.objectStore('reasons').getAll();
    t.oncomplete = async () => { const sum = async (blob) => { const buf = new Uint8Array(await blob.arrayBuffer()); let h = 0; for (const x of buf) h = (h * 31 + x) >>> 0; return blob.type + ':' + buf.length + ':' + h; };
      const imgs = []; for (const i of b.result.sort((x, y) => x.id < y.id ? -1 : 1)) imgs.push(i.id.slice(0, 6) + '=' + await sum(i.blob));
      r({ problems: a.result.sort((x, y) => x.id < y.id ? -1 : 1).map(({ thumb, ...p }) => JSON.stringify(p)), thumbs: a.result.filter(p => p.thumb && p.thumb.size > 0).length, imgs, subjects: JSON.stringify(s.result), reasons: JSON.stringify(rs.result) }); d.close(); }; }; }));
  const mark = () => gh.log.length;
  const reqs = (from) => gh.log.slice(from).map(x => `${x.method} ${x.path.replace('/repos/ckwxdj-oss/wrongnote-backups', '').replace('/contents/', '')}`);

  // 기록 만들기 (화면으로 등록: 문제 사진 + 풀이 사진 2장 + 지난 복습 기록)
  await page.goto('http://localhost:8123/'); await page.waitForTimeout(700);
  await page.click('text=처음이에요, 새로 시작할게요');
  for (const [title, unit] of [['삼각함수 최댓값 — 범위', '삼각함수'], ['로그 밑 조건', '지수함수와 로그함수']]) {
    await page.click('#tabbar [data-go=add]'); await page.waitForTimeout(300);
    await page.fill('#screen-add .title-input', title);
    await page.click(`#screen-add .chip:has-text("${unit}")`);
    let [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#screen-add >> text=🖼 갤러리에서 고르기')]);
    await fc.setFiles(SP + '/test.jpg'); await page.click('text=✓ 자르기 완료');
    [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#screen-add >> text=🖼 갤러리 (여러 장 가능)')]);
    await fc.setFiles([SP + '/sol1.jpg', SP + '/sol2.jpg']); await page.waitForTimeout(600);
    await page.click('#screen-add .chip:has-text("조건 놓침")'); await page.fill('#screen-add .field input', 'x>0');
    await page.click('#screen-add >> text=💾 저장'); await page.waitForTimeout(700);
  }
  // 연결 → 첫 백업
  await page.click('#tabbar [data-go=settings]'); await page.waitForTimeout(500);
  await page.fill('#gh-box input >> nth=0', 'ckwxdj-oss'); await page.fill('#gh-box input[type=password]', 'github_pat_GOOD');
  await page.click('text=연결하고 첫 백업 올리기'); await page.waitForTimeout(2500);
  const original = await dump();
  console.log('A) backed up:', [...gh.files.keys()].filter(k => k.startsWith('backups/')).length, 'files on GitHub | local problems', original.problems.length, 'images', original.imgs.length);

  // 크롬이 통째로 지운 상황 (기록 + 열쇠 모두)
  await page.evaluate(() => new Promise(r => { localStorage.clear(); const x = indexedDB.deleteDatabase('wrongnote'); x.onsuccess = x.onerror = x.onblocked = () => r(); }));
  await page.reload(); await page.waitForTimeout(900);
  console.log('B) after wipe → welcome:', await page.locator('.modal.welcome').count() === 1);
  await page.click('text=☁️ 깃허브 자동 백업에서 되살리기'); await page.waitForTimeout(700);
  let m = mark();
  await page.fill('#gh-box input >> nth=0', 'ckwxdj-oss'); await page.fill('#gh-box input[type=password]', 'github_pat_GOOD');
  await page.click('text=연결하고 첫 백업 올리기'); await page.waitForTimeout(1200);
  console.log('C) reconnect → requests:', reqs(m).join(' | '), '| PUT count:', reqs(m).filter(x => x.startsWith('PUT')).length);
  console.log('   list modal:', (await page.locator('.gh-list h2').innerText()), '| days:', await page.locator('.gh-days li span').allInnerTexts());
  await page.screenshot({ path: SP + '/gr-list.png' });
  m = mark();
  await page.locator('.gh-days li').first().locator('button').click(); await page.waitForTimeout(3000);
  console.log('D) restore requests:', reqs(m).map(x => x.replace(/images\/[0-9a-f-]+/, 'images/…')).join(' | '));
  const restored = await dump();
  console.log('E) identical problems:', JSON.stringify(restored.problems) === JSON.stringify(original.problems),
    '| identical photos:', JSON.stringify(restored.imgs) === JSON.stringify(original.imgs),
    '| subjects/reasons:', restored.subjects === original.subjects && restored.reasons === original.reasons,
    '| thumbs rebuilt:', restored.thumbs, '/', restored.problems.length);
  await page.click('#tabbar [data-go=list]'); await page.waitForTimeout(600);
  console.log('   list:', await page.locator('.item .title-block .item-title').allInnerTexts(), '| thumbnails loaded:', await page.evaluate(() => [...document.querySelectorAll('.item img')].filter(i => i.complete && i.naturalWidth > 0).length));
  await page.screenshot({ path: SP + '/gr-after.png' });
  // 되살린 직후 나가도 다시 올리지 않음(같은 기록) / 예전 날짜(빈 백업) 파일 고르면?
  m = mark();
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }); await page.waitForTimeout(1200);
  console.log('F) leave right after restore → PUTs:', reqs(m).filter(x => x.startsWith('PUT')).length);
  console.log('ERRORS:', errors);
  await browser.close();
})();
