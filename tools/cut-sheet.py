"""마젠타 배경 한 장에 여러 물체가 있는 그림을 낱장으로 자른다 (게임이 불러오지 않음).
사용: python tools/cut-sheet.py <시트.png> 이름1 이름2 ...   (이름은 위 → 아래, 같은 줄은 왼쪽 → 오른쪽)
원본 시트는 assets/_raw/oblique/ 로 옮겨 둔다. 결과는 assets/oblique/<이름>.png"""
import sys, shutil, importlib.util
from collections import deque
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location('prep', ROOT / 'tools' / 'prep-assets.py')
prep = importlib.util.module_from_spec(spec); spec.loader.exec_module(prep)

def main(sheet, names):
    rgba = np.array(prep.key_magenta(Image.open(sheet)))
    mask = rgba[..., 3] > 60
    d = mask.copy()
    for _ in range(3):
        n = d.copy(); n[1:] |= d[:-1]; n[:-1] |= d[1:]; n[:, 1:] |= d[:, :-1]; n[:, :-1] |= d[:, 1:]; d = n
    h, w = d.shape
    lab = np.zeros((h, w), np.int32); parts = []; k = 0
    for y, x in zip(*np.nonzero(d)):
        if lab[y, x]: continue
        k += 1; q = deque([(y, x)]); lab[y, x] = k; ys = [y, y]; xs = [x, x]; size = 0
        while q:
            cy, cx = q.popleft(); size += 1
            ys = [min(ys[0], cy), max(ys[1], cy)]; xs = [min(xs[0], cx), max(xs[1], cx)]
            for ny, nx in ((cy + 1, cx), (cy - 1, cx), (cy, cx + 1), (cy, cx - 1)):
                if 0 <= ny < h and 0 <= nx < w and d[ny, nx] and not lab[ny, nx]:
                    lab[ny, nx] = k; q.append((ny, nx))
        parts.append((size, k, ys, xs))
    big = sorted(parts, reverse=True)[:len(names)]
    big.sort(key=lambda p: (p[2][0] + p[2][1]) / 2)
    rows = []
    for p in big:   # 세로 가운데가 가까운 것끼리 한 줄
        cy = (p[2][0] + p[2][1]) / 2
        if rows and cy - rows[-1][0] < 90: rows[-1][1].append(p)
        else: rows.append([cy, [p]])
    ordered = [p for _, r in rows for p in sorted(r, key=lambda p: p[3][0])]
    for name, (size, k, ys, xs) in zip(names, ordered):
        crop = rgba[ys[0]:ys[1] + 1, xs[0]:xs[1] + 1].copy()
        crop[..., 3] = np.where(lab[ys[0]:ys[1] + 1, xs[0]:xs[1] + 1] == k, crop[..., 3], 0)
        Image.fromarray(crop, 'RGBA').save(ROOT / 'assets' / 'oblique' / f'{name}.png', optimize=True)
        print(name, crop.shape[1], crop.shape[0])
    raw = ROOT / 'assets' / '_raw' / 'oblique'; raw.mkdir(parents=True, exist_ok=True)
    shutil.move(sheet, raw / 'airfield_sheet.png')

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2:])
