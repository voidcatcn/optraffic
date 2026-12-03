# optraffic

`optraffic` 是 Trafficity 的运行时性能注入器。它通过 Electron/Chromium DevTools Protocol 在页面脚本执行前注入，不修改 `app.asar`、Steam 文件或存档。

> 当前目标是缓解大型城市中的 CPU 模拟瓶颈，而不是作弊或修改游戏数据。

## 已实现的优化

- **高刷限帧**：默认为 60 FPS，避免 120 Hz / 144 Hz 屏幕把渲染和模拟频率一起推高。
- **暂停跳过**：交通 worker 读取共享暂停状态，暂停时直接返回 `done`，不再先跑一遍路线修复。
- **加载期保护**：存档加载和 worker 创建后的 2 秒内强制不抽帧，避免吞掉一次性初始化消息。
- **自适应交通抽帧**：帧率低于阈值时，将 3 个交通 worker 同步降为隔帧处理；恢复后自动升回。
- **低分辨率开关**：可启用游戏内置的 `framePerfResolutionOne`，降低 Pixi canvas 像素量。
- **低细节渲染**：调用游戏自带的 Frame Perf 控件，关闭阴影并限制 LOD；可选隐藏车辆。
- **后台冻结**：窗口最小化/页面隐藏时冻结交通 worker，避免后台继续吃 CPU。
- **自动降速**：性能预设下持续低帧率时自动从 2× 切到 1×。
- **分层自适应细节（实验性，手动启用）**：低帧时可逐级限制 LOD/阴影、降低渲染分辨率；默认关闭，避免与游戏渲染状态冲突。
- **现场调节**：运行期间可切换 `quality`、`balanced`、`performance`、`extreme` 预设。
- **原生顶部指标**：游戏顶部栏常驻 FPS、MSPT、MEM 三项指标。
- **原生设置区**：Optraffic 参数追加到游戏原生设置页，复用游戏的列表、开关和步进控件。
- **设置持久化**：面板参数保存到 `localStorage`，下次启动自动恢复；提供“安全恢复”。
- **回滚**：`disable` 恢复 RAF/Worker；`restore` 清除低分辨率标记。游戏重启后不会保留注入代码。

## 环境要求

- Windows
- Node.js 22+
- Trafficity 使用 Electron
- 首次使用前请**保存并完全退出正在运行的 Trafficity**

## 图形化启动器

双击 `optraffic-gui.cmd`，或执行：

```powershell
npm run gui
```

![optraffic GUI](docs/optraffic-gui.png)

界面支持游戏路径浏览、预设切换、帧率/步长调整、后台冻结、低细节、自动降速、状态刷新、禁用与完整恢复。启动器不会关闭或重启正在运行的游戏。

## 游戏内性能面板

进入游戏后，顶部栏会显示 `FPS · MSPT · MEM`。点击顶部指标，或按 `Ctrl+Shift+O`，会打开游戏原生设置页并定位到 `OPTRAFFIC 性能` 区域。

![optraffic in-game overlay](docs/optraffic-overlay.png)

面板会显示：

- FPS
- MSPT：主线程每帧处理耗时
- MEM：renderer JS 堆内存

其他参数全部放在游戏原生“设置”页的 `OPTRAFFIC 性能` 区域，可调整预设、FPS 上限、暂停/后台帧率、交通步长、自适应抽帧、暂停跳过、后台冻结、自动 1× 和实验性渲染选项。点击“保存并应用”后写入 `localStorage`；点击“安全恢复”会回到不碰渲染开关的安全配置。

## 命令行快速开始

在本目录执行：

```powershell
npm start
```

流程：

1. 确认 Trafficity 已退出，然后以 `--remote-debugging-port=9223` 启动 Trafficity。
   `optraffic` 不会关闭正在运行的游戏；如果检测到游戏已运行但没有调试端口，会直接报错并让主人自行保存退出。
2. 等待 DevTools 页面出现。
3. 在页面初始化前注入 `src/injected.js`。
4. 自动重载一次页面到主菜单。
5. 进入游戏后开始生效。

默认使用 `balanced` 预设：

