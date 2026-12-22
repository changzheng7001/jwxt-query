/* ===== 10-invite ===== V363 内测邀请码（只标记身份，不拦人）
 *
 * 定位：输入邀请码 → 联网核对云端清单 → 在本机标记「内测成员」身份。
 * 不拦截任何功能：没有码、没激活、激活失败，课表、查询、更新照常用。
 *
 * 清单（只存 sha256 哈希，不存明文，所以清单公开也不泄露任何码）：
 *   主：https://github.com/changzheng7001/jwxt-query/releases/latest/download/invites.json
 *   备：https://cdn.jsdelivr.net/gh/changzheng7001/jwxt-query@master/invites.json
 *   结构：{version, alg:'sha256', updatedAt, codes:[{h, label, issuedAt, revoked}]}
 *
 * 原生桥（MainActivity.WebAppInterface → InviteVerifier）：
 *   Android.inviteFetchList()  → window.__inviteEvent({type:'list', ok, text|error, source})
 *
 * 码本体是 5 位（32 字符集，去掉 0/O/1/I/L）；可以带 CICP- 前缀写，比对时会把前缀剥掉。
 * 规范化：去空白/全角空格 → 转大写 → 去 '-'(含全角/破折号) → 只留字母数字。
 * 哈希就是 sha256(剥掉前缀后的本体)，与生成脚本 scripts/gen-invites.cjs 严格一致。
 */
var INV_KEY = 'jwxt_invite_v1';
var INV = {
  supported: false,
  busy: false,
  phase: 'idle',      /* idle | checking | active | error */
  member: null,       /* {h, label, at, tail} */
  error: ''
};

/* ---------- 规范化 ---------- */

function inviteNormalize(raw) {
  var s = String(raw == null ? '' : raw);
  /* 全角字母数字 → 半角，方便手机输入法全角状态下也能输对 */
  s = s.replace(/[\uFF01-\uFF5E]/g, function (c) {
    return String.fromCharCode(c.charCodeAt(0) - 0xFEE0);
  });
  s = s.replace(/\s+/g, '');
  s = s.replace(/[\u3000\u00A0]/g, '');
  s = s.replace(/[-\u2010-\u2015\u30FC_\u00B7.]/g, '');
  return s.toUpperCase();
}

/* 显示用：只露出尾 4 位，避免整码在界面上明文躺着 */
function inviteMask(code) {
  var n = inviteNormalize(code);
  if (n.indexOf('CICP') === 0 && n.length > 4) n = n.slice(4);
  if (n.length <= 2) return '••••';
  /* 5 位码露前 2 位就够认了，露尾 4 位等于没遮 */
  if (n.length <= 6) return n.slice(0, 2) + '•••';
  return '••••' + n.slice(-4);
}

/* ---------- SHA-256（纯 ES5，Chrome 84 的 file:// 下没有 crypto.subtle） ---------- */

var INV_SHA_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
];

/* 字符串 → UTF-8 字节数组（码都是 ASCII，这里仍按完整 UTF-8 处理） */
function inviteUtf8Bytes(str) {
  var out = [];
  for (var i = 0; i < str.length; i++) {
    var c = str.charCodeAt(i);
    if (c < 0x80) {
      out.push(c);
    } else if (c < 0x800) {
      out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    } else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
      var c2 = str.charCodeAt(i + 1);
      if (c2 >= 0xdc00 && c2 <= 0xdfff) {
        var cp = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
        out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
        i++;
        continue;
      }
      out.push(0xef, 0xbf, 0xbd);
    } else {
      out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
  }
  return out;
}

