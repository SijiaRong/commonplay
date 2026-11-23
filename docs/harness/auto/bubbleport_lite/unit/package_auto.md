# 轻量发布包与单人模拟检查

**Test Kind**: Unit / Artifact Regression
**Related User-Scenario Test**: [轻量版基本操作](../basic_play_auto.md)

## Environment

完成 `bubblecity-teddy-slide/lite` 的依赖安装与构建。基线固定为原站实际部署的 `cbebc9f`；完整 Git 对象可用。

## Action

```sh
cd bubblecity-teddy-slide/lite
npm run build
npm run check
```

## Eval

- 完整目录和 ZIP 都小于 10,000,000 字节；ZIP 根目录中的文件与实际部署文件逐字节一致。
- 校验构建指纹及每个文件的大小和 SHA-256，拒绝旧产物。
- 唯一 HTML 入口、外置脚本、内嵌图片/模型；CSP 禁止网络连接、Worker 和动态执行代码。
- 从实际生成的 `app.js` 与 `scenery.js` 中提取并校验 35 项资源，确认 15 个模型都可解析。
- 小熊与软垫、13 个景观模型保留顶点/索引数量；原有动作名称与模型边界保留，没有运行时 Draco/Basis/Meshopt 解码要求。
- 加载页原始高清图片逐字节不变。
- 使用独立编译且不施加轻量变换的部署基线赛道，比较五关全部路径坐标，避免用精简后的实现充当自己的对照。
- 单人模拟只有一个玩家；五关不发放技能或加成。普通跳跃有效，空中再次按键不获得二段跳，技能和复位按键位不会进入模拟输入。

该检查直接使用内部状态，属于补充检查，不替代关联的真实用户流程或实体设备体验。