```text
fpsCap=60
adaptive=true
pauseSkip=true
backgroundFreeze=true
pausedFpsCap=15
hiddenFpsCap=5
lowDetail=false
carFrameStride=1
resolutionOne=false
```

## 预设

```powershell
node .\src\cli.js preset extreme
node .\src\cli.js preset performance
node .\src\cli.js preset balanced
node .\src\cli.js preset quality
```

- `extreme`：30 FPS、步长 3、自动 1×、后台冻结；默认不碰渲染开关。
- `performance`：45 FPS、交通 worker 初始步长 2、自动降速、后台冻结；默认不碰渲染开关。
- `balanced`：60 FPS、自适应 worker 步长。
- `quality`：120 FPS、关闭自适应、不额外降分辨率。

## 启动时指定参数

```powershell
# 60 FPS，开启自适应
node .\src\cli.js launch --fps 60 --adaptive

# 固定隔帧处理交通 worker
node .\src\cli.js launch --fps 60 --stride 2 --no-adaptive

# 性能预设，低分辨率
node .\src\cli.js launch --preset performance

# 自定义游戏路径和端口
node .\src\cli.js launch --exe "D:\Games\Trafficity\Trafficity.exe" --port 9223
```

## 运行中查看和调节

```powershell
npm run status
node .\src\cli.js status --json
node .\src\cli.js config --fps 45 --stride 2
node .\src\cli.js config --low-detail --auto-normal-speed
node .\src\cli.js config --adaptive-detail --max-auto-detail 3
node .\src\cli.js config --no-adaptive
```

状态中的 `fps` 是注入器测得的页面交付帧率；`frameGapMs` 是平均帧间隔。`tuneEvents` 会记录自动降载动作。

## 关闭和恢复

```powershell
node .\src\cli.js disable
node .\src\cli.js restore
```

`disable` 对当前页面恢复原生 RAF/Worker，并让已有交通 worker 停止抽帧。`restore` 还会清除低分辨率标记。

完整恢复方式：运行 `restore`，然后重启 Trafficity。

## 已运行游戏的快速热注入

如果游戏已手动以远程调试端口启动：

```powershell
node .\src\cli.js attach
```

这种模式会立即限制页面 FPS，但不会重建已经存在的交通 worker。要对 worker 完整生效：

```powershell
# 会重载页面，只建议在主菜单使用
node .\src\cli.js attach --reload
```

## 工作原理

1. 启动器给 Electron 传入 `--remote-debugging-port`。
2. CDP 连接主页面 target。
3. `Page.addScriptToEvaluateOnNewDocument` 注册初始化脚本。
4. 初始化脚本替换 `requestAnimationFrame` 与 `Worker` 构造器。
5. 交通 worker 被包装后读取暂停/帧计数共享缓冲区，并在需要时直接返回 `done`。
6. 页面侧定时测量帧率，按需调整交通 worker 的全局帧步长。

## 诊断

```powershell
node .\src\cli.js doctor
```

如果提示游戏已在运行，说明 `launch` 为了保护当前会话而拒绝继续。请保存进度并完全退出游戏后重新运行。

`launch` 即使检测到已有调试端口也不会自动重载；需要重载时必须显式执行 `attach --reload`。

## 渲染安全说明

`performance` 与 `extreme` 预设默认**不会**点击游戏调试面板的 LOD、阴影、分辨率或隐藏车辆开关。

只有显式传入 `--low-detail`、`--hide-cars`、`--low-res` 或 `--adaptive-detail` 时才会启用这些实验性渲染开关。若出现画面异常，立即运行：

```powershell
node .\src\cli.js restore
```

然后重启游戏。

## 限制

- 这是运行时性能补丁，不能替代游戏自身把 7 次全量车辆遍历改成事件驱动/脏数据更新。
- 交通抽帧会牺牲一部分模拟实时性来换取流畅度；`balanced` 默认不主动抽帧。
- 低分辨率开关需要页面重新加载后才完全生效。
- 游戏更新后，worker 文件名或内部消息格式可能变化；需要重新验证注入脚本。
- 旧版本 0.1.x 在存档加载期间也可能抽帧，可能让加载层卡住；0.2.0 已加入加载期与 worker 冷启动保护。
