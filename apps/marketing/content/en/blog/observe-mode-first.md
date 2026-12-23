---
title: 'Observe mode first, always'
description: 'Why every Code Zero run starts read-only, and why promoting to fix mode is a decision you make in policy, not in a prompt.'
date: '2026-08-06'
author: 'Code Zero contributors'
authorInitials: 'CZ'
tag: 'safety'
---

The best question about autonomous fixing is this one: _what stops it from breaking my
repository?_ The honest answer is that nothing should have to stop it, because it should never have
started with write access.

Observe mode is the default. It reads the checkout and its diff, and tests each
finding against the evidence. It does not reproduce the problem and it does not run the
repository's checks. It reports what it found, with the evidence. Nothing touches a file until
your repository policy allows it, and that policy is reviewed and merged like any other change to
your codebase.

That ordering matters more than any individual safeguard. A reviewer who has seen a week of
observe-mode findings knows how well the agent reads the codebase, before it ever has write access. Trust is earned from evidence, not asserted by a changelog.

## What a first week looks like

Point it at a backlog of stale review comments. Let it validate each one against the actual
checkout: some it will confirm with cited evidence, some it will reject with the reasons listed,
some it will mark inconclusive for a human. At the end of the week you have a triaged backlog and a
decision to make — and by then it's an informed one.
