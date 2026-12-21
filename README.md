# PdfHighlighter (Web版)

デスクトップ版（C++ / GTK+3 / poppler-glib）の `PdfHighlighter` と同等の機能を、学校の管理下にある iPad など**新規ソフトウェアをインストールできない環境**でも利用できるよう、Safari 等のブラウザだけで動作する Web アプリとして実装したものです。

## 公開 URL

```text
[https://takase-hiroyuki.github.io/PdfHighlighter/](https://takase-hiroyuki.github.io/PdfHighlighter/)
```

## 特徴

- **インストール不要**: iPad の標準ブラウザ（Safari）で URL を開くだけで利用できます。
- **クライアントサイド完結**: PDF の読み込み・描画・編集・保存はすべてブラウザ内の JavaScript で処理されます。元の PDF ファイルが外部サーバーへアップロードされることはありません。
- **タッチ / Apple Pencil 対応**: Canvas 上のオーバーレイで直感的に枠の作成・移動・8方向リサイズが行えます。

## ファイル構成

- `index.html` : アプリ本体・ツールバー・外部ライブラリ（PDF.js / pdf-lib）の読み込み
- `style.css` : レイアウト・ツールバー・Canvas オーバーレイのスタイル定義
- `app.js` : PDF レンダリング、注釈/赤枠の描画・編集、キーボードショートカット、PDF 保存処理
- `README.md` : 本ドキュメント

## 主な機能

- **PDF の読み込み**: ローカル／iPad の「ファイル」アプリから PDF を選択して表示
- **描画ツール**
  - 蛍光ペン（黄 / 水色 / ピンク）
  - 赤枠（太さ変更: 1.5 / 2.5 / 4.0 / 6.0pt 一律切替）
  - 赤枠の塗りつぶし切替（`透明/解答` ⇔ `白地/問題`）
- **編集操作**
  - 作成直後や選択中の枠（破線＋8点ハンドル表示）の移動・リサイズ
  - 確定・選択枠削除・1つ戻す（Undo）・全消去
- **表示操作**
  - 拡大 / 縮小 / リセット（25%〜400%）
  - ページ移動（前へ / 次へ）
- **PDF 保存**
  - 編集用保存（`_01.pdf`）
  - 印刷用保存（`_01F.pdf`）
  - ※ iPad の Safari では元ファイルへの上書きはできないため、「ファイル」アプリの「ダウンロード」フォルダに保存されます。

## キーボードショートカット（外付けキーボード / PC 利用時）

| キー | 動作 |
| :--- | :--- |
| `1` / `2` / `3` / `4` | 蛍光ペン(黄) / (水色) / (ピンク) / 赤枠 |
| `Tab` | 直前の蛍光ペン ⇔ 赤枠 の切替 |
| `W` | 赤枠の太さ切替（1.5 / 2.5 / 4.0 / 6.0pt） |
| `F` | 赤枠の塗りつぶし切替（透明/解答 ⇔ 白地/問題） |
| `Enter` | 選択枠を確定 |
| `Esc` / `Delete` / `Backspace` | 選択枠をキャンセル・削除 |
| `Ctrl+Z` (または `Cmd+Z`) | 直前の操作を取り消し（Undo） |
| `←` / `PageUp` | 前のページ |
| `→` / `PageDown` | 次のページ |
| `+` / `-` / `0` | 拡大 / 縮小 / 100% リセット |
| `Ctrl+S` (または `Cmd+S`) | 編集用保存（`_01.pdf`） |
| `Ctrl+Shift+S` (または `Cmd+Shift+S`) | 印刷用保存（`_01F.pdf`） |

## 構築・公開手順の記録

### 1. リポジトリのクローン
```bash
git clone [https://github.com/takase-hiroyuki/PdfHighlighter.git](https://github.com/takase-hiroyuki/PdfHighlighter.git) .
```

### 2. GitHub への反映
```bash
git add index.html style.css app.js README.md
git commit -m "Add initial web version of PdfHighlighter"
git push origin main
```

### 3. GitHub Pages の有効化（ターミナル / GitHub CLI）
```bash
gh api \
  --method POST \
  -H "Accept: application/vnd.github+json" \
  /repos/takase-hiroyuki/PdfHighlighter/pages \
  -f source[branch]=main \
  -f source[path]=/
```

### 4. 反映確認（ターミナル / 5秒ごとに自動ポーリング）
```bash
while true; do s=$(gh api /repos/takase-hiroyuki/PdfHighlighter/pages --jq '.status'); echo "$(date +%T) $s"; [ "$s" = "built" ] && break; sleep 5; done
```

## 使用ライブラリ

- [PDF.js](https://mozilla.github.io/pdf.js/) `3.11.174` (cdnjs)
- [pdf-lib](https://pdf-lib.js.org/) `1.17.1` (unpkg)
