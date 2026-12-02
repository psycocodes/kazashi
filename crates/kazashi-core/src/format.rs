//! SPEC §6 wire formats: entry, release pack (Sigpack), checkpoint note, cosignature.
use crate::merkle::{self, Hash};
use crate::pq;
use alloc::{format, string::String, vec::Vec};
use serde::{Deserialize, Serialize};

pub const ALG_MLDSA87: u8 = 1;
pub const PACK_MAGIC: &[u8; 4] = b"KZPK";
/// qledger-v1 caps one post at 6 KiB, so one pack holds ~12 entries (SPEC §6.2 said 985; refuted).
pub const MAX_POST_BYTES: usize = 6144;
pub const ORIGIN: &str = "kazashi.qorechain/diana";

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[repr(u8)]
pub enum Kind {
    Release = 0,
    Observed = 1,
    Revoke = 2,
    KeyHandover = 3,
    Sunset = 4,
    EmbargoCommit = 5,
}

impl Kind {
    fn from_u8(b: u8) -> Option<Self> {
        Some(match b {
            0 => Kind::Release,
            1 => Kind::Observed,
            2 => Kind::Revoke,
            3 => Kind::KeyHandover,
            4 => Kind::Sunset,
            5 => Kind::EmbargoCommit,
            _ => return None,
        })
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Entry {
    pub kind: Kind,
    pub alg: u8,
    #[serde(with = "crate::hexser")]
    pub issuer_key_id: Hash,
    pub key_epoch: u32,
    pub artifact: String,
    pub version: String,
    pub version_seq: u64,
    pub min_version_seq: u64,
    #[serde(with = "crate::hexser")]
    pub digest: Hash,
    #[serde(with = "crate::hexser")]
    pub ext: Vec<u8>,
}

#[derive(Debug, PartialEq, Eq)]
pub struct DecodeError;

struct R<'a>(&'a [u8]);
impl<'a> R<'a> {
    fn take(&mut self, n: usize) -> Result<&'a [u8], DecodeError> {
        if self.0.len() < n {
            return Err(DecodeError);
        }
        let (a, b) = self.0.split_at(n);
        self.0 = b;
        Ok(a)
    }
    fn u8(&mut self) -> Result<u8, DecodeError> {
        Ok(self.take(1)?[0])
    }
    fn u16(&mut self) -> Result<u16, DecodeError> {
        Ok(u16::from_be_bytes(self.take(2)?.try_into().unwrap()))
    }
    fn u32(&mut self) -> Result<u32, DecodeError> {
        Ok(u32::from_be_bytes(self.take(4)?.try_into().unwrap()))
    }
    fn u64(&mut self) -> Result<u64, DecodeError> {
        Ok(u64::from_be_bytes(self.take(8)?.try_into().unwrap()))
    }
    fn h32(&mut self) -> Result<Hash, DecodeError> {
        Ok(self.take(32)?.try_into().unwrap())
    }
    fn lp(&mut self) -> Result<&'a [u8], DecodeError> {
        let n = self.u16()? as usize;
        self.take(n)
    }
    fn str(&mut self) -> Result<String, DecodeError> {
        String::from_utf8(self.lp()?.to_vec()).map_err(|_| DecodeError)
    }
}

fn put_lp(out: &mut Vec<u8>, b: &[u8]) {
    assert!(b.len() <= u16::MAX as usize, "lp field too long");
    out.extend_from_slice(&(b.len() as u16).to_be_bytes());
    out.extend_from_slice(b);
}

impl Entry {
    pub fn encode(&self) -> Vec<u8> {
        let mut o = Vec::new();
        o.push(1); // entry version
        o.push(self.kind as u8);
        o.push(self.alg);
        o.extend_from_slice(&self.issuer_key_id);
        o.extend_from_slice(&self.key_epoch.to_be_bytes());
        put_lp(&mut o, self.artifact.as_bytes());
        put_lp(&mut o, self.version.as_bytes());
        o.extend_from_slice(&self.version_seq.to_be_bytes());
        o.extend_from_slice(&self.min_version_seq.to_be_bytes());
        o.extend_from_slice(&self.digest);
        put_lp(&mut o, &self.ext);
        o
    }

