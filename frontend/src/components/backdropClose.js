// Close a pop-up from its dark background only when the click both started and ended
// there. Dragging or selecting text inside the pop-up and letting go outside it no
// longer closes it (and loses what you typed).
let pressStartedOnBackdrop = false;

export function backdropClose(onClose) {
  return {
    onMouseDown: (e) => {
      pressStartedOnBackdrop = e.target === e.currentTarget;
    },
    onClick: (e) => {
      const startedOnBackdrop = pressStartedOnBackdrop;
      pressStartedOnBackdrop = false;
      if (e.target === e.currentTarget && startedOnBackdrop) onClose(e);
    },
  };
}