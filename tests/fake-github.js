// 테스트용 가짜 깃허브 (진짜 깃허브의 contents API처럼 행동)
//  - 열쇠가 틀리면 401, 저장소가 없으면 404
//  - 폴더가 없으면 404, 같은 파일을 sha 없이 올리면 422, 틀린 sha면 409
//  - stale: true 이면 "방금 바꾼 파일은 1분 동안 목록에 예전 sha가 나오는" 진짜 깃허브의 버릇을 흉내
export function createFakeGitHub({ owner = 'me', repo = 'wrongnote-backups', token = 'good-token', stale = false } = {}) {
  const files = new Map(); // path → { content(base64), sha, prevSha, changedAt }
  const log = [];
  let clock = 0; // 가짜 시계(초)
  let n = 0;
  const newSha = () => `sha${++n}`;
  const json = (status, body) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

  async function handle(url, init = {}) {
    const u = new URL(url);
    const method = (init.method || 'GET').toUpperCase();
    const headers = Object.fromEntries(Object.entries(init.headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
    const auth = headers.authorization;
    log.push({ method, path: decodeURIComponent(u.pathname), body: init.body ? JSON.parse(init.body) : null });
    if (auth !== `Bearer ${token}`) return json(401, { message: 'Bad credentials' });
    const base = `/repos/${owner}/${repo}`;
    if (!u.pathname.startsWith(base)) return json(404, { message: 'Not Found' });
    if (u.pathname === base) return json(200, { name: repo, private: true });
    const path = decodeURIComponent(u.pathname.slice((base + '/contents/').length));
    const file = files.get(path);

    if (method === 'GET') {
      if (file) {
        if ((headers.accept || '').includes('raw')) return new Response(Buffer.from(file.content, 'base64'), { status: 200 });
        return json(200, { name: path.split('/').pop(), path, sha: file.sha, type: 'file' });
      }
      const prefix = path + '/';
      const kids = new Map();
      for (const [p, f] of files) {
        if (!p.startsWith(prefix)) continue;
        const rest = p.slice(prefix.length);
        const name = rest.split('/')[0];
        if (rest.includes('/')) kids.set(name, { name, type: 'dir', sha: 'dir' });
        else {
          const shown = stale && f.prevSha && clock - f.changedAt < 60 ? f.prevSha : f.sha; // 1분 동안 예전 sha
          kids.set(name, { name, type: 'file', sha: shown });
        }
      }
      if (!kids.size) return json(404, { message: 'Not Found' });
      return json(200, [...kids.values()]);
    }
    const body = init.body ? JSON.parse(init.body) : {};
    if (method === 'PUT') {
      if (file && !body.sha) return json(422, { message: '"sha" wasn\'t supplied.' });
      if (file && body.sha !== file.sha) return json(409, { message: 'does not match' });
      if (!file && body.sha) return json(409, { message: 'does not match' });
      const sha = newSha();
      files.set(path, { content: body.content, sha, prevSha: file?.sha, changedAt: clock });
      return json(file ? 200 : 201, { content: { name: path.split('/').pop(), path, sha } });
    }
    if (method === 'DELETE') {
      if (!file) return json(404, { message: 'Not Found' });
      if (body.sha !== file.sha) return json(409, { message: 'does not match' });
      files.delete(path);
      return json(200, { commit: {} });
    }
    return json(405, {});
  }
  return {
    fetch: handle,
    files, log,
    tick(sec) { clock += sec; },
    put(path, text) { files.set(path, { content: Buffer.from(text).toString('base64'), sha: newSha(), changedAt: -999 }); },
    read(path) { const f = files.get(path); return f && Buffer.from(f.content, 'base64').toString('utf8'); },
  };
}
