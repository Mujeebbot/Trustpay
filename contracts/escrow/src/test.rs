use super::*;
use soroban_sdk::{testutils::{storage::{Instance as _, Persistent as _}, Address as _, Ledger, MockAuth, MockAuthInvoke}, token::StellarAssetClient, vec, IntoVal, Val};

struct T { env: Env, c: EscrowClient<'static>, t: token::Client<'static>, client: Address, free: Address, res: Address, back: Address, h: BytesN<32> }

fn setup() -> T {
    let env = Env::default();
    env.mock_all_auths();
    let sac = env.register_stellar_asset_contract_v2(Address::generate(&env)).address();
    let id = env.register(Escrow, (sac.clone(),));
    let [client, free, res, back] = core::array::from_fn(|_| Address::generate(&env));
    StellarAssetClient::new(&env, &sac).mint(&client, &1000);
    let h = BytesN::from_array(&env, &[1; 32]);
    T { c: EscrowClient::new(&env, &id), t: token::Client::new(&env, &sac), env, client, free, res, back, h }
}
impl T {
    fn inputs(&self) -> Vec<Input> {
        vec![&self.env, Input { amount: 150, deadline: 10 * DAY }, Input { amount: 350, deadline: 20 * DAY }]
    }
    fn create(&self) -> u64 {
        self.c.create(&self.client, &self.free, &self.res, &Some(self.back.clone()), &self.h, &self.inputs(), &500)
    }
    fn funded(&self) -> u64 {
        let id = self.create();
        self.c.accept(&id);
        self.c.fund(&id, &500);
        id
    }
    fn at(&self, t: u64) { self.env.ledger().set_timestamp(t); }
    /// (client, freelancer, contract)
    fn bal(&self) -> (i128, i128, i128) {
        (self.t.balance(&self.client), self.t.balance(&self.free), self.t.balance(&self.c.address))
    }
}

#[test]
fn invalid_creation() {
    let s = setup();
    let ok = s.inputs();
    let bad = |free: &Address, res: &Address, back: Option<Address>, m: &Vec<Input>, total: i128| {
        assert!(s.c.try_create(&s.client, free, res, &back, &s.h, m, &total).is_err());
    };
    bad(&s.client, &s.res, None, &ok, 500);
    bad(&s.free, &s.client, None, &ok, 500);
    bad(&s.free, &s.res, Some(s.res.clone()), &ok, 500);
    bad(&s.free, &s.res, Some(s.free.clone()), &ok, 500);
    bad(&s.free, &s.res, None, &ok, 499);
    bad(&s.free, &s.res, None, &Vec::new(&s.env), 0);
    for (amount, deadline) in [(0, DAY), (-1, DAY), (1, 0), (1, MAX_DEADLINE + 1)] {
        bad(&s.free, &s.res, None, &vec![&s.env, Input { amount, deadline }], amount);
    }
    let huge = Input { amount: i128::MAX, deadline: DAY };
    bad(&s.free, &s.res, None, &vec![&s.env, huge.clone(), huge], 1);
}

#[test]
fn deposit_rules_and_custody() {
    let s = setup();
    let id = s.create();
    assert!(s.c.try_fund(&id, &500).is_err()); // not accepted
    s.c.accept(&id);
    assert!(s.c.try_accept(&id).is_err());
    assert!(s.c.try_fund(&id, &499).is_err());
    assert!(s.c.try_fund(&id, &501).is_err());
    s.c.fund(&id, &500);
    assert_eq!(s.env.auths()[0].0, s.client);
    assert_eq!(s.bal(), (500, 0, 500));
    assert!(s.c.try_fund(&id, &500).is_err());
    assert!(s.c.try_cancel(&id, &s.client).is_err());
}

#[test]
fn insufficient_balance_leaves_state_unchanged() {
    let s = setup();
    let id = s.create();
    s.c.accept(&id);
    s.t.transfer(&s.client, &s.res, &600);
    assert!(s.c.try_fund(&id, &500).is_err());
    assert_eq!(s.c.get(&id).state, State::Accepted);
}

