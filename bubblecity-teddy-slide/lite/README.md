# 泡泡星港轻量单人版

以 `https://actionl.ink/bubbleport/` 的实际部署版本 `cbebc9f` 为基线。构建器直接读取该 Git 提交的资源，避免误用仓库里的其他原型。发布前核对测试服源文件和素材的 SHA-256。

保留原版五关、赛道生成、碰撞、关卡机关、小熊的九组动作、毛绒材质和工作室背景。输入只保留转向、前进、后退、普通跳跃；落下后自动返回检查点。提供重来、画面清晰度和景深设置。未包含多人房间、联机、材质编辑、选角、自由练习、经典滑梯入口、背景音乐、随机技能或加成、二段跳。

手机摇杆向下、键盘 S / ↓ 和手柄摇杆向后均可刹车后退。滑梯入口用小范围碰撞面探测维持贴地，跳跃与真实腾空不吸回地面；标记滑梯按沿赛道的下坡方向触发，避免侧倾干扰。向后输入会取消滑梯自动驱动。坐下 / 起身动作分别在 0.28 / 0.32 秒内完整播放。

## 构建与体积

需要 Node.js 20.19+、npm、Python 3 和完整 Commonplay Git 对象。

```sh
cd bubblecity-teddy-slide/lite
npm ci
npm run build
npm run check
npm run check:movement
python3 -m http.server 8895 --bind 127.0.0.1 --directory out
```

构建会同时检查完整目录及 ZIP 均严格小于 **10,000,000 字节**。当前实测约 9.96 MB / 7.16 MB，精确值见 `artifacts/build-report.json`。输出只包含运行所需文件；没有外链素材或 CDN，也不会补载原版的大资源包。

- `out/`：可独立静态部署的完整游戏。
- `artifacts/bubbleport-lite.zip`：与 `out/` 逐字节一致的发布包，入口位于 ZIP 根目录。
- `artifacts/build-report.json`：文件大小、哈希、基线与构建指纹，供部署核验使用。

模型只做去重、动画关键帧去冗余和属性量化，保留网格顶点/索引数量和动作名。小熊的 POSITION 保持原始坐标，避免破坏原版毛绒着色器；小熊彩色贴图保留 2048 上限。其他模型贴图与表面贴图上限 512，工作室六面图上限 768。原始高清加载页图片逐字节保留。

模型在包内采用 zlib 压缩，以打包的纯 JavaScript 解码；没有 Draco、Basis 或 WASM 解码器。场景装饰打包为 `scenery.js`，首帧后按原游戏的方式补入，避免阻塞开局。所有五关装饰都在 ZIP 内。

单人模拟在页面中以原来的 60 Hz 步进运行，停止使用 Worker/服务器连接。参考[小红书官方小工具容器规范](https://fe-video-qc.xhscdn.com/fe-platform-file/104101b8323q4m0uaga06277180ac7t8006ptl0e12ek1g)：外置脚本、本地资源、自包含；CSP 禁止连接、Worker 和动态执行代码。浏览器测试会主动禁用 fetch/XHR/WebSocket/Worker/WASM。尚未在小红书实际容器中验收，不把浏览器结果当作平台审核结果。

手机启动由小加载器先显示进度，再并行载入约 0.92MB 的程序与分开的角色、环境、材质脚本。下载完成的资源立即计入进度，失败时显示原因并可重试，不靠定时器伪造百分比。采用 ES2020 与 Safari/iOS 15 的语法目标，并对内置方法、对话框做兼容处理；文件 URL 带内容哈希版本参数。见[手机启动回归](../../docs/harness/auto/bubbleport_lite/startup_auto.md)。

## 测试与部署

真实用户流程见[轻量版验收](../../docs/harness/auto/bubbleport_lite/basic_play_auto.md)和[手机后退与滑梯动作](../../docs/harness/auto/bubbleport_lite/movement_auto.md)，包、模型和模拟的补充检查见[发布包检查](../../docs/harness/auto/bubbleport_lite/unit/package_auto.md)及[滑梯物理检查](../../docs/harness/auto/bubbleport_lite/unit/movement_auto.md)。

```sh
PLAYWRIGHT_MODULE=<playwright模块路径> node ../../docs/harness/tools/check_bubbleport_lite.cjs
PLAYWRIGHT_MODULE=<playwright模块路径> node ../../docs/harness/tools/check_bubbleport_lite_movement.cjs
python3 deploy.py
```

部署器只发布新的 `/bubbleport-lite/`，并提供 `/bubbleport-lite/package.zip` 下载；不改 `/bubbleport/` 的文件、元数据或进程。它核验原站基线、构建指纹、目录与 ZIP 哈希，建立新版本目录和回退记录，最后检查 Nginx 配置并平滑重载。需要已有 `actionl.ink` SSH 别名与服务器管理权限。部署后仍需运行线上用户流程测试。

## 文件索引

| 文件 | 用途 |
|---|---|
| `build.mjs` | 读取部署基线、压缩并打包资源、生成报告 |
| `transforms.mjs` | 对固定基线移除联机、编辑与技能代码 |
| `src/main.js` | 轻量版单人入口 |
| `src/bootstrap.js` | 提前显示启动进度、资源分段加载、兼容与失败恢复 |
| `src/assets.js` / `src/model-loader.js` | 包内资源与纯 JS 解压、GLB 解析 |
| `src/local-authority.js` | 页面内的单人模拟适配 |
| `src/slide-handling.js` | 轻量版滑梯入口贴地、方向判定及后退处理 |
| `src/settings.js` / `src/index.html` | 保留的界面与画面设置 |
| `check-package.mjs` | 发布包、15 个模型及五关无技能模拟检查 |
| `check-movement.mjs` | 三类滑梯、多速度、后退、跳跃及侧倾边界检查 |
| `deploy.py` | 独立地址部署与原站保护 |
