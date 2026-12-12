interface Props<T extends string> {
  tabs: readonly { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
  /** Names the tab list for screen readers. */
  label: string;
  /** Ids are `${idPrefix}-tab-${id}`; the panel the tabs control is `${idPrefix}-panel`. */
  idPrefix: string;
}

/** An underlined row of tabs. The panel under it carries `id={`${idPrefix}-panel`}` and `aria-labelledby={`${idPrefix}-tab-${value}`}`. */
export function TabBar<T extends string>({ tabs, value, onChange, label, idPrefix }: Props<T>) {
  return (
    <div role="tablist" aria-label={label} className="flex gap-1 border-b border-lira-border">
      {tabs.map(t => (
        <button key={t.id} type="button" role="tab" id={`${idPrefix}-tab-${t.id}`} aria-selected={value === t.id} aria-controls={`${idPrefix}-panel`} onClick={() => onChange(t.id)}
          className={`px-3 py-2 text-ui font-bold border-b-2 -mb-px ${value === t.id ? 'text-lira-blue border-lira-blue' : 'text-lira-muted border-transparent hover:text-lira-text'}`}>{t.label}</button>
      ))}
    </div>
  );
}
