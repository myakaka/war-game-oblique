# 소형 전장 그림 프롬프트

코드 블록 전체를 이미지 생성 AI에 넣는다.
**`2-oblique/assets/oblique/cover_wreck_ew.png` 를 참고 이미지로 첨부한다** (각도·화풍 맞추기).
저장 위치: `2-oblique/assets/oblique/`, 파일 이름은 제목 그대로. 배경 제거는 하지 않아도 된다.

## 1. wire_ew.png (필수)

```
Single game asset for a top-down strategy game with an oblique camera.
Camera: orthographic projection (no perspective convergence), tilted 37 degrees above the horizon,
looking straight north (no sideways rotation, not isometric diagonal).
Lighting: soft overcast daylight from the upper left, gentle shading, no hard black shadows.
Style: photorealistic, muted desaturated colors, matching aerial reconnaissance photography of Ukraine 2022.
Subject: a short section of battlefield barbed wire obstacle: loose concertina coils of rusty barbed wire strung between four leaning wooden stakes, knee to waist high.
The section runs left to right, perfectly horizontal, about three times wider than tall. Wire strands are thick enough to stay readable when the image is shrunk to 100 pixels wide.
Background: perfectly flat solid magenta #FF00FF, filling everything around the object and visible through the gaps in the wire.
No ground plane, no grass or dirt base, no cast shadow.
Do not include: people, vehicles, flags, text, logos, border, watermark.
The whole object is visible, centered, with a small margin. Sharp edges. Square image, 1024x1024.
Same camera, scale and rendering style as the attached reference image.
```
