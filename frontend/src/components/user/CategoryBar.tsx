interface CategoryBarProps {
  active: string;
  categories: string[];
  onChange: (value: string) => void;
}

export function CategoryBar({ active, categories, onChange }: CategoryBarProps) {
  return (
    <div className="-mx-4 overflow-x-auto px-4">
      <div className="flex min-w-max gap-2">
        {categories.map((category) => (
          <button
            key={category}
            onClick={() => onChange(category)}
            className={`rounded-full px-4 py-2 text-sm transition ${active === category ? 'bg-primary text-white' : 'bg-bg-card-soft text-text-sub surface-border hover:text-text-main'}`}
            type="button"
          >
            {category}
          </button>
        ))}
      </div>
    </div>
  );
}
