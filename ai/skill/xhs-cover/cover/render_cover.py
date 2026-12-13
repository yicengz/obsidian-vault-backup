#!/usr/bin/env python3
"""一层檐下 · 首页封面（单列标题母版）确定性渲染
用法：XHS_WORKDIR=<文章目录> python cover/render_cover.py [cover.json]
      不设 XHS_WORKDIR 时，工作目录就是本包目录；配置默认读 <工作目录>/cover/cover.json。
底图：cover/首页母版_单列标题.png（左下印章/署名已按参数表 §6/§7 重绘）
"""
import json, math, sys, os
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageChops

D = os.path.dirname(os.path.abspath(__file__))          # 本包的 cover/
SCRIPTS = os.path.dirname(D)                            # 本包目录：字体与母版
WORK = os.path.abspath(os.environ.get('XHS_WORKDIR') or SCRIPTS)   # 文章工作目录
cfg = json.load(open(sys.argv[1] if len(sys.argv) > 1 else os.path.join(WORK, 'cover', 'cover.json'), encoding='utf-8'))

INK = '#29271F'; CIRCLE = (178, 58, 46)
TITLE_FONT = os.path.join(SCRIPTS, 'fonts/阿里妈妈刀隶体.ttf')
PAPER_FONT = os.path.join(SCRIPTS, 'fonts/LXGWWenKai-Medium.ttf')
DIV_Y0, DIV_Y1 = 346, 1949          # 中央竖线实测
TITLE_CX = 1299                     # 母版标题水平中心实测
INK_RATIO = 170 / 240               # 母版：字墨迹高 / 字距

base = Image.open(os.path.join(D, '首页母版_单列标题.png')).convert('RGB')
W, H = base.size

def clean_fill(img, box, src_box, feather=28):
    """用顶部空白宣纸条带镜像平铺覆盖 box（羽化）"""
    x0, y0, x1, y1 = box; w, h = x1 - x0, y1 - y0
    strip = img.crop(src_box); sw, sh = strip.size
    flip = strip.transpose(Image.FLIP_TOP_BOTTOM)
    tile = Image.new('RGB', (w, h)); y = 0; k = 0
    while y < h:
        s = (strip if k % 2 == 0 else flip).resize((w, sh))
        tile.paste(s, (0, y)); y += sh; k += 1
    m = Image.new('L', (w, h), 0)
    ImageDraw.Draw(m).rectangle([feather, feather, w - feather, h - feather], fill=255)
    m = m.filter(ImageFilter.GaussianBlur(feather / 2))
    img.paste(tile, (x0, y0), m)

# 1) 清掉右侧旧标题+红圈（不碰竖线 x=880/881 与左下印章）
clean_fill(base, (892, 330, W, 2000), (892, 20, W, 320))

# 2) 纸笺：保留母版原纸（毛边/折痕/投影不动），只擦掉旧字，再按母版实测的行距与倾角重写
P = cfg['paper']
import numpy as np
arr = np.asarray(base).astype(np.float32)
Lm = arr.mean(2)
ex0, ey0, ex1, ey1 = P.get('erase_box', [180, 950, 790, 1450])
ink = np.zeros(Lm.shape, np.uint8); ink[ey0:ey1, ex0:ex1] = (Lm[ey0:ey1, ex0:ex1] < 205) * 255
inkm = Image.fromarray(ink).filter(ImageFilter.MaxFilter(11))
keep = 1 - np.asarray(inkm).astype(np.float32) / 255
def blur(a, r):   # 三次盒式模糊≈高斯（numpy 实现，支持浮点）
    a = a.astype(np.float64)
    for _ in range(3):
        for ax in (0, 1):
            c = np.cumsum(np.pad(a, [(r + 1, r) if k == ax else (0, 0) for k in (0, 1)], mode='edge'), axis=ax)
            a = (np.take(c, range(2 * r + 1, c.shape[ax]), axis=ax) - np.take(c, range(0, c.shape[ax] - 2 * r - 1), axis=ax)) / (2 * r + 1)
    return a
