import * as React from "react";
import { createRoot } from "react-dom/client";
import { CarFront, Folder, LayoutGrid, Scissors, Sparkles } from "lucide-react";
import { ExpandableTabs, type TabItem } from "@/components/ui/expandable-tabs";

const categoriesWithIcons = new Map([
  ["Маникюр", Sparkles],
  ["Студия красоты", Scissors],
  ["Автомойка", CarFront],
]);
const projects = Array.from(document.querySelectorAll<HTMLElement>(".project-grid .project"));
const categories = [...new Set(projects.flatMap(project => project.dataset.category || []))];
const status = document.querySelector<HTMLElement>("#filter-status");
const container = document.querySelector<HTMLElement>("#project-filters");

const tabs: TabItem[] = [
  { title: "Все работы", icon: LayoutGrid },
  { type: "separator" },
  ...categories.map(title => ({ title, icon: categoriesWithIcons.get(title) ?? Folder })),
];

function ProjectFilters() {
  const [selected, setSelected] = React.useState(0);

  const select = React.useCallback((index: number | null) => {
    const category = index ? tabs[index]?.title : undefined;
    let visibleCount = 0;

    for (const project of projects) {
      project.hidden = Boolean(category) && project.dataset.category !== category;
      if (!project.hidden) visibleCount++;
    }

    setSelected(index ?? 0);
    if (status) status.textContent = `Показано работ: ${visibleCount} из ${projects.length}.`;
  }, []);

  React.useEffect(() => {
    const links = Array.from(document.querySelectorAll('a[href="#projects"]'));
    const showAll = (event: Event) => {
      const { button, ctrlKey, metaKey, shiftKey, altKey } = event as MouseEvent;
      if (button === 0 && !ctrlKey && !metaKey && !shiftKey && !altKey) select(0);
    };

    for (const link of links) link.addEventListener("click", showAll);
    return () => {
      for (const link of links) link.removeEventListener("click", showAll);
    };
  }, [select]);

  return (
    <ExpandableTabs
      tabs={tabs}
      label="Фильтр работ"
      selectedIndex={selected}
      collapseOnOutside={false}
      onChange={select}
    />
  );
}

if (container && categories.length > 0) createRoot(container).render(<ProjectFilters />);
