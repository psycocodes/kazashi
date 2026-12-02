// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IPQC {
    function pqcVerify(bytes calldata pubkey, bytes calldata signature, bytes calldata message) external view returns (bool);
}

/// The Q-Day switch (SPEC §8) and the witness bond (SPEC §9) on the QoreChain EVM.
///
/// Proof of Break: the lock is a secp256k1 point whose x coordinate is a SHA-256 output, so nobody
/// knows its private key. The constructor re-derives the point on chain (modexp square root), so
/// anyone can see the lock is honest. A valid ECDSA signature for the lock's address can only come
/// from breaking secp256k1: claiming it pays the pot and flips the sunset.
///
/// Manual switch: k-of-n switch holders sign the sunset message with ML-DSA-87, checked by pqcVerify.
/// Witness bond: a witness that cosigned two different roots for one tree size loses its bond,
/// half to the reporter and half to the pot.
contract KazashiSwitch {
    IPQC constant PQC = IPQC(0x0000000000000000000000000000000000000a01);
    uint256 constant P = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEFFFFFC2F;

    address public immutable lock;
    uint256 public immutable lockX;
    uint256 public immutable withdrawDelay;
    uint256 public immutable unbondDelay;
    uint256 public immutable switchK;
    bytes32[] public switchKeyHashes; // keccak256 of each holder's ML-DSA-87 public key

    bool public sunset;
    uint8 public sunsetTrigger; // 0 = Proof of Break, 1 = manual
    uint256 public pot;

    struct Pending { uint256 amount; uint256 notBefore; }
    mapping(address => uint256) public funded;
    mapping(address => Pending) public withdrawals;

    struct Bond { uint256 amount; bytes32 pkHash; uint256 unbondAfter; }
    mapping(address => Bond) public bonds;

    event Funded(address indexed from, uint256 amount);
    event WithdrawRequested(address indexed who, uint256 amount, uint256 notBefore);
    event Withdrawn(address indexed who, uint256 amount);
    event Sunset(uint8 trigger, address indexed by, uint256 paid);
    event Bonded(address indexed witness, uint256 amount, bytes32 pkHash);
    event Unbonded(address indexed witness, uint256 amount);
    event Slashed(address indexed witness, address indexed reporter, uint256 amount);

    /// @param ctr the smallest counter that puts SHA-256("kazashi/lock/v1/" | rung | ctr) on the curve
    constructor(uint8 rung, uint32 ctr, uint256 _withdrawDelay, uint256 _unbondDelay, bytes32[] memory _switchKeyHashes, uint256 _k) {
        uint256 x = uint256(sha256(abi.encodePacked("kazashi/lock/v1/", rung, ctr)));
        require(x < P, "x");
        uint256 rhs = addmod(mulmod(mulmod(x, x, P), x, P), 7, P);
        uint256 y = modexp(rhs, (P + 1) / 4);
        require(mulmod(y, y, P) == rhs, "not on curve");
        if (y & 1 == 1) y = P - y; // even y, canonical
        lockX = x;
        lock = address(uint160(uint256(keccak256(abi.encodePacked(x, y)))));
        withdrawDelay = _withdrawDelay;
        unbondDelay = _unbondDelay;
        switchKeyHashes = _switchKeyHashes;
        require(_k > 0 && _k <= _switchKeyHashes.length, "k");
        switchK = _k;
    }

    function modexp(uint256 b, uint256 e) internal view returns (uint256 r) {
        (bool ok, bytes memory out) = address(5).staticcall(abi.encodePacked(uint256(32), uint256(32), uint256(32), b, e, P));
        require(ok && out.length == 32, "modexp");
        r = uint256(bytes32(out));
    }

    // ---------------- pot ----------------

    function fund() external payable {
        require(!sunset, "sunset");
        funded[msg.sender] += msg.value;
        pot += msg.value;
        emit Funded(msg.sender, msg.value);
    }

    /// The delay stops a funder from pulling out when they see a claim coming.
    function requestWithdraw(uint256 amount) external {
        require(!sunset && amount <= funded[msg.sender], "amount");
        funded[msg.sender] -= amount;
        withdrawals[msg.sender] = Pending(withdrawals[msg.sender].amount + amount, block.timestamp + withdrawDelay);
        emit WithdrawRequested(msg.sender, amount, block.timestamp + withdrawDelay);
    }

    function withdraw() external {
        Pending memory w = withdrawals[msg.sender];
        require(!sunset, "sunset: pot is paid out");
        require(w.amount > 0 && block.timestamp >= w.notBefore, "not yet");
        delete withdrawals[msg.sender];
        pot -= w.amount;
        (bool ok,) = msg.sender.call{value: w.amount}("");
        require(ok, "send");
        emit Withdrawn(msg.sender, w.amount);
    }

    // ---------------- Q-Day switch ----------------

    /// The digest is computed here and bound to the payout, so a claim cannot be front-run or replayed.
    function claimDigest(address payout) public view returns (bytes32) {
        return keccak256(abi.encode(keccak256("KazashiProofOfBreak(uint256 chainId,address contract,address lock,address payout)"), block.chainid, address(this), lock, payout));
    }

    function claim(address payable payout, uint8 v, bytes32 r, bytes32 s) external {
        require(!sunset, "sunset");
        address got = ecrecover(claimDigest(payout), v, r, s);
        require(got != address(0) && got == lock, "not a break");
        _sunset(0, payout);
    }

    function sunsetMessage() public view returns (bytes memory) {
        return abi.encodePacked("kazashi/sunset/v1/", block.chainid, address(this));
    }

    /// k distinct switch holders, each an ML-DSA-87 signature over sunsetMessage().
    function manualSunset(uint256[] calldata idx, bytes[] calldata pks, bytes[] calldata sigs) external {
        require(!sunset, "sunset");
        require(idx.length >= switchK && idx.length == pks.length && pks.length == sigs.length, "k");
        bytes memory m = sunsetMessage();
        for (uint256 i = 0; i < idx.length; i++) {
            for (uint256 j = 0; j < i; j++) require(idx[j] != idx[i], "dup");
            require(keccak256(pks[i]) == switchKeyHashes[idx[i]], "not a holder");
            require(PQC.pqcVerify(pks[i], sigs[i], m), "bad ML-DSA sig");
        }
        _sunset(1, payable(address(0)));
    }

    function _sunset(uint8 trigger, address payable payout) internal {
        sunset = true;
        sunsetTrigger = trigger;
        uint256 paid;
        if (payout != address(0)) {
            paid = pot;
            pot = 0;
            (bool ok,) = payout.call{value: paid}("");
            require(ok, "send");
        }
        emit Sunset(trigger, msg.sender, paid);
    }

    // ---------------- witness bond ----------------

    function bond(bytes calldata mldsaPk) external payable {
        require(mldsaPk.length == 2592 && msg.value > 0, "bond");
        Bond storage b = bonds[msg.sender];
        require(b.pkHash == bytes32(0) || b.pkHash == keccak256(mldsaPk), "key");
        b.amount += msg.value;
        b.pkHash = keccak256(mldsaPk);
        b.unbondAfter = 0;
        emit Bonded(msg.sender, b.amount, b.pkHash);
    }

    function startUnbond() external {
        require(bonds[msg.sender].amount > 0, "no bond");
        bonds[msg.sender].unbondAfter = block.timestamp + unbondDelay;
    }

    /// The delay keeps a witness from dodging a pending slash.
    function unbond() external {
        Bond memory b = bonds[msg.sender];
        require(b.unbondAfter != 0 && block.timestamp >= b.unbondAfter, "not yet");
        delete bonds[msg.sender];
        (bool ok,) = msg.sender.call{value: b.amount}("");
        require(ok, "send");
        emit Unbonded(msg.sender, b.amount);
    }

    /// Two signed C2SP cosignature texts ("cosignature/v1\ntime T\n<origin>\n<size>\n<root>\n") from one witness,
    /// same origin and size, different roots. Evidence travels in calldata; no rollup state is read.
    function slashEquivocation(address witness, bytes calldata pk, bytes calldata msgA, bytes calldata sigA, bytes calldata msgB, bytes calldata sigB) external {
        Bond memory b = bonds[witness];
        require(b.amount > 0 && keccak256(pk) == b.pkHash, "no bond");
        (bytes32 oA, bytes32 nA, bytes32 rA) = cosigFields(msgA);
        (bytes32 oB, bytes32 nB, bytes32 rB) = cosigFields(msgB);
        require(oA == keccak256("kazashi.qorechain/diana") && oA == oB && nA == nB && rA != rB, "not equivocation");
        require(PQC.pqcVerify(pk, sigA, msgA) && PQC.pqcVerify(pk, sigB, msgB), "bad ML-DSA sig");
        delete bonds[witness];
        uint256 half = b.amount / 2;
        pot += b.amount - half;
        (bool ok,) = msg.sender.call{value: half}("");
        require(ok, "send");
        emit Slashed(witness, msg.sender, b.amount);
    }

    /// keccak of the origin, size and root lines of a cosignature text.
    function cosigFields(bytes calldata m) public pure returns (bytes32 origin, bytes32 size, bytes32 root) {
        bytes memory head = "cosignature/v1\ntime ";
        require(m.length > head.length && keccak256(m[:head.length]) == keccak256(head), "not a cosignature");
        uint256[6] memory nl;
        uint256 n;
        for (uint256 i = 0; i < m.length && n < 6; i++) if (m[i] == 0x0a) nl[n++] = i;
        require(n == 5 && nl[4] == m.length - 1, "shape");
        origin = keccak256(m[nl[1] + 1:nl[2]]);
        size = keccak256(m[nl[2] + 1:nl[3]]);
        root = keccak256(m[nl[3] + 1:nl[4]]);
    }

    receive() external payable {
        pot += msg.value;
        emit Funded(msg.sender, msg.value);
    }
}