fill = np.stack([blur(arr[..., c] * keep, 14) for c in range(3)], 2) / np.maximum(blur(keep, 14), 1e-4)[..., None]
k3 = (1 - keep)[..., None]
arr = arr * (1 - k3) + fill * k3
base = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))

lines = P['lines']; fs = P.get('size', 54); track = P.get('tracking', 9); gap = P.get('line_gap', 118)
ang = P.get('rotation', 3.9); ox, oy = P.get('origin', [231, 982])   # 首字墨迹左上（母版实测）
f = ImageFont.truetype(PAPER_FONT, fs)
lay = Image.new('RGBA', base.size, (0, 0, 0, 0)); dl = ImageDraw.Draw(lay)
gb = Image.new('L', (300, 300), 0); ImageDraw.Draw(gb).text((50, 50), '一味', font=f, fill=255)
for i, s_ in enumerate(lines):
    x = ox; y = oy + i * gap
    for ch in s_:
        dl.text((x, y), ch, font=f, fill=INK, anchor='lt')
        x += f.getlength(ch) + track
lay = lay.rotate(-ang, resample=Image.BICUBIC, center=(ox, oy))
base.paste(lay, (0, 0), lay)

# 3) 竖排标题（单列）
T = cfg['title']; text = T['text']; n = len(text)
pitch = min(240, (DIV_Y1 - DIV_Y0 - 100) / (n - 1 + INK_RATIO))
ink_h = pitch * INK_RATIO
# 由墨迹高反推字号（以“国”测）
def ink_box(ch, f):
    im = Image.new('L', (800, 800), 0); ImageDraw.Draw(im).text((100, 100), ch, font=f, fill=255)
    return im.getbbox()
s = 100; b = ink_box('国', ImageFont.truetype(TITLE_FONT, s)); s = round(s * ink_h / (b[3] - b[1]))
tf = ImageFont.truetype(TITLE_FONT, s)
block = (n - 1) * pitch + ink_h
y_top = (DIV_Y0 + DIV_Y1) / 2 - block / 2
dt = ImageDraw.Draw(base)
centers = []
for i, ch in enumerate(text):
    bb = ink_box(ch, tf)
    cxc = TITLE_CX; cyc = y_top + i * pitch + ink_h / 2
    # 按墨迹中心对位
    ox = cxc - ((bb[0] + bb[2]) / 2 - 100); oy = cyc - ((bb[1] + bb[3]) / 2 - 100)
    dt.text((ox, oy), ch, font=tf, fill=INK)
    centers.append(cyc)

# 4) 红圈：圈住标题中的连续关键词
if T.get('circle'):
    i0 = text.index(T['circle']); i1 = i0 + len(T['circle']) - 1
    ccy = (centers[i0] + centers[i1]) / 2
    rx = ink_h / 2 + 0.33 * pitch
    ry = (centers[i1] - centers[i0]) / 2 + ink_h / 2 + 0.2 * pitch
    SS = 3
    lay = Image.new('L', (W * SS, H * SS), 0); ld = ImageDraw.Draw(lay)
    for k, (dx, dy, dr) in enumerate([(0, 0, 0), (2, -3, 3)]):   # 两笔叠一点，手绘感
        ld.ellipse([(TITLE_CX + dx - rx - dr) * SS, (ccy + dy - ry) * SS, (TITLE_CX + dx + rx + dr) * SS, (ccy + dy + ry) * SS],
                   outline=255 if k == 0 else 150, width=5 * SS if k == 0 else 2 * SS)
    lay = lay.resize((W, H), Image.LANCZOS)
    base.paste(Image.new('RGB', base.size, CIRCLE), (0, 0), lay)

out = os.path.join(WORK, 'out', cfg['out'])
os.makedirs(os.path.dirname(out), exist_ok=True)
base.save(out)
print('OK', out, 'title size', s, 'pitch', round(pitch), 'paper fs', fs)
