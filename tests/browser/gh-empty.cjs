// 브라우저 테스트 (Playwright). 혼자 돌리지 말고 tests/browser/run.sh로 실행하세요.
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const { createFakeGitHub } = await import(path.join(process.argv[3], 'tests/fake-github.js'));
  const gh = createFakeGitHub({ owner: 'ckwxdj-oss', token: 'github_pat_GOOD' });
  gh.put('backups/2026-11-29.json', '{"app":"wrongnote","좋은":"백업"}');
  const b = await chromium.launch(); const ctx = await b.newContext({ serviceWorkers: 'block' });
  await ctx.route('https://api.github.com/**', async (route) => { const r = route.request(); const res = await gh.fetch(r.url(), { method: r.method(), headers: r.headers(), body: r.postData() || undefined }); route.fulfill({ status: res.status, headers: { 'Access-Control-Allow-Origin': '*' }, body: Buffer.from(await res.arrayBuffer()) }); });
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('dialog', d => { console.log('  [dialog]', d.message().replace(/\n+/g, ' / ')); d.accept(); });
  await page.goto('http://localhost:8123/'); await page.waitForTimeout(700);
  await page.click('text=☁️ 깃허브 자동 백업에서 되살리기'); await page.waitForTimeout(900);
  console.log('welcome → GitHub button scrolled to box:', await page.locator('#gh-box').isVisible());
  await page.fill('#gh-box input >> nth=0', 'ckwxdj-oss'); await page.fill('#gh-box input[type=password]', 'github_pat_GOOD');
  await page.click('text=연결하고 첫 백업 올리기'); await page.waitForTimeout(1000);
  console.log('empty device connect → requests:', gh.log.map(x => x.method + ' ' + x.path.replace('/repos/ckwxdj-oss/wrongnote-backups', '')), '| good backup intact:', gh.read('backups/2026-11-29.json').includes('좋은'));
  console.log('list opened right away:', await page.locator('.gh-list').count() === 1); await page.click('.gh-list button:has-text("닫기")');
  await page.click('text=☁️ 지금 백업'); await page.waitForTimeout(800);
  console.log('"지금 백업" with empty data → PUTs:', gh.log.filter(x => x.method === 'PUT').length);
  console.log('ERRORS:', errors);
  await b.close();
})();
