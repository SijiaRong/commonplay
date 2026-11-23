# 滑梯方向、贴地与跳跃检查

**Test Kind**: Unit (Auto)
**Related User-Scenario Test**: [手机后退与滑梯动作](../movement_auto.md)
**Why Unit, Not User-Scenario**: 用固定物理初始条件覆盖不同速度、三种滑梯及跳跃边界；真实触摸路径由关联用例承担。
**Last Updated**: 2026-11-24

## Environment

Node.js 20.19+，已安装 `bubblecity-teddy-slide/lite` 的构建依赖，原部署基线 Git 对象可用。

## Action

```sh
cd bubblecity-teddy-slide/lite
npm run check:movement
```

## Eval

- 三个赛道种子，直滑梯、回旋滑梯、土星滑梯；默认种子另覆盖静止起步、8 与 18 单位/秒，以及中心线两侧入场，共 21 次完整滑梯遍历。
- 在前 10% 内启动滑行，滑行采样比例超过 75%，完整离开滑梯，没有传送或复位。
- 三种滑梯都能通过反向输入立即退出自动驱动，刹车后向上坡方向移动。
- 滑行时普通跳跃仍会抬升、离地，不被入口贴地逻辑吸回。
- 纯侧倾、真正上坡不触发滑行；真正离地超过宽限时间会清除滑行状态。

该脚本直接设置模拟初始位置，仅属于补充检查，不作为手机端到端操作的证明。
