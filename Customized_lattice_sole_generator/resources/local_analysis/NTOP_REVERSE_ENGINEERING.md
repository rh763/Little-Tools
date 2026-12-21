# nTop 鞋底模型逆向分析 — `260805_customize lattice sole.ntop`

分析方式：只读解析二进制容器（未运行 nTop，未改动任何原文件，未上传任何数据）。
证据等级标记：**[F]** 文件中直接证实；**[D]** 由图结构/公式/缓存网格推导；**[V]** nTop 实际运行验证（本次**没有**）；**[?]** 尚未确认。
所有长度在文件内以米存储，下文换算为 mm。

## 0. 关键纠正（与旧 SPEC / ntop_dump_findings 不同）

1. **文件里保存了 notebook 输入的默认值**（`inp0`–`inp15` 段）。旧文档说“未保存”是错的。16 个输入的值见 §2。[F]
2. **文件内嵌了压力点图**（338 点，0–264.64），原路径 `260810_B2_2_AVG30-60.csv`。**resources/ 里的两个 CSV 都不是它**，不被 .ntop 引用。[F]
3. 文件内嵌了 `Sole_solid` / `Sole_edge` 的 `.implicit` 数据，以及缓存的匹配后鞋底网格、足部网格。已导出到 `local_analysis/reference_geometry/`。[F]
4. **`Lattice sole mesh`(1180)、`Mesh_8`(2076)、`Mesh_4`(981)、FE mesh 的 implicit 输入在文件里是未连接(-1)**，`final Sole`(2065) 没有任何下游节点引用。网格化/导出与 final Sole 的连接在保存的文件中不存在，只能由“名称+用途”推断。[F]（见 QUESTIONS Q1）
5. `Lattice_9` 的 unit cell 是 notebook 输入 13 的默认值 = `tpms_unit_cell_1(tpms_enum=0, permutation=0, bool=false)`。是 **TPMS**，不是杆状 graph cell。枚举 0 的名称与 bool 含义文件里没有文字，不能断言是 Gyroid。[F]/[?]
6. ulcer 的有效半径是 **S（support radius+）从圆心起算**，不是 R+S；R 只影响斜率分母（见 §6）。[D]
7. warp 的 Z 场用的是 **vertical thickness 场**，不是 size 场（见 §5）。[F]

节点名称/ID 与旧文档一致：final Sole=2065，Lattice sole mesh=1180，final field_thickness=498，final field_size=911，final cell map_size=632，field with ulcer=1708。（SPEC 写 `Lattice_9`=631、`lattice 2`=877 也一致。）

## A. 最终输出链

```
final Sole 2065 = boolean_union(blend_enum 0, radius 0 mm, [Sole_edge_matched 2060, lattice 2 877])
lattice 2 877   = 777 boolean_intersect(blend_enum 2, radius 0 mm, [Lattice_9 631, Sole_solid_matched 239])
Lattice_9 631   = periodic_lattice_body(unit cell = MI13 TPMS, cell map = 632, thickness = 498)
```
- 进入 final Sole 的只有 **Lattice_9（TPMS）**。其他变体 `Lattice_1`(282, 体积填充, graph cell)、`Lattice_5`(357, Delaunay)、`Lattice_7`(416, 表面网格) 不在最终链上（它们依赖 498 但无下游）。[F]
- 晶格 ∩ 鞋底实体（239）；再与 **边框 Sole_edge_matched(2060)** 并集（blend 半径 0）。无其他裁剪/布尔。FE 部分（地面 box、力、约束）与输出无关。[F]
- blend_enum 的名称（union=0，intersect=2）[?]，半径为 0 时预期无圆角 [D]。

## B. 晶胞

| 项 | 内容 | 等级 |
|---|---|---|
| unit cell | `tpms_unit_cell_1<tpms_enum,permutation_enum,bool>`，enum=0，permutation=0，bool=false | [F] |
| 类型 | TPMS（隐式曲面），非杆状 | [F] |
| 具体曲面/bool 含义 | 未存文字名 | [?] Q2 |
| 基础 cell map | `rectangular_cell_map(body = 鞋底匹配体按其 bbox 中心放大 1.2×(887), size = [15,15,15] mm, frame = 默认(instanceId 0))` | [F] |
| 原点/方向 | frame 为默认，原点位置未解析；预期 XYZ 轴对齐 | [?] Q3 |
| 变形 | `warp_cell_map(U=V=-final_field_size/1mm, W=-vertical_Field_1_thickness/1mm, 三个 bool=false)` | [F] |
| thickness 含义 | 传给 `periodic_lattice_body` 的场(498)，单位 mm。对 TPMS 是壁厚/等值面偏移还是直径需实测 | [?] Q4 |

