# Odyx Pricing Model -- Municipal Revenue Recovery

---

## 1. Pricing Options

Odyx offers two transparent pricing models. Both are structured so the City pays only for successful payment recoveries -- there is no upfront cost, licensing fee, or integration charge.

---

### Option A: Per-Transaction Fee

A flat fee per successful payment recovered by Odyx.

| Annual Transaction Volume | Fee Per Successful Payment |
|---|---|
| 1 - 5,000 transactions | $0.50 |
| 5,001 - 20,000 transactions | $0.40 |
| 20,001+ transactions | $0.30 |

**Example (Evanston):**
4,000 recovered payments/year at $0.50 = **$2,000/year city cost**
$300,000 recovered revenue - $2,000 cost = **$298,000 net gain**

---

### Option B: Revenue Share

A percentage of the recovered payment amount, applied only to payments that would have been abandoned without Odyx.

| Contract Term | Revenue Share Rate |
|---|---|
| Month-to-month | 3.0% |
| Annual contract | 2.5% |
| 3-year commitment | 2.0% |

**Example (Evanston at 3% month-to-month):**
$300,000 recovered revenue x 3% = **$9,000/year city cost**
$300,000 - $9,000 = **$291,000 net gain**

**Example (Evanston at 2% 3-year commitment):**
$300,000 recovered revenue x 2% = **$6,000/year city cost**
$300,000 - $6,000 = **$294,000 net gain**

---

## 2. Collection Rate Comparison

### Current State vs. Odyx-Augmented Performance

| Metric | Current Portal (No Odyx) | With Odyx |
|---|---|---|
| Overall payment completion rate | 50-65% | 85-90% |
| Mobile payment completion rate | 35-45% | 85-90% |
| Average payment time | 5-10 minutes | Under 30 seconds |
| Tickets escalated to collections | 35-50% | Under 15% |
| Collection agency recovery rate | 15-30% of escalated | N/A (prevented) |
| Collection agency fee | 25-40% of recovered | N/A |
| Resident satisfaction (est.) | Low | High |
| IT integration effort | N/A | Zero |

### Net Revenue Impact

| Scenario | Without Odyx | With Odyx | Difference |
|---|---|---|---|
| Tickets issued per year | 20,000 | 20,000 | -- |
| Payments completed | 10,000-13,000 | 17,000-18,000 | +4,000-8,000 |
| Revenue collected | $750K-$975K | $1.275M-$1.35M | +$300K-$375K |
| Collection costs (escalated tickets) | $50K-$100K | $10K-$25K | -$40K-$75K savings |
| Odyx cost (3% revenue share) | $0 | $9,000-$11,250 | -- |
| **Net additional revenue** | -- | -- | **$290K-$440K** |

---

## 3. ROI Calculator

Use the following variables to calculate projected ROI for any municipality.

### Input Variables

| Variable | Description | Evanston Default |
|---|---|---|
| **T** | Total parking tickets issued per year | 20,000 |
| **A** | Average ticket amount | $75 |
| **R_current** | Current payment completion rate | 50% |
| **R_abandon** | Current abandonment rate (1 - R_current) | 50% |
| **R_recovery** | Odyx recovery rate (of abandoned tickets) | 40% |
| **P** | Pricing rate (revenue share %) | 3% |

### Formulas

```
Abandoned tickets     = T x R_abandon
                      = 20,000 x 0.50
                      = 10,000

Recovered tickets     = Abandoned tickets x R_recovery
                      = 10,000 x 0.40
                      = 4,000

Recovered revenue     = Recovered tickets x A
                      = 4,000 x $75
                      = $300,000

Odyx cost             = Recovered revenue x P
                      = $300,000 x 0.03
                      = $9,000

Net revenue gain      = Recovered revenue - Odyx cost
                      = $300,000 - $9,000
                      = $291,000

ROI                   = Net revenue gain / Odyx cost
                      = $291,000 / $9,000
                      = 32.3:1 (approximately 33:1)
```

### Sensitivity Analysis

| Recovery Rate | Recovered Revenue | Odyx Cost (3%) | Net Gain | ROI |
|---|---|---|---|---|
| 20% (pessimistic) | $150,000 | $4,500 | $145,500 | 32:1 |
| 30% (cautious) | $225,000 | $6,750 | $218,250 | 32:1 |
| **40% (baseline)** | **$300,000** | **$9,000** | **$291,000** | **33:1** |
| 50% (optimistic) | $375,000 | $11,250 | $363,750 | 32:1 |
| 60% (aggressive) | $450,000 | $13,500 | $436,500 | 32:1 |

**Key insight:** Even at a pessimistic 20% recovery rate, the City gains $145,500 in net new revenue with zero risk and zero upfront investment.

---

## 4. Breakeven Analysis

### How Quickly Does Odyx Pay for Itself?

Since there is no upfront cost, the City is cash-flow positive from Day 1. However, we can calculate the breakeven point in terms of Odyx's value versus the cost.

**Per-Transaction Model ($0.50/payment):**

```
Monthly recovered payments needed to cover $0 upfront cost: 0 (no cost until recovery)

Time to reach $10,000 in net recovered revenue:
  Monthly recovered tickets = 4,000 / 12 = 333 tickets/month
  Monthly recovered revenue = 333 x $75 = $24,975
  Monthly Odyx cost = 333 x $0.50 = $167
  Monthly net gain = $24,808

  Days to $10,000 net gain = ($10,000 / $24,808) x 30 = ~12 days
```

**Revenue Share Model (3%):**

```
Monthly recovered revenue = $25,000
Monthly Odyx cost = $25,000 x 3% = $750
Monthly net gain = $24,250

Days to $10,000 net gain = ($10,000 / $24,250) x 30 = ~12 days
```

**Under both pricing models, the City reaches $10,000 in net recovered revenue within the first two weeks of deployment.**

Within 30 days, projected net gain: **$24,000 - $25,000.**

---

## 5. Total Cost of Ownership

### Year 1 Cost Comparison: Odyx vs. Alternatives

| Cost Category | Do Nothing | Collection Agency | Odyx (3% Share) |
|---|---|---|---|
| Setup/integration cost | $0 | $5,000-$15,000 | $0 |
| Annual service cost | $0 | 25-40% of recovered | 3% of recovered |
| IT staff time | None | 40-80 hours | 0 hours |
| Lost revenue (abandoned tickets) | $750,000 | $500,000-$600,000 | $450,000 |
| Revenue recovered | $0 | $75,000-$150,000 | $300,000 |
| Net cost to recover | N/A | $19K-$60K | $9,000 |
| **Net new revenue** | **$0** | **$50K-$130K** | **$291,000** |

---

## 6. Contract Terms

### Standard Terms for Municipal Clients

- **Pilot period:** 90 days, no commitment, cancel anytime
- **Billing:** Monthly invoicing, Net 30 payment terms
- **Data ownership:** All payment data belongs to the City. Odyx retains only aggregate analytics.
- **SLA:** 99.9% uptime guarantee for Enterprise tier
- **Termination:** 30-day written notice for month-to-month; standard government termination clauses for annual/multi-year contracts
- **Security audit:** City may request security documentation at any time. SOC 2 Type II report available upon certification.
- **Compliance:** GDPR, PCI DSS SAQ-A, accessible under Section 508/WCAG 2.1

---

*Confidential -- Prepared for City of Evanston, IL*
*Contact: partnerships@odyx.ai*
