# Network Atlas · Infrastructure Observatory

原创交互式数据中心数字孪生作品集（V2.2）。使用 Three.js 实现园区、机房、机柜、交换机和端口的逐层钻取，ECharts 同步模拟遥测。**所有数据均为合成数据，不是真实生产监控。**

![Actual rendered Hall B (software WebGL)](docs/images/hall-b.jpg)

[Device detail](docs/images/device-port.jpg) · [Before and after cutaway](docs/images/section-comparison.jpg)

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

## Architecture

`src/model.ts` — deterministic simulated telemetry; `src/campus-geometry.ts` — original procedural geometry/materials; `src/scene.ts` — renderer, camera, raycasting and state; `src/main.ts` — accessible controls, SVG topology and ECharts.

## Testing

```bash
npx playwright install chromium
npm run test:browser
node qa/fallback-keyboard-20261227.cjs fixed
node qa/context-loss-20261227.cjs fixed
```

物理 GPU 未验收；软件 SwiftShader 测量不能代表真实显卡性能。项目仍在迭代，不声称达到 Awwwards 标准。更多技术验证见 [V2.2 validation](docs/daily-2026-12-27.md)。

## Attribution

Three.js (MIT), ECharts (Apache-2.0), ZRender 许可见 `licenses/`。Future Yard 与 Bruno Simon 是技术参考，原创模型、材质和交互未使用其品牌、音视频或原始资产。参考与范围见 [reference analysis](docs/reference-analysis.md)。
