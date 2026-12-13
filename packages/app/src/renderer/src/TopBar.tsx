import { FilmButton } from './FilmButton';

/** The sections of the app. Queue and Music do not exist yet; their tabs say what is coming. */
const TABS = ['Write', 'Library', 'Queue', 'Music'] as const;

/** A section that can be opened. */
export type Section = 'Write' | 'Library';

/**
 * Whether a tab's section exists yet.
 * @param tab The tab.
 */
const isOpenable = (tab: string): tab is Section => tab === 'Write' || tab === 'Library';

/**
 * Practice mode band: shown above everything, in a style used nowhere else, so sample clips can never be mistaken for
 * the user's film (doc/readme/ux.md, principle 4).
 */
export function PracticeBand() {
  return (
    <div className="practice-band" role="status">
      PRACTICE MODE · everything you make now is a sample clip, not your film
    </div>
  );
}

/**
 * The top bar: brand, project name, section tabs, and making the film.
 * @param props.projectName Name of the open project.
 * @param props.section The section shown.
 * @param props.onSection Opens a section.
 */
export function TopBar({
  projectName,
  section,
  onSection,
}: {
  projectName: string;
  section: Section;
  onSection(section: Section): void;
}) {
  return (
    <header className="topbar">
      <div className="brand">
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M4 7h16M4 12h16M4 17h16" />
          <path d="M8 4v6M13 9v6M17 14v6" stroke="#e0a030" />
        </svg>
        <span>Tapestry Studio</span>
      </div>
      <div className="project" aria-label="Project">
        {projectName}
      </div>
      <nav className="tabs" aria-label="Sections">
        {TABS.map((tab) =>
          isOpenable(tab) ? (
            <button
              key={tab}
              type="button"
              className={`tab${tab === section ? ' on' : ''}`}
              aria-current={tab === section ? 'page' : undefined}
              onClick={() => onSection(tab)}
            >
              {tab}
            </button>
          ) : (
            <span key={tab} className="tab disabled" aria-disabled="true" title="Coming soon">
              {tab}
            </span>
          ),
        )}
      </nav>
      <span className="grow" />
      <FilmButton />
    </header>
  );
}
