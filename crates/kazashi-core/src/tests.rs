//! One test per checker reason code: each is a threat from THREAT_MODEL.md, reproduced.
use crate::checker::*;
use crate::format::*;
use crate::log::*;
use crate::pq;
use alloc::{string::ToString, vec, vec::Vec};
use sha2::{Digest, Sha256};

const R: &str = "kazashi-1";
const VENDOR: [u8; 32] = [1; 32];
const OBS_A: [u8; 32] = [2; 32];
const OBS_B: [u8; 32] = [3; 32];
const SWITCH: [u8; 32] = [4; 32];
const W: [[u8; 32]; 3] = [[11; 32], [12; 32], [13; 32]];
const NOW: u64 = 1_000_000;

fn named(name: &str, op: &str, seed: &[u8; 32]) -> Named {
    Named { name: name.into(), operator: op.into(), pk: pq::public_key(seed) }
}

fn policy() -> Policy {
    Policy {
        vendors: vec![named("acme", "acme", &VENDOR)],
        observers: vec![named("obs-a", "op-a", &OBS_A), named("obs-b", "op-b", &OBS_B)],
        witnesses: W.iter().enumerate().map(|(i, s)| named(&alloc::format!("w{i}"), "w", s)).collect(),
        switch_keys: vec![named("switch", "switch", &SWITCH)],
        cosig_k: 2,
        observer_k: 2,
        settle_secs: 3600,
    }
}

fn entry(seed: &[u8; 32], kind: Kind, artifact: &[u8], seq: u64, epoch: u32) -> Entry {
    Entry {
        kind,
        alg: ALG_MLDSA87,
        issuer_key_id: pq::key_id(&pq::public_key(seed)),
        key_epoch: epoch,
        artifact: "kazashios-ota".into(),
        version: alloc::format!("1.{seq}"),
        version_seq: seq,
        min_version_seq: 0,
        digest: Sha256::digest(artifact).into(),
        ext: Vec::new(),
    }
}

fn post(log: &mut Log, seed: &[u8; 32], entries: Vec<Entry>, time: u64) {
    let n = log.packs.len() as u64;
    log.packs.push(PostedPack { pack: Pack::sign(R, seed, entries), tx: "T".into(), height: n, time, inbox_seq: n + 1 });
}

fn cosign(log: &mut Log, who: &[usize]) {
    let cp = log.checkpoint();
    let sigs = who.iter().map(|&i| Cosig::sign(&alloc::format!("w{i}"), &W[i], 1, &cp)).collect();
    log.checkpoints.push((cp, sigs));
}

fn base() -> Log {
    let mut log = Log { rollup_id: R.into(), ..Default::default() };
    post(&mut log, &VENDOR, vec![entry(&VENDOR, Kind::Release, b"fw-v1", 1, 0), entry(&VENDOR, Kind::Release, b"fw-v2", 2, 0)], 0);
    cosign(&mut log, &[0, 1]);
    log
}

fn run(log: &Log, art: &[u8], state: &DeviceState) -> Result<Level, Refusal> {
    let ev = log.evidence(&Sha256::digest(art).into(), state.checkpoint.as_ref().map(|c| c.size)).expect("in log");
    check(art, &ev, &policy(), state, &log.facts(&policy()), NOW)
}

#[test]
fn accepts_l2_release() {
    assert_eq!(run(&base(), b"fw-v2", &DeviceState::default()), Ok(Level::L2));
}

#[test]
fn digest_mismatch_tampered_image() {
    let log = base();
    let ev = log.evidence(&Sha256::digest(b"fw-v2").into(), None).unwrap();
    let r = check(b"fw-v2-backdoored", &ev, &policy(), &DeviceState::default(), &log.facts(&policy()), NOW);
    assert_eq!(r, Err(Refusal::DIGEST_MISMATCH));
}

#[test]
fn bad_signature_forged_pack() {
    // Q-Day forger: signs a pack with a key the device does not trust.
    let mut log = base();
    let evil = [66u8; 32];
    post(&mut log, &evil, vec![entry(&evil, Kind::Release, b"evil", 9, 0)], 0);
    cosign(&mut log, &[0, 1]);
    assert_eq!(run(&log, b"evil", &DeviceState::default()), Err(Refusal::BAD_SIGNATURE));
    // or flips a byte of a real signature
    let mut ev = base().evidence(&Sha256::digest(b"fw-v2").into(), None).unwrap();
    ev.pack_sig[10] ^= 1;
    let r = check(b"fw-v2", &ev, &policy(), &DeviceState::default(), &LogFacts::default(), NOW);
    assert_eq!(r, Err(Refusal::BAD_SIGNATURE));
}

#[test]
fn not_in_log_split_view() {
    // A signed pack shown to one device but never posted: the checkpoint does not contain it.
    let log = base();
    let mut ev = log.evidence(&Sha256::digest(b"fw-v2").into(), None).unwrap();
    ev.log_index = 0;
    let r = check(b"fw-v2", &ev, &policy(), &DeviceState::default(), &LogFacts::default(), NOW);
    assert_eq!(r, Err(Refusal::NOT_IN_LOG));
}

#[test]
fn not_cosigned_one_witness_or_duplicates() {
    let mut log = base();
    log.checkpoints.clear();
    cosign(&mut log, &[0, 0]);
    assert_eq!(run(&log, b"fw-v2", &DeviceState::default()), Err(Refusal::NOT_COSIGNED));
}

