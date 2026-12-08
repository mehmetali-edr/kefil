//! Kefil: a rotating savings circle ("altın günü" / ROSCA) with a trust
//! market on every member.
//!
//! - N members pay a fixed contribution each round; each round the pot goes
//!   to one member. The payout order is locked at start by trust score.
//! - Every member has a binary market "Will this member pay every
//!   installment?". YES = the member's own mandatory stake plus friends who
//!   vouch. NO = insurance, mostly bought by members who receive late.
//! - Parimutuel: the winning side splits the whole pool pro rata.
//!   Trust score = YES pool / (YES + NO).
//! - No oracle: if a member misses a round past deadline + grace, anyone can
//!   mark the default and the market settles NO. If the circle completes, the
//!   remaining markets settle YES.
//! - A Reputation PDA per wallet (soulbound, no transfer instruction) counts
//!   completed circles and defaults, and lowers the required self-stake.
use anchor_lang::prelude::*;
use anchor_spl::token_interface::{self, Mint, TokenAccount, TokenInterface, TransferChecked};

declare_id!("BStTEAUCZJ165vRZ7GNCMUq3GxwyDLrjwnCMVyDozyD2");

pub const MAX_MEMBERS: usize = 8;

pub const STATE_OPEN: u8 = 0;
pub const STATE_ACTIVE: u8 = 1;
pub const STATE_COMPLETED: u8 = 2;

pub const OUTCOME_OPEN: u8 = 0;
pub const OUTCOME_YES: u8 = 1;
pub const OUTCOME_NO: u8 = 2;

/// Platform fee on market winnings (not on returned principal, not on the
/// gün itself): 100 bps = 1%, paid to the Kefil treasury.
pub const FEE_BPS: u64 = 100;
pub const TREASURY: Pubkey = pubkey!("79EQezEMt97EfMjMbfguBhWCiNUdbZYWoSWuerk592ps");

#[program]
pub mod kefil {
    use super::*;

    pub fn create_circle(
        ctx: Context<CreateCircle>,
        id: u64,
        contribution: u64,
        max_members: u8,
        round_secs: i64,
        grace_secs: i64,
        min_stake: u64,
        name: String,
    ) -> Result<()> {
        require!(contribution > 0 && min_stake > 0, KefilError::ZeroAmount);
        require!(max_members >= 2 && (max_members as usize) <= MAX_MEMBERS, KefilError::BadMembers);
        require!(round_secs > 0 && grace_secs >= 0, KefilError::BadTiming);
        require!(name.len() <= 48, KefilError::TooLong);
        let c = &mut ctx.accounts.circle;
        c.id = id;
        c.admin = ctx.accounts.admin.key();
        c.mint = ctx.accounts.mint.key();
        c.vault = ctx.accounts.vault.key();
        c.contribution = contribution;
        c.max_members = max_members;
        c.round_secs = round_secs;
        c.grace_secs = grace_secs;
        c.min_stake = min_stake;
        c.state = STATE_OPEN;
        c.members = vec![];
        c.order = vec![];
        c.current_round = 0;
        c.round_started_at = 0;
        c.pot = 0;
        c.defaults = 0;
        c.name = name;
        c.created_at = Clock::get()?.unix_timestamp;
        c.bump = ctx.bumps.circle;
        Ok(())
    }

