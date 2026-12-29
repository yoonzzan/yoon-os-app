import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const html = readFileSync(resolve(import.meta.dirname, '..', 'index.html'), 'utf8');
const source = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const start = source.indexOf("const ACTIVE_PROJECT");
const end = source.indexOf('/* GitHub API 는 Cache-Control', start);
assert.ok(start > 0 && end > start, 'project list code must be found');

const row = (id, zone, status, title = id) => ({ id, zone, status, title });
const LIST = { schema_version:1, projects:[
  row('b', 'work', '🔨', '약관'), row('a', 'work', '🚀', '견적'), row('old', 'work', '✅', '가격'),
  row('used', 'work', '🔁', '나라'), row('tried', 'side', '🧪'), row('seed', 'side', '🌱'),
  row('s', 'side', '🔨', '블로그'), row('d', 'daily', '🔨', '루틴'), row('stop', 'side', '📦'),
] };

function app({ files, cache = null }){
  const store = { p:cache }, calls = [], cfg = {}, st = { type:'work' };
  let drawn = 0;
  const gh = async path => {
    calls.push(path);
    const value = files[path];
    if(value instanceof Error) throw value;
    if(value === undefined) throw new Error('GitHub 404');
    return value;
  };
  const load = new Function('ls', 'LS', 'cfg', 'st', 'gh', 'b64decode', 'syncFields',
    `${source.slice(start, end)}\nreturn loadProjects;`)(
    { get:(k, d) => store[k] ?? d, set:(k, v) => { store[k] = v; } }, { p:'p' }, cfg, st, gh,
    text => Buffer.from(text, 'base64').toString('utf8'), () => { drawn++; });
  return { load, cfg, calls, store, redraws:() => drawn };
}
const listed = value => ({ content:Buffer.from(JSON.stringify(value)).toString('base64') });
const folders = {
  '10-projects/11-work-projects':[{ type:'dir', name:'11-quote-editor' }, { type:'file', name:'README.md' }],
  '10-projects/12-side-projects':[{ type:'dir', name:'14-vibe-ops' }],
};

test('active projects come first, finished ones after, stopped ones are left out', async () => {
  const it = app({ files:{ 'projects.json':listed(LIST) } });
  await it.load(false);
  assert.deepEqual(it.cfg.work, [
    { id:'a', title:'견적', done:false }, { id:'b', title:'약관', done:false },
    { id:'old', title:'가격', done:true }, { id:'used', title:'나라', done:true }]);
  assert.deepEqual(it.cfg.side, [
    { id:'d', title:'루틴', done:false }, { id:'s', title:'블로그', done:false }, { id:'tried', title:'tried', done:true }]);
  assert.deepEqual(it.calls, ['projects.json']);
  await it.load(false);
  assert.equal(it.calls.length, 1, 'a fresh list is cached');
  assert.equal(it.redraws(), 1);
  it.store.p.at -= 2 * 36e5;
  await it.load(false);
  assert.equal(it.calls.length, 2, 'the list is checked again after an hour');
  assert.equal(it.redraws(), 1, 'an unchanged list does not reset the chosen project');
});

test('a repository without the list still offers its folders and looks again next time', async () => {
  const it = app({ files:{ ...folders } });
  await it.load(false);
  assert.deepEqual(it.cfg.work, [{ id:'11-quote-editor', title:'11-quote-editor' }]);
  assert.deepEqual(it.cfg.side, [{ id:'14-vibe-ops', title:'14-vibe-ops' }]);
  await it.load(false);
  assert.equal(it.calls.filter(path => path === 'projects.json').length, 2);
});

test('an unreachable or broken list keeps the cached choices', async () => {
  const cache = { work:['11-quote-editor'], side:['14-vibe-ops'], at:Date.now() };
  for(const bad of [new Error('GitHub 500'), listed({ schema_version:2, projects:[] })]){
    const it = app({ files:{ ...folders, 'projects.json':bad }, cache });
    await it.load(false);
    assert.deepEqual(it.cfg, { work:cache.work, side:cache.side });
    assert.deepEqual(it.store.p, cache);
  }
});

test('the picker puts finished projects in their own group', () => {
  const at = source.indexOf("  if(kind === 'proj'){"), stop = source.indexOf("  if(kind.startsWith('sel:'))", at);
  assert.ok(at > 0 && stop > at);
  const draw = new Function('kind', 'st', 'cfg', 'esc', 'id', 'label', 'key', source.slice(at, stop));
  const html = work => draw('proj', { type:'work' }, { work }, String, 'q', '프로젝트', 'project').replace(/\s+/g, ' ');
  assert.match(html([{ id:'a', title:'견적', done:false }, { id:'old', title:'가격', done:true }]),
    /<option value="a">견적<\/option><optgroup label="끝난 작업"><option value="old">가격<\/option><\/optgroup><\/select>/);
  assert.doesNotMatch(html(['11-quote-editor']), /optgroup/);
});
