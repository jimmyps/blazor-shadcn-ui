# Release Guide

This document describes the automated NuGet publishing system for NeoUI.

## Overview

NeoUI uses a **monorepo with independent package versioning**. Each of the five packages can be released independently with its own version number:

- **NeoUI.Blazor.Primitives** - Headless UI primitives
- **NeoUI.Blazor** - Styled components
- **NeoUI.Icons.Lucide** - Lucide icon library
- **NeoUI.Icons.Heroicons** - Heroicons library
- **NeoUI.Icons.Feather** - Feather icon library

## v4.5.6 patch coordination

Publish **4.5.6 for both NeoUI.Blazor.Primitives and NeoUI.Blazor**. Components needs the new shared browser sheet support in Primitives. Tag the merged, verified main commit for both packages. Publish Primitives and verify it is available on NuGet before tagging Components.

```bash
./scripts/release-primitives.sh 4.5.6
./scripts/release-components.sh 4.5.6
```

The tags are `primitives/v4.5.6` and `components/v4.5.6`. Icon packages keep their existing versions.

## v4.5.3 Components patch

Publish **NeoUI.Blazor 4.5.3** for pristine delayed input binding and its demo.
Primitives remains **4.5.2**: this patch changes only the Components input adapter,
and the existing package dependency is unchanged. Merge the approved patch with green
CI, verify the merged main source, then publish Components from that commit:

```bash
./scripts/release-components.sh 4.5.3
```

Tag: `components/v4.5.3`. Do not create a Primitives or icon tag for this patch.

## v4.5.2 patch coordination

Publish **4.5.2 for both NeoUI.Blazor.Primitives and NeoUI.Blazor**. Components 4.5.2
requires Primitives 4.5.2 for the shared pointer-opening focus correction. Merge the
approved patch with green CI, verify the source commit, publish Primitives and wait for
public NuGet availability before publishing Components from that same source.

```bash
./scripts/release-primitives.sh 4.5.2
./scripts/release-components.sh 4.5.2
```

Tags: `primitives/v4.5.2` and `components/v4.5.2`. Icon package versions are unchanged.

## v4.5.1 patch coordination

Publish **4.5.1 for both NeoUI.Blazor.Primitives and NeoUI.Blazor**. Components 4.5.1
requires Primitives 4.5.1 so installations receive the shared mobile hover-controller fix.
Merge the approved patch with green CI, verify the source commit, publish Primitives and
wait for public NuGet availability before publishing Components from that same source.

```bash
./scripts/release-primitives.sh 4.5.1
./scripts/release-components.sh 4.5.1
```

The tag names are `primitives/v4.5.1` and `components/v4.5.1`. Icon packages retain their
independent versions. See the [changelog](CHANGELOG.md) for the patch scope.

## v4.5.0 release coordination

