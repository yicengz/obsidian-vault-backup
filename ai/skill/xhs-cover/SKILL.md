# xhs-cover — 公众号文章转小红书图文

把一篇写好的公众号长文改成小红书 3:4 图文：1 张首页封面 + 每章 1 张段落封面 + 若干正文页，单篇最多 18 张，统一输出 1728×2304 PNG。全程确定性渲染（Node + puppeteer 截图 / Python + PIL 贴字），不走 AI 出图。

## 包内有什么

| 文件 | 作用 |
| --- | --- |
| `render.js` | 段落封面 + 正文页渲染器，读 `<工作目录>/content.json`，输出到 `<工作目录>/out/` |
| `cover/render_cover.py` | 首页封面渲染器，在母版上擦字重写，读 `<工作目录>/cover/cover.json` |
| `cover/首页母版_单列标题.png` | 首页封面底图（左下印章「一层」与署名已按参数表重绘，不用再动） |
| `cover/master.png` | 更早的原始母版，只有 `cover/compose.js` 要重绘印章时才会用到 |
| `cover/assets/paper.png` | 素纸笺素材（从母版裁切） |
| `cover/compose.js` / `cover/probe.js` | 一次性工具：重绘左下印章 / 量母版坐标。日常不用 |
| `fonts/` | 阿里妈妈刀隶体（竖排大标题）、LXGWWenKai-Regular（正文）、LXGWWenKai-Medium（纸笺字） |
| `examples/` | 两篇实作：`content.*.json` 与 `cover.*.json`，新一期照抄改字 |
| `参数表.md` | 封面逐项标定值（画布、分隔线、标题、纸笺、印章、署名、自适应规则） |
| `contact.js` | 2×2 拼图预览，快速看排版 |

## 一次性准备

```bash
cd "<本包目录>"
npm install                 # 只装 puppeteer-core（约 47MB，已在包内装好，可删后重建）
python3 -m venv .venv && .venv/bin/pip install pillow numpy   # 首页封面用
# 或直接复用已有 venv：~/Documents/YouMind/2026-10-11/5052fe7be/.venv/bin/python
```

Chrome 二选一：

- 在 YouMind 里跑：用环境变量 `YOUMIND_CHROME_BIN`（默认就会读），要求进程 cwd 与 YouMind 签名的工作区一致，否则报 `Chrome cwd does not match the signed capability`。
- 在终端自己跑：`XHS_CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"`。

## 每期流程

1. 建工作目录 `W`（路径随意，含空格也行，建议 `~/Documents/YouMind/<日期>/<id>/`）。`W` 里只放三样：`content.json`、`cover/cover.json`、`photos/`。脚本、字体、母版都在本包里，不复制。

2. 照片进 `W/photos/`，文件名不带扩展名（`photos/p01`、`photos/c01`）。横图先按 470:352 预裁成 940×704，并在 content.json 里写 `"photoLandscape": true`。

3. 写 `W/content.json`（字段见下）。

4. 写 `W/cover/cover.json`（字段见下）。

5. 先渲染首页封面（它写进 `W/out/01_*.png`）：

   ```bash
   XHS_WORKDIR=W .venv/bin/python "<本包>/cover/render_cover.py"
   ```

6. `render.js` 会**先清空 `W/out/`**，所以把封面挪出去：

   ```bash
   mv W/out/01_*.png W/01_cover.png
   XHS_WORKDIR=W node "<本包>/render.js"
   mv W/01_cover.png W/out/
   ```

   正文页与段落封面按 `02_壹_段落封面_xxx.png`、`03_壹_正文1.png` 依次编号。

7. 读渲染报告。每张正文页会打印 `fs=37 h=976/976 last=…`：
   - 出现 `OVERFLOW` → 这一页拆成两页，或删字。
   - `fs` 掉到 35 及以下 → 说明字还是多，再删十几个字，争取全部 `fs=37`。

8. 排版核对可用拼图：`node "<本包>/contact.js" p.jpg a.png b.png c.png d.png`（2×2）。

9. 上传与归档：`youmind upload W/out/*.png --board-id <board>`，再用 `moveFiles` 收进该期成图分组；本地图片本会话看不到时，可用 `getFile` 返回的 `description` 读图核对。

