# 0201 — A release carries what an install is made of

- Status: Accepted
- Date: 2026-12-12
- Amends: [0048](0048-versions-and-releases.md)

## Context

An install from the published image was put together by hand: two Compose
files fetched from the tag's tree, a third file with the image's digest,
and four options to give to every `docker compose` command ever after. The
rest of the guide is written without them, so each of its commands had to be
translated. Typed as written, `docker compose up -d` tried to build an image
from sources that are not there.

The scripts that back up, restore and move PostgreSQL were not part of it:
they asked for a checkout of the repository beside the install. They also
acted on `compose.yml` alone unless told otherwise. A restore that was not
given the same options as the stack started it again without its overlays:
the port of an instance kept behind a proxy was then published to everyone,
and its certificate was the instance's own.

## Decision

- **Each release carries `anygriddb.tar.gz`:** the Compose files an operator
  may run, `.env.example` and the scripts, in the repository's own layout.
  `scripts/release-archive.sh` makes it. `compose.yml` and
  `compose.managed.yml` name the release's image by its version and digest,
  and build nothing. Nothing else in them differs from the repository's.
- **An update is the same archive unpacked over the install.** It holds no
  `.env`, secret, certificate or backup, so it replaces none. What an
  operator changes goes into a Compose file of their own.
- **The files of a stack are named once**, in `.env`, by Compose's own
  `COMPOSE_FILE`. `docker compose` reads it there, and the scripts act on the
  stack that `docker compose` runs: they no longer choose `compose.yml` by
  themselves. `scripts/install.sh` names its overlay there too.
- **The archive is attested like the image.** It names the image by its
  digest, so that checking the archive checks both.
- **`compose.release.yml` and `compose.managed.release.yml` are removed.**
  `image-pin.env` stays on each release: the image's name and digest, for
  whoever deploys it by other means.
- **What is tested is what is shipped:** the check that starts each image
  (`scripts/smoke-image.sh`) installs it from that archive, and backs it up
  and restores it with the archive's scripts.

## Rejected

- **An installation script piped to a shell.** It would fill `.env` in one
  command. It would also run, as whoever pastes it, something they have not
  read. Five lines to fill in are worth that.
- **The image chosen by a variable of `.env`.** The next update would replace
  the files and keep the earlier image, without a word.
- **The image by its tag alone.** A tag can be moved; a digest cannot.

## Consequences

- An install made before 0.26.0 moves its `.env` into the new folder, once
  (`docs/operations.md`, Update AnyGridDB). The project keeps its name, and
  its volumes with it.
- A machine with no way out needs one more step: Docker does not keep an
  image's digest in the file it saves, so the guide checks it on the machine
  that pulls, then names the image by its tag.