Released **4.5.0 for both NeoUI.Blazor.Primitives and NeoUI.Blazor** on 2026-10-24.
Both tags identify merged commit `1f32a3e4fb238be12433fc62cadd1e98775b14d7`.
The [Primitives publish run](https://github.com/jimmyps/blazor-shadcn-ui/actions/runs/40077402790)
and [Components publish run](https://github.com/jimmyps/blazor-shadcn-ui/actions/runs/40077710818) succeeded.
Primitives was verified available before Components publication.
The tag prefixes and independent versioning infrastructure are unchanged; this release
coordinates the two UI packages because Components requires Primitives 4.5.0.
Icon packages keep their own versions and are not part of this version alignment.

After the approved changes are merged and CI is green, publish Primitives first and wait
for its package to become available before publishing Components:

```bash
./scripts/release-primitives.sh 4.5.0
./scripts/release-components.sh 4.5.0
```

These use `primitives/v4.5.0` and `components/v4.5.0`. Verify that each tag identifies the
intended approved source commit; creating/pushing tags starts publication. Documentation
updates and the PR alone do not publish packages. Development builds remain tag-derived
prereleases until those release tags exist.

See the [v4.5.0 upgrade guide](docs/upgrading-to-4.5.md),
[interaction adoption guide](docs/browser-interactions.md) and [changelog](CHANGELOG.md)
for staged family defaults, form synchronization, compatibility changes and support limits.

## Quick Start

To release a package, simply run the appropriate script:

```bash
./scripts/release-primitives.sh 1.0.0-beta.4
./scripts/release-components.sh 1.1.0-beta.2
./scripts/release-icons-lucide.sh 1.0.3
./scripts/release-icons-heroicons.sh 1.0.0-beta.1
./scripts/release-icons-feather.sh 1.0.0-beta.1
```

That's it! The rest is automated.

## How It Works

### 1. Release Scripts (`scripts/`)

Each package has a dedicated release script that:

1. **Validates** the version format (semantic versioning)
2. **Checks** for uncommitted changes (prevents dirty releases)
3. **Confirms** with you before proceeding
4. **Creates** a git tag (e.g., `primitives/v1.0.0-beta.4`)
5. **Pushes** the tag to GitHub

### 2. Git Tag Naming Convention

Tags follow the pattern: `<package>/v<version>`

Examples:
- `primitives/v1.0.0-beta.4`
- `components/v1.1.0-beta.2`
- `icons-lucide/v1.0.3`
- `icons-heroicons/v1.0.0-beta.1`
- `icons-feather/v1.0.0-beta.1`

### 3. MinVer Versioning

Each project uses [MinVer](https://github.com/adamralph/minver) to automatically calculate the package version from git tags.

**Configuration** (in each `.csproj` file):
```xml
<MinVerTagPrefix>primitives/v</MinVerTagPrefix>  <!-- or icons-lucide/v, etc. -->
<MinVerDefaultPreReleaseIdentifiers>beta.0</MinVerDefaultPreReleaseIdentifiers>
```

**How it works:**
- Tag `primitives/v1.0.0-beta.4` → Version `1.0.0-beta.4`
- Tag `icons-lucide/v1.0.3` → Version `1.0.3`
- Tag `components/v2.0.0` → Version `2.0.0`
- No matching tag → Version `0.0.0-beta.0.<commit-count>`

### 4. GitHub Actions Automation

When a tag is pushed, GitHub Actions automatically:

1. **Detects** which package to build (from tag prefix)
2. **Restores** dependencies
3. **Builds** the project (Release configuration)
4. **Packs** the NuGet package (MinVer sets version automatically)
5. **Verifies** the package version matches the tag
6. **Publishes** to NuGet.org

**Workflows:**
- `.github/workflows/nuget-publish.yml` - Triggered by tag pushes
- `.github/workflows/ci.yml` - Runs on all PRs and pushes to main

## Versioning Strategy

### Independent Versioning

Each package can have a different version number:

```
NeoUI.Blazor.Primitives       1.2.0
NeoUI.Blazor       1.1.5
NeoUI.Icons.Lucide     1.0.3
NeoUI.Icons.Heroicons  1.0.0-beta.1
NeoUI.Icons.Feather    1.0.0-beta.1
```

This allows you to:
- Release bug fixes for one package without bumping others
- Evolve packages at different paces
- Clearly communicate changes to consumers

### Semantic Versioning

Follow [Semantic Versioning](https://semver.org/):

- **Major** (1.0.0 → 2.0.0): Breaking changes
- **Minor** (1.0.0 → 1.1.0): New features (backward compatible)
- **Patch** (1.0.0 → 1.0.1): Bug fixes (backward compatible)
- **Pre-release** (1.0.0-beta.1): Beta versions

### Beta Releases

For beta versions, use the format: `X.Y.Z-beta.N`

Examples:
- `1.0.0-beta.1` - First beta
- `1.0.0-beta.2` - Second beta
- `1.0.0` - Stable release

## Release Checklist

Before releasing a package:

1. ✅ **All changes committed** - No uncommitted files
2. ✅ **Tests passing** - Run `dotnet build` and verify
3. ✅ **README updated** - Document new features/changes
4. ✅ **Version decided** - Choose appropriate semantic version
5. ✅ **NuGet Trusted Publishing configured**

## NuGet Trusted Publishing

The NuGet.org policy for package owner `jimmyps` trusts GitHub Actions in
`jimmyps/blazor-shadcn-ui` with workflow file `nuget-publish.yml` and an empty
Environment field. The publish job uses GitHub OIDC to obtain a temporary
NuGet API key just before upload.

To recover an unpublished release whose tag already exists, run the workflow
from `main` with its package and version. The workflow checks out the existing
release tag and verifies it points to a commit on main.

```bash
gh workflow run nuget-publish.yml --ref main -f package=components -f version=4.5.4
```

## Monitoring Releases

### GitHub Actions Dashboard

Monitor releases at: https://github.com/blazorui-net/ui/actions

Each release creates a workflow run showing:
- Build logs
- Pack output
- Publish status
- Direct link to NuGet package

### NuGet.org

Packages appear at:
- https://www.nuget.org/packages/NeoUI.Blazor.Primitives
- https://www.nuget.org/packages/NeoUI.Blazor
- https://www.nuget.org/packages/NeoUI.Icons.Lucide
- https://www.nuget.org/packages/NeoUI.Icons.Heroicons
- https://www.nuget.org/packages/NeoUI.Icons.Feather

**Note:** It may take 5-10 minutes for packages to appear on NuGet.org after publishing.

## Troubleshooting

### Script says "uncommitted changes"

```bash
git status
git add .
git commit -m "Your commit message"
```

### Version format error

Ensure version follows semantic versioning:
- ✅ `1.0.0`
- ✅ `1.0.0-beta.1`
- ✅ `2.1.3-alpha.2`
- ❌ `v1.0.0` (no 'v' prefix)
- ❌ `1.0` (must have three parts)

### Tag already exists

Delete the tag if you need to recreate it:

```bash
# Example for primitives
git tag -d primitives/v1.0.0-beta.4
git push origin :refs/tags/primitives/v1.0.0-beta.4

# Example for icons
git tag -d icons-lucide/v1.0.3
git push origin :refs/tags/icons-lucide/v1.0.3
```

### Package version mismatch

This usually means the git tag doesn't match the MinVer configuration.

Check:
1. Tag format: `icons-lucide/v1.0.3` (note the prefix)
2. MinVerTagPrefix in `.csproj`: `<MinVerTagPrefix>icons-lucide/v</MinVerTagPrefix>`

### GitHub Actions failing

Check:
1. The Trusted Publishing policy matches the repository, workflow filename and NuGet username
2. Build succeeds locally: `dotnet build -c Release`
3. Workflow logs for specific errors

## Manual Release (Fallback)

If automation fails, you can release manually:

```bash
# Build and pack
dotnet pack src/NeoUI.Blazor.Primitives/NeoUI.Blazor.Primitives.csproj -c Release -o ./packages

# Publish to NuGet
dotnet nuget push ./packages/NeoUI.Blazor.Primitives.*.nupkg --api-key YOUR_API_KEY --source https://api.nuget.org/v3/index.json
```

**Note:** Manual releases won't have the git tag versioning benefits.

## Best Practices

1. **Release often** - Small, frequent releases are better than large infrequent ones
2. **Test before releasing** - Always run `dotnet build` locally first
3. **Document changes** - Update README or CHANGELOG for significant changes
4. **Use pre-release versions** - Use `-beta.X` suffix until stable
5. **Coordinate dependencies** - If Components depends on new Primitives features, release Primitives first

## Development Workflow

### Working on a feature

```bash
git checkout -b feature/my-new-feature
# Make changes
dotnet build
git commit -m "Add new feature"
git push origin feature/my-new-feature
```

### Releasing the feature

```bash
git checkout main
git merge feature/my-new-feature
git push origin main

# Release with new version
./scripts/release-primitives.sh 1.1.0
```

## CI/CD Pipeline

### Continuous Integration (`.github/workflows/ci.yml`)

Runs on every PR and push to main:
- Builds all projects
- Runs tests (if any)
- Creates NuGet packages (as artifacts)
- Verifies package creation

**Purpose:** Ensure code quality and catch issues early

### Continuous Deployment (`.github/workflows/nuget-publish.yml`)

Triggered by tag pushes:
- Builds specific package
- Publishes to NuGet.org
- Only runs for tagged releases

**Purpose:** Automate releases and reduce human error

## Additional Resources

- [MinVer Documentation](https://github.com/adamralph/minver)
- [Semantic Versioning](https://semver.org/)
- [NuGet Package Publishing](https://learn.microsoft.com/en-us/nuget/nuget-org/publish-a-package)
- [GitHub Actions Documentation](https://docs.github.com/en/actions)

---

**Questions or Issues?**

If you encounter problems with the release system, check:
1. This guide's Troubleshooting section
2. GitHub Actions workflow logs
3. Open an issue on the repository
