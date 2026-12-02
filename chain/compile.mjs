// Compile contracts/KazashiSwitch.sol with solc-js; writes chain/KazashiSwitch.json (abi + bytecode).
import solc from "solc";
import { readFileSync, writeFileSync } from "node:fs";
const src = readFileSync(new URL("../contracts/KazashiSwitch.sol", import.meta.url), "utf8");
const out = JSON.parse(solc.compile(JSON.stringify({
  language: "Solidity", sources: { "KazashiSwitch.sol": { content: src } },
  settings: { viaIR: true, optimizer: { enabled: true, runs: 200 }, evmVersion: "cancun", outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } } },
})));
for (const e of out.errors || []) console.error(e.formattedMessage);
if ((out.errors || []).some((e) => e.severity === "error")) process.exit(1);
const c = out.contracts["KazashiSwitch.sol"].KazashiSwitch;
writeFileSync(new URL("./KazashiSwitch.json", import.meta.url), JSON.stringify({ abi: c.abi, bytecode: "0x" + c.evm.bytecode.object }, null, 1));
console.log("bytecode", c.evm.bytecode.object.length / 2, "B");
