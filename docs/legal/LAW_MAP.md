# Law map

Which laws reach a site and game like ours, what each asks, which rows of [DATA_INVENTORY.md](DATA_INVENTORY.md) it touches, and whether we meet it today. Kept by the privacy keeper ([skill](../../.claude/skills/privacy-keeper/SKILL.md)). Public tracker: #995.

**This is a working map, not legal advice.** It was written by an AI agent from the pages named in each line. The points that need a real lawyer are collected at the end ([Lawyer list](#lawyer-list)).

- **Read on:** every source below was open in front of the writer on **2026-11-29**, unless the line says `(unchecked)`. A line marked `(unchecked)` was not read and is a lead, not a fact.
- **Refresh rule:** the keeper re-reads the source of any line whose date is older than six months, and every time a law line is touched by a pull request. A line is never edited without changing its date.
- **Line ids** (`IL-`, `EU-`, `UK-`, `EP-`, `US-`, `PL-`) are stable, like the inventory's row ids.
- **Primary** = the law or the regulator. **Secondary** = a law firm or news site; secondary sources are named as such and carry less weight.
- **"Do we meet it":** `yes` = the code and the live pages do what the law asks; `no` = a gap that is real today; `unclear` = depends on a fact or a reading we do not have (these go to the lawyer list).
- **Who "we" are:** the project's owner, an individual in Israel (the holder of the GitHub account `Bobikobi`). A legal name and an address are `OPEN, the manager supplies`.
- **What is live:** the demo at `/play/`, the site, Vercel Web Analytics, `/api/feedback`, `/api/s1/*` (inventory sections A to E, H). The developers' sign-in (F) is built and closed; the game server with accounts (G) runs on the owner's staging box only. A line says which of these it is measured against.
- Where a "no" is a gap between code and law, it is listed in [Gaps found](#gaps-found-code-against-law) and sent to the manager. This file changes no product code.

## At a glance

| Law | Applies today? | Meet it? |
|---|---|---|
| Israel: Protection of Privacy Law (with Amendment 13) and the Data Security Regulations | **yes** (Israeli operator) | partly: notice and security paperwork are gaps (IL-3, IL-6) |
| EU GDPR | **probably not today**; unclear when the game server opens | not assessed until it applies (EU-1) |
| UK GDPR and PECR | **probably not today** (same test as the EU GDPR); the age line is 13 | not assessed until it applies (UK-1) |
| ePrivacy cookie rule (EU Article 5(3), UK PECR rule 6) | **yes, in principle**, for any cookie or stored value | yes: no non-essential cookie exists (EP-1 to EP-4) |
| California CCPA / CPRA | **no** (no revenue, no sale) | n/a |
| California CalOPPA | **unclear** (only for "commercial" sites) | the page carries its items anyway (US-3) |
| COPPA (US, under 13) | **unclear**: turns on "child-directed" and on actual knowledge | no: no age gate in the demo, no written retention policy (US-1) |
| GDPR Article 8 (13 to 16) | follows the GDPR: **not today** | the staging server's age gate is built for it (EU-4) |
| UK Children's code | **unclear** | `(unchecked)` (UK-3) |
| Google and GitHub sign-in rules | **yes** (platform rules, not law) | no, until `/privacy/` is on the consent screen (PL-1) |

---

## Israel

Israel is the home law: the operator is in Israel, so the Protection of Privacy Law, 5741-1981 ("PPL"), as changed by Amendment 13 (in force **14 August 2025**), applies to every row where we hold personal information in a digital collection.

Sources used by this section:
- **A** = the PPL with Amendment 13, EBN Law's unofficial "non-formal convenience translation" (file dated 2024-09; the Hebrew is binding): https://ebnlaw.co.il/wp-content/uploads/2024/09/Amendment-13-Israeli-Privacy-Law-non-formal-translation.docx . Read 2026-11-29. Primary text, unofficial translation.
- **B** = the Protection of Privacy Regulations (Data Security), 5777-2017, the Privacy Protection Authority's official English translation ("no legal status"): https://www.gov.il/BlobFolder/legalinfo/data_security_regulation/en/5777%E2%80%932017.pdf . Read 2026-11-29. Primary.
- **C** = Linklaters, "Data Protected: Israel" (last updated August 2026): https://www.linklaters.com/insights/data-protected/data-protected---israel . Read 2026-11-29. Secondary.
- **D** = Pearl Cohen, "Israel: significant amendment to the Privacy Law takes effect" (3 Sep 2025): https://www.pearlcohen.com/israel-significant-amendment-to-the-privacy-law-takes-effect/ . Read 2026-11-29. Secondary.
- **E** = Pearl Cohen, on the 2023 EEA regulations (11 Sep 2024): https://www.pearlcohen.com/a-comprehensive-amendment-to-the-privacy-law-will-take-effect-on-january-1st-2025/ . Read 2026-11-29. Secondary.

| Id | What the law asks of a site like ours | Inventory rows | Do we meet it | Source | Read |
|---|---|---|---|---|---|
| IL-1 | **What counts.** A "database" is a collection of personal information processed by digital means; "personal information" includes a name, an online identifier, location, and any detail that makes a person identifiable with reasonable effort. Our collections are databases wherever they hold such data: the dev accounts (DV-1, DV-2), the report list (CT-3, free text), the staging server's tables (SV-1 to SV-8). The play counters (CT-1) and the frame counts (CT-4: twelve counts, a class of chip, a class of canvas, no identifier) hold no person. A child's data and a nickname are **not** on the list of "information of special sensitivity". | CT-3, CT-4, DV-1 to DV-12, SV-1 to SV-8, SV-14 | yes (nothing we hold is on the special list) | A, definitions | 2026-11-29 |
| IL-2 | **Registration.** A database is registered only if its main purpose is collecting data to give to others for business (including direct mail) and it holds more than 10,000 people, or the owner is a public body. Special-sensitivity data on more than 100,000 people needs a notice within 30 days. Neither applies. | all databases | yes (not required) | A, s.8a | 2026-11-29 |
| IL-3 | **Notice when asking for personal information (s.11).** When a person is asked to give information for a database, say: whether giving it is a legal duty or a choice and what happens if they refuse; the purpose; the controller's name and how to reach them; who gets the data and why; that the rights to inspect (s.13) and correct (s.14) exist. | IN-1, IN-4, CT-3, DV-1 to DV-6, SV-1 to SV-10, SV-14 | **no today.** `/privacy/` is not on `develop` yet (dev-social's page is in review), so no live flow carries this notice. The feedback panel tells the sender nothing about them is kept, while the message becomes a public issue (gap F1). The sign-in is closed, so DV rows reach nobody. The controller's name is `OPEN, the manager supplies`. | A, s.11 | 2026-11-29 |
| IL-4 | **Purpose limit (s.8).** Process only for the purpose the database was set up for; never beyond the person's authorisation; never data collected unlawfully. | all rows | yes in the code: each row's "why" column is the only use the files make of the data (read from the code, sweeps 1 to 4 of the inventory). The purpose is not yet published. | A, s.8(b) to (d) | 2026-11-29 |
| IL-5 | **Inspect, correct, delete (s.13, 13A, 14).** A person may inspect their data and ask to correct or delete what is "incorrect, incomplete, unclear or out of date". The controller who agrees corrects it and tells recipients; a refusal must be notified. The time limits sit in the regulations: access in 30 days, refusal notice in 21 (secondary, source C). | DV-9, IN-1, CT-3, SV-1, SV-7 | **unclear.** A developer can delete their account (DV-9). A message in a public GitHub issue (IN-1) or a report (CT-3) can be removed by the owner, but there is no published way to ask until the contact form (#996) exists. The staging server keeps its action log after erasure, under the account's number and without the character's name (F3, closed 2026-12-27). | A, ss.13, 14; C | 2026-11-29 |
| IL-6 | **Data security (Regulations 5777-2017).** Which tier applies depends on the database. A "database managed by an individual" (the individual or their own company, plus at most two more authorised users, and not for passing data on, and fewer than 10,000 people, and no professional secrets) has only a short list of duties (regs. 1, 2, 6(a), 9(a), 11(a), 12-14, 20). Any other database of ours is **basic level** (nothing in it is on the medium-level list unless it has more than ten users), with these duties: a database definition document, a written security procedure, mapping of systems, physical protection, a list of authorised users and their permissions, identification of users, documenting security incidents, rules for portable devices, updates, network protection, written outsourcing agreements, security logs. Which tier applies is a fact we have not settled (lawyer list 1). | DV-1 to DV-9, CT-3, SV-1 to SV-13 | **no, on either tier.** No written security procedure, database definition or incident log exists in the repository (searched `docs/`, root `*.md`, 2026-11-29). The code does good things (hashed session tokens, HttpOnly cookies, no email stored by the dev area) but they are not the paperwork the regulations ask for. | B, regs. 1, 21(3), 21(4) | 2026-11-29 |
| IL-7 | **Officers.** A security officer (s.17B) is needed only by a holder of five registrable databases, a public body, a bank, insurer or credit rater. A privacy protection officer (s.17B1) only by a public body, a business whose main purpose is passing data on to others (over 10,000 people), one whose main occupation is regular systematic monitoring of people at scale, or one whose main business is highly sensitive data at scale. A free game that counts plays and keeps sign-in accounts is none of these on its face; limb 3 (monitoring) could matter if a future server logs player behaviour at scale. | SV-7 | yes today (not required); recheck when the server opens | A, ss.17B, 17B1 | 2026-11-29 |
| IL-8 | **Severe security incident.** Under the 2017 regulations a severe incident is, for high-level databases, any unauthorised use or damage to integrity, and for medium-level ones the same for a substantial part. The wording does not define a "severe incident" for a basic-level database. The notice-of-breach rules added by Amendment 13 and later guidance are `(unchecked)`. | all databases | **unclear** | B, reg. 1, 11(d) | 2026-11-29 |
| IL-9 | **EEA-origin data (2023 regulations, in force 1 Jan 2025).** An Israeli database that holds personal information that came from the EEA must give an extended notice within a month and delete on request. This reaches us only if EU players' data lands in an Israeli database: the staging server will, once it opens. | SV-1 to SV-13 | unclear (not yet applicable; becomes yes/no at the cutover) | E | 2026-11-29 |
| IL-10 | **Children.** The PPL has no age of consent and no special rule for children's data (secondary, source C). Minors fall under the general law. | SV-1, SV-5 | n/a | C | 2026-11-29 |
| IL-11 | **E-mail.** Section 30A of the Communications Law needs prior express consent for *commercial* messages (secondary, source C). A sign-in link the person just asked for is probably not commercial, but no page we read says so. `(unchecked)`: the text of s.30A was not read. | SV-4, SV-9 | unclear | C | 2026-11-29 |
| IL-12 | **Cookies.** Israel has no cookie-specific law; the PPL applies where a cookie processes personal information (secondary, source C). | DV-3, DV-4, SV-3, SV-4, SV-5 | yes (all strictly needed; see EP-3) | C | 2026-11-29 |
| IL-13 | **What a breach costs (for scale).** Breaking the notice duty is fined NIS 50 per person asked (NIS 100 if sensitive), at least NIS 30,000; failing duties such as appointing an officer, NIS 2 per person in the database (4 if sensitive). IAPP (secondary, paywalled intro) reports up to 5% of annual turnover; prison terms exist (source C). | n/a | n/a | A, fines; C | 2026-11-29 |
| IL-14 | **Does the law reach players abroad?** No explicit extraterritorial rule; it applies to processing in Israel or by an Israeli entity (source C). Ours is both. So the PPL covers a player in Spain as well as one in Haifa. | all | yes (applies) | C | 2026-11-29 |

---

## European Union and United Kingdom

The GDPR reaches a controller **outside** the EU only when its processing relates to offering goods or services to people in the Union, or to monitoring their behaviour there (Article 3(2)). The EDPB says mere accessibility of a website in the Union, or use of a language the controller's own country also uses, "is insufficient"; it points instead at naming EU countries, EU-aimed ads, EU phone numbers or addresses, EU domains, a language or currency other than the trader's own, delivery to the EU.

| Id | What the law asks | Inventory rows | Do we meet it | Source | Read |
|---|---|---|---|---|---|
| EU-1 | **Does the GDPR apply to us (Art. 3(2))?** Today: probably **no**. The site is in English (Israel's official languages are Hebrew and Arabic, so this is a point the EDPB could weigh, but a weak one), has no price or currency, names no EU country and runs no EU-aimed ad; none of the EDPB's other factors was found in the repository. It becomes **unclear** when the game server opens to players, because its age gate is written to apply the EU's country limits (SV-5), which suggests the game wants EU players. | HS-1, HS-2, SV-1 | n/a today; unclear at the cutover (lawyer list 2) | https://www.legislation.gov.uk/eur/2016/679/article/3/adopted (as adopted); EDPB Guidelines 3/2018 v2.1 (12 Nov 2019): https://www.edpb.europa.eu/system/files/documents/files/file1/edpb_guidelines_3_2018_territorial_scope_after_public_consultation_en_1.pdf | 2026-11-29 |
| EU-2 | **If it applied: tell people (Art. 13).** Identity of the controller, purposes and legal basis, recipients, transfers abroad, how long data is kept, the rights, the right to complain, whether giving the data is required. | all | would be **no** until `/privacy/` lands; the page is written to carry these items so that an EU player is covered anyway | https://www.legislation.gov.uk/eur/2016/679/article/13/adopted | 2026-11-29 |
| EU-3 | **If it applied: erase on request (Art. 17), and a representative in the Union (Art. 27).** Erasure after an account is closed: the server's code takes the name out of the action log and the gold ledger and leaves both under the account's number (F3, closed in code 2026-12-27; it holds on a server from the deploy that runs migration 0008); whether a record under a bare number is still the person's is question 6 of the lawyer list. A representative is needed if Art. 3(2) applies; the exception for occasional processing is narrow. | SV-1, SV-7, SV-11 | unclear (lawyer list 6); not yet applicable | https://www.legislation.gov.uk/eur/2016/679/article/17/adopted ; .../article/27/adopted | 2026-11-29 |
| EU-4 | **Children (Art. 8).** Where consent is the basis, the age is **16**, which a Member State may lower to no less than 13. Art. 17(1)(f) gives a right to erasure of data collected under Art. 8(1). | SV-1, SV-5 | yes in design: the staging age gate checks the country's age limit and discards the date of birth (SV-5). The demo and the dev area have no age gate (see US-1). | https://www.legislation.gov.uk/eur/2016/679/article/8/adopted | 2026-11-29 |
| EU-5 | **Fines (for scale).** Up to EUR 10 million or 2% of worldwide turnover for most duties; up to EUR 20 million or 4% for the principles and rights (Art. 83(4), 83(5)). | n/a | n/a | https://www.legislation.gov.uk/eur/2016/679/article/83/adopted | 2026-11-29 |
| EU-6 | **Transfers out of the Union (Chapter V).** Vercel's DPA (updated 17 Mar 2026) is a processor agreement for **Enterprise and Pro** customers, with the 2021 Standard Contractual Clauses and the UK addendum; the Hobby plan is not mentioned. The site is on the **Hobby** plan (on record 31.10; the owner confirms), so the page read gives no processor agreement for us. Hobby retention as Vercel's pages state it: runtime logs 1 hour (https://vercel.com/docs/logs/runtime, dated 2026-08-28), analytics reporting window 1 month (Vercel limits and pricing page, dated 2026-08-25), both read 2026-11-29. The text of Chapter V itself and Israel's adequacy status were not read: `(unchecked)`. | HS-1, HS-2, CT-1 to CT-3 | unclear | https://vercel.com/legal/dpa | 2026-11-29 |
| UK-1 | **UK GDPR.** Same territorial test as EU-1, so the same answer. Its age for consent in Art. 8 is **13** (new paragraphs 2A and 2B, from 29 April 2026, let the Secretary of State move it between 13 and 16). | SV-1, SV-5 | n/a today | https://www.legislation.gov.uk/eur/2016/679/article/8 | 2026-11-29 |
| UK-2 | **PECR rule 6 and Schedule A1** (cookies and similar). As amended by the Data (Use and Access) Act 2025, in force **5 Feb 2026**: storing or reading information on a device needs consent unless an exception fits. Exceptions: strictly necessary for a service the user asked for (examples: security, authentication, "maintaining a record of selections made on a website"); statistical purposes to improve the service (with clear information and a free, simple way to object); appearance preferences (same conditions); emergency assistance. | HS-2, DV-3, DV-4, SV-3 to SV-5, LC-1 to LC-9, DV-7 | yes (see EP-1 to EP-4) | https://www.legislation.gov.uk/uksi/2003/2426/regulation/6 ; .../schedule/A1 | 2026-11-29 |
| UK-3 | **The ICO Children's code** (Age-appropriate design). The legal basis is s.123 of the Data Protection Act 2018, a code for "relevant information society services which are likely to be accessed by children"; it asks for the best interests of the child and differs by age. The Code's own text and its 15 standards were **not read** (the ICO page refused the reader): `(unchecked)`. | HS-2, IN-1, SV-1 | unclear; no page may claim anything about the Code until it is read from another host | https://www.legislation.gov.uk/ukpga/2018/12/section/123 | 2026-11-29 |

---

## The cookie rule (ePrivacy)

Article 5(3) of the ePrivacy Directive and the UK's PECR rule 6 ask for consent before information is stored in, or read from, a person's device, unless it is strictly necessary for a service the person asked for. The EDPB's own guidelines add that a browser handling information *inside* the device, without any of it leaving, is not "gaining access" in the Article's sense. We checked each store against this.

| Id | What the law asks | Inventory rows | Do we meet it | Source | Read |
|---|---|---|---|---|---|
| EP-1 | **Values kept on the device by our own page script** (`localStorage`: save, settings, sound, music choice, review flag, report flag, theme). The EDPB's guidelines 2/2023, para. 44: information that stays inside the device and is read only by the page is outside Article 5(3), "as long as the information does not leave the device". In the demo none of LC-1 to LC-6 and LC-9 leaves the device. The condition fails if a build uploads the save: the staging server build (`game/src/remote.ts`) differs, so LC-7 and the server saves need a separate look at cutover. | LC-1 to LC-6, LC-8, LC-9, DV-7 | yes for the live demo | EDPB Guidelines 2/2023 v2.0 (16 Oct 2024), paras. 1, 44: https://www.edpb.europa.eu/system/files/documents/2024-10/edpb_guidelines_202302_technical_scope_art_53_eprivacydirective_v2_en_0.pdf | 2026-11-29 |
| EP-2 | **Vercel Web Analytics.** Vercel's docs (page dated 2026-08-11): it "does not use cookies" and tells a visitor apart for one day by a hash of the request. Whether the script's reading of browser details counts as "access" under 5(3), and whether the statistics exception (UK-2) must be met with a notice and an objection route, is a reading we have not settled. `/privacy/` will say what it counts; no way to object (to switch the script off) is offered today. | HS-2 | unclear (lawyer list 3) | https://vercel.com/docs/analytics (docs page read; dated 2026-08-11) | 2026-11-29 |
| EP-3 | **Cookies we do set** (developer sign-in `__Host-dev_session`, `__Host-dev_oauth`; staging server `__Host-of_session`, `__Host-of_flow`, `__Host-of_signup`, `__Host-of_age`). All are for authentication or security the person asked for, so they sit inside the "strictly necessary" exception of both the EU rule and UK Schedule A1 (which names authentication and security). | DV-3, DV-4, SV-3 to SV-5 | yes | UK Schedule A1 above; EDPB 2/2023 para. 1 | 2026-11-29 |
| EP-4 | **Banner.** No non-essential cookie or tracker exists (inventory sweeps 1 to 3, section J), so no banner and no cookie line are needed. This is true only until a pull request adds one; every review re-runs sweep 1. | all | yes | inventory sweeps | 2026-11-29 |
| EP-5 | **The graphics chip's name, read on the page (CT-4).** The game reads the renderer's name once at launch for its quality setting and turns it into one of five classes that is sent with the frame counts; the name is not sent or stored. Whether reading it is "access" to information on the device under 5(3) and PECR rule 6, and whether the statistics exception (UK-2) covers it without a notice and an objection route, is a reading we have not settled. Neither law applies to us today (EU-1, UK-1). The fallback if the owner wants no question is to send no chip class. | CT-4 | unclear (lawyer list 3) | UK-2 and EP-2 above; no new source read | 2026-12-19 |

---

## United States

| Id | What the law asks | Inventory rows | Do we meet it | Source | Read |
|---|---|---|---|---|---|
| US-1 | **COPPA (16 CFR 312).** A "child" is under 13. Personal information includes online contact information, a persistent identifier that can recognise a user over time, a screen name that works as contact information, photos, voice, geolocation. "Collects" includes **enabling a child to make personal information publicly available in identifiable form** unless reasonable measures delete all or virtually all of it first; "disclose" includes putting such information on a message board or chat. The rule binds an operator of a child-directed service, or a general-audience one that has **actual knowledge** it collects from a child. A site is not child-directed just because children visit. A mixed-audience site must age-screen neutrally (no default to 13+, free month and year entry). Before collecting from a child: verifiable parental consent (312.5). The 2025 amendments (90 FR 16918, 22 Apr 2025; in force 23 Jun 2025; compliance by **22 Apr 2026**) add a written information-security programme and a published data-retention policy. An FTC policy statement of 25 Feb 2026 relaxes enforcement for data collected only to determine age, on conditions. A foreign site is not outside it (FTC FAQ B.7). **Facts that matter:** a game draws minors; the demo has no age gate; IN-1, CT-3, IN-4 take free text from anyone, and IN-1 and IN-4 end up in a **public** issue; the staging server's age gate is neutral (date of birth, SV-5) but is not live; the dev area is for GitHub and Google users (GitHub's terms need 13+). | IN-1, IN-4, CT-3, CT-2, HS-2, SV-5, SV-14, DV-8, DV-10 | **no / unclear.** Whether the game is "child-directed" is a judgement we have not made (lawyer list 4). The demo has no age screen. No written retention policy or security programme exists yet (the inventory is the start; the keeper's retention check is the rule from now). | https://www.ecfr.gov/api/renderer/v1/content/enhanced/current/title-16?part=312&section=312.2 ; https://www.govinfo.gov/content/pkg/FR-2025-04-22/html/2025-05904.htm ; https://www.ftc.gov/business-guidance/resources/complying-coppa-frequently-asked-questions ; https://www.ftc.gov/news-events/news/press-releases/2026/02/ftc-issues-coppa-policy-statement-incentivize-use-age-verification-technologies-protect-children . `312.8` and `312.10` operative text `(unchecked)`. | 2026-11-29 |
| US-2 | **CCPA / CPRA.** Applies to a for-profit business "doing business in California" that has **at least one** of: annual revenue over USD 26,625,000 (the amount since 1 Jan 2025; adjusted every odd year, so re-check in 2027); 100,000 or more California consumers or households; 50% of revenue from selling or sharing personal information. We have no revenue, no sale and no sharing for advertising. **Does not apply.** Re-check the day an advert, a paid tier or a data sale is proposed. | all | n/a (does not apply) | https://cppa.ca.gov/regulations/cpi_adjustment.html (posted 17 Dec 2024); https://oag.ca.gov/privacy/ccpa (updated 28 Aug 2026). The statute PDF was unreadable, so the thresholds rest on these two pages only. | 2026-11-29 |
| US-3 | **CalOPPA (Bus. & Prof. Code 22575).** A **commercial** site that collects personal information from California residents must post a policy naming the categories collected and the categories of third parties it is shared with, how a reader is told of changes, an effective date, how it responds to Do-Not-Track, and whether other parties collect across sites. Breach counts only after 30 days' notice. A free hobby game may not be "commercial": unclear (lawyer list 9). `/privacy/` carries the items at no cost. | HS-2, all | unclear; the page will carry the items | https://oag.ca.gov/sites/all/files/agweb/pdfs/cybersecurity/making_your_privacy_practices_public.pdf (AG guide, May 2014) | 2026-11-29 |
| US-4 | **Other US state laws and the FTC Act** (Virginia, Colorado and the rest; the FTC's unfair or deceptive practices power). `(unchecked)`: not read. Most state laws share CCPA-like size thresholds; the FTC Act reaches a statement on a page that the code does not follow (gap F1). | IN-1 | unclear | none read | n/a |

---

## Platform rules (not law, but they close the door if broken)

| Id | What is asked | Inventory rows | Do we meet it | Source | Read |
|---|---|---|---|---|---|
| PL-1 | **Google.** A public app must publish a privacy policy and list its URL in the OAuth client settings; a production app needs a public home page with links to its terms and its privacy policy. Google keeps an app in "Testing" until this is done. | DV-6 | **no today.** `/privacy/` and `/terms/` are not live. This is the blocker the policy pages exist to lift. | https://developers.google.com/terms/api-services-user-data-policy (last updated 15 Feb 2024); https://developers.google.com/identity/protocols/oauth2/policies (last modified 5 Aug 2026) | 2026-11-29 |
| PL-2 | **Google, children.** "If your application is directed primarily at children, it should not use Google Sign-In." Follows US-1's child-directed question. | DV-6 | unclear | same page | 2026-11-29 |
| PL-3 | **GitHub.** Users must be 13 or older (Terms, effective 27 Apr 2026). The Acceptable Use Policy (s.8): use collected personal information only for the purpose the user authorised, keep it secure, honour removal requests. No GitHub rule was found that an OAuth app needs its own privacy policy. | DV-6, DV-1 | yes (we store the name, avatar and numeric subject only; DV-1) | GitHub Terms of Service (effective 27 Apr 2026); GitHub Acceptable Use Policies | 2026-11-29 |

---

## Special case: player text shown to other people (DV-10, IN-1, IN-4)

A developer's feed that shows what a player typed is **publication of personal data** to a new audience. The player wrote it for the game's makers, and perhaps typed a name, an address or a child's details.

| Law line | What it asks here | Where it is answered |
|---|---|---|
| IL-4, IL-5 | Use only for the purpose it was sent for; correct or delete when asked. | [STRIP_RULE.md](STRIP_RULE.md): text only, personal data stripped, never the reporter, the same life as the source, and a way to remove one entry on request. |
| EU-3 | If the GDPR applies, erasure on request. | Same rule: R-numbers there. |
| US-1 | "Enabling a child to make personal information publicly available" counts as collecting from a child unless virtually all of it is deleted first. | Same rule, and the gate: **no feed code is built until the strip rule is implemented and tested** (inventory row DV-10). |

IN-1 itself is public GitHub issue text today (gap F1): the strip rule cannot make that private.

---

## Gaps found (code against law)

Sent to the manager as `PRIVACY FINDINGS` ([PRIVACY_FINDINGS.md](PRIVACY_FINDINGS.md)). Size is the keeper's estimate of the work to close it.

| Id | Gap | Rows | Law lines | Size |
|---|---|---|---|---|
| F1 | The feedback panel says nothing about the sender is kept, but the message becomes a permanent **public** GitHub issue. | IN-1 | IL-3, US-4 | small (a sentence in the panel; already a fix task) |
| F2 | Reports (free text) have no expiry; the list is capped at 50 per record. | CT-3 | IL-4, US-1 (retention policy) | small |
| F3 | After an account is erased, the action log and gold ledger stay under its id without the character's name; a backup made before holds the name for up to 14 days. **Closed in code** 2026-12-27 (migration 0008); it holds on a server from the deploy that runs it. | SV-1, SV-7, SV-11 | IL-5, EU-3 | medium (ruled: pseudonymise) |
| F4 | Deleting a dev account deleted only the session used; the others lived on until they expired. **Closed** in #1007 (head 7bb0e626): every session of the account is deleted. | DV-2, DV-9 | IL-5 | small |
| F5 | The staging nginx log retention is the host's default, not set in the repository; Vercel's Hobby plan keeps runtime logs for 1 hour and the analytics reporting window for 1 month (plan on record 31.10; the owner confirms). | SV-12, HS-1, HS-2 | IL-3, US-1 | small |
| F6 | The team's block in #997 outlives the account. **Read against the merged code:** it keeps only `dev:blockedident:<provider>:<subject>` = `1`; the person cannot have it removed by deleting. The purpose (stop a return) is stated on the page. | DV-8 | IL-5 | closed (read); how long a block lasts is the owner's |
| F7 | No written security procedure, database definition or incident log, which the Data Security Regulations ask of every database that is not individual-managed. | DV, CT-3, SV rows | IL-6, US-1 (security programme) | medium (documents, not code) |

---

## Lawyer list

At most ten, one line each. These need a real lawyer; the keeper does not decide them.

1. Is our Redis or the staging database a "database managed by an individual" under the Data Security Regulations (owner plus two users, under 10,000 people), or at basic level (IL-6)?
2. Once the game server opens to players, does the GDPR (Art. 3(2)) apply, and do we then need an EU and UK representative (EU-1, EU-3)?
3. Do Vercel Web Analytics (EP-2) and the game's read of the graphics chip's name for a coarse class (EP-5) need consent, or the statistics exception with a notice and an objection route, in the EU and the UK?
4. Is the game "child-directed" or "mixed audience" for COPPA, and what must the demo (no age gate) do about free text from children (US-1)?
5. Is a sign-in link e-mail a "commercial message" under s.30A of the Communications Law (IL-11)?
6. After an account is erased its action log and ledger stay under the account's number, without the name (F3): is that enough, or must the rows go too (EU-3, IL-5)?
7. The controller's identity, the postal contact and the governing law for `/terms/`: the owner as an individual, or a company (IL-3, EU-2)?
8. The site is on Hobby, and Vercel's DPA names only Enterprise and Pro: does anything cover the transfer of visitors' data to Vercel (EU-6)? Which region is Upstash in, and what transfer rules follow?
9. Does CalOPPA reach a free hobby game that has no revenue (US-3)?
10. What does the UK Children's code require of a game that children play (UK-3), and does the Israeli extended notice for EEA-origin data (IL-9) bind us at the cutover?