#[test]
fn milestone_releases_then_single_payment() {
    let s = setup();
    let id = s.funded();
    assert!(s.c.try_approve(&id, &0).is_err()); // nothing submitted
    s.c.submit(&id, &0, &s.h);
    assert_eq!(s.env.auths()[0].0, s.free);
    assert!(s.c.try_submit(&id, &0, &s.h).is_err());
    s.c.approve(&id, &0);
    assert_eq!(s.env.auths()[0].0, s.client);
    assert_eq!(s.bal(), (500, 150, 350));
    assert!(s.c.try_approve(&id, &0).is_err());
    assert!(s.c.try_approve(&id, &9).is_err());
    s.c.submit(&id, &1, &s.h);
    s.c.approve(&id, &1);
    assert_eq!(s.bal(), (500, 500, 0));
    assert_eq!(s.c.get(&id).state, State::Completed);

    let one = vec![&s.env, Input { amount: 500, deadline: DAY }];
    let id = s.c.create(&s.client, &s.free, &s.res, &None, &s.h, &one, &500);
    s.c.accept(&id);
    s.c.fund(&id, &500);
    s.c.submit(&id, &0, &s.h);
    s.c.approve(&id, &0);
    assert_eq!(s.bal(), (0, 1000, 0));
}

#[test]
fn every_action_needs_a_signature() {
    let s = setup();
    let id = s.funded();
    s.c.submit(&id, &0, &s.h);
    s.env.set_auths(&[]);
    assert!(s.c.try_approve(&id, &0).is_err());
    assert!(s.c.try_submit(&id, &1, &s.h).is_err());
    assert!(s.c.try_dispute(&id, &0, &s.client).is_err());
    s.at(30 * DAY);
    assert!(s.c.try_claim_inactive(&id, &0).is_err());
    assert!(s.c.try_claim_missed(&id, &1).is_err());
    assert_eq!(s.bal(), (500, 0, 500));
}

#[test]
fn missed_deadline_refunds_only_unsubmitted() {
    let s = setup();
    let id = s.funded();
    s.at(10 * DAY);
    s.c.submit(&id, &0, &s.h); // on the deadline counts
    assert!(s.c.try_claim_missed(&id, &1).is_err()); // not yet due
    s.at(20 * DAY + 1);
    assert!(s.c.try_submit(&id, &1, &s.h).is_err());
    assert!(s.c.try_claim_missed(&id, &0).is_err()); // was submitted
    s.c.claim_missed(&id, &1);
    assert!(s.c.try_claim_missed(&id, &1).is_err());
    assert_eq!(s.bal(), (850, 0, 150));
}

#[test]
fn inactivity_claim_needs_more_than_seven_days() {
    let s = setup();
    let id = s.funded();
    s.c.submit(&id, &0, &s.h);
    s.at(REVIEW);
    assert!(s.c.try_claim_inactive(&id, &0).is_err());
    s.at(REVIEW + 1);
    assert!(s.c.try_dispute(&id, &0, &s.client).is_err()); // window closed
    s.c.claim_inactive(&id, &0);
    assert!(s.c.try_claim_inactive(&id, &0).is_err());
    assert_eq!(s.bal(), (500, 150, 350));
}