10. 改成品：`youmind upload <新png> --file-id <board 内旧图 id>` 就地替换。

## content.json

顶层：`sign`（署名文字，默认「一层檐下」）+ `chapters[]`。

每个 chapter：

| 字段 | 说明 |
| --- | --- |
| `num` | 章序号，壹贰叁肆伍陆 |
| `titleCols` | 段落封面右侧竖排标题，数组：一个元素=单列，两个=两列（右起第一列在最右） |
| `titleFlat` | 顶部平排短标题，也用于文件名 |
| `titleDrop` | 可选，与 `titleCols` 等长的数组，单位「字」，把某列整体下移几个字高 |
| `photo` | 照片路径，不带扩展名 |
| `photoLandscape` | 横图设 `true` |
| `caption` | 照片下方作品名，如 `《凌晨告警》` |
| `credit` | 可选，Unsplash 作者名，渲染成照片右下小字「Unsplash · 作者名」 |
| `pull` | 纸笺短句，`<br>` 换行 |
| `pages` | 每页一个数组，数组里是块 |

块类型：`p` 正文（文本内 `<em>…</em>` 标红）、`quote`（`text` + `src`）、`li`（`k` 红字键 + `head` + `text`）、`big`（居中大字，上下红线）、`note`（右下小注）。

## cover/cover.json

```json
{
  "out": "01_封面_数仓人眼中的荒诞.png",
  "title": { "text": "数仓人眼中的荒诞", "circle": "荒诞" },
  "paper": {
    "lines": ["数仓在追寻睡眠", "生命线没有回应"],
    "size": 56, "tracking": 8, "line_gap": 118,
    "rotation": 3.9, "origin": [233.5, 1090],
    "erase_box": [180, 950, 790, 1450]
  }
}
```

- `title.circle` 必须是 `title.text` 的连续子串；留空则不画红圈。
- 纸笺文字块墨迹中心固定在 y≈1185 才算垂直居中：**4 行 → origin y=972，2 行 → y=1090**（`size` 56、`line_gap` 118、`tracking` 8 不变）。行数变化一定同步改 `origin.y`。
- `origin` 同时是旋转中心，改 y 不会把首行左右挪位。
- 行数多到超出纸笺毛边时再调 `erase_box`，默认 `[180, 950, 790, 1450]`。

## 版式硬规则

- 段落封面右侧竖排大标题，在中央竖线（1080 画布 x=612）右侧区域内**水平居中**，不要贴线也不要贴右缘。
- 标题单列/双列由字数自适应；字号随列数与长度变化（6 字以上 74px，否则 84px），不要手改。
- 照片横图 470×352、竖图 420×560，白边相纸 + 胶带 + 微旋转，由 CSS 决定。
- 署名落在图里：照片下方白色区域，「Unsplash · 作者名」小字淡墨，不抢作品名，不贴链接。
- 单篇不超过 18 张（小红书图片上限）。

## 已知坑

- 路径里可能有空格（本包就在 iCloud 的 `Mobile Documents` 下）。脚本已改用 `pathToFileURL`，别改回 `'file://' + path` 字符串，否则字体静默失败、整篇回落到 Kaiti。
- Chrome 截图不是逐字节确定：同一份代码两次运行，约 20% 页面会有 1 级灰度的抗锯齿差异（像素均值 < 0.001）。比对结果请用像素差，别用 md5。
- `render.js` 会 `rm -rf <工作目录>/out`，封面先挪走再跑。
- 首页封面是 Python 的 PIL 路径，结果逐字节稳定，改完可放心用 md5 比对。
- YouMind 的 `chrome-host` 只认签名过的工作区 cwd；在别的目录跑会直接失败，换 `XHS_CHROME` 指真 Chrome 即可。

## 验证过的基线（2026-11-28）

用 `examples/content.数仓人眼中的荒诞.json` + `examples/cover.数仓人眼中的荒诞.json` 重跑：首页封面与历史成图 md5 完全一致；段落封面/正文 13/17 张逐字节一致，其余为上述抗锯齿噪声，尺寸均为 1728×2304。
