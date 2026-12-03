# 사선 뷰 에셋 1차: 건물 6 · 나무 5 · 보병 4

목적: 지도가 같은 그림의 반복으로 보이지 않게 종류별로 여러 장을 만든다.

## 쓰는 순서
1. 프롬프트 = **공통 블록 + 항목 본문 + 표의 Variation 한 줄**. 한 번에 한 장씩 만든다 (여러 개를 한 그림에 넣지 않음).
2. **`building_a` 를 먼저** 만들어 각도와 화풍을 확정한다. 이후 모든 생성에 이 그림을 참고 이미지로 첨부한다.
3. 보병은 `assets/units/hostomel/infantry_s1.png` 도 첨부한다 (군복·장비 맞추기).
4. 아래 파일 이름으로 `assets/oblique/` 에 저장한다. 배경 제거는 하지 않아도 된다. 일부만 만들어도 연결할 수 있다.

| 종류 | 장수 | 게임에서 크기 (칸 너비 = 1) |
|---|---|---|
| 건물 | 6 | 너비 1.0, 높이 약 0.8~1.2 |
| 나무 | 5 | 너비 0.35~0.6, 높이 0.4~0.9 (숲 한 칸에 3~5개를 섞어 배치) |
| 보병 | 4 | 너비 약 0.35, 높이 약 0.7 (분대 3명을 서로 다른 자세로) |

## 공통 블록 (세 항목 모두 앞에 붙임)
```
Single game asset for a top-down strategy game with an oblique camera.
Camera: orthographic projection (no perspective convergence), tilted 37 degrees above the horizon,
looking straight north (no sideways rotation, not isometric diagonal).
A square on the ground appears as a rectangle: full width, 60% height.
Lighting: soft overcast daylight from the upper left, gentle shading, no hard black shadows.
Style: photorealistic, muted desaturated colors, matching aerial reconnaissance photography of Ukraine 2022.
Background: perfectly flat solid magenta #FF00FF, filling everything around the object.
No ground plane, no grass or dirt base, no cast shadow, no text, no border, no watermark.
The whole object is visible, centered, with a small margin. Sharp edges. Square image, 1024x1024.
```

## 건물

```
Subject: one small building from a town near an airfield in Ukraine, roughly square footprint.
The front (south) wall faces the viewer and is perfectly horizontal, parallel to the image bottom edge.
Visible: front wall and the full roof from above. Side walls are NOT visible.
Same camera, scale and lighting as the attached reference building.
```
| 파일 | `Variation:` 뒤에 붙일 줄 |
|---|---|
| `building_a.png` | `Variation: two-storey Soviet-era house, weathered cream plaster, grey corrugated metal roof, intact.` |
| `building_b.png` | `Variation: single-storey brick cottage with a red-brown gabled roof and a chimney, intact.` |
| `building_c.png` | `Variation: three-storey grey prefabricated apartment block, flat tar roof with vents, intact.` |
| `building_d.png` | `Variation: low industrial warehouse, rusty corrugated metal roof, large sliding door.` |
| `building_e.png` | `Variation: war-damaged house, roof partly collapsed, broken windows, soot marks.` |
| `building_f.png` | `Variation: ruined building shell, only broken walls standing, rubble inside the footprint.` |

## 나무

```
Subject: one single tree or shrub in summer foliage, dark muted green, trunk or base at the bottom,
crown seen slightly from above. Same camera and lighting as the attached reference.
```
| 파일 | `Variation:` 뒤에 붙일 줄 |
|---|---|
| `tree_a.png` | `Variation: tall narrow poplar.` |
| `tree_b.png` | `Variation: white-trunk birch with a light, open crown.` |
| `tree_c.png` | `Variation: broad round oak with a dense crown.` |
| `tree_d.png` | `Variation: dark conical pine.` |
| `tree_e.png` | `Variation: low wide bush, no visible trunk.` |

## 보병

```
Subject: one single modern infantry soldier, full body, seen from behind and above, facing away from
the viewer (north). Feet at the bottom of the image. Same uniform, helmet and backpack as the attached
soldier reference, but drawn from the oblique camera described above, not straight from above.
```
| 파일 | `Variation:` 뒤에 붙일 줄 |
|---|---|
| `infantry_a.png` | `Variation: standing, rifle raised and aiming forward.` |
| `infantry_b.png` | `Variation: kneeling on one knee, aiming.` |
| `infantry_c.png` | `Variation: crouched walking forward, rifle held low.` |
| `infantry_d.png` | `Variation: standing and looking slightly to the right, rifle across the chest, radio antenna on the backpack.` |

## 받았을 때 확인할 것
- 건물 앞벽의 아래선이 **수평**인가 (비스듬하면 아이소메트릭 각도라 격자에 안 맞음). 옆벽이 거의 안 보이는가.
- 배경이 한 가지 마젠타이고 바닥·그림자가 없는가.
- 모든 그림의 빛 방향, 내려다보는 각도, 색감이 같아 보이는가. 보병 4장의 군복이 같은가.

## 그림이 준비된 뒤 (Claude 작업)
`python tools/prep-assets.py assets/oblique/<파일>.png ...` 로 배경을 지우고(원본은 `assets/_raw/oblique/` 보관),
호스토멜 사선 뷰에 올린다. 칸 좌표로 종류를 고정해 섞어 놓아(판마다 같은 모습) 스크린샷으로 비교한다.
러시아군 보병은 이번 4장의 화풍이 확정된 뒤 따로 만든다 (진영 구분 필요).
화면 장식만 바꾸며 규칙·좌표 판정은 바꾸지 않는다.