    pub fn decode(b: &[u8]) -> Result<Self, DecodeError> {
        let mut r = R(b);
        if r.u8()? != 1 {
            return Err(DecodeError);
        }
        let e = Entry {
            kind: Kind::from_u8(r.u8()?).ok_or(DecodeError)?,
            alg: r.u8()?,
            issuer_key_id: r.h32()?,
            key_epoch: r.u32()?,
            artifact: r.str()?,
            version: r.str()?,
            version_seq: r.u64()?,
            min_version_seq: r.u64()?,
            digest: r.h32()?,
            ext: r.lp()?.to_vec(),
        };
        if !r.0.is_empty() {
            return Err(DecodeError);
        }
        Ok(e)
    }

    pub fn leaf(&self) -> Hash {
        merkle::leaf_hash(&self.encode())
    }

    /// Revoke ext: target leaf hash (32) + reason (1).
    pub fn revoke_target(&self) -> Option<Hash> {
        (self.kind == Kind::Revoke && self.ext.len() == 33).then(|| self.ext[..32].try_into().unwrap())
    }
}

/// Observed ext (SPEC §6.1): source, classical alg, classical sig, classical key id.
pub fn observed_ext(source: &str, classical_alg: u8, classical_sig: &[u8], classical_key_id: &Hash) -> Vec<u8> {
    let mut o = Vec::new();
    put_lp(&mut o, source.as_bytes());
    o.push(classical_alg);
    put_lp(&mut o, classical_sig);
    o.extend_from_slice(classical_key_id);
    o
}

/// Key handover ext: old classical pk, old key's sig over the new key id, new ML-DSA-87 key id.
pub fn handover_ext(old_pk: &[u8], old_sig_over_new: &[u8], new_pk: &[u8]) -> Vec<u8> {
    let mut o = Vec::new();
    put_lp(&mut o, old_pk);
    put_lp(&mut o, old_sig_over_new);
    put_lp(&mut o, new_pk);
    o
}

pub fn parse_handover_ext(ext: &[u8]) -> Result<(Vec<u8>, Vec<u8>, Vec<u8>), DecodeError> {
    let mut r = R(ext);
    Ok((r.lp()?.to_vec(), r.lp()?.to_vec(), r.lp()?.to_vec()))
}

/// Embargo commit ext: SHA-256 of the sealed blob + recipient key ids.
pub fn embargo_ext(sealed_hash: &Hash, recipients: &[Hash]) -> Vec<u8> {
    let mut o = Vec::from(&sealed_hash[..]);
    o.extend_from_slice(&(recipients.len() as u16).to_be_bytes());
    for r in recipients {
        o.extend_from_slice(r);
    }
    o
}

/// A signed release pack: one ML-DSA-87 signature over the Merkle root of its entries.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Pack {
    #[serde(with = "crate::hexser")]
    pub signer_key_id: Hash,
    pub entries: Vec<Entry>,
    #[serde(with = "crate::hexser")]
    pub root: Hash,
    #[serde(with = "crate::hexser")]
    pub sig: Vec<u8>,
}

pub fn pack_message(rollup_id: &str, root: &Hash, count: u16) -> Vec<u8> {
    let mut m = Vec::from(&b"kazashi/pack/v1"[..]);
    put_lp(&mut m, rollup_id.as_bytes());
    m.extend_from_slice(root);
    m.extend_from_slice(&count.to_be_bytes());
    m
}

impl Pack {
    pub fn leaves(&self) -> Vec<Hash> {
        self.entries.iter().map(Entry::leaf).collect()
    }

    pub fn sign(rollup_id: &str, seed: &[u8; 32], entries: Vec<Entry>) -> Self {
        let pk = pq::public_key(seed);
        let signer_key_id = pq::key_id(&pk);
        let leaves: Vec<Hash> = entries.iter().map(Entry::leaf).collect();
        let root = merkle::root(&leaves);
        let sig = pq::sign(seed, &pack_message(rollup_id, &root, entries.len() as u16));
        Pack { signer_key_id, entries, root, sig }
    }

