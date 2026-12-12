# bianbian

[打开场景](https://quzer11.github.io/bianbian/) · [下载独立 HTML](https://github.com/quzer11/bianbian/raw/refs/heads/main/index.html)

在纯白展台上观察一圈盘起的大便、六只苍蝇和地上的水迹。桌面端拖动旋转，滚轮缩放。手机上用单指旋转、双指缩放。按空格暂停或继续动画，按 R 恢复机位，按 F 切换全屏。相机按钮会保存不含界面的 PNG。

`main` 分支只存放可独立打开的 `index.html`，无需网络、服务器或额外文件。当前 `source` 分支保留源码和原创资产。交互模式需要 WebGL 2，图形环境不可用时显示本场景的静态预览。

## 画面如何生成

- `tools/sculpt.cpp` 扫掠半径变化的曲线，用带噪声的有符号距离场塑形，再通过 Surface Nets 提取表面。程序对模型顶点与地面发射射线，分别预计算环境遮蔽与面光源的可见度。
- `tools/generate_maps.py` 从固定随机种子生成三张 4096 × 4096 无缝贴图。颜色采用 sRGB，ORM 贴图的红、绿、蓝通道分别存放遮蔽、粗糙度和金属度。灰度高度图同时驱动顶点置换和像素级法线扰动。材质采用三轴投射，金属度保持在接近零的有机物范围。
- 渲染器结合光栅化与真实射线求交。Three.js 建立场景，three-mesh-bvh 为置换后的模型建立三角形加速结构。片元着色器沿反射方向遍历 BVH，计算主体的反射遮蔽。水面优先用屏幕空间反射（SSR）步进并二分定位交点，屏幕外或深度不连续时再追踪模型三角形。多次漫反射路径追踪不在本实现范围内。
- `src/wet.js` 生成水洼、干燥空隙、飞溅小滴和弯月面高度。水面着色使用视角相关的菲涅耳项与高度梯度，适当加强了白底上的反差。
- `src/glsl/mist.frag` 在场景深度之前沿视线积分三维密度场，计算两股随时间上升的气流与聚光灯下的单次散射。六只苍蝇由代码建模，采用分步积分、限速转向、避让、悬停和落地行为。顶光中的尘粒和翅膀各自独立运动。
- 镜头与材质保持静止时复用主体和地面的渲染结果，只更新昆虫、微粒和体积效果。移动端按屏幕像素预算调整渲染尺寸。4K 指材质分辨率，导出的 PNG 使用当前画布分辨率。

全部视觉素材在项目中生成。独立文件内保留 Three.js 与 three-mesh-bvh 的许可声明。

## 本地开发

使用支持 Vite 7 的 Node.js 环境，在 `source` 分支运行以下命令。

```sh
npm ci
npm run dev
```

运行 `npm run build` 会重新生成 `dist/index.html`。打包器将 Three.js、BVH、GLSL、样式、模型、光照数据和贴图全部内嵌到这个文件中。

如需从头生成材质、几何体和光照缓存，先准备 Python 3、NumPy、Pillow 与 C++17 编译器，然后在项目根目录运行以下命令。仓库已经包含生成结果，可直接构建页面。

```sh
python3 tools/generate_maps.py
c++ -std=c++17 -O3 -pthread tools/sculpt.cpp -o /tmp/bianbian-sculpt
/tmp/bianbian-sculpt
npm run build
```

静态预览 `public/data/poster.jpg` 来自同一场景的相机按钮截图。
