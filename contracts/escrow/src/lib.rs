#![no_std]
//! TrustPay escrow. No admin, no upgrade, no path that pays anyone but the two parties.
#[cfg(test)]
extern crate std;
use soroban_sdk::{contract, contracterror, contractevent, contractimpl, contracttype, symbol_short, token, Address, BytesN, Env, Symbol, Vec};

pub const DAY: u64 = 86_400;
pub const REVIEW: u64 = 7 * DAY;
pub const ESCALATE: u64 = 30 * DAY;
pub const MAX_DEADLINE: u64 = 365 * DAY;

#[contracterror]
#[derive(Copy, Clone, Debug, PartialEq)]
pub enum Error { Invalid = 1, NotFound = 2, WrongState = 3, TooEarly = 4, TooLate = 5, NotAllowed = 6 }
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub enum State { Pending, Accepted, Funded, Completed, Cancelled }
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub enum Step { Unfunded, Funded, Submitted, Disputed, Released, Refunded, Settled }
#[contracttype]
#[derive(Clone)]
pub struct Input { pub amount: i128, pub deadline: u64 }
#[contracttype]
#[derive(Clone)]
pub struct Milestone { pub amount: i128, pub deadline: u64, pub step: Step, pub evidence: Option<BytesN<32>>, pub submitted_at: u64, pub disputed_at: u64 }
#[contracttype]
#[derive(Clone)]
pub struct Agreement {
    pub client: Address, pub freelancer: Address, pub resolver: Address, pub backup: Option<Address>,
    pub terms: BytesN<32>, pub total: i128, pub state: State, pub milestones: Vec<Milestone>,
}
#[contracttype]
pub enum Key { Token, Count, Agreement(u64) }
#[contractevent]
pub struct Changed { #[topic] pub id: u64, #[topic] pub action: Symbol, pub index: u32, pub to_freelancer: i128, pub to_client: i128 }

#[contract]
pub struct Escrow;

#[contractimpl]
impl Escrow {
    pub fn __constructor(env: Env, token: Address) {
        env.storage().instance().set(&Key::Token, &token);
        bump_instance(&env);
    }

    /// The freelancer's later `accept` is their agreement to both resolvers.
    pub fn create(env: Env, client: Address, freelancer: Address, resolver: Address, backup: Option<Address>,
        terms: BytesN<32>, inputs: Vec<Input>, total: i128) -> Result<u64, Error> {
        client.require_auth();
        let conflicted = |a: &Address| *a == client || *a == freelancer;
        if client == freelancer || conflicted(&resolver) || backup.as_ref().is_some_and(|b| conflicted(b) || *b == resolver)
            || inputs.is_empty() || inputs.len() > 10 { return Err(Error::Invalid); }
        let now = env.ledger().timestamp();
        let mut sum: i128 = 0;
        let mut milestones = Vec::new(&env);
        for m in inputs.iter() {
            if m.amount <= 0 || m.deadline <= now || m.deadline > now + MAX_DEADLINE { return Err(Error::Invalid); }
            sum = sum.checked_add(m.amount).ok_or(Error::Invalid)?;
            milestones.push_back(Milestone { amount: m.amount, deadline: m.deadline, step: Step::Unfunded, evidence: None, submitted_at: 0, disputed_at: 0 });
        }
        if sum != total { return Err(Error::Invalid); }
        let id: u64 = env.storage().instance().get(&Key::Count).unwrap_or(0) + 1;
        env.storage().instance().set(&Key::Count, &id);
        save(&env, id, &Agreement { client, freelancer, resolver, backup, terms, total, state: State::Pending, milestones });
        emit(&env, id, symbol_short!("created"), 0, 0, 0);
        Ok(id)
    }

    pub fn accept(env: Env, id: u64) -> Result<(), Error> {
        let mut a = load(&env, id)?;
        a.freelancer.require_auth();
        if a.state != State::Pending { return Err(Error::WrongState); }
        a.state = State::Accepted;
        save(&env, id, &a);
        emit(&env, id, symbol_short!("accepted"), 0, 0, 0);
        Ok(())
    }

