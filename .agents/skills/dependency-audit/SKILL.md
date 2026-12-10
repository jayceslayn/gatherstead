---
name: dependency-audit
description: Audit and update Gatherstead .NET, Nuxt, Astro, and CI/CD dependencies. Triage security advisories, check release compatibility, and verify package and workflow changes.
metadata:
  updated: "2026-12-10"
---

# Gatherstead Dependency Audit

Read the [dependency security policy](../../../docs/SECURITY-DEPS.md) before choosing updates. It defines routine release-age windows, security response deadlines, and emergency patch exceptions.

## 1. Repository layout

- The .NET solution contains the API, Data, Data.Setup, API tests, and Data tests. Each project commits a packages.lock.json file. Package versions are declared in project files; Central Package Management is not configured.
- Local .NET tools are pinned in .config/dotnet-tools.json. Keep dotnet-ef aligned with EF Core and the Swashbuckle CLI aligned with the Swashbuckle package.
- tools/FlagsCodegen is outside Gatherstead.sln. Check it separately when a dependency change affects its inputs or outputs.
- The Nuxt app in src/Gatherstead.Web and the Astro site in docs-site use independent pnpm installs and lockfiles. There is no root package.json; run pnpm commands from the relevant app directory.
- CI obtains each pnpm version from that app's packageManager field. Keep the field and its pnpm/action-setup configuration consistent.
- GitHub Actions and other CI/CD tools are dependencies. Review `.github/workflows/` and `.github/dependabot.yml` alongside the package projects on every routine audit.

## 2. Environment and audit commands

On Windows PowerShell, use pnpm.cmd. If Node or pnpm is not on PATH, load the repository's Node 24 version with fnm; avoid hardcoding an individual user's profile path.

Review advisories against the versions the repository actually uses.

