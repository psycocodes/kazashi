//! SPEC §7: the device's install check. First failing rule refuses with its reason code.
use crate::format::{Checkpoint, Cosig, Entry, Kind};
use crate::merkle::{self, Hash};
use crate::pq;
use alloc::{collections::BTreeMap, string::String, vec::Vec};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[allow(non_camel_case_types)]
pub enum Refusal {
    DIGEST_MISMATCH,
    BAD_SIGNATURE,
    NOT_IN_LOG,
    NOT_COSIGNED,
    STALE_OR_FORKED,
    NOT_SETTLED,
    REVOKED,
    ROLLBACK,
    CLASSICAL_AFTER_SUNSET,
}

/// L2 vendor-native, L1 observed. (L0 = not in the log = refused before a level is assigned.)
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum Level {
    L2,
    L1,
}

/// What the device is given to prove one artifact.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Evidence {
    pub entry: Entry,
    pub rollup_id: String,
    #[serde(with = "crate::hexser")]
    pub pack_root: Hash,
    pub pack_count: u16,
    pub pack_index: u64,
    #[serde(with = "crate::hexser::vec")]
    pub pack_path: Vec<Hash>,
    #[serde(with = "crate::hexser")]
    pub pack_sig: Vec<u8>,
    pub log_index: u64,
    #[serde(with = "crate::hexser::vec")]
    pub log_path: Vec<Hash>,
    pub checkpoint: Checkpoint,
    pub cosigs: Vec<Cosig>,
    /// Consistency proof from the device's stored checkpoint to `checkpoint`.
    #[serde(with = "crate::hexser::vec")]
    pub consistency: Vec<Hash>,
    /// Unix time of the QoreChain block that included the pack. The entry's time is its chain position.
    pub settled_at: u64,
    /// The QoreChain tx that posted the pack (display only).
    pub tx: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Named {
    pub name: String,
    /// Operator, so k observers must come from k different operators.
    pub operator: String,
    #[serde(with = "crate::hexser")]
    pub pk: Vec<u8>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Policy {
    pub vendors: Vec<Named>,
    pub observers: Vec<Named>,
    pub witnesses: Vec<Named>,
    pub switch_keys: Vec<Named>,
    pub cosig_k: usize,
    pub observer_k: usize,
    pub settle_secs: u64,
}

impl Policy {
    fn pk_by_id<'a>(list: &'a [Named], id: &Hash) -> Option<&'a Named> {
        list.iter().find(|n| &pq::key_id(&n.pk) == id)
    }
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct DeviceState {
    pub checkpoint: Option<Checkpoint>,
    /// Anti-rollback floor per artifact name.
    pub min_versions: BTreeMap<String, u64>,
}

impl DeviceState {
    pub fn min_version(&self, artifact: &str) -> u64 {
        self.min_versions.get(artifact).copied().unwrap_or(0)
    }
    /// Remember an installed entry: its checkpoint and its version as the new floor.
    pub fn installed(&mut self, ev: &Evidence) {
        self.checkpoint = Some(ev.checkpoint.clone());
        let m = self.min_versions.entry(ev.entry.artifact.clone()).or_insert(0);
        *m = (*m).max(ev.entry.version_seq);
    }
}

/// Facts the device learns by reading the whole log (a watcher-style client).
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct LogFacts {
    #[serde(with = "crate::hexser::vec")]
    pub revoked_leaves: Vec<Hash>,
    pub revoked_epochs: Vec<(String, u32)>,
    pub sunset_index: Option<u64>,
    /// (digest hex, observer operator, log index) for every observed entry.
    pub observations: Vec<(String, String, u64)>,
}

pub fn check(
    artifact: &[u8],
    ev: &Evidence,
    policy: &Policy,
    state: &DeviceState,
    facts: &LogFacts,
    now: u64,
) -> Result<Level, Refusal> {
    use Refusal::*;
    let e = &ev.entry;
    // 1
    let d: Hash = Sha256::digest(artifact).into();
    if d != e.digest {
        return Err(DIGEST_MISMATCH);
    }
    // 2: pack signature from a trusted vendor (L2) or observer (L1), and the entry is in that pack
    let (level, signer) = match e.kind {
        Kind::Release => (Level::L2, Policy::pk_by_id(&policy.vendors, &e.issuer_key_id)),
        Kind::Observed => (Level::L1, Policy::pk_by_id(&policy.observers, &e.issuer_key_id)),
        _ => return Err(BAD_SIGNATURE),
    };
    let Some(signer) = signer else { return Err(BAD_SIGNATURE) };
    let leaf = e.leaf();
    let msg = crate::format::pack_message(&ev.rollup_id, &ev.pack_root, ev.pack_count);
    if !pq::verify(&signer.pk, &msg, &ev.pack_sig)
        || !merkle::verify_inclusion(&leaf, ev.pack_index, ev.pack_count as u64, &ev.pack_path, &ev.pack_root)
    {
        return Err(BAD_SIGNATURE);
    }
    // 3
    let cp = &ev.checkpoint;
    if cp.origin != crate::format::ORIGIN || !merkle::verify_inclusion(&leaf, ev.log_index, cp.size, &ev.log_path, &cp.root) {
        return Err(NOT_IN_LOG);
    }
    // 4: k distinct trusted witnesses
    let mut seen: Vec<Hash> = Vec::new();
    for c in &ev.cosigs {
        if let Some(w) = Policy::pk_by_id(&policy.witnesses, &c.key_id) {
            if !seen.contains(&c.key_id) && c.verify(&w.pk, cp) {
                seen.push(c.key_id);
            }
        }
    }
    if seen.len() < policy.cosig_k {
        return Err(NOT_COSIGNED);
    }
    // 5
    if let Some(old) = &state.checkpoint {
        if old.size > cp.size || !merkle::verify_consistency(old.size, cp.size, &old.root, &cp.root, &ev.consistency) {
            return Err(STALE_OR_FORKED);
        }
    }
    // 6
    if now < ev.settled_at.saturating_add(policy.settle_secs) {
        return Err(NOT_SETTLED);
    }
    // 7
    let id = hex::encode(e.issuer_key_id);
    if facts.revoked_leaves.contains(&leaf) || facts.revoked_epochs.iter().any(|(k, ep)| *k == id && *ep == e.key_epoch) {
        return Err(REVOKED);
    }
    // 8
    if e.version_seq < state.min_version(&e.artifact) || e.version_seq < e.min_version_seq {
        return Err(ROLLBACK);
    }
    // 9: after sunset, an L1 artifact needs k observers from different operators, all before the sunset
    if let (Some(sunset), Level::L1) = (facts.sunset_index, level) {
        let dh = hex::encode(e.digest);
        let mut ops: Vec<&str> = Vec::new();
        for (dg, op, idx) in &facts.observations {
            if *dg == dh && *idx < sunset && !ops.contains(&op.as_str()) {
                ops.push(op);
            }
        }
        if ev.log_index >= sunset || ops.len() < policy.observer_k {
            return Err(CLASSICAL_AFTER_SUNSET);
        }
    }
    Ok(level)
}
