# 手机启动、慢网与加载失败恢复

**Test Kind**: User-Scenario (Auto)
**Last Updated**: 2026-11-24

## User Scenario

玩家在手机浏览器打开轻量版，能看到启动和资源准备进度；下载缓慢或脚本出错时有可见提示，恢复网络后可重试进入游戏。

## User Setup

- Chrome 触控环境与 WebKit 引擎，使用 iPhone 13 的视口和浏览器标识。
- 首次打开，没有已保存的轻量版设置。
- 覆盖正常网络、游戏程序下载延迟、下载失败和脚本损坏。
- 额外模拟缺少 `Array.at` / `Object.hasOwn` / 原生对话框方法的浏览器，检验兼容处理。

## User Steps

1. 打开游戏，观察“载入游戏程序和资源”的提示及百分比。
2. 等待进入默认小熊和第一关，打开、关闭画面设置。
3. 开始游戏，倒计时结束后用 W / S 前进和后退，再点击手机跳跃按钮。
4. 在下载缓慢时继续观察进度，等待下载完成。
5. 在下载失败或脚本出错时查看原因，恢复网络后点击“重新加载”。

## Expected Observations

- 小加载器先于主程序和资源执行，不需要等 5MB 程序下载后才更新百分比。
- 程序暂缓下载时，已完成的资源仍计入进度，百分比处于 0 与 100 之间，不提前报告完成。
- Chrome 与 WebKit 都能进入可玩首帧，开始、键盘前后移动和触摸跳跃有效；连续摇杆触摸另见[移动与滑梯测试](movement_auto.md)。
- 缺少较新内置方法或对话框方法时，兼容处理后仍能启动和使用设置。
- 下载失败、脚本解析失败都有具体提示和重试按钮；恢复后重试可进入游戏。
- 慢网提示不会被误当作加载失败，百分比不靠计时器伪造。

## Automation

[check_bubbleport_lite_startup.cjs](../../tools/check_bubbleport_lite_startup.cjs) 通过页面、设置按钮、开始按钮和触摸跳跃操作验收。网络拦截只用于模拟延迟或坏文件，不改游戏内部状态。故障后恢复资源响应，再真实点击重新加载。

```sh
PLAYWRIGHT_BROWSERS_PATH=<已安装浏览器目录> PLAYWRIGHT_MODULE=<playwright模块路径> node docs/harness/tools/check_bubbleport_lite_startup.cjs
```

浏览器目录需要同时安装 Chromium/Chrome 和 Playwright WebKit，可通过 `DEMO_URL` 指定本地或线上地址。

## Practical Limits

WebKit 自动化能补足 Chrome 触控模拟的引擎覆盖，仍不能代替用户原手机、原网络和原 Safari 版本的确认。关联问题见[手机卡在 0%](../../known_issues/lite-mobile-zero-progress.md)。
