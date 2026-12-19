# Web2MarkdownWithTags

## General Rules

- Write clean, readable code with minimal comments (comment only when intent is non-obvious)
- Prefer explicit over implicit
- Follow the conventions already established in this codebase
- All GitHub Actions must be pinned by full commit SHA, not by tag

## Toolchain Versions

- Pin runtime and package manager versions exactly, in each ecosystem's standard file: `.node-version`, `devEngines.packageManager` (or `packageManager`) in `package.json`, `.python-version`, `global.json`
- Use `mise.toml` only for tools that have no standard version file (e.g. Terraform, or a linter that CI runs), and pin those exactly too
- Do not loosen a pin to a major or minor range. Renovate opens the update PRs and CI checks them
- In CI, read versions from these files (e.g. `node-version-file`, `global-json-file`) instead of repeating them in workflows
- Declare every tool that the build, tests, or CI run, and only those. Do not rely on tools installed globally on a developer's machine

## Security

- Never commit secrets, API keys, or credentials
- Use environment variables or secret managers for sensitive values
- Validate all external input

## TypeScript / Cloudflare Workers 固有の規約

- TypeScript strict モード。`any` を使わない。やむを得ない場合は最小スコープの型を定義し、理由をコメントで残す。
- import は必ず拡張子 `.js` 付きで書く（例: `import { x } from "./shared.js"`）。ESM + bundler resolution のため。
- サービス層（`src/services/`）は例外を呼び出し元に投げず、`ServiceResult` 型を返す。
- ドキュメント（`README.md` / `docs/reference.md`）は英語セクションと日本語セクションの両方を更新する。

## パッケージ管理

- pnpm を使う。`pnpm-lock.yaml` が正。
- 依存の追加・バージョン変更は、Issue で明示的に指示された場合のみ行う。
- `dependencies` はランタイム依存のみ。テスト用ライブラリは `devDependencies` に入れる。

## ブランチ

- `main` から切り、`<type>/<内容>` と名付ける。`<type>` はコミットと同じ Conventional Commits の種類（`feat` / `fix` / `docs` / `build` / `ci` / `chore` / `refactor` / `test`）、`<内容>` は英小文字のケバブケース（例: `fix/tag-generation-model`）。AI エージェントのツールが自動で付ける名前（`copilot/…`、`claude/…`）はそのままでよい。

## 取り扱い注意のファイル

以下はセキュリティ・課金に直結する。変更する場合は、対応するテストも更新し、
PR の説明に変更理由を明記すること。

- `src/lib/validate-url.ts` — SSRF 対策
- `src/lib/image-gate.ts` — 意図しない Workers AI 課金の防止
- `wrangler.toml` のバインディング定義

## テスト

- vitest を使う。テストは対象ディレクトリの `__tests__/` に置く。
- 外部依存（`env.AI`、グローバル `fetch`、Puppeteer）は `vi.fn()` / `vi.stubGlobal()` でスタブする。
  実際のネットワークアクセスを伴うテストは書かない。
- `vi.stubGlobal()` を使ったら `afterEach` で `vi.unstubAllGlobals()` を呼ぶ。

## 完了前に必ず実行する

```bash
pnpm install --frozen-lockfile
pnpm lint
pnpm test
```

すべて成功していることを確認してから作業を完了とする。

## バージョン番号を記述するとき

`packageManager` フィールドや設定ファイルにバージョン番号を書く前に、必ず以下を確認する。

1. 今日の日付を確認する。
2. 該当パッケージの GitHub Releases ページ等で **その時点の最新安定版** を調べる。
3. 調べた最新バージョンを記述する。推測や以前の記憶だけで古いバージョンを書かない。

## リリース

- 版は SemVer。タグ `vX.Y.Z` と `package.json` の `version` をそろえる。
- 利用者から見える変更（REST API・MCP ツールの入出力、タグを生成するモデル、環境変数、デプロイの手順）が main に入ったら出す。依存の更新だけでは出さない。
- 互換性を壊す変更はメジャー、`feat` はマイナー、`fix` はパッチを上げる。前のリリースから複数の変更が入っていれば、1つのリリースにまとめてよい。
- Deploy ボタンと `wrangler deploy` は main をそのままデプロイする。リリースは配布物ではなく、何が変わったかの記録として出す。
- タイトルは `vX.Y.Z — <英語の要約>`。
- リリースノートは README と同じく、英語の節、日本語の節の順に併記する。それぞれ Added / Changed / Fixed（追加 / 変更 / 修正）に分け、項目に PR 番号を付ける。依存の更新は1行にまとめる。
- 手順
  1. `package.json` の `version` を上げる PR（`chore: vX.Y.Z をリリースする`）を作り、マージする。
  2. `gh release create vX.Y.Z --target main --title "..." --notes-file <ノート>` でタグとリリースを作る。

## Issue・PR

- 作業は Issue から始める。PR の本文の先頭に `Closes #N` を書く。Renovate の PR はこの限りでない。
- Issue・PR のタイトル、本文、コミットメッセージは日本語で書く。コード中の識別子やコマンドは英語のまま。
- PR のタイトルとコミットメッセージは Conventional Commits の形（`feat: …`）にする。種類はブランチ名と同じ。スカッシュマージで PR のタイトルがそのままコミットになる。Issue のタイトルには種類を付けない。
- Issue の本文は、背景（または症状・原因）、対応（チェックリスト）、やらないこと、の順に書く。PR の本文は、何を解決するか、変更、確認（実行したコマンドと足したテスト）の順に書く。
- 公開リポジトリなので、誰にでも当てはまる問題と設計の理由を書く。個人の事情、ほかのリポジトリの名前や数字、本人しか開けない URL（チャット履歴、個人のクラウドストレージなど）は書かない。