function inviteSha256Hex(input) {
  var msg = inviteUtf8Bytes(String(input == null ? '' : input));
  var len = msg.length;
  var blocks = (((len + 9) + 63) >> 6) << 6;
  var buf = new Array(blocks);
  var i;
  for (i = 0; i < blocks; i++) buf[i] = 0;
  for (i = 0; i < len; i++) buf[i] = msg[i] & 0xff;
  buf[len] = 0x80;
  var hi = Math.floor(len / 0x20000000) & 0xffffffff;
  var lo = (len << 3) >>> 0;
  var p = blocks - 8;
  buf[p] = (hi >>> 24) & 0xff;
  buf[p + 1] = (hi >>> 16) & 0xff;
  buf[p + 2] = (hi >>> 8) & 0xff;
  buf[p + 3] = hi & 0xff;
  buf[p + 4] = (lo >>> 24) & 0xff;
  buf[p + 5] = (lo >>> 16) & 0xff;
  buf[p + 6] = (lo >>> 8) & 0xff;
  buf[p + 7] = lo & 0xff;

  var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
           0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  var w = new Array(64);

  function ror(x, n) { return ((x >>> n) | (x << (32 - n))) >>> 0; }

  for (var off = 0; off < blocks; off += 64) {
    for (i = 0; i < 16; i++) {
      var j = off + i * 4;
      w[i] = ((buf[j] << 24) | (buf[j + 1] << 16) | (buf[j + 2] << 8) | buf[j + 3]) >>> 0;
    }
    for (i = 16; i < 64; i++) {
      var s0 = (ror(w[i - 15], 7) ^ ror(w[i - 15], 18) ^ (w[i - 15] >>> 3)) >>> 0;
      var s1 = (ror(w[i - 2], 17) ^ ror(w[i - 2], 19) ^ (w[i - 2] >>> 10)) >>> 0;
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
    for (i = 0; i < 64; i++) {
      var S1 = (ror(e, 6) ^ ror(e, 11) ^ ror(e, 25)) >>> 0;
      var ch = ((e & f) ^ ((~e) & g)) >>> 0;
      var t1 = (h + S1 + ch + INV_SHA_K[i] + w[i]) >>> 0;
      var S0 = (ror(a, 2) ^ ror(a, 13) ^ ror(a, 22)) >>> 0;
      var mj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
      var t2 = (S0 + mj) >>> 0;
      h = g; g = f; f = e;
      e = (d + t1) >>> 0;
      d = c; c = b; b = a;
      a = (t1 + t2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }

  var hex = '';
  for (i = 0; i < 8; i++) {
    var v = H[i];
    hex += ('0000000' + v.toString(16)).slice(-8);
  }
  return hex;
}

/* ---------- 清单 ---------- */

function inviteParseList(text) {
  var m;
  try { m = JSON.parse(String(text == null ? '' : text)); } catch (e) { return null; }
  if (!m || typeof m !== 'object') return null;
  if (!(m.codes instanceof Array)) return null;
  if (m.alg && String(m.alg).toLowerCase() !== 'sha256') return null;
  var out = [];
  for (var i = 0; i < m.codes.length; i++) {
    var c = m.codes[i];
    if (!c || typeof c !== 'object') continue;
    var h = String(c.h || '').toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(h)) continue;   /* 只认完整的 sha256，别的一律跳过 */
    out.push({
      h: h,
      label: String(c.label || ''),
      issuedAt: String(c.issuedAt || ''),
      revoked: !!c.revoked
    });
  }
  return {
    version: parseInt(m.version, 10) || 0,
    updatedAt: String(m.updatedAt || ''),
    codes: out
  };
}

/* 返回 {status:'ok'|'revoked'|'bad'|'too_short', entry} */
function inviteMatch(code, list) {
  var n = inviteNormalize(code);
  if (n.length < 4) return { status: 'too_short', entry: null };
  if (!list || !list.codes) return { status: 'bad', entry: null };
  /* 带不带 CICP- 前缀都认：先按原样、再按剥掉前缀的 5 位本体各算一次 */
  var cands = [n];
  if (n.indexOf('CICP') === 0 && n.length > 4) cands.push(n.slice(4));
  var hashes = [];
  for (var c = 0; c < cands.length; c++) hashes.push(inviteSha256Hex(cands[c]));
  for (var i = 0; i < list.codes.length; i++) {
    for (var k = 0; k < hashes.length; k++) {
      if (list.codes[i].h === hashes[k]) {
        if (list.codes[i].revoked) return { status: 'revoked', entry: list.codes[i] };
        return { status: 'ok', entry: list.codes[i] };
      }
    }
  }
  return { status: 'bad', entry: null };
}

/* ---------- 本机状态 ---------- */

function invLoad() {
  try {
    var raw = JSON.parse(localStorage.getItem(INV_KEY) || 'null');
    if (!raw || !raw.member || !raw.member.h) return null;
    return raw;
  } catch (e) { return null; }
}

function invSave(member) {
  try { localStorage.setItem(INV_KEY, JSON.stringify({ at: Date.now(), member: member })); } catch (e) {}
}

function invWipe() {
  try { localStorage.removeItem(INV_KEY); } catch (e) {}
}

function invFmtDay(ts) {
  try {
    var d = new Date(ts);
    var p = function (x) { return (x < 10 ? '0' : '') + x; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  } catch (e) { return ''; }
}

/* ---------- 渲染 ---------- */

function invHintText() {
  if (!INV.supported) {
    return '内测资格要在 App 内激活：核对名单需要联网取一次，浏览器里打不开这一步。不影响任何功能，课表照常看。';
  }
  if (INV.phase === 'error' && INV.error) return INV.error;
  if (INV.member) {
    return '已标记为内测成员，仅本机生效：下载安装、清空缓存都不影响。身份只是标识，不影响任何功能的使用，也不会拦截没激活的人。';
  }
  return '邀请码是 5 位字母数字，由开发者发放，一码一人。激活时联网核对一次，成功后本机记住，之后打开 App 不再询问——不拦人、不改任何功能，只在设置页显示「内测成员」标识。';
}

function renderInviteUI() {
  var activeBox = document.getElementById('inviteBodyActive');
  var idleBox = document.getElementById('inviteBodyIdle');
  var badge = document.getElementById('inviteBadge');
  var desc = document.getElementById('inviteMemberDesc');
  var hint = document.getElementById('inviteHint');
  var btn = document.getElementById('inviteActBtn');
  var input = document.getElementById('inviteInput');
  var on = !!(INV.member && INV.member.h);

  if (activeBox) activeBox.classList.toggle('hidden', !on);
  if (idleBox) idleBox.classList.toggle('hidden', on);
  if (badge) badge.classList.toggle('hidden', !on);

  if (desc) {
    if (on) {
      var label = INV.member.label || '内测成员';
      var tail = INV.member.tail ? '（' + INV.member.tail + '）' : '';
      desc.textContent = label + tail + ' · 激活于 ' + invFmtDay(INV.member.at);
    } else {
      desc.textContent = '未激活';
    }
  }
  if (hint) {
    hint.textContent = invHintText();
    hint.classList.toggle('invite-hint-err', !!(INV.phase === 'error' && INV.error && !on));
  }
  if (btn) {
    btn.disabled = INV.busy || !INV.supported;
    btn.textContent = INV.busy ? '核对中…' : '验证并激活';
  }
  if (input) input.disabled = INV.busy;
}

/* ---------- 动作 ---------- */

function onInviteInput() {
  var input = document.getElementById('inviteInput');
  if (!input) return;
  /* 边输边转大写、去掉多余空格，手机输入法全角也能对 */
  /* 非字母数字一律收成一个连字符，连续分隔符和首尾分隔符去掉，看着像正规码 */
  var v = input.value.toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (v !== input.value) {
    var pos = input.selectionStart;
    input.value = v;
    try { input.setSelectionRange(pos, pos); } catch (e) {}
  }
  if (INV.phase === 'error') { INV.phase = INV.member ? 'active' : 'idle'; INV.error = ''; renderInviteUI(); }
}

function activateInvite() {
  var input = document.getElementById('inviteInput');
  var raw = input ? input.value : '';
  var code = inviteNormalize(raw);
  if (!code) {
    INV.phase = 'error';
    INV.error = '先输入邀请码。';
    renderInviteUI();
    return;
  }
  if (code.length < 4) {
    INV.phase = 'error';
    INV.error = '邀请码太短，检查一下是不是漏输了。';
    renderInviteUI();
    return;
  }
  if (!INV.supported) {
    INV.phase = 'error';
    INV.error = '当前环境不支持联网核对（请用 App 打开）。';
    renderInviteUI();
    return;
  }
  if (INV.busy) return;
  INV.busy = true;
  INV.phase = 'checking';
  INV.error = '';
  INV_PENDING = code;
  renderInviteUI();
  try {
    Android.inviteFetchList();
  } catch (e) {
    INV.busy = false;
    INV.phase = 'error';
    INV.error = '核对失败：' + (e && e.message ? e.message : e);
    renderInviteUI();
  }
}

/* 记住刚提交的码，等清单回来再比对（清单是异步拉的） */
var INV_PENDING = '';

function clearInvite() {
  invWipe();
  INV.member = null;
  INV.phase = 'idle';
  INV.error = '';
  var input = document.getElementById('inviteInput');
  if (input) input.value = '';
  renderInviteUI();
  try { if (typeof buzz === 'function') buzz(); } catch (e) {}
}

/* ---------- 原生事件入口 ---------- */

function onInviteEvent(raw) {
  var ev;
  try { ev = (typeof raw === 'string') ? JSON.parse(raw) : raw; } catch (e) { return; }
  if (!ev || ev.type !== 'list') return;
  INV.busy = false;

  if (!ev.ok) {
    INV.phase = 'error';
    INV.error = (ev.error || '连不上名单服务器') + '。内测身份不影响使用，稍后可以再试。';
    renderInviteUI();
    return;
  }

  var list = inviteParseList(ev.text);
  if (!list) {
    INV.phase = 'error';
    INV.error = '拿到的名单格式不对，先别激活；可以让开发者重新发一次名单。';
    renderInviteUI();
    return;
  }

  var input = document.getElementById('inviteInput');
  var code = INV_PENDING || (input ? input.value : '');
  var r = inviteMatch(code, list);

  if (r.status === 'ok') {
    INV.member = {
      h: r.entry.h.slice(0, 16),
      label: r.entry.label,
      at: Date.now(),
      tail: inviteMask(code),
      updatedAt: list.updatedAt
    };
    invSave(INV.member);
    INV.phase = 'active';
    INV.error = '';
    if (input) input.value = '';
    renderInviteUI();
    try { if (typeof buzz === 'function') buzz(); } catch (e) {}
    return;
  }

  INV.phase = 'error';
  if (r.status === 'revoked') INV.error = '这个邀请码已被停用，找发码的人要一个新的。';
  else if (r.status === 'too_short') INV.error = '邀请码不完整，检查一下有没有漏字符。';
  else INV.error = '这个码不在名单里，核对一下那 5 位有没有输错（大小写、连字符都不用管）。';
  renderInviteUI();
}

/* ---------- 启动 ---------- */

function initInvite() {
  INV.supported = !!(window.Android && Android.inviteFetchList);
  try { window.__inviteEvent = onInviteEvent; } catch (e) {}

  var saved = invLoad();
  if (saved && saved.member) {
    INV.member = saved.member;
    INV.phase = 'active';
  }
  renderInviteUI();
}
