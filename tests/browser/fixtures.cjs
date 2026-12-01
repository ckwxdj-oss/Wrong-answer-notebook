// 브라우저 테스트에 쓰는 사진 파일 만들기: test.jpg(문제 사진), sol1~3.jpg(풀이 사진)
// 사용: node tests/browser/fixtures.cjs <출력 폴더>
const { chromium } = require('playwright');
const fs = require('fs');
const OUT = process.argv[2];
(async () => {
  const b = await chromium.launch();
  const page = await b.newPage();
  const jpg = (text, bg, w, h) => page.evaluate(([text, bg, w, h]) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'); x.fillStyle = bg; x.fillRect(0, 0, w, h);
    x.fillStyle = '#000'; x.font = `${Math.round(h / 8)}px sans-serif`; x.fillText(text, w / 30, h / 4);
    return c.toDataURL('image/jpeg', 0.9);
  }, [text, bg, w, h]);
  const save = (name, dataUrl) => fs.writeFileSync(`${OUT}/${name}`, Buffer.from(dataUrl.split(',')[1], 'base64'));
  save('test.jpg', await jpg('문제 1. x^2=4', '#fff', 3000, 2000));
  const colors = ['#fff3f3', '#f3fff3', '#f3f3ff'];
  for (let i = 1; i <= 3; i++) save(`sol${i}.jpg`, await jpg(`풀이 ${i}쪽`, colors[i - 1], 1400, 1000));
  await b.close();
})();
