# 사선 뷰 에셋 2차: 호스토멜 공항 시설

## 쓰는 순서
1. 프롬프트 = **공통 블록 + 항목 프롬프트**. 한 번에 한 장씩.
2. `assets/oblique/building_a.png` 를 참고 이미지로 첨부한다 (각도·화풍 맞추기).
3. `assets/oblique/` 에 저장한다. 파일 이름은 한글이어도 된다. 배경 제거는 하지 않아도 된다.

## 공통 블록
```
Single game asset for a top-down strategy game with an oblique camera.
Camera: orthographic projection (no perspective convergence), tilted 37 degrees above the horizon,
looking straight north (no sideways rotation, not isometric diagonal).
A square on the ground appears as a rectangle: full width, 60% height.
Lighting: soft overcast daylight from the upper left, gentle shading, no hard black shadows.
Style: photorealistic, muted desaturated colors, matching aerial reconnaissance photography of Ukraine 2022.
Background: perfectly flat solid magenta #FF00FF, filling everything around the object.
No ground plane, no grass or dirt base, no cast shadow, no text, no logos, no markings, no border, no watermark.
The whole object is visible, centered, with a small margin. Sharp edges. Square image, 1024x1024.
Same camera, scale and lighting as the attached reference building.
```

## 먼저 필요한 것 (4장)

| 파일 | 게임 크기 (칸 너비) | 항목 프롬프트 |
|---|---|---|
| `hangar_arch.png` | 2.0 | `Subject: large aircraft hangar with an arched ribbed grey metal roof. The wide front with closed sliding doors faces the viewer and its bottom edge is perfectly horizontal. Side walls are not visible.` |
| `hangar_damaged.png` | 2.0 | `Subject: the same arched aircraft hangar, war-damaged: holes torn in the roof, exposed ribs, soot marks, one door fallen.` |
| `barracks_long.png` | 1.8 | `Subject: long low two-storey military barracks, pale plaster walls, grey roof, a regular row of windows. The long front faces the viewer, perfectly horizontal.` |
| `plane_wreck.png` | 1.8 | `Subject: burnt-out wreck of a large four-engine high-wing cargo aircraft lying on its belly, broken fuselage, one wing collapsed, seen from above at the same camera angle, nose pointing left.` |

## 있으면 좋은 것 (3장)

| 파일 | 게임 크기 | 항목 프롬프트 |
|---|---|---|
| `control_tower.png` | 0.8 | `Subject: small Soviet-era airfield control tower, concrete shaft with a glazed octagonal cab on top.` |
| `fuel_tanks.png` | 1.0 | `Subject: group of three white cylindrical fuel storage tanks, weathered and slightly rusty.` |
| `plane_parked.png` | 1.8 | `Subject: intact large four-engine high-wing cargo aircraft, plain white-grey, parked, seen from above at the same camera angle, nose pointing left.` |

## 엄폐물
공통 블록은 같다. 단 **바닥 규칙을 바꾼다**: `No ground plane` 문장 뒤에 `Keep only the soil or debris that belongs to the object itself, with an irregular edge.` 를 붙인다.
공통으로 덧붙일 말: `Low field fortification, knee to waist high, so that a soldier behind it stays visible.`

방향: `_ns` = 남북으로 길게 놓임(동·서쪽을 막음, 서쪽은 좌우 반전으로 씀), `_ew` = 동서로 길게 놓임(남·북쪽을 막음).
`_ns` 는 화면에서 세로로 긴 모양, `_ew` 는 가로로 긴 모양이어야 한다.

| 파일 | 게임 크기 (칸 너비) | 항목 프롬프트 |
|---|---|---|
| `cover_sandbag_ns.png` | 길이 1칸 | `Subject: a short sandbag wall running straight from north to south (from the top of the image to the bottom), seen from the oblique camera.` |
| `cover_sandbag_ew.png` | 너비 1칸 | `Subject: a short sandbag wall running straight from west to east (horizontal in the image).` |
| `cover_wall_ns.png` | 길이 1칸 | `Subject: a broken low concrete and brick wall running straight from north to south (from the top of the image to the bottom).` |
| `cover_wall_ew.png` | 너비 1칸 | `Subject: a broken low concrete and brick wall running straight from west to east (horizontal in the image).` |
| `cover_wreck_ns.png` | 길이 1칸 | `Subject: a burnt-out military truck wreck, its long axis running north to south (front toward the top of the image).` |
| `cover_wreck_ew.png` | 너비 1칸 | `Subject: a burnt-out military truck wreck, its long axis running west to east, side view from the oblique camera.` |
| `cover_rock.png` | 0.8 | `Subject: a cluster of broken concrete blocks and large rocks.` |
| `cover_crater.png` | 0.9 | `Subject: one shell crater with a raised rim of dark thrown soil.` |
| `cover_rubble.png` | 0.9 | `Subject: a low pile of building rubble, bricks, timber and metal sheets.` |
| `cover_bush.png` | 0.9 | `Subject: a patch of dense low bushes and tall grass.` |

지금 호스토멜은 동·서향(`_ns`: 모래주머니·담장·바위 대용·부서진 차)과 북향 모래주머니 1칸(`cover_sandbag_ew`)이 있다. `_ns` 3장과 `cover_sandbag_ew` 가 먼저다.