#[test]
fn stale_or_forked_checkpoint() {
    let log = base();
    let mut ahead = log.clone();
    post(&mut ahead, &VENDOR, vec![entry(&VENDOR, Kind::Release, b"fw-v3", 3, 0)], 0);
    // device already saw a bigger tree: rollback to an older checkpoint is refused
    let st = DeviceState { checkpoint: Some(ahead.checkpoint()), ..Default::default() };
    assert_eq!(run(&log, b"fw-v2", &st), Err(Refusal::STALE_OR_FORKED));
    // device saw a same-size tree with a different root: a fork
    let mut fork = log.checkpoint();
    fork.root[0] ^= 1;
    let st = DeviceState { checkpoint: Some(fork), ..Default::default() };
    assert_eq!(run(&log, b"fw-v2", &st), Err(Refusal::STALE_OR_FORKED));
    // and an honest older checkpoint extends fine
    let mut small = Log { rollup_id: R.into(), ..Default::default() };
    small.packs.push(log.packs[0].clone());
    let mut grown = small.clone();
    post(&mut grown, &VENDOR, vec![entry(&VENDOR, Kind::Release, b"fw-v3", 3, 0)], 0);
    cosign(&mut grown, &[1, 2]);
    let st = DeviceState { checkpoint: Some(small.checkpoint()), ..Default::default() };
    assert_eq!(run(&grown, b"fw-v3", &st), Ok(Level::L2));
}

#[test]
fn not_settled_inside_challenge_window() {
    let mut log = base();
    post(&mut log, &VENDOR, vec![entry(&VENDOR, Kind::Release, b"fw-v3", 3, 0)], NOW - 10);
    cosign(&mut log, &[0, 1]);
    assert_eq!(run(&log, b"fw-v3", &DeviceState::default()), Err(Refusal::NOT_SETTLED));
}

#[test]
fn revoked_entry_and_key_epoch() {
    let mut log = base();
    let target = log.packs[0].pack.entries[1].leaf();
    let mut rv = entry(&VENDOR, Kind::Revoke, b"", 0, 1);
    rv.ext = [&target[..], &[0u8]].concat();
    post(&mut log, &VENDOR, vec![rv], 0);
    cosign(&mut log, &[0, 1]);
    assert_eq!(run(&log, b"fw-v2", &DeviceState::default()), Err(Refusal::REVOKED));
    assert_eq!(run(&log, b"fw-v1", &DeviceState::default()), Ok(Level::L2));
    // reason 1 = epoch 0 key leaked: every epoch-0 entry is now refused
    let mut log = base();
    let mut rv = entry(&VENDOR, Kind::Revoke, b"", 0, 1);
    rv.ext = [&target[..], &[1u8]].concat();
    post(&mut log, &VENDOR, vec![rv], 0);
    cosign(&mut log, &[0, 1]);
    assert_eq!(run(&log, b"fw-v1", &DeviceState::default()), Err(Refusal::REVOKED));
}

#[test]
fn rollback_to_old_vulnerable_version() {
    let st = DeviceState { checkpoint: None, min_versions: [("kazashios-ota".into(), 2)].into() };
    assert_eq!(run(&base(), b"fw-v1", &st), Err(Refusal::ROLLBACK));
    assert_eq!(run(&base(), b"fw-v2", &st), Ok(Level::L2));
}

#[test]
fn classical_after_sunset() {
    let mut log = base();
    // npm package observed by two independent operators before Q-Day: still trusted after sunset
    post(&mut log, &OBS_A, vec![entry(&OBS_A, Kind::Observed, b"left-pad", 1, 0)], 0);
    post(&mut log, &OBS_B, vec![entry(&OBS_B, Kind::Observed, b"left-pad", 1, 0)], 0);
    // seen by only one operator
    post(&mut log, &OBS_A, vec![entry(&OBS_A, Kind::Observed, b"lonely", 1, 0)], 0);
    post(&mut log, &SWITCH, vec![entry(&SWITCH, Kind::Sunset, b"", 0, 0)], 0);
    // a classically signed release first seen after Q-Day (forgeable)
    post(&mut log, &OBS_A, vec![entry(&OBS_A, Kind::Observed, b"forged-after-qday", 1, 0)], 0);
    post(&mut log, &OBS_B, vec![entry(&OBS_B, Kind::Observed, b"forged-after-qday", 1, 0)], 0);
    cosign(&mut log, &[0, 2]);
    let st = DeviceState::default();
    assert_eq!(run(&log, b"left-pad", &st), Ok(Level::L1));
    assert_eq!(run(&log, b"lonely", &st), Err(Refusal::CLASSICAL_AFTER_SUNSET));
    assert_eq!(run(&log, b"forged-after-qday", &st), Err(Refusal::CLASSICAL_AFTER_SUNSET));
    // L2 (post-quantum signed) keeps working after sunset
    assert_eq!(run(&log, b"fw-v2", &st), Ok(Level::L2));
}

#[test]
fn watcher_catches_equivocation_and_unknown_release() {
    let mut log = base();
    let cp = log.checkpoint();
    let mut evil = cp.clone();
    evil.root[5] ^= 1;
    log.checkpoints.push((evil.clone(), vec![Cosig::sign("w0", &W[0], 2, &evil)]));
    let alarms = log.watch(&policy(), Some(&[("kazashios-ota".to_string(), "1.1".to_string())]));
    assert!(alarms.contains(&Alarm::Equivocation { witness: "w0".into(), size: cp.size }), "{alarms:?}");
    assert!(alarms.contains(&Alarm::CheckpointNotInLog { size: cp.size }));
    assert!(alarms.contains(&Alarm::UnknownRelease { artifact: "kazashios-ota".into(), version: "1.2".into() }));
    assert!(base().watch(&policy(), None).is_empty());
}
