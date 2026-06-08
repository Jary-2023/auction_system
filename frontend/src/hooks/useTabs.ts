import { useState } from 'react';

export function useTabs<T extends string>(defaultValue: T) {
  const [activeTab, setActiveTab] = useState<T>(defaultValue);
  return { activeTab, setActiveTab };
}
