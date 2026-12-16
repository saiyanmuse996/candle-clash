// Candle Clash — Solana Blitz v11 (Play the Market: Entertainment Finance)
//
// 30-second LONG/SHORT candle duels. The per-player GameState PDA is
// delegated to a MagicBlock Ephemeral Rollup for the round, so moves are
// ~10ms and zero-fee (session-key friendly); every 3 wins the player rips a
// collectible card pack whose rarity is drawn by MagicBlock VRF; final
// state commits back to Solana base layer via commit-and-undelegate.
//
// Points are demo-only and carry no value. `settle` takes the candle close
// as an argument in this MVP (the browser demo uses a simulated, labeled
// feed); production price attestation is the MagicBlock Pricing Oracle /
// Pyth Lazer feed republished into the ER — see README roadmap. The ER +
// VRF mechanics proven here are the real MagicBlock devnet path.
use anchor_lang::prelude::*;
use ephemeral_rollups_sdk::{
    anchor::{commit, delegate, ephemeral, vrf, vrf_callback},
    cpi::DelegateConfig,
    ephem::MagicIntentBundleBuilder,
    vrf::{
        self,
        consts::program_identity_pubkey,
        instructions::{create_request_randomness_ix_const, RequestRandomnessParams},
        types::SerializableAccountMeta,
    },
};

declare_id!("BGDau2oSTwtWnAQDhUQAh4Tn79H5EK8aq97QMb2MJFtu");

pub const GAME_SEED: &[u8] = b"candle-clash";
pub const START_BALANCE: i64 = 1_000;
/// Requester identity PDA for scoped VRF, derived at compile time (SDK 0.18+).
const PROGRAM_IDENTITY: Pubkey = program_identity_pubkey(&crate::ID);

#[ephemeral]
#[program]
pub mod candle_clash {
    use super::*;

    /// Create the player's GameState PDA on the base layer (1,000 demo points).
    pub fn initialize(ctx: Context<Initialize>) -> Result<()> {
        let game = &mut ctx.accounts.game;
        if game.authority == Pubkey::default() {
            game.authority = ctx.accounts.payer.key();
            game.balance = START_BALANCE;
            game.card_rarity = 255; // none drawn yet
            game.bump = ctx.bumps.game;
        }
        msg!("Candle Clash player ready: balance={}", game.balance);
        Ok(())
    }

    /// Delegate GameState to the Ephemeral Rollup (base-layer tx).
    /// Pass a validator pubkey as the first remaining account to pin an ER.
    pub fn delegate(ctx: Context<DelegateInput>) -> Result<()> {
        ctx.accounts.delegate_game(
            &ctx.accounts.user,
            &[GAME_SEED, ctx.accounts.user.key().as_ref()],
            DelegateConfig {
                validator: ctx.remaining_accounts.first().map(|acc| acc.key()),
                ..Default::default()
            },
        )?;
        Ok(())
    }

    /// Open a position inside the ER (gasless, ~10ms). side: 1=LONG, -1=SHORT.
    /// entry_price is micro-USD (e.g. 150_000_000 = $150.00).
    pub fn place_position(
        ctx: Context<PlayRound>,
        side: i8,
        stake: u64,
        entry_price: u64,
    ) -> Result<()> {
        require!(side == 1 || side == -1, ClashError::BadSide);
        require!(stake > 0 && entry_price > 0, ClashError::BadStake);
        let game = &mut ctx.accounts.game;
        require!(!game.open, ClashError::RoundAlreadyOpen);
        require!((stake as i64) <= game.balance, ClashError::StakeTooBig);
        game.side = side;
        game.stake = stake;
        game.entry_price = entry_price;
        game.open = true;
        msg!("Position open: side={} stake={} entry={}", side, stake, entry_price);
        Ok(())
    }

