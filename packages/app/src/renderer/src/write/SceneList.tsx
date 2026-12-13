import type { SceneClip } from '@tapestry/service';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { mediaUrl } from '../../../shared/media-url';
import { ContextMenu } from '../ContextMenu';
import { DeleteX } from '../DeleteX';
import type { MenuItem } from '../ContextMenu';
import { footageSummary } from './footage';
import type { SceneFootage } from './footage';
import { filterGroups, groupScenes } from './scene-groups';
import type { IndexedScene, SceneGroup } from './scene-groups';
import type { ActItem, SceneItem } from './scenes';

/** Properties of {@link SceneList}. */
interface SceneListProps {
  scenes: readonly SceneItem[];
  /** Footage of each scene, in the same order as `scenes` (may be shorter while the text is being edited). */
  footage: readonly SceneFootage[];
  /** Index of the scene the cursor is in. */
  activeIndex: number;
  /** Acts that are folded away. */
  collapsedActs: readonly string[];
  /** Called when a scene is chosen; the editor then jumps to it. */
  onChoose(scene: SceneItem): void;
  /**
   * Called when an act heading is clicked to fold or unfold it.
   * @param act Name of the act.
   */
  onToggleAct(act: string): void;
  /**
   * Called to fold or unfold every act at once.
   * @param acts The acts that should end up folded (none to unfold everything).
   */
  onSetCollapsed(acts: string[]): void;
  /** Called to add a new act (with a first scene) at the end of the script. */
  onAddAct(): void;
  /** Called to add a new scene after the one being worked on. */
  onAddScene(): void;
  /** Act headings of the script, including acts that have no scene yet. */
  acts: readonly ActItem[];
  /**
   * Entries of the menu for a scene (right-click or "⋯").
   * @param entry The scene.
   */
  sceneMenu(entry: IndexedScene): MenuItem[];
  /**
   * Entries of the menu for an act heading.
   * @param group The act and its scenes.
   */
  actMenu(group: SceneGroup): MenuItem[];
}

/**
 * The small row of frames under a scene's title: one per planned shot, showing the video's first frame when it exists
 * and a dashed empty frame when it does not. Accepted shots carry a check; sample footage has an amber edge.
 * @param props.footage Footage of the scene.
 */
function Filmstrip({ footage }: { footage: SceneFootage }) {
  const frames = Array.from({ length: footage.shots }, (_, i) =>
    footage.clips.find((c) => c.shotNumber === i + 1),
  );
  return (
    <span className="strip" aria-hidden="true">
      {frames.map((clip: SceneClip | undefined, index) =>
        clip ? (
          <span className={`frame${clip.sample ? ' sample-edge' : ''}`} key={clip.shotId}>
            <video src={mediaUrl(clip.path, 2)} muted preload="metadata" tabIndex={-1} />
            {clip.accepted && (
              <span className="lock">
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M5 12l5 5 9-10" />
                </svg>
              </span>
            )}
          </span>
        ) : (
          <span className="frame empty" key={`empty-${index}`} />
        ),
      )}
    </span>
  );
}

/**
 * One scene as a button.
 * @param props.entry The scene and its position in the full list.
 */
function SceneButton({
  entry,
  footage,
  active,
  onChoose,
  onMenu,
  onDelete,
}: {
  entry: IndexedScene;
  footage: SceneFootage | undefined;
  active: boolean;
  onChoose(scene: SceneItem): void;
  onMenu(x: number, y: number): void;
  /** Asks to delete the scene (its text, with a confirmation). */
  onDelete(): void;
}) {
  const { item } = entry;
  const wrap = useRef<HTMLDivElement>(null);
  // Keep the scene being worked on in view, for example after a new act is added far down the list.
  useEffect(() => {
    if (active) wrap.current?.scrollIntoView?.({ block: 'nearest' });
  }, [active]);
  return (
    <div
      className="scene-wrap has-x"
      ref={wrap}
      onContextMenu={(event) => {
        event.preventDefault();
        onMenu(event.clientX, event.clientY);
      }}
    >
      <button
        type="button"
        className={`scene${active ? ' on' : ''}`}
        aria-current={active ? 'true' : undefined}
        onClick={() => onChoose(item)}
      >
        <span className="row">
          <span className="num">{item.number}</span>
          <span className="bold">{item.title}</span>
        </span>
        {footage && footage.shots > 0 && <Filmstrip footage={footage} />}
        <span className="small muted">{footageSummary(footage)}</span>
        {footage?.clips.some((clip) => clip.sample) && (
          <span className="chip amber sample-chip">Sample footage</span>
        )}
      </button>
      <MoreButton label={`Actions for scene ${item.number}`} onMenu={onMenu} />
      <DeleteX label={`Delete scene ${item.number}`} onDelete={onDelete} />
    </div>
  );
}

/**
 * The small "⋯" button that opens the same menu as a right-click.
 * @param props.label Accessible name.
 * @param props.onMenu Opens the menu at a screen position.
 */
function MoreButton({ label, onMenu }: { label: string; onMenu(x: number, y: number): void }) {
  return (
    <button
      type="button"
      className="more"
      aria-label={label}
      onClick={(event) => {
        const box = event.currentTarget.getBoundingClientRect();
        onMenu(box.left, box.bottom + 4);
      }}
    >
      ⋯
    </button>
  );
}