warp：nTop 官方文档称 Warp Cell Map 的 U/V/W 是“沿各方向拉伸”场，负值收缩、正值扩大，且与最终晶胞尺寸**无简单比例关系**（文档说明）。作者用 `-(size/1mm)`，数值 −1…−3.25，作者备注“factor 越大=晶胞越小”与此一致。精确的 field→cell size 映射 [?]，必须用 nTop 采样确认。

## C. 压力映射

### C1 数据来源
- 实际被节点 145 使用的是 notebook 输入 7（内嵌点图）。[F]
- 内嵌点图：338 点，坐标 mm：x −1…74.88，y −1…222.64，z=0；值 0…264.64；其中 226 点 >0。传感器间距 7.388 mm（31 行×11 列掩码 + 1 mm/0.707 mm 零值边框点）。峰值在 (73.88, 14.776)。导出：`reference_geometry/embedded_pressure_map_x_y_z_kPa_mm.csv`。[F] 单位 kPa [?]（值上限 264.64 与归一化上限一致）。
- resources 两个 CSV（都没有被 .ntop 引用）：

| 文件 | 行数 | x | y | 间距 | 值 |
|---|---|---|---|---|---|
| greyscaleMap … 0-250 | 75440 | −40.7…40.7 (164) | −114.7…114.7 (460) | 0.499 mm | 0…245.86 |
| pressureMap … smoothed_sigma3mm | 75440 | 同上 | 同上 | 0.499 mm | 0…220.83 |

  无表头，4 列 x,y,z,value，z=0，行序 y 从大到小。坐标原点在图中心，**与内嵌点图(原点在左下)坐标系不同、数据集也不同(b2_2_40 vs AVG30-60)**。若要复现该 .ntop 的结果，应使用内嵌点图；resources CSV 只能用于验证“新数据能否跑通”。哪个是最终实体 → 内嵌点图。

### C2 管线（逐步）[F]
```
p0 = field_from_point_map(MI7, interp_enum=2)                  (145)  插值方法名未知 [?]
p1 = smoothen_field(p0, radius 5 mm, iterations 2, interp 0,
                    bbox = Sole_solid_matched.bbox, side 0)      (1356 = Plantar Scalar Field 1357)
n  = ramp(p1; in 0..264.64 -> out 0..100)                        (1358)
q  = ramp(n;  in 3..100    -> out 0..100)                        (1754 = Plantar ramped field 1365)
u  = ulcer field (§6)                                            (1369 = ulcer 1 2007)
fwu = ramp(q - u; 0..100 -> 0..100)                              (1470 -> 1952 -> field with ulcer 1708)
```
ramp 为线性（continuity enum 0 = C0），官方文档称输出被 clamp；越界行为 [D]，需 nTop 一点验证。域外处理：点图外的插值/外推方式未知，因此作者在数据边缘加零值边框 [?]。平滑核形状 [?]。
**重要：压力场是 2D (z=0) 的，通过 field_from_point_map 在 XYZ 上定义；z 方向取值=z=0 平面值是否成立 [?]**（点图 z 全为 0，插值是 3D 还是投影需确认，Q5）。

### C3 公式
```
n = clamp(100*p/264.64, 0, 100)
q = clamp(100*(n-3)/97, 0, 100)          # 即 p < 7.94 kPa 时 q = 0
fwu = clamp(q - u, 0, 100)
thickness_xy [mm] = smooth5mm_1iter( 0.75 + 1.75 * fwu/100 )     (节点 286 -> 312)
thickness     [mm] = thickness_xy + v_t                          (498)
size_factor        = 1 + 1 * fwu/100
final_field_size [mm] = size_factor*1mm + v_s                     (911, 无额外平滑)
warp U=V = -final_field_size/1mm
```
**高压力 → 更厚（0.75→2.5 mm）；size 场增大（1→2 mm，+垂直项）；经 warp 负值放大 → 晶胞变小（作者备注一致）。** 方向 [D]，量值映射 [?]。

示例（z=0，无 ulcer，无 5 mm 平滑，仅公式计算值，非 nTop 实测）：