- From src/Gatherstead.Web and docs-site, run pnpm audit --json.
- From the repository root, run dotnet list Gatherstead.sln package --vulnerable --include-transitive.
- Use pnpm outdated and dotnet list Gatherstead.sln package --outdated to identify direct updates, then check package registry metadata and publish times before applying stand-off windows.
- Check GitHub Actions and pinned tools against upstream releases and advisories as described under [CI/CD dependency review](#7-cicd-dependency-review).

Check full advisory ranges. An advisory may list disjoint affected ranges across major versions; do not infer safety from only the first range or from a declared version range. Review the resolved versions and the consumer path in each lockfile.

For registry checks, npm view <package> versions time --json provides versions and publish times. NuGet's flat-container index lists versions; registration metadata provides publish dates and dependency groups.

## 3. Compatibility checks

Resolve peer and runtime constraints before editing manifests:

- Nuxt upgrades can change the required Vite and test-tool majors. Check Nuxt, @nuxt/vite-builder, Vite, Vitest, and @nuxt/test-utils together against their current peer ranges.
- Check that Nuxt's active @nuxt/kit line is resolved consistently, and that unhead does not resolve incompatible duplicate majors. Use pnpm why before and after Nuxt upgrades.
- Treat FullCalendar core, Vue integration, and plugins as a peer-coupled set. Check every package's current peer and dependency ranges before changing a major.
- Keep Vue and its internal runtime/SSR renderer packages on the same exact release. Do not independently override `@vue/server-renderer`; Vue declares matching internal versions and a separate range can resolve a mismatched renderer.
- Keep @types/node aligned with the Node runtime used by local development and deployment.
- Microsoft.Data.SqlClient, Microsoft.Data.SqlClient.Extensions.Azure, and Microsoft.Data.SqlClient.AlwaysEncrypted.AzureKeyVaultProvider must use the same version. Keep that trio on a mutually supported major.
- Keep dotnet-ef on the EF Core tool-compatible release line. Keep the Swashbuckle CLI and ASP.NET Core package compatible.
- The current simple-git 4 package exposes the named simpleGit export. Nuxt DevTools 3.4.1 imports the removed default export, so the web project carries a pnpm patch at src/Gatherstead.Web/patches/@nuxt__devtools@3.4.1.patch. Remove it only after confirming the candidate upstream DevTools package uses the named export; then remove the patch registration and file, regenerate the lockfile, and pass a frozen install, `pnpm build`, and `pnpm run lint` from src/Gatherstead.Web.
- Current unresolved web advisories are listed in docs/SECURITY-DEPS.md. Recheck the live audit and registry before relying on that status; never force an unpublished fixed version.

Read the comments in each pnpm-workspace.yaml before changing an override. The web and docs dependency trees differ, so do not copy override lists between them.

## 4. Lockfile mechanics

| Command | Use |
|---|---|
| dotnet restore Gatherstead.sln | Regenerate locks after changing direct package versions; review each packages.lock.json diff. |
| dotnet restore Gatherstead.sln --force-evaluate | Re-resolve floating test-package versions when that is intended. |
| dotnet restore Gatherstead.sln --locked-mode | Verify the committed project and lockfile versions match. |
| pnpm install --frozen-lockfile | Verify each JavaScript manifest, workspace configuration, patch, and lockfile reproduce together. |

Commit each project-file change with its regenerated lockfile. Keep lockfile changes limited to the package trees being updated. Restore local tools after changing .config/dotnet-tools.json.

If API package changes could affect generated OpenAPI, build the API in Release and generate the document to a temporary path. Compare it with src/Gatherstead.Api/openapi.json. Review generated frontend types and flags separately if the contract changes; the repository generation script updates multiple artifacts.

## 5. Audit workflow

1. Review git status and understand existing changes before touching manifests.
2. Run NuGet and both pnpm advisory audits and check workflow dependencies. Record affected resolved versions, dependency paths, and jobs for the active task.
3. Triage security findings using the [security response deadlines](../../../docs/SECURITY-DEPS.md#security-response). Use exposure, reachability, impact, and credible evidence of exploitation. Prioritize potentially affected public API and Nuxt SSR paths, authentication and tenant-data access, and CI/CD jobs with deployment credentials or access to release artifacts.
4. For routine updates, check release age, compatibility, and upstream release notes across packages, actions, and pinned tools. For security fixes, start triage immediately, apply the faster applicable deadline as evidence changes, and use the narrowest release-age exception needed to meet it. Use a recorded, version-scoped pnpm exception and remove it once the release clears the age window.
5. Update the affected workflow references, tool pins, package manifests, and corresponding lockfiles. Regenerate lockfiles with the owning package manager.
6. Verify frozen pnpm installs in both JavaScript projects, NuGet locked restore, .NET build and tests, and the repository's frontend build/lint gates for package changes. The Nuxt build includes TypeScript checking through `nuxt.config.ts`. For docs-site changes, run its build and check scripts. For workflow changes, verify affected jobs as described below.
7. Re-run the relevant advisory checks and review the diff for unrelated changes. For urgent security work, track the owner and applicable deadlines. If a compatible fix is unavailable, verify the mitigation and record the next review time. Close the finding after verifying the fix in the running service or affected CI/CD job. Check the hosted runtime separately when affected.

## 6. Stop signals

- Locked NuGet restore or frozen pnpm install fails after the lockfiles are regenerated.
- A lockfile diff includes unrelated package trees or unexpectedly broad version movement.
- A high-severity advisory remains after an override change; inspect the actual resolved version and all dependency paths.
- A proposed fix depends on a version the registry does not publish.
- A Nuxt package change creates incompatible @nuxt/kit, unhead, Vite, or test-tool resolutions.
- Generated OpenAPI changes unexpectedly. Review the API contract and generated consumers before accepting the change.
- An action or tool upgrade needs broader permissions, a different deployment trigger, or a changed job contract. Surface the required change before proceeding with that upgrade.

## 7. CI/CD dependency review

- Review [CI/CD](../../../.github/workflows/ci-cd.yml), the [dependency audit](../../../.github/workflows/dependency-audit.yml), and [docs deployment](../../../.github/workflows/docs.yml) for `uses:` references and tools installed in workflow steps. Follow local actions and reusable workflows where used. Include runner images, SDKs, runtimes, package managers, and tools used only in CI, such as ReportGenerator.
- Use the weekly GitHub Actions Dependabot group as an input. Check upstream advisories and release notes for actions and separately pinned tools. Check runner and runtime support and compare action inputs, permissions, outputs, and artifacts before upgrading shared actions across workflows.
- For workflow changes, validate YAML and check the affected jobs. Include Azure OIDC authentication, migration, packaging, and deployment checks when those jobs change. Use a safe authorized environment for deploy-only verification and report any unverified steps.
- Check urgent alert coverage when auditing automation. Confirm advisory alerts reach a primary and backup maintainer, including weekends, and look for a daily audit of `main` as a backstop. Report gaps alongside the dependency findings.
