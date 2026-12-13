import type { StudioState } from '@tapestry/service';
import { useEffect, useState } from 'react';
import { LibrarySection } from './library/LibrarySection';
import { PracticeBand, TopBar } from './TopBar';
import type { Section } from './TopBar';
import { WriteSection } from './write/WriteSection';
import { useStudio } from './write/useStudio';

/** Root component: loads the open project, then shows the shell with its sections. */
export function App() {
  const [state, setState] = useState<StudioState | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    window.tapestry.getState().then(setState, (cause: Error) => setProblem(cause.message));
  }, []);

  if (state) return <Shell initial={state} />;
  return (
    <div className="app">
      <TopBar projectName="" section="Write" onSection={() => undefined} />
      <main className="main">
        {problem ? (
          <div className="notice">Could not open the project: {problem}</div>
        ) : (
          <p className="muted">Opening your project…</p>
        )}
      </main>
    </div>
  );
}

/**
 * The open project: the top bar and the sections, which share one project state. Sections stay mounted while hidden,
 * so the script keeps its cursor, undo history and scroll position when the person looks at the Library and back.
 * @param props.initial State loaded when the app started.
 */
function Shell({ initial }: { initial: StudioState }) {
  const studio = useStudio(initial);
  const [section, setSection] = useState<Section>('Write');
  const [showScene, setShowScene] = useState<{ number: number; at: number } | undefined>();
  return (
    <div className="app">
      {initial.practice && <PracticeBand />}
      <TopBar projectName={initial.projectName} section={section} onSection={setSection} />
      <div className="section" hidden={section !== 'Write'}>
        <WriteSection initial={initial} studio={studio} showScene={showScene} />
      </div>
      <div className="section" hidden={section !== 'Library'}>
        <LibrarySection
          studio={studio}
          onShowScene={(number) => {
            setSection('Write');
            setShowScene({ number, at: Date.now() });
          }}
        />
      </div>
    </div>
  );
}
