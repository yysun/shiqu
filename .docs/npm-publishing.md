# npm release

The public package is **`@apprun/shiqu`**, with command **`shiqu`**. The generated tarball includes the browser runtime and the source checkout’s tracked classical originals, story cards and licenses. A separate optional resource release distributes `shiqu-classics-vectors.zip`.

## Build and verify

Use the versions pinned by `.nvmrc` and `package.json`:

```bash
nvm use
pnpm install --frozen-lockfile
pnpm run npm:check
pnpm build:npm
pnpm npm:smoke
```

`build:npm` creates `outputs/npm/package/` and `outputs/npm/apprun-shiqu-<version>.tgz`. The staged manifest derives its public name from root `publishConfig.name`, version/engines from the root manifest, and dependencies from the backend bundle's external imports. It has no development dependencies or install/build hooks. The default tarball excludes precomputed vectors, `.env`, local databases/media, source maps, desktop resources, and checkout metadata.

`npm:smoke` installs the actual tarball into a temporary directory using pnpm, then invokes the installed executable directly from an unrelated directory. It needs access to the npm registry or a populated pnpm store. It checks the packaged assets/book sources, HTTP/API, configuration, persistence after restart, desktop-compatible library discovery, first-run non-interactive errors, access boundaries, and clean shutdown without invoking a generation provider. Pass a tarball path to check a specific artifact:

```bash
pnpm npm:smoke /absolute/path/to/apprun-shiqu-0.9.0.tgz
```

Use `pnpm npm:smoke --offline` when the dependencies are already in the pnpm store.

## Prepare and verify the optional vector release

Keep `classicsVersion` in the root manifest when an application update keeps the corpus and embedding model. Change it for a new vector release and commit the version and corpus before preparation. An application package can build and publish while its optional vectors are unavailable.

Use the pinned local Ollama with `qwen3-embedding:0.6b`. A complete, previously prepared SQLite for the same corpus and model can be reused. The script checks coverage against the committed originals and story cards.

```bash
nvm use
pnpm install --frozen-lockfile
work="$(mktemp -d)"
pnpm exec node scripts/build-classics-vectors.mjs "$work/story-card-vectors.sqlite"
pnpm exec node scripts/build-classics-package.mjs prepare "$work/assets" "$work/story-card-vectors.sqlite"
pnpm exec node scripts/build-classics-package.mjs verify "$work/assets" "$work/assets/classics-release.json"
cp "$work/assets/classics-release.json" .github/classics-release.json
```

Commit the receipt. It records the preparation commit, corpus, model and ZIP digest. Verification checks that the preparation commit is an ancestor of the candidate, that `data/library` is unchanged between them, and that the book version resolved at the preparation commit matches the candidate. From the candidate containing that receipt, stage the ZIP and checksum as the only assets in a separate draft:

```bash
version="$(node -p 'require("./package.json").classicsVersion')"
tag="classics-v$version"
candidate="$(git rev-parse HEAD)"
gh release create "$tag" --draft --target "$candidate" --latest=false \
  --title "Shiqu classics vectors $version" --notes "Optional story-card vectors for local Ollama." \
  "$work/assets/shiqu-classics-vectors.zip" "$work/assets/SHA256SUMS.txt"
gh release view "$tag" --json databaseId --jq .databaseId
```

Run [**Verify classics vector release**](../.github/workflows/classics-vectors.yml) on that candidate with the draft's numeric ID. The job verifies the draft and asset IDs, candidate commit, checksums, corpus, model and row coverage without Ollama. Before publishing, compare the current draft and asset IDs and digests against that run. Keep the vector release out of Latest so the updater and desktop download links continue to find application installers. Run the following command only after approving this resource release:

```bash
gh release edit "$tag" --draft=false --latest=false
```

`npm:smoke --vectors=/absolute/path/to/shiqu-classics-vectors.zip` checks optional installation through the installed package against a local matching Ollama model.

## Publish from GitHub Actions

Set the intended release version in the root `package.json` and update `CHANGELOG.md`. For a shared CLI / desktop release, keep `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, and the `shiqu-desktop` entry in `src-tauri/Cargo.lock` at the same version.

Once [the workflow](../.github/workflows/publish-npm.yml) is on GitHub, a maintainer can configure **Trusted publishing** in the npm settings for `@apprun/shiqu`. Select GitHub Actions, enter owner `yysun`, repository `shiqu`, and workflow filename `publish-npm.yml`. Leave the environment field blank and enable direct publishing with `npm publish`. Complete the first successful publish within two days of creating the binding. See [npm's setup instructions](https://docs.npmjs.com/trusted-publishers/).

Run **Desktop release** manually for candidate installers. After the candidate passes signoff, prepare its application Release draft for the exact candidate SHA. The tagged workflow verifies that draft and its installer checksums before publication. Qualify the candidate with the full automatic regression suite before tagging. Push a new `vX.Y.Z` tag from a checkout with the local pre-push hook installed. The hook runs `pnpm release:check` against the tagged commit in an isolated checkout. GitHub Actions checks the tag against the package version, builds and smoke-tests the CLI tarball. It waits for the application Release and its checksums before publishing the tarball with OIDC. Check both workflows for a shared release. After the first publish, verify `npm view @apprun/shiqu@X.Y.Z dist.integrity` against the SHA-512 digest of the tarball uploaded by the workflow.

## Publish locally

Before publishing locally, verify that the application Release is public. Commit the release changes and use the configured publication branch (pnpm defaults to `main`). The release command retains pnpm's clean-working-tree and branch checks, including for dry runs. Authenticate to npm with an account authorized to publish under `@apprun`, then use the local release command:

```bash
pnpm run npm:publish
```

It runs `npm:check` (typecheck, lint and two critical service tests), builds a fresh tarball, smoke-tests that exact artifact, then publishes it. The automatic smoke selection covers production state-machine behavior and publication guards. CLI startup, settings, fault matrices, PTY onboarding and the safety integrity smoke remain available through `pnpm test:startup`, `pnpm test:safety` and `pnpm test:assurance`; they do not block npm publication. Any automatic smoke failure stops the sequence before publication. The tarball path comes from the current package name/version; an older manually selected artifact is not reused. The checks use temporary databases/homes and fake provider keys, never the user's existing library or settings. The on-demand startup suite needs Python 3.9+ for terminal tests on Linux/macOS; POSIX PTY tests are explicitly skipped on Windows.

To run only the checks, without building or publishing:

```bash
pnpm run npm:check
```

To perform the complete preparation and an npm publish dry run:

```bash
pnpm run npm:publish --dry-run
```

Package-name ownership, existing registry versions, and npm authentication remain the local publisher's responsibility. Root `pnpm publish` is intentionally blocked by `private: true`; publishing the generated tarball directly bypasses this local release command. The consumer package contains no release/install hooks.

Consumer commands and configuration are in [the npm README](../npm/README.md), which becomes the release package's README. After publication, users can run `npx @apprun/shiqu` with Node 24; `pnpm dlx @apprun/shiqu` is an equivalent option for pnpm users. Library selection follows the shared desktop/CLI settings database, migrating a prior CLI directory JSON when needed, otherwise finding or asking. First provider setup saves a profile with hidden API-key input; `--configure` and `--reset-providers` manage the shared settings. Non-interactive fresh runs require an explicit library and complete provider environment (or read-only).
