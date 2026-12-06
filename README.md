# 分形地形实验室

浏览器里的三维图形学实验。比较 Diamond–Square、分形噪声和混合算法。生成逻辑在 js/terrain.js，渲染入口在 js/renderer.js。

## 系统截图

**三维地形总览**

![三维地形总览](docs/screenshots/fractal-terrain-overview.jpg)

**地形网格近景**

![地形网格近景](docs/screenshots/fractal-terrain-wireframe.jpg)

**等高线模式**

![等高线模式](docs/screenshots/fractal-terrain-contour.jpg)

## 运行

~~~powershell
python -m http.server 8765 --bind 127.0.0.1
~~~

用支持 WebGL 2 的浏览器打开 http://127.0.0.1:8765/ 。固定种子和网格尺寸，调整粗糙度并观察山脊、等高线和生成用时。在项目目录运行 npm test 可核对种子复现和边界输入，无需安装 npm 依赖。