| p (kPa) | n | q | thickness mm | size 场 mm |
|---|---|---|---|---|
| 0–7.9 | 0–3 | 0 | 1.462 | 1.891 |
| 50 | 18.9 | 16.4 | 1.749 | 2.054 |
| 100 | 37.8 | 35.9 | 2.090 | 2.249 |
| 200 | 75.6 | 74.8 | 2.772 | 2.639 |
| 264.64 | 100 | 100 | 3.212 | 2.891 |

(1.462 = 0.75 + v_t(z=0)=0.712；其中垂直项见 §D。)

## D. 垂直渐变 [F 图结构 / D 数值]

```
ver_base(x,y,z) = ( ramp( A ; 0..70 mm -> 0..10 ) )^2           (452, 475)
   A = 距离(点 q, 轴线 L)，L = 过 Sole_solid_matched bbox 中心、方向 +Y 的轴 (1800)
   q = (x/100, y/100, z - 30 mm)    # remap 表达式 x/100, y/100, z (1830,1831,1821) + translate +30 mm in z (1841)
```
即 `ver_base = clamp( sqrt((x/100 - cx)^2 + (z - 30 - cz)^2) / 7 mm, 0, 10 )^2`，cx≈39.69 mm, cz≈0。因 x/100 ≈ 0，A 主要由 cx≈39.7 与 z 决定，所以 ver_base 实质是 z 的单调函数（z 越低越大），值域约 35–75，范围 0–100。
**该式依赖三个 nTop 语义**：Axis 作为场=到轴线距离、remap(F;X,Y,Z)=F(X(p),Y(p),Z(p))、translate(field,v)(p)=F(p−v)。**均 [D]，未验证**（Q6 要求采样 ver_base）。作者“x/100”这个写法很可能是为了让 A 近似只随 z 变化。

| z (mm) | ver_base | v_t = ramp(0..70→0..1 mm) | v_s = ramp(0..70→0..1.25 mm) |
|---|---|---|---|
| −16 (底) | 74.7 | 1.000 | 1.250 |
| 0 | 49.9 | 0.712 | 0.891 |
| +16 (顶) | 35.5 | 0.507 | 0.634 |

顺序：垂直项与压力项**相加**（thickness: 498 = 480 + 312；size: 908 = 909 + 957），先各自 ramp，再相加。垂直项不被 5 mm 平滑。[F]
ulcer 也用 ver_base（§6）。

## E. Ulcer / offloading

```
cylinder (1523): 端点 = ulcer_pos + (0,0,+100 mm) 与 ulcer_pos + (0,0,-100 mm), 半径 R = 15 mm
   ulcer_pos = (42.755, 165.264, 0) mm  (鞋底匹配后坐标系，同压力图坐标)   -> 竖直轴，200 mm 长，贯穿鞋底
sd   = cylinder 的有符号距离 (内部<0) ≈ ρ - R, ρ = 到竖轴的水平距离      [D 语义]
t1   = ramp(ver_base; 0..100 -> -30..1)            (1510)
t2   = ramp(t1; -30..0 -> -25..D)    D = softness depth = 0   (1882, 1511)
v_u  = t2 * 1 mm                                    (1501)  -> 当前参数下 v_u 约 -16.2 mm(顶) ~ -5.7 mm(底)
u    = ramp( sd + v_u ; in -20 mm .. (S - R) -> out 100..0 )   (1566, 1369)
     = clamp( 100*(S - ρ - v_u)/(S - R + 20 mm), 0, 100 )
fwu  = clamp(q - u, 0, 100)
```
- 贯穿整个鞋底高度；作用半径在顶部更大（v_u 更负），底部更小。当前参数下 u=0 的半径：顶约 31 mm，z=0 约 25 mm，底约 21 mm；u=100 的区域：顶 ρ≲11。（z=−16/0/16 的 u(ρ) 剖面见 resolved 计算，ρ=0,5,10,15,20,25,30: z=16 → 100,100,100,79.5,54.6,29.7,4.8）。
- 对最终量的影响：fwu 被减小 → thickness 向 0.75 mm 靠拢、size 因子→1（cells 更大）。q 可能小于 u，被 clamp 到 0。
- “R” 的角色：只出现在分母 (S−R+20mm) 与 sd 偏移里，**不是实际硬孔**（并无布尔挖孔）。名称 "hole radius" 容易误解。[D]
- 单位：sd 与 ramp 端点均为 m，等价于 mm 公式。

## F. 参考几何

