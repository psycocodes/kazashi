//! ML-DSA-87 (FIPS 204, empty context, deterministic signing) and ML-KEM-1024 + ChaCha20-Poly1305.
use alloc::vec::Vec;
use ml_dsa::{signature::Signer, signature::Verifier, EncodedVerifyingKey, KeyExport, MlDsa87, Signature, SigningKey, VerifyingKey};
use sha2::{Digest, Sha256};

pub const PK_LEN: usize = 2592;
pub const SIG_LEN: usize = 4627;

pub fn key_id(pk: &[u8]) -> [u8; 32] {
    Sha256::digest(pk).into()
}

fn sk(seed: &[u8; 32]) -> SigningKey<MlDsa87> {
    SigningKey::<MlDsa87>::from_seed(&(*seed).into())
}

pub fn public_key(seed: &[u8; 32]) -> Vec<u8> {
    use ml_dsa::signature::Keypair;
    sk(seed).verifying_key().to_bytes().to_vec()
}

pub fn sign(seed: &[u8; 32], msg: &[u8]) -> Vec<u8> {
    let s: Signature<MlDsa87> = sk(seed).sign(msg);
    s.encode().to_vec()
}

pub fn verify(pk: &[u8], msg: &[u8], sig: &[u8]) -> bool {
    let Ok(enc) = EncodedVerifyingKey::<MlDsa87>::try_from(pk) else { return false };
    let vk = VerifyingKey::<MlDsa87>::decode(&enc);
    let Ok(s) = Signature::<MlDsa87>::try_from(sig) else { return false };
    vk.verify(msg, &s).is_ok()
}

pub mod kem {
    //! Embargoed patch sealing: ML-KEM-1024 shared key -> ChaCha20-Poly1305.
    use super::*;
    use chacha20poly1305::{aead::Aead, ChaCha20Poly1305, KeyInit};
    use ml_kem::{Decapsulate, KeyExport, MlKem1024};

    pub const EK_LEN: usize = 1568;
    pub const CT_LEN: usize = 1568;
    type Dk = ml_kem::DecapsulationKey<MlKem1024>;
    type Ek = ml_kem::EncapsulationKey<MlKem1024>;

    pub fn encapsulation_key(seed: &[u8; 64]) -> Vec<u8> {
        Dk::from_seed((*seed).into()).encapsulation_key().to_bytes().to_vec()
    }

    /// Sealed blob = kem_ct (1568) | aead_ct. `m` must be 32 fresh random bytes (caller supplies, so core stays no_std).
    pub fn seal(ek: &[u8], m: &[u8; 32], plaintext: &[u8]) -> Option<Vec<u8>> {
        let ek = Ek::new(ek.try_into().ok()?).ok()?;
        let (ct, k) = ek.encapsulate_deterministic(&(*m).into());
        // Each shared key is used once, so a zero nonce is safe.
        let body = ChaCha20Poly1305::new_from_slice(k.as_slice()).ok()?.encrypt(&[0u8; 12].into(), plaintext).ok()?;
        let mut out = ct.to_vec();
        out.extend_from_slice(&body);
        Some(out)
    }

    pub fn open(seed: &[u8; 64], sealed: &[u8]) -> Option<Vec<u8>> {
        if sealed.len() < CT_LEN {
            return None;
        }
        let dk = Dk::from_seed((*seed).into());
        let k = dk.decapsulate(sealed[..CT_LEN].try_into().ok()?);
        ChaCha20Poly1305::new_from_slice(k.as_slice()).ok()?.decrypt(&[0u8; 12].into(), &sealed[CT_LEN..]).ok()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn mldsa87_sizes_and_verify() {
        let seed = [1u8; 32];
        let pk = public_key(&seed);
        assert_eq!(pk.len(), PK_LEN);
        let s = sign(&seed, b"hello");
        assert_eq!(s.len(), SIG_LEN);
        assert!(verify(&pk, b"hello", &s));
        assert!(!verify(&pk, b"hellO", &s));
        assert!(!verify(&public_key(&[2u8; 32]), b"hello", &s));
    }
    #[test]
    fn mlkem1024_seal_open() {
        let seed = [9u8; 64];
        let ek = kem::encapsulation_key(&seed);
        assert_eq!(ek.len(), kem::EK_LEN);
        let sealed = kem::seal(&ek, &[3u8; 32], b"patch bytes").unwrap();
        assert_eq!(kem::open(&seed, &sealed).unwrap(), b"patch bytes");
        assert!(kem::open(&[8u8; 64], &sealed).is_none());
        let mut bad = sealed.clone();
        *bad.last_mut().unwrap() ^= 1;
        assert!(kem::open(&seed, &bad).is_none());
    }
}
