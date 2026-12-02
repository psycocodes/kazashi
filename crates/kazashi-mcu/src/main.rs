//! kazashi-mcu: the Kazashi install checker (all 9 rules, ML-DSA-87 verify) on a Cortex-M3.
//! Test vectors come from `gen/` on the host; output goes over ARM semihosting.
#![no_std]
#![no_main]
extern crate alloc;

use alloc::{string::String, vec::Vec};
use core::alloc::{GlobalAlloc, Layout};
use core::sync::atomic::{AtomicUsize, Ordering};
use cortex_m::peripheral::{syst::SystClkSource, Peripherals, SYST};
use cortex_m_rt::entry;
use cortex_m_semihosting::{debug, hprintln};
use embedded_alloc::LlffHeap;
use kazashi_core::checker::{self, DeviceState, Evidence, LogFacts, Policy};
use panic_semihosting as _;

const HEAP_SIZE: usize = 256 * 1024;
static VECTORS: &[u8] = include_bytes!("../vectors.bin");

/// LlffHeap plus a high-water mark, so the README can state peak heap honestly.
struct PeakHeap(LlffHeap);
static PEAK: AtomicUsize = AtomicUsize::new(0);
unsafe impl GlobalAlloc for PeakHeap {
    unsafe fn alloc(&self, l: Layout) -> *mut u8 {
        let p = unsafe { self.0.alloc(l) };
        PEAK.fetch_max(self.0.used(), Ordering::Relaxed);
        p
    }
    unsafe fn dealloc(&self, p: *mut u8, l: Layout) {
        unsafe { self.0.dealloc(p, l) }
    }
}
#[global_allocator]
static HEAP: PeakHeap = PeakHeap(LlffHeap::empty());

const PAINT: u32 = 0xA5A5_A5A5;
unsafe extern "C" {
    static mut __sheap: u32; // first free RAM word after .bss/.uninit (cortex-m-rt)
    static _stack_start: u32; // top of stack
}

/// Fill unused RAM between the statics and the current stack pointer with a pattern.
fn paint_stack() {
    let lo = &raw mut __sheap;
    let hi = (cortex_m::register::msp::read() - 256) as *mut u32;
    let mut p = lo;
    while p < hi {
        unsafe { p.write_volatile(PAINT) };
        p = p.wrapping_add(1);
    }
}

/// Bytes of stack ever touched: from the top down to the lowest overwritten painted word.
fn stack_used() -> usize {
    let mut p = &raw const __sheap;
    while unsafe { p.read_volatile() } == PAINT {
        p = p.wrapping_add(1);
    }
    &raw const _stack_start as usize - p as usize
}

#[entry]
fn main() -> ! {
    paint_stack();
    {
        use core::mem::MaybeUninit;
        static mut MEM: [MaybeUninit<u8>; HEAP_SIZE] = [MaybeUninit::uninit(); HEAP_SIZE];
        unsafe { HEAP.0.init(&raw mut MEM as usize, HEAP_SIZE) }
    }
    let mut cp = Peripherals::take().unwrap();
    // DWT CYCCNT reads 0 in QEMU. Instead run QEMU with `-icount shift=0` (1 guest instruction
    // = 1 ns virtual time) and count SysTick at the 25 MHz core clock: 1 tick = 40 instructions.
    cp.SYST.set_clock_source(SystClkSource::Core);
    cp.SYST.set_reload(0x00FF_FFFF);
    cp.SYST.clear_current();
    cp.SYST.enable_counter();

    type Vectors = (Policy, LogFacts, u64, Vec<(String, Vec<u8>, Evidence)>);
    let (policy, facts, now, cases): Vectors = postcard::from_bytes(VECTORS).expect("vectors decode");
    hprintln!("kazashi-mcu: Cortex-M3 (QEMU mps2-an385), {} test-vector bytes, {} witnesses, k={}", VECTORS.len(), policy.witnesses.len(), policy.cosig_k);

    let state = DeviceState::default();
    let mut ok = true;
    for (i, (name, artifact, ev)) in cases.iter().enumerate() {
        let t0 = SYST::get_current();
        let r = checker::check(artifact, ev, &policy, &state, &facts, now);
        // SysTick counts down, 24 bits: one wrap = 671M instructions, far above one check.
        let insns = (t0.wrapping_sub(SYST::get_current()) & 0x00FF_FFFF) as u64 * 40;
        match r {
            Ok(level) => hprintln!("kazashi-mcu: {} -> ACCEPTED {:?}   (~{} instructions)", name, level, insns),
            Err(why) => hprintln!("kazashi-mcu: {} -> REFUSED {:?}   (~{} instructions)", name, why, insns),
        }
        // Case 0 is the genuine release; every other case must be refused.
        ok &= r.is_ok() == (i == 0);
    }
    hprintln!("kazashi-mcu: peak heap {} B of {} B, peak stack {} B", PEAK.load(Ordering::Relaxed), HEAP_SIZE, stack_used());
    hprintln!("kazashi-mcu: {}", if ok { "all verdicts as expected" } else { "UNEXPECTED VERDICT" });
    debug::exit(if ok { debug::EXIT_SUCCESS } else { debug::EXIT_FAILURE });
    loop {}
}