    /// Join an open circle. The member's self-stake opens the YES side of
    /// their own trust market.
    pub fn join(ctx: Context<Join>, stake: u64) -> Result<()> {
        let c = &mut ctx.accounts.circle;
        require!(c.state == STATE_OPEN, KefilError::NotOpen);
        require!(c.members.len() < c.max_members as usize, KefilError::CircleFull);
        let member = ctx.accounts.member.key();
        require!(!c.members.contains(&member), KefilError::AlreadyMember);

        let rep = &mut ctx.accounts.reputation;
        if rep.wallet == Pubkey::default() {
            rep.wallet = member;
            rep.bump = ctx.bumps.reputation;
        }
        require!(stake >= required_stake(c.min_stake, rep), KefilError::StakeTooLow);
        rep.circles_joined = rep.circles_joined.saturating_add(1);

        transfer_in(
            &ctx.accounts.token_program,
            &ctx.accounts.member_token,
            &ctx.accounts.mint,
            &ctx.accounts.vault,
            &ctx.accounts.member,
            stake,
        )?;

        let m = &mut ctx.accounts.market;
        m.circle = c.key();
        m.member = member;
        m.index = c.members.len() as u8;
        m.self_stake = stake;
        m.yes_pool = stake;
        m.no_pool = 0;
        m.outcome = OUTCOME_OPEN;
        m.paid_mask = 0;
        m.defaulted = false;
        m.refund = 0;
        m.backers = 1;
        m.bump = ctx.bumps.market;

        let p = &mut ctx.accounts.position;
        p.market = m.key();
        p.owner = member;
        p.yes = stake;
        p.no = 0;
        p.claimed = false;
        p.bump = ctx.bumps.position;

        c.members.push(member);
        Ok(())
    }

    /// Back a member: buy YES on "will pay every installment".
    pub fn vouch(ctx: Context<Trade>, amount: u64) -> Result<()> {
        trade(ctx, amount, true)
    }

    /// Insure against a member: buy NO.
    pub fn insure(ctx: Context<Trade>, amount: u64) -> Result<()> {
        trade(ctx, amount, false)
    }

