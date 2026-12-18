'use client';

import { useState } from 'react';
import { privacyDashboardSections, privacyDashboardTypes, privacyTypeCategory } from '@/lib/privacy-dashboard';

export function PrivacyFilterScope({ category: initialCategory, type: initialType, className }: {
  category?: string;
  type?: string;
  className: string;
}) {
  const [category, setCategory] = useState(initialCategory ?? '');
  const [type, setType] = useState(initialType ?? '');
  return <>
    <label><span id="privacy-category-label">Category</span><select aria-labelledby="privacy-category-label" name="category" value={category} className={className} onChange={event => {
      const selected = event.target.value;
      setCategory(selected);
      if (selected && privacyTypeCategory(type) !== selected) setType('');
    }}>
      <option value="">All categories</option>
      {privacyDashboardSections.map(({ key, title }) => <option key={key} value={key}>{title}</option>)}
    </select></label>
    <label><span id="privacy-type-label">Request type</span><select aria-labelledby="privacy-type-label" name="type" value={type} className={className} onChange={event => {
      const selected = event.target.value;
      setType(selected);
      if (selected && category && privacyTypeCategory(selected) !== category) setCategory('');
    }}>
      <option value="">All request types</option>
      {privacyDashboardTypes.map(([key, title]) => <option key={key} value={key}>{title}</option>)}
    </select></label>
  </>;
}
