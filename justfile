ai_review_ci_schema_version := "1"
ai_review_ci_profile := "bun-playwright"
ai_review_ci_ref := "main"
ai_review_ci_release_channel := "main"
ai_review_ci_workflow_template_version := "1"
ai_review_ci_local_delegation := "global-justfile"
ai_review_ci_default_branch := "main"

[private]
test-commit:
    @just -f ~/ai-review-ci/justfiles/bun.just -d . test-commit

[private]
test-push:
    @just -f ~/ai-review-ci/justfiles/bun.just -d . test-push

[private]
test-ci:
    @just -f ~/ai-review-ci/justfiles/bun.just -d . test-ci

[private]
app-boot:
    @just -f ~/ai-review-ci/justfiles/bun.just -d . app-boot

[private]
build:
    bun run build

[private]
dev:
    bun run dev:full

[private]
api:
    bun run api

[private]
diagnostic-live-vite-deps:
    bun run diagnostic:live-vite-deps

[private]
diagnostic-live-zotero-doctor:
    bunx tsx src/server/liveDiagnostics.ts doctor

[private]
diagnostic-live-resolvers:
    bunx tsx src/server/liveDiagnostics.ts resolvers

[private]
diagnostic-live-zotero-add-item:
    bunx tsx src/server/liveDiagnostics.ts add-item

[doc("Run one test file or an exact case in that file.")]
test-file file case="":
    @ai-test-focus --runner {{if file =~ "^(./)?tests/e2e/" { "playwright" } else { "vitest" }}} --file {{quote(file)}} {{if case == "" { "" } else { "--case " + quote(case) }}}
