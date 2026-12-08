# 钟楼西侧草坪的弧形石阶

本轮重建了 Ladner Clock Tower 西侧草坡上四道分开的弧形石阶。它们合计长约 36.9 米。每道石阶有可站立的石面、向草坪下方延伸的石脚，以及后侧接回地形的窄草坡。东南侧通往钟楼的碎石台阶仍由游戏原来的道路模块处理。邻近散石、被树冠遮住的延伸段和真实石材的纹理尚未逐块复原。

## 数据与拟合

- [温哥华市 2022 年航拍影像](https://opendata.vancouver.ca/explore/assets/orthophoto-imagery-2022/)提供平面位置。使用 7.5 厘米网格的 Main Mall 影像，在像素窗口 (1720, 2180) 至 (2410, 2850) 上为每道弧标出 4–5 个引导点，再从周围选出浅色石面像素，以稳健最小二乘法分别拟合圆心、半径和角度范围。用径向离差的中间 80% 估算石面宽度。相邻草地、阴影和混合像素都会影响拟合。四道弧的圆心各自拟合，没有强制同心。
- [大温哥华区域局 2022 年激光雷达](https://www.arcgis.com/home/item.html?id=ebadc167ec38483ab6407f55b90b3415)提供高度。读取[裁剪的原始回波](../data/mainmall/lidar.md)，滤去 7、18 类噪声。取圆弧中心线向内 0.35–1.00 米和向外 0.55–1.10 米两条带上回波高程的中位数。两侧中位数之差包含原来的自然坡度。下表的相对高差用于估计石阶抬升量。原始高程使用 CGVD28GVRD2018，未作为游戏绝对高度直接写入。
- 每道弧以沿线暗带估计可能的石缝，将过长的段细分至不超过 1.12 米以近似曲率。46 个几何段包含计算细分，不能当作实地石块数量。倒角、石色变化、草坡过渡宽度和连接缝为程序化细节。

| 自下而上 | 半径（米） | 石面宽（米） | 弧长（米） | 低侧 / 高侧回波数 | 中位高差（米） | 几何段 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 7.44 | 0.54 | 9.89 | 31 / 41 | 0.573 | 12 |
| 2 | 9.59 | 0.46 | 8.07 | 31 / 28 | 0.590 | 11 |
| 3 | 16.63 | 0.56 | 7.34 | 26 / 22 | 0.570 | 9 |
| 4 | 22.02 | 0.55 | 11.63 | 38 / 40 | 0.626 | 14 |

表中的有效数字用于重建复核。航拍与点云之间仍有定位误差，短圆弧的拟合半径对采样尤其敏感。[校园控制点检查](mainmall-alignment.md)记录了约 1 米的影像与游戏位置差异。

## 游戏内表现和碰撞

[生成数据](../src/landmarks/mallstepsdata.js)仅含 4 组圆心、半径、宽度、高差和角度切分。[场景模块](../src/landmarks/mallsteps.js)在当前画质的地形三角网生成后读取每个端点的地面高度，扣除一部分已存在的地面高差，将前缘相对地面抬升限制在 0.34 至 0.51 米。这样给行走时 0.60 米的上阶阈值留出余量。石脚延伸到局部低点以下 0.24 米，后坡在 1.03 米内接回地面，末端再埋入 0.04 米。

每段都有对应的石面和草坡碰撞平面，沿弦方向跟随地势。顶面支持行走和射线查询，使用既有步道的 RIM 标记，不在侧面推开行人和车辆。石面合入既有石材和混凝土批次。草坡复用 Main Mall 航拍着色器。新增几何共 768 个三角形，使用 92 个碰撞体。关闭 `?relief=0` 时不会注册这些几何或碰撞。

## 重建与复核

从项目根目录执行。需要 Python 3.13、NumPy、SciPy、Pillow 及已安装的 Node 项目依赖。已有 `captures/ortho/mainmall75.png`、同名 JSON 和 `captures/lidar/points.npz` 时可直接运行最后三个命令。前两项会下载较大的地理数据，详见 [Main Mall 说明](MAIN_MALL.md)。

```sh
python -B pipeline/mainmall_ortho.py --zoom 21 --step 0.075 --bounds -848 -930 -540.8 -469.2 --output captures/ortho/mainmall75.png
python -B pipeline/mainmall_lidar.py
python -B pipeline/relief_steps.py
python -B pipeline/relief_steps.py --check
node pipeline/relief_steps_check.mjs
```

[离线测试](../pipeline/relief_steps_check.mjs)分别生成四档实际地形，沿每段 9 条径向线以 4 厘米间隔查询落脚高度。每档 414 条剖面都能踩到上方可用表面。最大相邻采样高差为 0.524 米。以法线垂直分量大于 0.95、距地面超过 8 厘米的三角形重心为样本，渲染面与碰撞顶面的最大差约 7.4 毫米。关闭开关后，测试确认模块没有加入任何几何和碰撞。这些结果检验离散几何和步高，未覆盖所有玩家速度、跳跃轨迹和车辆姿态。

Contains information licensed under the [Open Government Licence – Vancouver](https://opendata.vancouver.ca/pages/licence/).

Contains information licensed under the [Open Government Licence – Metro Vancouver](https://open-data-portal-metrovancouver.hub.arcgis.com/pages/Open%20Government%20Licence).
