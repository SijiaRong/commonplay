# 渲染管线补充检查

**Test Kind**: Unit / Browser GPU Fixture
**Related User-Scenario Test**: [高清补载与画面偏好](../clarity_auto.md)

## Environment

本地或测试服的真实 Three.js 与渲染模块；Chrome 提供 WebGL 2。该检查使用合成图形，不代替游戏用户流程。

## Action

运行仓库根目录的 `tools/check-bubblecity-rendering.cjs`，可通过 `DEMO_URL` 和 `PLAYWRIGHT_MODULE` 指定环境。

## Eval

- 原生 4K 输出、SGSR 边缘重建与颜色保持正确。
- 改变特效档位不会额外降低像素密度。
- 清晰优先先减特效并保留原版 DPR 1.5 下限；原生模式不因低帧率缩小场景。
- 流畅优先可降低分辨率，稳定后恢复。
- 2×2 预览纹理上传后能正确更新为 4×4 高清纹理；共享源的另一个 Texture 保持原图，之后也能独立更新。
- GPU 读回颜色正确且没有 GL 错误，手机保持轻量启动档。
