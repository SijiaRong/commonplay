# Commonplay 测试与问题记录

用户场景是主要验收入口，内部渲染检查只作为补充。脚本使用本机 Chrome，可指定本地或测试服地址。

## 测试覆盖

| 功能 | 用户场景 | 补充检查 | 状态 |
|---|---|---|---|
| 正式游戏清晰度 | [高清补载与画面偏好](auto/visual_quality/clarity_auto.md) | [GPU 上传与分辨率策略](auto/visual_quality/unit/rendering_pipeline_auto.md) | 自动化覆盖；实际显示设备的主观确认待完成 |
| 泡泡星港轻量单人版 | [基本操作](auto/bubbleport_lite/basic_play_auto.md)、[手机启动与恢复](auto/bubbleport_lite/startup_auto.md)、[手机后退与滑梯动作](auto/bubbleport_lite/movement_auto.md) | [体积、资源与无技能模拟](auto/bubbleport_lite/unit/package_auto.md)、[滑梯物理](auto/bubbleport_lite/unit/movement_auto.md) | 三项用户场景、两项补充检查；三条问题记录待原设备确认，Chrome 与 WebKit 覆盖 |

- [脚本入口](tools/README.md)
- [待确认的问题](known_issues/README.md)

本轮未把用户报告的视觉问题标成“人工确认已解决”。请在目标显示器和浏览器上核对角色与赛道细节。
