//! The global Kazashi log: every entry of every accepted pack, in chain order, in one RFC 6962 tree.
use crate::checker::{Evidence, LogFacts, Policy};
use crate::format::{Checkpoint, Cosig, Kind, Pack, ORIGIN};
use crate::merkle::{self, Hash};
use crate::pq;
use alloc::{string::String, vec::Vec};
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct PostedPack {
    pub pack: Pack,
    /// QoreChain tx hash, block height, block time (unix s) and rollup inbox sequence of the post.
    pub tx: String,
    pub height: u64,
    pub time: u64,
    pub inbox_seq: u64,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct Log {
    pub rollup_id: String,
    pub packs: Vec<PostedPack>,
    /// Cosigned checkpoints, as published by witnesses.
    pub checkpoints: Vec<(Checkpoint, Vec<Cosig>)>,
}

/// Something the watcher found wrong.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum Alarm {
    BadPackSignature { pack: usize },
    UnknownSigner { pack: usize },
    VersionRegression { artifact: String, seq: u64 },
    CheckpointNotInLog { size: u64 },
    Equivocation { witness: String, size: u64 },
    UnknownRelease { artifact: String, version: String },
}

impl Log {
    pub fn leaves(&self) -> Vec<Hash> {
        self.packs.iter().flat_map(|p| p.pack.leaves()).collect()
    }

    pub fn checkpoint(&self) -> Checkpoint {
        let l = self.leaves();
        Checkpoint { origin: ORIGIN.into(), size: l.len() as u64, root: merkle::root(&l) }
    }

    /// (log index, pack number, index in pack) of every entry.
    fn positions(&self) -> Vec<(u64, usize, usize)> {
        let mut out = Vec::new();
        let mut i = 0u64;
        for (p, pp) in self.packs.iter().enumerate() {
            for j in 0..pp.pack.entries.len() {
                out.push((i, p, j));
                i += 1;
            }
        }
        out
    }

    /// Facts every reader derives from the log. Packs not signed by a trusted key are ignored.
    pub fn facts(&self, policy: &Policy) -> LogFacts {
        let mut f = LogFacts::default();
        let trusted = |list: &[crate::checker::Named], id: &Hash| list.iter().find(|n| &pq::key_id(&n.pk) == id).cloned();
        let leaves = self.leaves();
        let all: Vec<_> = self.positions();
        for (idx, p, j) in all {
            let pp = &self.packs[p];
            let e = &pp.pack.entries[j];
            match e.kind {
                Kind::Revoke if trusted(&policy.vendors, &pp.pack.signer_key_id).is_some() => {
                    if let Some(t) = e.revoke_target() {
                        f.revoked_leaves.push(t);
                        // reason 1 = key epoch compromised: everything signed in that epoch is distrusted
                        if e.ext[32] == 1 {
                            if let Some(pos) = leaves.iter().position(|l| *l == t) {
                                let (_, tp, tj) = self.positions()[pos];
                                let te = &self.packs[tp].pack.entries[tj];
                                f.revoked_epochs.push((hex::encode(te.issuer_key_id), te.key_epoch));
                            }
                        }
                    }
                }
                Kind::Sunset if f.sunset_index.is_none() && trusted(&policy.switch_keys, &pp.pack.signer_key_id).is_some() => {
                    f.sunset_index = Some(idx);
                }
                Kind::Observed => {
                    if let Some(o) = trusted(&policy.observers, &pp.pack.signer_key_id) {
                        f.observations.push((hex::encode(e.digest), o.operator, idx));
                    }
                }
                _ => {}
            }
        }
        f
    }

