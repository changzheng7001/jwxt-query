package com.cicp.jwxt;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 名录机械扫描（后台线程用）。
 *
 * 全校名录只要每行第一个 <td> 的内容，而教务返回的 3MB 页面里 99% 的字节是课表格子。
 * 以前整份 HTML 都要经 evaluateJavascript 搬进 JS 主线程再解析，实测那一下就要 100ms 以上。
 * 这里在 Java 线程池里把标签扫完，只把几百个名字（约 10KB）交给前端。
 *
 * 只做「找标签」这一件机械动作，不做任何语义判断：
 * 过滤、去重、排序、结构组装全部留在前端 listFromScan 一处，等价性由构造保证。
 * 与前端 scanRows() 一一对应，改动必须两边同步，并跑 JVM 护栏比对。
 */
final class NameScan {

    private static final Pattern TABLE_OPEN = Pattern.compile("<table[\\s>]", Pattern.CASE_INSENSITIVE);
    private static final Pattern TABLE_ANY = TABLE_OPEN;
    private static final Pattern TR_OPEN = Pattern.compile("<tr[\\s>]", Pattern.CASE_INSENSITIVE);
    private static final Pattern TD_OPEN = Pattern.compile("<td[\\s>]", Pattern.CASE_INSENSITIVE);
    private static final Pattern CELL_OPEN = Pattern.compile("<(td|th)[\\s>]", Pattern.CASE_INSENSITIVE);

    private NameScan() {}

    /** 扫不出来（结构不规整）就返回 ""，前端据此退回整份 HTML 的老路径。 */
    static String scan(String html) {
        if (html == null || html.isEmpty()) return "";
        Matcher m = TABLE_OPEN.matcher(html);
        if (!m.find()) return "";
        int bodyStart = html.indexOf('>', m.start()) + 1;
        if (bodyStart <= 0) return "";
        int close = html.indexOf("</table", bodyStart);
        if (close < 0) return "";
        if (TABLE_ANY.matcher(html.substring(bodyStart, close)).find()) return "";
        String region = html.substring(bodyStart, close);
        if (region.contains("<!--")) return "";

        ArrayList<Integer> starts = new ArrayList<>();
        Matcher rr = TR_OPEN.matcher(region);
        int from = 0;
        while (rr.find(from)) {
            int gt = region.indexOf('>', rr.start());
            if (gt < 0) return "";
            starts.add(gt + 1);
            from = gt + 1;
        }
        if (starts.size() < 2) return "";

        JSONArray rows = new JSONArray();
        for (int i = 0; i < starts.size(); i++) {
            int end = (i + 1 < starts.size()) ? starts.get(i + 1) : region.length();
            String seg = region.substring(starts.get(i), end);
            Matcher o = TD_OPEN.matcher(seg);
            if (!o.find()) { rows.put(JSONObject.NULL); continue; }
            int f = seg.indexOf('>', o.start()) + 1;
            if (f <= 0) return "";
            int c = seg.indexOf("</td", f);
            if (c < 0) { rows.put(JSONObject.NULL); continue; }
            rows.put(seg.substring(f, c));
        }

        JSONArray header = new JSONArray();
        boolean headerBad = false;
        int e1 = (2 < starts.size()) ? starts.get(2) : region.length();
        String seg1 = region.substring(starts.get(1), e1);
        Matcher cm = CELL_OPEN.matcher(seg1);
        int p = 0;
        while (cm.find(p)) {
            int f = seg1.indexOf('>', cm.start()) + 1;
            if (f <= 0) { headerBad = true; break; }
            int cl = seg1.indexOf("</" + cm.group(1).toLowerCase(), f);
            if (cl < 0) { headerBad = true; break; }
            header.put(seg1.substring(f, cl));
            p = cl;
        }

        JSONObject out = new JSONObject();
        try {
            out.put("rows", rows);
            out.put("header", headerBad ? JSONObject.NULL : header);
        } catch (Exception e) {
            return "";
        }
        return out.toString();
    }
}