/**
 * The scenes of the screenplay, grouped under their acts, searchable, one button each. They follow the text: type a new
 * INT. or EXT. line and a scene appears; type a `# Act One` line and an act heading does.
 */
export function SceneList({
  scenes,
  footage,
  activeIndex,
  collapsedActs,
  onChoose,
  onToggleAct,
  onSetCollapsed,
  onAddAct,
  onAddScene,
  acts: actHeadings,
  sceneMenu,
  actMenu,
}: SceneListProps) {
  const acts = [...new Set(actHeadings.map((act) => act.name))];
  const allFolded = acts.length > 0 && acts.every((act) => collapsedActs.includes(act));
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<{
    x: number;
    y: number;
    label: string;
    items: MenuItem[];
  } | null>(null);
  const closeMenu = useCallback(() => setOpen(null), []);
  const searching = query.trim() !== '';
  const groups = useMemo(
    () => filterGroups(groupScenes(scenes, actHeadings), query),
    [scenes, actHeadings, query],
  );
  return (
    <aside className="side" aria-label="Scenes">
      <div className="row" style={{ padding: '4px 6px 0' }}>
        <span className="label grow">Scenes</span>
        <span className="tiny muted">{scenes.length}</span>
        {acts.length > 0 && (
          <button
            type="button"
            className="btn quiet sm"
            style={{ minHeight: 28, padding: '0 8px' }}
            onClick={() => onSetCollapsed(allFolded ? [] : acts)}
          >
            {allFolded ? 'Expand all' : 'Collapse all'}
          </button>
        )}
      </div>
      <div className="row" style={{ gap: 6, padding: '0 2px', marginTop: 6 }}>
        <button type="button" className="btn sm grow" aria-label="Add act" onClick={onAddAct}>
          + Act
        </button>
        <button type="button" className="btn sm grow" aria-label="Add scene" onClick={onAddScene}>
          + Scene
        </button>
      </div>
      <input
        type="search"
        className="field scene-search"
        placeholder="Search scenes or names"
        aria-label="Search scenes"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => event.key === 'Escape' && setQuery('')}
      />
      {groups.map((group) => {
        const folded = group.act !== undefined && !searching && collapsedActs.includes(group.act);
        const holdsActive = group.scenes.some((s) => s.index === activeIndex);
        return (
          <div
            className="act"
            key={`${group.actItem?.start ?? ''}-${group.scenes[0]?.index ?? ''}`}
          >
            {group.act !== undefined && (
              <div
                className="act-wrap"
                onContextMenu={(event) => {
                  event.preventDefault();
                  setOpen({
                    x: event.clientX,
                    y: event.clientY,
                    label: `Actions for ${group.act}`,
                    items: actMenu(group),
                  });
                }}
              >
                <button
                  type="button"
                  className="act-head"
                  aria-expanded={!folded}
                  onClick={() => onToggleAct(group.act as string)}
                >
                  <span className={`chevron${folded ? '' : ' open'}`} aria-hidden="true">
                    ›
                  </span>
                  <span className="grow">{group.act}</span>
                  {folded && holdsActive && (
                    <span className="dot teal" title="You are working here" />
                  )}
                  <span className="tiny muted">{group.scenes.length}</span>
                </button>
                <MoreButton
                  label={`Actions for ${group.act}`}
                  onMenu={(x, y) =>
                    setOpen({ x, y, label: `Actions for ${group.act}`, items: actMenu(group) })
                  }
                />
              </div>
            )}
            {!folded &&
              group.scenes.map((entry) => (
                <SceneButton
                  key={entry.item.number}
                  entry={entry}
                  footage={footage[entry.index]}
                  active={entry.index === activeIndex}
                  onChoose={onChoose}
                  onDelete={() =>
                    sceneMenu(entry)
                      .find((entryItem) => entryItem.danger)
                      ?.onSelect()
                  }
                  onMenu={(x, y) =>
                    setOpen({
                      x,
                      y,
                      label: `Actions for scene ${entry.item.number}`,
                      items: sceneMenu(entry),
                    })
                  }
                />
              ))}
            {!folded && group.act !== undefined && group.scenes.length === 0 && !searching && (
              <p className="tiny muted" style={{ margin: '2px 10px 6px' }}>
                No scenes in this act yet.
              </p>
            )}
          </div>
        );
      })}
      {open && (
        <ContextMenu
          x={open.x}
          y={open.y}
          label={open.label}
          items={open.items}
          onClose={closeMenu}
        />
      )}
      {scenes.length === 0 && actHeadings.length === 0 && (
        <p className="small muted" style={{ margin: '6px' }}>
          Start your first scene with a line like <span className="bold">INT. KITCHEN - DAY</span>.
        </p>
      )}
      {(scenes.length > 0 || actHeadings.length > 0) && groups.length === 0 && (
        <p className="small muted" style={{ margin: '6px' }}>
          No scenes match &ldquo;{query.trim()}&rdquo;.
        </p>
      )}
      <p className="tiny muted" style={{ margin: '10px 6px 0' }}>
        Scenes follow your script. Type a new INT. or EXT. line and a scene appears here. Start a
        line with <span className="bold"># </span>
        (for example <span className="bold"># Act One</span>) to group scenes.
      </p>
    </aside>
  );
}