    /// Admin locks the member list and the payout order: highest trust
    /// score receives first. Pass every Market in join order as
    /// remaining accounts.
    pub fn start_circle<'info>(ctx: Context<'info, AdminOnly<'info>>) -> Result<()> {
        let c = &mut ctx.accounts.circle;
        require!(c.state == STATE_OPEN, KefilError::NotOpen);
        require!(c.members.len() >= 2, KefilError::BadMembers);
        let key = c.key();
        let markets = load_markets(c, key, ctx.remaining_accounts)?;
        let mut idx: Vec<u8> = (0..markets.len() as u8).collect();
        // Stable sort: ties keep join order.
        idx.sort_by(|a, b| trust_bps(&markets[*b as usize]).cmp(&trust_bps(&markets[*a as usize])));
        c.order = idx;
        c.state = STATE_ACTIVE;
        c.current_round = 0;
        c.round_started_at = Clock::get()?.unix_timestamp;
        Ok(())
    }

    /// Pay this round's contribution into the pot.
    pub fn contribute(ctx: Context<Contribute>) -> Result<()> {
        let c = &mut ctx.accounts.circle;
        require!(c.state == STATE_ACTIVE, KefilError::NotActive);
        let m = &mut ctx.accounts.market;
        require!(!m.defaulted, KefilError::Defaulted);
        let bit = 1u16 << c.current_round;
        require!(m.paid_mask & bit == 0, KefilError::AlreadyPaid);
        let now = Clock::get()?.unix_timestamp;
        require!(now <= c.round_started_at + c.round_secs + c.grace_secs, KefilError::RoundClosed);

        transfer_in(
            &ctx.accounts.token_program,
            &ctx.accounts.member_token,
            &ctx.accounts.mint,
            &ctx.accounts.vault,
            &ctx.accounts.member,
            c.contribution,
        )?;
        m.paid_mask |= bit;
        c.pot = c.pot.checked_add(c.contribution).ok_or(KefilError::Overflow)?;
        Ok(())
    }

    /// A delegate (e.g. the member's auto-pay agent) pays this round's
    /// contribution from the member's own token account, using an SPL
    /// allowance the member granted with `approve`. The token program enforces
    /// the cap and the member can revoke at any time. The payment is credited
    /// to the member's market exactly like `contribute`.
    pub fn contribute_for(ctx: Context<ContributeFor>) -> Result<()> {
        let c = &mut ctx.accounts.circle;
        require!(c.state == STATE_ACTIVE, KefilError::NotActive);
        let m = &mut ctx.accounts.market;
        require!(!m.defaulted, KefilError::Defaulted);
        let bit = 1u16 << c.current_round;
        require!(m.paid_mask & bit == 0, KefilError::AlreadyPaid);
        let now = Clock::get()?.unix_timestamp;
        require!(now <= c.round_started_at + c.round_secs + c.grace_secs, KefilError::RoundClosed);

        transfer_in(
            &ctx.accounts.token_program,
            &ctx.accounts.member_token,
            &ctx.accounts.mint,
            &ctx.accounts.vault,
            &ctx.accounts.delegate,
            c.contribution,
        )?;
        m.paid_mask |= bit;
        c.pot = c.pot.checked_add(c.contribution).ok_or(KefilError::Overflow)?;
        Ok(())
    }

    /// Anyone can flag a member who has not paid the current round after
    /// deadline + grace. No oracle: the chain clock is the judge.
    pub fn mark_default(ctx: Context<MarkDefault>) -> Result<()> {
        let c = &mut ctx.accounts.circle;
        require!(c.state == STATE_ACTIVE, KefilError::NotActive);
        let m = &mut ctx.accounts.market;
        require!(!m.defaulted, KefilError::Defaulted);
        require!(m.paid_mask & (1u16 << c.current_round) == 0, KefilError::AlreadyPaid);
        let now = Clock::get()?.unix_timestamp;
        require!(now > c.round_started_at + c.round_secs + c.grace_secs, KefilError::NotLateYet);
        m.defaulted = true;
        c.defaults += 1;
        Ok(())
    }

    /// Pays the current round's pot to the member whose turn it is, once
    /// every non-defaulted member has paid. If that member defaulted, the
    /// round is cancelled and each payer gets a refund credit instead.
    /// Pass every Market (mut) in join order as remaining accounts.
    pub fn payout<'info>(ctx: Context<'info, Payout<'info>>) -> Result<()> {
        let c = &ctx.accounts.circle;
        require!(c.state == STATE_ACTIVE, KefilError::NotActive);
        let mut markets = load_markets(c, c.key(), ctx.remaining_accounts)?;
        let bit = 1u16 << c.current_round;
        for m in markets.iter() {
            require!(m.defaulted || m.paid_mask & bit != 0, KefilError::RoundNotFunded);
        }
        let recipient_idx = c.order[c.current_round as usize] as usize;
        let pot = c.pot;

        if markets[recipient_idx].defaulted {
            for m in markets.iter_mut() {
                if m.paid_mask & bit != 0 {
                    m.refund = m.refund.checked_add(c.contribution).ok_or(KefilError::Overflow)?;
                }
            }
            save_markets(&markets, ctx.remaining_accounts)?;
        } else if pot > 0 {
            let to = ctx.accounts.recipient_token.as_ref().ok_or(KefilError::WrongRecipient)?;
            require_keys_eq!(to.owner, c.members[recipient_idx], KefilError::WrongRecipient);
            transfer_out(
                c,
                &ctx.accounts.token_program,
                &ctx.accounts.vault,
                &ctx.accounts.mint,
                to,
                pot,
            )?;
        }

        let now = Clock::get()?.unix_timestamp;
        let c = &mut ctx.accounts.circle;
        c.pot = 0;
        advance(c, &markets, now);
        Ok(())
    }

    /// Settles one member's market: NO if they defaulted, YES once the
    /// circle completed with all their payments. Updates their reputation.
    pub fn resolve_market(ctx: Context<Resolve>) -> Result<()> {
        let c = &ctx.accounts.circle;
        let m = &mut ctx.accounts.market;
        require!(m.outcome == OUTCOME_OPEN, KefilError::AlreadyResolved);
        let rep = &mut ctx.accounts.reputation;
        if m.defaulted {
            m.outcome = OUTCOME_NO;
            rep.defaults = rep.defaults.saturating_add(1);
        } else {
            require!(c.state == STATE_COMPLETED, KefilError::NotCompleted);
            m.outcome = OUTCOME_YES;
            rep.circles_completed = rep.circles_completed.saturating_add(1);
            rep.total_contributed = rep
                .total_contributed
                .saturating_add(c.contribution * m.paid_mask.count_ones() as u64);
        }
        rep.last_circle = c.key();
        Ok(())
    }

    /// Winners take the whole pool pro rata. If nobody bet on the winning
    /// side, everyone gets their stake back. The member also collects any
    /// refund credit from cancelled rounds.
    pub fn claim(ctx: Context<Claim>) -> Result<()> {
        let m = &mut ctx.accounts.market;
        require!(m.outcome != OUTCOME_OPEN, KefilError::NotResolved);
        let p = &mut ctx.accounts.position;
        require!(!p.claimed, KefilError::AlreadyClaimed);
        let total = (m.yes_pool as u128) + (m.no_pool as u128);
        let (mine, side) = if m.outcome == OUTCOME_YES { (p.yes, m.yes_pool) } else { (p.no, m.no_pool) };
        let mut amount: u64 = if side == 0 {
            p.yes + p.no
        } else {
            ((mine as u128) * total / (side as u128)) as u64
        };
        // 1% of the winnings (what the winning side gets on top of its own stake)
        let mut fee: u64 = 0;
        if side != 0 && amount > mine {
            fee = ((amount - mine) as u128 * FEE_BPS as u128 / 10_000) as u64;
            amount -= fee;
        }
        if p.owner == m.member {
            amount = amount.checked_add(m.refund).ok_or(KefilError::Overflow)?;
            m.refund = 0;
        }
        p.claimed = true;
        if fee > 0 {
            transfer_out(
                &ctx.accounts.circle,
                &ctx.accounts.token_program,
                &ctx.accounts.vault,
                &ctx.accounts.mint,
                &ctx.accounts.treasury_token,
                fee,
            )?;
        }
        if amount > 0 {
            transfer_out(
                &ctx.accounts.circle,
                &ctx.accounts.token_program,
                &ctx.accounts.vault,
                &ctx.accounts.mint,
                &ctx.accounts.owner_token,
                amount,
            )?;
        }
        Ok(())
    }
}

