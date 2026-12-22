'use strict';
// V363：内测邀请码（只标记身份，不拦人；名单在云端，且只存 sha256 哈希）
//   前端 10-invite.js 负责：规范化输入 → 算 sha256 → 与名单比对 → 本机记住「内测成员」。
//   原生 InviteVerifier 只负责把名单文本取回来（Release 附件优先，jsDelivr 兜底）。
//   这里用 jsdom + 假 Android 桥把整条链路跑一遍，并对名单/脚本/页面做静态断言。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const WEB = path.join(ROOT, 'jwxt-webapp');
const indexHtml = fs.readFileSync(path.join(WEB, 'index.html'), 'utf8');
const inviteSrc = fs.readFileSync(path.join(WEB, 'js', '10-invite.js'), 'utf8');
const uiSrc = fs.readFileSync(path.join(WEB, 'js', '06-ui.js'), 'utf8');
const stateSrc = fs.readFileSync(path.join(WEB, 'js', '02-state.js'), 'utf8');
const mainSrc = fs.readFileSync(path.join(ROOT, 'cicp-jwxt-android/app/src/main/java/com/cicp/jwxt/MainActivity.java'), 'utf8');
const verifierSrc = fs.readFileSync(path.join(ROOT, 'cicp-jwxt-android/app/src/main/java/com/cicp/jwxt/InviteVerifier.java'), 'utf8');
const updaterSrc = fs.readFileSync(path.join(ROOT, 'cicp-jwxt-android/app/src/main/java/com/cicp/jwxt/AppUpdater.java'), 'utf8');
const publishSrc = fs.readFileSync(path.join(ROOT, 'scripts/publish-release.sh'), 'utf8');
const genSrc = fs.readFileSync(path.join(ROOT, 'scripts/gen-invites.cjs'), 'utf8');
const listRaw = fs.readFileSync(path.join(ROOT, 'invites.json'), 'utf8');

/* 测试专用的虚构码：绝不用真实名单里的码，否则明文会随仓库公开 */
const TEST_CODE = 'ABCDE';        // 5 位本体
const TEST_PRE = 'CICP-ABCDE';    // 带前缀写法，应等价
const TEST_LOW = 'abcde';
const TEST_FULL = 'ＡＢＣＤＥ';     // 全角输入法
const NORM = (x) => String(x).replace(/[^A-Za-z0-9]/g, '').toUpperCase();
const KEY = (x) => { const n = NORM(x); return n.indexOf('CICP') === 0 && n.length > 4 ? n.slice(4) : n; };
const TEST_LIST = JSON.stringify({
  version: 1, alg: 'sha256', updatedAt: '2026-12-22',
  codes: [{ h: crypto.createHash('sha256').update(KEY(TEST_CODE), 'utf8').digest('hex'), label: '首批内测', issuedAt: '2026-12-22', revoked: false }]
});
function testListRevoked() {
  const o = JSON.parse(TEST_LIST);
  o.codes[0].revoked = true;
  return JSON.stringify(o);
}

let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name); } }

/* ---------- 纯逻辑：在 node 的 vm 里跑，不需要 DOM ---------- */
function pureCtx() {
  const ctx = {
    localStorage: { store: {}, getItem(k) { return this.store[k] || null; }, setItem(k, v) { this.store[k] = v; }, removeItem(k) { delete this.store[k]; } },
    document: { getElementById: () => null },
    window: {}
  };
  vm.createContext(ctx);
  vm.runInContext(inviteSrc, ctx);
  return ctx;
}