| 项 | 来源 | 状态 |
|---|---|---|
| Sole_solid | `…/Sole Model/260805_Sole.implicit`，**内嵌 implicit 数据**(inp14:102) | 内嵌；导出为 STL：未直接解码 implicit，用缓存网格代替 |
| Sole_edge | `…/260805_Sole shell.implicit`，内嵌(inp15:103) | 内嵌；**无缓存网格，未导出** |
| 足部 | `…/reference files/bare foot example.obj`（路径在 Box，已不可用），缓存网格内嵌(main:1105)，仅用于 FE 边界/示意，**不参与最终 Sole** | 已导出 |
| 匹配后鞋底网格 | main:399 (Mesh_2 = implicit_to_mesh(239, 0.5/0.4 mm)) | 已导出，闭合、体积 413 844 mm³ |
| 5 mm 重网格 | main:407 | 已导出 |

导出文件（`local_analysis/reference_geometry/`，STL，单位 mm）：
`sole_solid_matched_mesh_main399_0p5mm.stl`（105.5×258.8×32.3 mm，x −13.0…92.4，y −20.0…238.8，z ±16.1），`sole_remeshed_main407_5mm.stl`，`foot_main1105_bare_foot_example_as_imported.stl`（OBJ 数值按 mm 导入，实际 ~cm 尺度，仅为参考）。均 0 异常边（每条边正好 2 个面），缓存网格格式由本次解析（四边形/三角形）。

**鞋底配准变换（顺序）[F]**，p = 压力点图 bbox 中心 = (36.94, 110.82, 0) mm：
1. translate(−自身 bbox 中心)（solid 链 200/201，edge 链 2047/2048，相同）
2. mirror 过原点、法线 +X (219)
3. scale r，about p；r = |diag(pressure map bbox)| / |diag(sole bbox)|（223；边框用自己的 bbox 比 2053）
4. scale 1.2 (Match scale factor)，about p
5. translate [40, 100, 0] mm (Match Move)
6. rotate +5° about +Z through p (Match Rotate Angle)

用缓存匹配网格反推：反旋转后包围盒对角线 283.0 mm ≈ 1.2×|diag map|=283.4（0.13%）；平移与旋转次序一致（Match 后 S≈0.912，即 r≈0.76）。[D]，可视为强一致性。
边框不是由偏移/布尔生成，而是**独立的内嵌 implicit 模型**，经过同样变换。solid 与 edge 各自用自己的 bbox 对角线计算缩放比，二者是否严格对齐取决于两者 bbox 是否一致 [?] Q7。
足部模型经另一链变换 (scale 1.3, rotate 15°, translate [0.332,0.975,0.08] m …)，**不参与最终输出**。

## G. 网格输出

| 节点 | 实体 | 参数 |
|---|---|---|
| Mesh_8 (2076) → export 2078, 单位 mm | **推测**为 final Sole | resolution 0.8 mm / 0.8 mm（预览）, bool false/true |
| Mesh_4 (981) → export 988 | 推测为 final Sole | 0.1 mm / 0.1 mm（最终） |
| Mesh_6 (1079) = “Lattice sole mesh” 1180 | 用于 FE | 0.3 / 0.3 mm |
| Mesh_2 (399) | Sole_solid_matched | 0.5 / 0.4 mm |

三个“最终”网格节点的 implicit 输入均未连接，所以“对应哪个实体”只能推测。简化/修复参数（两个 bool）含义未解析 [?]。可打印性：**节点分析不能验证**。最小壁厚下限 0.75 mm（thickness_min），最小 cell 约 1–3 mm 尺度的 size 场（经 warp 后的实际 cell 尺寸未知）。

## H. 验证（未执行）
未运行 nTop，没有 STL/采样 CSV。请见 QUESTIONS_FOR_USER.md 的采样清单。

## I. 补充（来自幻灯片/报告/Box）
见 `WORKFLOW_AND_PARAMETER_INTENT.md`。要点：TPMS=Gyroid 壳；原始鞋底 STL 在 Box（对角线 310.64 mm，印证配准公式，solid/edge 包围盒一致）；新 CSV `AVG30-90` 只有汇总行；存档 vertical thickness 1.0 与幻灯片 TPMS 预设 0.75 不一致。

## 附：交付文件
- `node_graph.json`：327 个节点 + 连接 + 叶子 + 16 个 notebook 输入的默认值
- `resolved_parameters.json`：参数与确认状态
- `reference_geometry/`：内嵌点图 CSV、三个 STL
