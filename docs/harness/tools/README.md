# 游戏测试脚本

| 脚本 | 对应测试 | 用途 |
|---|---|---|
| [check_visual_quality.cjs](check_visual_quality.cjs) | [高清补载与画面偏好](../auto/visual_quality/clarity_auto.md) | 真实游戏的高清 GPU 上传、设置持久化和单人开局 |
| [check-bubblecity-rendering.cjs](../../../tools/check-bubblecity-rendering.cjs) | [渲染管线补充检查](../auto/visual_quality/unit/rendering_pipeline_auto.md) | 合成 GPU 图形、共享纹理源及分辨率控制 |
| [check_bubbleport_lite.cjs](check_bubbleport_lite.cjs) | [轻量版基本操作](../auto/bubbleport_lite/basic_play_auto.md) | 桌面、手机、离线继续游戏及禁用网络/Worker/WASM 的实际操作 |
| [check_bubbleport_lite_startup.cjs](check_bubbleport_lite_startup.cjs) | [手机启动与失败恢复](../auto/bubbleport_lite/startup_auto.md) | Chrome/WebKit、缺失内置方法、慢脚本、故障恢复 |
| [check_bubbleport_lite_movement.cjs](check_bubbleport_lite_movement.cjs) | [手机后退与滑梯动作](../auto/bubbleport_lite/movement_auto.md) | 真实触摸前后移动，从起点跑入直滑梯与回旋滑梯，核对坐姿时机 |
| [check_bubbleport_lite_local.cjs](check_bubbleport_lite_local.cjs) | [轻量版本地同屏](../../../bubblecity-teddy-slide/lite/README.md#本地同屏多人手柄) | 模拟手柄加入 / 退出 / 开局，四分屏与双分屏、暂停、断开提示 |
| [check-movement.mjs](../../../bubblecity-teddy-slide/lite/check-movement.mjs) | [滑梯物理补充检查](../auto/bubbleport_lite/unit/movement_auto.md) | 三种滑梯、多速度、后退、跳跃与方向边界 |
| [check-package.mjs](../../../bubblecity-teddy-slide/lite/check-package.mjs) | [轻量版发布包检查](../auto/bubbleport_lite/unit/package_auto.md) | 10MB 上限、模型与动作保留、五关无技能规则 |

依赖 Chrome 和 Playwright。通过 `PLAYWRIGHT_MODULE` 指定现有 Playwright 安装；通过 `DEMO_URL` 指定本地地址或 `https://actionl.ink/bubbleport/`。
