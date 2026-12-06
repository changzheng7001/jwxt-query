#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""闪电测速：全校名录浏览的「界面冻结时长」与「端到端出表时长」。

ready 口径与 bench.py 一致（同一个判定表达式），额外测：
- freeze：16ms 心跳的最大间隙 ≈ 用户按不动的最长一段
- e2e：自动发起 openBrowse 到名录真的渲染出来
- longtask：>50ms 长任务总时长

用法：
  python3 perf/bench/freeze.py --url http://127.0.0.1:8123/ --runs 10 --out perf/bench/base_freeze.json
  python3 perf/bench/freeze.py --url ... --url-b ... --runs 10   # A/B 交替配对
"""
import argparse
import asyncio
import json
import statistics
import sys
import time

from playwright.async_api import async_playwright

CHROME = '/home/user/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome'

PROFILES = {
    "none": None,
    "fast4g": {"offline": False, "latency": 20,
               "downloadThroughput": 4 * 1024 * 1024 / 8,
               "uploadThroughput": 3 * 1024 * 1024 / 8},
}

# 「能用」= 名录计数已出、内容区真有分组条目、搜索框可见可输入
READY = (
    "document.getElementById('browseCount') && "
    "/\\d/.test(document.getElementById('browseCount').textContent) && "
    "document.getElementById('browseContent').querySelectorAll('.teacher-item, .class-item, .classroom-item, .course-item').length > 0 && "
    "document.getElementById('browseSearch') && "
    "document.getElementById('browseSearch').offsetParent !== null"
)

COLLECT = """
() => {
  const f = window.__perfFreeze || {};
  const n = window.__perfNet || {};
  const res = performance.getEntriesByType('resource');
  return {
    freeze: f.maxGap || 0,
    e2e: window.__perfReadyAt != null && window.__perfT0 != null ? window.__perfReadyAt - window.__perfT0 : null,
    calls: n.calls || 0, bytes: n.bytes || 0,
    longtask: (window.__flash && window.__flash.longtask) || 0,
    requests: res.length + 1,
    bytes_total: res.reduce((s, r) => s + (r.transferSize || 0), 0),
    items: document.getElementById('browseContent').querySelectorAll('.teacher-item, .class-item, .classroom-item, .course-item').length,
    count_text: (document.getElementById('browseCount')||{}).textContent || '',
    err: window.__perfErr || null,
  };
}
"""

INIT = """
(() => {
  try {
    window.__flash = { longtask: 0 };
    new PerformanceObserver(l => { for (const e of l.getEntries()) window.__flash.longtask += e.duration; })
      .observe({ type: 'longtask', buffered: true });
  } catch (e) {}
  const READY = () => { try { return !!(%s); } catch (e) { return false; } };
  const tick = () => {
    if (window.__perfReadyAt == null && READY()) { window.__perfReadyAt = performance.now(); return; }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})();
"""


def pct(vals, p):
    v = sorted(x for x in vals if x is not None)
    if not v:
        return None
    if len(v) == 1:
        return round(v[0], 1)
    return round(statistics.quantiles(v, n=100, method="inclusive")[p - 1], 1)


async def once(browser, url, args):
    ctx = await browser.new_context(viewport={"width": args.width, "height": args.height})
    page = await ctx.new_page()
    cdp = await ctx.new_cdp_session(page)
    await cdp.send("Network.enable")
    await cdp.send("Network.setCacheDisabled", {"cacheDisabled": True})
    if PROFILES[args.profile]:
        await cdp.send("Network.emulateNetworkConditions", PROFILES[args.profile])
    if args.cpu > 1:
        await cdp.send("Emulation.setCPUThrottlingRate", {"rate": args.cpu})
    await page.add_init_script(INIT % READY.replace("%", "%%"))
    out = {"url": url, "ok": True}
    try:
        await page.goto(url + "?perf=browse&type=" + args.type, wait_until="commit", timeout=args.timeout * 1000)
        await page.wait_for_function("window.__perfReadyAt != null", timeout=args.timeout * 1000, polling=50)
        # 渐进出表：能用 ≠ 全部出齐。两个都记，别拿「头两组画完」冒充「全表好了」
        full_t = await page.evaluate("""async () => {
          const want = parseInt((document.getElementById('browseCount').textContent||'0'), 10);
          const sel = '.teacher-item, .class-chip, .room-item';
          const t0 = performance.now();
          while (performance.now() - t0 < 15000) {
            if (document.getElementById('browseContent').querySelectorAll(sel).length >= want) break;
            await new Promise(r => setTimeout(r, 30));
          }
          return window.__perfT0 != null ? performance.now() - window.__perfT0 : null;
        }""")
        pre = await page.evaluate("() => ({items: document.getElementById('browseContent').querySelectorAll('.teacher-item, .class-chip, .room-item').length, count_text: (document.getElementById('browseCount')||{}).textContent||''})")
        out["full"] = full_t
        # 真能用校验：往搜索框打一个字，确认字进去了
        await page.click("#browseSearch")
        await page.keyboard.type("Z")
        typed = await page.evaluate("() => (document.getElementById('browseSearch').value||'').includes('Z')")
        out["type_check"] = bool(typed)
        if not typed:
            out["ok"] = False
        await page.wait_for_timeout(args.settle)
        out.update(await page.evaluate(COLLECT))
        out["items"] = pre["items"]
        out["count_text"] = pre["count_text"]
    except Exception as e:
        out["ok"] = False
        out["error"] = str(e)[:200]
    await ctx.close()
    return out


def summarize(runs):
    good = [r for r in runs if r.get("ok")]
    s = {"n": len(runs), "n_ok": len(good)}
    for k in ("freeze", "e2e", "full", "longtask", "calls", "bytes", "requests", "items"):
        vals = [r.get(k) for r in good]
        s[k] = {"p50": pct(vals, 50), "p75": pct(vals, 75), "p95": pct(vals, 95)}
    return s


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", required=True)
    ap.add_argument("--url-b")
    ap.add_argument("--type", default="teacher")
    ap.add_argument("--runs", type=int, default=10)
    ap.add_argument("--profile", default="fast4g", choices=list(PROFILES))
    ap.add_argument("--cpu", type=int, default=1)
    ap.add_argument("--width", type=int, default=412)
    ap.add_argument("--height", type=int, default=915)
    ap.add_argument("--timeout", type=int, default=60)
    ap.add_argument("--settle", type=int, default=400)
    ap.add_argument("--out")
    args = ap.parse_args()

    urls = {"A": args.url}
    if args.url_b:
        urls["B"] = args.url_b
    runs = {k: [] for k in urls}
    started = time.strftime("%Y-%m-%d %H:%M:%S")
    async with async_playwright() as p:
        import os
        exe = CHROME if os.path.exists(CHROME) else None
        browser = await p.chromium.launch(executable_path=exe)
        for i in range(args.runs):
            order = list(urls) if i % 2 == 0 else list(reversed(list(urls)))
            for k in order:
                r = await once(browser, urls[k], args)
                runs[k].append(r)
                print(f"[{i+1}/{args.runs}] {k} freeze={r.get('freeze') and round(r['freeze'])}ms "
                      f"e2e={r.get('e2e') and round(r['e2e'])}ms full={r.get('full') and round(r['full'])}ms items={r.get('items')}"
                      + ("" if r.get("ok") else "  失败:" + str(r.get('error') or '打字校验未过')), file=sys.stderr)
        await browser.close()

    result = {"started": started, "finished": time.strftime("%Y-%m-%d %H:%M:%S"),
              "config": {k: getattr(args, k) for k in ("runs", "profile", "cpu", "type", "width", "height")},
              "ready_expr": READY, "paired": bool(args.url_b),
              "results": {k: {"url": urls[k], "summary": summarize(runs[k]), "runs": runs[k]} for k in urls}}
    for k, v in result["results"].items():
        s = v["summary"]
        print(f"{k} 成功{s['n_ok']}/{s['n']}  冻结 p50/p75/p95={s['freeze']['p50']}/{s['freeze']['p75']}/{s['freeze']['p95']}ms  "
              f"端到端 p75={s['e2e']['p75']}ms  长任务 p75={s['longtask']['p75']}ms  条目={s['items']['p75']}")
    if args.url_b:
        for m in ("freeze", "e2e"):
            a = result["results"]["A"]["summary"][m]["p75"]
            b = result["results"]["B"]["summary"][m]["p75"]
            if a and b:
                result[m + "_p75_reduction"] = round(1 - b / a, 4)
                print(f"{m} p75 降幅 {result[m+'_p75_reduction']*100:.1f}%  ({a} → {b})")
    if args.out:
        with open(args.out, "w", encoding="utf-8") as fh:
            json.dump(result, fh, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    asyncio.run(main())