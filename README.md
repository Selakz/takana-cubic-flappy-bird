# TAKANA³ × Flappy Bird

将 `TAKANA_Cubic` 谱面编辑器作为“奇葩渲染载体”运行 Flappy Bird 的轻量网页驱动项目。

- 核心游戏循环（物理、碰撞、计分、状态机）完全在网页端实现（`src/core/`），与渲染层通过 `IGameRenderer` 解耦。
- TAKANA_Cubic 渲染适配器（`src/renderer/`、`src/bridge/`）通过编辑器开放的 `RemoteBridge` HTTP 接口，高频更新轨道与 Note 位置实现画面呈现。
- 零修改 `TAKANA_Cubic/` 工程代码。

## 渲染映射规则

- **鸟**：独立轨道（淡金色图层）上的 1 个 `Slide` Note。
- **柱子**：预分配对象池中的轨道（绿色图层），每条轨道包含 2 个 `Hold` Note（下柱 `1ms ~ gapBottomMs`，上柱 `gapTopMs ~ 1500ms`，按流速 `7.0` 换算）。
- **计分 / 连击对齐**：每通过 1 根柱子，在负时间（`-5000ms - score`）添加 1 个不可见的 `DraftHit` Note，使编辑器连击数与通过柱子数一致。

## 启动前准备（含隐式约定）

1. 在 `TAKANA_Cubic` 设置中启用 **RemoteBridge**（默认端口 `53100`）。
2. 加载一个**完全空白的关卡**（0 轨道、0 Note；若非空，网页端会拒绝开始以防破坏谱面）。
3. 保持编辑器音乐**暂停在 `0.000s`**（开局时会自动将时间归零）。
4. 将编辑器流速设为 **`7.0`**，相机保持默认。

## 运行命令

```bash
pnpm install
pnpm dev
```

打开终端提示的 `http://127.0.0.1:5173`，确认前置校验全部通过后点击 **开始游戏**，使用 `Space` / `W` / `↑` 或点击拍翅区即可游玩；结束后按 `R` 可一键清空谱面并重开。

## 开发校验

```bash
pnpm typecheck
pnpm test
pnpm build
```
