# 空教室独立版（jwxt-empty）

只做一件事：查空教室。包名 `com.cicp.empty`，与主版并存安装。

## 目录结构：共享内核 + 差异层

```
jwxt-empty/
├── emptydiff/            # 唯一入库的源码
│   ├── js/07-empty.js    # 裁剪逻辑、启动落点、官网链接改写
│   └── ui/empty.css      # 只影响空教室版的样式
├── index.html            # 生成物，勿手改
├── js/ ui/ assets/       # 生成物，勿手改
```

除 `emptydiff/` 之外的一切都由 `scripts/build-empty-web.sh` 从 `../jwxt-webapp` 复制并注入生成。
所以**主版怎么改，空教室版下次跑脚本就全量继承**，不存在两份代码各自漂移的问题。

## 怎么选择性吸收主版的新功能

主版新增的入口默认在空教室版是看不见的——`07-empty.js` 顶部有一份隐藏清单：

```js
var HIDE = ['querySection', 'todaySection', 'cacheInfoSection', ...];
```

- 想让某个新功能出现在空教室版：把它从 `HIDE` 里删掉；
- 想继续屏蔽：什么都不用做。

## 构建

```bash
bash scripts/build-empty-web.sh      # 生成网页源
bash scripts/sync-empty-assets.sh    # 同步到 apk-empty-source/assets
```

再走 apktool 打包 + 签名，命令与主版一致（见仓库根 README）。
