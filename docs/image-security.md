# Image security: scan, watch and SBOM

Frontdoor ships as a Docker image. Three automated checks look at what is
inside that image: the Debian packages and the production `node_modules`, and
Image watch also checks the Node.js runtime. This page says what each check does and what to do when one of
them complains.

| Check | Where | When | What it does on a finding |
| --- | --- | --- | --- |
| Image scan | `docker` job in `.github/workflows/ci.yml` | Every pull request and every push to `main` | Fails the job |
| Image watch | `.github/workflows/image-watch.yml` | Every night, and by hand from **Actions → Image watch** | Opens or updates one issue labelled `security` |
| SBOM | `sbom` and `sbom-attach` jobs in `.github/workflows/docker-publish.yml` | Every published release | Nothing: it attaches the inventory to the release |

All three use [Trivy](https://trivy.dev), at the version pinned in the
workflows.

## The rule

A finding counts when all of these are true:

- its severity is **High** or **Critical**;
- a **fix is available** (a fixed version of the package exists);
- it is **not in the allowlist**, `.trivyignore.yaml`.

High and Critical findings without a fix are listed in the CI job summary, for
information. They never fail a job and never open an issue: there is nothing to
bump.

## When the image scan fails on your pull request

The scan looks at the whole image, so it can fail for a vulnerability published
yesterday in a package your pull request never touched. You did nothing wrong.

1. Open the failed `docker` job and read the table: vulnerability, package,
   installed version, fixed version.
2. Find where the package comes from:
   - **A Debian package** (`libssl3`, `zlib1g`, …). The image build already
     applies the Debian security updates, so a new run normally picks the fix
     up: re-run the job. If it still fails, the fix is not in the Debian
     archive yet.
   - **An npm dependency** (the path is under `node_modules`). Update the
     dependency, in its own pull request.
3. If the finding has nothing to do with your change, say so in the pull
   request and open an issue, or mention the open `Image watch` issue. A
   maintainer fixes it on `main`; then update your branch.
4. If the vulnerable code cannot be reached in Frontdoor, a maintainer can add
   it to the allowlist (below). This is a decision for a maintainer, not a way
   to get a pull request green.

To run the same scan on your machine:

```bash
docker build --no-cache-filter runtime -t frontdoor:local .
trivy image --scanners vuln --severity HIGH,CRITICAL --ignore-unfixed \
  --ignorefile .trivyignore.yaml frontdoor:local
```

## The allowlist

`.trivyignore.yaml` lists the findings that were examined and do not affect
Frontdoor. Both the image scan and the image watch read it.

```yaml
vulnerabilities:
  - id: CVE-0000-00000
    statement: The vulnerable function is only reachable from the CLI, which the image never runs.
    expired_at: 2027-03-31
```

Rules for an entry:

- **`statement` says why Frontdoor is not affected.** "Not exploitable" is not
  a reason; "the parser is only used by `npm pack`, and npm is not in the
  image" is one.
- **`expired_at` is at most 90 days ahead.** After that date Trivy reports the
  finding again and it has to be examined again. Trivy does not enforce the 90
  days; reviewers do.
- **One entry per vulnerability**, added in a pull request of its own, with a
  `Security` entry in the CHANGELOG.
- **Remove the entry** as soon as the fix is in the image.

## When Image watch opens an issue

The nightly job scans the published `:latest` image and the `:X.Y` of the
latest release. It keeps at most two issues open, both labelled `security`.

**"Image watch: fixable vulnerabilities in published images"** means that an
image people are running has a High or Critical vulnerability with a fix
available. The issue lists each vulnerability, the package, the installed and
fixed versions and the affected tags. The job updates the table when the
findings change and closes the issue when none is left.

The issue also gets a **"Newer Node.js release"** row when the image runs a
Node.js older than the newest release of the same major line on
[nodejs.org](https://nodejs.org/dist/index.json). Trivy cannot see Node.js: the
official image installs it from the nodejs.org tarball, not as a Debian
package, so the image scan in CI never reports it. The row compares with the
newest release, not the newest one flagged `security`, because the flag is not
reliable (26.15.1 fixed CVE-2026-143945 and is not flagged). So the row also
appears after a patch release without security fixes: check the
[Node.js vulnerability blog](https://nodejs.org/en/blog/vulnerability) before
deciding. To fix it, bump `NODE_IMAGE` in the `Dockerfile` following the
release rule in `.claude/CLAUDE.md` (exact `node:X.Y.Z-bookworm-slim` tag,
`engines` in `package.json`, a `Security` entry in the CHANGELOG). The
allowlist does not apply to this row.

For a maintainer:

1. Decide per finding: fix it (see step 2 of the section above) or add it to
   the allowlist.
2. Cut a patch release. The job never rebuilds or publishes anything: an image
   only changes through a release with a CHANGELOG entry.
3. The issue closes by itself the night after the fixed image is published. To
   check sooner, run the workflow by hand.

**"Image watch: the nightly scan is failing"** means the scan could not run
(the registry or the vulnerability database could not be reached, or the
workflow is broken), so the published images are **not being checked**. Open
the linked run, fix the cause and run the workflow by hand. The issue closes
by itself at the first run that succeeds.

These issues list public CVEs in third-party packages. They are not the place
to report a vulnerability in Frontdoor itself: for that, see
[SECURITY.md](../SECURITY.md).

## The SBOM

Each GitHub release carries `frontdoor-vX.Y.Z.cdx.json`, a
[CycloneDX](https://cyclonedx.org) inventory of every package in the released
image. Use it to answer "is my installed version affected by this new CVE?"
without pulling the image:

```bash
trivy sbom frontdoor-v1.7.2.cdx.json
```

Any tool that reads CycloneDX works as well.

## Design notes for maintainers

- **The runtime stage is never taken from the build cache.** The final stage of
  the `Dockerfile` is named `runtime`, and both workflows build it with
  `no-cache-filters: runtime`. Without it, the layer that runs
  `apt-get upgrade` would be reused from the day it was first built, and Debian
  fixes published later would not reach the image. Keep the option if you
  change the build steps.
- **Trivy never runs with a token that can write to the repository.** The
  `sbom` job writes the file with a read-only token; `sbom-attach` uploads it
  and runs nothing but `gh`. Keep the two apart.
- **npm is not in the image.** Frontdoor runs with plain `node`. Commands in a
  running container use the `node` form, for example
  `docker compose exec -u frontdoor frontdoor node server/scripts/prewarmAvatars.js`.
- **Updating Trivy.** The version is pinned in three places: `ci.yml`,
  `image-watch.yml` and `docker-publish.yml`. Change all three together. The
  `setup-trivy` action is pinned by commit SHA and Dependabot proposes its
  updates; the Trivy version itself is not tracked by Dependabot.
