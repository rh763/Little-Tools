# nTop 工作流想做什么、想控制哪些参数（设计意图说明，给实现在线工具的 AI）

来源：Figma 幻灯片 "Shoe Update"（116 页，作者 Lucius Hu）、Coding for Design II 期末报告 PDF（2026-05-22）、Box 里的 Thesis 文件夹、以及此前对 `.ntop` 的解析。
等级：**[S]** 来自作者幻灯片/报告原文；**[F]/[D]/[?]** 同 NTOP_REVERSE_ENGINEERING.md。

## 1. 项目目标 [S]
硕士论文 "Customized TPU Lattice-based Shoe Sole Design"：把**个人足底压力图 + 鞋底/足部几何**自动转成**按压力分级（功能梯度）的晶格鞋底**，SLS（Formlabs Fuse 1）打印 TPU 90A。
目标人群：糖尿病足（溃疡 offloading，主案例）、扁平足/足弓支撑、日常舒适/老人、跑者。
基础鞋款：ASICS Actibreeze 凉鞋，可拆中底/鞋垫；只做 insole+midsole，保留外壳。
创新点：现有产品要么只按人群平均压力分级（New Balance）、要么只定制外形（Zellerfeld）、要么单一几何（Adidas 4DFWD）；本工作是**用每个用户自己的压力图做刚度/密度分级**，且有溃疡局部软化。

## 2. 工作流（作者的 10 步，对应 nTop 分区）[S]
nTop 脚本分 4 部分：
- **P1 输入与控制参数**：外部文件（实体鞋底、鞋底边框、2D 压力点云 CSV、溃疡位置/模型）；Inputs 1 晶胞尺寸范围；Inputs 2 支柱/壳厚范围；Inputs 3 溃疡位置、尺寸、软化深度。
- **P2 几何准备与配准**：鞋底/边框/足部模型转格式、缩放旋转平移，与压力图对齐；建溃疡圆柱（垂直于足底）。
- **P3 构建场**：垂直（顶-底）渐变场 + 平面（水平）压力场 + 溃疡场 → `final field_thickness`、`final field_size`、warped cell map。
- **P4 生成晶格**：Lattice from Cell Map（unit cell + warped cell map + thickness field）→ 与实体鞋底 Boolean Intersect → 与边框 Boolean Union → Mesh from Implicit → 导出 STL/OBJ（FEA 另导 STEP）。

报告原文步骤要点：
1. 读压力图、导入预建实体鞋底（Rhino/GH）、边框、足部扫描。
2. 旋转缩放对齐；按实际/假定溃疡位置建垂直圆柱做标记。
3. 压力点云 → 标量场，Ramp 到设定区间；建垂直渐变场（顶小、底大）。
4. 溃疡场：圆柱场 → Ramp → 乘垂直场，形成**自足底表面向深处影响递增**的负场（"降低接近表面的刚度，同时保留深层承载，避免表面直接受压"）；最大值定义为峰值压力的百分比；可调半径、梯度轮廓、深度。
5. support map = 压力场 − 溃疡场，再 Ramp 到 thickness_min..max → 控制 (1) 晶胞大小 (2) 支柱/壳厚。
6. 用 support map 对均匀矩形 cell map 做 **Warp Cell Map**，得到梯度 cell map。
7. 晶格 ∩ 实体鞋底；8. ∪ 实体边框（加强边缘；strut 晶格裁切后有悬空杆，边框兜底；同时保证与 ASICS 外壳配合）；9. 转网格（**成功分辨率约 0.3 mm**）导出；10. SLS 打印。
局限（作者自述）：无 FEA/力学测试验证；无真实患者；边界处 strut 晶格不完整 → **最终选 TPMS gyroid**，原因一半是几何鲁棒性。

## 3. 作者想控制的参数（notebook inputs）[S]+[F]
| 输入 | 存档默认值 | 作者意图 |
|---|---|---|
| Cell Size | 15×15×15 mm | 基础晶胞大小（两个最佳结果都用 15 mm） |
| thickness_min / max | 0.75 / 2.5 mm | TPMS 壳厚范围（低压→薄，高压→厚）；strut 类 1.25~3.5 mm |
| Vertical thick gradient | 1.0 mm | 垂直方向额外加厚（底部厚、顶部薄） |
| Cell Size factor_min / max | 1 / 2 | 晶胞尺寸因子；**因子越大 = 晶胞越小 = 底部/高压**；因子小 = 晶胞大 = 顶部/低压 |
| vertical size gradient | 1.25 mm | 垂直方向额外 size 因子（幻灯片写 "vertical 1.25x"） |
| pressure map | 点云 CSV | 2D 足底压力点云（x,y,z=0,kPa） |
| Ulcer 1 position | (42.75,165.26,0) mm | 只改 x,y 或拖动；多个溃疡需复制 position 模块 |
| Ulcer hole Radius | 15 mm | 溃疡半径 |
| ulcer support radius + | 15 mm | 作者备注：范围 0–15（>15 不报错但怪），值越大溃疡周围过渡边越大 |
| ulcer softness depth | 0 | 范围 −20~20，值越小深度梯度越轻 |
| unit cell_strut / TPMS | graph(diamond 类) / TPMS enum 0 | 两种晶胞二选一（最终用 TPMS gyroid 壳） |
| Sole_solid / Sole_edge | .implicit | 实体鞋底 / 边框 |