    /// Settle the open round at the candle close (ER tx). Payout mirrors
    /// game-core.js settleRound(): win pays stake*(0.35+min(|move|*220,1.6))
    /// scaled by streak multiplier 1+min(streak,5)*0.2; loss costs the stake.
    pub fn settle(ctx: Context<PlayRound>, exit_price: u64) -> Result<()> {
        require!(exit_price > 0, ClashError::BadStake);
        let game = &mut ctx.accounts.game;
        require!(game.open, ClashError::NoOpenRound);
        let entry = game.entry_price as i128;
        let move_bps = (exit_price as i128 - entry) * 10_000 / entry;
        let won = (game.side == 1 && move_bps > 0) || (game.side == -1 && move_bps < 0);
        let pnl: i64 = if won {
            let edge_bps = core::cmp::min(move_bps.unsigned_abs() * 220, 16_000) as i128;
            let streak_bps = 10_000 + core::cmp::min(game.streak, 5) as i128 * 2_000;
            (game.stake as i128 * (3_500 + edge_bps) / 10_000 * streak_bps / 10_000) as i64
        } else {
            -(game.stake as i64)
        };
        game.balance += pnl;
        game.last_pnl = pnl;
        game.rounds += 1;
        if won {
            game.wins += 1;
            game.streak = game.streak.saturating_add(1);
        } else {
            game.losses += 1;
            game.streak = 0;
        }
        game.open = false;
        game.side = 0;
        game.stake = 0;
        msg!(
            "Settled: move_bps={} won={} pnl={} balance={} streak={}",
            move_bps, won, pnl, game.balance, game.streak
        );
        Ok(())
    }

    /// Rip a card pack: one pack per 3 wins. Rarity comes from MagicBlock
    /// VRF (ephemeral queue when called inside the ER, base queue otherwise).
    pub fn request_card_pack(ctx: Context<RequestCardPack>, client_seed: u8) -> Result<()> {
        let game = &ctx.accounts.game;
        require!(
            game.wins >= (game.packs + 1) * 3,
            ClashError::PackNotEarned
        );
        let params = RequestRandomnessParams {
            payer: ctx.accounts.payer.key(),
            oracle_queue: ctx.accounts.oracle_queue.key(),
            callback_program_id: ID,
            callback_discriminator: instruction::CallbackCardPack::DISCRIMINATOR.to_vec(),
            caller_seed: [client_seed; 32],
            accounts_metas: Some(vec![SerializableAccountMeta {
                pubkey: ctx.accounts.game.key(),
                is_signer: false,
                is_writable: true,
            }]),
            callback_args: Some(vec![client_seed]),
            ..Default::default()
        };
        let ix = create_request_randomness_ix_const(params, PROGRAM_IDENTITY);
        ctx.accounts
            .invoke_signed_vrf(&ctx.accounts.payer.to_account_info(), &ix)?;
        msg!("Card pack VRF requested (client_seed={})", client_seed);
        Ok(())
    }

    /// VRF callback: draw rarity/card/power from the verified randomness.
    /// Weights mirror game-core.js: Common 62 / Rare 24 / Epic 10 /
    /// Legendary 3.2 / Mythic 0.8.
    pub fn callback_card_pack(
        ctx: Context<CallbackCardPack>,
        randomness: [u8; 32],
        client_seed: u8,
    ) -> Result<()> {
        let roll = u32::from_le_bytes([randomness[0], randomness[1], randomness[2], randomness[3]])
            % 10_000;
        let rarity: u8 = if roll < 6_200 {
            0 // Common
        } else if roll < 8_600 {
            1 // Rare
        } else if roll < 9_600 {
            2 // Epic
        } else if roll < 9_920 {
            3 // Legendary
        } else {
            4 // Mythic
        };
        let game = &mut ctx.accounts.game;
        game.card_rarity = rarity;
        game.card_index = randomness[4] % 8;
        game.card_power = 10 + randomness[5] % 90;
        game.packs += 1;
        msg!(
            "Pack ripped: rarity={} card_index={} power={} (client_seed={})",
            rarity, game.card_index, game.card_power, client_seed
        );
        Ok(())
    }

