---
updated: 2026-12-29
---

# Dependency Security & Update Policy

This policy applies to the .NET solution, the Nuxt web app, the Astro docs site,
and the GitHub Actions and tools that build, audit, and deploy them.

## Update stand-off

| Update type | Minimum age before adoption |
|---|---:|
| Direct dependency, action, or tool patch | 3 days |
| Direct dependency, action, or tool minor update | 7 days |
| Direct dependency, action, or tool major update | 30 days, with changelog review |
| Transitive lockfile update | 3 days |
| Development dependency | Same window as other dependencies |

The windows reduce exposure to malicious releases and early regressions. A security
response may use the exception below.

### Enforcing the windows

Both JavaScript projects set pnpm's minimumReleaseAge to three days. pnpm applies
the setting to committed lockfiles as well as new resolutions.

If a security deadline requires an earlier update, verify the upstream fix and
document the exception in the security PR. Use `minimumReleaseAgeExclude` for the
exact fixed package version in the affected workspace and remove it once the
release clears the age window.

## Security response

Use the fastest applicable deadline. All times are elapsed hours or calendar days.

| Trigger | Contain within | Verify permanent fix within |
|---|---|---|
| Suspected or confirmed exploitation against Gatherstead | 1 hour | 24 hours |
| Applicable vulnerability with known exploitation elsewhere or a credible working exploit | 4 hours on exposed or high-risk surfaces, 24 hours elsewhere | 24 hours on exposed or high-risk surfaces, 48 hours elsewhere |
| Critical vulnerability without a known working exploit | 4 hours on exposed or high-risk surfaces | 48 hours on exposed or high-risk surfaces, 7 days elsewhere |
| High severity without a known working exploit | As needed | 72 hours on exposed or high-risk surfaces, 7 days elsewhere |
| Medium or low severity without a known working exploit | As needed | 7 days on exposed or high-risk surfaces, 14 days elsewhere |

Treat the public API and Nuxt SSR, authentication and tenant-data paths, and CI/CD
jobs with deployment credentials or access to release artifacts as exposed or
high-risk when the vulnerable code is plausibly reachable. Check the deployed
version and reachability during triage. Use vendor severity or CVSS when needed
(critical at 9.0 or above, high at 7.0–8.9), and escalate when the issue creates a
credible path to tenant-data exposure or deployment compromise. Use CISA KEV,
vendor statements, or credible security reporting as evidence of exploitation.

Start the containment clock at the first credible signal for the applicable tier.
The fix clock starts when a suitable fix is available or the tier is triggered,
whichever comes later. Keep any earlier deadline when the tier changes. Start
incident response immediately if exploitation against Gatherstead is suspected or
confirmed. If a suitable fix is unavailable, keep any immediate containment in
place and apply a verified ongoing mitigation within the fix window measured from
the trigger. Record the owner, affected surface, mitigation, and next review time
until a permanent fix is verified.

