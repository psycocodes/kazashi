//! `kazashi`: vendor, observer, witness, watcher and device tools over kazashi-core.
//! State lives in $KAZASHI_HOME (default ./.kazashi): keys/, policy.json, log.json, device.json.
use anyhow::{bail, ensure, Context, Result};
use clap::{Parser, Subcommand};
use kazashi_core::checker::{check, DeviceState, Named, Policy};
use kazashi_core::format::*;
use kazashi_core::log::{Log, PostedPack};
use kazashi_core::{merkle, pq};
use serde_json::json;
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{SystemTime, UNIX_EPOCH};

const ROLLUP: &str = "kazashi-1";

#[derive(Parser)]
#[command(name = "kazashi", about = "Post-quantum release transparency log on a QoreChain rollup")]
struct Cli {
    /// Build packs and record them locally without posting to QoreChain.
    #[arg(long, global = true)]
    offline: bool,
    #[command(subcommand)]
    cmd: Cmd,
}

#[derive(Subcommand)]
enum Cmd {
    /// Make an ML-DSA-87 key (and optionally an ML-KEM-1024 or secp256k1 key) under keys/<name>.
    Keygen { name: String, #[arg(long)] kem: bool, #[arg(long)] ecdsa: bool },
    /// Trust a key on this device: role is vendor|observer|witness|switch.
    Trust { role: String, name: String, #[arg(long, default_value = "")] operator: String },
    /// Sign and post one release pack. Specs are groups of: ARTIFACT VERSION SEQ FILE.
    Release { #[arg(long)] key: String, #[arg(long, default_value_t = 0)] min_seq: u64, #[arg(long, default_value_t = 0)] epoch: u32, #[arg(required = true, num_args = 4..)] specs: Vec<String> },
    /// Record a release of a vendor that does not use Kazashi (Level 1).
    Observe { #[arg(long)] key: String, #[arg(long)] source: String, artifact: String, version: String, file: PathBuf, #[arg(long, default_value = "")] classical_sig: String },
    /// Revoke an entry (reason 0) or its whole key epoch (reason 1 = key leaked).
    Revoke { #[arg(long)] key: String, leaf: String, #[arg(long, default_value_t = 0)] reason: u8 },
    /// Key handover: the old secp256k1 key and the new ML-DSA-87 key vouch for each other.
    Handover { #[arg(long)] key: String, #[arg(long)] classical: String },
    /// Encrypt a fix to device makers with ML-KEM-1024 and log its commitment.
    EmbargoSeal { #[arg(long)] key: String, #[arg(long, required = true)] to: Vec<String>, artifact: String, input: PathBuf, output: PathBuf },
    /// Open an embargoed patch with a device maker's ML-KEM-1024 key.
    EmbargoOpen { #[arg(long)] key: String, input: PathBuf, output: PathBuf },
    /// Post the sunset entry. --tx is the switch contract transaction (manual k-of-n, or a Proof of Break claim).
    Sunset { #[arg(long)] key: String, #[arg(long, default_value = "")] tx: String, #[arg(long)] proof_of_break: bool },
    /// Witness: cosign the current checkpoint.
    Cosign { #[arg(long)] key: String },
    /// Print the current C2SP checkpoint.
    Checkpoint,
    /// Device: run the 9 install rules on a file.
    Check { file: PathBuf, #[arg(long)] now: Option<u64>, #[arg(long)] dry: bool },
    /// Watcher: re-verify every pack, checkpoint and cosignature; --chain compares against QoreChain.
    /// --follow re-syncs from QoreChain and re-checks every --every seconds, forever (alarms are printed, not fatal).
    Watch { #[arg(long)] ci: Option<PathBuf>, #[arg(long)] chain: bool, #[arg(long)] follow: bool, #[arg(long, default_value_t = 30)] every: u64 },
    /// Print a key's ML-DSA-87 public key (hex).
    Pubkey { name: String },
    /// ML-DSA-87-sign hex bytes with a key (pure, empty context: what pqcVerify checks).
    Sign { #[arg(long)] key: String, msg_hex: String },
    /// Sign hex bytes with a qorechaind PQC key file (expanded ML-DSA-87 secret key, hex), e.g. a rollup anchor.
    SignQorechaind { keyfile: PathBuf, msg_hex: String },
    /// First run on a new machine: fetch the trust policy and the witnesses' signed checkpoints, then rebuild the log from QoreChain.
    Init { #[arg(long, default_value = "https://kazashi.vercel.app")] site: String },
    /// Rebuild the log from QoreChain: every Kazashi pack posted to the rollup, checked against the chain's inbox accumulator.
    /// --feed merges witness-signed checkpoints from a URL or file (the published log.json).
    Sync { #[arg(long)] feed: Option<String> },
    /// Write web/public/data.json for the website.
    ExportWeb { #[arg(long, default_value = "web/public/data.json")] out: PathBuf, files: Vec<PathBuf> },
}

fn home() -> PathBuf {
    std::env::var_os("KAZASHI_HOME").map(PathBuf::from).unwrap_or_else(|| ".kazashi".into())
}
/// KAZASHI_NOW overrides the clock (simulations only).
fn now() -> u64 {
    if let Some(t) = std::env::var("KAZASHI_NOW").ok().and_then(|v| v.parse().ok()) {
        return t;
    }
    SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_secs()
}
fn read_json<T: serde::de::DeserializeOwned + Default>(p: &Path) -> Result<T> {
    if !p.exists() {
        return Ok(T::default());
    }
    serde_json::from_slice(&std::fs::read(p)?).with_context(|| format!("parse {}", p.display()))
}
fn write_json<T: serde::Serialize>(p: &Path, v: &T) -> Result<()> {
    std::fs::write(p, serde_json::to_vec_pretty(v)?)?;
    Ok(())
}
fn random<const N: usize>() -> [u8; N] {
    let mut b = [0u8; N];
    getrandom::fill(&mut b).expect("OS randomness");
    b
}
fn key_file(name: &str, ext: &str) -> PathBuf {
    home().join("keys").join(format!("{name}.{ext}"))
}
fn load_seed<const N: usize>(name: &str, ext: &str) -> Result<[u8; N]> {
    let s = std::fs::read_to_string(key_file(name, ext)).with_context(|| format!("no key {name}.{ext}; run `kazashi keygen`"))?;
    hex::decode(s.trim())?.try_into().map_err(|_| anyhow::anyhow!("bad key length"))
}
fn ml_seed(name: &str) -> Result<[u8; 32]> {
    load_seed(name, "mldsa")
}

fn load_policy() -> Result<Policy> {
    let p: Option<Policy> = read_json(&home().join("policy.json"))?;
    Ok(p.unwrap_or(Policy {
        vendors: vec![],
        observers: vec![],
        witnesses: vec![],
        switch_keys: vec![],
        cosig_k: 2,
        observer_k: 2,
        settle_secs: 3600,
    }))
}
fn load_log() -> Result<Log> {
    let mut l: Log = read_json(&home().join("log.json"))?;
    if l.rollup_id.is_empty() {
        l.rollup_id = ROLLUP.into();
    }
    Ok(l)
}

fn entry(seed: &[u8; 32], kind: Kind, artifact: &str, version: &str, seq: u64, min: u64, epoch: u32, digest: [u8; 32], ext: Vec<u8>) -> Entry {
    Entry {
        kind,
        alg: ALG_MLDSA87,
        issuer_key_id: pq::key_id(&pq::public_key(seed)),
        key_epoch: epoch,
        artifact: artifact.into(),
        version: version.into(),
        version_seq: seq,
        min_version_seq: min,
        digest,
        ext,
    }
}

fn file_digest(p: &Path) -> Result<[u8; 32]> {
    Ok(Sha256::digest(std::fs::read(p).with_context(|| format!("read {}", p.display()))?).into())
}

/// Sign a pack, post it to the rollup (unless --offline) and append it to the log.
fn post(offline: bool, seed: &[u8; 32], entries: Vec<Entry>, label: &str) -> Result<()> {
    let mut log = load_log()?;
    let pack = Pack::sign(&log.rollup_id, seed, entries);
    let bytes = pack.encode();
    ensure!(bytes.len() <= MAX_POST_BYTES, "pack is {} B; a qledger-v1 post holds {MAX_POST_BYTES} B", bytes.len());
    let (tx, height, time, seq) = if offline {
        ("offline".to_string(), 0, now(), 0)
    } else {
        let f = home().join("last-pack.kzpk");
        std::fs::write(&f, &bytes)?;
        let root = std::env::var("KAZASHI_REPO").unwrap_or_else(|_| ".".into());
        let out = Command::new("node")
            .args([&format!("{root}/chain/rollup.mjs"), "post-file", f.to_str().unwrap(), label])
            .stderr(std::process::Stdio::inherit())
            .output()?;
        ensure!(out.status.success(), "posting failed");
        let last = String::from_utf8(out.stdout)?.lines().last().unwrap_or_default().to_string();
        let r: serde_json::Value = serde_json::from_str(&last).context("post receipt")?;
        let want = hex::encode(Sha256::digest(&bytes));
        ensure!(r["data_hash"] == want.as_str(), "chain commitment {} != pack hash {want}", r["data_hash"]);
        (r["tx"].as_str().unwrap().to_string(), r["height"].as_u64().unwrap(), r["time"].as_u64().unwrap(), r["seq"].as_u64().unwrap())
    };
    println!("{label}: pack {} B, {} entries, root {}, tx {tx} (inbox #{seq})", bytes.len(), pack.entries.len(), hex::encode(pack.root));
    log.packs.push(PostedPack { pack, tx, height, time, inbox_seq: seq });
    write_json(&home().join("log.json"), &log)
}

fn fetch_to(url: &str, out: &Path) -> Result<()> {
    let st = Command::new("curl").args(["-fsSL", "-o", out.to_str().unwrap(), url]).status()?;
    ensure!(st.success(), "could not download {url}");
    Ok(())
}

/// Rebuild packs from the chain (via the RDK in chain/rollup.mjs), keep checkpoints that match, merge a witness feed.
fn sync(feed: Option<String>) -> Result<()> {
    let root = std::env::var("KAZASHI_REPO").unwrap_or_else(|_| ".".into());
    let out = Command::new("node").args([&format!("{root}/chain/rollup.mjs"), "dump-posts"]).stderr(std::process::Stdio::inherit()).output()?;
    ensure!(out.status.success(), "reading the rollup failed");
    let mut log = load_log()?;
    let mut packs = Vec::new();
    for line in String::from_utf8(out.stdout)?.lines().filter(|l| l.starts_with('{')) {
        let v: serde_json::Value = serde_json::from_str(line)?;
        let bytes = hex::decode(v["payload"].as_str().unwrap_or_default())?;
        let Ok(pack) = Pack::decode(&bytes) else {
            println!("skipping inbox #{}: not a valid Kazashi pack", v["seq"]);
            continue;
        };
        packs.push(PostedPack {
            pack,
            tx: v["tx"].as_str().unwrap_or_default().into(),
            height: v["height"].as_u64().unwrap_or_default(),
            time: v["time"].as_u64().unwrap_or_default(),
            inbox_seq: v["seq"].as_u64().unwrap_or_default(),
        });
    }
    log.packs = packs;
    if let Some(feed) = feed {
        let f = home().join("feed.json");
        if feed.starts_with("http") { fetch_to(&feed, &f)?; } else { std::fs::copy(&feed, &f)?; }
        let other: Log = serde_json::from_slice(&std::fs::read(&f)?)?;
        for cp in other.checkpoints {
            if !log.checkpoints.contains(&cp) { log.checkpoints.push(cp); }
        }
    }
    // keep only checkpoints that describe a prefix of the log we just rebuilt from the chain
    let leaves = log.leaves();
    let before = log.checkpoints.len();
    log.checkpoints.retain(|(cp, _)| (cp.size as usize) <= leaves.len() && merkle::root(&leaves[..cp.size as usize]) == cp.root);
    let dropped = before - log.checkpoints.len();
    write_json(&home().join("log.json"), &log)?;
    let alarms = log.watch(&load_policy()?, None);
    println!("synced from QoreChain: {} packs, {} entries; {} witness checkpoints match the chain{}",
        log.packs.len(), leaves.len(), log.checkpoints.len(),
        if dropped > 0 { format!(", {dropped} dropped (not a prefix of the chain's log)") } else { String::new() });
    for a in &alarms { println!("ALARM {a:?}"); }
    Ok(())
}

/// One watcher pass over the local log; with `chain`, also match every pack against QoreChain's inbox commitments.
/// Prints the result and returns whether it was clean.
fn watch_once(ci: Option<&[(String, String)]>, chain: bool) -> Result<bool> {
    let (log, policy) = (load_log()?, load_policy()?);
    let mut alarms: Vec<String> = log.watch(&policy, ci).iter().map(|a| format!("{a:?}")).collect();
    if chain {
        for (i, pp) in log.packs.iter().enumerate().filter(|(_, p)| p.inbox_seq > 0) {
            let url = format!("https://api-testnet.qore.host/qorechain/rdk/v1/posted_data/{}/{}", log.rollup_id, pp.inbox_seq);
            let out = Command::new("curl").args(["-sf", &url]).output()?;
            let v: serde_json::Value = serde_json::from_slice(&out.stdout).unwrap_or_default();
            let want = hex::encode(Sha256::digest(pp.pack.encode()));
            if v["posted_data"]["data_hash"] != want.as_str() {
                alarms.push(format!("PackNotOnChain {{ pack: {i}, inbox_seq: {} }}", pp.inbox_seq));
            }
        }
        println!("chain: {} packs checked against QoreChain inbox commitments", log.packs.iter().filter(|p| p.inbox_seq > 0).count());
    }
    let cp = log.checkpoint();
    println!("log: {} packs, {} entries, root {}", log.packs.len(), cp.size, hex::encode(cp.root));
    if alarms.is_empty() {
        println!("OK: every pack signature, version sequence, checkpoint and cosignature checks out");
    }
    for a in &alarms {
        println!("ALARM {a}");
    }
    Ok(alarms.is_empty())
}

fn main() -> Result<()> {
    let cli = Cli::parse();
    std::fs::create_dir_all(home().join("keys"))?;
    match cli.cmd {
        Cmd::Keygen { name, kem, ecdsa } => {
            let write = |ext: &str, b: &[u8]| -> Result<()> {
                let p = key_file(&name, ext);
                ensure!(!p.exists(), "{} exists; refusing to overwrite a key", p.display());
                std::fs::write(&p, hex::encode(b))?;
                Ok(())
            };
            let s: [u8; 32] = random();
            write("mldsa", &s)?;
            println!("{name}: ML-DSA-87 key id {}", hex::encode(pq::key_id(&pq::public_key(&s))));
            if kem {
                let k: [u8; 64] = random();
                write("mlkem", &k)?;
                println!("{name}: ML-KEM-1024 key id {}", hex::encode(pq::key_id(&pq::kem::encapsulation_key(&k))));
            }
            if ecdsa {
                write("secp256k1", &random::<32>())?;
            }
        }
        Cmd::Trust { role, name, operator } => {
            let mut p = load_policy()?;
            let n = Named { name: name.clone(), operator: if operator.is_empty() { name.clone() } else { operator }, pk: pq::public_key(&ml_seed(&name)?) };
            match role.as_str() {
                "vendor" => p.vendors.push(n),
                "observer" => p.observers.push(n),
                "witness" => p.witnesses.push(n),
                "switch" => p.switch_keys.push(n),
                r => bail!("unknown role {r}"),
            }
            write_json(&home().join("policy.json"), &Some(p))?;
        }
        Cmd::Release { key, min_seq, epoch, specs } => {
            ensure!(specs.len() % 4 == 0, "specs come in groups of ARTIFACT VERSION SEQ FILE");
            let seed = ml_seed(&key)?;
            let mut es = vec![];
            for s in specs.chunks(4) {
                es.push(entry(&seed, Kind::Release, &s[0], &s[1], s[2].parse()?, min_seq, epoch, file_digest(Path::new(&s[3]))?, vec![]));
            }
            let what: Vec<String> = specs.chunks(4).map(|s| format!("{} {}", s[0], s[1])).collect();
            post(cli.offline, &seed, es, &format!("release {} by {key}", what.join(", ")))?;
        }
        Cmd::Observe { key, source, artifact, version, file, classical_sig } => {
            let seed = ml_seed(&key)?;
            let sig = hex::decode(classical_sig)?;
            let ext = observed_ext(&source, 0, &sig, &Sha256::digest(&sig).into());
            let e = entry(&seed, Kind::Observed, &artifact, &version, 0, 0, 0, file_digest(&file)?, ext);
            post(cli.offline, &seed, vec![e], &format!("observed {artifact} {version} ({source}) by {key}"))?;
        }
        Cmd::Revoke { key, leaf, reason } => {
            let seed = ml_seed(&key)?;
            let t: [u8; 32] = hex::decode(&leaf)?.try_into().map_err(|_| anyhow::anyhow!("leaf is 32 bytes hex"))?;
            ensure!(load_log()?.leaves().contains(&t), "no entry with leaf {leaf} in the log");
            let e = entry(&seed, Kind::Revoke, "revoke", "", 0, 0, 0, [0; 32], [&t[..], &[reason]].concat());
            post(cli.offline, &seed, vec![e], &format!("revoke by {key}"))?;
        }
        Cmd::Handover { key, classical } => {
            use k256::ecdsa::{signature::Signer, Signature, SigningKey};
            let seed = ml_seed(&key)?;
            let new_pk = pq::public_key(&seed);
            let csk = SigningKey::from_slice(&load_seed::<32>(&classical, "secp256k1")?)?;
            let old_pk = csk.verifying_key().to_sec1_bytes().to_vec();
            // Only the new key's id fits a 6 KiB post; the full key is in QoreChain's PQC key registry.
            let new_id = pq::key_id(&new_pk);
            let old_sig: Signature = csk.sign(&[&b"kazashi/handover/v1"[..], &new_id].concat());
            // The new ML-DSA key signs the old key through the pack signature over this entry.
            let ext = handover_ext(&old_pk, &old_sig.to_bytes(), &new_id);
            let e = entry(&seed, Kind::KeyHandover, "key-handover", "", 0, 0, 0, Sha256::digest(&old_pk).into(), ext);
            post(cli.offline, &seed, vec![e], &format!("key handover {classical} -> {key}"))?;
        }
        Cmd::EmbargoSeal { key, to, artifact, input, output } => {
            let seed = ml_seed(&key)?;
            let plain = std::fs::read(&input)?;
            let ek = pq::kem::encapsulation_key(&load_seed::<64>(&to[0], "mlkem")?);
            ensure!(to.len() == 1, "prototype seals to one device maker per call");
            let sealed = pq::kem::seal(&ek, &random(), &plain).context("seal")?;
            std::fs::write(&output, &sealed)?;
            let ext = embargo_ext(&Sha256::digest(&sealed).into(), &[pq::key_id(&ek)]);
            // digest = the plaintext fix, revealed later by a normal release entry with the same digest
            let e = entry(&seed, Kind::EmbargoCommit, &artifact, "embargoed", 0, 0, 0, Sha256::digest(&plain).into(), ext);
            post(cli.offline, &seed, vec![e], &format!("embargo commit by {key}"))?;
            println!("sealed {} B -> {} ({} B, ML-KEM-1024 + ChaCha20-Poly1305)", plain.len(), output.display(), sealed.len());
        }
        Cmd::EmbargoOpen { key, input, output } => {
            let sealed = std::fs::read(&input)?;
            let plain = pq::kem::open(&load_seed::<64>(&key, "mlkem")?, &sealed).context("cannot open: wrong key or tampered")?;
            let log = load_log()?;
            let h: [u8; 32] = Sha256::digest(&sealed).into();
            let committed = log.packs.iter().flat_map(|p| &p.pack.entries).any(|e| e.kind == Kind::EmbargoCommit && e.ext.starts_with(&h));
            std::fs::write(&output, &plain)?;
            println!("opened {} B; commitment in log: {}", plain.len(), if committed { "yes" } else { "NO" });
        }
        Cmd::Sunset { key, tx, proof_of_break } => {
            let seed = ml_seed(&key)?;
            let r: [u8; 32] = if tx.is_empty() { [0; 32] } else { hex::decode(tx.trim_start_matches("0x"))?.try_into().map_err(|_| anyhow::anyhow!("tx is 32 bytes"))? };
            // ext = trigger (0 = Proof of Break, 1 = manual) | reference to the switch transaction
            let ext = [&[u8::from(!proof_of_break)][..], &r].concat();
            // Idempotent for the relay: one log entry per switch transaction.
            if r != [0; 32] && load_log()?.packs.iter().flat_map(|p| &p.pack.entries).any(|e| e.kind == Kind::Sunset && e.ext.get(1..) == Some(&r[..])) {
                println!("sunset for switch tx {tx} is already in the log; nothing to post");
                return Ok(());
            }
            let e = entry(&seed, Kind::Sunset, "sunset", "", 0, 0, 0, [0; 32], ext);
            post(cli.offline, &seed, vec![e], &format!("sunset ({}) by {key}", if proof_of_break { "Proof of Break" } else { "manual" }))?;
        }
        Cmd::Cosign { key } => {
            let mut log = load_log()?;
            let cp = log.checkpoint();
            // A witness re-checks the log before it signs.
            let alarms = log.watch(&load_policy()?, None);
            ensure!(alarms.is_empty(), "refusing to cosign: {alarms:?}");
            let c = Cosig::sign(&key, &ml_seed(&key)?, now(), &cp);
            match log.checkpoints.last_mut() {
                Some((last, sigs)) if *last == cp => sigs.push(c),
                _ => log.checkpoints.push((cp.clone(), vec![c])),
            }
            write_json(&home().join("log.json"), &log)?;
            print!("{}", cp.body());
            println!("— cosigned by {key}");
        }
        Cmd::Checkpoint => {
            let log = load_log()?;
            print!("{}", log.checkpoint().body());
            if let Some((_, sigs)) = log.checkpoints.last() {
                for s in sigs {
                    println!("— {} {}", s.name, hex::encode(&s.key_id[..4]));
                }
            }
        }
        Cmd::Check { file, now: t, dry } => {
            let (log, policy) = (load_log()?, load_policy()?);
            let dev_path = home().join("device.json");
            let mut dev: DeviceState = read_json(&dev_path)?;
            let art = std::fs::read(&file)?;
            let d: [u8; 32] = Sha256::digest(&art).into();
            let Some(ev) = log.evidence(&d, dev.checkpoint.as_ref().map(|c| c.size)) else {
                println!("REFUSED {}: NOT_IN_LOG (Level 0: no entry for {})", file.display(), hex::encode(d));
                std::process::exit(3);
            };
            match check(&art, &ev, &policy, &dev, &log.facts(&policy), t.unwrap_or_else(now)) {
                Ok(level) => {
                    println!("ACCEPTED {} as {level:?}: {} {} (seq {}), log #{} in tree {}, tx {}", file.display(), ev.entry.artifact, ev.entry.version, ev.entry.version_seq, ev.log_index, ev.checkpoint.size, ev.tx);
                    if !dry {
                        dev.installed(&ev);
                        write_json(&dev_path, &dev)?;
                    }
                }
                Err(r) => {
                    println!("REFUSED {}: {r:?}", file.display());
                    std::process::exit(3);
                }
            }
        }
        Cmd::Watch { ci, chain, follow, every } => {
            let ci: Option<Vec<(String, String)>> = ci
                .map(|p| -> Result<_> {
                    Ok(std::fs::read_to_string(p)?.lines().filter_map(|l| l.split_once(' ')).map(|(a, v)| (a.into(), v.trim().into())).collect())
                })
                .transpose()?;
            if !follow {
                if !watch_once(ci.as_deref(), chain)? {
                    std::process::exit(4);
                }
                return Ok(());
            }
            // Unattended: pick up new packs from the chain, re-check everything, keep going after an alarm.
            loop {
                println!("--- {}", now());
                if let Err(e) = sync(None).and_then(|_| watch_once(ci.as_deref(), chain)) {
                    println!("round failed (will retry): {e:#}");
                }
                std::thread::sleep(std::time::Duration::from_secs(every));
            }
        }
        Cmd::Init { site } => {
            let pol = home().join("policy.json");
            if pol.exists() {
                println!("keeping existing {}", pol.display());
            } else {
                fetch_to(&format!("{site}/policy.json"), &pol)?;
                println!("trust policy from {site}/policy.json -> {} (pin these keys in production)", pol.display());
            }
            sync(Some(format!("{site}/log.json")))?;
            println!("ready: try `kazashi check <file>`");
        }
        Cmd::Sync { feed } => sync(feed)?,
        Cmd::Pubkey { name } => println!("{}", hex::encode(pq::public_key(&ml_seed(&name)?))),
        Cmd::Sign { key, msg_hex } => println!("{}", hex::encode(pq::sign(&ml_seed(&key)?, &hex::decode(msg_hex)?))),
        Cmd::SignQorechaind { keyfile, msg_hex } => {
            use ml_dsa::{signature::Signer, ExpandedSigningKey, ExpandedSigningKeyBytes, MlDsa87, Signature};
            let sk = hex::decode(std::fs::read_to_string(&keyfile)?.trim())?;
            let enc = ExpandedSigningKeyBytes::<MlDsa87>::try_from(&sk[..]).map_err(|_| anyhow::anyhow!("not a 4896 B ML-DSA-87 key"))?;
            #[allow(deprecated)] // qorechaind stores only the expanded key, not the seed
            let key = ExpandedSigningKey::<MlDsa87>::from_expanded(&enc);
            let sig: Signature<MlDsa87> = key.sign(&hex::decode(msg_hex)?);
            println!("{}", hex::encode(sig.encode()));
        }
        Cmd::ExportWeb { out, files } => {
            let (log, policy) = (load_log()?, load_policy()?);
            let names: Vec<&Named> = policy.vendors.iter().chain(&policy.observers).chain(&policy.switch_keys).collect();
            let name_of = |id: &[u8; 32]| names.iter().find(|n| pq::key_id(&n.pk) == *id).map(|n| n.name.clone()).unwrap_or_else(|| "unknown".into());
            let mut idx = 0u64;
            let packs: Vec<_> = log
                .packs
                .iter()
                .map(|p| {
                    let es: Vec<_> = p
                        .pack
                        .entries
                        .iter()
                        .map(|e| {
                            idx += 1;
                            json!({"index": idx - 1, "kind": format!("{:?}", e.kind), "artifact": e.artifact, "version": e.version, "seq": e.version_seq, "epoch": e.key_epoch, "digest": hex::encode(e.digest), "leaf": hex::encode(e.leaf())})
                        })
                        .collect();
                    json!({"tx": p.tx, "height": p.height, "time": p.time, "inbox_seq": p.inbox_seq, "signer": name_of(&p.pack.signer_key_id), "bytes": p.pack.encode().len(), "root": hex::encode(p.pack.root), "entries": es})
                })
                .collect();
            let facts = log.facts(&policy);
            // One fresh device checks the files in the given order; its state carries forward.
            let mut dev = DeviceState::default();
            let checks: Vec<_> = files
                .iter()
                .map(|f| -> Result<_> {
                    let art = std::fs::read(f)?;
                    let d: [u8; 32] = Sha256::digest(&art).into();
                    let r = match log.evidence(&d, dev.checkpoint.as_ref().map(|c| c.size)) {
                        None => "REFUSED: NOT_IN_LOG (Level 0)".to_string(),
                        Some(ev) => match check(&art, &ev, &policy, &dev, &facts, now()) {
                            Ok(l) => {
                                dev.installed(&ev);
                                format!("ACCEPTED as {l:?}: {} {}", ev.entry.artifact, ev.entry.version)
                            }
                            Err(r) => format!("REFUSED: {r:?}"),
                        },
                    };
                    Ok(json!({"file": f.file_name().unwrap().to_string_lossy(), "digest": hex::encode(d), "result": r}))
                })
                .collect::<Result<_>>()?;
            let alarms: Vec<String> = log.watch(&policy, None).iter().map(|a| format!("{a:?}")).collect();
            let (cp, cosigs) = log.checkpoints.last().cloned().unwrap_or((log.checkpoint(), vec![]));
            let data = json!({
                "rollup": log.rollup_id, "generated": now(),
                "checkpoint": {"body": cp.body(), "size": cp.size, "cosigs": cosigs.iter().map(|c| json!({"name": c.name, "time": c.time, "key": hex::encode(&c.key_id[..8])})).collect::<Vec<_>>()},
                "witnesses": policy.witnesses.iter().map(|w| json!({"name": w.name, "key": hex::encode(&pq::key_id(&w.pk)[..8])})).collect::<Vec<_>>(),
                "packs": packs, "checks": checks, "alarms": alarms,
                "sunset_index": facts.sunset_index, "revoked": facts.revoked_leaves.iter().map(hex::encode).collect::<Vec<_>>(),
                "tree_root": hex::encode(merkle::root(&log.leaves())),
            });
            if let Some(d) = out.parent() { std::fs::create_dir_all(d)?; }
            write_json(&out, &data)?;
            println!("wrote {}", out.display());
        }
    }
    Ok(())
}
