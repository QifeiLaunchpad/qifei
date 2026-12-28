// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

interface IMLDSA {
    /// @dev Returns the function's own selector when the signature is valid.
    function verify(bytes calldata key, bytes32 digest, bytes calldata signature) external view returns (bytes4);
}

/// @notice Owns the launchpad and the flywheel. Every change needs two keys: an ordinary wallet and an ML-DSA-65 signature.
/// One stolen key is not enough.
contract QuantumGuard {
    uint256 public constant RECOVERY_DELAY = 14 days;

    IMLDSA public immutable verifier;
    address public wallet;
    bytes32 public keyHash; // keccak256 of the expanded ML-DSA-65 public key
    uint256 public nonce;

    bytes32 public pendingKeyHash;
    uint256 public pendingAt;

    event Executed(uint256 indexed nonce, address indexed target, bytes data);
    event RecoveryRequested(bytes32 newKeyHash, uint256 readyAt);
    event RecoveryCancelled();
    event KeysChanged(address wallet, bytes32 keyHash);

    error Unauthorized();
    error BadKey();
    error BadSignature();
    error NotReady();

    constructor(IMLDSA v, address wallet_, bytes32 keyHash_) {
        require(address(v).code.length > 0 && wallet_ != address(0) && keyHash_ != 0);
        (verifier, wallet, keyHash) = (v, wallet_, keyHash_);
    }

    function digest(uint256 n, address target, bytes calldata data) public view returns (bytes32) {
        return keccak256(abi.encode("QIFEI_GUARD_V1", block.chainid, address(this), n, target, keccak256(data)));
    }

    function execute(address target, bytes calldata data, bytes calldata key, bytes calldata signature)
        external
        returns (bytes memory out)
    {
        if (msg.sender != wallet) revert Unauthorized();
        _check(digest(nonce, target, data), key, signature);
        emit Executed(nonce++, target, data);
        bool ok;
        (ok, out) = target.call(data);
        if (!ok) {
            assembly ("memory-safe") {
                revert(add(out, 32), mload(out))
            }
        }
    }

    /// @notice Reached through `execute` on this contract, so both keys have agreed.
    function setKeys(address wallet_, bytes32 keyHash_) external {
        if (msg.sender != address(this)) revert Unauthorized();
        _set(wallet_, keyHash_);
    }

    /// @notice If the quantum key is lost the wallet can replace it, in public, after 14 days.
    function requestRecovery(bytes32 newKeyHash) external {
        if (msg.sender != wallet || newKeyHash == 0) revert Unauthorized();
        pendingKeyHash = newKeyHash;
        pendingAt = block.timestamp + RECOVERY_DELAY;
        emit RecoveryRequested(newKeyHash, pendingAt);
    }

    /// @notice The quantum key alone can stop a recovery and name a new wallet: that is the answer to a stolen wallet.
    function rejectRecovery(address newWallet, bytes calldata key, bytes calldata signature) external {
        if (pendingAt == 0) revert NotReady();
        bytes32 d = keccak256(abi.encode("QIFEI_REJECT_V1", block.chainid, address(this), nonce, newWallet));
        _check(d, key, signature);
        ++nonce;
        emit RecoveryCancelled();
        _set(newWallet, keyHash);
    }

    function finishRecovery() external {
        if (msg.sender != wallet) revert Unauthorized();
        if (pendingAt == 0 || block.timestamp < pendingAt) revert NotReady();
        ++nonce;
        _set(wallet, pendingKeyHash);
    }

    function _set(address wallet_, bytes32 keyHash_) private {
        require(wallet_ != address(0) && keyHash_ != 0);
        (wallet, keyHash, pendingKeyHash, pendingAt) = (wallet_, keyHash_, 0, 0);
        emit KeysChanged(wallet_, keyHash_);
    }

    function _check(bytes32 d, bytes calldata key, bytes calldata signature) private view {
        if (keccak256(key) != keyHash) revert BadKey();
        try verifier.verify(key, d, signature) returns (bytes4 r) {
            if (r != IMLDSA.verify.selector) revert BadSignature();
        } catch {
            revert BadSignature();
        }
    }
}
