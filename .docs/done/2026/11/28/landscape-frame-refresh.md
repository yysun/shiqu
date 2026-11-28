# 横图套图单幅更新

实现提交 `3ea536fb`。本机制作接口现在可以从完整横图套图中只更新指定画幅，继续使用原画风及其余成图。更新在制时原套图照常打印。

《画壁》第 20 幅竖图实际附送第 2 幅图。白描和极简线描各用新版竖图生成第 20 幅，三个版本的其余 63 幅图像文件逐字节一致。两套新旧横图均通过横版和 Letter 的按套读取。

变更检查 718 项通过，3 项历史兼容用例跳过。类型、lint、原生格式和 18 项原生源代码测试通过。 [变更检查记录](../../../../../.data/test-plans/2026-11-28T05-06-13-825Z-0cafa826/run.json)

## 独立验收

VR passed: all acceptance criteria complete.

Both horizontal sets contain 22 readable images. Each used one model call to replace frame 20, and the other 21 images match their originals byte for byte. Landscape and Letter export selection worked for both new sets, and the originals remained available. I visually checked the three new images against frame 2. The woman’s face, expression, and flower gesture are consistent, and frame 20 retains the high coiled bun.

VR risk: non-low — persisted sets, reused media, and live model calls.

VR review round: 1; reviewer: reused.
