# Product requirements

## Main journeys (P0)

1. **"I returned it. Why is a payment still due?"** The agent picks the right loan (it asks if the customer has several), reads the loan, refund and schedule, finds the matching policy, and explains that a pending refund doesn't change the schedule. It offers to open a case.
2. **"Was I charged twice?"** The agent tells a pending charge from a settled one. It never calls something a duplicate unless the records show two settled charges for the same payment.
3. **Approving a case.** The customer approves the agent's proposal. A repeat approval returns the same case instead of creating a new one.
4. **Missing data or an outage.** If a record is missing or a system is slow, the agent gives what it knows and hands off. It does not guess.

All four are built and covered by tests and eval cases.

## Secondary journeys (P1)

- A customer's personal agent can ask a read-only question with a short-lived token. It cannot approve anything. Built.
- An operator can see every run's trace and the latest eval results. Built.

## Out of scope

Moving real money, lending decisions, changing accounts, voice, serving several companies from one deployment, and training models.

## Ground rules

- All data is fictional. Policy text is labeled as demo policy.
- A working end-to-end path matters more than the number of features.
