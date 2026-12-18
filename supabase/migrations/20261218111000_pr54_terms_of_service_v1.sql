-- Publish the owner-approved Terms of Service v1.0 with versioned acceptance.
begin;

update public.aluna_legal_documents
set is_current = false
where slug = 'terms-of-service' and is_current;

insert into public.aluna_legal_documents(slug, version, body, published_at, is_current, required_from)
values ('terms-of-service', '1.0', $terms_body$ALUNA GLOBAL NETWORK

Terms of Service

Version 1.0

Publication date: 18 December 2026

Effective date: 18 December 2026

1. About Aluna and these terms

Aluna B.V., Box C9870, Keurenplein 41, 1069 CD Amsterdam, the Netherlands. Registered with the Dutch Chamber of Commerce (KvK) under number 73556130. Website: https://aluna.org. These Terms govern use of Aluna Global Network and its available web and mobile services. By accepting them, you agree to comply with these Terms and the Community Guidelines. The Privacy Policy describes personal data processing and is acknowledged separately.

2. Eligibility and accounts

You must be at least 18 years old and provide accurate registration and date-of-birth information. You are responsible for your credentials, account activity and information you submit. Do not impersonate others or misrepresent authority to act for an organisation. Notify support@aluna.org of suspected unauthorised access.

3. Platform purpose

Aluna supports community-owned digital infrastructure, sustainable development, SDG missions, fundraising and measurable social impact. Availability of features, projects and countries may vary. The platform does not guarantee any specific project result, funding level, service quality or social impact.

4. User content and rights

You retain intellectual property rights in content you own. You grant Aluna a non-exclusive, worldwide, royalty-free licence to host, reproduce, process, display and distribute content to the extent necessary to operate the service, subject to audience and privacy settings. Aluna may use public campaign content for promotion, marketing and impact reporting where the necessary rights and privacy grounds exist. This licence does not authorise unrelated use of private content.

5. Third-party rights and user responsibility

You may upload or share only content for which you have the necessary rights, licences, permissions and consents. You are responsible for your content and for respecting copyright, trademarks, privacy and other third-party rights. Aluna may restrict or remove infringing material. Nothing excludes Aluna’s own statutory obligations.

6. Platform intellectual property

The Aluna software, brand, logos, designs and technology are owned by or licensed to Aluna, subject to third-party rights. These Terms do not transfer ownership or grant rights beyond those needed for authorised use of the platform.

7. Community conduct and moderation

You must follow the Community Guidelines. Aluna may remove or restrict content, issue warnings, suspend or terminate accounts for justified reasons, and act immediately in serious cases. Applicable reasons and review options will be communicated as required. Users may report content and accounts, block users and challenge applicable moderation decisions without charge; human review is available.

8. Fundraising eligibility

Individuals, organisations, communities and Aluna may initiate campaigns, subject to identification, eligibility, verification, payment provider and legal requirements. Organisers are responsible for truthful campaign descriptions, necessary local permissions, project delivery and lawful use of funds. Aluna remains responsible for its own obligations.

9. Nature of donations

Contributions are donations, not investments, loans, equity or entitlements to interest, dividends or other financial return. A donation does not guarantee a project outcome. Campaign purposes, legal recipient, designated beneficiary and settlement arrangements must be disclosed before payment.

10. Uniform fees

The same fee policy applies to internal and external campaigns: a Platform Fee of 5% of successfully collected funds and a Payment Processing Fee of 3% plus 0.30 in the campaign currency per successful transaction (for example EUR 0.30 or USD 0.30), exclusive of applicable VAT. The processing fee includes Stripe transaction costs. Total fees including applicable taxes and net campaign proceeds are disclosed before payment. Currency-specific rounding and payment limitations apply.

11. Financial sustainability and fee adjustments

The Platform Fee supports maintenance, operation, security and development of Aluna. For own campaigns it is allocated internally; for external campaigns it is a service fee. Aluna initially bears differences between actual payment processing costs and the fixed processing fee. Surplus may support platform maintenance. If actual processing costs exceed the fee, Aluna may increase it to reflect actual costs. Aluna may revise other fees in future subject to applicable law and contractual rights, with advance notice and no retroactive application to completed transactions.

12. Payment and settlement

Payments are processed through authorised payment providers, including Stripe where available. Aluna B.V. is the legal recipient for its own campaigns and manages their funds. Independent campaigns use designated regulated payment arrangements; the legal recipient and beneficiary are identified for each campaign before payment. Net funds are intended to become available after the crowdfunding period, subject to applicable law, verification and provider settlement limitations. Aluna does not represent that funds are held in escrow.

13. Flexible funding and underfunding

Campaigns do not automatically fail if the funding goal is not reached. Net proceeds may be retained and used to implement the disclosed project on a reduced scale if feasible. Material changes to project scope must be communicated transparently. Reaching the funding goal does not automatically close a campaign.

14. Overfunding and project expansion

For internal and external campaigns alike, additional net proceeds above the funding goal may be retained to scale the original project or finance new projects aligned with its disclosed social impact objectives. This possible allocation must be disclosed before donation. Organisers must transparently account for the use of additional funds.

15. Refunds

If the project cannot reasonably be implemented even on a reduced scale, donations will be repaid. The standard policy deducts the applicable Platform Fee and Payment Processing Fee, including applicable taxes where lawful. Deductions are permitted only to the extent allowed by law and disclosed terms. Mandatory refund rights, unauthorised payments, fraud, processing errors and circumstances requiring full repayment take precedence. Refunds and disputes are handled through applicable payment arrangements.

16. Financial integrity

Organisers must maintain accurate campaign information, financial reporting and evidence of results. Fraud, diversion of funds, false claims and manipulation of impact are prohibited. Aluna may investigate, restrict campaigns and seek lawful recovery or compensation for damage caused by unlawful conduct.

17. Advertising and commercial partnerships

Aluna may introduce advertising, sponsored content, promotional services, premium features, partnerships and other revenue models to sustain the platform. Paid content must be identifiable. Commercial arrangements do not compromise independent impact verification. At initial public launch Aluna does not sell personal data or use personalised advertising. Future commercial disclosure of identifiable personal data requires separate assessment, transparency and freely given specific informed consent, as described in the Privacy Policy.

18. Third-party services

Third-party services may be governed by their own terms. Aluna is not automatically liable for independent providers, external websites or third-party acts, without limiting its own legal and contractual obligations.

19. Availability and force majeure

Aluna aims to provide reliable services but does not guarantee uninterrupted or error-free operation. Aluna may temporarily suspend or restrict services in the event of force majeure, including natural disasters, war, infrastructure disruptions and other circumstances beyond its reasonable control. Measures must be proportionate and subject to applicable law.

20. Liability

To the extent permitted by applicable law, Aluna is not responsible for losses attributable solely to independent user or organiser conduct or circumstances beyond its reasonable control. Nothing excludes or limits liability where exclusion or limitation is prohibited, including mandatory consumer protections and liability that cannot lawfully be restricted. Information on the platform is not personal financial, legal, medical or other professional advice.

21. Changes and termination of services

Aluna may add, change, restrict or discontinue features. It may terminate, suspend or restrict services to individual users or in specific countries or regions for justified legal, safety-related, commercial or operational reasons, subject to applicable law, contractual obligations and mandatory protections. Users retain applicable privacy rights and account deletion options.

22. International compliance

Aluna aims for worldwide availability subject to local laws, sanctions, payment availability, technical and commercial feasibility and safety. Aluna may require identification and verification, restrict activities or report suspicious financial activity where permitted or required. Organisers are responsible for local permits and their own taxes; Aluna remains responsible for its own tax and reporting duties. Aluna may establish regional partnerships, subsidiaries and licensing structures.

23. Governing law and disputes

Dutch law applies in principle without depriving users of mandatory protections applicable in their country. Aluna seeks amicable resolution through legal@aluna.org. Disputes may be brought before competent Dutch courts or another court where mandatory law grants jurisdiction. Statutory remedies remain available.

24. Amendments and acceptance

Aluna may revise these Terms, the Privacy Policy and Community Guidelines for legal, commercial, technical, operational or safety reasons. Versions have publication and effective dates. Material changes are notified in advance where required; renewed acceptance is requested where necessary. Historical versions are retained internally and supplied where required. Changes do not unlawfully restrict existing statutory or contractual rights. English is the primary language, subject to mandatory local language and interpretation rights.

25. Contact

General enquiries: info@aluna.org. Support: support@aluna.org. Legal: legal@aluna.org. Privacy: privacy@aluna.org. Safety: safety@aluna.org. Aluna B.V., Box C9870, Keurenplein 41, 1069 CD Amsterdam, the Netherlands. Registered with the Dutch Chamber of Commerce (KvK) under number 73556130. Website: https://aluna.org.
$terms_body$, '2026-12-18T00:00:00Z', true, '2026-12-18T00:00:00Z');

commit;
