import anchorPkg from "@anchor-lang/core";
const anchor: any = anchorPkg;
const BN = anchor.BN;
import { createMint, getOrCreateAssociatedTokenAccount, mintTo, getAccount, approve, revoke, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { Keypair, PublicKey, SystemProgram, Transaction } from "@solana/web3.js";
import { expect } from "chai";

const U = (x: number) => new BN(x * 1e6);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("kefil", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const program = anchor.workspace.kefil as any;
  const conn = provider.connection;
  const admin = (provider.wallet as any).payer as Keypair;
  const names = ["ali", "ayse", "can", "deniz", "ece"];
  const people = names.map(() => Keypair.generate());
  const [ali, ayse, can, deniz, ece] = people;
  const autopay = Keypair.generate(); // Ali's auto-pay agent
  const stranger = Keypair.generate();
  const atas: Record<string, PublicKey> = {};
  let mint: PublicKey;
  const TREASURY = new PublicKey("79EQezEMt97EfMjMbfguBhWCiNUdbZYWoSWuerk592ps");
  let treasuryToken: PublicKey;

  const pda = (seeds: (Buffer | Uint8Array)[]) => PublicKey.findProgramAddressSync(seeds, program.programId)[0];
  const circlePda = (id: number) => pda([Buffer.from("circle"), new BN(id).toArrayLike(Buffer, "le", 8)]);
  const vaultPda = (c: PublicKey) => pda([Buffer.from("vault"), c.toBuffer()]);
  const marketPda = (c: PublicKey, m: PublicKey) => pda([Buffer.from("market"), c.toBuffer(), m.toBuffer()]);
  const positionPda = (mk: PublicKey, o: PublicKey) => pda([Buffer.from("position"), mk.toBuffer(), o.toBuffer()]);
  const repPda = (w: PublicKey) => pda([Buffer.from("reputation"), w.toBuffer()]);
  const bal = async (k: Keypair) => Number((await getAccount(conn, atas[k.publicKey.toBase58()])).amount) / 1e6;

  async function expectErr(p: Promise<any>, name: string) {
    try {
      await p;
      expect.fail("should have failed");
    } catch (e: any) {
      expect(String(e)).to.include(name);
    }
  }

  const ID = 7;
  const circle = circlePda(ID);
  const vault = vaultPda(circle);
  const marketsOf = () => people.map((p) => marketPda(circle, p.publicKey));

  before(async () => {
    const tx = new Transaction();
    for (const k of people) tx.add(SystemProgram.transfer({ fromPubkey: admin.publicKey, toPubkey: k.publicKey, lamports: 1e9 }));
    await provider.sendAndConfirm(tx);
    mint = await createMint(conn, admin, admin.publicKey, null, 6);
    for (const k of people) {
      const a = await getOrCreateAssociatedTokenAccount(conn, admin, mint, k.publicKey);
      atas[k.publicKey.toBase58()] = a.address;
      await mintTo(conn, admin, mint, a.address, admin, 2000e6);
    }
    treasuryToken = (await getOrCreateAssociatedTokenAccount(conn, admin, mint, TREASURY)).address;
    const t2 = new Transaction();
    for (const k of [autopay, stranger]) t2.add(SystemProgram.transfer({ fromPubkey: admin.publicKey, toPubkey: k.publicKey, lamports: 1e8 }));
    await provider.sendAndConfirm(t2);
    // Ali lets his auto-pay agent spend up to 150 tUSDC from his own account. He keeps custody and can revoke.
    await approve(conn, admin, atas[ali.publicKey.toBase58()], autopay.publicKey, ali, 150e6);
  });

  it("creates a circle: 100 USDC, 5 members, 3s rounds, 1s grace, 20 stake", async () => {
    await program.methods
      .createCircle(new BN(ID), U(100), 5, new BN(3), new BN(1), U(20), "Test circle")
      .accounts({ admin: admin.publicKey, mint, tokenProgram: TOKEN_PROGRAM_ID })
      .rpc();
    const c = await program.account.circle.fetch(circle);
    expect(c.state).to.eq(0);
    expect(c.contribution.toNumber()).to.eq(100e6);
  });

  const join = (k: Keypair, stake: number) =>
    program.methods
      .join(U(stake))
      .accounts({ member: k.publicKey, circle, mint, vault, memberToken: atas[k.publicKey.toBase58()], tokenProgram: TOKEN_PROGRAM_ID })
      .signers([k])
      .rpc();

  it("rejects a self-stake below the minimum", async () => {
    await expectErr(join(ali, 10), "StakeTooLow");
  });

  it("five members join with self-stakes", async () => {
    await join(ali, 40);
    await join(ayse, 30);
    await join(can, 20);
    await join(deniz, 25);
    await join(ece, 20);
    const c = await program.account.circle.fetch(circle);
    expect(c.members.length).to.eq(5);
    const m = await program.account.market.fetch(marketPda(circle, can.publicKey));
    expect(m.yesPool.toNumber()).to.eq(20e6);
  });

  const trade = (k: Keypair, member: Keypair, amount: number, yes: boolean) =>
    (yes ? program.methods.vouch(U(amount)) : program.methods.insure(U(amount)))
      .accounts({
        trader: k.publicKey,
        circle,
        market: marketPda(circle, member.publicKey),
        mint,
        vault,
        traderToken: atas[k.publicKey.toBase58()],
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([k])
      .rpc();

  it("friends vouch and late receivers insure", async () => {
    await trade(ayse, ali, 30, true);
    await trade(ali, ayse, 20, true);
    await trade(ece, deniz, 15, true);
    await trade(ece, can, 30, false); // Ece insures against Can
    await trade(deniz, can, 10, false);
    await expectErr(trade(can, can, 5, false), "SelfInsurance"); // no protection on your own default
    const m = await program.account.market.fetch(marketPda(circle, can.publicKey));
    expect(m.noPool.toNumber()).to.eq(40e6);
  });

  it("only the admin can start; start locks order by trust score", async () => {
    const rem = marketsOf().map((pubkey) => ({ pubkey, isSigner: false, isWritable: false }));
    await expectErr(program.methods.startCircle().accounts({ admin: ali.publicKey, circle }).remainingAccounts(rem).signers([ali]).rpc(), "NotAdmin");
    await program.methods.startCircle().accounts({ admin: admin.publicKey, circle }).remainingAccounts(rem).rpc();
    const c = await program.account.circle.fetch(circle);
    // Trust: Ali 100%, Ayşe 100%, Deniz 100%, Ece 100%, Can 20/60 = 33%. Ties keep join order.
    expect(Buffer.from(c.order).toJSON().data).to.deep.eq([0, 1, 3, 4, 2]);
    expect(c.state).to.eq(1);
  });

  const contribute = (k: Keypair) =>
    program.methods
      .contribute()
      .accounts({ member: k.publicKey, circle, market: marketPda(circle, k.publicKey), mint, vault, memberToken: atas[k.publicKey.toBase58()], tokenProgram: TOKEN_PROGRAM_ID })
      .signers([k])
      .rpc();
  const payout = (recipient: Keypair | null) =>
    program.methods
      .payout()
      .accounts({ caller: admin.publicKey, circle, mint, vault, recipientToken: recipient ? atas[recipient.publicKey.toBase58()] : null, tokenProgram: TOKEN_PROGRAM_ID })
      .remainingAccounts(marketsOf().map((pubkey) => ({ pubkey, isSigner: false, isWritable: true })))
      .rpc();

  it("round 1: all pay, the pot goes to Ali", async () => {
    for (const k of people) await contribute(k);
    await expectErr(contribute(ali), "AlreadyPaid");
    await expectErr(payout(ayse), "WrongRecipient");
    const before = await bal(ali);
    await payout(ali);
    expect((await bal(ali)) - before).to.be.closeTo(500, 1e-6);
  });

  it("round 2: Can misses, cannot be marked early, then defaults", async () => {
    for (const k of [ali, ayse, deniz, ece]) await contribute(k);
    await expectErr(payout(ayse), "RoundNotFunded");
    const mk = marketPda(circle, can.publicKey);
    await expectErr(program.methods.markDefault().accounts({ caller: ali.publicKey, circle, market: mk }).signers([ali]).rpc(), "NotLateYet");
    await sleep(5500);
    await expectErr(contribute(can), "RoundClosed");
    await program.methods.markDefault().accounts({ caller: ali.publicKey, circle, market: mk }).signers([ali]).rpc();
    await expectErr(trade(ali, can, 5, false), "MarketClosed");
    await program.methods.resolveMarket().accounts({ caller: ali.publicKey, circle, market: mk, reputation: repPda(can.publicKey) }).signers([ali]).rpc();
    const m = await program.account.market.fetch(mk);
    expect(m.outcome).to.eq(2);
    const before = await bal(ayse);
    await payout(ayse);
    expect((await bal(ayse)) - before).to.be.closeTo(400, 1e-6);
  });

  it("insurers split Can's whole pool; Can's vouchers lose", async () => {
    const mk = marketPda(circle, can.publicKey);
    const claim = (k: Keypair) =>
      program.methods
        .claim()
        .accounts({ owner: k.publicKey, circle, market: mk, position: positionPda(mk, k.publicKey), mint, vault, ownerToken: atas[k.publicKey.toBase58()], treasuryToken, tokenProgram: TOKEN_PROGRAM_ID })
        .signers([k])
        .rpc();
    const e0 = await bal(ece);
    const d0 = await bal(deniz);
    await claim(ece);
    await claim(deniz);
    // pool 60: Ece 30/40 -> 45, Deniz 10/40 -> 15, minus 1% of the winnings (15 and 5)
    expect((await bal(ece)) - e0).to.be.closeTo(44.85, 1e-6);
    expect((await bal(deniz)) - d0).to.be.closeTo(14.95, 1e-6);
    expect(Number((await getAccount(conn, treasuryToken)).amount) / 1e6).to.be.closeTo(0.2, 1e-6);
    await expectErr(claim(ece), "AlreadyClaimed");
    const c0 = await bal(can);
    await claim(can); // only YES; loses
    expect((await bal(can)) - c0).to.be.closeTo(0, 1e-6);
  });

  const contributeFor = (delegate: Keypair, member: Keypair) =>
    program.methods
      .contributeFor()
      .accounts({ delegate: delegate.publicKey, member: member.publicKey, circle, market: marketPda(circle, member.publicKey), mint, vault, memberToken: atas[member.publicKey.toBase58()], tokenProgram: TOKEN_PROGRAM_ID })
      .signers([delegate])
      .rpc();

  it("round 3: Ali's auto-pay agent pays for him under a capped SPL allowance", async () => {
    const aliAta = atas[ali.publicKey.toBase58()];
    await expectErr(contributeFor(stranger, ali), "Error"); // no allowance: the token program refuses
    const before = await bal(ali);
    await contributeFor(autopay, ali);
    expect(before - (await bal(ali))).to.be.closeTo(100, 1e-6);
    const m = await program.account.market.fetch(marketPda(circle, ali.publicKey));
    expect(m.paidMask & (1 << 2)).to.not.eq(0); // credited to Ali's market
    expect(Number((await getAccount(conn, aliAta)).delegatedAmount)).to.eq(50e6);
    await expectErr(contributeFor(autopay, ali), "AlreadyPaid");
    for (const k of [ayse, deniz, ece]) await contribute(k);
    const d0 = await bal(deniz);
    await payout(deniz);
    expect((await bal(deniz)) - d0).to.be.closeTo(400, 1e-6);
  });

  it("round 4: Ali revokes, the agent can no longer pay; Ece receives; the circle completes", async () => {
    await revoke(conn, admin, atas[ali.publicKey.toBase58()], ali);
    await expectErr(contributeFor(autopay, ali), "Error");
    for (const k of [ali, ayse, deniz, ece]) await contribute(k);
    const e0 = await bal(ece);
    await payout(ece);
    expect((await bal(ece)) - e0).to.be.closeTo(400, 1e-6);
    const c = await program.account.circle.fetch(circle);
    expect(c.state).to.eq(2);
  });

  it("honest members resolve YES, get reputation and their YES pools back", async () => {
    for (const k of [ali, ayse, deniz, ece]) {
      const mk = marketPda(circle, k.publicKey);
      await program.methods.resolveMarket().accounts({ caller: admin.publicKey, circle, market: mk, reputation: repPda(k.publicKey) }).rpc();
    }
    const rep = await program.account.reputation.fetch(repPda(ali.publicKey));
    expect(rep.circlesCompleted).to.eq(1);
    const canRep = await program.account.reputation.fetch(repPda(can.publicKey));
    expect(canRep.defaults).to.eq(1);
    const mk = marketPda(circle, ali.publicKey);
    const before = await bal(ali);
    await program.methods
      .claim()
      .accounts({ owner: ali.publicKey, circle, market: mk, position: positionPda(mk, ali.publicKey), mint, vault, ownerToken: atas[ali.publicKey.toBase58()], treasuryToken, tokenProgram: TOKEN_PROGRAM_ID })
      .signers([ali])
      .rpc();
    expect((await bal(ali)) - before).to.be.closeTo(40, 1e-6);
  });

  it("reputation lowers the next self-stake; a default doubles it", async () => {
    const ID2 = 8;
    const c2 = circlePda(ID2);
    await program.methods
      .createCircle(new BN(ID2), U(100), 3, new BN(60), new BN(10), U(20), "Second circle")
      .accounts({ admin: admin.publicKey, mint, tokenProgram: TOKEN_PROGRAM_ID })
      .rpc();
    const j = (k: Keypair, s: number) =>
      program.methods
        .join(U(s))
        .accounts({ member: k.publicKey, circle: c2, mint, vault: vaultPda(c2), memberToken: atas[k.publicKey.toBase58()], tokenProgram: TOKEN_PROGRAM_ID })
        .signers([k])
        .rpc();
    await j(ali, 10); // 20 >> 1
    await expectErr(j(can, 20), "StakeTooLow");
    await j(can, 40);
  });
});
