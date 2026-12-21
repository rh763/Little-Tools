# 待确认问题（只列真正阻碍的项）

我没有操作 nTop，以下都需要你在 nTop 里看/导出。每项标了“阻碍什么”。坐标均为 **Sole_solid_matched 的世界坐标（mm）**（即 field viewer 里的坐标）。

## Q1（最重要）final Sole 是否真连到网格/导出？
文件里 Mesh_8(2076)、Mesh_4(981)、Lattice sole mesh(1180) 的 implicit 输入未连接，final Sole(2065) 没有下游。
截图：打开 notebook，点 **Mesh_8** 和 **Lattice sole mesh**，截它们的输入面板（Implicit Body 一栏接了什么）。另外说明：**打印用的 STL 是哪个节点导出的、分辨率多少**。

## Q2 TPMS 类型（幻灯片已说明是 Gyroid 壳，仅剩 bool 含义）
截图：输入 **unit cell_TPMS**（notebook 输入 13）展开：TPMS Type、Permutation、以及那个 bool 的名字和值。

## Q3 Cell map 原点
截图：节点 **Cell Map_1 (539)** 的 Frame 输入（默认值）；并在 Field Viewer 显示 Cell Map_0(538)，告诉我晶胞网格线是否在 x=y=z=0 对齐，或随 bbox 起点。可用一个点：晶胞角点坐标。

## Q4 thickness 含义
节点 **Lattice_9 (631)**，鼠标悬停 thickness 输入的说明，或截图 nTop 文档对 TPMS 的描述。再用卡尺/截面：某处 498 = 1.0 mm 时 TPMS 片壁实际厚度是多少（截一张剖面图加标尺）。

## Q5 点图在 z 方向的值
在 **Plantar Scalar Field (1357)** 的 Field Viewer 里，取同一 (x,y) 在 z=-10 / 0 / 10 的值是否相同。以及点图外（例如 x=-10, y=100）的值。

## Q6 数值采样（用于验证公式，10–12 点）
对下表每点读取：**Plantar Scalar Field 1357**, **Plantar ramped field 1365**, **ulcer 1 (2007)**, **ver_base 475**, **field with ulcer 1708**, **final field_thickness 498**, **final field_size 911**。（nTop: Field Viewer / Probe 或 "Evaluate field at point" 块。）
我已按推导公式预测了 ver_base 与 ulcer，供你对照（若不一致，说明 remap/axis/translate 的语义理解有误）：

| # | x | y | z (mm) | 预测 ver_base | 预测 ulcer u |
|---|---|---|---|---|---|
| 1 | 40 | 110 | -16 | 74.68 | 0.0 |
| 2 | 40 | 110 | 0 | 49.87 | 0.0 |
| 3 | 40 | 110 | 16 | 35.51 | 0.0 |
| 4 | 60 | 50 | 0 | 49.55 | 0.0 |
| 5 | 42.755 | 165.264 | 0 | 49.83 | 100.0 |
| 6 | 42.755 | 165.264 | 16 | 35.46 | 100.0 |
| 7 | 42.755 | 165.264 | -16 | 74.64 | 100.0 |
| 8 | 57.755 | 165.264 | 0 | 49.59 | 60.9 |
| 9 | 65 | 165.264 | 0 | 49.47 | 24.9 |
| 10 | 30 | 200 | 10 | 39.83 | 0.0 |
| 11 | 20 | 40 | -10 | 64.48 | 0.0 |
| 12 | 70 | 30 | 5 | 43.78 | 0.0 |


另外读：**Warp Cell Map 效果**——在点 #1(底)和 #5 附近实测一个晶胞周期（mm），以建立 size 场→实际周期的映射。

## Q7 solid 与 edge 对齐 —— 已解决（Box 里两个 STL 包围盒对角线 310.64 / 310.63 mm，一致），无需再答
Sole_solid 和 Sole_shell 两个 .implicit 的原始 bbox（min/max）是否相同？截 **Sole_edge_matched (2060)** 与 **Sole_solid_matched (239)** 的 bounding box 属性。若能：把 Sole_edge_matched 导出为 STL（我无法解码 implicit）。

## Q8 默认值是否就是打印用的参数
当前保存的 thickness 0.75–2.5 / vertical 1.0 / factor 1–2 / vertical size 1.25 / ulcer (42.75,165.26) R=15 S=15 D=0 / cell 15 mm，是否是最终打印版本的参数？

## Q9 插值与平滑语义
截图：**Scalar Field_3 (145)** 的 Point Cloud Interpolation 枚举名（值 2），**Scalar Field_17 (1356)** 平滑的 Interpolation 枚举（0）与 Blending Side（0）。以及 intersect(777) 的 Blend 枚举（值 2）名称。

## 最终需要你导出（仅在能运行 nTop 时）
final Sole 的 STL（0.8 mm 预览即可），并记录 nTop 版本（文件内嵌头：5.52.2）。

## Q10（新）压力数据
resources/Pressure map/260810_B2_2_AVG30-90.csv 只有汇总统计，没有逐传感器压力值。最终要用的是 AVG30-60（存档用的，峰 264.64）还是 AVG30-90（峰 127.1）？若是后者，请重新导出含逐传感器值（Frame 行 + S_r_c 列）的 XSensor CSV，或给出转换脚本 xsensor_to_ntop.py。

## Q11（新）vertical thickness
幻灯片 TPMS 最佳结果写 vertical 厚度 0.75 mm，存档默认是 1.0 mm（Graph 预设值）。最终打印的 gyroid 用的是哪个？
