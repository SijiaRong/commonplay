# 高清补载与画面偏好

**Test Kind**: User-Scenario (Auto)
**Last Updated**: 2026-11-16

## User Scenario

玩家打开泡泡星港，在快速进入游戏后看到高清角色和赛道，并能选择清晰优先、流畅优先或原生分辨率。

## User Setup

- 使用桌面 Chrome，1920×1080 逻辑视口、设备像素比例 2。
- 从游戏首页进入默认小熊单人模式；首次使用没有保存的画面偏好。
- 游戏链接带 `?fps=1`，显示真实场景与输出尺寸。

## User Steps

1. 打开游戏，等待加载页消失、开始按钮可用。
2. 等待高清素材补载，观察角色和路面细节。
3. 打开设置，确认默认选择“清晰优先”。
4. 改选“原生分辨率”，关闭设置，观察分辨率提示。
5. 改选“流畅优先”，重新加载页面，再打开设置查看选择。
6. 改回“清晰优先”，开始单人游戏并按 W 移动。

## Expected Observations

- 高清图片下载暂缓时，首页仍能完成首帧并允许开局。
- 高清补载后角色和软垫细节更新，没有纹理上传失败或黑块。
- 清晰优先保持至少最初部署版的桌面像素密度：本测试中场景不低于 2880×1620。
- 原生模式场景与输出均为 3840×2160；不要求任意设备固定达到 60fps。
- 画面偏好在重新加载后保留；单人开局和移动正常。

## Automation

入口：[check_visual_quality.cjs](../../tools/check_visual_quality.cjs)。

```sh
DEMO_URL=http://127.0.0.1:8894/ PLAYWRIGHT_MODULE=<playwright模块路径> node docs/harness/tools/check_visual_quality.cjs
```

脚本通过正常网页、设置选项、重新加载和键盘操作执行用户步骤。它延迟高清图片请求以模拟慢网，并观察 WebGL 分配与上传尺寸，确认图片确实到达足够大的 GPU 纹理，而不是仅检查 JavaScript 中的图片宽度。发现尺寸溢出或 WebGL 错误即失败。

## Practical Limits

桌面自动化不代表 iPhone、RK3588S 或具体电视的帧率。主观清晰度仍需在用户原来的显示设备上确认。补充算法与像素检查见 [渲染管线检查](unit/rendering_pipeline_auto.md)。