#[test]
fn disputes_block_payment_and_limit_resolvers() {
    let s = setup();
    let id = s.funded();
    s.c.submit(&id, &0, &s.h);
    assert!(s.c.try_resolve(&id, &0, &s.res, &true).is_err()); // no dispute
    assert!(s.c.try_settle(&id, &0, &1).is_err());
    assert!(s.c.try_dispute(&id, &0, &s.res).is_err());
    s.at(REVIEW); // last moment
    s.c.dispute(&id, &0, &s.client);
    s.at(REVIEW + ESCALATE);
    assert!(s.c.try_approve(&id, &0).is_err());
    assert!(s.c.try_claim_inactive(&id, &0).is_err());
    assert!(s.c.try_claim_missed(&id, &0).is_err());
    for who in [&s.client, &s.free, &s.back] {
        assert!(s.c.try_resolve(&id, &0, who, &true).is_err());
    }
    assert_eq!(s.bal(), (500, 0, 500)); // no automatic split
    s.at(REVIEW + ESCALATE + 1);
    s.c.resolve(&id, &0, &s.back, &false);
    assert!(s.c.try_resolve(&id, &0, &s.res, &true).is_err());
    assert_eq!(s.bal(), (650, 0, 350));
}

#[test]
fn primary_resolver_and_mutual_settlement() {
    let s = setup();
    let id = s.funded();
    for i in 0..2 {
        s.c.submit(&id, &i, &s.h);
        s.c.dispute(&id, &i, &s.free);
    }
    s.c.resolve(&id, &0, &s.res, &true);
    assert!(s.c.try_settle(&id, &1, &-1).is_err());
    assert!(s.c.try_settle(&id, &1, &351).is_err());
    s.c.settle(&id, &1, &200);
    let signers = s.env.auths();
    assert!(signers.iter().any(|x| x.0 == s.client) && signers.iter().any(|x| x.0 == s.free));
    assert!(s.c.try_settle(&id, &1, &200).is_err());
    assert_eq!(s.bal(), (650, 350, 0));
}

#[test]
fn cancel_only_by_parties_before_funding() {
    let s = setup();
    let id = s.create();
    assert!(s.c.try_cancel(&id, &s.res).is_err());
    s.c.cancel(&id, &s.free);
    assert!(s.c.try_accept(&id).is_err());
    let id2 = s.create();
    assert_eq!(id2, id + 1);
    s.c.accept(&id2);
    s.at(10 * DAY);
    assert!(s.c.try_fund(&id2, &500).is_err()); // deadline passed
}

#[test]
fn ttl_is_extended() {
    let s = setup();
    s.env.ledger().with_mut(|l| { l.max_entry_ttl = 10_000; l.min_persistent_entry_ttl = 100; });
    let id = s.create();
    let ttl = || s.env.as_contract(&s.c.address, || s.env.storage().persistent().get_ttl(&Key::Agreement(id)));
    let full = ttl();
    s.env.ledger().with_mut(|l| l.sequence_number += 6_000);
    assert!(ttl() < full);
    s.c.extend(&id);
    assert_eq!(ttl(), full);
    assert!(s.c.try_extend(&99).is_err());
}

impl T {
    /// One disputed 150 milestone, disputed at time 0.
    fn disputed(&self) -> u64 {
        let id = self.funded();
        self.c.submit(&id, &0, &self.h);
        self.c.dispute(&id, &0, &self.client);
        id
    }
    /// Authorize the next call for exactly these signers.
    fn sign(&self, who: &[&Address], fn_name: &'static str, args: Vec<Val>) {
        let invoke = MockAuthInvoke { contract: &self.c.address, fn_name, args, sub_invokes: &[] };
        let auths: std::vec::Vec<MockAuth> = who.iter().map(|a| MockAuth { address: a, invoke: &invoke }).collect();
        self.env.mock_auths(&auths);
    }
    fn short_ttl(&self) {
        self.env.ledger().with_mut(|l| {
            l.max_entry_ttl = 10_000;
            l.min_persistent_entry_ttl = 100;
        });
    }
    /// (agreement entry TTL, contract instance TTL)
    fn ttls(&self, id: u64) -> (u32, u32) {
        self.env.as_contract(&self.c.address, || {
            (self.env.storage().persistent().get_ttl(&Key::Agreement(id)), self.env.storage().instance().get_ttl())
        })
    }
}

