# 호스토멜 맵 그림 프롬프트

코드 블록 하나가 그림 한 장이다. 블록 안의 글을 통째로 이미지 생성 AI에 넣는다.
저장 위치: `2-oblique/assets/oblique/` (시트는 자르지 말고 그대로).

## 1. tex_concrete.png (필수: 활주로·계류장 바닥)

```
Create a seamless tileable texture, square 1024x1024.
Subject: old airfield concrete surface, seen straight from directly above (90 degrees, no perspective).
Large weathered concrete slabs with thin dark expansion joints in a regular 4 by 4 square grid, hairline cracks,
patched repairs, oil stains, faded dirt, small tufts of dry grass in a few joints.
Style: photorealistic aerial photography, muted desaturated grey with a slight warm tone, Ukraine 2022.
Lighting: flat even overcast light, no shadows.
Do not include: objects, vehicles, painted markings, text, vignette, border, watermark.
The left and right edges, and the top and bottom edges, must repeat perfectly.
```

## 2. decal_sheet.png (추천: 바닥 전투 흔적)

```
Create a sprite sheet, landscape 2048x1024.
8 flat ground damage decals, each seen straight from directly above, arranged in a 4 by 2 grid with wide empty space between them.
Background: perfectly flat solid magenta #FF00FF filling everything around each decal.
Row 1: shell impact hole in cracked concrete; larger bomb crater with broken concrete slabs; black scorch mark; long black skid marks.
Row 2: scattered small metal debris; dark spilled fuel stain; broken concrete chips; burnt grass patch.
Style: photorealistic, muted desaturated colors, flat even light.
Do not include: drop shadows, text, labels, grid lines, border, watermark.
```

## 3. deco_sheet.png (추천: 공항 소품)

```
Create a sprite sheet, landscape 2048x1024.
8 small airfield objects for a strategy game, arranged in a 4 by 2 grid with wide empty space between them.
Camera: orthographic projection (no perspective), tilted 37 degrees above the horizon, looking straight north (not isometric diagonal).
Row 1: thin wire perimeter fence section running west to east; the same fence running north to south; orange and white windsock on a thin pole; rotating radar antenna on a small mast.
Row 2: row of floodlight poles; wooden utility pole with cut wires; airfield approach light bar; small guard booth with a raised barrier.
Background: perfectly flat solid magenta #FF00FF filling everything around each object.
Lighting: soft overcast daylight from the upper left.
Style: photorealistic, muted desaturated colors, Ukraine 2022.
Do not include: ground base, cast shadows, text, logos, grid lines, border, watermark.
```

## 4. tex_dirt.png (선택: 흙길)

```
Create a seamless tileable texture, square 1024x1024.
Subject: compacted brown dirt road soil seen straight from directly above, small stones, dried mud, faint tyre prints.
Style: photorealistic aerial photography, muted desaturated colors.
Lighting: flat even light, no shadows.
Do not include: grass patches, objects, text, vignette, border, watermark.
The left and right edges, and the top and bottom edges, must repeat perfectly.
```
