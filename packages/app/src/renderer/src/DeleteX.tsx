/**
 * The red × in the top-right corner of something that can be deleted (a picture, a take, a sound, a scene). It shows
 * when the pointer is over the thing or the × has keyboard focus; hovering it says what will be deleted. The parent
 * needs the `has-x` class.
 * @param props.label What a click does, for example "Delete this picture"; shown on hover and read by screen readers.
 * @param props.onDelete Called on click.
 */
export function DeleteX({ label, onDelete }: { label: string; onDelete(): void }) {
  return (
    <button
      type="button"
      className="delete-x"
      aria-label={label}
      title={label}
      onClick={(event) => {
        event.stopPropagation();
        onDelete();
      }}
    >
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
        <path d="M2 2l6 6M8 2l-6 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    </button>
  );
}
