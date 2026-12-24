# 簡歷與作品集網站

- 網站：https://funji713.github.io/berry-cv/
- 編輯：https://funji713.github.io/berry-cv/edit/ （網站最下方也有「編輯網站」）
- 三款候選風格：[A 留白](https://funji713.github.io/berry-cv/a/)、[B 放映](https://funji713.github.io/berry-cv/b/)、[D 聊天](https://funji713.github.io/berry-cv/d/)，[切換比較](https://funji713.github.io/berry-cv/styles/)。三款共用同一份內容，發布後一起更新

## 更新內容

1. 打開編輯頁，直接改左邊的欄位，或點右邊預覽裡想改的地方。
2. 草稿會自動存在這台裝置，關掉分頁也還在。
3. 按「發布」，約一分鐘後網站更新。

第一次發布需要連結 GitHub，畫面會帶著做：開啟權杖頁面、只勾選這個 repository、把權杖貼回來。

- 權杖只能修改這個 repository 的檔案，180 天後到期，到期再產生一組即可。
- 權杖要由 repository 的擁有者產生。GitHub 不支援協作者用這種權杖修改別人帳號底下的 repository，所以若由別人負責編輯，請擁有者產生後交給對方，並用安全的方式傳遞。
- 不要在公用電腦勾選「在這台裝置保持連結」。隨時可以到 GitHub 的 Settings → Developer settings → Personal access tokens 撤銷。

圖片會自動縮到長邊 2000px、轉成 WebP，並去掉拍攝地點等資訊。

影片可以直接上傳，或貼 YouTube、Vimeo 網址：

- 上傳請用 MP4 或 MOV，編碼 H.264，單支 25 MB 以內。超過的請放 YouTube 或 Vimeo。
- 封面會自動從影片擷取，也可以換成自己的圖片。
- 檔案裡的拍攝地點、手機型號等資訊會在上傳前清掉。

> 這個 repository 是公開的。「先不顯示在網站上」只會從網站隱藏，內容仍然看得到，也會留在修改紀錄裡。保密中的案子請不要放進來。

## 上線前

- 換掉所有標示「範例」的文字、`00%` 之類的數字，以及 `hello@example.com`。
- 到編輯頁的「設定」打開「讓 Google 等搜尋引擎找得到」。預設關閉，避免範例內容被收錄。

## 檔案

| 位置 | 用途 |
|---|---|
| `content/site.json` | 所有文字內容，由編輯頁寫入 |
| `content/media/` | 圖片與影片 |
| `src/render.js` | 版面，網站與編輯預覽共用 |
| `src/site.css` | 樣式，顏色集中在最上面 |
| `src/edit/` | 編輯頁 |
| `src/styles.js` | 三款候選風格的版面與樣式 |
| `src/viewer.js` | 三款共用的作品觀看器與播放控制 |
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