The emergency targets draw on the December 2026 [ASD vulnerability response
guidance](https://www.cyber.gov.au/ism/2026-12/guidelines-for-system-management#vulnerability-management).

## Emergency patch procedure

1. Create a branch named sec/<cve-id> from main.
2. Update the affected manifest and lockfile, workflow reference, or tool pin.
3. Run the relevant vulnerability audit and build/test or workflow checks.
4. Open a security PR with the advisory link, affected surfaces, deadlines, and
   the reason for any stand-off exception.
5. Merge after one reviewer when the required checks pass, then deploy through the
   standard pipeline.
6. Verify the fix in the running service or affected workflow. Confirm the deployed
   runtime separately when it is affected. Record the result in the security PR or
   incident record and update compatibility notes if the fix changes future work.

## Controls

- Commit pnpm lockfiles and NuGet packages.lock.json files. CI installs in frozen or
  locked mode.
- Keep pnpm allowBuilds lists minimal in
  [the web workspace](../src/Gatherstead.Web/pnpm-workspace.yaml) and
  [the docs workspace](../docs-site/pnpm-workspace.yaml).
- Each JavaScript app has its own pnpm install and lockfile. Keep overrides specific
  to that app's dependency graph.
- Review resolved versions with npm and NuGet advisory data; declared version ranges
  alone do not show whether the lockfile is vulnerable.

## Current dependency constraints

- The web app declares serialize-javascript directly and also overrides its
  transitive resolution. Keep those ranges synchronized and bounded below the next
  major version.
- Keep Vue and its internal runtime/SSR renderer packages on the same exact release.
  Do not independently override `@vue/server-renderer`; Vue declares matching
  internal versions, and a separate range can resolve an incompatible renderer.
- Keep the simple-git 4 override on a release that satisfies its advisory
  floor. When updating DevTools, check compatibility with the named `simpleGit`
  export.
- Microsoft.Data.SqlClient, its Azure extensions, and the Always Encrypted provider
  must use the same version. The Azure provider requires the matching SQL client
  major.
- Keep dotnet-ef aligned with the EF Core packages. Keep the Swashbuckle CLI aligned
  with the Swashbuckle ASP.NET Core package.
- Keep each workspace's advisory overrides bounded to compatible major versions;
  their comments describe the affected package and required floor.
- CI uses Node 26.15.1, a patch release on the Node 26 line that received the
  December security fixes. Verify the separately hosted runtime when assessing
  the [December Node advisories](https://nodejs.org/en/blog/vulnerability/december-2026-security-releases).

## Open .NET advisories

The API resolves `Microsoft.Bcl.Cryptography` 10.0.16 to address
[CVE-2026-128145](https://github.com/advisories/GHSA-jhxf-6qff-p2jg). This
security update was applied before the three-day stand-off to meet the response
deadline. The advisory also affects .NET runtimes through 10.0.15; the package
update does not patch the hosted runtime. Verify the deployed version separately.

## Open web advisories

The web workspace overrides `tar` to 8.x to address high-severity archive
advisories. Nitro's `@mapbox/node-pre-gyp` consumer still declares tar 7 and
requires [a tracked compatibility patch](../src/Gatherstead.Web/patches/@mapbox__node-pre-gyp@2.0.3.patch)
for tar 8's promise-based API. Keep the compatibility tests passing and remove
the patch only when the upstream consumer supports the resolved tar version.

The web audit detects seven advisories in `node-forge` 1.4.4 through Nuxt,
Nitro and `listhen`, including two high-severity findings. `listhen` uses Forge
for development HTTPS with local certificate material. The verified local
production bundle omits both packages. Keep the development listener local and
use trusted local certificates. The repository maintainer should recheck
the audit and verify `node-forge` 1.5.0 or a newer eligible fix starting
2026-12-30 at 18:30 UTC, when 1.5.0 clears the stand-off. The web audit and
dependency-review CI gates fail at high severity.
[GHSA-9qhm-wq3j-j774](https://github.com/advisories/GHSA-9qhm-wq3j-j774),
[GHSA-q5xr-2c22-5qfr](https://github.com/advisories/GHSA-q5xr-2c22-5qfr).

The web lockfile resolves `deepmerge` 4.3.1 through Nuxt's Nitro build chain.
GitHub withdrew the advisory and npm still lists 4.3.1 as the latest release.
[GHSA-gcqx-w48m-w2h4](https://github.com/advisories/GHSA-gcqx-w48m-w2h4).

## Automation and ownership

- [.github/dependabot.yml](../.github/dependabot.yml) manages weekly updates for
  NuGet, the web app, the docs site, and GitHub Actions.
- [.github/workflows/dependency-audit.yml](../.github/workflows/dependency-audit.yml)
  runs NuGet and pnpm audits on repository activity and daily on the default branch;
  dependency review runs on pull requests.
- Verify Dependabot alerts and security updates are enabled and route urgent GitHub,
  vendor, and exploitation alerts to a primary and backup maintainer, including
  weekends. Use a daily audit of `main` as a backstop for advisory detection.
- Include the actions and tool versions in `.github/workflows/` in routine update
  reviews. Check upstream releases for tools installed in workflow steps that
  Dependabot does not manage.
- CI reads each project's pnpm version from its packageManager field. Keep that
  field and the CI setup in sync.
- Pin local .NET tools in [.config/dotnet-tools.json](../.config/dotnet-tools.json).
- Maintainers review major-version migrations. Security exceptions belong in the
  security PR that uses them.
