# ZeroQ School Allocation & Marketplace — Product and Technical Specification

Status: design baseline for implementation; not enabled in production.
Date: 2027-01-02

## 1. Goals

Add two school-controlled modules without changing the current admissions workflow:

1. **Smart Allocation** — school-configured admission-number ranges, streams and dormitory/house allocation, executed only after an accepted admission and a successful QR check-in.
2. **School Marketplace** — a school-approved vendor directory and checkout flow for permitted student supplies, with school-linked commissions and traceable fulfilment.

The existing `applications` table already has `reserved_admission_number`, `admission_number` and `stream_name`. The design must extend these safely rather than creating competing admission-number fields.

## 2. Smart Allocation

### 2.1 School configuration

A school administrator can configure an allocation plan per academic year/admissions period:

- Admission number format/prefix, numeric start and end, optional padding (e.g. `2027/001` through `2027/450`).
- Whether the sequence is global per school or partitioned by stream. Default: **global per school**, because that is the safest way to avoid duplicate admission numbers.
- Streams, each with a name, capacity, active status and optional allocation priority/eligibility rules.
- Dormitories/boarding houses, each with a name, gender eligibility, capacity, current occupancy and active status.
- Day-school / boarding rules, gender restrictions, and whether a dormitory is required.
- Manual overrides permitted only to authorised school administrators, with a reason and audit entry.

Do not allow overlapping number ranges within the same school and academic year. Validate the range against existing admission numbers and reservations before activation. Enforce uniqueness in PostgreSQL with a unique constraint/index scoped to school and academic year; use a transaction/row lock when reserving the next number. Never rely on a browser-side duplicate check.

### 2.2 QR check-in and allocation workflow

1. School admin publishes an allocation plan. The system validates ranges, capacities and eligibility.
2. An application becomes eligible only after it is **accepted**, documents/guardian checks are satisfied as required by the school, and the admission pass is active.
3. At reporting, the gate officer scans the student's QR pass. The backend validates token, school match, pass state, expiry and single-use check-in.
4. A successful scan creates an idempotent allocation job (unique per application + allocation plan). A repeated scan must return the previous result and must not allocate again.
5. The allocation engine reserves an admission number, chooses a stream and, where applicable, a dormitory using school-configured rules and remaining capacity.
6. The allocation result is stored and shown on the scan confirmation screen: learner name, admission number, stream, dormitory/house, reporting status and next steps.
7. If no capacity or eligible allocation is available, the QR scan still records the valid arrival but shows **Needs school allocation review**. It must never invent an allocation.
8. School staff can approve or amend an allocation. Every change records actor, old/new values, reason and timestamp.

### 2.3 Automation and Mex AI boundary

Use a deterministic rules engine for admission numbers, capacity, gender/boarding eligibility and uniqueness. Mex AI may:
- interpret an institution's plain-language allocation instruction and convert it into a **proposed** structured plan;
- flag missing, contradictory or over-capacity rules;
- suggest balanced stream/dorm assignments where the school allows discretion.

Mex AI must not independently create or alter an admission number, exceed capacity, ignore school restrictions or commit allocations. The school admin previews and approves the plan before it becomes active. The deterministic allocation service commits assignments; AI is advisory only.

### 2.4 Audit and safety

- Record plan versions, approvals, allocation jobs, scan events and manual overrides.
- Lock allocation plan versions once allocations begin; changes create a new version.
- Keep a unique admission number per school/year, plus a unique allocation per application/period.
- Use database transactions and row-level locks for sequence allocation and capacity counts.
- Never show one student's sensitive records to another student or vendor.

## 3. School Marketplace

### 3.1 Roles and onboarding

- **School administrator:** enables marketplace, defines permitted categories/items, reviews vendors/products, approves vendors, suspends listings and views sales/commission statements.
- **Vendor:** applies to partner with a specific school, completes business/contact and payout verification, pays the one-time partnership listing fee, manages approved products, stock, pricing and fulfilment.
- **Parent/student:** browses only products approved by their school, places orders, tracks status and receives a collection/delivery code.
- **ZeroQ platform admin:** manages marketplace policy, disputes, platform risk and vendor verification.

A vendor partnership is school-specific. One vendor may partner with several schools, each with its own agreement, fee, catalogue visibility and commission statement.

### 3.2 Proposed commercial model

Confirmed commercial rules:
- The vendor pays **KSh 1,000 once per school partnership**, and the full fee belongs to the school.
- ZeroQ retains the **full 5% marketplace commission** on the net eligible merchandise subtotal (exclude delivery charges, taxes and refunded/cancelled items).
- ZeroQ allocates **10% of each KSh 200 admission fee (KSh 20)** to the school only after the payment is verified and the application is accepted. This replaces the former 20% school share.

Example: KSh 5,000 eligible goods subtotal → KSh 250 commission to ZeroQ; vendor receives KSh 4,750 before provider fees. School separately receives the one-time KSh 1,000 vendor partnership fee and KSh 20 per accepted admission with a verified KSh 200 payment. Show the rules in vendor/school agreements and statements.

The KSh 1,000 fee is separate from per-order commission. Refunds/reversals reverse the related commission proportionally. Do not charge commission on an order until delivery/collection is confirmed and the return/dispute window defined in the vendor agreement has passed. Hold funds in a payment-provider-supported settlement process; do not claim escrow unless the provider contract legally and technically supports it.

### 3.3 Product categories

Initial school-configurable categories:
- Boxes/trunks and luggage
- Mattresses and bedding
- Socks and innerwear
- Uniforms and school-branded clothing
- Utensils and personal-care items
- Books, stationery and learning materials
- Snacks and other school-permitted consumables

