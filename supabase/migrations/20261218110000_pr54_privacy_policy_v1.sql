-- Publish the owner-approved Privacy Policy v1.0 and require versioned acknowledgement.
begin;

update public.aluna_legal_documents
set is_current = false
where slug = 'privacy-policy' and is_current;

insert into public.aluna_legal_documents(slug, version, body, published_at, is_current, required_from)
values ('privacy-policy', '1.0', $privacy_body$ALUNA GLOBAL NETWORK

Privacy Policy

Version 1.0

Publication date: 18 December 2026

Effective date: 18 December 2026

1. Controller and scope

Aluna B.V., Box C9870, Keurenplein 41, 1069 CD Amsterdam, the Netherlands. Registered with the Dutch Chamber of Commerce (KvK) under number 73556130. Website: https://aluna.org. Aluna B.V. (Aluna, we, us) is the controller for personal data processed for Aluna Global Network, including its website and mobile applications as available. Independent organisations may act as separate controllers for their own activities. Contact our privacy contact at privacy@aluna.org.

2. Eligibility and registration

The platform is intended exclusively for persons aged 18 or older. We require accurate registration information and date of birth to verify eligibility. Date of birth may also be used where relevant to organise or assess participation in Aluna projects, including project-related age or participant requirements. Users accept the Terms of Service and Community Guidelines and acknowledge this Privacy Policy before creating an account. Acknowledgement is not consent to data processing. We may restrict or close accounts of ineligible users.

3. Account and profile information

We process names, email address, authentication identifiers, date of birth, profile information, photographs, skills, contact details where supplied, account settings and connections. Date of birth is not displayed on public profiles. Gender information, where requested, includes a prefer-not-to-say option and is used for aggregate social impact measurement, not personalised advertising.

4. Content and participation

We process posts, comments, reactions, follows, messages, community memberships, organisation affiliations and claims, mission participation, applications, contributions, reports and related activity. Content visibility depends on the applicable audience settings. Public content may be accessible to people outside the platform; private or restricted content is not intended for public distribution.

5. Impact and location data

We process project and community information, reported impact, verification evidence (Proofs), documents, images and location information where necessary to substantiate results. Exact locations of individuals and vulnerable communities are protected and disclosed only where justified and authorised. Avoid submitting unnecessary personal or sensitive information in evidence.

6. Donations and financial data

We process campaign and donation identifiers, amounts, currency, fees, payment status, refund records and referral information to administer fundraising, prevent fraud and comply with financial obligations. Payment providers process payment credentials according to their own terms and privacy notices. We do not request that users submit full card details in platform content.

7. Technical and safety data

We may process IP addresses, device and browser information, session identifiers, security and diagnostic logs, legal document acknowledgements and acceptance records, reports, blocking and moderation records. We use these to operate, secure and troubleshoot the service and protect users.

8. Sources and purposes

Information comes from users, their interactions, authorised organisations, public organisation information where relevant, and service providers. We use it to deliver accounts and platform services, enable communications, administer campaigns, verify impact, protect safety, respond to requests, fulfil legal obligations and improve the platform. We do not use information for incompatible purposes without an appropriate legal basis.

9. Legal bases

Under the GDPR, necessary account, community and transaction processing may be based on performance of a contract or steps requested before contracting. Legal obligations may require financial records and responses to authorities. Legitimate interests may support security, fraud prevention, proportionate moderation, service improvement and impact verification, subject to necessity and balancing against individual rights. Consent is used where required, including optional processing that depends on consent. Consent can be withdrawn without affecting prior lawful processing.

10. Special categories of data

We do not request sensitive personal data unless necessary and supported by a valid legal basis and an applicable GDPR Article 9 condition. Users should not upload sensitive details about others without proper authority. Incidental sensitive content is subject to appropriate access restrictions and minimisation.

11. Cookies and similar technologies

At initial public launch, only essential cookies and comparable technologies are enabled by default, for example for authentication, security and requested functionality. Non-essential tracking will require appropriate information and consent where legally required. Users may manage optional preferences when such technologies are introduced.

12. Recipients and service providers

Access is limited to authorised personnel, relevant campaign or organisation participants according to their role, and service providers needed for hosting, database and authentication, payments and email. Our intended providers include Vercel, Supabase, Stripe and Zoho Mail. Providers may act as processors or independent controllers depending on their services. We may disclose data to competent authorities or professional advisers where lawfully necessary.

13. International transfers

As an international platform, data may be processed outside the European Economic Area. Where GDPR transfer rules apply, we use an applicable adequacy decision or appropriate safeguards such as standard contractual clauses and supplementary measures where required. Users may contact us for information about applicable safeguards. Local privacy laws apply in addition to the GDPR baseline where required.

14. Commercial activities

At initial public launch Aluna does not sell personal data or use personalised advertising. Aluna may develop advertising, sponsorship, commercial partnerships, premium services, anonymised data products, aggregated statistics and research services. Any future commercial disclosure of identifiable personal data requires a separate legal and privacy assessment, prior transparency and freely given, specific and informed consent. Acceptance of updated legal documents is not consent to such disclosure. Refusal or withdrawal of consent must not improperly disadvantage users. Paid content will be identifiable.

15. Anonymised impact information

We may retain and commercialise genuinely anonymised statistics and impact reports, provided individuals cannot reasonably be identified. Pseudonymised information remains personal data. We protect small groups, precise locations and vulnerable communities against re-identification.

16. Retention

We retain personal data only as long as needed for its stated purposes, legal obligations, security or justified legal claims. Account and participation data are generally retained while needed for the service; financial records are retained for applicable statutory periods (generally seven years for basic Dutch tax records where applicable). Security, support, application, moderation, verification and acceptance records are subject to purpose-specific retention and periodic review. Backups expire under controlled retention arrangements. Genuinely anonymised impact data may be retained indefinitely.

17. Account deletion

Users may request permanent account deletion through the application or contact privacy@aluna.org. We delete or anonymise information no longer required, subject to lawful retention for financial obligations, disputes, safety and other necessary purposes. Historical impact records may remain in genuinely anonymised form where feasible. Restricted retained records are not treated as anonymous merely because direct identifiers have been removed.

18. Security

We apply appropriate technical and organisational safeguards, including access controls, restricted evidence access, authentication and security monitoring. No service is completely risk-free. We investigate incidents and notify competent authorities and affected persons where legally required.

19. Moderation and automated tools

We may use automated tools, including future AI-assisted systems, to detect spam, fraud and harmful content with appropriate safeguards and human review. Users may challenge applicable moderation decisions. Where GDPR restrictions on solely automated decisions apply, we comply with them and provide required safeguards.

20. Your privacy rights

Subject to applicable conditions, you may request access, correction, erasure, restriction, portability and object to processing based on legitimate interests. You may withdraw consent at any time and object to direct marketing. Contact privacy@aluna.org or use available account privacy controls. We may verify identity proportionately and respond within applicable statutory deadlines, normally one month under the GDPR, subject to lawful extension.

21. Complaints and contact

Contact privacy@aluna.org for privacy requests or concerns. You may also lodge a complaint with the Dutch Data Protection Authority (Autoriteit Persoonsgegevens, https://autoriteitpersoonsgegevens.nl) or another competent supervisory authority. Our privacy contact is not designated as a statutory Data Protection Officer unless such an appointment is made and communicated.

22. Changes and versions

We may revise this policy in response to legal, commercial, operational, safety or technical developments. Each published version has a version number, publication date and effective date. We notify users of material changes as required and request renewed acknowledgement or separate consent where necessary. Historical versions are retained internally and provided where required. Changes do not unlawfully restrict existing statutory or contractual rights.
$privacy_body$, '2026-12-18T00:00:00Z', true, null);

create or replace function public.aluna_has_pending_legal_acceptance()
returns boolean language sql stable security definer set search_path = '' as $$
  select
    exists (
      select 1 from public.aluna_legal_documents d
      where d.slug = 'privacy-policy' and d.is_current and d.published_at <= now()
        and not exists (
          select 1 from public.aluna_legal_acknowledgements a
          where a.user_id = auth.uid() and a.slug = d.slug and a.version = d.version
        )
    )
    or exists (
      select 1 from public.aluna_legal_documents d
      where d.slug in ('terms-of-service', 'community-guidelines')
        and d.is_current and d.required_from <= now()
        and not exists (
          select 1 from public.aluna_legal_acceptances a
          where a.user_id = auth.uid() and a.slug = d.slug and a.version = d.version
        )
    )
$$;
revoke all on function public.aluna_has_pending_legal_acceptance() from public, anon, authenticated;
grant execute on function public.aluna_has_pending_legal_acceptance() to authenticated;

commit;
