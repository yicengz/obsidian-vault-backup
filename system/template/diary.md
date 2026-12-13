---
title:
description:
tags:
is_diary: true
---

## 当日随笔

```base
formulas:
  date_key: 'if(/^\d{8}/.matches(file.name), file.name.slice(0, 8), file.ctime.format("YYYYMMDD"))'
views:
  - type: yimo
    name: 当日随笔
    themeStyle: warm-paper
    previewLines: 5
    expandDiary: true
    showTags: true
    filters:
      and:
        - file.inFolder("raw/inbox")
        - is_essay == true
        - formula.date_key == this.file.name.slice(0, 8)
    sort:
      - property: file.name
        direction: DESC
```
