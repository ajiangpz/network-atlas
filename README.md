# Network Atlas · Infrastructure Observatory

原创交互式数据中心数字孪生作品集（V2.5）。使用 Three.js 实现园区、机房、机柜、交换机和端口的逐层钻取，ECharts 同步模拟遥测。**所有数据均为合成数据，不是真实生产监控。**

![V2.4 and V2.5 actual WebGL Hall B comparison](docs/images/hall-v2.5-comparison.jpg)

[Device detail](docs/images/device-port.jpg) · [Before and after cutaway](docs/images/section-comparison.jpg)

## Online demo

[GitHub Pages](https://ajiangpz.github.io/network-atlas/) — Live Pages demo. Source and Pages deployment are separate; the offline build below works without network access.

## Quick start

Node.js 24 / modern Chromium.

```bash
npm ci
npm run typecheck
npm test
npm run build
npm run dev
```

打开 http://127.0.0.1:4173，也可直接打开构建生成的 `dist/Network-Atlas-V2-Offline.html`，无需服务器或网络。

## Features

- 原创园区、双机房、24 个机柜、96 台交换机、2304 个模拟端口。
- 3D 实体选择、镜头过渡、拓扑、ECharts 流量、故障模拟与恢复共用数据模型。
- 设备离线、拥塞、恢复；保留历史及选中状态。
- WebGL 不可用或上下文丢失时切换至交互式 2D，恢复渲染后返回 3D。
- 响应式布局、键盘导航、减少动效设置。

## V2.5 changes

- 原创室内反射光场、近景金属面板与深色机架材质、实体状态角标、向上布线释放下排端口编号，检查面板由 355px 缩小到 322px。
- 实际同机位软件 WebGL：Hall/Rack 绘制计数不变，Device 178→182 draws、172000→172192 triangles。非物理 GPU 性能测试。
- 下排端口 13–16 更清晰；上排 01/03/05 仍有部分遮挡，材质和面板挡住后部机架仍需改进。

![V2.4 and V2.5 actual WebGL device comparison](docs/images/device-v2.5-comparison.jpg)

[完整验证范围与限制](docs/daily-2026-12-31.md)。V2.5 为源码更新，Pages 不在本次更新范围内。

## V2.4 changes

- 近景交换机 RJ45 接口：四壁凹槽、卡扣位、8 个独立触点、插头及防折护套，端口编号字高提升。机房和机柜远景模型不变。
- 同机位实际验证：Hall/Rack 渲染计数不变，Device 增加 4 次绘制及 6864 个三角形（约 4.2%），细节开销限定在近景。未测实体 GPU 帧率。

![V2.3 and V2.4 actual WebGL port detail comparison](docs/images/port-refinement-v2.4.jpg)

## V2.3 changes

- 远景端口使用带孔纹理和 LED 平面，近景保留实体端口；机柜/交换机状态采用实例化批次，减少绘制调用。
- 增加实体交换机端口 01–24 标识，使用低饱和拉丝材质提高端口对比度。
- 同机位软件 WebGL 验证 Hall B：319→255 draw calls；297986→194306 triangles。两项均为渲染计数，不代表真机 FPS。

## Interview walkthrough

1. 打开 Overview，Pause 固定模拟数据；依次点击 Hall B、Rack 09、Switch 3、Port 12。右侧面板和路径确认 `B-R09-SW3-P12`。
2. 打开 Incidents，选择 `B-R09-SW3`，点击 Offline；切回 Overview 查看端口状态、红色边框及告警。园区在线数 96/96→95/96。P12 正常可能为 Idle，本身流量已经为零；点击 Switch 3 路径查看交换机流量归零。
3. 在 Network 查看同一拓扑状态；回 Incidents 点击 Recover，恢复 96/96，告警清除。返回 Overview 保留 P12；Rack/Device 层级往返保留原端口。
4. 无 WebGL 时采用可交互 SVG，而非伪装 3D 界面。可用 Tab、Enter 或 Space 逐层钻取并执行同样的模拟故障流程；实体几何拾取仅适用于 WebGL。

## Architecture

`src/model.ts` — deterministic simulated telemetry; `src/campus-geometry.ts` — original procedural geometry/materials; `src/scene.ts` — renderer, camera, raycasting and state; `src/main.ts` — accessible controls, SVG topology and ECharts.

## Testing

```bash
npx playwright install chromium
npm run test:browser
node qa/physical-pick-B-20261228.cjs
node qa/fallback-keyboard-20261228.cjs fixed
node qa/fallback-keyboard-20261227.cjs fixed
node qa/context-loss-20261227.cjs fixed
```

物理 GPU 未验收；软件 SwiftShader 测量不能代表真实显卡性能。项目仍在迭代，不声称达到 Awwwards 标准。更多技术验证见 [V2.4 验证摘要](docs/daily-2026-12-30.md)、[V2.4 实测 JSON](docs/validation-2026-12-30.json)、[V2.3 验证摘要](docs/daily-2026-12-28.md)、[实测 JSON](docs/validation-2026-12-28.json) 和 [V2.2 validation](docs/daily-2026-12-27.md)。

## Attribution

Three.js (MIT), ECharts (Apache-2.0), ZRender 许可见 `licenses/`。Future Yard 与 Bruno Simon 是技术参考，原创模型、材质和交互未使用其品牌、音视频或原始资产。参考与范围见 [reference analysis](docs/reference-analysis.md)。