Schools can disable categories, approve individual SKUs, set brand/specification requirements (e.g. uniform colour and book edition), and prohibit items. Snacks require explicit school approval and clear ingredient/allergen information. No unapproved products should be searchable or purchasable for that school.

### 3.4 Ordering and tagged delivery

1. Parent/student selects the school and browses the school's approved vendor catalogue.
2. Product page shows price, stock, seller identity, school approval, fulfilment method, delivery/collection estimate and return policy.
3. Checkout captures only necessary student details. A parent/guardian can be the payer; do not expose student phone/address to vendors unless strictly required and consented.
4. Payment is confirmed by the payment provider callback, verified server-side with signature/authenticity checks and idempotency. A browser success redirect is not proof of payment.
5. ZeroQ creates an order reference and a signed, expiring QR collection label linked to order items and the student/learner's ZeroQ ID. Vendors must not be able to forge or reuse labels.
6. Vendor prepares the goods and marks ready. **The school's designated receiving staff** scans the code at handover; the system records the receiving officer, time and order contents. The school then releases the tagged package to the learner/guardian under its own handover process.
7. Parent/student sees the order as collected/delivered. Commission becomes eligible for settlement only after the agreed completion/return window.
8. Partial fulfilment, substitutions, refunds and disputes are explicit order states with audit trails.

### 3.5 Commercial safeguards

- Vendor identity and payout verification before activation.
- Signed school-vendor terms: one-time fee, full 5% ZeroQ commission and 10% school admission settlement, pricing, quality, returns, delivery, stock accuracy, data protection and suspension rights.
- No direct vendor marketing to learners using school records.
- No vendor access to admissions documents, guardian details or unrelated student data.
- Product moderation and school approval required before publication.
- Order and settlement ledger must be immutable/auditable; reconcile provider references, gross goods, refunds, commission and vendor payable.
- Use payment provider contracts and supported marketplace split/transfer features. Never hold client money in an ordinary ZeroQ account without appropriate legal/payment-provider authorisation.

## 4. Suggested data model

Names are provisional and must be reconciled with existing schemas/migrations before implementation:

### Allocation
- `school_allocation_plans`: school, admissions period/year, version, prefix, number_start/end, padding, sequence scope, status, approved_by/at.
- `school_streams`: school, plan, stream name, capacity, active.
- `school_dormitories`: school, plan, dormitory/house name, gender eligibility, capacity, active.
- `student_allocations`: application, school, plan, admission number, stream, dormitory, allocation status, assigned_by, assigned_at; unique school/year/admission_number and unique application/plan.
- `allocation_jobs`: application, plan, trigger scan, idempotency key, state, failure reason, processed_at.
- `allocation_audit_events`: actor, event, old/new JSON, reason, timestamp.

### Marketplace
- `school_marketplace_settings`: school, enabled, category restrictions, agreement/version and settings.
- `marketplace_vendors`: vendor profile, legal/business identity, verification state, payout reference (never store raw payout secrets).
- `school_vendor_partnerships`: school, vendor, one-time fee state/receipt, agreement version, commission rate (default 5%), school share (0%), ZeroQ share (5%), status.
- `marketplace_categories`, `marketplace_products`, `marketplace_product_approvals`: catalogue, stock, images, pricing and school approval.
- `marketplace_orders`, `marketplace_order_items`, `marketplace_order_events`: buyer/payer, school, vendor, totals, provider reference, signed collection token hash, fulfilment and returns.
- `marketplace_settlements`, `marketplace_ledger_entries`: gross, refund, commission, school payable, ZeroQ payable, vendor payable, settlement state and reconciliation.

All marketplace tables require RLS. Vendor users can only manage their own partnership/products/orders and only see the minimum fulfilment information. School staff can only manage their own school's marketplace. Parent users can only see their own orders. Platform administrators have audited oversight.

## 5. Build order

1. Finish and verify current admissions/auth/guardian OTP changes.
2. Implement allocation schema, uniqueness constraints, school settings UI and deterministic allocator.
3. Extend gate scan confirmation with allocation result and idempotent retry handling.
4. Add school marketplace schema, vendor onboarding and school approval.
5. Add catalogue, checkout and payment callback verification.
6. Add QR collection, fulfilment, refunds and settlement ledger.
7. Run test accounts and test payment mode end-to-end before any production activation.

## 6. Acceptance tests

- Two concurrent allocations cannot receive the same admission number.
- A configured range rejects overlap and refuses activation when existing assignments conflict.
- Stream/dorm capacities and eligibility are never exceeded.
- Re-scanning a valid QR returns the same allocation, not a second assignment.
- Invalid, expired, wrong-school or revoked QR does not allocate.
- A full dorm/stream yields a review state, not a silent fallback.
- A school cannot read or change another school's allocation or marketplace.
- Unapproved products cannot be checked out.
- Vendor cannot read learner admissions or guardian records.
- A duplicate payment callback creates one order/payment effect only.
- A cancelled/refunded order does not earn commission; partial refunds reverse commission proportionally.
- A collection QR is signed, expires, is single-use and only valid for the correct order/school.
- A KSh 5,000 eligible order calculates KSh 250 ZeroQ commission and KSh 4,750 vendor balance before provider fees; school admission settlement is KSh 20 from each successful KSh 200 admission payment.

## 7. Confirmed commercial decisions

The vendor pays KSh 1,000 once to each participating school. ZeroQ retains the full 5% Campus Market commission. The school receives 10% (KSh 20) of each accepted admission with a verified KSh 200 payment, replacing the former 20% share. These rules must be reflected in immutable settlement records and reversals.
