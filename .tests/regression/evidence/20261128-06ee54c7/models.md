# REGRESSION-C004 · 0.19.0 首个候选模型与生成流程回归

候选 `06ee54c7daa12a2aafaca5b671370d0ca8893dd2`，macOS arm64，Node 24.22.1。干净检出执行 `pnpm test:models` 退出 1。67 个文件共 492 项，491 通过、1 失败、0 跳过。运行使用受控提供方，未使用真实模型。运行号 `2026-11-28T19-27-13-201Z-2ce7dad1`。

失败来自 `tests/library-maintenance.test.mjs` 的忙碌书库拒绝断言。旧断言要求输出 `DATA_BUSY`，当前 CLI 以非零状态拒绝且给出「Stop all services using this library and retry.」。已确认旧断言和现行 CLI 行为均来自 0.18.0。修正断言后另建候选，原结果保留。
