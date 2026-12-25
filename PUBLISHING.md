# Publishing

Releases are tag-driven. A local script bumps the versions, tags and pushes, and GitHub Actions builds and publishes.

| What | Script | Trigger | Workflow |
| --- | --- | --- | --- |
| `@seatjs/core`, `@seatjs/designer`, `@seatjs/cli` (bin `seatjs`), `@seatjs/embed` to npm | `scripts/release.sh` | `v*.*.*` tag | [.github/workflows/release.yml](.github/workflows/release.yml) |

All packages share one version and are released together.

## 1. Check

Start from a clean tree on `main`, with typecheck, tests and size budgets passing:

```bash
pnpm -r typecheck && pnpm -r test
pnpm -r size
```

## 2. Release

```bash
scripts/release.sh 0.1.0        # asks for confirmation; add --yes to skip
```

The script:

1. Checks that the version is valid semver, newer than the current one and not already tagged, and that the working tree is clean.
2. Bumps `packages/core`, `packages/designer`, `packages/cli` and `packages/embed` to that version.
3. Commits `chore(release): vX.Y.Z`, tags `vX.Y.Z`, and pushes the branch and the tag.

## 3. Publish (automatic)

The tag runs the **Release** workflow. It:

1. Builds every package.
2. Copies `LICENSE` into each package.
3. Rewrites `workspace:` dependencies to the real core version.
4. Publishes core, then designer, CLI and embed, each with `--provenance`.

Auth is npm Trusted Publishing (OIDC), configured on npmjs.com for this repo, `release.yml` and the `public` environment. There is no `NPM_TOKEN` and no `npm login`.

A version that is already on npm is skipped, so a failed run can be retried safely. Re-run the job, or start **Release** from the Actions tab (`workflow_dispatch`).

## 4. Verify

```bash
npm view @seatjs/core version
npm view @seatjs/designer version
npm view @seatjs/cli version
```

The jsDelivr and unpkg URLs pick up the new version on their own.