// ---------------------------------------------------------------- helpers

/// Required self-stake: halves per completed circle (down to a quarter);
/// doubles for anyone with a default on record.
pub fn required_stake(min: u64, rep: &Reputation) -> u64 {
    if rep.defaults > 0 {
        return min.saturating_mul(2);
    }
    min >> rep.circles_completed.min(2)
}

pub fn trust_bps(m: &Market) -> u64 {
    let total = m.yes_pool + m.no_pool;
    if total == 0 {
        return 0;
    }
    ((m.yes_pool as u128) * 10_000 / (total as u128)) as u64
}

fn trade(ctx: Context<Trade>, amount: u64, yes: bool) -> Result<()> {
    require!(amount > 0, KefilError::ZeroAmount);
    let c = &ctx.accounts.circle;
    require!(c.state != STATE_COMPLETED, KefilError::MarketClosed);
    let m = &mut ctx.accounts.market;
    require!(m.outcome == OUTCOME_OPEN && !m.defaulted, KefilError::MarketClosed);
    // No buying protection on your own default (the moral hazard behind 2008's CDS mess).
    require!(yes || ctx.accounts.trader.key() != m.member, KefilError::SelfInsurance);
    transfer_in(
        &ctx.accounts.token_program,
        &ctx.accounts.trader_token,
        &ctx.accounts.mint,
        &ctx.accounts.vault,
        &ctx.accounts.trader,
        amount,
    )?;
    let p = &mut ctx.accounts.position;
    if p.owner == Pubkey::default() {
        p.market = m.key();
        p.owner = ctx.accounts.trader.key();
        p.bump = ctx.bumps.position;
        m.backers = m.backers.saturating_add(1);
    }
    if yes {
        p.yes = p.yes.checked_add(amount).ok_or(KefilError::Overflow)?;
        m.yes_pool = m.yes_pool.checked_add(amount).ok_or(KefilError::Overflow)?;
    } else {
        p.no = p.no.checked_add(amount).ok_or(KefilError::Overflow)?;
        m.no_pool = m.no_pool.checked_add(amount).ok_or(KefilError::Overflow)?;
    }
    Ok(())
}

/// Moves to the next round, skipping rounds whose recipient already
/// defaulted (nobody pays into a pot that has no one to receive it).
fn advance(c: &mut Circle, markets: &[Market], now: i64) {
    let n = c.members.len() as u8;
    c.current_round += 1;
    while c.current_round < n && markets[c.order[c.current_round as usize] as usize].defaulted {
        c.current_round += 1;
    }
    if c.current_round >= n {
        c.state = STATE_COMPLETED;
    } else {
        c.round_started_at = now;
    }
}

