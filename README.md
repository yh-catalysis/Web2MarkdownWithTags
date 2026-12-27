# Web2MarkDown

This is a fork of [maroon1st/Web2MarkDown](https://github.com/maroon1st/Web2MarkDown) with auto-tagging feature.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/yh-catalysis/Web2MarkdownWithTags)

[English](#english) | [日本語](#日本語)

---

## English

A Cloudflare Worker that converts web pages and documents to Markdown, using [Workers AI toMarkdown](https://developers.cloudflare.com/workers-ai/features/markdown-conversion/) and [Browser Rendering](https://developers.cloudflare.com/browser-rendering/). Accessible via both **MCP (Streamable HTTP)** and **REST API**.

```text
                                           ┌─────────────────────┐
┌───────────────────┐   Streamable HTTP    │                     │
│  MCP Clients      │ ◄──── /mcp ────────►│  Cloudflare Worker  │
│  (Claude etc.)    │   JSON-RPC over HTTP │                     │
└───────────────────┘                      │  AI.toMarkdown()    │
                                           │  Puppeteer          │
┌───────────────────┐   REST API           │                     │
│  Any HTTP Client  │ ◄── /api/* ────────►│                     │
│  (curl, apps)     │   JSON over HTTP     │                     │
└───────────────────┘                      └─────────────────────┘
```

### Tools

| Tool | Description |
| --- | --- |
| `fetch_markdown` | Fetch a static web page and convert its HTML to Markdown |
| `render_markdown` | Render a JS-heavy page in a headless browser, then convert to Markdown |
| `convert_to_markdown` | Download a document (PDF, Office, image, etc.) and convert to Markdown |

> For parameter details and supported formats, see [docs/reference.md](docs/reference.md).

### Setup

#### 1. Deploy the Worker

##### Option A: Deploy button

Click the **Deploy to Cloudflare** button at the top of this README. On the deploy screen, set `AUTH_TOKEN` to a random string of 32+ characters (e.g. generate one with `openssl rand -hex 32`); you will set the same value in your MCP client in step 2. Leave `ALLOW_IMAGE_CONVERSION` as `false` unless you want to allow paid image conversion.

##### Option B: Wrangler CLI

```bash
npm install
npm run deploy                                # Deploy the Worker first
npx wrangler secret put AUTH_TOKEN            # Then set the secret token
```

Either way, note the deployed URL (e.g. `https://web2markdown-with-tags.<subdomain>.workers.dev`).

#### 2. Register with MCP Client

Via Claude Code CLI:

```bash
claude mcp add --transport http web2markdown \
  https://web2markdown-with-tags.<subdomain>.workers.dev/mcp \
  --header "Authorization: Bearer YOUR_AUTH_TOKEN"
```

Or add to `.mcp.json`:

```json
{
  "mcpServers": {
    "web2markdown": {
      "type": "http",
      "url": "https://web2markdown-with-tags.<subdomain>.workers.dev/mcp",
      "headers": {
        "Authorization": "Bearer <your AUTH_TOKEN>"
      }
    }
  }
}
```

### REST API

For non-MCP clients, the same functionality is available as a REST API. All endpoints require Bearer Token authentication (same `AUTH_TOKEN`).

#### Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/api/fetch` | Fetch a static web page and convert to Markdown |
| `POST` | `/api/render` | Render a JS-heavy page in a headless browser, then convert to Markdown |
| `POST` | `/api/convert` | Download a document (PDF, Office, image, etc.) and convert to Markdown |

#### Request

```bash
curl -X POST https://web2markdown-with-tags.<subdomain>.workers.dev/api/fetch \
  -H "Authorization: Bearer YOUR_AUTH_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"url": "https://example.com", "maxLength": 5000}'
```

**Parameters** — Same as MCP tools:

| Endpoint | Required | Optional |
| --- | --- | --- |
| `/api/fetch` | `url` | `headers`, `maxLength`, `cssSelector`, `mainContent`, `omitJsonLd`, `multiPage` |
| `/api/render` | `url` | `waitForSelector`, `maxLength`, `cssSelector`, `mainContent`, `omitJsonLd` |
| `/api/convert` | `url` | `filename`, `maxLength` |

#### Response

Success (200):

```json
{
  "markdown": "# Example Domain ...",
  "metadata": {
    "originalLength": 12500,
    "truncated": false,
    "tags": { "status": "ok" }
  }
}
```

`metadata.tags.status` tells whether the frontmatter `tags` were generated:

| `status` | Meaning |
| --- | --- |
| `ok` | The model returned tags |
| `empty` | The model answered, but no tag could be extracted (`tags: []`) |
| `failed` | The model call failed (`tags: []`). `metadata.tags.error` holds the error message |

Tag generation failing does not fail the conversion: the Markdown is returned with status 200. When the Workers AI daily free allocation is used up, every later response comes back with `failed` until it resets, so callers that want to tag those pages later can pick them out by this field. MCP tools append a one-line note after the Markdown in the `empty` and `failed` cases.

With `"mainContent": true`, menus, rankings and related links around the article are left out: the Worker converts only the `<article>` or `<main>` element that holds most of the text. `metadata.mainContent.selector` is the selector it used, or `null` when neither element qualified and the whole page was converted. For sites that return `null`, pass a `cssSelector` instead. See [docs/reference.md](docs/reference.md#main-content) for how the element is chosen.

With `"omitJsonLd": true`, the JSON-LD of the page (structured data such as the author and the dates) is left out. Otherwise `toMarkdown` appends it to the Markdown as a JSON code block, even when `cssSelector` or `mainContent` is set.

With `"multiPage": true`, `/api/fetch` also reads the pages that follow the URL when an article is split into pages, up to 10 in total, and joins them into one Markdown document. `metadata.multiPage` lists the pages and tells whether the last one was reached:

```json
{
  "pages": ["https://example.com/article/100", "https://example.com/article/100?page=2"],
  "complete": true,
  "stopReason": "no_next_page"
}
```

When it stops early, the pages read so far are returned with status 200 and `"complete": false`. A response can take over 15 seconds. See [docs/reference.md](docs/reference.md#multiple-pages) for how the next page is found and the values of `stopReason`.

Error (400 / 502 / 500):

```json
{ "error": { "message": "Access to private/reserved address is not allowed" } }
```

### Environment Variables

Set via `wrangler.toml` `[vars]` or `wrangler secret`. When deploying with the Deploy button, both can be set on the deploy screen.

| Variable | How to set | Default | Description |
| --- | --- | --- | --- |
| `AUTH_TOKEN` | Deploy screen / `wrangler secret put` | — | Secret for Bearer Token auth (used by both MCP and REST API) |
| `ALLOW_IMAGE_CONVERSION` | Deploy screen / `wrangler.toml` `[vars]` | `"false"` | Set `"true"` to enable image conversion (paid — consumes Workers AI Neurons) |

---

## 日本語

Cloudflare Worker 上で動作し、Web ページやドキュメントを Markdown に変換する。[Workers AI toMarkdown](https://developers.cloudflare.com/workers-ai/features/markdown-conversion/) と [Browser Rendering](https://developers.cloudflare.com/browser-rendering/) を利用。**MCP (Streamable HTTP)** と **REST API** の両方でアクセス可能。

### ツール

| ツール | 説明 |
| --- | --- |
| `fetch_markdown` | 静的な Web ページを取得し Markdown に変換 |
| `render_markdown` | ヘッドレスブラウザで JS を実行後、Markdown に変換 |
| `convert_to_markdown` | ドキュメント (PDF・Office・画像等) をダウンロードし Markdown に変換 |

> パラメータ詳細や対応形式は [docs/reference.md](docs/reference.md) を参照。

### セットアップ

#### 1. Worker のデプロイ

##### 方法 A: Deploy ボタン

README 冒頭の **Deploy to Cloudflare** ボタンを押す。デプロイ画面で `AUTH_TOKEN` に 32 文字以上のランダムな文字列を入れる (生成例: `openssl rand -hex 32`)。同じ値を手順 2 で MCP クライアントにも設定する。`ALLOW_IMAGE_CONVERSION` は有料の画像変換を許可する場合以外は `false` のままにする。

##### 方法 B: Wrangler CLI

```bash
npm install
npm run deploy                                # まず Worker をデプロイ
npx wrangler secret put AUTH_TOKEN            # その後シークレットを設定
```

どちらの方法でも、デプロイ後に表示される URL (例: `https://web2markdown-with-tags.<subdomain>.workers.dev`) を控えておく。

#### 2. MCP クライアントへの登録

Claude Code CLI で登録する:

```bash
claude mcp add --transport http web2markdown \
  https://web2markdown-with-tags.<subdomain>.workers.dev/mcp \
  --header "Authorization: Bearer YOUR_AUTH_TOKEN"
```

または `.mcp.json` に追加する:

```json
{
  "mcpServers": {
    "web2markdown": {
      "type": "http",
      "url": "https://web2markdown-with-tags.<subdomain>.workers.dev/mcp",
      "headers": {
        "Authorization": "Bearer <AUTH_TOKEN に設定したトークン>"
      }
    }
  }
}
```

### REST API

MCP クライアント以外からも同じ機能を REST API として利用可能。全エンドポイントで Bearer Token 認証 (同じ `AUTH_TOKEN`) が必要。

#### エンドポイント

| メソッド | パス | 説明 |
| --- | --- | --- |
| `POST` | `/api/fetch` | 静的な Web ページを取得し Markdown に変換 |
| `POST` | `/api/render` | ヘッドレスブラウザで JS を実行後、Markdown に変換 |
| `POST` | `/api/convert` | ドキュメント (PDF・Office・画像等) をダウンロードし Markdown に変換 |

#### リクエスト例

```bash
curl -X POST https://web2markdown-with-tags.<subdomain>.workers.dev/api/fetch \
  -H "Authorization: Bearer YOUR_AUTH_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"url": "https://example.com", "maxLength": 5000}'
```

**パラメータ** — MCP ツールと同一:

| エンドポイント | 必須 | オプション |
| --- | --- | --- |
| `/api/fetch` | `url` | `headers`, `maxLength`, `cssSelector`, `mainContent`, `omitJsonLd`, `multiPage` |
| `/api/render` | `url` | `waitForSelector`, `maxLength`, `cssSelector`, `mainContent`, `omitJsonLd` |
| `/api/convert` | `url` | `filename`, `maxLength` |

#### レスポンス

成功 (200):

```json
{
  "markdown": "# Example Domain ...",
  "metadata": {
    "originalLength": 12500,
    "truncated": false,
    "tags": { "status": "ok" }
  }
}
```

`metadata.tags.status` は、frontmatter の `tags` を生成できたかどうかを表す:

| `status` | 意味 |
| --- | --- |
| `ok` | モデルがタグを返した |
| `empty` | モデルは応答したが、タグを取り出せなかった (`tags: []`) |
| `failed` | モデルの呼び出しが失敗した (`tags: []`)。`metadata.tags.error` にエラーメッセージが入る |

タグの生成に失敗しても変換は失敗にせず、Markdown をステータス 200 で返す。Workers AI の1日の無料枠を使い切ると、枠が戻るまでのレスポンスはすべて `failed` になる。後からタグを付け直したい呼び出し元は、この値で対象の記事を見分けられる。MCP のツールは、`empty` と `failed` のとき、Markdown の後に注意書きを1行添える。

`"mainContent": true` を指定すると、`<article>` か `<main>` のうち文章の大半を含む要素だけを変換し、記事のまわりのメニュー・ランキング・関連記事を除く。`metadata.mainContent.selector` には使ったセレクタが入る。どちらの要素も条件に合わず、ページ全体を変換したときは `null` になる。`null` が返るサイトでは、代わりに `cssSelector` を指定する。要素の選び方は [docs/reference.md](docs/reference.md#本文の自動選択) を参照。

`"omitJsonLd": true` を指定すると、ページの JSON-LD（著者や日付などの構造化データ）を除く。指定しないと、`cssSelector` や `mainContent` を使っても、`toMarkdown` が JSON のコードブロックとして Markdown に付け足す。

`/api/fetch` に `"multiPage": true` を指定すると、複数のページに分かれた記事で、URL のページに続くページも合計10ページまで読み、1つの Markdown にまとめる。`metadata.multiPage` には、読んだページと、最後のページまで届いたかどうかが入る。

```json
{
  "pages": ["https://example.com/article/100", "https://example.com/article/100?page=2"],
  "complete": true,
  "stopReason": "no_next_page"
}
```

途中で止まったときも、それまでに読んだ分をステータス 200 で返し、`complete` を `false` にする。応答に15秒以上かかることがある。次のページの探し方と `stopReason` の値は [docs/reference.md](docs/reference.md#複数ページの記事) を参照。

エラー (400 / 502 / 500):

```json
{ "error": { "message": "Access to private/reserved address is not allowed" } }
```

### 環境変数

`wrangler.toml` の `[vars]` または `wrangler secret` で設定する。Deploy ボタンでデプロイする場合は、どちらもデプロイ画面で設定できる。

| 変数名 | 設定方法 | デフォルト | 説明 |
| --- | --- | --- | --- |
| `AUTH_TOKEN` | デプロイ画面 / `wrangler secret put` | — | Bearer Token 認証用のシークレット (MCP・REST API 共通) |
| `ALLOW_IMAGE_CONVERSION` | デプロイ画面 / `wrangler.toml` `[vars]` | `"false"` | `"true"` で画像変換（有料・Workers AI Neurons 消費）を許可 |

## License

MIT
