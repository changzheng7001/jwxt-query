# 空教室独立版（jwxt-empty）

只做一件事：查这一周哪间教室空着。包名 `com.cicp.empty`，可以和主版并存安装。

## 与主版的关系：没有关系

这个目录是独立手写的，不复制主版任何代码，也不跟主版同步。主版改什么都与本包无关。
自己在维护多个「单功能小程序」时，这是最省心的形态：一个包 40KB 左右，坏了也不牵连主版。

```
jwxt-empty/
├── index.html      界面（顶栏 + 网格 + 三个弹层）
├── ui/app.css      样式（宣纸米一套，深色跟随系统）
└── js/app.js       全部逻辑：登录、请求、解析、缓存、渲染、手势、设置
```

## 刻意不做的事

- 课表、成绩、考试、学籍：都在主版
- 全校教师 / 班级 / 教室名单预拉：空教室矩阵本身就带全教室名，不需要额外请求
- 通知：`showNotification` 在原生侧是空实现，返回 false
- 应用内打开官网：`openInApp` 是空实现，只保留系统浏览器 `openBrowser`
- `jwxt-mobile.html`：已删除，官网一律走外部浏览器

## 构建

```bash
bash scripts/sync-empty-assets.sh      # 同步到 apk-empty-source/assets
java -jar .buildtools/apktool.jar b apk-empty-source -o /tmp/empty.apk
# 再 zipalign + apksigner（只签 v2/v3，v1 会多占十几 KB）
```
