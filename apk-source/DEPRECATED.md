# 这个目录已冻结，不再是出包路线

V296 起 release 包统一由 `cicp-jwxt-android/`（标准 Gradle 工程）+ `scripts/build-release.sh` 构建，
已验收与 smali 版**方法级等价**（18 个网页资产逐字节一致、badging/签名证书一致、活类全方法一致）。

保留本目录只为两件事：

1. 历史对照：出问题时可把 smali 反编译结果与 Java 源逐方法比对。
2. 应急回退：Gradle 环境彻底不可用时，仍可用 apktool 走 `apk-source/` 出包（`scripts/sync-web-assets.sh` 会继续同步 assets）。

**禁止再在这里改 Java 或手改 smali 出正式包。** 以前 NativeLogin 只写 smali、Java 没跟上，
导致两套源码漂移好几个月、最后要靠反编译才能对齐——就是这么来的。

原生改动一律改 `cicp-jwxt-android/app/src/main/java/com/cicp/jwxt/`。