    /// Before funding only. The client may withdraw the offer, or the freelancer may reject it.
    pub fn cancel(env: Env, id: u64, caller: Address) -> Result<(), Error> {
        caller.require_auth();
        let mut a = load(&env, id)?;
        if caller != a.client && caller != a.freelancer { return Err(Error::NotAllowed); }
        if a.state != State::Pending && a.state != State::Accepted { return Err(Error::WrongState); }
        a.state = State::Cancelled;
        save(&env, id, &a);
        emit(&env, id, symbol_short!("cancelled"), 0, 0, 0);
        Ok(())
    }

    pub fn fund(env: Env, id: u64, amount: i128) -> Result<(), Error> {
        let mut a = load(&env, id)?;
        a.client.require_auth();
        if a.state != State::Accepted { return Err(Error::WrongState); }
        if amount != a.total { return Err(Error::Invalid); }
        for i in 0..a.milestones.len() {
            let mut m = a.milestones.get_unchecked(i);
            if env.ledger().timestamp() >= m.deadline { return Err(Error::TooLate); }
            m.step = Step::Funded;
            a.milestones.set(i, m);
        }
        a.state = State::Funded;
        save(&env, id, &a);
        token(&env).transfer(&a.client, &env.current_contract_address(), &amount);
        emit(&env, id, symbol_short!("funded"), 0, 0, 0);
        Ok(())
    }

    pub fn submit(env: Env, id: u64, index: u32, evidence: BytesN<32>) -> Result<(), Error> {
        let (mut a, mut m) = milestone(&env, id, index)?;
        a.freelancer.require_auth();
        if m.step != Step::Funded { return Err(Error::WrongState); }
        let now = env.ledger().timestamp();
        if now > m.deadline { return Err(Error::TooLate); }
        m.step = Step::Submitted;
        m.evidence = Some(evidence);
        m.submitted_at = now;
        a.milestones.set(index, m);
        save(&env, id, &a);
        emit(&env, id, symbol_short!("submitted"), index, 0, 0);
        Ok(())
    }

    pub fn approve(env: Env, id: u64, index: u32) -> Result<(), Error> {
        let (a, m) = milestone(&env, id, index)?;
        a.client.require_auth();
        if m.step != Step::Submitted { return Err(Error::WrongState); }
        let amount = m.amount;
        pay(&env, id, a, index, m, amount, Step::Released, symbol_short!("approved"));
        Ok(())
    }

    /// Freelancer claims after the client stayed silent for the whole review period.
    pub fn claim_inactive(env: Env, id: u64, index: u32) -> Result<(), Error> {
        let (a, m) = milestone(&env, id, index)?;
        a.freelancer.require_auth();
        if m.step != Step::Submitted { return Err(Error::WrongState); }
        if env.ledger().timestamp() <= m.submitted_at + REVIEW { return Err(Error::TooEarly); }
        let amount = m.amount;
        pay(&env, id, a, index, m, amount, Step::Released, symbol_short!("claimed"));
        Ok(())
    }

    /// Client refunds a milestone that was never submitted by its deadline.
    pub fn claim_missed(env: Env, id: u64, index: u32) -> Result<(), Error> {
        let (a, m) = milestone(&env, id, index)?;
        a.client.require_auth();
        if m.step != Step::Funded { return Err(Error::WrongState); }
        if env.ledger().timestamp() <= m.deadline { return Err(Error::TooEarly); }
        pay(&env, id, a, index, m, 0, Step::Refunded, symbol_short!("missed"));
        Ok(())
    }

    pub fn dispute(env: Env, id: u64, index: u32, caller: Address) -> Result<(), Error> {
        caller.require_auth();
        let (mut a, mut m) = milestone(&env, id, index)?;
        if caller != a.client && caller != a.freelancer { return Err(Error::NotAllowed); }
        if m.step != Step::Submitted { return Err(Error::WrongState); }
        let now = env.ledger().timestamp();
        if now > m.submitted_at + REVIEW { return Err(Error::TooLate); }
        m.step = Step::Disputed;
        m.disputed_at = now;
        a.milestones.set(index, m);
        save(&env, id, &a);
        emit(&env, id, symbol_short!("disputed"), index, 0, 0);
        Ok(())
    }

