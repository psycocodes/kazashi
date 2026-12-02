# Kazashi

A post-quantum public log for firmware releases: devices install only what everyone can see in the log. Built for the QoreChain "Build Before Q-Day" hackathon.

## Language

**Vendor**:
The party that builds firmware and holds the release key.
_Avoid_: Publisher, submitter, operator, manufacturer

**Release entry**:
One signed record of a build: image hash, version, minimum allowed version and key epoch.
_Avoid_: Release record, manifest

**Release pack**:
A batch of release entries posted to the log together.
_Avoid_: Batch, bundle

**Checkpoint**:
The log's signed state at a point in time (sequence number, accumulator, root, time), cosigned by witnesses.
_Avoid_: Snapshot, tree head

**Witness**:
A bonded party that re-reads the chain and cosigns checkpoints.
_Avoid_: Validator, notary

**Watcher**:
Anyone who monitors the log for unexpected entries and raises an alarm.
_Avoid_: Monitor, auditor

**Watchtower**:
The Protocol Builders track's required component. Kazashi satisfies it with the watcher; the word is used only for the track requirement.
_Avoid_: Using it as a synonym for watcher

**Device**:
The verifier that decides whether a release image is installed.
_Avoid_: Client, endpoint

**Trust level**:
How strongly an artifact is backed by the log: Level 2 (vendor-native, signed by the vendor's post-quantum key), Level 1 (observed and notarized by watchers without the vendor), Level 0 (not in the log).
_Avoid_: Score, rating, verified/unverified

**Observed entry**:
A Level 1 entry recording the hash and classical signature a watcher saw for an artifact whose vendor does not use Kazashi.
_Avoid_: Mirror entry, unofficial entry

**Artifact**:
Any file Kazashi can log and check: firmware image, OS update, package or agent skill.
_Avoid_: Binary, asset, release (when the file itself is meant)

**Key handover**:
The ceremony where a vendor's old classical key and new post-quantum key sign each other and the pair is logged before Q-Day.
_Avoid_: Key migration, key rotation (rotation is replacing a post-quantum key with another)

**Sunset**:
The log entry after which classical signatures not notarized earlier are distrusted.
_Avoid_: Cutoff, Q-Day switch (the switch is the act; the sunset is the entry)

**Canary**:
A key with no known private key, built at a ladder of strengths. Claiming one proves classical cryptography at that strength is broken.
_Avoid_: Bounty key, honeypot

**Vigilance note**:
A witness's signed list of the invalid entries it found at a checkpoint, sent alongside its cosignature.
_Avoid_: Audit report

**Trap entry**:
A deliberately invalid entry that a vendor plants and commits to in advance, to test whether witnesses really check.
_Avoid_: Canary (that means something else), decoy

**Embargoed patch**:
A fix encrypted to device makers and committed to the log by hash before release, so the embargo itself is visible.
_Avoid_: Secret patch, private release
