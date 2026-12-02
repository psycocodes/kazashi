//! Host-side test-vector generator for the kazashi-mcu firmware.
//! Builds a tiny log (vendor ML-DSA-87 key, 2-of-3 witness cosignatures) with the real core,
//! then writes (policy, facts, now, cases) as postcard bytes for `include_bytes!`.
use kazashi_core::checker::{Evidence, LogFacts, Named, Policy};
use kazashi_core::format::{Cosig, Entry, Kind, Pack, ALG_MLDSA87};
use kazashi_core::log::{Log, PostedPack};
use kazashi_core::pq;
use sha2::{Digest, Sha256};

const R: &str = "kazashi-1";
const VENDOR: [u8; 32] = [1; 32];
const W: [[u8; 32]; 3] = [[11; 32], [12; 32], [13; 32]];
const SETTLED: u64 = 1_764_700_000;

fn named(name: &str, seed: &[u8; 32]) -> Named {
    Named { name: name.into(), operator: name.into(), pk: pq::public_key(seed) }
}

fn release(fw: &[u8], version: &str, seq: u64) -> Entry {
    Entry {
        kind: Kind::Release,
        alg: ALG_MLDSA87,
        issuer_key_id: pq::key_id(&pq::public_key(&VENDOR)),
        key_epoch: 0,
        artifact: "kazashios-ota".into(),
        version: version.into(),
        version_seq: seq,
        min_version_seq: 0,
        digest: Sha256::digest(fw).into(),
        ext: Vec::new(),
    }
}

fn main() {
    let out = std::env::args().nth(1).expect("usage: kazashi-mcu-gen <out.bin>");
    let (v10, v11) = (&b"kazashiOS firmware 1.0"[..], &b"kazashiOS firmware 1.1"[..]);
    // Only the keys the device must hold: one vendor, three witnesses (RAM is the budget).
    let policy = Policy {
        vendors: vec![named("acme", &VENDOR)],
        observers: vec![],
        witnesses: W.iter().enumerate().map(|(i, s)| named(&format!("w{i}"), s)).collect(),
        switch_keys: vec![],
        cosig_k: 2,
        observer_k: 2,
        settle_secs: 3600,
    };
    let mut log = Log { rollup_id: R.into(), ..Default::default() };
    let pack = Pack::sign(R, &VENDOR, vec![release(v10, "1.0", 1), release(v11, "1.1", 2)]);
    log.packs.push(PostedPack { pack, tx: "demo".into(), height: 1, time: SETTLED, inbox_seq: 1 });
    let cp = log.checkpoint();
    let cosigs = [0, 1].iter().map(|&i| Cosig::sign(&format!("w{i}"), &W[i], SETTLED, &cp)).collect();
    log.checkpoints.push((cp, cosigs));

    let ev = log.evidence(&Sha256::digest(v11).into(), None).expect("1.1 in log");
    let mut forged = ev.clone();
    forged.pack_sig[100] ^= 1;
    let cases: Vec<(String, Vec<u8>, Evidence)> = vec![
        ("firmware 1.1".into(), v11.to_vec(), ev.clone()),
        ("tampered".into(), b"kazashiOS firmware 1.1 + backdoor".to_vec(), ev),
        ("forged signature".into(), v11.to_vec(), forged),
    ];
    let facts: LogFacts = log.facts(&policy);
    let now = SETTLED + 86_400;
    let bytes = postcard::to_allocvec(&(policy, facts, now, cases)).unwrap();
    std::fs::write(&out, &bytes).unwrap();
    println!("wrote {} bytes to {out}", bytes.len());
}