    /// All or nothing. The backup may act only after 30 days.
    pub fn resolve(env: Env, id: u64, index: u32, caller: Address, release: bool) -> Result<(), Error> {
        caller.require_auth();
        let (a, m) = milestone(&env, id, index)?;
        if m.step != Step::Disputed { return Err(Error::WrongState); }
        if caller != a.resolver {
            if a.backup.as_ref() != Some(&caller) { return Err(Error::NotAllowed); }
            if env.ledger().timestamp() <= m.disputed_at + ESCALATE { return Err(Error::TooEarly); }
        }
        let (amount, step) = if release { (m.amount, Step::Released) } else { (0, Step::Refunded) };
        pay(&env, id, a, index, m, amount, step, symbol_short!("resolved"));
        Ok(())
    }

    /// Both parties sign the same split of a disputed milestone.
    pub fn settle(env: Env, id: u64, index: u32, to_freelancer: i128) -> Result<(), Error> {
        let (a, m) = milestone(&env, id, index)?;
        a.client.require_auth();
        a.freelancer.require_auth();
        if m.step != Step::Disputed { return Err(Error::WrongState); }
        if to_freelancer < 0 || to_freelancer > m.amount { return Err(Error::Invalid); }
        pay(&env, id, a, index, m, to_freelancer, Step::Settled, symbol_short!("settled"));
        Ok(())
    }

    /// Anyone may pay to keep an agreement and the contract alive.
    pub fn extend(env: Env, id: u64) -> Result<(), Error> {
        load(&env, id).map(|_| ())
    }
    pub fn get(env: Env, id: u64) -> Result<Agreement, Error> { load(&env, id) }
    pub fn get_milestone(env: Env, id: u64, index: u32) -> Result<Milestone, Error> { milestone(&env, id, index).map(|x| x.1) }
    pub fn get_token(env: Env) -> Address { token(&env).address }
}

fn token(env: &Env) -> token::Client<'_> {
    token::Client::new(env, &env.storage().instance().get(&Key::Token).unwrap())
}
fn bump_instance(env: &Env) {
    let max = env.storage().max_ttl();
    env.storage().instance().extend_ttl(max / 2, max);
}
fn bump(env: &Env, id: u64) {
    let max = env.storage().max_ttl();
    env.storage().persistent().extend_ttl(&Key::Agreement(id), max / 2, max);
    bump_instance(env);
}
fn load(env: &Env, id: u64) -> Result<Agreement, Error> {
    let a = env.storage().persistent().get(&Key::Agreement(id)).ok_or(Error::NotFound)?;
    bump(env, id);
    Ok(a)
}
fn save(env: &Env, id: u64, a: &Agreement) {
    env.storage().persistent().set(&Key::Agreement(id), a);
    bump(env, id);
}
fn milestone(env: &Env, id: u64, index: u32) -> Result<(Agreement, Milestone), Error> {
    let a = load(env, id)?;
    let m = a.milestones.get(index).ok_or(Error::NotFound)?;
    Ok((a, m))
}
fn emit(env: &Env, id: u64, action: Symbol, index: u32, to_freelancer: i128, to_client: i128) {
    Changed { id, action, index, to_freelancer, to_client }.publish(env);
}
/// Single exit for escrowed funds. State is saved before any transfer.
#[allow(clippy::too_many_arguments)]
fn pay(env: &Env, id: u64, mut a: Agreement, index: u32, mut m: Milestone, to_freelancer: i128, step: Step, action: Symbol) {
    let to_client = m.amount - to_freelancer;
    m.step = step;
    a.milestones.set(index, m);
    if a.milestones.iter().all(|x| matches!(x.step, Step::Released | Step::Refunded | Step::Settled)) {
        a.state = State::Completed;
    }
    save(env, id, &a);
    let t = token(env);
    let me = env.current_contract_address();
    if to_freelancer > 0 { t.transfer(&me, &a.freelancer, &to_freelancer); }
    if to_client > 0 { t.transfer(&me, &a.client, &to_client); }
    emit(env, id, action, index, to_freelancer, to_client);
}
#[cfg(test)]
mod test;