    /// Signature valid for `pk`, key id matches, root matches entries.
    pub fn verify(&self, rollup_id: &str, pk: &[u8]) -> bool {
        pq::key_id(pk) == self.signer_key_id
            && merkle::root(&self.leaves()) == self.root
            && pq::verify(pk, &pack_message(rollup_id, &self.root, self.entries.len() as u16), &self.sig)
    }

    pub fn encode(&self) -> Vec<u8> {
        let mut o = Vec::from(&PACK_MAGIC[..]);
        o.push(1);
        o.push(ALG_MLDSA87);
        o.extend_from_slice(&self.signer_key_id);
        o.extend_from_slice(&(self.entries.len() as u16).to_be_bytes());
        for e in &self.entries {
            put_lp(&mut o, &e.encode());
        }
        o.extend_from_slice(&self.root);
        o.extend_from_slice(&self.sig);
        o
    }

    pub fn decode(b: &[u8]) -> Result<Self, DecodeError> {
        let mut r = R(b);
        if r.take(4)? != PACK_MAGIC || r.u8()? != 1 || r.u8()? != ALG_MLDSA87 {
            return Err(DecodeError);
        }
        let signer_key_id = r.h32()?;
        let n = r.u16()?;
        let mut entries = Vec::new();
        for _ in 0..n {
            entries.push(Entry::decode(r.lp()?)?);
        }
        let root = r.h32()?;
        let sig = r.take(pq::SIG_LEN)?.to_vec();
        if !r.0.is_empty() {
            return Err(DecodeError);
        }
        Ok(Pack { signer_key_id, entries, root, sig })
    }
}

/// C2SP tlog-checkpoint body.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Checkpoint {
    pub origin: String,
    pub size: u64,
    #[serde(with = "crate::hexser")]
    pub root: Hash,
}

impl Checkpoint {
    pub fn body(&self) -> String {
        use base64::Engine;
        format!("{}\n{}\n{}\n", self.origin, self.size, base64::engine::general_purpose::STANDARD.encode(self.root))
    }
}

/// C2SP tlog-cosignature v1 layout, ML-DSA-87 instead of ML-DSA-44 (documented deviation).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Cosig {
    pub name: String,
    #[serde(with = "crate::hexser")]
    pub key_id: Hash,
    pub time: u64,
    #[serde(with = "crate::hexser")]
    pub sig: Vec<u8>,
}

pub fn cosig_message(time: u64, cp: &Checkpoint) -> Vec<u8> {
    format!("cosignature/v1\ntime {}\n{}", time, cp.body()).into_bytes()
}

impl Cosig {
    pub fn sign(name: &str, seed: &[u8; 32], time: u64, cp: &Checkpoint) -> Self {
        let pk = pq::public_key(seed);
        Cosig { name: name.into(), key_id: pq::key_id(&pk), time, sig: pq::sign(seed, &cosig_message(time, cp)) }
    }
    pub fn verify(&self, pk: &[u8], cp: &Checkpoint) -> bool {
        pq::key_id(pk) == self.key_id && pq::verify(pk, &cosig_message(self.time, cp), &self.sig)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    pub fn sample(seed: &[u8; 32], seq: u64) -> Entry {
        Entry {
            kind: Kind::Release,
            alg: ALG_MLDSA87,
            issuer_key_id: pq::key_id(&pq::public_key(seed)),
            key_epoch: 0,
            artifact: "kazashios-ota".into(),
            version: format!("1.{seq}"),
            version_seq: seq,
            min_version_seq: 0,
            digest: [seq as u8; 32],
            ext: Vec::new(),
        }
    }
    #[test]
    fn entry_and_pack_roundtrip_and_fit_one_post() {
        let seed = [7u8; 32];
        let entries: Vec<Entry> = (1..=12).map(|i| sample(&seed, i)).collect();
        let e = &entries[0];
        assert_eq!(Entry::decode(&e.encode()).unwrap(), *e);
        let p = Pack::sign("kazashi-1", &seed, entries);
        let enc = p.encode();
        assert!(enc.len() <= MAX_POST_BYTES, "12-entry pack is {} B", enc.len());
        let d = Pack::decode(&enc).unwrap();
        assert_eq!(d, p);
        assert!(d.verify("kazashi-1", &pq::public_key(&seed)));
        assert!(!d.verify("other-rollup", &pq::public_key(&seed)));
    }
}
