# 泡泡星港轻量版基本操作

**Test Kind**: User-Scenario (Auto)
**Last Updated**: 2026-11-24

## User Scenario

玩家打开独立的轻量版链接，以默认小熊单人闯关。页面保持原版五关的场景和操作体验，只提供转向、加速和普通跳跃，没有多人、材质编辑或技能奖励。

## User Setup

- 桌面 Chrome：1280×800 逻辑视口、DPR 2；手机模拟：390×844、触屏、DPR 2。
- 首次访问，没有轻量版的画面偏好。
- 本地地址 `http://127.0.0.1:8895/` 或独立部署地址 `https://actionl.ink/bubbleport-lite/`。
- 原站 `https://actionl.ink/bubbleport/` 是版本核对基线，不是本用例的操作地址。

## User Steps

1. 打开轻量版，观察加载百分比，等待小熊和开始按钮出现。
2. 查看导航、角色和第一关名称，确认是泡泡星港的单人闯关。
3. 打开设置，切换为原生分辨率并关闭设置。
4. 开始游戏，按 W 加速、D 转向、S 刹车后退、空格跳跃，再按 E 和 Shift。
5. 鼠标锁定时按 Alt 释放鼠标，点击重来。
6. 在手机上打开同一链接，开始游戏，用左侧触摸摇杆向前推、向后拉，再点击跳跃。

## Expected Observations

- 加载百分比根据准备工作递增，达到 100% 后出现可玩的首帧。
- 默认小熊和原版“玩具门廊”出现；导航只提供重来和设置，没有多人房间、编辑或其他游戏入口。
- 原生模式桌面输出为 2560×1600；保留清晰优先选项。
- 键盘和手机前进、后退、跳跃有效；E/Shift 不触发技能，也没有随机技能弹窗。
- 手机只有跳跃动作按钮，摇杆承担转向、前进和后退。
- 场景包加载完成后，断网仍能继续游戏和重来；这是页面运行期检查，不代表网页已安装 PWA 或断网能重新下载页面。
- 没有 JavaScript 错误、WebGL 上传错误，或对原版资源目录和第三方 CDN 的请求。

## Automation

入口：[check_bubbleport_lite.cjs](../../tools/check_bubbleport_lite.cjs)。

```sh
DEMO_URL=http://127.0.0.1:8895/ PLAYWRIGHT_MODULE=<playwright模块路径> node docs/harness/tools/check_bubbleport_lite.cjs
```

自动化通过真实按钮、键盘和浏览器触摸输入操作，不写入游戏状态。`?audit=1` 只发出只读状态事件，用来判断动作和关卡状态；不会提供传送、过关或修改物理的入口。脚本额外禁用 fetch/XHR、Worker、WebSocket、EventSource 和 WASM，并在资源完整载入后切断网络，检查本地运行能力。

## Practical Limits

手机模拟不是实体 iPhone、Android 或小红书容器的帧率证明。五关原始路径、所有打包模型、动作和无技能规则由[补充检查](unit/package_auto.md)覆盖；本用户流程不会以内部接口直接跳关。
