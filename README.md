# 簡歷與作品集網站

- 網站：https://funji713.github.io/berry-cv/

## 檔案

| 位置 | 用途 |
|---|---|
| `content/site.json` | 所有文字內容，由編輯頁寫入 |
| `content/media/` | 圖片與影片 |
| `src/render.js` | 版面，網站與編輯預覽共用 |
| `src/site.js` | 開場輪播、點開觀看與播放控制 |
| `src/site.css` | 樣式，顏色集中在最上面 |
| `src/edit/` | 編輯頁，網址由 Actions secret `EDIT_DIR` 決定，不寫在這裡 |
| `build.mjs` | 產生靜態網頁，沒有任何套件相依 |

在自己的電腦預覽（需要 Node.js 20.19 以上）：

```powershell
node build.mjs --serve
```

測試：

```powershell
node --test
```

推送到 `main` 後，GitHub Actions 會測試、產生並部署網站。
