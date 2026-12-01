// 브라우저 테스트 (Playwright). 혼자 돌리지 말고 tests/browser/run.sh로 실행하세요.
// 가짜 깃허브로 앱의 깃허브 자동 백업 확인
const { chromium } = require('playwright');
const path = require('path');
const SP = process.argv[2];
const REPO = process.argv[3];
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv'); }; // YYYY-MM-DD (오늘 기준)
const TODAY = day(0);
(async () => {
  const { createFakeGitHub } = await import(path.join(REPO, 'tests/fake-github.js'));
  const gh = createFakeGitHub({ owner: 'ckwxdj-oss', repo: 'wrongnote-backups', token: 'github_pat_GOOD', stale: true });
  gh.put('README.md', '# backups');
  for (const d of [day(-35), day(-30), day(-10)]) gh.put(`backups/${d}.json`, '{}'); // 35일·30일·10일 전

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 1400 }, serviceWorkers: 'block' });
  await ctx.route('https://api.github.com/**', async (route) => {
    const req = route.request();
    const res = await gh.fetch(req.url(), { method: req.method(), headers: req.headers(), body: req.postData() || undefined });
    route.fulfill({ status: res.status, headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': res.headers.get('content-type') || 'application/json' }, body: Buffer.from(await res.arrayBuffer()) });
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/api\.github\.com|INTERNET_DISCONNECTED/.test(m.text()) && !/status of 4\d\d/.test(m.text())) errors.push('console: ' + m.text()); });
  page.on('dialog', d => { console.log('  [dialog]', d.message().replace(/\n+/g, ' / ')); d.accept(); });
  const toasts = []; await page.exposeFunction('__toast', (t) => toasts.push(t));
  await page.addInitScript(() => { new MutationObserver(() => { const t = document.querySelector('#toast.show'); if (t) window.__toast(t.textContent); }).observe(document, { subtree: true, attributes: true, attributeFilter: ['class'] }); });
  const reqs = (from) => gh.log.slice(from).map(x => `${x.method} ${x.path.replace('/repos/ckwxdj-oss/wrongnote-backups', '')}`);
  const addProblems = (list) => page.evaluate((list) => new Promise(r => { const o = indexedDB.open('wrongnote'); o.onsuccess = () => { const t = o.result.transaction(['problems', 'images'], 'readwrite');
    for (const p of list) { t.objectStore('images').put({ id: p.id + '-img', blob: new Blob([p.id + ' photo'], { type: 'image/jpeg' }) });
      t.objectStore('problems').put({ id: p.id, title: p.title, createdDate: p.created, createdAt: Date.now(), subjectId: 'math', unitId: 'm1-trig', reasonIds: ['concept'], baseTrack: 'normal', track: 'normal', stage: 0, dueDate: p.due, reviews: [], images: { problem: p.id + '-img', solutionPhotos: [], drawing: null }, thumb: new Blob(['t'], { type: 'image/jpeg' }) }); }
    t.oncomplete = () => { o.result.close(); r(); }; }; }), list);
  const openSettings = async () => { await page.click('#tabbar [data-go=settings]'); await page.waitForTimeout(500); await page.locator('#gh-box').scrollIntoViewIfNeeded(); };

  await page.goto('http://localhost:8123/'); await page.waitForTimeout(700);
  await page.click('text=처음이에요, 새로 시작할게요');
  await addProblems([{ id: 'p1', title: '삼각함수 최댓값', created: day(-2), due: day(-1) }, { id: 'p2', title: '로그 밑 조건', created: day(-1), due: day(2) }]);
  await page.reload(); await page.waitForTimeout(800);

  // 1) 틀린 열쇠 → 401
  await openSettings();
  console.log('owner auto-filled? (localhost라 비어 있음):', JSON.stringify(await page.inputValue('#gh-box input >> nth=0')));
  await page.fill('#gh-box input >> nth=0', 'ckwxdj-oss');
  await page.fill('#gh-box input[type=password]', 'github_pat_WRONG');
  await page.click('text=연결하고 첫 백업 올리기'); await page.waitForTimeout(600);
  console.log('1) wrong token →', await page.locator('.gh-msg').innerText(), '| token cleared:', (await page.inputValue('#gh-box input[type=password]')) === '',
    '| saved cfg:', await page.evaluate(() => localStorage.getItem('wrongnote.gh')));

  // 2) 연결 → 첫 백업
  let mark = gh.log.length;
  await page.fill('#gh-box input[type=password]', 'github_pat_GOOD');
  await page.click('text=연결하고 첫 백업 올리기'); await page.waitForTimeout(2000);
  console.log('2) requests:', reqs(mark).join(' | '));
  console.log('   files now:', [...gh.files.keys()].sort().join(', '));
  console.log('   status:', (await page.locator('#gh-box').innerText()).split('\n').slice(1, 3).join(' / '));
  console.log('   toast:', toasts.at(-1));
  // 3) 열쇠가 어떤 파일에도 없음
  console.log('3) token in any uploaded file:', [...gh.files.keys()].some(p => (gh.read(p) || '').includes('github_pat_GOOD')));
  const daily = JSON.parse(gh.read(`backups/${TODAY}.json`));
  console.log('   daily file: app=%s problems=%d images=%d', daily.app, daily.data.problems.length, daily.images.length);

  // 5) 409: 앱이 마지막 sha를 모르는 상태 + 목록은 예전 sha
  await page.click('text=☁️ 지금 백업'); await page.waitForTimeout(1200); // 파일이 바뀜 → 1분 동안 목록이 예전 sha
  await page.evaluate(() => { const c = JSON.parse(localStorage.getItem('wrongnote.gh')); delete c.lastSha; localStorage.setItem('wrongnote.gh', JSON.stringify(c)); });
  mark = gh.log.length;
  await page.click('text=☁️ 지금 백업'); await page.waitForTimeout(1500);
  console.log('5) 409 handling:', reqs(mark).filter(x => x.includes(`${TODAY}.json`)).join(' → '), '| toast:', toasts.at(-1));
  console.log('   last PUT status chain ok:', !JSON.parse(await page.evaluate(() => localStorage.getItem('wrongnote.gh'))).err);

  // 6) 나갈 때: 안 바꾸면 요청 없음 / 바꾸면 백업
  const hide = async () => { await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }); await page.waitForTimeout(1500); await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }); }); };
  mark = gh.log.length; await hide();
  console.log('6) leave without change → requests:', reqs(mark).length);
  await addProblems([{ id: 'p3', title: '새 오답', created: TODAY, due: day(1) }]);
  mark = gh.log.length; await hide();
  console.log('   leave after change →', reqs(mark).join(' | '));

  // 대기열: 연달아 두 번 → 둘 다 실행
  mark = gh.log.length;
  await page.evaluate(() => { document.querySelector('#gh-box .btn.primary').click(); document.querySelector('#gh-box .btn.primary').click(); });
  await page.waitForTimeout(2500);
  console.log('   queue (2 quick clicks) → daily PUTs:', reqs(mark).filter(x => x.startsWith('PUT') && x.endsWith('.json')).length);

  // 4) 오늘 복습 끝 → 자동 백업 + 알림
  mark = gh.log.length;
  await page.click('#tabbar [data-go=home]'); await page.waitForTimeout(300);
  await page.click('text=▶ 복습 시작'); await page.click('text=👀 풀이 보기'); await page.click('.grade.ok'); await page.click('text=풀이 없이 다음 →');
  await page.waitForTimeout(2000);
  console.log('4) review done → PUTs:', reqs(mark).filter(x => x.startsWith('PUT')).join(' | '), '| toast:', toasts.filter(t => t.includes('깃허브')).at(-1));
  const msgs = gh.log.filter(x => x.method === 'PUT' && x.path.endsWith('.json')).map(x => x.body.message);
  console.log('   commit messages:', [...new Set(msgs.map(m => m.replace(/\d\d:\d\d/, 'HH:MM')))].join(' / '));

  // 실패 표시 + 돌아오면 다시 시도
  const realFetch = gh.fetch; let down = true;
  await ctx.unroute('https://api.github.com/**');
  await ctx.route('https://api.github.com/**', r => down ? r.abort('internetdisconnected') : r.fallback());
  await openSettings(); await page.click('text=☁️ 지금 백업'); await page.waitForTimeout(1200);
  console.log('7) offline → toast:', toasts.at(-1), '| box:', (await page.locator('.gh-status.bad').innerText()));
  await ctx.unroute('https://api.github.com/**');
  await ctx.route('https://api.github.com/**', async (route) => { const req = route.request(); const res = await realFetch(req.url(), { method: req.method(), headers: req.headers(), body: req.postData() || undefined }); route.fulfill({ status: res.status, headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' }, body: Buffer.from(await res.arrayBuffer()) }); });
  mark = gh.log.length;
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }); await page.waitForTimeout(1500);
  console.log('   back to app → retried:', reqs(mark).some(x => x.startsWith('PUT')), '| error cleared:', !JSON.parse(await page.evaluate(() => localStorage.getItem('wrongnote.gh'))).err);
  await page.screenshot({ path: SP + '/gh-settings.png', clip: { x: 0, y: 0, width: 1100, height: 1400 } });
  await openSettings(); await page.locator('#gh-box').screenshot({ path: SP + '/gh-box.png' });

  // 테스트 모드에서는 안 올림
  await page.click('text=테스트 모드 켜기'); await page.waitForTimeout(400);
  mark = gh.log.length;
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }); await page.waitForTimeout(1000);
  console.log('8) test mode → requests:', reqs(mark).length, '| box:', (await page.locator('#gh-box').innerText()).split('\n')[1]);
  console.log('ERRORS:', errors);
  await browser.close();
})();
