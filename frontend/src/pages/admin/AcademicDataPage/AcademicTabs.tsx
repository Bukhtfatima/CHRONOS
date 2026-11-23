import { useRef, type KeyboardEvent } from 'react';
import { useResourceList } from '@/hooks/useAcademicData';
import { cn } from '@/utils/cn';
import {
  COUNT_PARAMS,
  TAB_PANEL_ID,
  nextTabIndex,
  tabElementId,
  type TabId,
} from './academicUtils';
import { TABS, type TabMeta } from './tabs';

export interface AcademicTabsProps {
  active: TabId;
  onChange: (tab: TabId) => void;
}

/**
 * Tab strip with record counts (.tabs in the design). ARIA tabs pattern: only the active tab
 * is in the Tab order; Left / Right / Home / End move to and open another tab.
 */
export function AcademicTabs({ active, onChange }: AcademicTabsProps) {
  const refs = useRef(new Map<TabId, HTMLButtonElement>());

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    // Leave browser and screen-reader shortcuts (Alt+Left = Back, Ctrl+Home, …) alone.
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const current = TABS.findIndex((tab) => tab.id === active);
    const next = nextTabIndex(current, event.key, TABS.length);
    if (next === null) return;
    const tab = TABS[next];
    if (!tab) return;
    event.preventDefault();
    onChange(tab.id);
    refs.current.get(tab.id)?.focus();
  }

  return (
    <div
      className="academic-tabs"
      role="tablist"
      aria-label="Academic data"
      onKeyDown={handleKeyDown}
    >
      {TABS.map((tab) => (
        <TabButton
          key={tab.id}
          tab={tab}
          selected={tab.id === active}
          onSelect={() => onChange(tab.id)}
          buttonRef={(element) => {
            if (element) refs.current.set(tab.id, element);
            else refs.current.delete(tab.id);
          }}
        />
      ))}
    </div>
  );
}

interface TabButtonProps {
  tab: TabMeta;
  selected: boolean;
  onSelect: () => void;
  buttonRef: (element: HTMLButtonElement | null) => void;
}

function TabButton({ tab, selected, onSelect, buttonRef }: TabButtonProps) {
  // Only the total is needed (page_size 1); refreshed when the resource changes.
  const count = useResourceList(tab.id, COUNT_PARAMS);
  const total = count.data?.total;
  return (
    <button
      ref={buttonRef}
      type="button"
      role="tab"
      id={tabElementId(tab.id)}
      aria-selected={selected}
      aria-controls={TAB_PANEL_ID}
      tabIndex={selected ? 0 : -1}
      className={cn('academic-tabs__tab', selected && 'academic-tabs__tab--active')}
      onClick={onSelect}
    >
      {tab.label}{' '}
      <span className="academic-tabs__count">
        {total === undefined ? (
          <>
            <span aria-hidden="true">–</span>
            <span className="sr-only">{count.isError ? 'count unavailable' : 'loading'}</span>
          </>
        ) : (
          total
        )}
      </span>
    </button>
  );
}
