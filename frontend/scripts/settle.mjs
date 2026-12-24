// settle needs two signatures, which the Stellar CLI cannot collect. Reads secrets from the environment only.
import { Keypair, Networks, contract } from "@stellar/stellar-sdk";
const need = (k) => { if (!process.env[k]) throw new Error(`Set ${k}`); return process.env[k]; };
const client = Keypair.fromSecret(need("CLIENT_SECRET"));
const freelancer = Keypair.fromSecret(need("FREELANCER_SECRET"));
const pass = Networks.TESTNET;
const escrow = await contract.Client.from({
  contractId: need("CONTRACT_ID"), networkPassphrase: pass, rpcUrl: "https://soroban-testnet.stellar.org",
  publicKey: client.publicKey(), ...contract.basicNodeSigner(client, pass),
});
const tx = await escrow.settle({ id: BigInt(need("AGREEMENT_ID")), index: Number(need("INDEX")), to_freelancer: BigInt(need("TO_FREELANCER")) });
await tx.signAuthEntries({ address: freelancer.publicKey(), signAuthEntry: contract.basicNodeSigner(freelancer, pass).signAuthEntry });
const sent = await tx.signAndSend();
const status = sent.getTransactionResponse?.status;
console.log("settle", sent.sendTransactionResponse?.hash, status);
if (status !== "SUCCESS") process.exit(1);
