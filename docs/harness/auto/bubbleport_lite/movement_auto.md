# 手机后退与滑梯动作

**Test Kind**: User-Scenario (Auto)
**Last Updated**: 2026-11-24

## User Scenario

玩家在手机上用摇杆前进、刹车后退，再从起点跑到第一关的直滑梯与回旋滑梯，看到小熊在入口附近及时坐下并持续滑行。

## User Setup

- Chrome 触屏模式，390×844 视口、DPR 2；默认赛道种子 20261108。
- 打开独立轻量版 `/bubbleport-lite/` 或本地 `http://127.0.0.1:8895/`。
- WebKit 的移动方向与启动兼容性另由[启动回归](startup_auto.md)覆盖。

## User Steps

1. 等待加载结束，点击开始，等待开闸。
2. 向上推左摇杆前进，再向下拉，观察小熊刹车后退。
3. 用左摇杆沿赛道前进，在矮栏跑道跳跃越过栏杆。
4. 跑入树脂滑梯，观察小熊何时坐下、是否持续滑行。
5. 继续前进，跑入回旋滑梯，观察坐下与滑行是否及时稳定。

## Expected Observations

- 向下拉摇杆能减速、反向移动，没有被限制为停止输入。
- 两处滑梯都在前 15% 路段内触发滑行，在中点前出现完整坐姿；至少 75% 的路段采样保持滑行。
- 全程通过实际操作到达滑梯，没有传送或复位，没有 JavaScript 错误。
- 保存两种滑梯坐姿截图，供视觉复核。

## Automation

入口：[check_bubbleport_lite_movement.cjs](../../tools/check_bubbleport_lite_movement.cjs)。

```sh
PLAYWRIGHT_MODULE=<playwright模块路径> DEMO_URL=http://127.0.0.1:8895/ node docs/harness/tools/check_bubbleport_lite_movement.cjs
```

使用浏览器原生触摸事件操纵摇杆，并点击跳跃按钮。`?audit=1` 只发出状态、渲染动作和赛道坐标的拷贝；脚本据此观察并选择摇杆方向，不写入游戏状态，不调用内部过关、传送或控制函数。

实体手机的手感与低帧率表现仍需用户确认；全部标记滑梯、多速度、后退与跳跃边界由[物理补充检查](unit/movement_auto.md)覆盖。
