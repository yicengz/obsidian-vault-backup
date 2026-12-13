# Apple Books 路径

Apple Books 的 EPUB 文件（解包后的目录）存储位置：

```
~/Library/Mobile Documents/iCloud~com~apple~iBooks/Documents/
```

转换流程：目录需先 `zip -r` 打包为 `.epub`，再用 `pandoc -f epub -t markdown` 转换，输出至本仓库 `raw/epub/`。转换后需 sed 清理 HTML/CSS 残留。
