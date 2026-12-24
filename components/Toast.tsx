export function Toast({ message, onUndo }: { message: string; onUndo?: () => void }) {
  return (
    <div className="toast" role="status">
      {message}
      {onUndo && <button onClick={onUndo}>Undo</button>}
    </div>
  );
}
