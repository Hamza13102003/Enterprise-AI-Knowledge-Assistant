/** Decorative background: a desk with loose sheets of paper and highlighter marks. */
export function Scene() {
  return (
    <div className="scene" aria-hidden="true">
      <div className="scene-sheet sheet-a">
        <i className="mark mark-a1" />
        <i className="mark mark-a2" />
      </div>
      <div className="scene-sheet sheet-b">
        <i className="mark mark-b1" />
      </div>
      <div className="scene-sheet sheet-c">
        <i className="mark mark-c1" />
        <i className="mark mark-c2" />
      </div>
      <div className="scene-sheet sheet-d" />
    </div>
  )
}
