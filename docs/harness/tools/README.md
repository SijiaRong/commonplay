# 画质测试脚本

| 脚本 | 对应测试 | 用途 |
|---|---|---|
| [check_visual_quality.cjs](check_visual_quality.cjs) | [高清补载与画面偏好](../auto/visual_quality/clarity_auto.md) | 真实游戏的高清 GPU 上传、设置持久化和单人开局 |
| [check-bubblecity-rendering.cjs](../../../tools/check-bubblecity-rendering.cjs) | [渲染管线补充检查](../auto/visual_quality/unit/rendering_pipeline_auto.md) | 合成 GPU 图形、共享纹理源及分辨率控制 |

依赖 Chrome 和 Playwright。通过 `PLAYWRIGHT_MODULE` 指定现有 Playwright 安装；通过 `DEMO_URL` 指定本地地址或 `https://actionl.ink/bubbleport/`。