    /// Evidence for the newest entry whose digest matches, against the latest cosigned checkpoint
    /// (or the current tree with no cosignatures). `from` is the device's stored tree size.
    pub fn evidence(&self, digest: &Hash, from: Option<u64>) -> Option<Evidence> {
        let leaves = self.leaves();
        let (cp, cosigs) = self.checkpoints.last().cloned().unwrap_or((self.checkpoint(), Vec::new()));
        let n = cp.size as usize;
        let (idx, p, j) = self
            .positions()
            .into_iter()
            .filter(|(i, p, j)| (*i as usize) < n && self.packs[*p].pack.entries[*j].digest == *digest)
            .filter(|(_, p, j)| matches!(self.packs[*p].pack.entries[*j].kind, Kind::Release | Kind::Observed))
            .last()?;
        let pp = &self.packs[p];
        Some(Evidence {
            entry: pp.pack.entries[j].clone(),
            rollup_id: self.rollup_id.clone(),
            pack_root: pp.pack.root,
            pack_count: pp.pack.entries.len() as u16,
            pack_index: j as u64,
            pack_path: merkle::inclusion_proof(&pp.pack.leaves(), j),
            pack_sig: pp.pack.sig.clone(),
            log_index: idx,
            log_path: merkle::inclusion_proof(&leaves[..n], idx as usize),
            checkpoint: cp,
            cosigs,
            consistency: from.map(|m| merkle::consistency_proof(&leaves[..n], m as usize)).unwrap_or_default(),
            settled_at: pp.time,
            tx: pp.tx.clone(),
        })
    }

    /// The watcher: re-verify everything a reader can check. `ci` (vendor mode) lists the
    /// (artifact, version) pairs the vendor really built; anything else under its key alarms.
    pub fn watch(&self, policy: &Policy, ci: Option<&[(String, String)]>) -> Vec<Alarm> {
        let mut alarms = Vec::new();
        let all_keys: Vec<&crate::checker::Named> =
            policy.vendors.iter().chain(&policy.observers).chain(&policy.switch_keys).collect();
        let mut last_seq: Vec<(String, u64)> = Vec::new();
        for (i, pp) in self.packs.iter().enumerate() {
            match all_keys.iter().find(|n| pq::key_id(&n.pk) == pp.pack.signer_key_id) {
                None => alarms.push(Alarm::UnknownSigner { pack: i }),
                Some(n) if !pp.pack.verify(&self.rollup_id, &n.pk) => alarms.push(Alarm::BadPackSignature { pack: i }),
                _ => {}
            }
            for e in pp.pack.entries.iter().filter(|e| e.kind == Kind::Release) {
                match last_seq.iter_mut().find(|(a, _)| *a == e.artifact) {
                    Some((_, s)) if e.version_seq <= *s => {
                        alarms.push(Alarm::VersionRegression { artifact: e.artifact.clone(), seq: e.version_seq })
                    }
                    Some((_, s)) => *s = e.version_seq,
                    None => last_seq.push((e.artifact.clone(), e.version_seq)),
                }
                if let Some(ci) = ci {
                    if !ci.iter().any(|(a, v)| *a == e.artifact && *v == e.version) {
                        alarms.push(Alarm::UnknownRelease { artifact: e.artifact.clone(), version: e.version.clone() });
                    }
                }
            }
        }
        let leaves = self.leaves();
        for (cp, cosigs) in &self.checkpoints {
            if cp.size as usize > leaves.len() || merkle::root(&leaves[..cp.size as usize]) != cp.root {
                alarms.push(Alarm::CheckpointNotInLog { size: cp.size });
            }
            let _ = cosigs;
        }
        alarms.extend(equivocations(&self.checkpoints, policy));
        alarms
    }
}

/// A witness that validly cosigned two different roots for the same tree size.
pub fn equivocations(cps: &[(Checkpoint, Vec<Cosig>)], policy: &Policy) -> Vec<Alarm> {
    let mut out = Vec::new();
    for (a, (ca, sa)) in cps.iter().enumerate() {
        for (cb, sb) in &cps[a + 1..] {
            if ca.size != cb.size || ca.root == cb.root {
                continue;
            }
            for w in &policy.witnesses {
                let id = pq::key_id(&w.pk);
                let signed = |s: &[Cosig], cp: &Checkpoint| s.iter().any(|c| c.key_id == id && c.verify(&w.pk, cp));
                if signed(sa, ca) && signed(sb, cb) {
                    out.push(Alarm::Equivocation { witness: w.name.clone(), size: ca.size });
                }
            }
        }
    }
    out
}
