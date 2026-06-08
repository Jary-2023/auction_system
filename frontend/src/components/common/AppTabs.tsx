interface TabItem<T extends string> {
  label: string;
  value: T;
}

interface AppTabsProps<T extends string> {
  tabs: TabItem<T>[];
  active: T;
  onChange: (value: T) => void;
}

export function AppTabs<T extends string>({ tabs, active, onChange }: AppTabsProps<T>) {
  return (
    <div className="inline-flex rounded-button bg-bg-card-soft p-1 surface-border">
      {tabs.map((tab) => (
        <button
          key={tab.value}
          onClick={() => onChange(tab.value)}
          className={`rounded-[10px] px-4 py-2 text-sm transition ${
            active === tab.value ? 'bg-primary text-white shadow-glow' : 'text-text-sub hover:text-text-main'
          }`}
          type="button"
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
