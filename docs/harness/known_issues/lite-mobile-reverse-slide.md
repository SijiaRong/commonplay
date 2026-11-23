# 精简版手机后退与滑梯触发

**Status**: 修复已实施，自动回归通过，等待原手机确认
**Severity**: High
**Requires Manual Confirmation**: Yes
**Component**: 轻量版输入、滑梯物理与动作过渡
**Affects Versions**: `f0ef044`
**Reported**: 2026-11-24

## Symptom

手机摇杆无法后退；滑梯经常没有触发，或到末尾才看见坐姿。

## Reproduction Steps

1. 在手机打开 `/bubbleport-lite/` 并开始。
2. 向下拉左摇杆，观察小熊没有反向移动。
3. 从平路跑入直滑梯或回旋滑梯，观察动作延迟或漏触发。

## Analysis

- 精简输入错误地把摇杆和手柄的反向分量截为 0，同时删除键盘 S / ↓。
- 原滑行判定要求连续 0.12 秒、沿实际速度方向的坡度达到 12°。侧倾和转向会干扰坡度判断，标记滑梯仅用于维持已有滑行。
- 对同一路线的独立旧逻辑对比：回旋滑梯外侧在约 84% 处才触发；修正后在入口附近触发。
- 直滑梯入口未维持下坡贴地。基线模拟中常到约 36% 位置落地后才开始滑行。
- 原坐下动画长约 1.03 秒，进一步推迟了可见坐姿。滑行自动驱动也会覆盖反向输入。

## Fix

- 恢复手机、键盘及手柄的正负输入范围。
- 标记滑梯按沿赛道的真实坡向判定，允许缓坡；维持少量接触间隙，跳跃与真正腾空仍可离地。
- 只在相距不超过 0.25 单位、近期贴地、没有跳跃或明显弹起时探测滑梯的实际碰撞面，并消除离开坡面的速度分量。
- 反向操作立即退出滑梯自动驱动，恢复步行刹车与反向移动。
- 坐下和起身动作完整加速播放到 0.28 / 0.32 秒，动画与姿态状态机使用一致的有效时长。

## Regression Test

- [手机后退与滑梯动作](../auto/bubbleport_lite/movement_auto.md)
- [滑梯物理补充检查](../auto/bubbleport_lite/unit/movement_auto.md)
- [基本操作](../auto/bubbleport_lite/basic_play_auto.md)、[Chrome / WebKit 启动](../auto/bubbleport_lite/startup_auto.md)

## Human Confirmation

Pending。以用户原手机重新测试的结果为准；浏览器自动化通过后也不标记人工确认。
