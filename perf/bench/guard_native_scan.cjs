/* 闪电护栏（原生侧）：Java 的 NameScan 扫出来的原料，喂进前端语义层后，
 * 名字必须与黄金快照逐条一致。Java 只做机械扫标签，语义只有前端一份，
 * 但「找标签」这一步两边必须对齐，所以这里真编真跑 JVM 比对。
 *
 * 用法：JAVA_HOME=/path/to/jdk17 node perf/bench/guard_native_scan.cjs --golden <会话目录>
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

function arg(n, d) {
  const i = process.argv.indexOf('--' + n);
  return i >= 0 ? (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true) : d;
}
const GOLDEN = arg('golden', '/home/user/Doubao/chats/38444245528591874');
const { boot, FIX } = require(path.join(GOLDEN, 'boot.cjs'));
const JAVA_HOME = process.env.JAVA_HOME || '/home/user/android-sdk/jdk-17.0.20.1+1';
const SRC = path.join(__dirname, '../../cicp-jwxt-android/app/src/main/java/com/cicp/jwxt/NameScan.java');

const STUB_ARRAY = `package org.json;
import java.util.ArrayList; import java.util.List;
public class JSONArray {
  private final List<Object> items = new ArrayList<>();
  public JSONArray put(Object o){ items.add(o); return this; }
  public int length(){ return items.size(); }
  @Override public String toString(){
    StringBuilder sb=new StringBuilder("[");
    for(int i=0;i<items.size();i++){ if(i>0) sb.append(',');
      Object o=items.get(i);
      if(o==null||o==JSONObject.NULL) sb.append("null");
      else if(o instanceof String) sb.append(JSONObject.quote((String)o));
      else sb.append(o.toString()); }
    return sb.append(']').toString(); }
}`;
const STUB_OBJECT = `package org.json;
import java.util.LinkedHashMap; import java.util.Map;
public class JSONObject {
  public static final Object NULL = new Object(){ @Override public String toString(){ return "null"; } };
  private final Map<String,Object> map = new LinkedHashMap<>();
  public JSONObject put(String k, Object v){ map.put(k,v); return this; }
  public static String quote(String s){
    if(s==null) return "\\"\\"";
    StringBuilder sb=new StringBuilder("\\"");
    for(int i=0;i<s.length();i++){ char c=s.charAt(i);
      switch(c){
        case '"': sb.append("\\\\\\""); break;
        case '\\\\': sb.append("\\\\\\\\"); break;
        case '\\n': sb.append("\\\\n"); break;
        case '\\r': sb.append("\\\\r"); break;
        case '\\t': sb.append("\\\\t"); break;
        case '\\b': sb.append("\\\\b"); break;
        case '\\f': sb.append("\\\\f"); break;
        default: if(c<0x20) sb.append(String.format("\\\\u%04x",(int)c)); else sb.append(c);
      } }
    return sb.append('"').toString(); }
  @Override public String toString(){
    StringBuilder sb=new StringBuilder("{"); boolean first=true;
    for(Map.Entry<String,Object> e: map.entrySet()){
      if(!first) sb.append(','); first=false;
      sb.append(quote(e.getKey())).append(':');
      Object o=e.getValue();
      if(o==null||o==NULL) sb.append("null");
      else if(o instanceof String) sb.append(quote((String)o));
      else sb.append(o.toString()); }
    return sb.append('}').toString(); }
}`;
const MAIN = `package com.cicp.jwxt;
import java.nio.charset.StandardCharsets; import java.nio.file.*;
public class ScanMain {
  public static void main(String[] a) throws Exception {
    String html = new String(Files.readAllBytes(Paths.get(a[0])), StandardCharsets.UTF_8);
    long t0=System.nanoTime(); String out=NameScan.scan(html);
    System.err.println("scan "+((System.nanoTime()-t0)/1000000)+"ms, payload "+out.length()+" chars (源 "+html.length()+")");
    System.out.println(out);
  }
}`;

const CASES = [
  ['teacher', 'kbxx-teacher-all.html'],
  ['class', 'kbxx-class.html'],
  ['classroom', 'kbxx-classroom.html'],
];

function listOf(r, type) {
  const key = { teacher: 'teachers', class: 'classes', classroom: 'classrooms', course: 'courses' }[type];
  return ((r && r[key]) || []).map(x => (typeof x === 'string' ? x : x.name + '|' + (x.grade || '')));
}

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'namescan-'));
  fs.mkdirSync(path.join(tmp, 'org/json'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'org/json/JSONArray.java'), STUB_ARRAY);
  fs.writeFileSync(path.join(tmp, 'org/json/JSONObject.java'), STUB_OBJECT);
  fs.writeFileSync(path.join(tmp, 'NameScan.java'), fs.readFileSync(SRC));
  fs.writeFileSync(path.join(tmp, 'ScanMain.java'), MAIN);
  const out = path.join(tmp, 'out');
  fs.mkdirSync(out);
  execFileSync(path.join(JAVA_HOME, 'bin/javac'),
    ['-encoding', 'UTF-8', '-d', out,
      path.join(tmp, 'org/json/JSONArray.java'), path.join(tmp, 'org/json/JSONObject.java'),
      path.join(tmp, 'NameScan.java'), path.join(tmp, 'ScanMain.java')], { stdio: 'inherit' });

  const { w, close } = await boot();
  let fail = 0;
  for (const [type, file] of CASES) {
    const fx = path.join(FIX, file);
    const gold = path.join(GOLDEN, `list_${type}.txt`);
    if (!fs.existsSync(fx) || !fs.existsSync(gold)) { console.log(`${type}: 样本或黄金缺失，跳过`); continue; }
    let payload = '';
    try {
      payload = execFileSync(path.join(JAVA_HOME, 'bin/java'),
        ['-cp', out, 'com.cicp.jwxt.ScanMain', fx], { maxBuffer: 64 * 1024 * 1024 }).toString();
    } catch (e) { console.log(`${type}: JVM 跑失败 ${e.message}`); fail++; continue; }
    if (!payload.trim()) { console.log(`${type}: Java 扫描返回空（会退回老路径）`); fail++; continue; }
    const got = listOf(w.parseListFromScan(payload.trim(), type), type);
    const want = fs.readFileSync(gold, 'utf8').split('\n');
    const same = got.length === want.length && got.every((v, i) => v === want[i]);
    console.log(`原生扫描 ${type}: ${got.length} 条 (黄金 ${want.length}) ${same ? '一致 ✓' : '不一致 ✗'}`);
    if (!same) {
      fail++;
      for (let i = 0; i < Math.max(got.length, want.length); i++) {
        if (got[i] !== want[i]) { console.log(`  首处差异 @${i}: 现=${JSON.stringify(got[i])} 黄金=${JSON.stringify(want[i])}`); break; }
      }
    }
  }
  close();
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(fail ? `\n原生护栏未通过（${fail} 项）` : '\n原生护栏全部通过 ✓');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('异常: ' + e.message); process.exit(2); });