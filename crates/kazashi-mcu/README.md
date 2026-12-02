# kazashi-mcu: the install checker on a Cortex-M3

This firmware runs the device-side check, `kazashi_core::checker::check`, on a bare-metal
ARM Cortex-M3 emulated by QEMU. That is the same code the CLI uses: all 9 rules,
ML-DSA-87 signature verification, RFC 6962 inclusion proofs and 2-of-3 witness cosignatures.
There is no OS, no `std` and no host help. The only host I/O is ARM semihosting, used to print
results and exit.

## What it shows

- `kazashi-core` builds unchanged for `thumbv7m-none-eabi`, as `no_std` + `alloc`.
  No core code was modified.
- A genuine release is **accepted at L2**. That needs 3 ML-DSA-87 verifications on the chip:
  the vendor pack signature and 2 witness cosignatures.
- A tampered image is **refused with `DIGEST_MISMATCH`**.
- A release whose pack signature has one flipped bit is **refused with `BAD_SIGNATURE`**.
  This shows that ML-DSA-87 rejection really happens on the device.

## Run it

```sh
./scripts/qemu.sh
```

This one command does the following:

1. Installs rustup user-local into `~/.local/share/kazashi-mcu`, only if it is missing.
   It never edits `PATH`, your profile or `~/.cargo`.
2. Generates test vectors on the host with `gen/`.
3. Builds the firmware in release mode.
4. Prints its size.
5. Boots it in QEMU.

The script exits non-zero if any verdict is unexpected.

QEMU comes from `PATH`. If it is missing, install it:

- Arch: `sudo pacman -S qemu-system-arm`
- Debian/Ubuntu: `sudo apt install qemu-system-arm`

## Real output (QEMU 11.1.3, rustc 1.100.1)

```
==> generating test vectors on the host (real ML-DSA-87 keys, 2-of-3 witnesses)
wrote 106049 bytes to ../vectors.bin
==> building firmware (thumbv7m-none-eabi, release)
   text	   data	    bss	    dec	    hex	filename
 156516	      0	 262188	 418704	  66390	.../kazashi-mcu/target/thumbv7m-none-eabi/release/kazashi-mcu
==> running in QEMU: QEMU emulator version 11.1.3
kazashi-mcu: Cortex-M3 (QEMU mps2-an385), 106049 test-vector bytes, 3 witnesses, k=2
kazashi-mcu: firmware 1.1 -> ACCEPTED L2   (~57049640 instructions)
kazashi-mcu: tampered -> REFUSED DIGEST_MISMATCH   (~2880 instructions)
kazashi-mcu: forged signature -> REFUSED BAD_SIGNATURE   (~18886400 instructions)
kazashi-mcu: peak heap 106244 B of 262144 B, peak stack 192724 B
kazashi-mcu: all verdicts as expected
==> QEMU exited 0 after 601 ms host wall time
```

## Size and memory

| | bytes | notes |
|---|---|---|
| `.text` (code) | 42,680 | Checker, ML-DSA-87 verify, SHA-256, Merkle, postcard, runtime |
| `.rodata` | 112,812 | 106,049 of this is the embedded test vector. About 6.8 KB is real constants. |
| Flash needed without the vectors | about 50 KB | |
| Peak heap | 106,244 | Mostly the decoded vectors: 4 public keys of 2,592 B and 3 evidences of about 14 KB. The keys and signatures arrive hex-encoded, so decoding briefly holds both forms. |
| Peak stack | 192,724 | Measured by painting the stack. Most of it is likely the expanded ML-DSA-87 verifying key held by the `ml-dsa` crate, plus `postcard` decode frames. |
| Total working RAM | about 300 KB | |

### Why mps2-an385 and not lm3s6965

The `lm3s6965evb` machine has only 64 KB of RAM. An expanded ML-DSA-87 verifying key
(an 8×7 NTT matrix) is about 57 KB on its own, so the check cannot fit there.
`mps2-an385` is an ARM reference board with the same Cortex-M3 core and 4 MB of SRAM.
The ~300 KB measured above fits real parts such as the STM32F4/F7/H7 or the nRF5340.

Reducing that RAM is future work, not done here. Two options:

- Pass raw binary instead of hex-in-postcard.
- Use an ML-DSA implementation that expands the matrix one row at a time.

## Instruction counts

QEMU does not model the DWT cycle counter; it reads 0. Instead, QEMU runs with
`-icount shift=0`, so 1 guest instruction equals 1 ns of virtual time. The firmware counts
SysTick at the 25 MHz core clock, so 1 tick equals 40 instructions, accurate to ±40.

These are **instruction counts, not cycle counts**. As a rough guide, one ML-DSA-87 verify
takes about 19 M instructions, and a full L2 accept takes about 57 M. On a real Cortex-M3/M4
at 100 MHz, expect somewhere around 0.6–1 s for an accept. That estimate has not been
measured on hardware.

## Layout

- `gen/` is the host binary. It uses the real `kazashi-core` with `std` to build a one-pack log:
  - a vendor key
  - releases 1.0 and 1.1
  - a checkpoint cosigned by 2 of 3 witnesses

  It writes `(Policy, LogFacts, now, [(name, artifact, Evidence)])` as postcard to
  `vectors.bin`. Signing is deterministic, so the output is reproducible.
- `src/main.rs` is the firmware. It decodes `include_bytes!("../vectors.bin")`, runs `check`
  for each case, reports peak heap and stack, and exits through semihosting.
- `.cargo/config.toml` sets the target and the QEMU runner, so `cargo run --release`
  in this directory also works.
- Both crates are their own workspaces, outside the root workspace, so `cargo test` at the
  repo root is unaffected.
