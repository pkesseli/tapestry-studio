import { useRef, useState } from 'react';
import type { SaveStatus } from './useStudio';

/**
 * The row above the script: its title, whether it is saved, the Insert menu and exporting a clean copy.
 * @param props.saveStatus Whether the latest text has reached the disk.
 * @param props.onInsertMenu Opens the Insert menu below the given point.
 * @param props.onBeforeExport Saves what has just been typed, before exporting.
 */
export function ScriptHeader({
  saveStatus,
  onInsertMenu,
  onBeforeExport,
}: {
  saveStatus: SaveStatus;
  onInsertMenu(x: number, y: number): void;
  onBeforeExport(): Promise<unknown>;
}) {
  const [exported, setExported] = useState<string | null>(null);
  const menu = useRef<HTMLDetailsElement>(null);

  /** Writes the screenplay out as a clean script, after saving what has just been typed. */
  const exportScript = async (keepDirections: boolean) => {
    if (menu.current) menu.current.open = false;
    await onBeforeExport();
    const result = await window.tapestry.exportScript(keepDirections);
    if (result.saved) setExported(result.path ?? '');
  };

  return (
    <div className="row wrap">
      <h1 className="h1">Script</h1>
      <span
        className={`chip ${saveStatus === 'failed' ? 'coral' : saveStatus === 'saved' ? 'green' : ''}`}
      >
        {saveStatus === 'saved' ? 'Saved' : saveStatus === 'saving' ? 'Saving…' : 'Not saved'}
      </span>
      {exported !== null && (
        <span className="chip teal" role="status">
          Exported {exported.split(/[\\/]/).pop()}
        </span>
      )}
      <div className="grow" />
      <button
        type="button"
        className="btn sm"
        aria-haspopup="menu"
        onClick={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          onInsertMenu(box.left, box.bottom + 4);
        }}
      >
        Insert ▾
      </button>
      <details className="menu" ref={menu}>
        <summary className="btn sm">Export script ▾</summary>
        <div className="menu-list">
          <button type="button" onClick={() => void exportScript(false)}>
            Clean script (no notes or directions)
          </button>
          <button type="button" onClick={() => void exportScript(true)}>
            With directions, for the crew
          </button>
        </div>
      </details>
    </div>
  );
}
