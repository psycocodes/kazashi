//! RFC 6962 / RFC 9162 Merkle tree: leaf = SHA-256(0x00|d), node = SHA-256(0x01|L|R).
use alloc::vec::Vec;
use sha2::{Digest, Sha256};

pub type Hash = [u8; 32];

pub fn leaf_hash(data: &[u8]) -> Hash {
    let mut h = Sha256::new();
    h.update([0u8]);
    h.update(data);
    h.finalize().into()
}

pub fn node_hash(l: &Hash, r: &Hash) -> Hash {
    let mut h = Sha256::new();
    h.update([1u8]);
    h.update(l);
    h.update(r);
    h.finalize().into()
}

/// Largest power of two strictly below n (n >= 2).
fn split(n: usize) -> usize {
    let mut k = 1;
    while k << 1 < n {
        k <<= 1;
    }
    k
}

/// Root over already-hashed leaves. Empty tree = SHA-256("").
pub fn root(leaves: &[Hash]) -> Hash {
    match leaves.len() {
        0 => Sha256::digest([]).into(),
        1 => leaves[0],
        n => {
            let k = split(n);
            node_hash(&root(&leaves[..k]), &root(&leaves[k..]))
        }
    }
}

/// Audit path for leaf `i`, leaf to root.
pub fn inclusion_proof(leaves: &[Hash], i: usize) -> Vec<Hash> {
    let n = leaves.len();
    if n <= 1 {
        return Vec::new();
    }
    let k = split(n);
    if i < k {
        let mut p = inclusion_proof(&leaves[..k], i);
        p.push(root(&leaves[k..]));
        p
    } else {
        let mut p = inclusion_proof(&leaves[k..], i - k);
        p.push(root(&leaves[..k]));
        p
    }
}

/// RFC 9162 §2.1.3.2 inclusion verification.
pub fn verify_inclusion(leaf: &Hash, index: u64, size: u64, path: &[Hash], root: &Hash) -> bool {
    if index >= size {
        return false;
    }
    let (mut fnn, mut sn) = (index, size - 1);
    let mut r = *leaf;
    for p in path {
        if sn == 0 {
            return false;
        }
        if fnn & 1 == 1 || fnn == sn {
            r = node_hash(p, &r);
            if fnn & 1 == 0 {
                while fnn & 1 == 0 && fnn != 0 {
                    fnn >>= 1;
                    sn >>= 1;
                }
            }
        } else {
            r = node_hash(&r, p);
        }
        fnn >>= 1;
        sn >>= 1;
    }
    sn == 0 && &r == root
}

/// RFC 6962 §2.1.2 SUBPROOF(m, D[n], true).
pub fn consistency_proof(leaves: &[Hash], m: usize) -> Vec<Hash> {
    fn sub(d: &[Hash], m: usize, b: bool) -> Vec<Hash> {
        let n = d.len();
        if m == n {
            return if b { Vec::new() } else { alloc::vec![root(d)] };
        }
        let k = split(n);
        if m <= k {
            let mut p = sub(&d[..k], m, b);
            p.push(root(&d[k..]));
            p
        } else {
            let mut p = sub(&d[k..], m - k, false);
            p.push(root(&d[..k]));
            p
        }
    }
    if m == 0 || m >= leaves.len() {
        return Vec::new();
    }
    sub(leaves, m, true)
}

/// RFC 9162 §2.1.4.2 consistency verification: tree (m, root1) is a prefix of (n, root2).
pub fn verify_consistency(m: u64, n: u64, root1: &Hash, root2: &Hash, proof: &[Hash]) -> bool {
    if m == n {
        return proof.is_empty() && root1 == root2;
    }
    if m == 0 || m > n {
        return false;
    }
    let mut path: Vec<Hash> = proof.to_vec();
    if m.is_power_of_two() {
        path.insert(0, *root1);
    }
    if path.is_empty() {
        return false;
    }
    let (mut fnn, mut sn) = (m - 1, n - 1);
    while fnn & 1 == 1 {
        fnn >>= 1;
        sn >>= 1;
    }
    let (mut fr, mut sr) = (path[0], path[0]);
    for c in &path[1..] {
        if sn == 0 {
            return false;
        }
        if fnn & 1 == 1 || fnn == sn {
            fr = node_hash(c, &fr);
            sr = node_hash(c, &sr);
            if fnn & 1 == 0 {
                while fnn & 1 == 0 && fnn != 0 {
                    fnn >>= 1;
                    sn >>= 1;
                }
            }
        } else {
            sr = node_hash(&sr, c);
        }
        fnn >>= 1;
        sn >>= 1;
    }
    &fr == root1 && &sr == root2 && sn == 0
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn inclusion_and_consistency_all_sizes() {
        let leaves: Vec<Hash> = (0u8..20).map(|i| leaf_hash(&[i])).collect();
        for n in 1..=leaves.len() {
            let r = root(&leaves[..n]);
            for i in 0..n {
                let p = inclusion_proof(&leaves[..n], i);
                assert!(verify_inclusion(&leaves[i], i as u64, n as u64, &p, &r), "incl {i}/{n}");
                assert!(!verify_inclusion(&leaves[(i + 1) % 20], i as u64, n as u64, &p, &r) || n == 1 && i == 0 && false);
            }
            for m in 1..=n {
                let p = consistency_proof(&leaves[..n], m);
                assert!(verify_consistency(m as u64, n as u64, &root(&leaves[..m]), &r, &p), "cons {m}/{n}");
                if m < n {
                    assert!(!verify_consistency(m as u64, n as u64, &leaf_hash(b"x"), &r, &p));
                }
            }
        }
    }
}
