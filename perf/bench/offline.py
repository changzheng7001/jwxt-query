"""Compare two jwxt-webapp directories offline with Python Playwright and Chromium."""
import argparse
import functools
import json
import os
import statistics
import shutil
import threading
from contextlib import ExitStack
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import sync_playwright


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def serve(stack, directory):
    handler = functools.partial(QuietHandler, directory=directory)
    server = stack.enter_context(ThreadingHTTPServer(('127.0.0.1', 0), handler))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    stack.callback(server.shutdown)
    return f'http://127.0.0.1:{server.server_port}'


SEED = """() => {
  const now = new Date(), autumn = now.getMonth() >= 7;
  const y = now.getFullYear() - (autumn ? 0 : 1);
  const sem = y + '-' + (y+1) + '-' + (autumn ? 1 : 2);
  const courses = Array.from({length:2100}, (_, i) => ({
    name:'课程'+i, teacher:'教师'+(i%31), weekday:i%7+1, week:(i%20+1)+'周',
    period:['0102','0304','0506','0708','0910','1112'][i%6], classroom:'1-'+(100+i%43)
  }));
  for (let i=0; i<72; i++) {
    const data = {courses:i===0 ? courses : courses.slice(0,180), semester:sem, allWeeks:true};
    localStorage.setItem('jwxt_cache_teacher_教师'+i+'_'+sem+'_all',
      JSON.stringify({data, t:Date.now(), pv:1}));
  }
}"""

MEASURE = """() => {
  const times = {};
  function time(fn) {
    const start = performance.now();
    fn();
    document.body.getBoundingClientRect();
    return performance.now() - start;
  }
  times.domReady = performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd;
  times.openSettings = time(() => showTab('settings',true));
  const count = document.getElementById('cacheCount2').textContent;
  if (!count.includes('72')) throw Error('missing cached items: '+count);
  showTab('main',true);
  times.reopenSettings = time(() => showTab('settings',true));
  showTab('main',true);
  selectType('teacher');
  document.getElementById('queryName').value = '教师0';
  const weeks = [5,6,7,8,7,6,5,6,7,8];
  const durations = weeks.map(w => time(() => switchScheduleWeek(w)));
  if (!document.querySelector('.demo-course')) throw Error('missing courses');
  durations.sort((a,b)=>a-b);
  const middle = durations.length/2;
  times.switchWeek = (durations[middle-1] + durations[middle])/2;
  return times;
}"""


def measure(browser, url):
    with browser.new_context(viewport={'width': 393, 'height': 852}, is_mobile=True) as ctx:
        page = ctx.new_page()
        page.route('**/seed', lambda route: route.fulfill(content_type='text/html', body='<body></body>'))
        page.goto(url + '/seed')
        page.evaluate(SEED)
        cdp = ctx.new_cdp_session(page)
        cdp.send('Emulation.setCPUThrottlingRate', {'rate': 4})
        page.goto(url)
        page.wait_for_function("!document.body.classList.contains('booting') && !!document.querySelector('.demo-grid')")
        return page.evaluate(MEASURE)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('before')
    parser.add_argument('after')
    parser.add_argument('--rounds', type=int, default=9)
    args = parser.parse_args()
    with ExitStack() as stack, sync_playwright() as pw:
        urls = [serve(stack, directory) for directory in (args.before, args.after)]
        browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM') or shutil.which('chromium'))
        samples = [[], []]
        for i in range(args.rounds):
            for index in (i%2, 1-i%2):
                samples[index].append(measure(browser, urls[index]))
        for label, rows in zip(('before','after'), samples):
            medians = {key: round(statistics.median(row[key] for row in rows), 2) for key in rows[0]}
            print(label, json.dumps({'median_ms': medians, 'rounds': rows}))


if __name__ == '__main__':
    main()