fn load_markets<'info>(c: &Circle, key: Pubkey, accs: &'info [AccountInfo<'info>]) -> Result<Vec<Market>> {
    require!(accs.len() == c.members.len(), KefilError::MarketsMissing);
    let mut out = Vec::with_capacity(accs.len());
    for (i, ai) in accs.iter().enumerate() {
        require_keys_eq!(*ai.owner, crate::ID, KefilError::MarketsMissing);
        let data = ai.try_borrow_data()?;
        let m = Market::try_deserialize(&mut &data[..])?;
        require!(m.circle == key && m.index as usize == i, KefilError::MarketsMissing);
        out.push(m);
    }
    Ok(out)
}

fn save_markets<'info>(markets: &[Market], accs: &'info [AccountInfo<'info>]) -> Result<()> {
    for (m, ai) in markets.iter().zip(accs.iter()) {
        require!(ai.is_writable, KefilError::MarketsMissing);
        let mut data = ai.try_borrow_mut_data()?;
        m.try_serialize(&mut &mut data[..])?;
    }
    Ok(())
}

fn transfer_in<'info>(
    token_program: &Interface<'info, TokenInterface>,
    from: &InterfaceAccount<'info, TokenAccount>,
    mint: &InterfaceAccount<'info, Mint>,
    to: &InterfaceAccount<'info, TokenAccount>,
    authority: &Signer<'info>,
    amount: u64,
) -> Result<()> {
    token_interface::transfer_checked(
        CpiContext::new(
            token_program.key(),
            TransferChecked {
                from: from.to_account_info(),
                mint: mint.to_account_info(),
                to: to.to_account_info(),
                authority: authority.to_account_info(),
            },
        ),
        amount,
        mint.decimals,
    )
}

fn transfer_out<'info>(
    circle: &Account<'info, Circle>,
    token_program: &Interface<'info, TokenInterface>,
    vault: &InterfaceAccount<'info, TokenAccount>,
    mint: &InterfaceAccount<'info, Mint>,
    to: &InterfaceAccount<'info, TokenAccount>,
    amount: u64,
) -> Result<()> {
    let id = circle.id.to_le_bytes();
    let seeds: &[&[u8]] = &[b"circle", id.as_ref(), &[circle.bump]];
    token_interface::transfer_checked(
        CpiContext::new_with_signer(
            token_program.key(),
            TransferChecked {
                from: vault.to_account_info(),
                mint: mint.to_account_info(),
                to: to.to_account_info(),
                authority: circle.to_account_info(),
            },
            &[seeds],
        ),
        amount,
        mint.decimals,
    )
}

// ---------------------------------------------------------------- accounts

#[account]
#[derive(InitSpace)]
pub struct Circle {
    pub id: u64,
    pub admin: Pubkey,
    pub mint: Pubkey,
    pub vault: Pubkey,
    pub contribution: u64,
    pub max_members: u8,
    pub round_secs: i64,
    pub grace_secs: i64,
    pub min_stake: u64,
    /// 0 open, 1 active, 2 completed
    pub state: u8,
    #[max_len(8)]
    pub members: Vec<Pubkey>,
    /// order[round] = index into `members` of who receives that round's pot
    #[max_len(8)]
    pub order: Vec<u8>,
    pub current_round: u8,
    pub round_started_at: i64,
    /// Collected so far in the current round
    pub pot: u64,
    pub defaults: u8,
    #[max_len(48)]
    pub name: String,
    pub created_at: i64,
    pub bump: u8,
}

