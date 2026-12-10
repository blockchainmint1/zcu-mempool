import { describe, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";

const root = new URL("./", import.meta.url);
const text = (path: string) => readFile(new URL(path, root), "utf8");

describe("reviewed ZCU archive configuration", () => {
  test("uses the canonical chain identity and complete empty genesis allocation", async () => {
    const genesis = JSON.parse(await text("config/genesis.json"));
    expect(genesis.config.chainId).toBe(90031273);
    expect(genesis.config.scrypt.requiredCoinbaseAddress.toLowerCase()).toBe(
      "0xe3aa1b921b0865e4092eb2ce2672fcac3990bdfe",
    );
    expect(genesis.config.scrypt.requiredCoinbaseActivationHeight).toBe(1);
    expect(genesis.alloc).toEqual({});
    expect(await text("verify_archive.py")).toContain(
      "0x5955f084185288486e2917322958294b47e4a94156f4d02bbb918dfdadcd515a",
    );
  });

  test("pins all three official authenticated peers on the current P2P port", async () => {
    const peers = JSON.parse(await text("config/static-nodes.json")) as string[];
    expect(peers).toHaveLength(3);
    expect(peers.map((peer) => peer.split("@")[1])).toEqual([
      "34.203.169.66:31347",
      "34.204.141.211:31347",
      "52.54.211.140:31347",
    ]);
    expect(new Set(peers.map((peer) => peer.slice(8, 136))).size).toBe(3);
  });

  test("contains public peer certificates only, never private key material", async () => {
    const cert = await text("config/node_cert.pem");
    const root = await text("config/root_public_key.pem");
    expect(cert).toContain("BEGIN CERTIFICATE");
    expect(root).toContain("BEGIN PUBLIC KEY");
    expect(cert + root).not.toContain("PRIVATE KEY");
  });

  test("retains all state and exposes only eth/net/web3/debug on the private address", async () => {
    const install = await text("install.sh");
    for (const flag of [
      "--syncmode full",
      "--gcmode archive",
      "--snapshot=false",
      "--nodiscover",
      "--http.api eth,net,web3,debug",
      "--http.addr $ARCHIVE_PRIVATE_IP",
      "--port 31347",
    ])
      expect(install).toContain(flag);
    expect(install).not.toContain("--http.addr 0.0.0.0");
    expect(install).not.toContain("--http.api eth,net,web3,admin");
    expect(install).not.toContain("--http.api eth,net,web3,personal");
    expect(install).not.toContain("--ws \\");
    expect(install).not.toContain("--mine \\");
    expect(install).toContain('chown -R root:root "$ROOT"');
    expect(install).toContain("ReadWritePaths=$DATA_DIR");
    expect(install).not.toContain("ReadWritePaths=$ROOT $DATA_DIR");
    expect(install).not.toContain("balance-history up");
  });

  test("pins the compiler and node source with an independent Go checksum", async () => {
    const install = await text("install.sh");
    expect(install).toContain("GETH_COMMIT=a877cbb27062ff7f42f8336075a911d1dc18ed4b");
    expect(install).toContain("GO_VERSION=go1.21.13");
    expect(install).toContain(
      "GO_SHA256=502fc16d5910562461e6a6631fb6377de2322aad7304bf2bcd23500ba9dab4a7",
    );
    expect(install).toContain("sha256sum -c -");
  });

  test("the example carries no address the installer would reject and SSH narrowing is optional", async () => {
    const example = await text("archive.env.example");
    expect(example).not.toContain("203.0.113.");
    expect(example).toMatch(/^ARCHIVE_PUBLIC_IP=$/m);
    const install = await text("install.sh");
    expect(install).toContain('ufw allow from "$ARCHIVE_ADMIN_SSH_CIDR" to any port 22 proto tcp');
    expect(install).toContain("ufw allow OpenSSH");
  });
});