    /// Commit ER state back to base layer, staying delegated.
    pub fn commit(ctx: Context<CommitState>) -> Result<()> {
        MagicIntentBundleBuilder::new(
            ctx.accounts.payer.to_account_info(),
            ctx.accounts.magic_context.to_account_info(),
            ctx.accounts.magic_program.to_account_info(),
        )
        .commit(&[ctx.accounts.game.to_account_info()])
        .build_and_invoke()?;
        Ok(())
    }

    /// Commit and undelegate: final balance/streak/cards land on Solana.
    pub fn undelegate(ctx: Context<CommitState>) -> Result<()> {
        MagicIntentBundleBuilder::new(
            ctx.accounts.payer.to_account_info(),
            ctx.accounts.magic_context.to_account_info(),
            ctx.accounts.magic_program.to_account_info(),
        )
        .commit_and_undelegate(&[ctx.accounts.game.to_account_info()])
        .build_and_invoke()?;
        Ok(())
    }
}

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(
        init_if_needed,
        payer = payer,
        space = 8 + 128,
        seeds = [GAME_SEED, payer.key().as_ref()],
        bump
    )]
    pub game: Account<'info, GameState>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct PlayRound<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(mut, seeds = [GAME_SEED, payer.key().as_ref()], bump = game.bump)]
    pub game: Account<'info, GameState>,
}

#[delegate]
#[derive(Accounts)]
pub struct DelegateInput<'info> {
    #[account(mut)]
    pub user: Signer<'info>,
    /// CHECK: the GameState PDA to delegate
    #[account(mut, del, seeds = [GAME_SEED, user.key().as_ref()], bump)]
    pub game: UncheckedAccount<'info>,
}

#[commit]
#[derive(Accounts)]
pub struct CommitState<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(mut, seeds = [GAME_SEED, payer.key().as_ref()], bump = game.bump)]
    pub game: Account<'info, GameState>,
}

#[vrf]
#[derive(Accounts)]
pub struct RequestCardPack<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(mut, seeds = [GAME_SEED, payer.key().as_ref()], bump = game.bump)]
    pub game: Account<'info, GameState>,
    /// CHECK: validated against the known VRF oracle queues
    #[account(
        mut,
        constraint =
            oracle_queue.key() == vrf::consts::DEFAULT_QUEUE ||
            oracle_queue.key() == vrf::consts::DEFAULT_EPHEMERAL_QUEUE ||
            oracle_queue.key() == vrf::consts::DEFAULT_TEST_QUEUE ||
            oracle_queue.key() == vrf::consts::DEFAULT_EPHEMERAL_TEST_QUEUE
    )]
    pub oracle_queue: UncheckedAccount<'info>,
}

#[vrf_callback]
#[derive(Accounts)]
pub struct CallbackCardPack<'info> {
    #[account(mut)]
    pub game: Account<'info, GameState>,
}

#[account]
pub struct GameState {
    pub authority: Pubkey,
    pub balance: i64,
    pub last_pnl: i64,
    pub entry_price: u64,
    pub stake: u64,
    pub wins: u32,
    pub losses: u32,
    pub rounds: u32,
    pub packs: u32,
    pub streak: u8,
    pub side: i8,
    pub open: bool,
    pub card_rarity: u8,
    pub card_index: u8,
    pub card_power: u8,
    pub bump: u8,
}

#[error_code]
pub enum ClashError {
    #[msg("side must be 1 (LONG) or -1 (SHORT)")]
    BadSide,
    #[msg("stake and price must be positive")]
    BadStake,
    #[msg("a round is already open")]
    RoundAlreadyOpen,
    #[msg("stake exceeds balance")]
    StakeTooBig,
    #[msg("no open round to settle")]
    NoOpenRound,
    #[msg("earn a pack every 3 wins")]
    PackNotEarned,
}