**两个“最佳结果”预设 [S]（幻灯片 27）**：
- TPMS Gyroid：base 15 mm，壳厚 0.75~2.5 mm（vertical **0.75 mm**），size 因子 1~2×（vertical 1.25×）。
- Graph Diamond：base 15 mm，厚 1.25~3.5 mm（vertical 1 mm），size 因子 1~3×（vertical 1×）。
⚠ 存档里 `Vertical thick gradient`=1.0 mm、factor 1~2、vertical size 1.25：除 vertical thick 外与 TPMS 预设一致；**vertical thick 存档 1.0 ≠ 幻灯片 TPMS 的 0.75**（1.0 是 Graph 预设值）。实现时应问作者哪个是最终打印版本；我倾向提供两个预设，默认 0.75/1.25。

作者在 P3 页的示意 [S]：压力场 Ramp 到 0–250（kPa 量级：峰值 230/150/20/0/190 kPa 的示意点）、溃疡场 Ramp 到 −250~0（早期设计；存档 nTop 实际用的是 0–100 无量纲尺度：0..264.64→0..100，再 3..100→0..100，溃疡也是 0..100，相减后再 Ramp）。Field 3 = Field 1 − Field 2。

## 4. 对解析结果的印证与修正
- **晶胞 = TPMS Gyroid 壳（sheet）[S]**：解决 QUESTIONS Q2 的大半（enum 0 与幻灯片 "TPMS Gyroid" 一致，仍建议确认 bool）。thickness = 壳厚 [S]（"Shell thickness"），Q4 基本解决，但“壳厚是否为总厚度（两侧）”仍需实测一块 0.75 mm 样片（你有 260601 gyroid sheet 0.5–1.0 mm 厚度系列 STL）。
- 报告写“垂直场 **乘** 压力场”，但存档 nTop 图里是**相加**（thickness、size 都是 add；溃疡里垂直项是加到 sd 上）。以存档图为准；报告是文字简化。
- 报告：“垂直场顶小底大” 与我推导的 ver_base（底 75 → 顶 35）一致。[D]
- **Q7 已解决**：Box 里原始 `260805_Sole.stl`（116.7×285.7×35.4 mm，对角线 310.64 mm）与 `260805_Sole Shell.stl`（对角线 310.63 mm）包围盒几乎相同，二者缩放比差 2e-5，配准一致。并且 310.64 mm 与我从缓存匹配网格反推的原始对角线（≈310.4）吻合，**证实配准公式**。
- 鞋底 z 方向原始 0..35.4 mm（匹配后 ±16.1 mm，缩放 0.912）。

## 5. 压力数据现状（重要）
| 文件 | 内容 | 用途 |
|---|---|---|
| .ntop 内嵌点图 | 338 点，原路径 `260810_B2_2_AVG30-60.csv`，值 0–264.64 | 存档实际使用的压力 |
| Box `…/reference files/260810_B2_2_AVG30-60.csv` | XSensor 原始导出（带 BOM/表头的逐传感器导出，非 4 列 CSV）；内嵌点图应由它转换而来 | 数据源 |
| resources/Pressure map/`260810_B2_2_AVG30-90.csv`（新） | XSensor 导出，**只有汇总行**：Right 脚，31×11，avg 37.21 kPa，peak **127.1** kPa，contact 122.8 cm²，load 456.96 N，另有前/中/后足三区统计（前足 peak 75.57、中足 39.03、后足 127.1）。**表头有 550 列但数据行只有 53 个字段，没有逐传感器压力值**，不能直接生成压力场 | 仅作元数据/验证 |
| resources/ `260805_b2_2_40_right_*` 两个 CSV | 另一份 40 帧数据，0.5 mm 稠密网格，已平滑/灰度 0–250 | 备用测试数据 |
所以：AVG30-60（峰 264.64）与 AVG30-90（峰 127.1）是**同一受试者（B2_2）不同平均时间窗**的两份数据，数值差别大。**需向作者确认：AVG30-90 是否是想换成的新数据？** 若是，需要带逐传感器值的完整导出（Q10）。
传感器：XSensor HX210.11.31.M7L-DFM-RF，右足，31 行×11 列，间距 7.388 mm，压力单位 kPa，阈值 6.89 kPa。参考临床数值（幻灯片）：典型峰值 200–300 kPa，足跟 ~264，糖尿病足 ≤200，跑步 ≤500–600。

## 6. 给实现者的要点
1. 引擎核心 = 隐式场：2D 压力场(+5 mm 平滑) → 归一/重映射 → 减溃疡场 → 钳位 → 线性映射到 thickness 与 size 因子 → 加垂直项 → Warp 晶胞（因子越大晶胞越小）→ gyroid 壳（厚度场）∩ 实体 ∪ 边框 → 0.3 mm 网格。
2. 所有可调参数应暴露为 §3 表中的输入，并提供 TPMS Gyroid / Graph Diamond 两个预设。
3. 溃疡的“降低表面刚度、保留深层”靠垂直项实现（顶部作用半径大于底部）——这是设计意图，不要简化成通孔。
4. 报告说明未做 FEA/力学验证：在线工具不要宣称力学最优，只能说“按压力梯度分级”。
5. 参考文件路径（本机）：`C:\Users\labadmin\Box\RA WORK\Thesis\Process Files\Sole Model\260805_Sole.stl / Sole Shell.stl / *.implicit`；`…\reference files\260810_B2_2_AVG30-60.csv`、`Warp Cell Map Example.ntop`、`Field-Driven Shoe Example.ntop`；打印测试系列 `…\3D Print\260601 gyroid sheet …0.5–1.0mm thickness.stl`（可用于“thickness 含义”实测）。
