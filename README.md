# 分形地形实验室

浏览器里的三维图形学实验。比较 Diamond–Square、分形噪声和混合算法。生成逻辑在 js/terrain.js，渲染入口在 js/renderer.js。

## 系统截图

**三维地形与高度图**

同屏查看地形、噪声参数、高度图和网格统计。

![三维地形与高度图](docs/screenshots/workspace-overview.webp)

**俯视与等高线**

结合俯视角度和等高线识别山脊、谷底与水域。

![俯视与等高线](docs/screenshots/workspace-contours.webp)

**近景线框**

检查三角网格在山脊、陡坡等区域的细节。

![近景线框](docs/screenshots/workspace-wireframe.webp)

**Perlin fBm 与黄昏光照**

换用 fBm 算法，并从水面观察不同光照下的地形。

![Perlin fBm 与黄昏光照](docs/screenshots/workspace-dusk.webp)

**菱形—正方形地形**

配置另一套生成算法，比对俯视纹理和轮廓。

![菱形—正方形地形](docs/screenshots/workspace-diamond.webp)

**手机端地形视图**

窄屏依次显示三维画面、控制参数、高度图与渲染指标。

![手机端地形视图](docs/screenshots/workspace-mobile.webp)

## 运行

~~~powershell
python -m http.server 8765 --bind 127.0.0.1
~~~

用支持 WebGL 2 的浏览器打开 http://127.0.0.1:8765/ 。固定种子和网格尺寸，调整粗糙度并观察山脊、等高线和生成用时。在项目目录运行 npm test 可核对种子复现和边界输入，无需安装 npm 依赖。