/// One per member: the binary market "will this member pay every installment?"
#[account]
#[derive(InitSpace)]
pub struct Market {
    pub circle: Pubkey,
    pub member: Pubkey,
    pub index: u8,
    pub self_stake: u64,
    pub yes_pool: u64,
    pub no_pool: u64,
    /// 0 open, 1 yes (paid everything), 2 no (defaulted)
    pub outcome: u8,
    /// bit r set = paid round r
    pub paid_mask: u16,
    pub defaulted: bool,
    /// Contributions to cancelled rounds, returned on claim
    pub refund: u64,
    pub backers: u16,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Position {
    pub market: Pubkey,
    pub owner: Pubkey,
    pub yes: u64,
    pub no: u64,
    pub claimed: bool,
    pub bump: u8,
}

/// Soulbound trust record: a PDA of this program with no transfer instruction.
#[account]
#[derive(InitSpace)]
pub struct Reputation {
    pub wallet: Pubkey,
    pub circles_joined: u16,
    pub circles_completed: u16,
    pub defaults: u16,
    pub total_contributed: u64,
    pub last_circle: Pubkey,
    pub bump: u8,
}

#[derive(Accounts)]
#[instruction(id: u64)]
pub struct CreateCircle<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(
        init, payer = admin, space = 8 + Circle::INIT_SPACE,
        seeds = [b"circle", id.to_le_bytes().as_ref()], bump
    )]
    pub circle: Account<'info, Circle>,
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(
        init, payer = admin,
        seeds = [b"vault", circle.key().as_ref()], bump,
        token::mint = mint, token::authority = circle, token::token_program = token_program
    )]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    pub token_program: Interface<'info, TokenInterface>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Join<'info> {
    #[account(mut)]
    pub member: Signer<'info>,
    #[account(mut, has_one = mint, has_one = vault)]
    pub circle: Box<Account<'info, Circle>>,
    pub mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(mut)]
    pub vault: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(mut, token::mint = mint, token::authority = member)]
    pub member_token: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(
        init, payer = member, space = 8 + Market::INIT_SPACE,
        seeds = [b"market", circle.key().as_ref(), member.key().as_ref()], bump
    )]
    pub market: Box<Account<'info, Market>>,
    #[account(
        init, payer = member, space = 8 + Position::INIT_SPACE,
        seeds = [b"position", market.key().as_ref(), member.key().as_ref()], bump
    )]
    pub position: Box<Account<'info, Position>>,
    #[account(
        init_if_needed, payer = member, space = 8 + Reputation::INIT_SPACE,
        seeds = [b"reputation", member.key().as_ref()], bump
    )]
    pub reputation: Box<Account<'info, Reputation>>,
    pub token_program: Interface<'info, TokenInterface>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Trade<'info> {
    #[account(mut)]
    pub trader: Signer<'info>,
    #[account(has_one = mint, has_one = vault)]
    pub circle: Box<Account<'info, Circle>>,
    #[account(mut, has_one = circle)]
    pub market: Box<Account<'info, Market>>,
    pub mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(mut)]
    pub vault: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(mut, token::mint = mint, token::authority = trader)]
    pub trader_token: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(
        init_if_needed, payer = trader, space = 8 + Position::INIT_SPACE,
        seeds = [b"position", market.key().as_ref(), trader.key().as_ref()], bump
    )]
    pub position: Box<Account<'info, Position>>,
    pub token_program: Interface<'info, TokenInterface>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct AdminOnly<'info> {
    pub admin: Signer<'info>,
    #[account(mut, has_one = admin @ KefilError::NotAdmin)]
    pub circle: Account<'info, Circle>,
}

#[derive(Accounts)]
pub struct Contribute<'info> {
    pub member: Signer<'info>,
    #[account(mut, has_one = mint, has_one = vault)]
    pub circle: Box<Account<'info, Circle>>,
    #[account(
        mut, has_one = circle, has_one = member,
        seeds = [b"market", circle.key().as_ref(), member.key().as_ref()], bump = market.bump
    )]
    pub market: Box<Account<'info, Market>>,
    pub mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(mut)]
    pub vault: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(mut, token::mint = mint, token::authority = member)]
    pub member_token: Box<InterfaceAccount<'info, TokenAccount>>,
    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
pub struct ContributeFor<'info> {
    /// Spends from member_token under the member's SPL allowance.
    pub delegate: Signer<'info>,
    /// CHECK: the member being paid for. Bound to the market (has_one + seeds)
    /// and must own member_token; it does not sign.
    pub member: UncheckedAccount<'info>,
    #[account(mut, has_one = mint, has_one = vault)]
    pub circle: Box<Account<'info, Circle>>,
    #[account(
        mut, has_one = circle, has_one = member,
        seeds = [b"market", circle.key().as_ref(), member.key().as_ref()], bump = market.bump
    )]
    pub market: Box<Account<'info, Market>>,
    pub mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(mut)]
    pub vault: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(mut, token::mint = mint, token::authority = member)]
    pub member_token: Box<InterfaceAccount<'info, TokenAccount>>,
    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