// ---------- 1. SHA-256 正确性（FIPS 180-2 测试向量） ----------
{
  const c = pureCtx();
  ok('sha256("abc") 与标准向量一致', c.inviteSha256Hex('abc') === 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  ok('sha256("") 与标准向量一致', c.inviteSha256Hex('') === 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  ok('sha256(长串, 跨块) 与标准向量一致',
    c.inviteSha256Hex('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq') === '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1');
  const long = 'a'.repeat(1000);
  ok('sha256(1000 字节) 与 node crypto 一致',
    c.inviteSha256Hex(long) === crypto.createHash('sha256').update(long, 'utf8').digest('hex'));
  ok('sha256 含中文时与 node crypto 一致',
    c.inviteSha256Hex('内测邀请码') === crypto.createHash('sha256').update('内测邀请码', 'utf8').digest('hex'));
}

// ---------- 2. 规范化：手机输入法各种写法都要认 ----------
{
  const c = pureCtx();
  ok('小写 + 空格 → 规范化成大写去空格', c.inviteNormalize('cicp jx76a nnpx3') === 'CICPJX76ANNPX3');
  ok('带 CICP- 前缀时前缀会被单独剥掉，不影响本体', c.inviteNormalize(TEST_PRE) === 'CICPABCDE' && c.inviteNormalize(TEST_CODE) === 'ABCDE');
  ok('全角字母都能归一', c.inviteNormalize(TEST_FULL) === 'ABCDE');
  ok('首尾空白无所谓', c.inviteNormalize('  ' + TEST_CODE + '  ') === 'ABCDE');
  ok('5 位码只露前 2 位（露尾 4 位等于没遮）', c.inviteMask(TEST_CODE) === 'AB•••' && c.inviteMask(TEST_PRE) === 'AB•••');
  ok('码太短时 mask 兜底', c.inviteMask('ab') === '••••');
}

// ---------- 3. 名单解析与匹配 ----------
{
  const c = pureCtx();
  const list = c.inviteParseList(listRaw);
  ok('仓库里的 invites.json 能解析，且有 10 条（5 位码）', !!list && list.codes.length === 10);
  ok('名单里全是 64 位 hex 哈希，没有明文码', list.codes.every((x) => /^[0-9a-f]{64}$/.test(x.h)) && !/CICP-/.test(listRaw));
  ok('名单带 alg=sha256 与 updatedAt', list && Object.prototype.hasOwnProperty.call(JSON.parse(listRaw), 'alg') && !!list.updatedAt);

  const tl = c.inviteParseList(TEST_LIST);
  ok('正确码 → ok，并带出标签', c.inviteMatch(TEST_CODE, tl).status === 'ok' && c.inviteMatch(TEST_CODE, tl).entry.label === '首批内测');
  ok('带不带 CICP- 前缀都认', c.inviteMatch(TEST_PRE, tl).status === 'ok');
  ok('同一码换写法（小写/全角）依然 ok',
    c.inviteMatch(TEST_LOW, tl).status === 'ok' &&
    c.inviteMatch(TEST_FULL, tl).status === 'ok');
  ok('不存在的码 → bad', c.inviteMatch('ZZZZZ', tl).status === 'bad');
  ok('太短 → too_short（先挡掉，不去算哈希）', c.inviteMatch('AB', tl).status === 'too_short');
  ok('停用的码 → revoked', c.inviteMatch(TEST_CODE, c.inviteParseList(testListRevoked())).status === 'revoked');

  ok('alg 不是 sha256 的名单直接拒绝', c.inviteParseList(JSON.stringify({ alg: 'md5', codes: [] })) === null);
  ok('缺 codes 数组的名单拒绝', c.inviteParseList('{"version":1}') === null);
  ok('不是 JSON 直接 null', c.inviteParseList('<html>404</html>') === null);
  ok('h 格式不对的条目不参与比对（挡住手工塞的脏数据）',
    c.inviteParseList(JSON.stringify({ codes: [{ h: 'abc' }, { h: 'x'.repeat(64) }] })).codes.length === 0);
}

// ---------- 4. 界面链路（jsdom + 假原生桥） ----------
const HTML = `<!doctype html><html><body>
<span id="appVNum">V363</span>
<span class="invite-badge hidden" id="inviteBadge">内测成员</span>
<section id="settingsSection">
  <div id="inviteBodyIdle">
    <input class="setting-input invite-input" id="inviteInput">
    <button class="set-btn" id="inviteActBtn">验证并激活</button>
  </div>
  <div id="inviteBodyActive" class="hidden">
    <small class="set-desc" id="inviteMemberDesc"></small>
  </div>
  <div class="set-hint" id="inviteHint"></div>
</section>
</body></html>`;

function makeEnv(opts = {}) {
  const dom = new JSDOM(HTML, { url: 'https://example.test/', runScripts: 'outside-only' });
  const w = dom.window;
  const calls = { fetch: 0 };
  if (opts.android !== false) w.Android = { inviteFetchList: () => { calls.fetch++; } };
  if (opts.saved) w.localStorage.setItem('jwxt_invite_v1', JSON.stringify(opts.saved));
  w.eval(inviteSrc);
  w.eval('initInvite();');
  return { w, calls, $: (id) => w.document.getElementById(id) };
}

function listEvt(w, text, okFlag = true, error) {
  w.eval('onInviteEvent(' + JSON.stringify(JSON.stringify(okFlag ? { type: 'list', ok: true, text: text, source: 'release' } : { type: 'list', ok: false, error: error })) + ')');
}

{
  const { w, calls, $ } = makeEnv();
  ok('App 里：supported=true，初始未激活、无徽章', w.eval('INV.supported') === true && !$('inviteBodyActive').classList.contains('hidden') === false && $('inviteBadge').classList.contains('hidden'));
  ok('未激活时的说明写明「不拦人」', /不拦人/.test($('inviteHint').textContent));

  // 空输入
  w.eval('activateInvite()');
  ok('空输入不发请求，直接提示先输入', calls.fetch === 0 && /先输入邀请码/.test($('inviteHint').textContent));

  // 太短
  $('inviteInput').value = 'AB';
  w.eval('activateInvite()');
  ok('太短不发请求，提示漏输', calls.fetch === 0 && /太短/.test($('inviteHint').textContent));

  // 正常提交
  $('inviteInput').value = TEST_LOW;
  w.eval('activateInvite()');
  ok('提交后置为核对中、按钮变「核对中…」并禁用', calls.fetch === 1 && w.eval('INV.busy') === true && $('inviteActBtn').disabled === true && $('inviteActBtn').textContent === '核对中…');

  listEvt(w, TEST_LIST);
  ok('核对通过 → 身份生效、徽章出现、待激活块收起', w.eval('INV.phase') === 'active' && !!w.eval('INV.member') && !$('inviteBadge').classList.contains('hidden') && $('inviteBodyActive').classList.contains('hidden') === false && $('inviteBodyIdle').classList.contains('hidden') === true);
  ok('身份里只存掩码后的码（AB•••），不存明文码', w.eval('INV.member.tail') === 'AB•••' && !JSON.stringify(w.eval('INV.member')).includes('CDE'));
  ok('身份写进 localStorage（重开 App 还在）', !!JSON.parse(w.localStorage.getItem('jwxt_invite_v1')).member.h);
  ok('激活后输入框清空', $('inviteInput').value === '');
  ok('激活后的说明写清「仅标记、不影响功能」', /仅本机生效/.test($('inviteHint').textContent) && /不影响任何功能/.test($('inviteHint').textContent));
  ok('身份描述带标签与激活日期', /首批内测/.test($('inviteMemberDesc').textContent) && /AB•••/.test($('inviteMemberDesc').textContent) && /\d{4}-\d{2}-\d{2}/.test($('inviteMemberDesc').textContent));

  // 退出内测
  w.eval('clearInvite()');
  ok('退出内测 → 状态清空、徽章收起、localStorage 删除', !w.eval('INV.member') && $('inviteBadge').classList.contains('hidden') && !w.localStorage.getItem('jwxt_invite_v1'));
}

// 错码 / 停用码 / 网络失败
{
  const { w, $ } = makeEnv();
  $('inviteInput').value = 'ZZZZZ';
  w.eval('activateInvite()');
  listEvt(w, TEST_LIST);
  ok('不在名单里的码：给出可操作的提示，身份不生效', w.eval('INV.phase') === 'error' && !w.eval('INV.member') && /不在名单里/.test($('inviteHint').textContent));

  $('inviteInput').value = TEST_CODE;
  w.eval('activateInvite()');
  listEvt(w, 'not json');
  ok('名单格式不对：明确提示，不乱标身份', w.eval('INV.phase') === 'error' && /格式不对/.test($('inviteHint').textContent));

  $('inviteInput').value = TEST_CODE;
  w.eval('activateInvite()');
  listEvt(w, null, false, '无法连接 GitHub（域名解析失败）');
  ok('网络失败：报原因，并说明不影响使用', /无法连接 GitHub/.test($('inviteHint').textContent) && /不影响使用/.test($('inviteHint').textContent));
  ok('失败态样式类挂上（红色提示）', $('inviteHint').classList.contains('invite-hint-err'));

  $('inviteInput').value = TEST_CODE;
  w.eval('activateInvite()');
  listEvt(w, testListRevoked());
  ok('已被停用的码：提示找发码人要新的', /已被停用/.test($('inviteHint').textContent));
}

// 重进 App：已激活的身份要恢复；浏览器环境要拒绝
{
  const member = { h: 'a'.repeat(16), label: '首批内测', at: Date.parse('2026-12-22T10:00:00+08:00'), tail: '••••NPX3' };
  const { w, $ } = makeEnv({ saved: { at: Date.now(), member } });
  ok('重开 App 直接恢复内测身份、徽章显示', w.eval('INV.phase') === 'active' && !$('inviteBadge').classList.contains('hidden'));

  const b = makeEnv({ android: false });
  b.$('inviteInput').value = TEST_CODE;
  b.w.eval('activateInvite()');
  ok('浏览器里（无原生桥）不支持激活，并说清原因', b.w.eval('INV.supported') === false && /App 内激活/.test(b.$('inviteHint').textContent) && /不影响任何功能/.test(b.$('inviteHint').textContent));
}

// 输入框实时净化
{
  const { w, $ } = makeEnv();
  $('inviteInput').value = 'a b_c-d';
  w.eval('onInviteInput()');
  ok('边输边转大写、多余分隔符收成一个连字符', $('inviteInput').value === 'A-B-C-D');
}

// ---------- 5. 静态检查 ----------
{
  ok('index.html：设置页有 #inviteGroup / #inviteBadge / #inviteInput', /id="inviteGroup"/.test(indexHtml) && /id="inviteBadge"/.test(indexHtml) && /id="inviteInput"/.test(indexHtml));
  ok('index.html：10-invite.js 在 06-ui.js 之前加载（bootStep 才调得到 initInvite）',
    indexHtml.indexOf('js/10-invite.js') > 0 && indexHtml.indexOf('js/10-invite.js') < indexHtml.indexOf('js/06-ui.js'));
  ok('index.html：名单分组在「应用更新」之后、「诊断与日志」之前',
    indexHtml.indexOf('id="inviteGroup"') > indexHtml.indexOf('id="updateGroup"') && indexHtml.indexOf('id="inviteGroup"') < indexHtml.indexOf('id="logGroup"'));
  ok('06-ui.js：启动链里有 invite 步骤', /bootStep\('invite'/.test(uiSrc));
  ok('02-state.js：进设置页会重画内测区', /renderInviteUI\(\)/.test(stateSrc));
  ok('10-invite.js：不含老 WebView(Chrome84) 不支持的语法', !/\|\|=|\?\?=|\.replaceAll\(|Object\.hasOwn|\.replaceChildren|\.at\(|=>/.test(inviteSrc));
  ok('MainActivity：有 inviteFetchList 桥 + __inviteEvent 回传 + 销毁时 shutdown',
    /@JavascriptInterface\s+public void inviteFetchList\(\)/.test(mainSrc) && /__inviteEvent/.test(mainSrc) && /inviteVerifier\.shutdown\(\)/.test(mainSrc));
  ok('InviteVerifier：Release 附件优先，jsDelivr 兜底',
    /releases\/latest\/download\/invites\.json/.test(verifierSrc) && /cdn\.jsdelivr\.net\/gh\/changzheng7001\/jwxt-query@master\/invites\.json/.test(verifierSrc));
  ok('InviteVerifier：复用 AppUpdater 的取文本（不另写一套网络）', /AppUpdater\.fetchText\(/.test(verifierSrc) && /static String fetchText/.test(updaterSrc));
  ok('publish-release.sh：发版顺带上传 invites.json', /INVITES_ARGS/.test(publishSrc) && /invites\.json/.test(publishSrc));
  ok('gen-invites.cjs：明文只写 private/，清单只写哈希（哈希用剥前缀后的 5 位本体）', /private', 'invite-codes\.txt/.test(genSrc) && /sha256\(codeKey\(r\.code\)\)/.test(genSrc) && /function codeKey/.test(genSrc));
  ok('.gitignore：明文码目录 private/ 不入库', /^private\/$/m.test(fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8')));
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
