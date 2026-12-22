#!/usr/bin/env node
/*
 * 生成 / 维护内测邀请码清单（V363）。
 *
 * 明文码只留在 private/invite-codes.txt（已在 .gitignore 里），
 * 进仓库、进 Release、被 App 拉到的 invites.json 里只有 sha256 哈希，
 * 所以清单是公开的也不泄露任何码。
 *
 * 用法：
 *   node scripts/gen-invites.cjs --new 10 --label 首批内测   # 追加 10 个新码（默认 5 位，--len 8 可加长）
 *   node scripts/gen-invites.cjs --revoke CICP-4K7P-QM2X    # 停用某个码（转 revoked）
 *   node scripts/gen-invites.cjs                             # 只按现有明文重建 invites.json
 *
 * 明文清单每行：CODE<TAB>label<TAB>issuedAt[<TAB>revoked]
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'private', 'invite-codes.txt');
const OUT = path.join(ROOT, 'invites.json');

/* 去掉 0/O/1/I/L 这些手抄容易混的字符，32 个符号，randomInt 无取模偏差 */
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

/* 与前端 inviteNormalize() 必须完全一致：去空白/全角/连字符 → 大写 */
function normalize(raw) {
  return String(raw == null ? '' : raw)
    .replace(/[\uFF01-\uFF5E]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
    .replace(/\s+/g, '')
    .replace(/[\u3000\u00A0]/g, '')
    .replace(/[-\u2010-\u2015\u30FC_\u00B7.]/g, '')
    .toUpperCase();
}

function sha256(s) {
  return crypto.createHash('sha256').update(Buffer.from(s, 'utf8')).digest('hex');
}

/* 只生成 5 位本体；展示时可以加 CICP- 前缀，但哈希只算这 5 位 */
let CODE_LEN = 5;

function makeCode(len) {
  let s = '';
  for (let i = 0; i < (len || CODE_LEN); i++) s += ALPHABET[crypto.randomInt(0, ALPHABET.length)];
  return s;
}

/* 生成 / 校验共用的「键」：规范化后剥掉开头的 CICP，5 位本体才是真正的码 */
function codeKey(raw) {
  const n = normalize(raw);
  return n.indexOf('CICP') === 0 && n.length > 4 ? n.slice(4) : n;
}

function readSrc() {
  if (!fs.existsSync(SRC)) return [];
  return fs.readFileSync(SRC, 'utf8').split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'))
    .map((l) => {
      const p = l.split('\t').map((x) => x.trim());
      return { code: p[0], label: p[1] || '内测', issuedAt: p[2] || today(), revoked: p[3] === 'revoked' };
    });
}

function writeSrc(rows) {
  fs.mkdirSync(path.dirname(SRC), { recursive: true });
  const lines = ['# 内测邀请码明文清单（勿提交、勿外传）。每行：CODE<TAB>label<TAB>issuedAt[<TAB>revoked]'];
  rows.forEach((r) => {
    lines.push([r.code, r.label, r.issuedAt].concat(r.revoked ? ['revoked'] : []).join('\t'));
  });
  fs.writeFileSync(SRC, lines.join('\n') + '\n', 'utf8');
}

function today() {
  const d = new Date();
  const p = (x) => (x < 10 ? '0' : '') + x;
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}

function main() {
  const argv = process.argv.slice(2);
  let rows = readSrc();
  let added = [];

  const iNew = argv.indexOf('--new');
  if (iNew >= 0) {
    const n = parseInt(argv[iNew + 1], 10) || 1;
    const iLabel = argv.indexOf('--label');
    const label = iLabel >= 0 ? argv[iLabel + 1] : '内测';
    const iLen = argv.indexOf('--len');
    if (iLen >= 0) CODE_LEN = Math.max(3, Math.min(16, parseInt(argv[iLen + 1], 10) || 5));
    const seen = new Set(rows.map((r) => codeKey(r.code)));
    for (let i = 0; i < n; i++) {
      let code = makeCode(CODE_LEN);
      while (seen.has(codeKey(code))) code = makeCode(CODE_LEN);
      seen.add(codeKey(code));
      const row = { code, label, issuedAt: today(), revoked: false };
      rows.push(row);
      added.push(row);
    }
    writeSrc(rows);
  }

  const iRev = argv.indexOf('--revoke');
  if (iRev >= 0) {
    const target = codeKey(argv[iRev + 1]);
    let hit = false;
    rows.forEach((r) => {
      if (codeKey(r.code) === target) { r.revoked = true; hit = true; }
    });
    if (!hit) {
      console.error('没找到这个码：' + argv[iRev + 1]);
      process.exit(1);
    }
    writeSrc(rows);
  }

  const list = {
    version: 1,
    alg: 'sha256',
    updatedAt: today(),
    note: 'CICP 教务查询内测资格码清单。只存 sha256(规范化后的码)，不含明文。revoked=true 表示已停用。',
    codes: rows.map((r) => ({
      h: sha256(codeKey(r.code)),
      label: r.label,
      issuedAt: r.issuedAt,
      revoked: !!r.revoked
    }))
  };
  fs.writeFileSync(OUT, JSON.stringify(list, null, 2) + '\n', 'utf8');

  console.log('清单已写出：invites.json（' + list.codes.length + ' 条，停用 ' +
    list.codes.filter((c) => c.revoked).length + ' 条）');
  if (added.length) {
    console.log('\n新码（只在这里出现一次，明文存在 private/invite-codes.txt）：');
    added.forEach((r) => console.log('  ' + r.code + '\t' + r.label));
  }
}

main();
