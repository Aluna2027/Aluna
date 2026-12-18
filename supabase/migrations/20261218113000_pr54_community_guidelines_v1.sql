-- Publish the owner-approved Community Guidelines v1.0 with versioned acceptance.
begin;

update public.aluna_legal_documents
set is_current = false
where slug = 'community-guidelines' and is_current;

insert into public.aluna_legal_documents(slug, version, body, published_at, is_current, required_from)
values ('community-guidelines', '1.0', $guidelines_body$ALUNA GLOBAL NETWORK

Community Guidelines

Version 1.0

Publication date: 18 December 2026

Effective date: 18 December 2026

1. Purpose and scope

These Guidelines apply to all Aluna Global Network users, organisations and communities, including posts, comments, profiles, messages, campaigns, Proofs and other contributions. They support respectful participation, safety and trustworthy social impact. They form part of the Terms of Service.

2. Respect and freedom of expression

Respectful societal, religious and political discussion, disagreement and criticism of Aluna are welcome. Do not harass, intimidate, threaten or target people. Discrimination and hateful conduct against individuals or groups are prohibited.

3. Violence and exploitation

Do not publish unlawful threats, incitement to violence, terrorist recruitment, sexual exploitation or abuse, or content that facilitates harm. Content involving child sexual abuse or exploitation is prohibited regardless of the account holder’s age. Other unlawful content or unlawful activity is also prohibited, even where it is not specifically listed in these Guidelines. The platform is for adults aged 18 or older.

4. Fraud, impersonation and spam

Do not impersonate individuals or organisations, misrepresent authority, conduct scams, distribute malicious links, engage in harmful spam or manipulate engagement. Do not evade account restrictions or abuse reporting tools.

5. Privacy and vulnerable communities

Respect others’ privacy and safety. Do not expose private contact details, exact locations, confidential evidence or identifying information without necessary authority. Take particular care with vulnerable people and communities. Respect restricted audiences and do not redistribute private content without permission.

6. Intellectual property and responsibility

Only upload or share content for which you have the necessary rights, licences, permissions and consents. You remain responsible for your contributions and for respecting third-party copyright, trademarks, privacy and other rights. Aluna may remove infringing content without limiting its own legal obligations.

7. Fundraising and financial integrity

Campaigns must accurately describe objectives, beneficiaries, funding needs and intended use of proceeds. Misleading claims, fraudulent campaigns, diversion of funds and fabricated endorsements are prohibited. Follow the uniform fundraising rules in the Terms of Service, including transparent reporting of reduced scope, overfunding and project expansion.

8. Impact and Proofs

Do not fabricate, alter or misrepresent evidence, SDG results, contributions or verification records. Report accurate results and correct errors. Paid promotion, partnerships or donations must not influence the independence of Aluna’s impact verification framework.

9. Reporting content and users

Use Report post, Report member (Report User) or Report comment in the applicable menu on posts, profiles of other users or comments, as applicable. Provide accurate information and enough detail to identify the concern. Safety concerns may also be sent to safety@aluna.org; privacy concerns to privacy@aluna.org. Reports of illegal content should identify the content and explain the legal concern. Do not knowingly submit false reports.

10. Blocking and unblocking

Users may block other users through applicable post and profile menus. Blocked users can be managed and unblocked through Profile > Account Settings > Blocked Users. Blocking is managed centrally across supported devices, subject to the applicable service functionality and legitimate safety or legal requirements.

11. Moderation and enforcement

Aluna may review reports and take proportionate action, including removing content, restricting visibility, issuing warnings, restricting features or temporarily or permanently suspending accounts. Serious violations may require immediate action without prior warning. Aluna provides reasons and review options where required, subject to lawful exceptions.

12. Appeals and human review

Users may challenge applicable moderation decisions free of charge by contacting safety@aluna.org, identifying the decision and explaining their objection. Human review is available. Additional electronic complaint or dispute-resolution mechanisms will be provided where required by applicable law. Aluna will not penalise users merely for making a good-faith appeal.

13. Automated moderation

Aluna may use automated systems, including AI-assisted tools, to detect fraud, spam and harmful content, with appropriate privacy safeguards and human oversight. Users may challenge applicable decisions through the review process.

14. Cooperation and legal obligations

Aluna may preserve necessary evidence, cooperate with competent authorities and take action required by applicable laws. Users remain responsible for their own actions; Aluna remains responsible for its own obligations.

15. Updates and contact

Aluna may update these Guidelines as legal, operational, commercial, technical or safety needs evolve. Material changes are communicated and renewed acceptance requested where necessary. Versions and effective dates are recorded; historical versions are retained internally. Changes do not unlawfully restrict statutory or contractual rights. For safety enquiries contact safety@aluna.org; for support contact support@aluna.org. Aluna B.V., Box C9870, Keurenplein 41, 1069 CD Amsterdam, the Netherlands. Registered with the Dutch Chamber of Commerce (KvK) under number 73556130. Website: https://aluna.org.
$guidelines_body$, '2026-12-18T00:00:00Z', true, '2026-12-18T00:00:00Z');

commit;