pub struct MarkDefault<'info> {
    pub caller: Signer<'info>,
    #[account(mut)]
    pub circle: Account<'info, Circle>,
    #[account(mut, has_one = circle)]
    pub market: Account<'info, Market>,
}

#[derive(Accounts)]
pub struct Payout<'info> {
    pub caller: Signer<'info>,
    #[account(mut, has_one = mint, has_one = vault)]
    pub circle: Box<Account<'info, Circle>>,
    pub mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(mut)]
    pub vault: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(mut, token::mint = mint)]
    pub recipient_token: Option<Box<InterfaceAccount<'info, TokenAccount>>>,
    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
pub struct Resolve<'info> {
    pub caller: Signer<'info>,
    pub circle: Account<'info, Circle>,
    #[account(mut, has_one = circle)]
    pub market: Account<'info, Market>,
    #[account(mut, seeds = [b"reputation", market.member.as_ref()], bump = reputation.bump)]
    pub reputation: Account<'info, Reputation>,
}

#[derive(Accounts)]
pub struct Claim<'info> {
    pub owner: Signer<'info>,
    #[account(has_one = mint, has_one = vault)]
    pub circle: Box<Account<'info, Circle>>,
    #[account(mut, has_one = circle)]
    pub market: Box<Account<'info, Market>>,
    #[account(
        mut, has_one = market, has_one = owner,
        seeds = [b"position", market.key().as_ref(), owner.key().as_ref()], bump = position.bump
    )]
    pub position: Box<Account<'info, Position>>,
    pub mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(mut)]
    pub vault: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(mut, token::mint = mint, token::authority = owner)]
    pub owner_token: Box<InterfaceAccount<'info, TokenAccount>>,
    /// The Kefil treasury's token account (receives the 1% fee on winnings).
    #[account(mut, token::mint = mint, constraint = treasury_token.owner == TREASURY @ KefilError::BadTreasury)]
    pub treasury_token: Box<InterfaceAccount<'info, TokenAccount>>,
    pub token_program: Interface<'info, TokenInterface>,
}

#[error_code]
pub enum KefilError {
    #[msg("Amount must be greater than zero")]
    ZeroAmount,
    #[msg("Members must be between 2 and 8")]
    BadMembers,
    #[msg("Round length or grace period is invalid")]
    BadTiming,
    #[msg("Text field is too long")]
    TooLong,
    #[msg("The circle is not open for joining")]
    NotOpen,
    #[msg("The circle is full")]
    CircleFull,
    #[msg("Already a member of this circle")]
    AlreadyMember,
    #[msg("Self-stake is below the required amount for this wallet")]
    StakeTooLow,
    #[msg("Only the circle admin can do this")]
    NotAdmin,
    #[msg("The circle is not active")]
    NotActive,
    #[msg("This member has defaulted")]
    Defaulted,
    #[msg("Already paid this round")]
    AlreadyPaid,
    #[msg("This round's payment window is closed")]
    RoundClosed,
    #[msg("Deadline plus grace period has not passed yet")]
    NotLateYet,
    #[msg("Not every member has paid this round yet")]
    RoundNotFunded,
    #[msg("Pass every market of the circle in join order")]
    MarketsMissing,
    #[msg("Recipient token account does not belong to this round's member")]
    WrongRecipient,
    #[msg("Market already resolved")]
    AlreadyResolved,
    #[msg("The circle has not completed yet")]
    NotCompleted,
    #[msg("Market is not resolved yet")]
    NotResolved,
    #[msg("Already claimed")]
    AlreadyClaimed,
    #[msg("This market is closed for trading")]
    MarketClosed,
    #[msg("Arithmetic overflow")]
    Overflow,
    #[msg("A member cannot insure against their own default")]
    SelfInsurance,
    #[msg("Fees go to the Kefil treasury token account")]
    BadTreasury,
}
