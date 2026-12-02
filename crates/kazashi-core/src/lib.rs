//! Kazashi core: formats, RFC 6962 Merkle, ML-DSA-87, ML-KEM-1024 and the install checker.
//! `no_std` + `alloc`, so the same code serves the CLI, an updater library and small devices.
#![no_std]
extern crate alloc;

pub mod checker;
pub mod format;
pub mod log;
pub mod merkle;
pub mod pq;

#[cfg(test)]
mod tests;

/// serde helpers: bytes as lowercase hex strings.
pub mod hexser {
    use alloc::{string::String, vec::Vec};
    use serde::{de::Error, Deserialize, Deserializer, Serializer};

    pub fn serialize<S: Serializer, T: AsRef<[u8]>>(v: &T, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&hex::encode(v.as_ref()))
    }
    pub fn deserialize<'de, D: Deserializer<'de>, T: TryFrom<Vec<u8>>>(d: D) -> Result<T, D::Error> {
        let s = String::deserialize(d)?;
        let b = hex::decode(s).map_err(D::Error::custom)?;
        T::try_from(b).map_err(|_| D::Error::custom("wrong length"))
    }

    pub mod vec {
        use super::*;
        use serde::ser::SerializeSeq;
        pub fn serialize<S: Serializer>(v: &[[u8; 32]], s: S) -> Result<S::Ok, S::Error> {
            let mut q = s.serialize_seq(Some(v.len()))?;
            for h in v {
                q.serialize_element(&hex::encode(h))?;
            }
            q.end()
        }
        pub fn deserialize<'de, D: Deserializer<'de>>(d: D) -> Result<Vec<[u8; 32]>, D::Error> {
            Vec::<String>::deserialize(d)?
                .into_iter()
                .map(|s| {
                    let b = hex::decode(s).map_err(D::Error::custom)?;
                    <[u8; 32]>::try_from(b).map_err(|_| D::Error::custom("want 32 bytes"))
                })
                .collect()
        }
    }
}
