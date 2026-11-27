# 고도 이미지(4096x2048, 위경도 등장방형)를 1도 간격 격자 값으로 바꾸는 스크립트
# 결과: elevation.js (위도 90 ~ -90, 경도 -180 ~ 180, 181 x 361개)
# 사용 원본: github.com/turban/webgl-earth 의 images/elev_bump_4k.jpg, images/water_4k.png
from PIL import Image
import numpy as np

elev = np.array(Image.open("elev_bump_4k.jpg").convert("L")).astype(float)
water = np.array(Image.open("water_4k.png").convert("L")).astype(float)
H, W = elev.shape

rows = []
for lat in range(90, -91, -1):
    row = []
    for lon in range(-180, 181):
        # 해당 위경도 주변 1도 칸의 픽셀 평균
        y = int((90 - lat) / 180 * (H - 1))
        x = int((lon + 180) / 360 * W) % W
        y0, y1 = max(y - 5, 0), min(y + 6, H)
        xs = [(x + k) % W for k in range(-5, 6)]
        h = elev[y0:y1][:, xs].mean()
        sea = water[y0:y1][:, xs].mean() > 128
        row.append(0 if sea else max(1, int(round(h))))
    rows.append(row)

with open("../elevation.js", "w") as f:
    f.write("// 1도 간격 고도값 (0 = 바다, 1~255 = 육지 고도)\n")
    f.write("// elevation[i][j] : 위도 90-i, 경도 -180+j\n")
    f.write("var elevation = [\n")
    f.write(",\n".join("[" + ",".join(map(str, r)) + "]" for r in rows))
    f.write("\n];\n")