#[test]
fn primary_resolver_works_before_and_after_threshold() {
    for at in [1, ESCALATE + 1] {
        let s = setup();
        let id = s.disputed();
        s.at(at);
        s.c.resolve(&id, &0, &s.res, &true);
        assert!(s.c.try_resolve(&id, &0, &s.back, &false).is_err());
        assert_eq!(s.bal(), (500, 150, 350));
    }
}

#[test]
fn settlement_needs_both_signatures() {
    let s = setup();
    let id = s.disputed();
    let args: Vec<Val> = (id, 0u32, 100i128).into_val(&s.env);
    for only in [&s.client, &s.free, &s.res] {
        s.sign(&[only], "settle", args.clone());
        assert!(s.c.try_settle(&id, &0, &100).is_err());
    }
    s.sign(&[&s.client, &s.free], "settle", args);
    s.c.settle(&id, &0, &100);
    assert_eq!(s.bal(), (550, 100, 350));
}

#[test]
fn resolvers_cannot_move_funds_any_other_way() {
    let s = setup();
    let id = s.funded();
    s.c.submit(&id, &0, &s.h);
    for who in [&s.res, &s.back] {
        s.sign(&[who], "approve", (id, 0u32).into_val(&s.env));
        assert!(s.c.try_approve(&id, &0).is_err());
        s.sign(&[who], "claim_missed", (id, 1u32).into_val(&s.env));
        assert!(s.c.try_claim_missed(&id, &1).is_err());
    }
    s.env.mock_all_auths();
    s.c.dispute(&id, &0, &s.client);
    s.c.resolve(&id, &0, &s.res, &false);
    assert_eq!((s.t.balance(&s.res), s.t.balance(&s.back)), (0, 0));
    assert_eq!(s.bal(), (650, 0, 350));
}

#[test]
fn refund_after_release_touches_only_that_milestone() {
    let s = setup();
    let id = s.funded();
    s.c.submit(&id, &0, &s.h);
    s.c.approve(&id, &0);
    s.at(20 * DAY); // exactly the deadline: not missed yet
    assert!(s.c.try_claim_missed(&id, &1).is_err());
    s.at(20 * DAY + 1);
    s.c.claim_missed(&id, &1);
    assert!(s.c.try_claim_missed(&id, &1).is_err());
    assert_eq!(s.c.get_milestone(&id, &0).step, Step::Released);
    assert_eq!(s.bal(), (850, 150, 0));
}

#[test]
fn instance_ttl_is_extended_separately_from_agreements() {
    let s = setup();
    let id = s.create();
    let full = s.ttls(id); // network default maximum, about 6.3M ledgers in tests
    s.env.ledger().with_mut(|l| l.sequence_number += 4_000_000);
    let aged = s.ttls(id);
    assert!(aged.0 < full.0 && aged.1 < full.1);
    s.c.get_token(); // reading the token alone extends nothing
    assert_eq!(s.ttls(id), aged);
    s.c.extend(&id);
    assert_eq!(s.ttls(id), full);
}

#[test]
fn archived_entries_restore_with_state_and_funds() {
    let s = setup();
    s.short_ttl();
    let id = s.disputed();
    let before = s.c.get(&id);
    let (entry, instance) = s.ttls(id);
    s.env.ledger().with_mut(|l| l.sequence_number += entry.max(instance) + 1);
    // The test host restores archived entries on access, like automatic restoration on network.
    let after = s.c.get(&id);
    assert_eq!((after.client, after.freelancer, after.resolver, after.backup), (before.client, before.freelancer, before.resolver, before.backup));
    assert_eq!((after.total, after.state), (500, State::Funded));
    assert_eq!(after.milestones.get_unchecked(0).step, Step::Disputed);
    assert_eq!(after.milestones.get_unchecked(1).step, Step::Funded);
    assert_eq!(s.bal(), (500, 0, 500));
    assert_eq!(s.create(), id + 1); // counter survived
    s.c.resolve(&id, &0, &s.res, &true);
    assert_eq!(s.t.balance(&s.free), 150);
}
