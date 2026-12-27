# Reference

[English](#english) | [日本語](#日本語)

---

## English

### MCP Tool Details

#### `fetch_markdown`

Fetch a static web page and convert its HTML to Markdown using Workers AI `toMarkdown`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `url` | string | Yes | URL to convert |
| `headers` | `Record<string, string>` | No | Custom HTTP headers to include in the request |
| `maxLength` | number | No | Maximum character length of returned Markdown |
| `cssSelector` | string | No | CSS selector to keep only matching elements (e.g. `article`). When omitted, only `<header>`, `<footer>` and `<head>` are stripped |
| `mainContent` | boolean | No | Choose the element that holds the main content automatically (default `false`). Ignored when `cssSelector` is set. See [Main Content](#main-content) |
| `omitJsonLd` | boolean | No | Leave out the JSON-LD that `toMarkdown` appends as a JSON code block (default `false`) |
| `multiPage` | boolean | No | Also read the pages that follow the URL and join them into one document (default `false`). See [Multiple Pages](#multiple-pages) |

#### `render_markdown`

Convert a JavaScript-rendered page (SPA, etc.) to Markdown. Launches a headless browser (Puppeteer), executes JS, then converts the resulting DOM with `toMarkdown`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `url` | string | Yes | URL to convert |
| `waitForSelector` | string | No | CSS selector to wait for before capturing |
| `maxLength` | number | No | Maximum character length of returned Markdown |
| `cssSelector` | string | No | CSS selector to keep only matching elements (e.g. `article`). When omitted, only `<header>`, `<footer>` and `<head>` are stripped |
| `mainContent` | boolean | No | Choose the element that holds the main content automatically (default `false`). Ignored when `cssSelector` is set. See [Main Content](#main-content) |
| `omitJsonLd` | boolean | No | Leave out the JSON-LD that `toMarkdown` appends as a JSON code block (default `false`) |

> Browser Rendering limits: Free 6 req/min, 10 min/day / Paid 180 req/min, 10 hrs/month

#### `convert_to_markdown`

Convert documents (PDF, Office, images, etc.) to Markdown. Downloads the file and converts it with Workers AI `toMarkdown`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `url` | string | Yes | File URL |
| `filename` | string | No | Override filename (used for MIME type detection) |
| `maxLength` | number | No | Maximum character length of returned Markdown |

### Supported Formats

Formats supported by `convert_to_markdown`:

| Format | Extensions | Cost |
| --- | --- | --- |
| PDF | `.pdf` | Free |
| HTML | `.html`, `.htm` | Free |
| Microsoft Office | `.docx`, `.xlsx`, `.xlsm`, `.xlsb`, `.xls`, `.et` | Free |
| Open Document | `.odt`, `.ods` | Free |
| Apple | `.numbers` | Free |
| CSV | `.csv` | Free |
| XML | `.xml` | Free |
| Images | `.jpeg`, `.jpg`, `.png`, `.webp`, `.svg` | **Paid** (consumes Workers AI Neurons) |

> Image conversion uses Workers AI models (object detection + summarization), which consume Neurons. Enable/disable via the `ALLOW_IMAGE_CONVERSION` setting.

### Character Encoding

HTML that is not UTF-8 is converted to UTF-8 first. The charset comes from the byte order mark, the `Content-Type` header, or a `<meta>` element near the start, in that order. A page that declares no known charset is read as UTF-8. This applies to `fetch_markdown`, and to `convert_to_markdown` when the file is `text/html`.

### Main Content

With `mainContent: true`, `fetch_markdown` and `render_markdown` count the text in the HTML and convert the first of these that qualifies:

1. `article`, when the page has exactly one and it holds at least half of the text
2. `main, [role="main"]`, when it holds at least half of the text
3. The whole page

Whitespace, links, `<title>` and the contents of `<script>`, `<style>`, `<noscript>` and `<template>` are not counted. The threshold is `MIN_TEXT_RATIO` in `src/lib/main-content.ts`. Share buttons or related links inside the chosen element remain. When `toMarkdown` returns nothing for the chosen element, which happens on some pages, the whole page is converted instead.

The REST API reports the selector in `metadata.mainContent` (`{ "selector": string | null }`, `null` for the whole page) only when the choice was automatic. The MCP tools append a one-line note after the Markdown when the whole page was converted.

### Multiple Pages

With `multiPage: true`, `fetch_markdown` looks in the HTML for a link to the next page, fetches it, and repeats, one page at a time. It starts at the given URL and never goes back to earlier pages.

A link counts as the next page only when its URL is the same article on the same host with the page number one higher, in one of these forms:

| Form | Example |
| --- | --- |
| Query parameter `page`, `p`, `pg` or `paged`, in either case | `/article/100?page=2` |
| Number after the path | `/article/100/2`, `/article/100/page/2/`, `/article/100/page2` |
| Number at the end of the file name | `story_2.html`, `story-2.html` |

`rel="next"` alone is not enough, because some sites point it to the next article in time. It decides when links of several forms match, and allows a bare number after a path that does not look like an article, such as `/story/2`. When nothing is certain, no page is followed.

The same `headers`, `cssSelector`, `mainContent` and `omitJsonLd` apply to every page. With `mainContent`, the element chosen on the first page is used for the others. The frontmatter of the first page is kept, and paragraphs at the start and the end of a page that an earlier page already had, such as the title and the menus, are left out. `maxLength` and tagging apply once, to the joined document.

The REST API reports the outcome in `metadata.multiPage` (`{ "pages": string[], "complete": boolean, "stopReason": string, "error"?: string }`). `complete` is `true` only for `no_next_page`. The MCP tool appends a one-line note after the Markdown otherwise.

| `stopReason` | Meaning |
| --- | --- |
| `no_next_page` | The last page has no link that is certain to be the next one. Pages switched by JavaScript also end this way |
| `max_pages` | 10 pages were read (`MAX_PAGES`) |
| `time_limit` | 15 seconds had passed since the first page was converted (`MULTI_PAGE_TIME_LIMIT`) |
| `redirected` | The next page redirected elsewhere, e.g. to a login page. It is not used |
| `no_new_content` | The next page only repeated earlier pages |
| `failed` | The next page could not be fetched or converted. `error` holds the reason |

The limits are in `src/lib/constants.ts`. Each page takes at least two subrequests, and the Workers Free plan allows 50 per request. Set the timeout of the client to more than 30 seconds.

### Auto-tagging

Frontmatter `tags` are generated with the Workers AI model `@cf/google/gemma-4-26b-a4b-it`; if it is deprecated, change `TAG_MODEL` in `src/lib/constants.ts`.

Tag generation can fail without failing the conversion. The REST API reports the outcome in `metadata.tags` (`{ "status": "ok" | "empty" | "failed", "error"?: string }`), and the MCP tools append a one-line note after the Markdown when the status is not `ok`. In both cases the frontmatter has `tags: []`. A common cause of `failed` is the Workers AI daily free allocation (counted in Neurons) running out: from then until it resets, every conversion comes back without tags. The error message comes from Workers AI and never contains the article.

### Project Structure

```text
.
├── src/
│   ├── index.ts                 # Hono app (routing / middleware)
│   ├── mcp-server.ts            # McpServer + 3 tool registrations
│   ├── routes/
│   │   └── api.ts               # REST API endpoints
│   ├── services/                # Business logic (shared by MCP & REST)
│   │   ├── types.ts             # ServiceResult type / input types
│   │   ├── shared.ts            # Shared utils (AI conversion / truncation)
│   │   ├── fetch-markdown.ts
│   │   ├── multi-page.ts        # Joins the pages of an article
│   │   ├── render-markdown.ts
│   │   └── convert-to-markdown.ts
│   └── lib/
│       ├── constants.ts         # Constants (USER_AGENT, MIME_TO_EXT, etc.)
│       ├── env.ts               # Env type / timingSafeEqual
│       ├── validate-url.ts      # SSRF protection URL validation
│       ├── image-gate.ts        # Image conversion gate
│       ├── url-utils.ts         # safeHostname helper
│       ├── decode-html.ts       # Charset detection and conversion to UTF-8
│       ├── count-text.ts        # Text counting with HTMLRewriter
│       ├── main-content.ts      # Main content selection
│       ├── next-page.ts         # Next page detection
│       ├── page-links.ts        # Link collection
│       └── fetch-utils.ts       # Size-limited fetch utility
├── docs/
│   └── reference.md             # This file
├── wrangler.toml                # Worker config (AI / Browser binding)
├── .dev.vars.example            # Secret template (Deploy button / local dev)
├── package.json
├── LICENSE
└── README.md
```

### Development

```bash
# Local development
cp .dev.vars.example .dev.vars   # Then set AUTH_TOKEN in .dev.vars
npm run dev

# Deploy
npm run deploy

# View logs
npm run tail
```

#### Previews

When Workers Builds runs `npx wrangler preview` for a non-production branch or a pull request, the Preview gets only the bindings and secrets listed under `[previews]` in `wrangler.toml`. By default it has no `AUTH_TOKEN`, Workers AI or Browser Rendering, so `/mcp` and `/api/*` return 503 and only `/health` responds.

To try the tools on Previews, add the bindings to `wrangler.toml` and set the secret shared by all Previews:

```toml
[previews.ai]
binding = "AI"

[previews.browser]
binding = "BROWSER"
```

```bash
npx wrangler preview base-config secret put AUTH_TOKEN
```

Previews then run the branch's code with these bindings, and their Workers AI and Browser Rendering usage is billed to your account.

---

## 日本語

### MCP ツール詳細

#### `fetch_markdown`

静的な Web ページを Markdown に変換する。HTML を取得し、Workers AI `toMarkdown` で変換する。

| パラメータ | 型 | 必須 | 説明 |
| --- | --- | --- | --- |
| `url` | string | Yes | 変換対象の URL |
| `headers` | `Record<string, string>` | No | HTTP リクエストに付与するカスタムヘッダー |
| `maxLength` | number | No | 返却する Markdown の最大文字数 |
| `cssSelector` | string | No | 本文だけを抽出する CSS セレクタ (例: `article`)。省略時は `<header>`・`<footer>`・`<head>` のみ除去される |
| `mainContent` | boolean | No | 本文の要素を自動で選ぶ (既定は `false`)。`cssSelector` を指定したときは無視される。[本文の自動選択](#本文の自動選択) を参照 |
| `omitJsonLd` | boolean | No | `toMarkdown` が JSON のコードブロックとして付け足す JSON-LD を除く (既定は `false`) |
| `multiPage` | boolean | No | URL に続くページも読み、1つにまとめる (既定は `false`)。[複数ページの記事](#複数ページの記事) を参照 |

#### `render_markdown`

JavaScript で動的にレンダリングされるページ (SPA 等) を Markdown に変換する。ヘッドレスブラウザ (Puppeteer) を起動し、JS 実行後の DOM を `toMarkdown` で変換する。

| パラメータ | 型 | 必須 | 説明 |
| --- | --- | --- | --- |
| `url` | string | Yes | 変換対象の URL |
| `waitForSelector` | string | No | レンダリング完了を待つ CSS セレクタ |
| `maxLength` | number | No | 返却する Markdown の最大文字数 |
| `cssSelector` | string | No | 本文だけを抽出する CSS セレクタ (例: `article`)。省略時は `<header>`・`<footer>`・`<head>` のみ除去される |
| `mainContent` | boolean | No | 本文の要素を自動で選ぶ (既定は `false`)。`cssSelector` を指定したときは無視される。[本文の自動選択](#本文の自動選択) を参照 |
| `omitJsonLd` | boolean | No | `toMarkdown` が JSON のコードブロックとして付け足す JSON-LD を除く (既定は `false`) |

> Browser Rendering の制限: Free 6 req/min, 10 min/day / Paid 180 req/min, 10 hrs/month

#### `convert_to_markdown`

PDF・画像・Office 文書などを Markdown に変換する。ファイルをダウンロードし、Workers AI `toMarkdown` で変換する。

| パラメータ | 型 | 必須 | 説明 |
| --- | --- | --- | --- |
| `url` | string | Yes | ファイルの URL |
| `filename` | string | No | ファイル名の上書き (MIME 判定に使用) |
| `maxLength` | number | No | 返却する Markdown の最大文字数 |

### 対応形式

`convert_to_markdown` で変換可能な形式:

| 形式 | 拡張子 | 料金 |
| --- | --- | --- |
| PDF | `.pdf` | 無料 |
| HTML | `.html`, `.htm` | 無料 |
| Microsoft Office | `.docx`, `.xlsx`, `.xlsm`, `.xlsb`, `.xls`, `.et` | 無料 |
| Open Document | `.odt`, `.ods` | 無料 |
| Apple | `.numbers` | 無料 |
| CSV | `.csv` | 無料 |
| XML | `.xml` | 無料 |
| 画像 | `.jpeg`, `.jpg`, `.png`, `.webp`, `.svg` | **有料** (Workers AI Neurons 消費) |

> 画像変換は Workers AI のモデル（物体検出 + 要約）を使用するため Neurons を消費する。Worker の `ALLOW_IMAGE_CONVERSION` 設定で有効/無効を切り替え可能。

### 文字コード

UTF-8 以外の HTML は、UTF-8 に直してから変換する。文字コードは、BOM、`Content-Type` ヘッダー、先頭付近の `<meta>` の順に決める。知っている文字コードの宣言が無いページは UTF-8 として読む。`fetch_markdown` と、`text/html` のファイルを渡した `convert_to_markdown` が対象。

### 本文の自動選択

`mainContent: true` を指定すると、`fetch_markdown` と `render_markdown` は HTML の文章量を数え、次のうち最初に条件を満たしたものを変換する。

1. `article`：ページに1つだけあり、文章の半分以上を含むとき
2. `main, [role="main"]`：文章の半分以上を含むとき
3. ページ全体

空白、リンクの文字、`<title>`、`<script>`・`<style>`・`<noscript>`・`<template>` の中身は数えない。しきい値は `src/lib/main-content.ts` の `MIN_TEXT_RATIO`。選んだ要素の中にあるシェアボタンや関連記事は残る。一部のページでは、選んだ要素に対して `toMarkdown` が何も返さない。そのときはページ全体を変換し直す。

自動で選んだときだけ、REST API は使ったセレクタを `metadata.mainContent`（`{ "selector": string | null }`、`null` はページ全体）で返す。MCP のツールは、ページ全体を変換したとき Markdown の後に注意書きを1行添える。

### 複数ページの記事

`multiPage: true` を指定すると、`fetch_markdown` は HTML から次のページへのリンクを探して取得し、これを1ページずつ繰り返す。指定した URL から始め、前のページには戻らない。

次のページとみなすのは、同じホストの同じ記事で、ページ番号だけが1つ大きい、次の形の URL へのリンクだけ。

| 形 | 例 |
| --- | --- |
| クエリの `page`・`p`・`pg`・`paged`（大文字と小文字は区別しない） | `/article/100?page=2` |
| パスの後の番号 | `/article/100/2`、`/article/100/page/2/`、`/article/100/page2` |
| ファイル名の末尾の番号 | `story_2.html`、`story-2.html` |

`rel="next"` だけでは採用しない。時系列で次にあたる別の記事を指すサイトがあるため。複数の形のリンクが当てはまるときの決め手と、`/story/2` のように記事とは限らないパスの後の番号を認める条件に使う。決め手がないときは、どのページにも進まない。

`headers`、`cssSelector`、`mainContent`、`omitJsonLd` は、どのページにも同じものを使う。`mainContent` では、最初のページで選んだ要素をほかのページにも使う。frontmatter は最初のページのものを残す。タイトルやメニューのように、前のページにもあった段落がページの先頭と末尾に続くときは除く。`maxLength` とタグの生成は、まとめた後に1回だけ行う。

REST API は結果を `metadata.multiPage`（`{ "pages": string[], "complete": boolean, "stopReason": string, "error"?: string }`）で返す。`complete` は `no_next_page` のときだけ `true` になる。MCP のツールは、それ以外のとき Markdown の後に注意書きを1行添える。

| `stopReason` | 意味 |
| --- | --- |
| `no_next_page` | 次のページだと言い切れるリンクがない。JavaScript でページを切り替えるサイトもこうなる |
| `max_pages` | 10ページ読んだ（`MAX_PAGES`） |
| `time_limit` | 最初のページを変換してから15秒たった（`MULTI_PAGE_TIME_LIMIT`） |
| `redirected` | 次のページから、ログインページなど別の場所に転送された。転送先の内容は使わない |
| `no_new_content` | 次のページの内容が、前のページの繰り返しだけだった |
| `failed` | 次のページを取得または変換できなかった。`error` に理由が入る |

上限は `src/lib/constants.ts` にある。1ページごとに少なくとも2つのサブリクエストを使い、Workers の Free プランの上限は1リクエストにつき50。クライアントのタイムアウトは30秒より長くする。

### 自動タグ付け

frontmatter の `tags` は Workers AI の `@cf/google/gemma-4-26b-a4b-it` で生成する。このモデルが提供終了になったら `src/lib/constants.ts` の `TAG_MODEL` を替える。

タグの生成に失敗しても、変換は失敗にしない。REST API はその結果を `metadata.tags`（`{ "status": "ok" | "empty" | "failed", "error"?: string }`）で返し、MCP のツールは `status` が `ok` でないとき Markdown の後に注意書きを1行添える。どちらの場合も frontmatter には `tags: []` が入る。`failed` になるよくある原因は、Workers AI の1日の無料枠（Neuron 数）を使い切ることで、枠が戻るまでの変換はすべてタグなしで返る。エラーメッセージは Workers AI から返ったもので、記事の本文は含まない。

### プロジェクト構成

```text
.
├── src/
│   ├── index.ts                 # Hono アプリ (ルーティング / ミドルウェア)
│   ├── mcp-server.ts            # McpServer + 3 ツール登録
│   ├── routes/
│   │   └── api.ts               # REST API エンドポイント
│   ├── services/                # ビジネスロジック (MCP・REST 共通)
│   │   ├── types.ts             # ServiceResult 型 / 入力型
│   │   ├── shared.ts            # 共通処理 (AI 変換 / truncation)
│   │   ├── fetch-markdown.ts
│   │   ├── multi-page.ts        # 複数ページの結合
│   │   ├── render-markdown.ts
│   │   └── convert-to-markdown.ts
│   └── lib/
│       ├── constants.ts         # 定数 (USER_AGENT, MIME_TO_EXT 等)
│       ├── env.ts               # Env 型 / timingSafeEqual
│       ├── validate-url.ts      # SSRF 対策 URL バリデーション
│       ├── image-gate.ts        # 画像変換ゲート
│       ├── url-utils.ts         # safeHostname ヘルパー
│       ├── decode-html.ts       # 文字コードの判定と UTF-8 への変換
│       ├── count-text.ts        # HTMLRewriter による文章量の計測
│       ├── main-content.ts      # 本文の要素の選択
│       ├── next-page.ts         # 次のページの判定
│       ├── page-links.ts        # リンクの収集
│       └── fetch-utils.ts       # サイズ制限付き fetch ユーティリティ
├── docs/
│   └── reference.md             # 本ファイル
├── wrangler.toml                # Worker 設定 (AI / Browser binding)
├── .dev.vars.example            # シークレットのひな形 (Deploy ボタン / ローカル開発)
├── package.json
├── LICENSE
└── README.md
```

### 開発

```bash
# ローカル開発
cp .dev.vars.example .dev.vars   # その後 .dev.vars の AUTH_TOKEN を設定する
npm run dev

# デプロイ
npm run deploy

# ログ確認
npm run tail
```

#### プレビュー

Workers Builds が本番以外のブランチやプルリクエストで `npx wrangler preview` を実行すると、プレビューには `wrangler.toml` の `[previews]` に書いたバインディングとシークレットだけが渡る。既定では `AUTH_TOKEN`・Workers AI・Browser Rendering がないので、`/mcp` と `/api/*` は 503 を返し、応答するのは `/health` だけになる。

プレビューでツールを試すには、`wrangler.toml` にバインディングを足し、全プレビュー共通のシークレットを設定する。

```toml
[previews.ai]
binding = "AI"

[previews.browser]
binding = "BROWSER"
```

```bash
npx wrangler preview base-config secret put AUTH_TOKEN
```

こうすると、プレビューはそのブランチのコードをこれらのバインディング付きで実行する。Workers AI と Browser Rendering の利用料は自分のアカウントに課金される。
